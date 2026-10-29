"""Local deterministic WebKit fixture. No real accounts, credentials, or website APIs."""
import json
import os
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer

LOG_PATH = os.environ.get("SHAMEL_FIXTURE_LOG", "build/evidence/fixture-requests.jsonl")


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

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        record_request(self)
        page = "Two" if self.path.startswith("/two") else "One"
        body = f'''<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fixture {page}</title></head>
<body style="font:18px system-ui;padding:16px"><h1>Shamel Fixture {page}</h1>
<button style="padding:16px" onclick="document.cookie='shamel_test=present; Max-Age=2592000; Path=/; SameSite=Lax';localStorage.setItem('shamel_test','present');location.reload()">Set test session</button>
<p id="status"></p><a href="/two">Go to second page</a>
<script>document.querySelector('#status').textContent = document.cookie.includes('shamel_test=present') && localStorage.getItem('shamel_test')==='present' ? 'Test session retained' : 'No test session';</script></body></html>'''
        self.send_response(200); self.send_header('Content-Type', 'text/html; charset=utf-8'); self.end_headers(); self.wfile.write(body.encode())
    def log_message(self, *_): pass

HTTPServer(('127.0.0.1', 8765), Handler).serve_forever()
