import json
import os
import stat
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import fcim_shared as shared


def write(path: Path, value, age: float = 0) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value), encoding="utf-8")
    then = time.time() - age
    os.utime(path, (then, then))


def read(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


class SyncTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.data = Path(self.tmp.name) / "data"
        self.team = Path(self.tmp.name) / "team"
        self.data.mkdir()
        self.team.mkdir()

    def tearDown(self):
        self.tmp.cleanup()

    def test_a_new_computer_takes_the_team_settings_and_a_newer_edit_here_is_shared_with_a_backup(self):
        write(self.team / "mcrf_config.json", {"wop": {"limit": 10}}, age=60)
        done = shared.sync(self.data, self.team, stamp="s1")
        self.assertEqual(done.pulled, ["mcrf_config.json"])
        self.assertEqual(read(self.data / "mcrf_config.json"), {"wop": {"limit": 10}})
        self.assertEqual(shared.sync(self.data, self.team).lines()[0][:30], "Settings are in step with the ")

        write(self.data / "mcrf_config.json", {"wop": {"limit": 12}})
        done = shared.sync(self.data, self.team, stamp="s2")
        self.assertEqual((done.pulled, done.pushed), ([], ["mcrf_config.json"]))
        self.assertEqual(read(self.team / "mcrf_config.json"), {"wop": {"limit": 12}})
        self.assertEqual(read(self.data / "shared_backup" / "mcrf_config.s2.shared.json"), {"wop": {"limit": 10}})

    def test_an_unfilled_template_or_a_broken_file_is_never_shared(self):
        template = json.loads((shared.HERE / "mcrf_config.template.json").read_text(encoding="utf-8-sig"))
        write(self.team / "mcrf_config.json", {"wop": {"limit": 10}}, age=60)
        write(self.data / "mcrf_config.json", template)
        self.assertEqual(shared.sync(self.data, self.team).pulled, ["mcrf_config.json"])
        self.assertEqual(read(self.team / "mcrf_config.json"), {"wop": {"limit": 10}})
        self.assertEqual(read(self.data / "mcrf_config.json"), {"wop": {"limit": 10}})

        (self.data / "manager_groups.json").write_text("{ half written", encoding="utf-8")
        done = shared.sync(self.data, self.team)
        self.assertFalse((self.team / "manager_groups.json").exists())
        self.assertIn("manager_groups.json in data is not valid JSON", done.problems[0])

    def test_the_kept_assessments_from_both_computers_are_merged(self):
        def source(first, last):
            return {"file": "A.xlsx", "sheet": "S", "col": "D", "modified": f"m{first}", "firstSeen": first,
                    "lastSeen": last, "present": True}

        write(self.data / shared.STORE, {"updated": "2026-12-09T10:00:00", "criteria": {"team": "Team"},
                                         "versions": [{"id": "a", "sources": [source("2026-12-08", "2026-12-09")]},
                                                      {"id": "b", "sources": []}]})
        write(self.team / shared.STORE, {"updated": "2026-12-01T10:00:00", "criteria": {"fees": "Fees"},
                                         "versions": [{"id": "a", "sources": [source("2026-11-01", "2026-12-01")]},
                                                      {"id": "c", "sources": []}]})
        done = shared.sync(self.data, self.team)
        self.assertEqual((done.pulled, done.pushed), ([shared.STORE], [shared.STORE]))
        merged = read(self.data / shared.STORE)
        self.assertEqual(merged, read(self.team / shared.STORE))
        self.assertEqual([v["id"] for v in merged["versions"]], ["a", "b", "c"])
        kept = merged["versions"][0]["sources"][0]
        self.assertEqual((kept["firstSeen"], kept["modified"], kept["lastSeen"]), ("2026-11-01", "m2026-11-01", "2026-12-09"))
        self.assertEqual(set(merged["criteria"]), {"team", "fees"})

        # Another computer's refresh only restamps when it last saw them: kept in step, but nothing new to rebuild for.
        merged["updated"] = "2026-12-10T09:00:00"
        merged["versions"][0]["sources"][0]["lastSeen"] = "2026-12-10"
        write(self.team / shared.STORE, merged)
        done = shared.sync(self.data, self.team)
        self.assertEqual((done.pulled, done.pushed), ([], []))
        self.assertEqual(read(self.data / shared.STORE)["updated"], "2026-12-10T09:00:00")

    def test_a_view_only_shared_copy_is_taken_but_never_written_and_its_read_only_flag_stays_behind(self):
        write(self.team / "manager_map.json", {"map": 1}, age=60)
        os.chmod(self.team / "manager_map.json", stat.S_IREAD)
        try:
            self.assertEqual(shared.sync(self.data, self.team).pulled, ["manager_map.json"])
            self.assertTrue(os.access(self.data / "manager_map.json", os.W_OK))
            write(self.data / "manager_map.json", {"map": 2})
            done = shared.sync(self.data, self.team)
            self.assertEqual(done.pushed, [])
            self.assertIn("view-only", done.problems[0])
            self.assertEqual(read(self.team / "manager_map.json"), {"map": 1})
        finally:
            os.chmod(self.team / "manager_map.json", stat.S_IREAD | stat.S_IWRITE)

    def test_folders_are_found_wherever_this_computer_syncs_the_teams_files(self):
        home = Path(self.tmp.name)
        library = home / "OneDrive - Org" / "Team files"
        settings = library.joinpath(*shared.PLACE)
        settings.mkdir(parents=True)
        workbooks = library / "Portfolio Risk" / "Concentration Risk" / "Manager Assessments"
        workbooks.mkdir(parents=True)
        with patch.object(shared, "roots", return_value=[home / "OneDrive - Org", library]), \
                patch.dict(os.environ, {"FCIM_SHARED": ""}), patch.object(shared, "_saved", return_value=None):
            self.assertEqual(shared.folder(), settings)
            # Written on another computer, under another user and the library's other name.
            other = r"C:\Users\Someone\OneDrive - Org\PRS\Portfolio Risk\Concentration Risk\Manager Assessments"
            self.assertEqual(shared.locate(other), workbooks)
            self.assertIsNone(shared.locate(r"C:\Users\Someone\Elsewhere\Manager Assessments"))
        # The settings folder synced on its own ("<site> - <folder>"), and a shortcut at the top of OneDrive.
        synced = home / "Org" / "PRS - FCIM dashboard settings"
        synced.mkdir(parents=True)
        shortcut = home / "OneDrive - Org" / "Manager Assessments"
        shortcut.mkdir(parents=True)
        with patch.object(shared, "roots", return_value=[home / "OneDrive - Org", home / "Org", synced, shortcut]), \
                patch.dict(os.environ, {"FCIM_SHARED": ""}), patch.object(shared, "_saved", return_value=None):
            self.assertEqual(shared.folder(), synced)
            self.assertEqual(shared.locate(r"C:\Users\Someone\OneDrive - Org\Manager Assessments"), shortcut)
        with patch.object(shared, "roots", return_value=[]), patch.object(shared, "_saved", return_value=None), \
                patch.dict(os.environ, {"FCIM_SHARED": str(self.team)}):
            self.assertEqual(shared.folder(), self.team)


if __name__ == "__main__":
    unittest.main()
