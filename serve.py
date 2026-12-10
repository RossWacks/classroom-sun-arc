"""Local static server with caching disabled (so edits always show up).
Usage:  python serve.py   then open http://localhost:8000
"""
import http.server, socketserver, sys, functools, os

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8000

class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

Handler = functools.partial(NoCache, directory=os.path.dirname(os.path.abspath(__file__)))
with http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler) as httpd:
    print(f"Serving on http://localhost:{PORT}")
    httpd.serve_forever()
