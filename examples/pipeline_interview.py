"""Interactive Decidekit example with optional, thresholded auto-answers.

Automation is application-side policy, not a deterministic-core transition. Auto
mode never calls complete(): review and side effects remain separate decisions.
"""
import argparse
import math
import os
from datetime import datetime, timezone
from decidekit import Interview, Option, Step, SystemOneClient


def build_steps():
    return [
        Step("goal", {"type": "choice", "instructions": "What should the pipeline analyze?"}, [Option("spend", "Spend", "SUM(spent)"), Option("status", "Status", "COUNT(*)")]),
        Step("datasource", {"type": "choice", "instructions": "Which datasource?"}, [Option("metrics", "Onboarding metrics", "versioned CSV"), Option("onboarding", "Onboarding rows", "versioned CSV")]),
        Step("filter", {"type": "choice", "instructions": "Which rows?"}, [Option("open", "Open", "approval != Approved"), Option("pending", "Pending", "approval = Pending")]),
    ]


def evaluate_auto(suggestion, threshold):
    """Return an auditable eligibility decision for one provider suggestion."""
    if isinstance(threshold, bool) or not isinstance(threshold, (int, float)) or not math.isfinite(threshold) or not 0 <= threshold <= 1:
        raise ValueError("threshold must be a finite number between 0 and 1")
    if suggestion.get("source") in {"rules", "deterministic-rules"}:
        return {"allowed": False, "probability": None, "reason": "rules previews are not eligible for auto-answer"}
    option_id = suggestion.get("optionId")
    probabilities = suggestion.get("probabilities")
    value = probabilities.get(option_id) if option_id and isinstance(probabilities, dict) else None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return {"allowed": False, "probability": None, "reason": "selected-option probability is missing or invalid"}
    probability = float(value)
    if not math.isfinite(probability) or not 0 <= probability <= 1:
        return {"allowed": False, "probability": None, "reason": "selected-option probability is missing or invalid"}
    allowed = probability >= threshold
    comparison = "meets" if allowed else "is below"
    return {
        "allowed": allowed,
        "probability": probability,
        "reason": f"selected probability {probability:.4f} {comparison} threshold {float(threshold):.4f}",
    }


def record_auto_confirmation(interview, session_id, step_id, option_id, suggestion, evaluation, threshold):
    """Annotate the answered question without changing core event semantics."""
    session = interview.store.load(session_id)
    event = next((item for item in reversed(session.events) if item.get("step") == step_id and item.get("selectedOption") == option_id and "question" in item), None)
    if event is None:
        raise RuntimeError(f"answered event not found for {step_id}")
    event["confirmation"] = {
        "actor": "auto",
        "policy": "example-threshold-v1",
        "threshold": float(threshold),
        "probability": evaluation["probability"],
        "reason": evaluation["reason"],
        "model": suggestion.get("model"),
        "requestId": suggestion.get("requestId"),
        "confirmedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }
    interview.store.save(session)
    return session


def run_interview(interview, auto=False, threshold=0.8, auto_steps=None, input_fn=input, output=print):
    """Run the example and return its final state without hiding human fallback."""
    created = interview.create("Show pending spend by stage")
    session_id = created["session"].id
    current = created
    while "question" in current:
        question = current["question"]
        step_id = question["step"]
        suggestion = question["suggestion"]
        output(f"\n{step_id}: {question['instructions']}")
        for option in question["options"]:
            output(f"  {option.id}: {option.description}")
        output(f"Suggestion ({suggestion['source']}): {suggestion['optionId']} {suggestion.get('probabilities', '')}")
        answer = None
        automatic = False
        if auto:
            evaluation = evaluate_auto(suggestion, threshold)
            step_allowed = auto_steps is None or step_id in auto_steps
            if step_allowed and evaluation["allowed"]:
                answer = suggestion["optionId"]
                automatic = True
                request_id = suggestion.get("requestId") or "no-request-id"
                output(f"AUTO // {step_id} -> {answer} // p={evaluation['probability']:.4f} >= {float(threshold):.4f} // model={suggestion.get('model')} request={request_id}")
            else:
                reason = evaluation["reason"]
                if not step_allowed:
                    reason = "step is not in the --auto-step allowlist"
                output(f"HUMAN // {step_id} // {reason}")
        if answer is None:
            answer = input_fn("Option ID (or 'back' to stop): ").strip()
            if answer == "back":
                output("STOP // no completion callback run")
                return {"status": "stopped", "session": current["session"], "result": None}
        current = interview.answer(session_id, answer)
        if automatic:
            current["session"] = record_auto_confirmation(interview, session_id, step_id, answer, suggestion, evaluation, threshold)
    if auto:
        output("REVIEW // auto mode stopped; completion callback was not run")
        return {"status": "review", "session": current["session"], "result": None}
    result = interview.complete(session_id, lambda session: {"definition": session.answers, "executed": False})
    output(f"\nReview complete: {result['result']}")
    return {"status": "completed", "session": result["session"], "result": result["result"]}


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--endpoint", default=os.environ.get("SYSTEMONE_URL"))
    parser.add_argument("--model", default=os.environ.get("SYSTEMONE_MODEL", "Cloudflare/clef-flash"))
    parser.add_argument("--token-env", default="SYSTEMONE_TOKEN")
    parser.add_argument("--allow-rules", action="store_true", help="Explicitly allow the labeled deterministic preview; rules always require human answers")
    parser.add_argument("--auto", action="store_true", help="Auto-answer eligible suggestions, then stop at review without completion")
    parser.add_argument("--threshold", type=float, default=None, help="Selected-option probability required by --auto (default: 0.8)")
    parser.add_argument("--auto-step", action="append", default=None, metavar="STEP", help="Allow auto-answer only for this step ID; repeat for multiple steps")
    args = parser.parse_args(argv)
    threshold_given = args.threshold is not None
    args.threshold = 0.8 if args.threshold is None else args.threshold
    if not math.isfinite(args.threshold) or not 0 <= args.threshold <= 1:
        parser.error("--threshold must be a finite number between 0 and 1")
    if threshold_given and not args.auto:
        parser.error("--threshold requires --auto")
    if not args.auto and args.auto_step:
        parser.error("--auto-step requires --auto")
    unknown_steps = set(args.auto_step or []) - {step.id for step in build_steps()}
    if unknown_steps:
        parser.error(f"unknown --auto-step ID(s): {', '.join(sorted(unknown_steps))}")
    return args


def main(argv=None):
    args = parse_args(argv)
    client = SystemOneClient(args.endpoint, args.model, token=os.environ.get(args.token_env)) if args.endpoint else None
    interview = Interview(build_steps(), client=client, allow_rules=args.allow_rules)
    allowed_steps = set(args.auto_step) if args.auto_step else None
    run_interview(interview, auto=args.auto, threshold=args.threshold, auto_steps=allowed_steps)


if __name__ == "__main__":
    main()
