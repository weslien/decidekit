"""Static website server with a CORS-enabled mock SystemOne endpoint."""
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "website/dist"


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm",
        ".gz": "application/gzip", ".json": "application/json", ".css": "text/css",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST), **kwargs)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("X-Content-Type-Options", "nosniff")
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
        elif self.path.split("?", 1)[0] == "/data/remote.csv":
            body = b"customer,stage,approval,budget,spent,region\nRemote A,Design,Pending,4000,100,EU\nRemote B,Build,Pending,5000,300,US\nRemote C,Design,Approved,6000,700,EU\n"
            self.server.data_seen.append({"path": self.path, "cookie": self.headers.get("Cookie"), "authorization": self.headers.get("Authorization")})
            self.send_response(200)
            self.send_header("Content-Type", "text/csv")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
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
        question = payload["questions"][step_id]
        options = payload["state"]["valid_options"]
        selected = options[-1]
        if question["type"] == "noul":
            answer = {"type": "noul", "noul": 0.9 if selected["id"] == "auto" else 0.1, "confidence": 1.0}
        elif question["type"] == "score":
            option_ids = [option["id"] for option in options]
            index = option_ids.index(selected["id"])
            answer = {
                "type": "score",
                "score": index,
                "probabilities": {str(i): 1.0 if i == index else 0.0 for i in range(len(option_ids))},
                "confidence": 1.0,
            }
        else:
            answer = {
                "type": "choice",
                "choice": selected["id"],
                "probabilities": {selected["id"]: 1.0},
                "confidence": 1.0,
            }
        self.send_json({
            "id": "decision-static-site",
            "model": "any-model",
            "answers": {step_id: answer},
        })

    def log_message(self, *args):
        pass


def make_server():
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.seen = []
    server.data_seen = []
    return server


if __name__ == "__main__":
    import sys
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8766
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.seen = []
    print(f"Decidekit static site: http://127.0.0.1:{port}/")
    server.serve_forever()
