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

class HttpClientTests(unittest.TestCase):
    def test_capabilities_and_decision_over_http(self):
        import json
        import threading
        from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
        from decidekit_rust import RustSystemOneClient

        class Handler(BaseHTTPRequestHandler):
            seen = {}

            def log_message(self, *args):
                pass

            def send(self, payload):
                body = json.dumps(payload).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_GET(self):
                self.send({"data": [{"id": "any-model", "capabilities": ["decisions"]}]})

            def do_POST(self):
                length = int(self.headers.get("Content-Length", "0"))
                payload = json.loads(self.rfile.read(length))
                Handler.seen = {
                    "authorization": self.headers.get("Authorization"),
                    "tenant": self.headers.get("X-Tenant"),
                    "payload": payload,
                }
                self.send({
                    "id": "decision-python",
                    "model": "any-model",
                    "answers": {
                        "goal": {
                            "type": "choice",
                            "choice": "b",
                            "probabilities": {"a": 0.25, "b": 0.75},
                            "confidence": 0.75,
                        }
                    },
                })

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            endpoint = f"http://127.0.0.1:{server.server_port}/v1/systemone"
            client = RustSystemOneClient(endpoint, "any-model", token="dummy", headers={"X-Tenant": "example"})
            self.assertTrue(client.capabilities()["available"])
            result = client.decide(
                {"intent": "demo"},
                {"goal": {"type": "choice", "instructions": "Goal?", "criteria": {"a": "A", "b": "B"}}},
            )
            answer = result["answers"]["goal"]
            self.assertEqual(answer["suggestion"]["option_id"], "b")
            self.assertEqual(answer["suggestion"]["probabilities"]["b"], 0.75)
            self.assertEqual(Handler.seen["authorization"], "Bearer dummy")
            self.assertEqual(Handler.seen["tenant"], "example")
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)
