"""Serves the dashboard to this computer only, telling the browser to check each file for changes on every load.

Plain `python -m http.server` sends no caching instructions, so a browser may reuse a file it fetched earlier
without asking for a while afterwards. A reload just after a refresh could then show the previous figures, or,
after an update, mix new and old parts of the page. With "no-cache" the browser asks every time; an unchanged
file comes back as a short "not modified" reply, so loads stay quick.

Run by launch_fcim_dashboard.ps1:  python serve_fcim_dashboard.py [port]
"""
from __future__ import annotations

import http.server
import sys
from functools import partial
from pathlib import Path


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


def main() -> None:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8082
    handler = partial(NoCacheHandler, directory=str(Path(__file__).resolve().parent))
    # 127.0.0.1 so the official figures are not served to other computers on the network
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), handler) as server:
        print(f"Serving the dashboard at http://127.0.0.1:{port}/index.html. Close this window to stop.")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
