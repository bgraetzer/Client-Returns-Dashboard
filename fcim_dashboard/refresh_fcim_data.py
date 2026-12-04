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


def basis_out(frames, months, basis, t, at, flags, names, prov, part) -> dict:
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
    return {"total": total, "whole": whole, "parts": parts, "clients": clients, "flags": flags,
            "attribution": {"month": month, "periods": periods, "classes": classes,
                            "vifBlock": {k: arr(v, 4 if k == "w" else 6) for k, v in at["vifBlock"].items()}}}


def calculate(frames: dict, months: list[str]) -> dict:
    calc = {}
    for basis in ("509", "505"):
        t = fs.total(frames, months, basis)
        calc[basis] = {"total": t, "attribution": fa.attribution(frames, months, basis, t)}
    return calc


def build(raw: Path, out: Path, manifest: dict) -> dict:
    latest, warnings = fv.latest_common(raw)
    official, frames_off = fs.load(raw, latest)
    calc_off = calculate(frames_off, official)
    daily = fd.read(raw)
    extra, spans = fd.build(daily, latest) if daily else ({}, [])
    if spans:
        months, frames = fs.load(raw, latest, extra, [s["month"] for s in spans if not s["complete"]])
        calc = calculate(frames, months)
    else:
        months, frames, calc = official, frames_off, calc_off
    prov = np.array([m in {s["month"] for s in spans} for m in months])
    part = frames[(fs.TOP, "505")].part
    names = fa.benchmark_names(raw)
    ss = fa.state_street(raw, months)
    stamps = fs.stamps(frames_off, latest)
    checks, flags = fc.run(frames_off, official, calc_off, fa.state_street(raw, official), stamps, warnings)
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
    focus = next((s["month"] for s in reversed(spans) if s["complete"]), official[-1])
    data = {
        "generatedAt": dt.datetime.now().isoformat(timespec="seconds"), "latestMonth": official[-1],
        "focusMonth": focus, "months": months, **stamps, "pulledAt": manifest.get("pulledAt"),
        "signIn": manifest.get("signIn"),
        "provisional": [{k: s.get(k) for k in ("month", "asof", "complete", "share", "days", "monthEnd", "mended")}
                        for s in spans],
        "backtest": {"months": [r["month"] for r in bt], "accuracy": acc, "detail": bt},
        "splice": fs.SPLICE, "vifFrom": fs.VIF_FROM, "attributionFrom": fa.FCIM_FROM,
        "vifClassesFrom": fa.VIF_CLASSES_FROM, "benchmarks": names,
        "bases": {b: basis_out(frames, months, b, c["total"], c["attribution"], flags[b], names, prov, part)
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
        fcim_excel.write(out / "FCIM VIF returns check.xlsx", data, risk=xl)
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
