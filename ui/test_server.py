"""Static UI server plus a CORS-enabled mock SystemOne endpoint."""
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "ui/dist"


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST), **kwargs)

    def cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")

    def end_headers(self):
        self.cors()
        super().end_headers()

    def send_json(self, payload, status=200):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def do_GET(self):
        if self.path == "/v1/models":
            self.send_json({"data": [{"id": "any-model", "capabilities": ["decisions"]}]})
        else:
            super().do_GET()

    def do_POST(self):
        if self.path != "/v1/systemone":
            self.send_json({"error": "not found"}, 404)
            return
        length = int(self.headers.get("Content-Length", "0"))
        payload = json.loads(self.rfile.read(length))
        self.server.seen.append({
            "authorization": self.headers.get("Authorization"),
            "payload": payload,
        })
        step_id = next(iter(payload["questions"]))
        options = payload["state"]["options"]
        selected = options[-1]
        self.send_json({
            "id": "decision-ui",
            "model": "any-model",
            "answers": {
                step_id: {
                    "type": "choice",
                    "choice": selected["id"],
                    "probabilities": {selected["id"]: 1.0},
                    "confidence": 1.0,
                }
            },
        })

    def log_message(self, *args):
        pass


def make_server():
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.seen = []
    return server


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.seen = []
    print(f"Decidekit UI: http://127.0.0.1:{port}/")
    server.serve_forever()
