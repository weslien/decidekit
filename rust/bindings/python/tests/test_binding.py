import unittest
from decidekit_rust import RustInterview


def steps():
    return [
        {
            "id": "goal",
            "title": "Goal",
            "question": {"type": "choice", "instructions": "Goal?", "criteria": {}, "options": []},
            "options": [
                {"id": "spend", "label": "Spend", "description": "", "metadata": None},
                {"id": "status", "label": "Status", "description": "", "metadata": None},
            ],
        },
        {
            "id": "filter",
            "title": "Filter",
            "question": {"type": "choice", "instructions": "Filter?", "criteria": {}, "options": []},
            "options": [
                {"id": "open", "label": "Open", "description": "", "metadata": None},
                {"id": "pending", "label": "Pending", "description": "", "metadata": None},
            ],
        },
    ]


def provider(context, step, options):
    selected = options[-1]
    return {
        "source": "mock",
        "model": "mock",
        "option_id": selected["id"],
        "probabilities": {selected["id"]: 1.0},
        "confidence": None,
        "request_id": None,
        "reason": None,
    }


class BindingTests(unittest.TestCase):
    def test_dictionary_api_and_idempotent_completion(self):
        interview = RustInterview(steps(), provider)
        created = interview.create("demo", {"source": "test"})
        session_id = created["session"]["id"]
        self.assertEqual(created["session"]["answers"], {})
        self.assertEqual(created["question"]["suggestion"]["option_id"], "status")
        interview.answer(session_id, "status")
        backed = interview.back(session_id, "goal")
        self.assertEqual(backed["session"]["answers"], {})
        interview.answer(session_id, "spend")
        interview.answer(session_id, "pending")
        first = interview.complete(session_id, lambda session: {"answers": session["answers"]})
        second = interview.complete(session_id, lambda session: self.fail("callback ran twice"))
        self.assertEqual(first["result"], second["result"])
        self.assertEqual(second["session"]["status"], "completed")

    def test_dynamic_options_and_invalid_answer(self):
        interview = RustInterview(steps(), provider)
        session_id = interview.create("demo")["session"]["id"]
        dynamic = interview.ask_with_options(session_id, [{"id": "dynamic", "label": "Dynamic", "description": "", "metadata": None}])
        self.assertEqual(dynamic["question"]["options"][0]["id"], "dynamic")
        with self.assertRaisesRegex(RuntimeError, "HTTP 422"):
            interview.answer(session_id, "invalid")

    def test_rules_require_opt_in(self):
        with self.assertRaisesRegex(RuntimeError, "HTTP 503"):
            RustInterview(steps()).create("demo")
        created = RustInterview(steps(), allow_rules=True).create("demo")
        self.assertEqual(created["question"]["suggestion"]["source"], "rules")


if __name__ == "__main__":
    unittest.main()
