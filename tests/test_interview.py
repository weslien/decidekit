import unittest
from decidekit import Interview, Option, Step, SystemOneClient, SystemOneError


class Selector:
    def __call__(self, session, step, options):
        return {"source": "mock", "model": "mock", "optionId": options[-1].id, "probabilities": {options[-1].id: 1.0}}


def steps():
    return [
        Step("goal", {"type": "choice", "instructions": "Goal?"}, [Option("spend", "Spend"), Option("status", "Status")]),
        Step("filter", {"type": "choice", "instructions": "Filter?"}, [Option("open", "Open"), Option("pending", "Pending")]),
    ]


class InterviewTests(unittest.TestCase):
    def test_confirmation_backtracking_and_idempotent_complete(self):
        interview = Interview(steps(), selector=Selector())
        created = interview.create("demo")
        session_id = created["session"].id
        self.assertEqual(created["session"].answers, {})
        self.assertEqual(created["question"]["suggestion"]["optionId"], "status")
        answered = interview.answer(session_id, "status")
        self.assertEqual(answered["question"]["step"], "filter")
        backed = interview.back(session_id, "goal")
        self.assertEqual(backed["question"]["step"], "goal")
        self.assertEqual(backed["session"].answers, {})
        with self.assertRaises(SystemOneError):
            interview.complete(session_id)
        interview.answer(session_id, "spend")
        interview.answer(session_id, "pending")
        calls = []
        first = interview.complete(session_id, lambda session: calls.append(session.answers) or {"ok": True})
        second = interview.complete(session_id, lambda session: calls.append(session.answers) or {"ok": True})
        self.assertEqual(first["result"], {"ok": True})
        self.assertEqual(second["result"], {"ok": True})
        self.assertEqual(len(calls), 1)

    def test_invalid_answer_does_not_mutate_session(self):
        interview = Interview(steps(), selector=Selector())
        session_id = interview.create()["session"].id
        with self.assertRaises(SystemOneError) as error:
            interview.answer(session_id, "invalid")
        self.assertEqual(error.exception.status, 422)
        self.assertEqual(interview.store.load(session_id).answers, {})

    def test_dynamic_options(self):
        dynamic = [Step("datasource", {"type": "choice"}, lambda session: [Option(session.metadata["allowed"], "Allowed")])]
        interview = Interview(dynamic, selector=Selector())
        created = interview.create(metadata={"allowed": "metrics"})
        self.assertEqual(created["question"]["options"][0].id, "metrics")

    def test_rules_are_explicit(self):
        interview = Interview(steps(), allow_rules=True)
        created = interview.create()
        self.assertEqual(created["question"]["suggestion"]["source"], "rules")
        self.assertNotIn("probabilities", created["question"]["suggestion"])

    def test_no_client_and_no_rules_is_an_error(self):
        interview = Interview(steps(), allow_rules=False)
        with self.assertRaises(SystemOneError) as error:
            interview.create()
        self.assertEqual(error.exception.status, 503)

    def test_client_failure_never_falls_back_silently(self):
        class BrokenClient:
            def decide(self, state, questions):
                raise SystemOneError("unavailable", 503)
        interview = Interview(steps(), client=BrokenClient(), allow_rules=True)
        with self.assertRaises(SystemOneError) as error:
            interview.create()
        self.assertEqual(error.exception.status, 503)


if __name__ == "__main__":
    unittest.main()
