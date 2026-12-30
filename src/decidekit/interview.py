"""Human-confirmed, constrained interview state machine."""
from dataclasses import dataclass, field
from datetime import datetime, timezone
from copy import deepcopy
import threading
import uuid

from .client import SystemOneError


def utcnow():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


@dataclass
class Option:
    id: str
    label: str
    description: str = ""
    metadata: dict = field(default_factory=dict)


@dataclass
class Step:
    id: str
    question: dict
    options: object
    title: str = ""


@dataclass
class Session:
    id: str
    intent: str = ""
    metadata: dict = field(default_factory=dict)
    step_index: int = 0
    answers: dict = field(default_factory=dict)
    events: list = field(default_factory=list)
    status: str = "active"
    result: object = None


class MemoryStore:
    def __init__(self):
        self.sessions = {}
        self.lock = threading.RLock()

    def save(self, session):
        with self.lock:
            self.sessions[session.id] = deepcopy(session)

    def load(self, session_id):
        with self.lock:
            session = self.sessions.get(session_id)
            if not session:
                raise SystemOneError("Interview session not found", 404)
            return deepcopy(session)


class RulesSelector:
    def __call__(self, session, step, options):
        return {"source": "rules", "model": "deterministic-rules", "optionId": options[0].id,
                "reason": "Selected the first valid option using deterministic rules; not Clef."}


class Interview:
    def __init__(self, steps, client=None, store=None, selector=None, allow_rules=False):
        if not steps:
            raise ValueError("At least one step is required")
        self.steps = steps
        self.client = client
        self.store = store or MemoryStore()
        self.selector = selector
        self.allow_rules = allow_rules

    def _options(self, session, step):
        options = step.options(session) if callable(step.options) else step.options
        options = list(options)
        if not options:
            raise SystemOneError(f"No valid options for {step.id}", 422)
        ids = [option.id for option in options]
        if len(ids) != len(set(ids)):
            raise SystemOneError(f"Duplicate option IDs for {step.id}", 500)
        return options

    def _public(self, session):
        return deepcopy(session)

    def create(self, intent="", metadata=None):
        session = Session(id=uuid.uuid4().hex, intent=intent[:4000], metadata=metadata or {})
        self.store.save(session)
        return self.ask(session.id)

    def ask(self, session_id):
        session = self.store.load(session_id)
        if session.step_index >= len(self.steps):
            return {"session": self._public(session), "review": True}
        step = self.steps[session.step_index]
        options = self._options(session, step)
        question = dict(step.question)
        kind = question.get("type", "choice")
        if kind == "choice" and "criteria" not in question:
            question["criteria"] = {option.id: option.description or option.label for option in options}
        if kind == "score":
            question["options"] = [option.id for option in options]
        state = {"intent": session.intent, "step": step.id, "answers": session.answers,
                 "metadata": session.metadata,
                 "options": [{"id": option.id, "label": option.label, "description": option.description, **option.metadata} for option in options]}
        if self.client:
            decision = self.client.decide(state, {step.id: question})
            answer = decision["answers"][step.id]
            suggestion = {"source": "systemone", "model": decision["model"], "requestId": decision["requestId"], **answer}
        else:
            selector = self.selector or RulesSelector()
            if not self.selector and not self.allow_rules:
                raise SystemOneError("No decision client configured and rules are disabled", 503)
            suggestion = selector(session, step, options)
            suggestion.setdefault("source", "rules")
        if suggestion.get("optionId") not in {option.id for option in options}:
            raise SystemOneError("Suggestion is outside the valid interview state", 502)
        public_question = {"step": step.id, "title": step.title or step.id, "type": kind,
                           "instructions": question.get("instructions", step.title or step.id),
                           "options": deepcopy(options), "suggestion": suggestion,
                           "progress": session.step_index + 1, "total": len(self.steps) + 1}
        session.events.append({"step": step.id, "question": deepcopy(public_question), "suggestion": deepcopy(suggestion),
                               "selectedOption": None, "actor": suggestion["source"], "createdAt": utcnow()})
        self.store.save(session)
        return {"session": self._public(session), "question": public_question}

    def answer(self, session_id, option_id):
        session = self.store.load(session_id)
        if session.step_index >= len(self.steps):
            raise SystemOneError("Interview is already in review", 409)
        step = self.steps[session.step_index]
        options = self._options(session, step)
        if option_id not in {option.id for option in options}:
            raise SystemOneError("Option is not valid for the current state", 422)
        session.answers[step.id] = option_id
        if session.events:
            session.events[-1]["selectedOption"] = option_id
        session.step_index += 1
        if session.step_index >= len(self.steps):
            session.status = "review"
        self.store.save(session)
        return self.ask(session_id)

    def back(self, session_id, target_step_id):
        session = self.store.load(session_id)
        ids = [step.id for step in self.steps]
        if target_step_id not in ids:
            raise SystemOneError("Unknown back target", 400)
        target = ids.index(target_step_id)
        if target >= session.step_index:
            raise SystemOneError("Back target must be earlier than the current step", 409)
        for step in self.steps[target:]:
            session.answers.pop(step.id, None)
        session.step_index = target
        session.status = "active"
        session.events.append({"step": target_step_id, "actor": "user", "type": "back", "createdAt": utcnow()})
        self.store.save(session)
        return self.ask(session_id)

    def complete(self, session_id, callback=None):
        session = self.store.load(session_id)
        if session.status == "completed":
            return {"session": self._public(session), "result": deepcopy(session.result)}
        if session.step_index < len(self.steps):
            raise SystemOneError("Answer every step before completing", 409)
        result = callback(session) if callback else None
        session.result = result
        session.status = "completed"
        self.store.save(session)
        return {"session": self._public(session), "result": deepcopy(result)}
