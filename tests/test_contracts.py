import json
from pathlib import Path
import unittest

from decidekit import Interview, MemoryStore, Option, RulesSelector, Step, SystemOneClient, SystemOneError

CONTRACTS = Path(__file__).resolve().parents[1] / "contracts"


def parse_option(value):
    return Option(id=value["id"], label=value["label"], description=value.get("description", ""), metadata=value.get("metadata") or {})


def parse_steps(values):
    return [Step(id=value["id"], title=value.get("title", ""), question=dict(value["question"]), options=[parse_option(option) for option in value.get("options", [])]) for value in values]


def python_suggestion(value):
    result = dict(value)
    result["optionId"] = result.pop("option_id")
    if "request_id" in result:
        result["requestId"] = result.pop("request_id")
    return result


class State:
    def __init__(self):
        self.session = None
        self.review = False
        self.result = None
        self.seen_option_ids = []
        self.actors = []

    def record(self, response):
        self.review = response.get("review", False)
        question = response.get("question")
        if question:
            self.seen_option_ids.extend(option.id for option in question["options"])
            self.actors.append(question["suggestion"]["source"])
        self.session = response["session"]


def run_fixture(fixture):
    suggestions = dict(fixture["provider"].get("suggestions", {}))
    provider = fixture["provider"]
    store = MemoryStore()

    def selector(session, step, options):
        if provider.get("error_status"):
            raise SystemOneError(provider.get("error_message", "provider error"), provider["error_status"])
        return python_suggestion(suggestions[step.id])

    selector_value = None if provider["type"] == "unavailable" else RulesSelector() if provider["type"] == "rules" else selector
    interview = Interview(parse_steps(fixture["steps"]), store=store, selector=selector_value, allow_rules=provider["type"] != "unavailable")
    state = State()
    session_id = None
    failure = None

    for action in fixture["actions"]:
        if action.get("suggestion"):
            suggestions[action.get("step", "")] = action["suggestion"]
        try:
            if action["action"] == "create":
                response = interview.create(fixture["intent"], fixture.get("metadata") or {})
                session_id = response["session"].id
                state.record(response)
            elif action["action"] == "answer":
                if action.get("options"):
                    interview.steps[interview.store.load(session_id).step_index].options = [parse_option(option) for option in action["options"]]
                state.record(interview.answer(session_id, action["option_id"]))
            elif action["action"] == "ask_with_options":
                interview.steps[interview.store.load(session_id).step_index].options = [parse_option(option) for option in action.get("options", [])]
                state.record(interview.ask(session_id))
            elif action["action"] == "back":
                if action.get("options"):
                    target = action["step"]
                    index = next(index for index, step in enumerate(interview.steps) if step.id == target)
                    interview.steps[index].options = [parse_option(option) for option in action["options"]]
                state.record(interview.back(session_id, action["step"]))
            elif action["action"] == "complete":
                response = interview.complete(session_id, lambda session: action.get("result"))
                state.review = True
                state.result = response["result"]
                state.session = response["session"]
            else:
                raise AssertionError(f"unknown action {action['action']}")
        except SystemOneError as error:
            failure = error
            break

    mismatches = []
    expected = fixture["expected"]
    actual_error_status = failure.status if failure else None
    if actual_error_status != expected.get("error_status"):
        mismatches.append(f"expected error {expected.get('error_status')}, got {actual_error_status}")
    session = state.session
    if session is None and session_id:
        session = store.load(session_id)
    if session is None and store.sessions:
        session = next(iter(store.sessions.values()))
    if session is None:
        mismatches.append("no session was created")
    else:
        if "status" in expected and session.status != expected["status"]:
            mismatches.append(f"expected status {expected['status']}, got {session.status}")
        if "answers" in expected and session.answers != expected["answers"]:
            mismatches.append(f"expected answers {expected['answers']}, got {session.answers}")
        if "event_count" in expected and len(session.events) != expected["event_count"]:
            mismatches.append(f"expected {expected['event_count']} events, got {len(session.events)}")
        if "step_index" in expected and session.step_index != expected["step_index"]:
            mismatches.append(f"expected step {expected['step_index']}, got {session.step_index}")
    if "result" in expected and state.result != expected["result"]:
        mismatches.append(f"expected result {expected['result']}, got {state.result}")
    if "review" in expected and state.review != expected["review"]:
        mismatches.append(f"expected review {expected['review']}, got {state.review}")
    if "actors" in expected and state.actors != expected["actors"]:
        mismatches.append(f"expected actors {expected['actors']}, got {state.actors}")
    if "seen_option_ids" in expected and state.seen_option_ids != expected["seen_option_ids"]:
        mismatches.append(f"expected option IDs {expected['seen_option_ids']}, got {state.seen_option_ids}")
    return {"fixture": fixture["name"], "passed": not mismatches, "mismatches": mismatches}


def run_decision_fixture(fixture):
    calls = []

    def transport(url, payload, headers, timeout):
        calls.append((url, payload, headers, timeout))
        return fixture["response"]

    client = SystemOneClient("https://example.test/v1/systemone", "any-model", transport=transport)
    question_id = fixture["question_id"]
    failure = None
    result = None
    try:
        result = client.decide(fixture["state"], {question_id: fixture["question"]})
    except SystemOneError as error:
        failure = error
    mismatches = []
    expected = fixture["expected"]
    actual_error_status = failure.status if failure else None
    if actual_error_status != expected.get("error_status"):
        mismatches.append(f"expected error {expected.get('error_status')}, got {actual_error_status}")
    if result is not None:
        answer = result["answers"][question_id]
        if answer["optionId"] != expected["option_id"]:
            mismatches.append(f"expected option {expected['option_id']}, got {answer['optionId']}")
        for option, probability in expected.get("probabilities", {}).items():
            actual = answer.get("probabilities", {}).get(option)
            if actual is None or abs(actual - probability) > 1e-9:
                mismatches.append(f"expected probability {option}={probability}, got {actual}")
        if "confidence" in expected and answer.get("confidence") != expected["confidence"]:
            mismatches.append(f"expected confidence {expected['confidence']}, got {answer.get('confidence')}")
    if calls:
        wire_question = calls[0][1]["questions"][question_id]
        for field in fixture.get("remove_fields", []):
            if field in wire_question:
                mismatches.append(f"wire field {field} was not removed")
    else:
        mismatches.append("decision transport was not called")
    return {"fixture": fixture["name"], "passed": not mismatches, "mismatches": mismatches}


class ContractTests(unittest.TestCase):
    def test_interview_fixtures(self):
        for path in sorted(CONTRACTS.glob("*.json")):
            with self.subTest(fixture=path.name):
                fixture = json.loads(path.read_text())
                report = run_fixture(fixture)
                self.assertEqual(report["mismatches"], [], report)

    def test_decision_fixtures(self):
        for path in sorted((CONTRACTS / "decisions").glob("*.json")):
            with self.subTest(fixture=path.name):
                fixture = json.loads(path.read_text())
                report = run_decision_fixture(fixture)
                self.assertEqual(report["mismatches"], [], report)


if __name__ == "__main__":
    unittest.main()
