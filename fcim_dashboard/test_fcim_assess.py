"""Tests for reading the qualitative assessment workbooks, keeping every version and matching them to managers.
Every workbook here is made up."""
import datetime as dt
import os
import tempfile
import time
import unittest
from pathlib import Path

import openpyxl

import fcim_assess as fas


def template_book(path: Path, score: float = 4) -> None:
    """The older template: categories, considerations and their explanation, a combined Total and two asset class
    columns sharing one commentary column; one total is a formula with no figure saved, the other a figure."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Template"
    ws["A2"], ws["C2"], ws["D1"], ws["D2"] = "Assessment Considerations", "Explanation", "Example Manager", "Total"
    ws["E2"], ws["F2"], ws["G2"] = "Private Credit", "Hedge Funds", "Assessment"
    rows = [("Governance", "Assessment of overall governance", "Why governance matters", 6, 8, "Board is sound"),
            ("Reputation", "Current reputational rating", "Why reputation matters", 8, 8, "Well regarded"),
            ("Team", "Key person clauses", "Why key people matter", score, 6, "Two key people")]
    for i, (cat, name, why, e, f, text) in enumerate(rows, start=5):
        ws[f"A{i}"], ws[f"B{i}"], ws[f"C{i}"], ws[f"E{i}"], ws[f"F{i}"], ws[f"G{i}"] = cat, name, why, e, f, text
        ws[f"D{i}"] = (e + f) / 2
    ws["A8"], ws["E8"], ws["F8"], ws["D8"] = "Total", "=AVERAGE(E5:E7)-1", 6.25, 5.75
    wb.save(path)


def sheet_book(path: Path) -> None:
    """The newer sheet per manager: two asset classes each followed by its commentary, a column that copies another,
    and reviewers' notes beyond them."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Example Co"
    ws["B3"], ws["D2"], ws["D3"], ws["E3"] = "Assessment Considerations", "Example Co - Australian Equities", "Equities", "Assessment"
    ws["G2"], ws["G3"], ws["H3"] = "Example Co - Infrastructure", "Infra", "Assessment"
    rows = [("Governance", "Assessment of overall governance", 9, "Good", 7, "Fine", "Checked by risk"),
            ("Team", "Key person risk (and clauses)", 7, "Ok", 5, "Watch", ""),
            ("", "Depth of talent", 8, "Deep", 6, "Thin", "")]
    for i, (cat, name, d, e, g, h, j) in enumerate(rows, start=4):
        ws[f"B{i}"], ws[f"C{i}"], ws[f"D{i}"], ws[f"E{i}"], ws[f"F{i}"] = cat, name, d, e, f"=D{i}"
        ws[f"G{i}"], ws[f"H{i}"] = g, h
        if j:
            ws[f"J{i}"] = j
    ws["B7"], ws["D7"], ws["G7"] = "Total", 8, 6
    wb.save(path)


def stamp(path: Path, day: str) -> None:
    t = time.mktime(dt.datetime.fromisoformat(day + "T12:00:00").timetuple())
    os.utime(path, (t, t))


class ReadTests(unittest.TestCase):
    def test_both_layouts_shared_commentary_copies_notes_and_totals(self):
        with tempfile.TemporaryDirectory() as d:
            p1, p2 = Path(d) / "a.xlsx", Path(d) / "b.xlsx"
            template_book(p1)
            sheet_book(p2)
            old, why = fas.read_workbook(p1)
            new, _ = fas.read_workbook(p2)
        cls_ = {x["col"]: x for x in old if x["kind"] == "class"}
        self.assertEqual(sorted(cls_), ["E", "F"])
        self.assertEqual({x["label"] for x in cls_.values()}, {"Example Manager"})
        # One commentary column after two score columns is both of theirs.
        self.assertEqual([i["text"] for i in cls_["F"]["items"]], ["Board is sound", "Well regarded", "Two key people"])
        self.assertEqual(cls_["E"]["items"][0]["text"], "Board is sound")
        # A total saved as a formula alone is worked out as the formula says: the average less 1.
        self.assertEqual((cls_["E"]["total"], cls_["E"]["less"]), (5.0, 1.0))
        self.assertEqual((cls_["F"]["total"], cls_["F"]["less"]), (6.25, 0.0))
        self.assertEqual(why["governance"], "Why governance matters")
        comb = [x for x in old if x["kind"] == "combined"]
        self.assertEqual([(c["total"], [p["w"] for p in c["parts"]]) for c in comb], [(5.75, [0.5, 0.5])])
        # The newer layout: the copying column is not an assessment, and the notes stay with their rows.
        got = {x["col"]: x for x in new if x["kind"] == "class"}
        self.assertEqual(sorted(got), ["D", "G"])
        self.assertEqual(got["D"]["label"], "Example Co - Australian Equities")
        self.assertEqual([i["text"] for i in got["G"]["items"]], ["Fine", "Watch", "Thin"])
        self.assertEqual([i["key"] for i in got["G"]["items"]], ["governance", "key_person", "depth"])
        self.assertEqual(got["D"]["items"][0]["note"], "Checked by risk")
        self.assertEqual(got["D"]["items"][2]["cat"], "Team")


class KeepTests(unittest.TestCase):
    def test_every_version_is_kept_and_the_same_content_counts_once(self):
        with tempfile.TemporaryDirectory() as d:
            src = Path(d) / "folder"
            src.mkdir()
            a, b = src / "Example 2023.xlsx", src / "Example copy.xlsx"
            template_book(a)
            template_book(b)
            stamp(a, "2023-11-24")
            stamp(b, "2025-06-18")
            store = fas.load_store(Path(d))
            fas.scan(src, store, today="2026-12-01")
            pc = [v for v in store["versions"] if v["kind"] == "class" and v["header"] == "Private Credit"]
            self.assertEqual(len(pc), 1)
            self.assertEqual(sorted(s["file"] for s in pc[0]["sources"]), ["Example 2023.xlsx", "Example copy.xlsx"])
            # A score changes in one workbook: the new version is added and the old one kept, still in the other.
            template_book(b, score=9)
            stamp(b, "2026-11-23")
            fas.scan(src, store, today="2026-12-07")
            pc = [v for v in store["versions"] if v["kind"] == "class" and v["header"] == "Private Credit"]
            self.assertEqual(len(pc), 2)
            first = next(v for v in pc if any(s["file"] == "Example 2023.xlsx" for s in v["sources"]))
            self.assertEqual({s["file"]: s["present"] for s in first["sources"]},
                             {"Example 2023.xlsx": True, "Example copy.xlsx": False})
            # A workbook removed: what it held stays on record.
            a.unlink()
            fas.scan(src, store, today="2026-12-08")
            fas.save_store(Path(d), store)
            kept = fas.load_store(Path(d))
            again = next(v for v in kept["versions"] if v["id"] == first["id"])
            self.assertFalse(any(s["present"] for s in again["sources"]))
            self.assertEqual(again["items"][2]["score"], 4)


class MatchTests(unittest.TestCase):
    def test_each_assessment_finds_its_manager_and_class_and_the_latest_is_current(self):
        with tempfile.TemporaryDirectory() as d:
            src = Path(d) / "folder"
            src.mkdir()
            for name, day in (("Old.xlsx", "2023-11-24"), ("New.xlsx", "2026-11-23")):
                sheet_book(src / name)
                stamp(src / name, day)
            # The newer workbook scores the equities differently.
            wb = openpyxl.load_workbook(src / "New.xlsx")
            wb.active["D4"] = 10
            wb.save(src / "New.xlsx")
            stamp(src / "New.xlsx", "2026-11-23")
            template_book(src / "Other.xlsx")
            stamp(src / "Other.xlsx", "2024-03-01")
            parents = [{"name": "Example Co Investors", "kind": "external", "group": 0},
                       {"name": "Example Manager Capital", "kind": "external", "group": 1},
                       {"name": "VFMC", "kind": "internal", "group": None}]
            lines = [{"parent": 0, "cls": "AE", "v": [1.0]}, {"parent": 0, "cls": "IN", "v": [1.0]},
                     {"parent": 1, "cls": "PC", "v": [1.0]}, {"parent": 1, "cls": "HF", "v": [1.0]}]
            cfg = {"assessments": {"folder": str(src)}}
            page, check = fas.build(Path(d), cfg, parents, lines, ["2026-10"])
        got = {(a["p"], a["cls"], a["date"]): a for a in page["list"]}
        self.assertEqual(sorted(got), [(0, "AE", "2023-11-24"), (0, "AE", "2026-11-23"), (0, "IN", "2023-11-24"),
                                       (1, "HF", "2024-03-01"), (1, "PC", "2024-03-01")])
        # "Equities" is Australian, where the manager is held; the newer equities assessment is current.
        self.assertTrue(got[(0, "AE", "2026-11-23")]["current"])
        self.assertFalse(got[(0, "AE", "2023-11-24")]["current"])
        self.assertEqual(got[(0, "AE", "2026-11-23")]["due"], "2027-11")
        # The infrastructure assessment is the same in both workbooks, so it counts once, dated by the earlier.
        self.assertEqual(len(got[(0, "IN", "2023-11-24")]["sources"]), 2)
        # The workbook's total is the score; the average of its criteria stays beside it.
        pc = got[(1, "PC", "2024-03-01")]
        self.assertEqual((pc["score"], pc["average"], pc["less"]), (5.0, 6.0, 1.0))
        self.assertEqual(page["unmatched"], [])
        self.assertEqual(check["status"], "pass")


def table_book(path: Path) -> None:
    """A table across managers: scores only, a manager's listed column left out, a second block below the first."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Sheet1"
    ws["A2"], ws["C2"], ws["E2"] = "Manager", "Example Manager", "Example Co"
    ws["A3"], ws["C3"], ws["D3"], ws["E3"] = "Asset Class", "Private Credit", "Hedge Funds", "Equities"
    ws["E4"] = "Listed"
    rows = [("Assessment of overall governance", 7, 8, 9), ("Current reputational rating", 6, 8, 9),
            ("Key person clauses", 5, 7, 9)]
    for i, (name, c, d_, e) in enumerate(rows, start=5):
        ws[f"B{i}"], ws[f"C{i}"], ws[f"D{i}"], ws[f"E{i}"] = name, c, d_, e
    ws["A8"], ws["C8"], ws["D8"], ws["E8"] = "Total", 6, 7.67, 9
    ws["A10"], ws["B10"], ws["C10"] = "Manager", "Assessment of overall governance", 1
    wb.save(path)


def initials_book(path: Path) -> None:
    """A template named by the manager's initials, a leftover name above its column, and no asset class: the
    commentary names a fund by its initials."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Template"
    ws["A2"], ws["C2"], ws["D1"], ws["D2"], ws["E2"] = "Assessment Considerations", "Explanation", "Other Name", "EMC", "Assessment"
    rows = [("Governance", "Assessment of overall governance", 8, "ABF IV is run well"),
            ("Reputation", "Current reputational rating", 9, "Well regarded"),
            ("Team", "Key person clauses", 7, "Two key people")]
    for i, (cat, name, d_, text) in enumerate(rows, start=5):
        ws[f"A{i}"], ws[f"B{i}"], ws[f"D{i}"], ws[f"E{i}"] = cat, name, d_, text
    ws["A8"], ws["D8"] = "Total", 8
    wb.save(path)


class CheckTests(unittest.TestCase):
    def test_tables_initials_and_classes_from_commentary_are_flagged(self):
        with tempfile.TemporaryDirectory() as d:
            src = Path(d) / "folder"
            src.mkdir()
            table_book(src / "Table.xlsx")
            stamp(src / "Table.xlsx", "2023-11-13")
            initials_book(src / "EMC.xlsx")
            stamp(src / "EMC.xlsx", "2026-06-25")
            got, _ = fas.read_workbook(src / "Table.xlsx")
            # The listed column is left out, and the second block below the first Total is not read.
            self.assertEqual([(x["label"], x["header"], x["n"], x.get("table")) for x in got],
                             [("Example Manager", "Private Credit", 3, True), ("Example Manager", "Hedge Funds", 3, True)])
            emc, _ = fas.read_workbook(src / "EMC.xlsx")
            # The column's own heading names the manager, not the name left above it.
            self.assertEqual((emc[0]["label"], emc[0]["others"]), ("EMC", ["Other Name"]))
            parents = [{"name": "Example Manager Capital", "kind": "external", "group": 0}]
            lines = [{"parent": 0, "cls": "PC", "name": "Alpha Beta Fund IV", "v": [1.0]},
                     {"parent": 0, "cls": "HF", "name": "Example Macro [USD]", "v": [1.0]}]
            page, _ = fas.build(Path(d), {"assessments": {"folder": str(src)}}, parents, lines, ["2026-10"])
        got = {(a["cls"], a["date"]): a for a in page["list"]}
        full = got[("PC", "2026-06-25")]
        self.assertEqual({c["k"] for c in full["checks"]}, {"initials", "text", "others"})
        self.assertTrue(full["current"])
        # Scores alone are for reference where there is a full assessment, and in use where there is none.
        self.assertTrue(got[("PC", "2023-11-13")]["ref"])
        self.assertFalse(got[("PC", "2023-11-13")]["current"])
        self.assertTrue(got[("HF", "2023-11-13")]["current"])
        self.assertEqual([c["k"] for c in got[("HF", "2023-11-13")]["checks"]], ["table"])


if __name__ == "__main__":
    unittest.main()
