import contextlib
import io
import unittest

from decidekit import Interview, SystemOneClient
from examples.pipeline_interview import build_steps, evaluate_auto, parse_args, run_interview


class Selector:
    def __init__(self, probabilities=None):
        self.probabilities = probabilities or {}

    def __call__(self, session, step, options):
        selected = options[0]
        probability = self.probabilities.get(step.id, 0.9)
        return {
            "source": "mock", "model": "mock", "optionId": selected.id,
            "probabilities": {selected.id: probability}, "requestId": f"req-{step.id}",
        }


class NoCompleteInterview(Interview):
    def complete(self, session_id, callback=None):
        raise AssertionError("auto mode must not call complete")


def answers(*values):
    remaining = iter(values)
    def next_answer(prompt):
        try:
            return next(remaining)
        except StopIteration as error:
            raise AssertionError("unexpected human prompt") from error
    return next_answer


def unexpected_input(prompt):
    raise AssertionError("human input was not expected")


def suggestion(probability=0.8, source="mock"):
    return {"source": source, "optionId": "a", "probabilities": {"a": probability}}


class AutoEvaluationTests(unittest.TestCase):
    def test_threshold_is_inclusive_and_lower_values_fall_back(self):
        self.assertTrue(evaluate_auto(suggestion(0.8), 0.8)["allowed"])
        self.assertFalse(evaluate_auto(suggestion(0.7999), 0.8)["allowed"])

    def test_missing_and_invalid_probabilities_fail_closed(self):
        for value in [None, True, "0.9", float("nan"), float("inf"), -0.1, 1.1]:
            with self.subTest(value=value):
                result = evaluate_auto(suggestion(value), 0.8)
                self.assertFalse(result["allowed"])
                self.assertIsNone(result["probability"])
        self.assertFalse(evaluate_auto({"source": "mock", "optionId": "a", "probabilities": {}}, 0.8)["allowed"])

    def test_rules_are_never_auto_eligible(self):
        result = evaluate_auto(suggestion(1.0, source="rules"), 0.8)
        self.assertFalse(result["allowed"])
        self.assertIn("rules", result["reason"])

    def test_invalid_thresholds_are_rejected(self):
        for threshold in [-0.1, 1.1, float("nan"), float("inf"), True, "0.8"]:
            with self.subTest(threshold=threshold), self.assertRaises(ValueError):
                evaluate_auto(suggestion(), threshold)


class AutoArgumentTests(unittest.TestCase):
    def test_defaults_and_allowlist(self):
        args = parse_args(["--auto"])
        self.assertTrue(args.auto)
        self.assertEqual(args.threshold, 0.8)
        args = parse_args(["--auto", "--threshold", "0.7", "--auto-step", "filter"])
        self.assertEqual(args.threshold, 0.7)
        self.assertEqual(args.auto_step, ["filter"])

    def test_invalid_argument_combinations_exit(self):
        cases = [
            ["--threshold", "0.8"], ["--threshold", "0.7"], ["--auto-step", "filter"],
            ["--auto", "--threshold", "nan"], ["--auto", "--threshold", "1.1"],
            ["--auto", "--auto-step", "unknown"],
        ]
        for argv in cases:
            with self.subTest(argv=argv), contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
                parse_args(argv)


class AutoFlowTests(unittest.TestCase):
    def test_auto_answers_and_stops_at_review_without_completion(self):
        interview = NoCompleteInterview(build_steps(), selector=Selector())
        logs = []
        result = run_interview(interview, auto=True, input_fn=unexpected_input, output=logs.append)
        self.assertEqual(result["status"], "review")
        self.assertEqual(result["session"].status, "review")
        self.assertEqual(result["session"].answers, {"goal": "spend", "datasource": "metrics", "filter": "open"})
        self.assertIsNone(result["result"])
        self.assertEqual(len([line for line in logs if line.startswith("AUTO")]), 3)
        confirmations = [event["confirmation"] for event in result["session"].events if "confirmation" in event]
        self.assertEqual(len(confirmations), 3)
        for confirmation in confirmations:
            self.assertEqual(confirmation["actor"], "auto")
            self.assertEqual(confirmation["policy"], "example-threshold-v1")
            self.assertEqual(confirmation["threshold"], 0.8)
            self.assertEqual(confirmation["probability"], 0.9)
            self.assertTrue(confirmation["confirmedAt"].endswith("Z"))
        self.assertIn("completion callback was not run", logs[-1])

    def test_below_threshold_requires_human_answer(self):
        selector = Selector({"goal": 0.9, "datasource": 0.79, "filter": 0.95})
        interview = NoCompleteInterview(build_steps(), selector=selector)
        logs = []
        result = run_interview(interview, auto=True, input_fn=answers("onboarding"), output=logs.append)
        self.assertEqual(result["session"].answers["datasource"], "onboarding")
        self.assertEqual(len([line for line in logs if line.startswith("AUTO")]), 2)
        self.assertTrue(any("HUMAN // datasource" in line and "below" in line for line in logs))
        confirmations = [event for event in result["session"].events if "confirmation" in event]
        self.assertEqual(len(confirmations), 2)
        datasource_event = next(event for event in result["session"].events if event.get("step") == "datasource" and event.get("selectedOption") == "onboarding")
        self.assertNotIn("confirmation", datasource_event)

    def test_step_allowlist_requires_human_elsewhere(self):
        interview = NoCompleteInterview(build_steps(), selector=Selector())
        logs = []
        result = run_interview(interview, auto=True, auto_steps={"filter"}, input_fn=answers("spend", "metrics"), output=logs.append)
        self.assertEqual(result["status"], "review")
        self.assertEqual(len([line for line in logs if line.startswith("AUTO")]), 1)
        self.assertEqual(len([line for line in logs if "allowlist" in line]), 2)

    def test_rules_preview_always_requires_human_answers(self):
        interview = NoCompleteInterview(build_steps(), allow_rules=True)
        logs = []
        result = run_interview(interview, auto=True, input_fn=answers("spend", "metrics", "open"), output=logs.append)
        self.assertEqual(result["status"], "review")
        self.assertFalse(any(line.startswith("AUTO") for line in logs))
        self.assertEqual(len([line for line in logs if "rules previews" in line]), 3)
        self.assertFalse(any("confirmation" in event for event in result["session"].events))

    def test_missing_probability_requires_human_answer(self):
        selector = Selector({"goal": None, "datasource": 0.9, "filter": 0.9})
        interview = NoCompleteInterview(build_steps(), selector=selector)
        logs = []
        result = run_interview(interview, auto=True, input_fn=answers("spend"), output=logs.append)
        self.assertEqual(result["session"].answers["goal"], "spend")
        self.assertTrue(any("HUMAN // goal" in line and "missing or invalid" in line for line in logs))

    def test_connected_client_probabilities_use_the_same_policy(self):
        def transport(url, payload, headers, timeout):
            question_id, question = next(iter(payload["questions"].items()))
            choice = next(iter(question["criteria"]))
            return {"id": "req-connected", "model": "mock-remote", "answers": {question_id: {
                "type": "choice", "choice": choice, "probabilities": {choice: 0.9},
            }}}
        client = SystemOneClient("https://example.test/v1/systemone", "mock-remote", transport=transport)
        interview = NoCompleteInterview(build_steps(), client=client)
        logs = []
        result = run_interview(interview, auto=True, input_fn=unexpected_input, output=logs.append)
        self.assertEqual(result["status"], "review")
        self.assertTrue(any("request=req-connected" in line for line in logs if line.startswith("AUTO")))
        confirmations = [event["confirmation"] for event in result["session"].events if "confirmation" in event]
        self.assertEqual({item["requestId"] for item in confirmations}, {"req-connected"})

    def test_default_interactive_mode_still_completes_explicitly(self):
        interview = Interview(build_steps(), selector=Selector())
        result = run_interview(interview, input_fn=answers("spend", "metrics", "open"), output=lambda line: None)
        self.assertEqual(result["status"], "completed")
        self.assertEqual(result["session"].status, "completed")
        self.assertEqual(result["result"], {"definition": {"goal": "spend", "datasource": "metrics", "filter": "open"}, "executed": False})


if __name__ == "__main__":
    unittest.main()
