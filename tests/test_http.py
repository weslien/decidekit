import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from decidekit import SystemOneClient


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
        if self.path == "/v1/models":
            self.send({"data": [{"id": "any-model", "capabilities": ["decisions"]}]})
        else:
            self.send_error(404)

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        payload = json.loads(self.rfile.read(length))
        Handler.seen = {"path": self.path, "authorization": self.headers.get("Authorization"), "tenant": self.headers.get("X-Tenant"), "payload": payload}
        self.send({"id": "decision-http", "model": "any-model", "answers": {"goal": {"type": "choice", "choice": "a", "probabilities": {"a": 1.0}}}})


class HttpTests(unittest.TestCase):
    def test_real_http_endpoint(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            endpoint = f"http://127.0.0.1:{server.server_port}/v1/systemone"
            client = SystemOneClient(endpoint, "any-model", token="dummy", headers={"X-Tenant": "example"})
            self.assertTrue(client.capabilities()["available"])
            result = client.decide("state", {"goal": {"type": "choice", "criteria": {"a": "A", "b": "B"}}})
            self.assertEqual(result["answers"]["goal"]["optionId"], "a")
            self.assertEqual(Handler.seen["path"], "/v1/systemone")
            self.assertEqual(Handler.seen["authorization"], "Bearer dummy")
            self.assertEqual(Handler.seen["tenant"], "example")
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)


if __name__ == "__main__":
    unittest.main()
