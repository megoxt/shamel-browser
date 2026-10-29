"""Local deterministic WebKit fixture. No real accounts, credentials, or website APIs."""
import json
import os
import threading
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

LOG_PATH = os.environ.get("SHAMEL_FIXTURE_LOG", "build/evidence/fixture-requests.jsonl")
request_paths: list[str] = []
request_condition = threading.Condition()


def record_request(handler: BaseHTTPRequestHandler) -> None:
    entry = {
        "time": datetime.now(timezone.utc).isoformat(),
        "method": handler.command,
        "path": handler.path,
        "userAgent": handler.headers.get("User-Agent", ""),
    }
    line = json.dumps(entry, ensure_ascii=False)
    print(f"fixture-request {line}", flush=True)
    os.makedirs(os.path.dirname(LOG_PATH) or ".", exist_ok=True)
    with open(LOG_PATH, "a", encoding="utf-8") as output:
        output.write(line + "\n")
    with request_condition:
        request_paths.append(urlparse(handler.path).path)
        request_condition.notify_all()


def send_json(handler: BaseHTTPRequestHandler, status: int, payload: dict) -> None:
    body = json.dumps(payload).encode()
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json")
    handler.send_header("Content-Length", str(len(body)))
    handler.end_headers()
    handler.wfile.write(body)

class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if urlparse(self.path).path != "/test-control/reset":
            self.send_error(404)
            return
        with request_condition:
            request_paths.clear()
        record_request(self)
        send_json(self, 200, {"reset": True})

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/test-control/wait":
            query = parse_qs(parsed.query)
            target = query.get("path", [""])[0]
            timeout = min(30.0, max(0.1, float(query.get("timeout", ["20"])[0])))
            deadline = time.monotonic() + timeout
            with request_condition:
                while target not in request_paths:
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        break
                    request_condition.wait(remaining)
                found = target in request_paths
                observed = list(request_paths)
            record_request(self)
            send_json(self, 200 if found else 408, {"found": found, "target": target, "observed": observed})
            return
        record_request(self)
        page = "Two" if parsed.path.startswith("/two") else "One"
        body = f'''<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fixture {page}</title></head>
<body style="font:18px system-ui;padding:16px"><h1>Shamel Fixture {page}</h1>
<button style="padding:16px" onclick="document.cookie='shamel_test=present; Max-Age=2592000; Path=/; SameSite=Lax';localStorage.setItem('shamel_test','present');location.reload()">Set test session</button>
<p id="status"></p><a href="/two">Go to second page</a>
<script>document.querySelector('#status').textContent = document.cookie.includes('shamel_test=present') && localStorage.getItem('shamel_test')==='present' ? 'Test session retained' : 'No test session';</script></body></html>'''
        self.send_response(200); self.send_header('Content-Type', 'text/html; charset=utf-8'); self.end_headers(); self.wfile.write(body.encode())
    def log_message(self, *_): pass

ThreadingHTTPServer(('127.0.0.1', 8765), Handler).serve_forever()
