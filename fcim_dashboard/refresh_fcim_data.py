"""Refresh the FCIM + VIF returns dashboard from the VFMC Data Layer (BNY Data Vault).

Pulls FCIM's, VIF's and their clients' monthly performance and State Street's attribution, works out the
total, its asset-class attribution and the checks, and writes three files to data/ (never committed):
fcim_data.js for the page, fcim_data.json, and "FCIM VIF returns check.xlsx" for tying out.

  python refresh_fcim_data.py                       pull to last month end and rebuild
  python refresh_fcim_data.py --offline             rebuild from the last pull in data/raw
  python refresh_fcim_data.py --to-month 2026-10-31 pull to a given month end
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
from pathlib import Path

import numpy as np

import fcim_attrib as fa
import fcim_checks as fc
import fcim_daily as fd
import fcim_exante as fx
import fcim_fees as ff
import fcim_irmp as fi
import fcim_managers as fm
import fcim_mcrf as fmc
import fcim_risk as fr
import fcim_series as fs
import fcim_vault as fv
from refresh_vault_data import add_months, label, month_end  # noqa: E402  (on the path via fcim_vault)

HERE = Path(__file__).resolve().parent
DATA, RAW = HERE / "data", HERE / "data" / "raw"
KEYS = ("r", "b", "rFytd", "bFytd", "r1y", "b1y", "r3y", "b3y")
ASSUMPTIONS = [
    "The FCIM + VIF total is the Vault's official FCIM + VIF pool (DTFCIM2) from July 2023, and FCIM (DTCAA) "
    "on its own before then, when VIF had not started.",
    "The Vault has no benchmark for the total, so the dashboard derives one: FCIM's, VIF's and the cash account's "
    "official benchmarks, weighted each month by their share of opening value, then compounded.",
    "Net alpha is return less benchmark, in percentage points. Over a period it is the compounded return less "
    "the compounded benchmark, annualised for 3 years.",
    "Franking on (the default) uses the Net of fees 4 series, which include the ESS funds' franking credits; "
    "off uses Net of fees 2. VIF and the cash account have no franking, so they use Net of fees 2 either way.",
    "Official figures are always shown as published. A gap is filled only from the Vault's own figures (a month "
    "from FYTD or the reverse, or a period by compounding months) and is marked.",
    "Asset-class attribution is net of fees and starts in October 2019, when FCIM's asset classes start in the "
    "Vault. VIF's classes count from October 2023; in September 2023, when VIF was funded, it is one block.",
    "Selection is each holding's contribution less its weight times its benchmark. A holding with no benchmark in "
    "the Vault is measured against the total benchmark.",
    "The AAA overlay and WoP item is what FCIM's asset classes leave unexplained in FCIM's return, plus VIF's "
    "overlay accounts; it all counts as alpha. AAA is taken to mean active asset allocation.",
    "Allocation is each class's weight less its strategic asset allocation (FCIM's and VIF's SAA, weighted by "
    "their shares), times the class benchmark less the total benchmark. Benchmark mix and timing is what is "
    "left: mainly the official benchmarks weighting their classes differently from the SAA.",
    "Weights are opening values. A holding under $1m shows no return or benchmark but keeps its contribution.",
    "FYTD and 1 year attribution scale each month's items by the total's growth to the month before; a "
    "compounding item and any difference to the official period figure close it exactly.",
    "State Street's attribution is gross of fees (return type 513) and uses its own method, so it is a "
    "cross-check, not a tie-out.",
    "The cash account (DRCH001V, DRCSHIMPRA in the Vault) is part of the official total, so it counts in Cash.",
    "Monthly alpha is in line under 0.05pp, ahead or behind from 0.05pp, and well ahead or well behind from "
    "0.25pp. For FYTD, 1 year and 3 years the steps are 0.10pp and 0.50pp.",
    "Months after the latest official month are provisional (marked p) until the Vault loads the official "
    "figures, which then replace them at the next refresh. They come from State Street's daily figures, which are "
    "gross of fees: each holding's month-to-date return plus its usual difference between net and gross (its "
    "average over the last 12 official months).",
    "Provisional benchmarks link State Street's daily benchmark returns. A benchmark the Vault sets only at month "
    "end (such as unlisted property, private credit, hedge funds and infrastructure) uses its average over the "
    "last 12 official months. FCIM's and VIF's benchmarks are their asset classes' weighted by SAA, the way the "
    "official ones are built, and each client's moves with FCIM's.",
    "State Street sometimes works out a day for FCIM, VIF or the total before the holdings in it are final, and "
    "does not work it out again. Such a day is rebuilt from those holdings' own figures for the day.",
    "A provisional month that covers only part of the month shows no 1 year or 3 year figures. The same method "
    "run on the last three official months shows how far provisional figures can be from official ones (see "
    "Checks).",
    "The Vault publishes tracking error, volatility and information ratios for single holdings only, so the Risk "
    "tab works them out with the Vault's method: the sample standard deviation of monthly alpha (or return) times "
    "the root of 12, and annualised alpha over tracking error. On the Vault's own monthly figures it matches every "
    "figure the Vault publishes (see Checks).",
    "The Risk tab uses the same official monthly figures as the Returns tab. Some holdings' benchmarks in the "
    "Vault's risk view differ from the official ones (unlisted property, infrastructure, and older private equity "
    "and hedge fund history), so their published risk figures differ from the page's; the tie-out shows both.",
    "A risk figure needs every month in its window. Asset-class risk starts in October 2019, with the "
    "attribution. A complete provisional month counts (marked p); a part month does not.",
    "Sharpe ratios are over the bank bill return, the Vault's risk-free rate (the Vault's own 'Sharpe' is "
    "relative to the benchmark). Provisional months use the latest official month's bank bill return.",
    "An item's scaled tracking error is the spread of its monthly contribution to net alpha (selection is a "
    "class's alpha times its weight), times the root of 12. Its contribution to the total's tracking error is its "
    "covariance with net alpha over net alpha's standard deviation, times the root of 12, so contributions add up "
    "to the total. Diversification is scaled tracking error less contribution.",
    "The tracking error split has a row for each class's selection, one for allocation, one for the month VIF "
    "was funded when it falls in the window, and one for benchmark mix, timing and rounding, so the rows add up "
    "exactly.",
    "Drawdowns run from the highest point within the window. Net alpha's drawdown uses the fund's growth over "
    "the benchmark's.",
    "An asset class's risk figures use the months in the window it has both a return and a benchmark for, which "
    "need not run unbroken, and need at least 12 of them. A correlation needs 12 months in common.",
    "Beta is the slope of monthly return on monthly benchmark. It is not shown where the benchmark's volatility is "
    "under 1% a year (cash, and benchmarks set as a margin over cash or inflation), as the slope means nothing there.",
    "Up and down capture compare the fund's average monthly return with the benchmark's over the months the "
    "benchmark rose or fell. Both averages are geometric.",
    "Persistence is the correlation of each month's net alpha with the month before's. A high figure suggests "
    "smoothed valuations, which make tracking error and volatility understate the risk.",
    "$m a year turns a tracking error contribution into dollars on the average opening value over the window.",
    "On the risk and return chart, a class more than three interquartile ranges beyond the others on either scale "
    "is drawn at the chart's edge and marked, so the rest stay readable. Its figures in the table are unchanged.",
    "A fee is a holding's gross of fees return (return type 501) less its Net of fees 2 return (505) each month, "
    "weighted into asset classes by opening value. Fees a pooled fund charges inside its unit price are in both "
    "returns, so the Fees tab cannot see them. Fees count from the first month with gross figures in the pull, "
    "and official months have them. A complete provisional month has estimated fees: each holding's average "
    "over the last 12 official months, the gap its provisional net return is built with. A part month has none.",
    "Some Net of fees 2 benchmarks carry a fee allowance (the gross benchmark less the net one). Alpha before fees "
    "is net alpha plus the fee less the allowance, so a class can beat its benchmark after fees while its managers "
    "earn less than their fee.",
    "A fee verdict needs 36 months. A fee under 0.05pp a year is low cost and not weighed. Otherwise managers earn "
    "their fee when alpha before fees is at least the fee; only a verdict at least two standard errors from the fee "
    "takes a colour. The break-even information ratio is the fee over tracking error; above 0.5 a fee is hard to "
    "earn back.",
    "The Managers tab splits each asset class's net alpha (Net of fees 2, before franking) into the managers and "
    "strategies that run it, from FCIM's and VIF's holdings. Holdings in VFMC trusts are looked through to the "
    "managers inside, up to three levels. What the managers leave of a trust's return is the trust's own costs and "
    "timing, except in trusts hedged at the unit level, where it is mostly the currency hedge and is shared across "
    "their managers by value. A complete provisional month is built from each manager's own daily figures, "
    "estimated as the holdings are, in the latest official trees; a manager with no daily figures counts as flows.",
    "A holding's share of its class comes from its contribution, scaled so the holdings add to the attribution's own "
    "figure; where that is unstable its share of opening value is used, and what is left goes to Flows and timing. "
    "A class's lines add up to its alpha in the attribution every month and link over a window as the attribution "
    "does, so the managers' bridge closes on the official net alpha.",
    "A holding worth under $1m at the start of a month (being funded or wound up) has no weight to judge it by: that "
    "month goes to Transitions and implementation, and a manager's record starts with its first full month. A "
    "manager's last month, as it is wound up, goes there too. Currency hedging, futures and overlays (including "
    "holdings named as a market exposure, which keep a class at its weight), transitions, trust costs and flows sit "
    "together under Implementation and timing, apart from any manager.",
    "A manager's value added is its contribution less its weight times its class's benchmark, in percentage points "
    "of the fund (or of the class, for value added to the class). It splits into skill, against the manager's own "
    "benchmark, and benchmark misfit, the manager's benchmark against the class's. In classes with absolute "
    "benchmarks the split is not made: those managers are measured against the class benchmark alone. A manager's "
    "own return and benchmark cover the months it holds money, a year once the window is over a year.",
    "Lines merge across FCIM, VIF and sibling trusts by asset class and name. Each external line's parent manager "
    "comes from data/manager_map.json if it names one (never committed; manager_map.template.json shows its shape), "
    "then the Vault's manager for its holdings, then the first distinctive word of its name. Holdings the Vault "
    "flags internal, whose names start with VFMC, or that describe a synthetic exposure are VFMC's own strategies.",
    "A manager's fee is its gross (501) less Net of fees 2 return where the Vault shows both, and counts once at "
    "least half its money shows one; otherwise it is not visible, not nil. The fee over tracking error is the "
    "information ratio a manager needs just to pay it. A good active manager's information ratio before fees is "
    "about 0.3, so a fee of at most a tenth of the tracking error is fair for the risk: it leaves the fund two-thirds "
    "of such a manager's alpha. Above 0.15 of the tracking error the fee takes more than half, and is rich for the "
    "risk. A fee under 0.05pp a year is low cost.",
    "A manager's verdict rests on its whole record against its own benchmark and needs 36 months. Net alpha a year "
    "at least two standard errors above nil is adding value, "
    "one to two likely adding, within one unclear, and the same below nil likely costing or costing. Classes "
    "measured against a cash-plus, inflation-plus or appraisal-based benchmark get no verdict on skill or on fee for "
    "risk. Risk needs 12 months; a shorter window is judged on the 12 months to its end. Classes valued by appraisal "
    "or with lagged marks also show risk with Geltner's correction, the measured spread times "
    "root((1 + rho) / (1 - rho)), with rho the month-to-month persistence held between 0 and 0.8.",
    "The Portfolio tab finds the mix with the highest expected return, beta plus alpha, at the fund's risk today. "
    "Beta comes from the IRMP's capital market assumptions (the default, as the IRMP sets the fund's objectives) "
    "or from the fund's own record. Alpha always comes from the record, net of fees, shrunk towards no skill: a "
    "record of y years keeps q / (q + 1) of its alpha, where q is 0.3 squared times y.",
    "On the record lens, unlisted classes' returns are desmoothed (their month-to-month persistence above 0.1 is "
    "taken out, at most 0.75), expected returns are shrunk towards a common mean (Jorion) and covariances towards "
    "one average correlation (Ledoit and Wolf). The IRMP's returns are compound rates, so each is raised by half its "
    "variance before mixes add them up. They describe its horizon, 10 years unless it says, so each is taken to be "
    "uncertain by its volatility over the root of the horizon.",
    "Mixes stay within the IRMP's ranges (10 points either side of SAA without them). A listed class moves at most "
    "5 points of the fund at one review; an unlisted class at most the IRMP's yearly pace (2 points unless it says), "
    "and hedge funds twice that. Cash holds the reserve for unlisted calls and currency hedges, so it never falls "
    "below its policy weight, or today's if lower. A class with under three years of record, or no IRMP assumption, "
    "stays where it is.",
    "The suggested mix is the average of the best mixes over 40 resamples of the record, drawn in 12-month blocks, "
    "and of the IRMP's assumptions (Michaud). A move counts when at least 70% of resamples move the class the same "
    "way by at least 0.25 points. The cost of liquidity is the best mix when unlisted classes keep their pace "
    "against a free hand within the ranges.",
    "The active-risk budget sets each class's share of the fund's active risk taken alone (weight times tracking "
    "error) against a share in proportion to its shrunk information ratio, Grinold and Kahn's rule for independent "
    "managers.",
    "The Insights tab's decisions rest on the last official month. A decision needs 36 months of record with net "
    "alpha of the same sign in both halves, at least a 70% chance of adding value, and a value of at least 0.005pp "
    "of the fund a year; holding the mix is a valid decision. A review of managers decides nothing yet, so it "
    "needs better than even odds that indexing would add value.",
    "Decisions rank by value a year, times the chance of adding it, times how soon it can be made (within weeks 1, "
    "within a year 0.8, over several years or as managers' capacity allows 0.5, at the next commitment 0.3), with "
    "one per theme and at most three. Each is valued against today's portfolio, so values can overlap.",
    "Indexing a listed class is taken to cost 0.05pp a year. Classes measured against inflation or cash plus a "
    "margin are left out of manager and active-risk decisions: a gap to such a benchmark says as much about the "
    "market as the managers. Moving active risk shifts at most a tenth of the fund's, and no class more than "
    "doubles or halves its own.",
    "The IRMP's ranges, alpha target, SAAs, glide paths, capital market assumptions and governance come from "
    "data/irmp_constraints.json, which is never committed (irmp_constraints.template.json shows its shape). "
    "Without it the tabs use defaults and the record lens, and Checks says so.",
]


def arr(values, dp: int = 6) -> list:
    a = np.asarray(values, dtype=float)
    return [None if not np.isfinite(v) else round(float(v), dp) for v in a]


def src(codes) -> str:
    return "".join(codes)


def series_out(s: dict, dp: int = 6) -> dict:
    out = {k: arr(s[k], dp) for k in KEYS if k in s}
    out["src"] = {k: src(s["src"][k]) for k in KEYS if k in s.get("src", {})}
    if "bmv" in s:
        out["bmv"] = arr(s["bmv"], 0)
    return out


def basis_out(frames, months, basis, t, at, flags, names, prov, part, incomplete) -> dict:
    """One basis for the page. `prov` marks provisional months and `part` those covering only part of the
    month, whose 1 year and 3 year figures are left out."""
    def cut(v, k):
        return np.where(part, np.nan, v) if k in ("r1y", "b1y", "r3y", "b3y", "a1y", "al1y") else v

    total = series_out(t)
    total["share"] = {k: arr(v * 100, 4) for k, v in t["share"].items()}
    parts = {}
    for key, entity, name, _, rt in fs.PARTS:
        s = t["parts"][key]
        parts[key] = {"entity": entity, "name": name, "returnType": rt or basis, **series_out(s)}
    whole = series_out(t["whole"])
    classes = []
    for c in at["classes"]:
        row = {"key": c["key"], "name": c["name"], "family": c["family"], "benchmark": names.get(c["key"]),
               "marks": [m + ("p" if q and h else "") for m, q, h in zip(c["marks"], prov, c["held"])]}
        for k in ("w", "saa"):
            row[k] = arr(c[k], 4)
        for k in ("r", "b", "c", "a", "al", "rFytd", "bFytd", "r1y", "b1y", "r3y", "b3y"):
            row[k] = arr(cut(c[k], k))
        row["bmv"] = arr(c["bmv"], 0)
        for p, suffix in (("fytd", "Fytd"), ("1y", "1y")):
            row["a" + suffix] = arr(cut(at["periods"][p][f"a:{c['key']}"], "a" + suffix))
            row["al" + suffix] = arr(cut(at["periods"][p][f"al:{c['key']}"], "al" + suffix))
        classes.append(row)
    month = {k: arr(at[k]) for k in ("selection", "allocation", "mix", "rounding", "closes", "residual")}
    month["vif"] = arr(at["vifBlock"]["a"])
    periods = {p: {k: arr(np.where(part, np.nan, v) if p == "1y" else v) for k, v in lk.items() if ":" not in k}
               for p, lk in at["periods"].items()}
    clients = [{"code": c["code"], "entity": c["entity"], "franking": c["franking"], **series_out(c)}
               for c in fs.clients(frames, months, basis)]
    individual = []
    if incomplete:
        mask = np.array([m in incomplete for m in months])
        for key, name, family, fcim, vif in fa.CLASSES:
            if key == "OV":
                continue
            for group, tree, rt, entities in (("FCIM", fa.FCIM_TREE, basis, fcim),
                                              ("VIF", fa.VIF_TREE, "505", vif)):
                frame = frames[(tree, rt)]
                for entity in entities:
                    s = fs.series(frame, entity, months)
                    material = (np.abs(np.nan_to_num(s["bmv"])) >= fa.TINY) | (np.abs(np.nan_to_num(s["emv"])) >= fa.TINY)
                    available = mask & s["prov"] & np.isfinite(s["r"]) & material
                    held_before = any(i > 0 and np.isfinite(s["emv"][i - 1]) and abs(s["emv"][i - 1]) >= fa.TINY
                                      for i in np.flatnonzero(mask))
                    if not available.any() and not held_before:
                        continue
                    missing = mask & ~available
                    for k in fs.COLS:
                        s[k][missing] = np.nan
                        for i in np.flatnonzero(missing):
                            s["src"][k][i] = "-"
                    label = name if len(entities) == 1 else frame.name(entity)
                    individual.append({"key": key, "entity": entity, "name": label, "family": family, "group": group,
                                       "available": mask.tolist(), **series_out(s)})
    return {"total": total, "whole": whole, "parts": parts, "clients": clients, "flags": flags,
            "attribution": {"month": month, "periods": periods, "classes": classes,
                            "vifBlock": {k: arr(v, 4 if k == "w" else 6) for k, v in at["vifBlock"].items()}},
            "incompleteClasses": individual}


def calculate(frames: dict, months: list[str], incomplete: set[str] = frozenset()) -> dict:
    missing = np.array([m in incomplete for m in months])

    def blank_arrays(value):
        if isinstance(value, dict):
            for v in value.values():
                blank_arrays(v)
        elif isinstance(value, list):
            for v in value:
                blank_arrays(v)
        elif isinstance(value, np.ndarray) and value.shape == missing.shape:
            if value.dtype == bool:
                value[missing] = False
            elif np.issubdtype(value.dtype, np.floating):
                value[missing] = np.nan

    calc = {}
    for basis in ("509", "505"):
        t = fs.total(frames, months, basis)
        for k, v in t.items():
            if k not in ("parts", "whole", "prov", "src"):
                blank_arrays(v)
        t["prov"][missing] = True
        for codes in t["src"].values():
            for i in np.flatnonzero(missing):
                codes[i] = "-"
        at = fa.attribution(frames, months, basis, t)
        blank_arrays(at)
        for c in at["classes"]:
            for i in np.flatnonzero(missing):
                c["marks"][i] = ""
        calc[basis] = {"total": t, "attribution": at}
    return calc


def fees_out(f: dict | None) -> dict | None:
    """The Fees tab's monthly figures: fees and allowances in percentage points, coverage as a fraction."""
    if not f:
        return None
    t = f["total"]
    return {"from": f["from"], "to": f["to"], "official": f.get("official"), "estimated": f.get("estimated", []),
            "total": {"fee": arr(t["fee"]), "allow": arr(t["allow"]), "bmv": arr(t["bmv"], 0),
                      "dollars": arr(t["dollars"], 0)},
            "classes": [{"key": c["key"], "name": c["name"], "family": c["family"], "fee": arr(c["fee"]),
                         "allow": arr(c["allow"]), "cover": arr(c["cover"], 4), "bmv": arr(c["bmv"], 0),
                         "dollars": arr(c["dollars"], 0)} for c in f["classes"]]}


def build(raw: Path, out: Path, manifest: dict) -> dict:
    latest, warnings = fv.latest_common(raw)
    official, frames_off = fs.load(raw, latest)
    calc_off = calculate(frames_off, official)
    daily = fd.read(raw)
    extra, spans = fd.build(daily, latest) if daily else ({}, [])
    if any(s.get("incomplete") for s in spans):
        print("  The newest provisional month has individual figures but required fund aggregates are incomplete.")
    if spans:
        months, frames = fs.load(raw, latest, extra, [s["month"] for s in spans if not s["complete"]],
                                 through=spans[-1]["month"])
        calc = calculate(frames, months, {s["month"] for s in spans if s.get("incomplete")})
    else:
        months, frames, calc = official, frames_off, calc_off
    prov = np.array([m in {s["month"] for s in spans} for m in months])
    part = frames[(fs.TOP, "505")].part
    names = fa.benchmark_names(raw)
    ss = fa.state_street(raw, months)
    stamps = fs.stamps(frames_off, latest)
    checks, flags = fc.run(frames_off, official, calc_off, fa.state_street(raw, official), stamps, warnings)
    if any(s.get("incomplete") for s in spans):
        checks.append({"id": "partialDaily", "title": "Newer daily figures are incomplete", "status": "note",
                       "detail": "Some daily fund aggregates are missing. Available individual series are estimated "
                                 "in the usual format; whole-fund returns and attribution are unavailable until "
                                 "the required aggregates are present."})
    bt = fd.backtest(daily, latest, official, frames_off) if daily else []
    acc = fd.accuracy(bt)
    note = fc.provisional(spans, bt, acc)
    if note:
        checks.insert(1, note)
    rdf = fr.read(raw)
    rf, spread, tie, xl = None, None, None, None
    if rdf is not None:
        rf, spread = fr.risk_free(rdf, months, latest)
        tie, xl = fr.tieout(rdf, frames_off, official, latest)
    checks.append(fr.check(tie, spread))
    on = set(official)
    whole = {s["month"] for s in spans if s["complete"]}
    est = np.array([m in whole for m in months])
    fee = ff.fees(raw, frames, months, np.array([m in on for m in months]), calc["505"]["total"], est)
    checks.append(ff.check(fee, months))
    policy, problems, notes = fi.load()
    pol = fi.policy_saa(policy, frames_off, official, len(official) - 1, calc_off["505"]["total"])
    checks.append(fi.check(policy, problems, notes, pol))
    part_m = {s["month"] for s in spans if not s["complete"]}
    mgr_at, mgr_b = fm.part_components(frames, months, calc["505"]["attribution"], calc["505"]["total"]["b"],
                                       part_m, fs.TOP)
    mtrees = fm.load_trees(raw)
    mgr, mgr_check = fm.build(raw, months, np.array([m in on or m in whole or m in part_m for m in months]),
                              mgr_at, mgr_b, DATA, fm.provisional_trees(raw, daily, spans, latest), part_m, mtrees)
    if mgr:
        mgr["part"] = fm.part_summary(mgr_at, months, mgr_b, part_m)
    checks.append(mgr_check)
    lim, lim_checks = fmc.build(raw, DATA, months, mgr, mtrees)
    checks.extend(lim_checks)
    exante, xa_checks = fx.build(raw, out)
    checks.extend(xa_checks)
    # The page opens on the latest whole month - official, or estimated from complete daily figures - so a
    # month only days old does not take the place of the month just finished; it stays in the month list.
    whole_months = [s["month"] for s in spans if s.get("complete") and not s.get("incomplete")]
    focus = max(whole_months + [official[-1]])
    data = {
        "generatedAt": dt.datetime.now().isoformat(timespec="seconds"), "latestMonth": official[-1],
        "focusMonth": focus, "months": months, **stamps, "pulledAt": manifest.get("pulledAt"),
        "signIn": manifest.get("signIn"),
        "provisional": [{k: s.get(k) for k in ("month", "asof", "complete", "share", "days", "monthEnd", "mended",
                                               "rebuilt", "excluded", "incomplete", "assumptions")}
                        for s in spans],
        "backtest": {"months": [r["month"] for r in bt], "accuracy": acc, "detail": bt},
        "splice": fs.SPLICE, "vifFrom": fs.VIF_FROM, "attributionFrom": fa.FCIM_FROM,
        "vifClassesFrom": fa.VIF_CLASSES_FROM, "benchmarks": names,
        "bases": {b: basis_out(frames, months, b, c["total"], c["attribution"], flags[b], names, prov, part,
                               {s["month"] for s in spans if s.get("incomplete")})
                  for b, c in calc.items()},
        "stateStreet": {"from": ss["from"], "returnType": ss["returnType"], "overlay": arr(ss["overlay"]),
                        "fcimResidual": arr(calc["505"]["attribution"]["residual"]),
                        "parts": {k: {"entity": v["entity"],
                                      "month": {m: arr(a) for m, a in v["month"].items()},
                                      "fytd": {m: arr(a) for m, a in v["fytd"].items()}}
                                  for k, v in ss["parts"].items()}},
        "checks": checks, "assumptions": ASSUMPTIONS,
        "risk": {"riskFree": None if rf is None else arr(rf), "tieout": tie,
                 "total": {b: {k: arr(v) for k, v in fr.rolling(np.where(part, np.nan, c["total"]["r"]),
                                                               np.where(part, np.nan, c["total"]["b"])).items()}
                           for b, c in calc.items()}},
        "fees": fees_out(fee),
        "managers": mgr,
        "limits": lim,
        "exante": exante,
        "policy": fi.page(policy, pol),
        "sources": [{k: p.get(k) for k in ("file", "tree", "returnType", "use", "sql", "rows", "lastMonth")}
                    for p in fv.pull_list(manifest, latest)],
    }
    out.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, separators=(",", ":"), allow_nan=False)
    (out / "fcim_data.json").write_text(text, encoding="utf-8")
    (out / "fcim_data.js").write_text(
        "// Generated by refresh_fcim_data.py. Official figures, internal use only. Do not commit.\n"
        f"window.FCIM_DATA = {text};\n", encoding="utf-8")
    try:
        import fcim_excel
        fcim_excel.write(out / "FCIM VIF returns check.xlsx", data, risk=xl, fees=fee)
    except PermissionError:
        print("  The Excel check file is open, so it was not updated. Close it and refresh again.")
    summary(data, calc)
    return data


def summary(data: dict, calc: dict) -> None:
    print(f"Latest official month: {label(data['latestMonth'])} (loaded {data['asat']})")
    months = data["months"]
    for i in range(months.index(data["latestMonth"]), len(months)):
        s = next((p for p in data["provisional"] if p["month"] == months[i]), None)
        if s:
            print(f"Provisional {label(months[i])}: State Street's daily figures to {s['asof']}"
                  + ("" if s["complete"] else " (part month)"))
            for x in s.get("excluded") or []:
                print(f"  left out {x['day']}: {x['reason']}")
            for e, days in (s.get("rebuilt") or {}).items():
                print(f"  {e} rebuilt from its parts for {len(days)} day(s)")
        for basis, c in calc.items():
            t = c["total"]
            cells = []
            for r, b, name in (("r", "b", "month"), ("rFytd", "bFytd", "FYTD"), ("r1y", "b1y", "1y"),
                               ("r3y", "b3y", "3y pa")):
                if t[r][i] == t[r][i] and t[b][i] == t[b][i]:
                    cells.append(f"{name} {t[r][i]:+.4f} vs {t[b][i]:+.4f} = {t[r][i] - t[b][i]:+.4f}pp")
            print(f"  {'franking on ' if basis == '509' else 'franking off'} " + "; ".join(cells))
    acc = data["backtest"]["accuracy"]
    if acc:
        print(f"  Back-test ({', '.join(label(m) for m in data['backtest']['months'])}): largest miss on the total "
              f"return {acc.get('total.r', 0):.3f}pp, benchmark {acc.get('total.b', 0):.3f}pp, "
              f"net alpha {acc.get('total.a', 0):.3f}pp")
    counts = {}
    for chk in data["checks"]:
        counts[chk["status"]] = counts.get(chk["status"], 0) + 1
    print("  Checks: " + ", ".join(f"{v} {k}" for k, v in sorted(counts.items())))
    for chk in data["checks"]:
        if chk["status"] == "warn":
            print("   WARN " + (chk["title"] + ": " + chk["detail"]).encode("ascii", "replace").decode())


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--offline", action="store_true", help="rebuild from the last pull without connecting")
    ap.add_argument("--to-month", help="last month end to request (YYYY-MM-DD); default: last month end")
    ap.add_argument("--raw-dir", type=Path, default=RAW, help=argparse.SUPPRESS)
    ap.add_argument("--out-dir", type=Path, default=DATA, help=argparse.SUPPRESS)
    args = ap.parse_args()
    if args.offline:
        manifest = fv.read_manifest(args.raw_dir)
    else:
        to_month = month_end(args.to_month) if args.to_month else add_months(month_end(dt.date.today()), -1)
        manifest = fv.pull(args.raw_dir, to_month)
    build(args.raw_dir, args.out_dir, manifest)
    print(f"Wrote {args.out_dir / 'fcim_data.js'} and the Excel check. Open the dashboard with "
          "launch_fcim_dashboard.ps1.")


if __name__ == "__main__":
    main()
