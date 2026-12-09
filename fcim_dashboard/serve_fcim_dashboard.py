"""Serves the dashboard to this computer only, telling the browser to check each file for changes on every load.

Plain `python -m http.server` sends no caching instructions, so a browser may reuse a file it fetched earlier
without asking for a while afterwards. A reload just after a refresh could then show the previous figures, or,
after an update, mix new and old parts of the page. With "no-cache" the browser asks every time; an unchanged
file comes back as a short "not modified" reply, so loads stay quick.

Run by launch_fcim_dashboard.ps1:  python serve_fcim_dashboard.py [port]
"""
from __future__ import annotations

import http.server
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import traceback
from functools import partial
from pathlib import Path
from urllib.parse import urlsplit

import fcim_shared


HERE = Path(__file__).resolve().parent
LOCK = threading.Lock()
STATE = {"status": "idle", "message": ""}
# The Python the launcher found with the VFMC Data Layer, kept in the git-ignored data folder.
SETTINGS = "local_settings.json"
NEEDS = "import VFMCDataLayer, pandas, numpy, openpyxl"


def has_data_layer(python: str) -> bool:
    try:
        return subprocess.run([python, "-c", NEEDS], capture_output=True, timeout=120).returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def data_layer_python() -> str | None:
    """The Python to refresh with: FCIM_PYTHON, then the one the launcher saved, then this server's own; the first
    that has the VFMC Data Layer and the packages the refresh needs. None if none has."""
    candidates = [os.environ.get("FCIM_PYTHON")]
    try:
        candidates.append(json.loads((HERE / "data" / SETTINGS).read_text(encoding="utf-8")).get("python"))
    except (OSError, ValueError, AttributeError):
        pass
    candidates.append(sys.executable)
    for python in dict.fromkeys(c for c in candidates if c):
        if has_data_layer(python):
            return python
    return None


def reason(stderr: str) -> str:
    """The last error a failed refresh raised, in a line, for the page to show."""
    lines = [ln.strip() for ln in stderr.splitlines() if re.match(r"^[\w.]+(Error|Exception|Exit)\b.*", ln.strip())]
    return lines[-1][:200] if lines else ""


WARNINGS = (
    ("risk figures could not be pulled", "Vault risk cross-check"),
    ("Gross figures could not be pulled", "fees and provisional returns"),
    ("Daily figures could not be pulled", "daily provisional returns"),
    ("required fund aggregates are incomplete", "complete fund totals for the newest daily month (required aggregates are incomplete)"),
    ("manager trees could not be pulled", "manager data"),
    ("total VFMC tree could not be pulled", "the MCRF tabs"),
    ("RiskManager's forecasts could not be pulled", "ex-ante risk"),
    ("Tracking Error dashboard could not be read", "the Tracking Error dashboard"),
)


def warnings_in(stdout: str) -> list[str]:
    """What an update could not refresh, each with the reason the refresh printed, where it gave one."""
    found = []
    lines = stdout.splitlines()
    for phrase, warning in WARNINGS:
        line = next((ln for ln in lines if phrase in ln), None)
        if line is None:
            continue
        why = re.search(r"\((.+)\),? so\b", line)
        found.append(f"{warning} ({why.group(1)[:90]})" if why else warning)
    return found


def keep_log(data: Path, result) -> None:
    """The last update's output, for when the page's message isn't enough."""
    try:
        (data / "refresh.log").write_text(
            f"Update of {time.strftime('%Y-%m-%d %H:%M:%S')}, exit code {result.returncode}\n\n--- output ---\n{result.stdout or ''}"
            f"\n--- errors ---\n{result.stderr or ''}", encoding="utf-8")
    except OSError:
        pass


def refresh_forecast(python: str) -> str | None:
    """Rebuilds the Client Returns Forecast tab's data (client_forecast/data), which has its own Vault pull. It writes
    its files only once the build has worked, so a failure leaves the last ones. None if it worked, else the reason."""
    forecast = HERE / "client_forecast"
    try:
        result = subprocess.run(
            [python, "-u", str(forecast / "refresh_vault_data.py")],
            cwd=forecast, capture_output=True, text=True, encoding="utf-8", errors="replace",
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return str(exc)[:90]
    try:
        (HERE / "data" / "refresh_forecast.log").write_text(
            f"Update of {time.strftime('%Y-%m-%d %H:%M:%S')}, exit code {result.returncode}\n\n--- output ---\n{result.stdout or ''}"
            f"\n--- errors ---\n{result.stderr or ''}", encoding="utf-8")
    except OSError:
        pass
    if result.returncode:
        print("Client Returns Forecast refresh failed:\n" + (result.stderr or "")[-4000:], flush=True)
        return reason(result.stderr or "")[:90] or f"exit code {result.returncode}"
    return None


def sync_settings(data: Path) -> list[str]:
    """Brings data/ and the team's shared settings into step (fcim_shared), so every computer shows the same tabs;
    what the page should hear about."""
    try:
        done = fcim_shared.sync(data)
    except Exception as exc:  # noqa: BLE001 - the settings stay as they are, and the update carries on
        return [f"the team's shared settings ({str(exc)[:90]})"]
    for line in done.lines():
        print(line, flush=True)
    found = [f"the team's shared settings ({p[:90]})" for p in done.problems]
    if done.folder is None and not (data / "mcrf_config.json").exists():
        found.append("the MCRF tabs (the team's shared settings folder is not synced to this computer; see README.md)")
    return found


def refresh() -> None:
    global STATE
    try:
        data = HERE / "data"
        data.mkdir(exist_ok=True)
        python = data_layer_python()
        if not python:
            state = {"status": "error", "message": "This computer's Python for the dashboard has no VFMC Data Layer, so it can't reach "
                     "the Vault. Close the server window and open the dashboard with open_dashboard.cmd, which finds the right "
                     "Python, or set FCIM_PYTHON to it."}
            with LOCK:
                STATE = state
            return
        # Before the pull, so the rebuild uses the team's latest settings.
        shared = sync_settings(data)
        with tempfile.TemporaryDirectory(prefix=".refresh-", dir=data) as out:
            result = subprocess.run(
                [python, "-u", str(HERE / "refresh_fcim_data.py"), "--out-dir", out],
                cwd=HERE, capture_output=True, text=True, encoding="utf-8", errors="replace",
            )
            keep_log(data, result)
            if result.returncode:
                print("Dashboard refresh failed:\n" + result.stderr[-4000:], flush=True)
                why = reason(result.stderr)
                state = {"status": "error", "message": f"Refresh failed{f' ({why})' if why else ''}. The previous dashboard is unchanged. "
                         "Check the Data Vault sign-in, close the Excel check file if it is open, and try again."}
            else:
                warnings = warnings_in(result.stdout)
                for name in ("FCIM VIF returns check.xlsx", "fcim_data.json", "fcim_data.js"):
                    os.replace(Path(out) / name, data / name)
                # The Risk ex-ante tab's dates are a folder of their own, swapped in whole.
                if (Path(out) / "exante").is_dir():
                    old = data / ".exante-old"
                    shutil.rmtree(old, ignore_errors=True)
                    if (data / "exante").exists():
                        os.replace(data / "exante", old)
                    os.replace(Path(out) / "exante", data / "exante")
                    shutil.rmtree(old, ignore_errors=True)
                failed = refresh_forecast(python)
                if failed is not None:
                    warnings.append(f"the Client Returns Forecast tab ({failed})")
                # After it, so the team gets any assessments this update found.
                for w in shared + sync_settings(data):
                    if w not in warnings:
                        warnings.append(w)
                state = {"status": "partial" if warnings else "success",
                         "message": ("Updated, but these could not be refreshed: " + "; ".join(warnings) +
                                     ". Where it can, the last pull stands; data\\refresh.log has the detail."
                                     if warnings else "Dashboard updated with the latest available Vault data.")}
    except (OSError, ValueError) as exc:
        print(f"Dashboard refresh failed: {exc}", flush=True)
        state = {"status": "error", "message": "Refresh failed. Check the server window, close the Excel check file if it is open, and try again."}
    except Exception:
        traceback.print_exc()
        state = {"status": "error", "message": "Refresh failed unexpectedly. Check the server window and try again."}
    with LOCK:
        STATE = state


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def local_request(self):
        host = self.headers.get("Host", "")
        port = self.server.server_address[1]
        return host in (f"127.0.0.1:{port}", f"localhost:{port}")

    def json_response(self, status, value):
        body = json.dumps(value).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/refresh":
            if not self.local_request():
                return self.json_response(403, {"message": "Local requests only."})
            with LOCK:
                return self.json_response(200, STATE.copy())
        if self.path == "/api/info":
            # For the launcher: which folder this server shows, so it can reuse a server already running.
            if not self.local_request():
                return self.json_response(403, {"message": "Local requests only."})
            return self.json_response(200, {"folder": str(HERE), "python": sys.executable})
        super().do_GET()

    def do_POST(self):
        if self.path != "/api/refresh":
            return self.send_error(404)
        origin = urlsplit(self.headers.get("Origin", ""))
        host = self.headers.get("Host", "")
        if (not self.local_request() or origin.scheme != "http" or origin.netloc != host
                or self.headers.get("Content-Type") != "application/json"):
            return self.json_response(403, {"message": "Local dashboard requests only."})
        global STATE
        with LOCK:
            if STATE["status"] == "running":
                return self.json_response(409, STATE.copy())
            STATE = {"status": "running", "message": "Refreshing from the Data Vault. This may take several minutes; a sign-in window may open."}
            threading.Thread(target=refresh, daemon=True).start()
            return self.json_response(202, STATE.copy())

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


def main() -> None:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8082
    handler = partial(NoCacheHandler, directory=str(HERE))
    # 127.0.0.1 so the official figures are not served to other computers on the network
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), handler) as server:
        print(f"Serving the dashboard at http://127.0.0.1:{port}/index.html. Close this window to stop.")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
