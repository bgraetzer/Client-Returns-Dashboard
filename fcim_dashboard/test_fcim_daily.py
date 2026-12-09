import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
import pandas as pd

import fcim_daily as daily
import fcim_exante
import fcim_managers
import fcim_mcrf
import fcim_risk
import fcim_vault as fv
import refresh_fcim_data as refresh


class KeepLastPullTests(unittest.TestCase):
    def test_gross_and_daily_pulls_that_fail_twice_keep_the_last_pull(self):
        with tempfile.TemporaryDirectory() as tmp:
            raw = Path(tmp)
            old = [{"file": fv.gross_file(t), "lastMonth": "2026-09-30"} for t in fv.GROSS_TREES]
            old.append({"file": fv.DAILY_FILE, "lastMonth": "2026-11-27"})
            for p in old:
                (raw / p["file"]).write_text("old")
            (raw / "manifest.json").write_text(json.dumps({"pulls": old}))
            perf = pd.DataFrame([{**{c: None for c in fv.PERF_COLUMNS}, "endDate": "2026-10-31"}])
            tries = []

            def run(vault, build, to_month):
                sql = build(to_month)
                if "RETURN_TYPE_CODE='501'" in sql:
                    tries.append(sql)
                    raise RuntimeError("busy")
                return perf, sql, 0.0

            with patch.object(fv, "Vault", return_value=type("V", (), {"auth_mode": "test"})()), \
                    patch.object(fv, "_run", side_effect=run), patch.object(fv.time, "sleep"), \
                    patch.object(fcim_risk, "pull", return_value={"file": "risk.csv"}), \
                    patch.object(fcim_managers, "pull", return_value=[]), patch.object(fcim_mcrf, "pull", return_value=[]), \
                    patch.object(fcim_exante, "pull", return_value=[]), \
                    patch.object(fv, "latest_common", return_value=("2026-10-31", [])), \
                    patch.object(fv, "pull_daily", side_effect=RuntimeError("timed out")):
                manifest = fv.pull(raw, "2026-10-31")
            self.assertEqual(len(tries), 2)
            files = {p["file"] for p in manifest["pulls"]}
            for p in old:
                self.assertEqual((raw / p["file"]).read_text(), "old")
                self.assertIn(p["file"], files)


class ProvisionalSpanTests(unittest.TestCase):
    def test_incomplete_month_uses_latest_recognised_valid_date(self):
        rows = pd.DataFrame([
            {"entityId": daily.fs.VIF, "m": "2026-12", "day": "2026-12-01", daily.R: 0.1},
            {"entityId": daily.fs.VIF, "m": "2026-12", "day": "2026-12-03", daily.R: 0.2},
            {"entityId": daily.fs.FCIM, "m": "2026-12", "day": "2026-12-04", daily.R: None},
            {"entityId": "unknown", "m": "2026-12", "day": "2026-12-05", daily.R: 1.0},
        ])
        result = daily.span_of(rows, "2026-12")
        self.assertEqual(result["asof"], "2026-12-03")
        self.assertTrue(result["incomplete"])
        self.assertFalse(result["complete"])
        self.assertAlmostEqual(result["share"], 3 / 31)

    def test_common_fund_date_wins_over_newer_individual(self):
        rows = pd.DataFrame([
            *[{"entityId": e, "m": "2026-12", "day": "2026-12-02", daily.R: 0.1} for e in daily.KEY],
            {"entityId": daily.fs.VIF, "m": "2026-12", "day": "2026-12-03", daily.R: 0.2},
        ])
        result = daily.span_of(rows, "2026-12")
        self.assertEqual(result["asof"], "2026-12-02")
        self.assertFalse(result["incomplete"])

    def test_month_rollover_and_unrecognised_values(self):
        rows = pd.DataFrame([
            {"entityId": daily.fs.VIF, "m": "2027-07", "day": "2027-07-02", daily.R: 0.4},
            {"entityId": "unknown", "m": "2027-08", "day": "2027-08-03", daily.R: 1.0},
        ])
        self.assertEqual([s["month"] for s in daily.months_after({"daily": rows}, "2027-06-30")], ["2027-07"])
        self.assertIsNone(daily.span_of(rows, "2027-08"))

    def test_reconstruction_requires_every_expected_member(self):
        rows = pd.DataFrame([
            {"entityId": "a", "day": "2026-12-01", "ONE_DAY_ROR": 1.0,
             "BMV_WITH_ACCRUALS": 100.0, "EMV_WITH_ACCRUALS": 101.0,
             "updateTimestamp": "2026-12-01 10:00:00"},
        ])
        self.assertIsNone(daily._parts_days(rows, ("a", "missing")))
        self.assertAlmostEqual(daily._parts_days(rows, ("a",)).iloc[0]["cover"], 1.0)
        rows.loc[0, "BMV_WITH_ACCRUALS"] = np.nan
        self.assertIsNone(daily._parts_days(rows, ("a",)))

    def test_strict_benchmark_does_not_ignore_missing_weight(self):
        est = {"a": {"b": 1.0}}
        saa = {"a": 70.0, "b": 30.0}
        self.assertTrue(np.isnan(daily._weighted(est, saa, ("a", "b"), strict=True)))
        self.assertEqual(daily._weighted(est, saa, ("a", "b")), 1.0)

    def test_missing_fund_totals_do_not_become_combined_figures(self):
        def total(*_):
            return {"r": np.array([1.0, 2.0]), "b": np.array([0.5, 1.0]),
                    "share": {"VIF": np.array([0.1, 1.0])},
                    "parts": {"VIF": {"r": np.array([1.0, 2.0])}},
                    "whole": {}, "prov": np.array([False, False]), "src": {"r": ["o", "o"]}}

        def attribution(*_):
            return {"classes": [{"r": np.array([1.0, 2.0]), "held": np.array([True, True]),
                                 "marks": ["", "p"]}]}

        with patch.object(refresh.fs, "total", side_effect=total), \
             patch.object(refresh.fa, "attribution", side_effect=attribution):
            result = refresh.calculate({}, ["2026-11", "2026-12"], {"2026-12"})
        for basis in result.values():
            self.assertTrue(np.isnan(basis["total"]["r"][1]))
            self.assertTrue(np.isnan(basis["total"]["share"]["VIF"][1]))
            self.assertEqual(basis["total"]["parts"]["VIF"]["r"][1], 2.0)
            self.assertTrue(np.isnan(basis["attribution"]["classes"][0]["r"][1]))
            self.assertFalse(basis["attribution"]["classes"][0]["held"][1])
            self.assertEqual(basis["total"]["r"][0], 1.0)


if __name__ == "__main__":
    unittest.main()


class EstimatedFeeTests(unittest.TestCase):
    def test_estimated_month_takes_recent_official_average(self):
        import fcim_fees as ff
        d = np.array([0.1, 0.3, np.nan, 9.9])
        official = np.array([True, True, False, False])
        est = np.array([False, False, True, False])
        out = ff._fill(d, official, est)
        self.assertAlmostEqual(out[2], 0.2)
        self.assertEqual(out[3], 9.9)
        self.assertTrue(np.isnan(d[2]))

    def test_no_estimates_leaves_gaps_alone(self):
        import fcim_fees as ff
        d = np.array([0.1, np.nan])
        self.assertIs(ff._fill(d, np.array([True, False]), None), d)
