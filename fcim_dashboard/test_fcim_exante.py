"""Tests for fcim_exante.py: which dates get full detail, the position tree adding up to RiskManager's totals, the
Tracking Error dashboard's rows, and a whole build from made-up extracts. Names and figures are placeholders."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np
import pandas as pd

import fcim_exante as fx

M = fx.M


def row(entity, level, name, dic=fx.AC, day="2030-03-29", **vals):
    out = {"begin_effective_date": day, "entity_id": entity, "Entity Name": entity, "Entity Long Name": entity,
           "dictionaryName": dic, "Level": level, "Name": name, "perf_freq_code": "M"}
    for k, v in vals.items():
        out[M.get(k, k)] = v
    return out


def snapshot(day="2030-03-29"):
    """Two asset classes; Alpha's manager holds Sec 1 twice (two clients) and Sec 2; Beta's holds Sec 1."""
    p = lambda cls, st, mgr, isin, pv, isd, i99, beta=1.0, gfc=-0.2: row(  # noqa: E731
        fx.ACTUAL, 3, isin, day=day, pv=pv, isd=isd, i99=i99, i95=i99 / 10, beta=beta, dv01=-pv * 1e-5,
        **{"VFMC_Asset Class": cls, "VFMC_Strategy": st, "VFMC_ManagerName": mgr, "ISIN": isin, "VFMC_SecurityName": f"Name {isin}",
           fx.STRESS[0][1]: pv * gfc})
    pos = [p("Alpha", "One", "Mgr A", "X1", 300, 3, 9), p("Alpha", "One", "Mgr A", "X1", 100, 1, 3),
           p("Alpha", "One", "Mgr A", "X2", 200, 1, 2, beta=0.5), p("Beta", "Two", "Mgr A", "X1", 400, 1, 1, beta=0.0, gfc=0.05)]
    tot = row(fx.ACTUAL, -1, "Total", day=day, pv=1000, isd=6, i99=15, i95=1.5, vol=20.8, v99=15, v95=1.5,
              beta=0.65, dv01=-0.01, **{fx.STRESS[0][1]: -100})
    l0 = [row(fx.ACTUAL, 0, "Alpha", day=day, vol=19, v99=14), row(fx.ACTUAL, 0, "Beta", day=day, vol=3, v99=1)]
    l1 = [row(fx.ACTUAL, 1, "One", day=day, vol=19, **{"VFMC_Asset Class": "Alpha"})]
    cl = [row(fx.ACTUAL, 0, "P", dic=fx.CISPOS, day=day, pv=600, isd=4, vol=13, **{"VFMC_ClientInvestmentStrategy": "P"}),
          row(fx.ACTUAL, 1, "Alpha", dic=fx.CISPOS, day=day, pv=360, isd=3, **{"VFMC_ClientInvestmentStrategy": "P", "VFMC_Asset Class": "Alpha"})]
    ref = [row(fx.SAA_ACTUAL, -1, "Total", day=day, pv=1000, vol=20, v99=14),
           row(fx.SAA_ACTUAL, 0, "Alpha", day=day, pv=550, isd=5), row(fx.SAA_BENCH, -1, "Total", day=day, pv=1000, vol=15, v99=10)]
    return pd.DataFrame(pos + [tot] + l0 + l1 + cl + ref)


class Text(unittest.TestCase):
    def test_a_non_breaking_space_read_as_latin_1_is_a_space(self):
        got = fx._text(pd.DataFrame({"n": ["Fund II (AIV) \u00c2\u00a0", "A|B", "  "]}), "n")
        self.assertEqual(got.tolist()[:2], ["Fund II (AIV)", "A/B"])
        self.assertTrue(pd.isna(got.iloc[2]))


class Dates(unittest.TestCase):
    def test_month_ends_wednesdays_and_the_latest(self):
        days = ["2030-01-30", "2030-01-31", "2030-02-27", "2030-02-28", "2030-03-01", "2030-03-04"]
        refs = ["2030-01-30", "2030-01-31", "2030-02-27", "2030-02-28"]
        got = fx.snapshot_dates(days, refs, snap_from="2030-01-01", weeks=1)
        self.assertEqual(got, ["2030-01-31", "2030-02-27", "2030-02-28", "2030-03-04"])
        self.assertEqual(fx.ref_date_for("2030-03-04", refs), "2030-02-28")
        self.assertIsNone(fx.ref_date_for("2029-12-31", refs))


class Tree(unittest.TestCase):
    def test_positions_add_up_and_a_security_is_merged_across_holdings(self):
        snap = snapshot()
        pos = fx._positions(snap)
        tree = fx._tree(snap, pos)
        cls = {n["n"]: n for n in tree if n["kind"] == "cls"}
        self.assertEqual(cls["Alpha"]["pv"], 600)
        self.assertEqual(cls["Alpha"]["isd"], 5)
        self.assertEqual(cls["Alpha"]["sa"]["vol"], 19)
        self.assertAlmostEqual(cls["Alpha"]["bpv"], 500)
        secs = [n for n in tree if n["kind"] == "sec" and n["id"].startswith("c:Alpha|")]
        x1 = next(n for n in secs if n["id"].endswith("I:X1"))
        self.assertEqual((x1["pv"], x1["cnt"], x1["n"]), (400, 2, "Name X1"))
        checks = fx._check("2030-03-29", fx._total(snap), tree, None, None)
        self.assertTrue(all(abs(c["gap"]) < 0.5 and c["status"] == "ok" for c in checks), checks)
        self.assertEqual(next(c for c in checks if c["what"].startswith("Positions' value"))["gap"], 0)
        look = fx._pos_file(pos)
        self.assertEqual(len(look["rows"]["p"]), 3)
        self.assertEqual(sum(look["rows"]["pv"]), 1000)
        self.assertEqual(look["names"][look["keys"].index("I:X1")], "Name X1")
        stocks = fx._stocks(pos)
        self.assertEqual(next(s for s in stocks if s["id"] == "I:X1")["pv"], 800)
        self.assertEqual(next(s for s in stocks if s["id"] == "I:X1")["nm"], 1)
        clients = fx._clients(snap, {"P": "Client P"})
        self.assertEqual([c["n"] for c in clients if c["kind"] == "client"], ["Client P"])
        refs = fx._refs(snap, {})
        self.assertEqual(refs[fx.SAA_ACTUAL]["cls"][0]["pv"], 550)

    def test_a_swap_s_exposure_is_its_equity_leg(self):
        leg = lambda ne, beta: row(fx.ACTUAL, 3, "SW1", pv=1, isd=0.1, i99=0.2, beta=beta, nexp=ne, **{  # noqa: E731
            "VFMC_Asset Class": "Alpha", "VFMC_Strategy": "One", "VFMC_ManagerName": "Mgr A", "Ticker": "SW1",
            "VFMC_Instrument_Type": "Total return swap"})
        bill = row(fx.ACTUAL, 3, "BB1", pv=0, isd=0.1, i99=0.2, beta=0, nexp=6e9, dv01=-1.5e5, **{
            "VFMC_Asset Class": "Alpha", "VFMC_Strategy": "One", "VFMC_ManagerName": "Mgr A", "Ticker": "BB1",
            "VFMC_SecurityName": "90-DAY BANK BILL Mar27", "VFMC_Instrument_Type": "Future"})
        snap = pd.concat([snapshot(), pd.DataFrame([leg(5.7e7, 1.01), leg(-5.6e7, -0.01), bill])], ignore_index=True)
        look = fx._pos_file(fx._positions(snap))
        j = look["rows"]["k"].index(look["keys"].index("T:SW1"))
        self.assertEqual(look["rows"]["ne"][str(j)], 57000000)
        # A bank bill future's exposure is its face value: it is kept at its value.
        b = look["rows"]["k"].index(look["keys"].index("T:BB1"))
        self.assertNotIn(str(b), look["rows"]["ne"])


class Repairs(unittest.TestCase):
    def frame(self, beta_pv=400):
        st_up, st_dn = fx.STRESS[12][1], fx.STRESS[13][1]
        rows = [row(fx.ACTUAL, -1, "Total", pv=1000, dv01=-0.001, **{st_up: -12, st_dn: -2}),
                row(fx.ACTUAL, 0, "Alpha", pv=600, dv01=-0.1, **{st_up: -10, st_dn: 15}),
                row(fx.ACTUAL, 0, "Beta", pv=beta_pv, dv01=-0.06, **{st_up: -2, st_dn: 5})]
        df = pd.DataFrame(rows)
        df["d"] = df["begin_effective_date"]
        return df

    def test_a_total_row_out_of_line_with_its_classes_takes_their_sums(self):
        df, fixes = fx._repair(self.frame())
        tot = df[df["Level"] == -1].iloc[0]
        self.assertAlmostEqual(tot[M["dv01"]], -0.16)
        self.assertEqual(tot[fx.STRESS[13][1]], 20)
        self.assertEqual(tot[fx.STRESS[12][1]], -12)
        self.assertEqual({f["col"] for f in fixes}, {M["dv01"], fx.STRESS[13][1]})
        rows = fx._fix_rows("2030-03-29", fixes, 1000)
        self.assertEqual([r["status"] for r in rows], ["fixed", "fixed"])
        self.assertAlmostEqual(rows[0]["a"], 1.6)

    def test_classes_that_do_not_tie_leave_the_total_alone(self):
        self.assertEqual(fx._repair(self.frame(beta_pv=40))[1], [])

    def test_the_latest_complete_reference_run(self):
        r = pd.DataFrame([row(fx.SAA_ACTUAL, -1, "Total", day="2030-03-27", pv=1, vol=0.07),
                          row(fx.SAA_BENCH, -1, "Total", day="2030-03-27", pv=1, vol=0.06),
                          row(fx.SAA_ACTUAL, -1, "Total", day="2030-03-29"),
                          row(fx.SAA_BENCH, -1, "Total", day="2030-03-29", pv=1, vol=0.06)])
        r["d"] = r["begin_effective_date"]
        fx._numeric(r, fx._num_cols())
        self.assertEqual(fx._complete_refs(r), ["2030-03-27"])
        self.assertEqual(fx._empty_refs(r, "2030-03-29"), [fx.SAA_ACTUAL])


class TrackingError(unittest.TestCase):
    def te_frame(self):
        base = {"Portfolio": "F", "Date": "2030-03-29", "PV portfolio": 1000, "PV benchmark": -1000}
        rows = [{**base, "Team": "Tot", "Level": -1, "Fund": "Total", "5Y Tracking Error Total": 0.6, "Weights portfolio": 100},
                {**base, "Team": "Tot", "Level": 0, "Fund": " Alpha", "5Y Tracking Error Incremental Total": 0.45, "Weights portfolio": 60},
                {**base, "Team": "Tot", "Level": 0, "Fund": "Beta", "5Y Tracking Error Incremental Total": 0.15, "Weights portfolio": 40},
                {**base, "Team": "Own", "Level": -1, "Fund": "Alpha", "5Y Tracking Error Total": 0.5},
                {**base, "Portfolio": "I", "Team": "Team T", "Level": -1, "Fund": "Total", "5Y Tracking Error Total": 0.8}]
        return pd.DataFrame(rows)

    def test_roles_and_contributions(self):
        with tempfile.TemporaryDirectory() as d:
            self.te_frame().to_csv(Path(d) / fx.TE_FILE, index=False, compression="gzip")
            cfg = {"te": {"fund": "F", "internal": "I", "total": "Tot", "standalone": "Own"}}
            te = fx.read_te(Path(d), cfg)
        day, snap = fx._te_at(te, "2030-04-02")
        self.assertEqual(day, "2030-03-29")
        self.assertEqual(sorted(r["fund"] for r in snap["total"] if r["lvl"] == 0), ["Alpha", "Beta"])
        self.assertEqual(sum(r["5Y"]["i"] for r in snap["total"] if r["lvl"] == 0), 0.6)
        self.assertEqual(list(snap["teams"]), ["Team T"])
        self.assertEqual(snap["standalone"][0]["5Y"]["t"], 0.5)

    def test_a_day_with_teams_but_no_fund_takes_the_fund_from_its_latest_day(self):
        base = {"Portfolio": "I", "Date": "2030-03-31", "Level": -1, "Fund": "Total"}
        later = [{**base, "Team": "Team T", "5Y Tracking Error Total": 0.9},
                 {**base, "Team": "VMFC Team", "5Y Tracking Error Total": 0.7},
                 {**base, "Team": "combined", "5Y Tracking Error Total": 0.4}]
        with tempfile.TemporaryDirectory() as d:
            pd.concat([self.te_frame(), pd.DataFrame(later)]).to_csv(Path(d) / fx.TE_FILE, index=False, compression="gzip")
            cfg = {"te": {"fund": "F", "internal": "I", "total": "Tot", "standalone": "Own"}}
            te = fx.read_te(Path(d), cfg)
        day, snap = fx._te_at(te, "2030-03-31")
        self.assertEqual((day, snap["fundDate"], snap["teamDate"]), ("2030-03-29", "2030-03-29", "2030-03-31"))
        self.assertEqual(sorted(snap["teams"]), ["Team T", "VFMC Team"])
        self.assertEqual(snap["teams"]["Team T"][0]["5Y"]["t"], 0.9)


class Correlations(unittest.TestCase):
    RHO = {("A", "B"): 0.3, ("A", "C"): -0.2, ("B", "C"): 0.6}

    def frame(self, cols, rho=None, flat=()):
        """A 3x3 matrix in the extract's long form: rows under their own names, the column for class b labelled
        cols[b], as the dashboard's extract does since July 2025. A class in `flat` has no variance."""
        rho = rho or self.RHO
        v = lambda a, b: float("nan") if a in flat or b in flat else 1.0 if a == b else rho.get((a, b), rho.get((b, a)))  # noqa: E731
        return pd.DataFrame([{"Correlation Type": "Active Risk Correlation", "Date": "2030-03-29", "Name": a,
                              "Attribute": cols["ABC".index(b)], "Value": v(a, b)} for a in "ABC" for b in "ABC"])

    def test_columns_under_another_class_s_name_take_the_name_of_the_row_whose_1_they_hold(self):
        m, why = fx._corr_matrix(self.frame(["B", "C", "A"]))
        self.assertIsNone(why)
        self.assertEqual((m["names"], m["renamed"]), (["A", "B", "C"], 3))
        self.assertEqual(m["rho"], [[1, 0.3, -0.2], [0.3, 1, 0.6], [-0.2, 0.6, 1]])
        m, why = fx._corr_matrix(self.frame(["B", "C", "A"], flat="C").fillna(0.0))
        self.assertIsNone(why)
        self.assertEqual((m["names"], m["flat"], m["rho"]), (["A", "B"], ["C"], [[1, 0.3], [0.3, 1]]))

    def test_a_matrix_without_names_or_out_of_symmetry_is_refused(self):
        nameless = self.frame(["A", "B", "C"]).assign(Name=None)
        self.assertIsNone(fx._corr_matrix(nameless)[0])
        bad = self.frame(["A", "B", "C"])
        bad.loc[(bad["Name"] == "A") & (bad["Attribute"] == "B"), "Value"] = 0.9
        m, why = fx._corr_matrix(bad)
        self.assertIsNone(m)
        self.assertIn("not symmetric", why)

    def test_the_fit_rebuilds_the_dashboard_s_parts_of_tracking_error(self):
        m, _ = fx._corr_matrix(self.frame(["A", "B", "C"]))
        w, own = {"A": 50, "B": 30, "C": 20}, {"A": 1.0, "B": 2.0, "C": 0.5}
        x = np.array([w[n] / 100 * own[n] for n in "ABC"])
        P = np.array(m["rho"], dtype=float)
        te = float(np.sqrt(x @ P @ x))
        part = x * (P @ x) / te
        snap = {"total": [{"lvl": 0, "fund": n, "wp": w[n]} for n in "ABC"],
                "standalone": [{"fund": n, "5Y": {"t": own[n]}} for n in "ABC"],
                "selection": [{"lvl": -1, "fund": "Total", "5Y": {"t": te}}] + [{"lvl": 0, "fund": n, "5Y": {"i": part[k]}} for k, n in enumerate("ABC")]}
        fit = fx._corr_fit(m, snap)
        self.assertLess(fit["5Y"]["worst"], 1e-6)
        with mock.patch.object(fx, "_te_at", return_value=("2030-03-29", snap)):
            self.assertEqual(fx._corr_at(self.frame(["A", "B", "C"]), "2030-03-29", te=True)["active"]["best"], "5Y")
            # Parts that tie but a total that doesn't: the dashboard's tracking error 20% above the rebuilt one.
            snap["selection"][0]["5Y"]["t"] = te * 1.2
            self.assertIn("tracking error is", fx._corr_at(self.frame(["A", "B", "C"]), "2030-03-29", te=True)["active"]["fault"])
        snap["selection"].append({"lvl": 0, "fund": "D", "5Y": {"i": 0.2}})
        self.assertIsNone(fx._corr_fit(m, snap)["5Y"])


class History(unittest.TestCase):
    def test_days_without_a_value_before_the_first_and_wild_volatility_are_left_out(self):
        days = [f"2030-01-{d:02d}" for d in range(1, 9)]
        pv = [None, 100, 100, 100, None, 100, 100, 100]
        vol = [None, 40, 5, 5, None, 6, 5, 6]
        tot = pd.DataFrame({"d": days, M["pv"]: pv, M["vol"]: vol}, index=[7, 3, 5, 1, 0, 2, 6, 4])
        kept, gone = fx._clean_days(tot)
        self.assertEqual([g["date"] for g in gone], ["2030-01-01", "2030-01-02"])
        self.assertIn("2030-01-05", kept["d"].tolist())


class Build(unittest.TestCase):
    def test_a_build_writes_the_summary_series_and_each_date(self):
        with tempfile.TemporaryDirectory() as d:
            raw, out = Path(d) / "raw", Path(d) / "out"
            rdir = raw / fx.SUB
            rdir.mkdir(parents=True)
            snap = snapshot()
            hist = pd.concat([snap[(snap["entity_id"] == fx.ACTUAL) & (snap["Level"] <= 0) & (snap["dictionaryName"] == fx.AC)],
                              snapshot("2030-03-28")[lambda x: (x["entity_id"] == fx.ACTUAL) & (x["Level"] == -1)]])
            hist.to_csv(rdir / fx.HIST_FILE, index=False, compression="gzip")
            snap[snap["entity_id"] != fx.ACTUAL].to_csv(rdir / fx.REF_FILE, index=False, compression="gzip")
            snap.to_csv(rdir / f"{fx.SNAP_PREFIX}2030-03-29.csv.gz", index=False, compression="gzip")
            summary, checks = fx.build(raw, out, {}, seed=None)
            self.assertEqual([s["date"] for s in summary["snaps"]], ["2030-03-29"])
            self.assertEqual(checks[0]["status"], "pass")
            self.assertFalse(summary["te"])
            text = (out / fx.SUB / "2030-03-29.js").read_text(encoding="utf-8")
            body = json.loads(text.split('"] = ', 1)[1].rstrip(";\n"))
            self.assertEqual(body["refDate"], "2030-03-29")
            series = (out / fx.SUB / "series.js").read_text(encoding="utf-8")
            self.assertIn('"dates":["2030-03-28","2030-03-29"]', series)


if __name__ == "__main__":
    unittest.main()
