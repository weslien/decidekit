"""Minimal interactive example. No pipeline is executed by this example."""
import argparse
import os
from decidekit import Interview, Option, Step, SystemOneClient


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--endpoint", default=os.environ.get("SYSTEMONE_URL"))
    parser.add_argument("--model", default=os.environ.get("SYSTEMONE_MODEL", "Cloudflare/clef-flash"))
    parser.add_argument("--token-env", default="SYSTEMONE_TOKEN")
    parser.add_argument("--allow-rules", action="store_true", help="Explicitly allow the labeled deterministic preview")
    parser.add_argument("--yes", action="store_true", help="Accept suggestions without prompting (demo only)")
    args = parser.parse_args()
    client = SystemOneClient(args.endpoint, args.model, token=os.environ.get(args.token_env)) if args.endpoint else None
    steps = [
        Step("goal", {"type": "choice", "instructions": "What should the pipeline analyze?"}, [Option("spend", "Spend", "SUM(spent)"), Option("status", "Status", "COUNT(*)")]),
        Step("datasource", {"type": "choice", "instructions": "Which datasource?"}, [Option("metrics", "Onboarding metrics", "versioned CSV"), Option("onboarding", "Onboarding rows", "versioned CSV")]),
        Step("filter", {"type": "choice", "instructions": "Which rows?"}, [Option("open", "Open", "approval != Approved"), Option("pending", "Pending", "approval = Pending")]),
    ]
    interview = Interview(steps, client=client, allow_rules=args.allow_rules)
    created = interview.create("Show pending spend by stage")
    session_id = created["session"].id
    current = created
    while "question" in current:
        question = current["question"]
        suggestion = question["suggestion"]
        print(f"\n{question['step']}: {question['instructions']}")
        for option in question["options"]:
            print(f"  {option.id}: {option.description}")
        print(f"Suggestion ({suggestion['source']}): {suggestion['optionId']} {suggestion.get('probabilities', '')}")
        if not args.yes:
            answer = input("Option ID (or 'back' to stop): ").strip()
            if answer == "back":
                break
        else:
            answer = suggestion["optionId"]
        current = interview.answer(session_id, answer)
    else:
        result = interview.complete(session_id, lambda session: {"definition": session.answers, "executed": False})
        print("\nReview complete:", result["result"])


if __name__ == "__main__":
    main()
