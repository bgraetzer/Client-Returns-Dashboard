import re
import tempfile
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

import fcim_managers as fm
import fcim_mcrf as mcrf


def tree(rows):
    """A total-tree month from (entity, node, parent, level, closing value in $m) rows, in tree order."""
    return pd.DataFrame([
        {"entityId": e, "NODE_ID": float(n), "PARENT_NODE_ID": float(p), "LEVEL_NUMBER": float(lv),
         "SEQUENCE_NUM": float(k), "BMV_WITH_ACCRUALS": np.nan, "EMV_WITH_ACCRUALS": float(v) * 1e6,
         "ONE_MONTH_ROR": np.nan}
        for k, (e, n, p, lv, v) in enumerate(rows)])


def trust(rows):
    """A trust tree month from (entity, node, parent, level, opening value, return) rows."""
    d = pd.DataFrame([
        {"entityId": e, "NODE_ID": float(n), "PARENT_NODE_ID": float(p), "LEVEL_NUMBER": float(lv),
         "SEQUENCE_NUM": float(k), "BMV_WITH_ACCRUALS": float(v), "ONE_MONTH_ROR": float(r)}
        for k, (e, n, p, lv, v, r) in enumerate(rows)])
    return fm._Tree(d.assign(**{"Return - 1 Month": np.nan, "ONE_MONTH_CTR": np.nan, "r501": np.nan, "b501": np.nan}))


class WalkTests(unittest.TestCase):
    def setUp(self):
        # A made-up total tree: an equity class with a sleeve of its own and a holding named like it; a cash class
        # whose overlay node is worth nothing but holds an account; a bond class worth less than its trust; no node
        # for other strategies this month; and an overlay above the classes.
        self.g = tree([
            ("DA", 1, 0, 1, 118), ("DATEXCAA", 2, 1, 2, 116),
            ("DAEQAE", 3, 2, 3, 66), ("A1", 4, 3, 4, 40), ("A2", 5, 3, 4, 20), ("L1", 6, 5, 5, 15), ("L2", 7, 5, 5, 5),
            ("A3", 8, 3, 4, 6),
            ("DACFCH", 9, 2, 3, 30), ("CHPO", 10, 9, 4, 30), ("CHOV", 11, 9, 4, 0), ("CHUL", 12, 11, 5, 25),
            ("DACFIB", 13, 2, 3, 10), ("IBTR", 14, 13, 4, 12),
            ("CAAOV", 15, 1, 2, 2),
        ])
        self.names = {"A2": "Low Volatility Sleeve", "A3": "Low Volatility Sleeve"}

    def test_every_dollar_lands_once_and_each_class_ties(self):
        leaves, classes, root, derived = mcrf.walk(self.g, mcrf.class_ids(), {"AE", "CH", "IB", "OP"},
                                                   lambda e: self.names.get(e, e))
        self.assertEqual(root, 118e6)
        self.assertAlmostEqual(sum(v for _, _, v, _ in leaves), 118e6)
        by_cls = {}
        for c, _, v, _ in leaves:
            by_cls[c] = by_cls.get(c, 0) + v
        for c, v in classes.items():
            self.assertAlmostEqual(by_cls[c], v, msg=c)
        self.assertEqual(derived, ["OP"])
        got = {}
        for c, e, v, b in leaves:
            got[(c, e, b)] = round(got.get((c, e, b), 0) + v / 1e6, 6)
        # The account under the overlay node worth nothing is not counted again.
        self.assertNotIn(("CH", "CHUL", None), got)
        self.assertEqual(got[("CH", "CHOV", fm.FUTURES)], 0)
        # The bond class holds less than its trust: the gap is structure.
        self.assertEqual(got[("IB", "DACFIB", fm.FUTURES)], -2)
        # The holding named like the sleeve is a share of the sleeve's holdings.
        self.assertEqual(got[("AE", "L1", None)], 15 + 4.5)
        self.assertEqual(got[("AE", "L2", None)], 5 + 1.5)
        # What the classes leave of the total is the one class with no node this month, not itemised; the
        # overlay above the classes is the overlay's.
        self.assertEqual(got[("OP", "DATEXCAA", fm.NOT_ITEMISED)], 10)
        self.assertEqual(got[("OV", "CAAOV", None)], 2)
        self.assertEqual(classes["OV"], 2e6)


class LookThroughTests(unittest.TestCase):
    def test_trust_splits_at_next_months_opening_values_with_the_rest_as_costs(self):
        trees = {("T1", "2026-11"): trust([("R", 1, 0, 1, 100, 0), ("M1", 2, 1, 2, 60, 0), ("M2", 3, 1, 2, 30, 0)])}
        out = mcrf.expand("DAX", 50, "2026-10", "2026-11", trees, lambda e: "T1" if e == "DAX" else None)
        got = {(e, b): round(v, 9) for e, v, b in out}
        self.assertEqual(got, {("M1", None): 30, ("M2", None): 15, ("DAX", fm.COSTS): 5})

    def test_latest_month_grows_opening_values_by_their_returns(self):
        trees = {("T1", "2026-10"): trust([("R", 1, 0, 1, 100, 0), ("M1", 2, 1, 2, 60, 10), ("M2", 3, 1, 2, 40, 0)])}
        out = dict((e, v) for e, v, _ in mcrf.expand("DAX", 100, "2026-10", "2026-11", trees, lambda e: "T1"))
        self.assertAlmostEqual(out["M1"], 66)
        self.assertAlmostEqual(out["M2"], 40)

    def test_trust_with_no_tree_is_not_looked_through(self):
        out = mcrf.expand("DAX", 7, "2026-10", "2026-11", {}, lambda e: "T9")
        self.assertEqual(out, [("DAX", 7, fm.NOT_LOOKED)])


class EntityTests(unittest.TestCase):
    def test_a_total_tree_holding_takes_its_trusts_flag_from_a_name_nearly_the_same_where_they_agree(self):
        cols = ["EntityId", "EntityName", "EntityLongName", "ManagerDesc", "Manager Code", "Int/Ext Fund Manager",
                "Fund Type (Trust/Mandate)"]
        rows = [("DAXD", "DAXD", "Example Markets Debt (50% Hedged)", "", "", "", ""),
                ("DTX2", "DTX2", "VFMC Example Market Debt Trust 2 (50 % hedged)", "", "", "", ""),
                ("FFX1", "FFX1", "VFMC Example Market Debt Trust", "EXO", "EX", "INTERNAL", "TRUST"),
                ("DAYD", "DAYD", "Example Yield", "", "", "", ""),
                ("FFY1", "FFY1", "Example Yield Fund", "Example Asset Management", "EAM", "EXTERNAL", "TRUST"),
                ("FFY2", "FFY2", "VFMC Example Yield Trust", "VFMC", "VF", "INTERNAL", "TRUST")]
        with tempfile.TemporaryDirectory() as d:
            pd.DataFrame(rows, columns=cols).to_csv(Path(d) / mcrf.ENTITY_FILE, index=False)
            ents = mcrf._entities(Path(d), {"DAXD", "DAYD"})
        self.assertEqual((ents["DAXD"]["who"], ents["DAXD"]["name"]), ("INTERNAL", "Example Markets Debt (50% Hedged)"))
        # Holdings of nearly the same name that disagree on who runs them settle nothing.
        self.assertEqual(ents["DAYD"]["who"], "")


class GroupTests(unittest.TestCase):
    def test_an_issuer_must_be_named_like_the_group_not_just_share_a_code(self):
        g = {"issuers": {"EXB US"}, "issuerNames": [re.compile(r"^example (corp|bank)", re.I)]}
        iss = {"EXB US": {"name": "Other Bank Corp", "group": "OBC US", "groupName": "OTHER BANK"},
               "EXC AU": {"name": "EXAMPLE CORP", "group": "EXC AU", "groupName": "EXAMPLE CORP"},
               "EXT AU": {"name": "Example Trust", "group": "EXC AU", "groupName": "EXAMPLE CORP"}}
        self.assertFalse(mcrf._matches(g, iss, "EXB US"))
        self.assertTrue(mcrf._matches(g, iss, "EXC AU"))
        # A fund the group's company manages is grouped under it by the Data Layer, but is not its company.
        self.assertFalse(mcrf._matches(g, iss, "EXT AU"))
        self.assertTrue(mcrf._matches({"issuers": {"EXB US"}, "issuerNames": []}, iss, "EXB US"))

    def test_direct_exposure_nets_derivatives_against_collateral_and_counts_margin(self):
        rule = {"issuers": set(), "issuerNames": [re.compile(r"^example bank", re.I)]}
        groups = [{"name": "Example", "parents": [0], "linked": True, "rule": rule}]
        iss = {i: {"name": f"Example Bank {i}", "group": "", "groupName": ""}
               for i in ("EXB", "VFX - EXB", "VCL - EXB", "VMC - EXB")}
        row = lambda issuer, typ, cls, mv, gross, name: {"ISSUER_ID": issuer, "SECURITY_TYPE": typ, "cls": cls, "mv": mv,
                                                          "eff": mv, "gross": gross, "n": 1, "name": name,
                                                          "date": "2026-10-30", "month": "2026-10"}
        pos = pd.DataFrame([
            row("EXB", "LISTED EQ", "Australian Equities", 10.0, 10.0, "Example Bank Ltd"),
            row("EXB", "LISTED EQ", "Australian Equities", 5.0, 5.0, "Example Bank Index ETF"),
            row("EXB", "DEPOSITS", "Cash", 6.0, 6.0, "Example Bank TD"),
            row("VFX - EXB", "FX FORWARD", "Cash", 8.0, 200.0, "FWD_AUD/USD"),
            row("VCL - EXB", "CALL", "Cash", -3.0, 3.0, "Collateral"),
            row("VMC - EXB", "CASHBUCKET", "Cash", 4.0, 4.0, "Margin"),
        ])
        out, dates = mcrf.direct(groups, pos, iss, ["2026-10"])
        d = out[0]
        self.assertEqual(dates, ["2026-10-30"])
        self.assertEqual([d[k][0] for k in ("securities", "deposits", "mtm", "collateral", "margin", "notional")],
                         [10, 6, 8, -3, 4, 100])
        parts = {(p["kind"], p["cls"]): p["v"] for p in d["parts"][0]}
        self.assertEqual(parts, {("securities", "AE"): 10, ("deposits", "CH"): 6, ("derivatives", "CH"): 9})

    def test_the_detail_lists_each_security_and_each_contract_with_its_legs_together(self):
        rule = {"issuers": set(), "issuerNames": [re.compile(r"^example bank", re.I)]}
        groups = [{"name": "Example", "parents": [0], "linked": True, "rule": rule}]
        iss = {i: {"name": f"Example Bank {i}", "group": "", "groupName": ""} for i in ("EXB", "VFX - EXB", "VCL - EXB")}
        pos = pd.DataFrame([{"ISSUER_ID": "EXB", "SECURITY_TYPE": "FIXED RATE", "cls": "AU bonds", "mv": 7.0, "eff": 7.0,
                             "gross": 7.0, "n": 2, "name": "EXB 4.5 01/02/29", "date": "2026-10-30", "month": "2026-10"}])
        sec = lambda ent, issuer, typ, name, cls, mv, eff, asset="", desc="", mat="", ccy="AUD": {
            "ENTITY_ID": ent, "ISSUER_ID": issuer, "SECURITY_TYPE": typ, "ISSUE_NAME": name, "ISSUE_DESCRIPTION": desc,
            "PRIMARY_ASSET_ID": asset, "ISIN": "AU0000000001" if typ == "FIXED RATE" else "", "TICKER": "", "SEDOL": "",
            "LOCAL_CURRENCY": ccy, "MAT_DATE": mat, "COUNTRY_OF_RISK_DESCRIPTION": "Australia",
            "GICS_SECTOR_DESCRIPTION": "", "IRMP - AssetClassDescription": cls, "IRMP - SubAssetClassDescription": cls,
            "MARKET_VALUE": mv, "EFF_EXP_VALUE_BASE": eff, "date": "2026-10-30", "month": "2026-10"}
        rows = pd.DataFrame([
            # One bond held in two portfolios is one row, in its class, with its coupon.
            sec("P1", "EXB", "FIXED RATE", "EXB 4.5 01/02/29", "AU bonds", 4.0, 4.0, "B1",
                "EXAMPLE BANK FIXED COUPON 4.500000 MATURITY 20290201", "2029-02-01"),
            sec("P2", "EXB", "FIXED RATE", "EXB 4.5 01/02/29", "AU bonds", 3.0, 3.0, "B1",
                "EXAMPLE BANK FIXED COUPON 4.500000 MATURITY 20290201", "2029-02-01"),
            # A certificate of deposit is cash, whatever class holds it.
            sec("P1", "EXB", "DISCOUNT", "EXB NCD 0 02/24/27", "AU bonds", 2.0, 2.0, "N1", mat="2027-02-24"),
            # A swap's paying and receiving legs are one contract: its value is theirs together, its notional one leg.
            sec("P1", "VFX - EXB", "SWAP IRATE", "BBSW VS FIXED 3.5% 2027_P", "AU bonds", -50.0, -50.0, "S1", mat="2027-08-08"),
            sec("P1", "VFX - EXB", "SWAP IRATE", "BBSW VS FIXED 3.5% 2027_R", "AU bonds", 52.0, 52.0, "S1", mat="2027-08-08"),
            # Cash with a counterparty is one row a currency.
            sec("P1", "VCL - EXB", "CALL", "Collateral", "Cash", -1.0, -1.0),
            sec("P2", "VCL - EXB", "CALL", "Collateral", "Cash", -2.0, -2.0, ccy="USD"),
            # A total return swap's legs sit in different classes; it is one contract, in its receiving leg's class
            # even where its paying leg is larger.
            sec("P1", "VFX - EXB", "SWAP TRS", "LONG WORLD TR 2027_P", "Cash", -40.0, -60.0, "T1"),
            sec("P1", "VFX - EXB", "SWAP TRS", "LONG WORLD TR 2027_R", "International Equities", 41.0, 46.0, "T1"),
            # A fund the group manages is not a security it issues.
            sec("P1", "EXB", "LISTED EQ", "Example Bank Index ETF", "Australian Equities", 9.0, 9.0, "E1"),
            # Unlisted shares are illiquid, which sets the whole-of-portfolio limit they count against.
            sec("P2", "EXB", "UNLIST EQ", "Example Bank Holdings Pref", "Australian Equities", 5.0, 5.0, "U1"),
        ])
        ents = {"P1": {"name": "Portfolio One"}, "P2": {"name": "Portfolio Two"}}
        out, _ = mcrf.direct(groups, pos, iss, ["2026-10"], rows, ents)
        det = {(x["k"], x["nm"]): x for x in out[0]["detail"][0]}
        bond = det[("securities", "EXB 4.5 01/02/29")]
        self.assertEqual([bond["v"], bond["n"], bond["c"], bond["cp"], bond["mt"], bond["id"]], [7, 2, "AB", 4.5, "2029-02-01", "AU0000000001"])
        self.assertEqual([bond["h"], bond["nh"], bond["il"], bond["ca"]], [["Portfolio One", "Portfolio Two"], 2, 0, 0])
        self.assertEqual(det[("securities", "Example Bank Holdings Pref")]["il"], 1)
        self.assertEqual(det[("securities", "EXB NCD 0 02/24/27")]["ca"], 1)
        parts = {(p["kind"], p["cls"], p["cash"]): p["v"] for p in out[0]["parts"][0]}
        self.assertEqual([parts[("securities", "AB", False)], parts[("securities", "AB", True)]], [7, 2])
        swap = det[("derivatives", "BBSW VS FIXED 3.5% 2027")]
        self.assertEqual([swap["v"], swap["nt"], swap["n"], swap["c"]], [2, 51, 1, "AB"])
        self.assertEqual([(x["v"], x["ds"], x["co"]) for x in (det[("collateral", "AUD collateral")], det[("collateral", "USD collateral")])],
                         [(-1, "Collateral", ""), (-2, "Collateral", "")])
        trs = det[("derivatives", "LONG WORLD TR 2027")]
        self.assertEqual([trs["v"], trs["nt"], trs["c"], trs["cd"]], [1, 53, "IE", "International Equities"])
        self.assertNotIn(("securities", "Example Bank Index ETF"), det)

    def test_a_manager_whose_funds_span_sectors_is_one_diversified_exposure(self):
        line = lambda parent, name, typ: {"cls": "PT", "type": typ, "typeSrc": "inferred", "parent": parent,
                                          "names": {name: 1.0}, "w": np.array([1.0])}
        lines = [line(0, "Example Logistics Partnership", "sector"), line(0, "Example Retail Partnership", "sector"),
                 line(1, "Example Debt Partners II", "sector"), line(1, "Example Credit Fund 3", "sector")]
        mcrf.spread_types(lines)
        self.assertEqual([ln["type"] for ln in lines], ["diversified", "diversified", "sector", "sector"])

    def test_a_line_finds_its_managers_tab_line_by_class_and_any_of_its_names(self):
        mgr = {"lines": [{"name": "Example Global Equity", "cls": "IE", "s": 0, "r": [1.0], "b": [0.5]},
                         {"name": "Example Bonds", "cls": "IB", "s": 0, "r": [0.2], "b": [0.1]}]}
        series = mcrf._mgr_series(mgr, ["2026-10"])
        found = lambda name, cls, names=(): mcrf._series_of({"name": name, "cls": cls, "names": dict.fromkeys(names, 1.0)}, series)
        self.assertEqual(found("Example Bonds", "IB")[2], 1)
        self.assertEqual(found("EXAMPLE GLOBAL EQUITY TRUST", "IE", ["Example Global Equity"])[2], 0)
        self.assertIsNone(found("Example Bonds", "AE"))
        # A holding that sits on the Managers tab as two entities, one under each of its names, links to both.
        mgr["lines"].append({"name": "Example World Shares", "cls": "IE", "s": 0, "r": [0.9], "b": [0.5]})
        series = mcrf._mgr_series(mgr, ["2026-10"])
        both = {"name": "Example Global Equity", "cls": "IE", "names": {"Example World Shares": 1.0}}
        self.assertEqual(mcrf._links_of(both, series), [0, 2])


if __name__ == "__main__":
    unittest.main()
