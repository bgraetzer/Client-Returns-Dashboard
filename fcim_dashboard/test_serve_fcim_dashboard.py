import http.client
import json
import tempfile
import threading
import time
import unittest
from functools import partial
from pathlib import Path
from unittest.mock import patch
from http.server import ThreadingHTTPServer

import serve_fcim_dashboard as dashboard


class RefreshTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        (self.root / "data").mkdir()
        (self.root / "data" / "fcim_data.js").write_text("old")
        self.here = patch.object(dashboard, "HERE", self.root)
        self.here.start()
        self.python = patch.object(dashboard, "data_layer_python", return_value="python")
        self.python.start()
        # The team's shared settings folder, never the real one.
        self.shared = self.root / "team"
        self.shared.mkdir()
        self.folder = patch.object(dashboard.fcim_shared, "folder", return_value=self.shared)
        self.folder.start()
        dashboard.STATE = {"status": "idle", "message": ""}
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), partial(dashboard.NoCacheHandler, directory=self.tmp.name))
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.host = f"127.0.0.1:{self.server.server_port}"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        self.folder.stop()
        self.python.stop()
        self.here.stop()
        self.tmp.cleanup()

    def request(self, method, origin=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.server.server_port)
        headers = {"Content-Type": "application/json"}
        if origin is not None:
            headers["Origin"] = origin
        connection.request(method, "/api/refresh", body="{}" if method == "POST" else None, headers=headers)
        response = connection.getresponse()
        result = response.status, json.loads(response.read())
        connection.close()
        return result

    def wait(self):
        for _ in range(100):
            status, state = self.request("GET")
            if state["status"] != "running":
                return state
            time.sleep(0.01)
        self.fail("Refresh did not finish")

    def test_only_same_origin_can_start_and_parallel_clicks_are_rejected(self):
        self.assertEqual(self.request("POST", "http://evil.example")[0], 403)
        self.assertEqual(self.request("POST")[0], 403)
        started = threading.Event()
        release = threading.Event()

        def run(*args, **kwargs):
            started.set()
            release.wait(5)
            return type("Result", (), {"returncode": 1, "stderr": "failure", "stdout": ""})()

        with patch.object(dashboard.subprocess, "run", side_effect=run):
            self.assertEqual(self.request("POST", "http://" + self.host)[0], 202)
            self.assertTrue(started.wait(5))
            self.assertEqual(self.request("POST", "http://" + self.host)[0], 409)
            release.set()
            self.assertEqual(self.wait()["status"], "error")
        self.assertEqual((self.root / "data" / "fcim_data.js").read_text(), "old")

    def test_a_python_without_the_data_layer_is_named_and_the_error_says_why(self):
        with patch.object(dashboard, "data_layer_python", return_value=None):
            self.assertEqual(self.request("POST", "http://" + self.host)[0], 202)
            state = self.wait()
        self.assertEqual(state["status"], "error")
        self.assertIn("no VFMC Data Layer", state["message"])
        failed = type("Result", (), {"returncode": 1, "stdout": "", "stderr": "Traceback:\n  ...\nRuntimeError: sign-in was cancelled\n"})()
        with patch.object(dashboard.subprocess, "run", return_value=failed):
            self.request("POST", "http://" + self.host)
            self.assertIn("RuntimeError: sign-in was cancelled", self.wait()["message"])

    def test_success_and_partial_publish_outputs_and_report_warning(self):
        def run(command, **kwargs):
            if command[-1].endswith("refresh_vault_data.py"):
                return type("Result", (), {"returncode": 1, "stdout": "", "stderr": "SystemExit: Missing raw\n"})()
            out = Path(command[-1])
            for name in ("FCIM VIF returns check.xlsx", "fcim_data.json", "fcim_data.js"):
                (out / name).write_text("new")
            return type("Result", (), {"returncode": 0, "stderr": "", "stdout": "required fund aggregates are incomplete\n"
                         "  Gross figures could not be pulled (RuntimeError: 503 (busy)), so the Fees tab and provisional months keep the last pull.\n"})()

        with patch.object(dashboard.subprocess, "run", side_effect=run):
            self.assertEqual(self.request("POST", "http://" + self.host)[0], 202)
            state = self.wait()
        self.assertEqual(state["status"], "partial")
        self.assertIn("required aggregates are incomplete", state["message"])
        self.assertIn("fees and provisional returns (RuntimeError: 503 (busy))", state["message"])
        self.assertIn("the Client Returns Forecast tab (SystemExit: Missing raw)", state["message"])
        self.assertEqual((self.root / "data" / "fcim_data.js").read_text(), "new")
        self.assertIn("Gross figures could not be pulled", (self.root / "data" / "refresh.log").read_text(encoding="utf-8"))

    def test_an_update_also_refreshes_the_client_returns_forecast(self):
        calls = []

        def run(command, **kwargs):
            calls.append((command[-1], kwargs.get("cwd")))
            if not command[-1].endswith("refresh_vault_data.py"):
                for name in ("FCIM VIF returns check.xlsx", "fcim_data.json", "fcim_data.js"):
                    (Path(command[-1]) / name).write_text("new")
            return type("Result", (), {"returncode": 0, "stderr": "", "stdout": ""})()

        with patch.object(dashboard.subprocess, "run", side_effect=run):
            self.request("POST", "http://" + self.host)
            state = self.wait()
        self.assertEqual(state["status"], "success")
        self.assertEqual(calls[-1], (str(self.root / "client_forecast" / "refresh_vault_data.py"), self.root / "client_forecast"))

    def test_an_update_takes_the_team_settings_first_and_shares_the_assessments_it_found(self):
        (self.shared / "mcrf_config.json").write_text('{"wop": {}}', encoding="utf-8")
        seen = {}

        def run(command, **kwargs):
            if not command[-1].endswith("refresh_vault_data.py"):
                seen["config"] = (self.root / "data" / "mcrf_config.json").exists()
                (self.root / "data" / "manager_assessments.json").write_text('{"versions": []}', encoding="utf-8")
                for name in ("FCIM VIF returns check.xlsx", "fcim_data.json", "fcim_data.js"):
                    (Path(command[-1]) / name).write_text("new")
            return type("Result", (), {"returncode": 0, "stderr": "", "stdout": ""})()

        with patch.object(dashboard.subprocess, "run", side_effect=run):
            self.request("POST", "http://" + self.host)
            self.assertEqual(self.wait()["status"], "success")
        self.assertTrue(seen["config"])
        self.assertTrue((self.shared / "manager_assessments.json").exists())

        (self.root / "data" / "mcrf_config.json").unlink()
        with patch.object(dashboard.fcim_shared, "folder", return_value=None), \
                patch.object(dashboard.subprocess, "run", side_effect=run):
            self.request("POST", "http://" + self.host)
            state = self.wait()
        self.assertEqual(state["status"], "partial")
        self.assertIn("the MCRF tabs (the team's shared settings folder is not synced to this computer", state["message"])


if __name__ == "__main__":
    unittest.main()
