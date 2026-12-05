"""Ex-post risk for the FCIM + VIF dashboard: the Vault's own risk figures, its bank bill return, and a tie-out
of the page's risk method against the Vault.

RISK_PERFORMANCE_VDM publishes tracking error, volatility and information ratios for single holdings only, not
for FCIM, VIF or the total. So the page works out its own (fcim_risk.js) with the Vault's method:
  tracking error     sample standard deviation (n - 1) of monthly return less benchmark, times the root of 12
  volatility         sample standard deviation of monthly returns, times the root of 12
  information ratio  annualised return less annualised benchmark, over tracking error
where annualised means compounded and raised to the power 12 over the number of months, and every month in the
window must be there. This module ties that out in two steps, for each holding the Vault publishes risk figures
for: the method on the risk view's own monthly figures against its published ones, then the risk view's monthly
figures against the dashboard's official ones, which the page uses. A few holdings' risk-view benchmarks differ
from the official ones, so their published risk figures differ from the page's. It also reads the Vault's
risk-free rate, the bank bill return, for the page's Sharpe ratios.
The view takes a list of holdings and returns their whole monthly history, with no return type parameter, so
Net of fees 2 (505) is picked out afterwards. Its figures are decimals; the dashboard's are per cent.
"""
from __future__ import annotations

import math
from pathlib import Path

import numpy as np
import pandas as pd

import fcim_attrib as fa
import fcim_vault as fv
from fcim_checks import listing, pp
from fcim_vault import label

RISK_FILE = "risk.csv"
RISK_TYPE = 505
RISK_COLUMNS = [
    "entityId", "RETURN_TYPE_CODE", "sourceName", "endDate", "BenchmarkID", "BenchmarkName", "ONE_MONTH_ROR",
    "BenchmarkReturn", "ExcessReturn_RiskFree", "Tracking Error 1 yr DV", "Tracking Error 3 yr DV",
    "Tracking Error 5 yr DV", "Volatility 1 yr DV", "Volatility 3 yr DV", "Volatility 5 yr DV", "Information 1 yr",
    "Information 3 yr", "Information 5 yr", "One Year Portfolio Return", "One Year Benchmark Return",
    "Three Year Portfolio Return", "Three Year Benchmark Return", "Five Year Portfolio Return",
    "Five Year Benchmark Return",
]
STATS = {  # key: (Vault column, months, measure)
    "te1": ("Tracking Error 1 yr DV", 12, "te"), "te3": ("Tracking Error 3 yr DV", 36, "te"),
    "te5": ("Tracking Error 5 yr DV", 60, "te"), "vol1": ("Volatility 1 yr DV", 12, "vol"),
    "vol3": ("Volatility 3 yr DV", 36, "vol"), "vol5": ("Volatility 5 yr DV", 60, "vol"),
    "ir1": ("Information 1 yr", 12, "ir"), "ir3": ("Information 3 yr", 36, "ir"),
    "ir5": ("Information 5 yr", 60, "ir"),
}
PERIODS = {  # months: the Vault's own period return and benchmark behind its information ratio
    12: ("One Year Portfolio Return", "One Year Benchmark Return"),
    36: ("Three Year Portfolio Return", "Three Year Benchmark Return"),
    60: ("Five Year Portfolio Return", "Five Year Benchmark Return"),
}
KINDS = {"te": "tracking error", "vol": "volatility", "ir": "information ratio"}
MEASURES = {"te": "Tracking error", "vol": "Volatility", "ir": "Information ratio"}
TOLERANCE = {"te": 0.01, "vol": 0.01, "ir": 0.01}  # percentage points for tracking error and volatility
IR_FROM_TE = 0.10  # percentage points: below this tracking error an information ratio is too touchy to compare
INPUT_TOLERANCE = 0.0005  # percentage points a month: closer than this, the two views' monthly figures agree
PERIOD_TOLERANCE = 0.005  # percentage points: a period return this close to the monthly ones compounded agrees
OVERLAY = "OV"  # returns on a tiny base, so the page measures the overlay by its alpha only
EXTRA = {"DTCAA": ("FCIM", "FCIM"), "FFTLTCA": ("VIF", "VIF"), "DTFCIM2": ("FCIM + VIF", "Total"),
         "DRCH001V": ("Cash account", "Cash account")}
SOURCES = (("129089", "505"), ("145594", "505"), ("147482", "505"))  # where each holding's own figures are read


def holdings() -> dict:
    """Every holding the page draws on, bar the overlay: entity -> (asset class or name, part)."""
    out = {}
    for key, name, _, fents, vents in fa.CLASSES:
        if key == OVERLAY:
            continue
        out.update({e: (name, "FCIM") for e in fents})
        out.update({e: (name, "VIF") for e in vents})
    out.update({e: v for e, v in EXTRA.items() if e not in out})
    return out


def risk_sql(entities, end: str) -> str:
    cols = ", ".join(f'"{c}"' for c in RISK_COLUMNS)
    ents = ", ".join(f"'{e}'" for e in entities)
    return f"SELECT {cols} FROM RISK_PERFORMANCE_VDM(entityId=[{ents}], endDate='{end}')"


def pull(vault, raw: Path, to_month: str) -> dict:
    """The Vault's risk figures for every holding, Net of fees 2, in one query."""
    ents = list(holdings())
    df, sql, secs = fv._run(vault, lambda end: risk_sql(ents, end), to_month)
    missing = [c for c in RISK_COLUMNS if c not in df.columns]
    if df.empty or missing:
        raise RuntimeError("the risk view returned " + (f"no {', '.join(missing)}" if missing else "no rows"))
    df = df[pd.to_numeric(df["RETURN_TYPE_CODE"], errors="coerce") == RISK_TYPE]
    df.to_csv(raw / RISK_FILE, index=False)
    last = fv.month_ends(df["endDate"]).max() if len(df) else None
    print(f"  risk figures: {len(df):>6} rows for {df['entityId'].nunique()} holdings"
          + (f" to {label(last)}" if last else "") + f" ({secs:.0f} s)")
    return {"file": RISK_FILE, "tree": "none (by holding)", "returnType": str(RISK_TYPE),
            "use": "the Vault's own tracking error, volatility and information ratios for single holdings, to tie "
                   "out the Risk tab's method, and its bank bill return for Sharpe ratios",
            "sql": sql, "rows": len(df), "seconds": round(secs, 1), "lastMonth": last}


def read(raw: Path) -> pd.DataFrame | None:
    path = raw / RISK_FILE
    if not path.exists():
        return None
    df = pd.read_csv(path, low_memory=False)
    df["month"] = fv.month_ends(df["endDate"]).str[:7].to_numpy()
    return df.drop_duplicates(["entityId", "month"], keep="last")


def risk_free(df: pd.DataFrame, months: list[str], latest: str) -> tuple[np.ndarray, float]:
    """The bank bill return each month in per cent, the Vault's risk-free rate, and how far any holding's
    differs from it. Months after the latest official one carry that month's figure."""
    rf = (pd.to_numeric(df["ONE_MONTH_ROR"], errors="coerce")
          - pd.to_numeric(df["ExcessReturn_RiskFree"], errors="coerce")) * 100
    by = rf.groupby(df["month"]).median()
    k = months.index(latest[:7])
    seen = df["month"].isin(months[:k + 1]).to_numpy() & rf.notna().to_numpy()
    spread = float(np.max(np.abs(rf[seen].to_numpy() - by.reindex(df["month"][seen]).to_numpy()))) if seen.any() else 0.0
    out = np.array([by.get(m, np.nan) for m in months], dtype=float)
    out[k + 1:] = out[k]
    return out, spread


def measures(r: np.ndarray, b: np.ndarray, n: int) -> dict:
    """Tracking error and volatility (per cent) and the information ratio over the n months to each month, where
    every month in the window has its figures; also the annualised return and benchmark ("rp", "bp")."""
    out = {k: np.full(len(r), np.nan) for k in (*KINDS, "rp", "bp")}
    for i in range(n - 1, len(r)):
        rr, bb = r[i - n + 1:i + 1], b[i - n + 1:i + 1]
        if np.isnan(rr).any():
            continue
        out["vol"][i] = np.std(rr, ddof=1) * math.sqrt(12)
        if np.isnan(bb).any():
            continue
        te = np.std(rr - bb, ddof=1) * math.sqrt(12)
        out["te"][i] = te
        ann_r = (np.prod(1 + rr / 100) ** (12 / n) - 1) * 100
        ann_b = (np.prod(1 + bb / 100) ** (12 / n) - 1) * 100
        out["rp"][i], out["bp"][i] = ann_r, ann_b
        if te > 0:
            out["ir"][i] = (ann_r - ann_b) / te
    return out


def rolling(r, b) -> dict:
    """Tracking error, volatility and information ratio over 1, 3 and 5 years to each month (te1, vol3, ir5 and
    so on), for the Excel workbook and to check the page's own working (fcim_risk.test.js)."""
    r, b, out = np.asarray(r, dtype=float), np.asarray(b, dtype=float), {}
    for years in (1, 3, 5):
        m = measures(r, b, 12 * years)
        out.update({f"{k}{years}": m[k] for k in KINDS})
    return out


def _series(g: pd.DataFrame, at: np.ndarray, keep: np.ndarray, n: int, column: str, scale: float) -> np.ndarray:
    out = np.full(n, np.nan)
    out[at] = pd.to_numeric(g.loc[keep, column], errors="coerce").to_numpy(dtype=float) * scale
    return out


def _stats(r: np.ndarray, b: np.ndarray) -> dict:
    """The STATS keys, plus each window's annualised return and benchmark (rp1, bp3 and so on)."""
    by_n = {n: measures(r, b, n) for n in PERIODS}
    out = {key: by_n[n][kind] for key, (_, n, kind) in STATS.items()}
    out.update({f"{k}{n // 12}": by_n[n][k] for n in PERIODS for k in ("rp", "bp")})
    return out


def _odd(g: pd.DataFrame, at: np.ndarray, keep: np.ndarray, n: int, method: dict) -> tuple[dict, float]:
    """By window length, months where the Vault's own period return or benchmark, which its information ratio is
    worked from, differs from its monthly figures compounded; and the largest difference."""
    out, largest = {}, 0.0
    for span, cols in PERIODS.items():
        d = np.zeros(n)
        for col, ours in zip(cols, (method[f"rp{span // 12}"], method[f"bp{span // 12}"])):
            v = _series(g, at, keep, n, col, 100)
            both = np.isfinite(v) & np.isfinite(ours)
            d = np.maximum(d, np.abs(np.where(both, v, 0.0) - np.where(both, ours, 0.0)))
        out[span] = d > PERIOD_TOLERANCE
        largest = max(largest, float(d.max()))
    return out, largest


def _compare(pub: dict, ours: dict, skip: dict) -> tuple[dict, np.ndarray, int]:
    """The largest gap by measure where both have a figure, the months compared and how many figures. An
    information ratio is compared only where the published tracking error is big enough, and not in months where
    the Vault's own period return behind it does not compound from its monthly figures (`skip`)."""
    gap, count = {k: 0.0 for k in KINDS}, 0
    on = np.zeros(len(pub["te1"]), bool)
    for key, (_, span, kind) in STATS.items():
        both = np.isfinite(pub[key]) & np.isfinite(ours[key])
        if kind == "ir":
            both &= (np.nan_to_num(pub["te" + key[2:]], nan=0.0) >= IR_FROM_TE) & ~skip[span]
        on |= both
        count += int(both.sum())
        if both.any():
            gap[kind] = max(gap[kind], float(np.max(np.abs(ours[key][both] - pub[key][both]))))
    return gap, on, count


def _gaps(ours: np.ndarray, vault: np.ndarray, months: list[str]) -> dict | None:
    """Months where the dashboard's monthly figure and the risk view's differ, where both have one."""
    both = np.isfinite(ours) & np.isfinite(vault)
    d = np.where(both, np.abs(np.where(both, ours, 0.0) - np.where(both, vault, 0.0)), 0.0)
    w = np.flatnonzero(d > INPUT_TOLERANCE)
    if not len(w):
        return None
    return {"months": int(len(w)), "from": months[w[0]], "to": months[w[-1]], "largest": round(float(d.max()), 6)}


def tieout(df: pd.DataFrame, frames: dict, months: list[str], latest: str) -> tuple[dict, dict]:
    """Each holding's published risk figures against the page's method run on the risk view's own monthly figures
    (does the method tie?) and on the dashboard's official ones (what the page uses), and where those two sets of
    monthly figures differ. The official figures count only in months the page uses them: the holding is worth at
    least $1m at the start of the month, as for asset class returns. `frames` and `months` are the official ones.
    Returns a summary for the page and rows for the Excel workbook."""
    end = months.index(latest[:7])
    pos, n = {m: i for i, m in enumerate(months)}, len(months)
    rows, figures, inputs = [], [], []
    worst, total = {k: 0.0 for k in KINDS}, 0
    for e, (name, part) in holdings().items():
        g = df[df["entityId"] == e]
        idx = g["month"].map(pos)
        keep = (idx.notna() & (idx <= end)).to_numpy()
        at = idx[keep].astype(int).to_numpy()
        pub = {key: _series(g, at, keep, n, col, 1 if kind == "ir" else 100) for key, (col, _, kind) in STATS.items()}
        rv, bv = (_series(g, at, keep, n, c, 100) for c in ("ONE_MONTH_ROR", "BenchmarkReturn"))
        method = _stats(rv, bv)
        skip, odd_by = _odd(g, at, keep, n, method)
        gap, on, count = _compare(pub, method, skip)
        if not on.any():
            continue
        total += count
        for kind in KINDS:
            worst[kind] = max(worst[kind], gap[kind])
        frame = next((frames[s] for s in SOURCES if s in frames and e in frames[s].rows), None)
        r, b = np.full(n, np.nan), np.full(n, np.nan)
        if frame is not None:
            used = np.abs(np.nan_to_num(frame.get(e, "BMV_WITH_ACCRUALS"), nan=0.0)) >= fa.TINY
            used[end + 1:] = False
            r = np.where(used, frame.get(e, "ONE_MONTH_ROR"), np.nan)
            b = np.where(used, frame.get(e, "Return - 1 Month"), np.nan)
        page = _stats(r, b)
        latest_te = None
        for key in ("te3", "te1", "te5"):
            w = np.flatnonzero(np.isfinite(pub[key]) & np.isfinite(method[key]))
            if len(w):
                j = int(w[-1])
                latest_te = {"key": key, "month": months[j], "vault": _num(pub[key][j]),
                             "method": _num(method[key][j]), "page": _num(page[key][j])}
                break
        odd = np.logical_or.reduce([skip[s] & np.isfinite(pub[f"ir{s // 12}"]) for s in PERIODS])
        wo, w = np.flatnonzero(odd), np.flatnonzero(on)
        rows.append({"entity": e, "name": name, "part": part, "from": months[w[0]], "to": months[w[-1]],
                     "months": int(len(w)), "figures": count, "worst": {k: round(v, 6) for k, v in gap.items()},
                     "over": [k for k in KINDS if gap[k] > TOLERANCE[k]],
                     "page": {k: round(v, 6) for k, v in _compare(pub, page, skip)[0].items()},
                     "inputs": {"months": int((np.isfinite(r) & np.isfinite(rv)).sum()), "r": _gaps(r, rv, months),
                                "b": _gaps(b, bv, months)},
                     "periods": None if not len(wo) else {
                         "months": int(len(wo)), "from": months[wo[0]], "to": months[wo[-1]],
                         "largest": round(odd_by, 6),
                         "years": [s // 12 for s in PERIODS if (skip[s] & np.isfinite(pub[f"ir{s // 12}"])).any()]},
                     "latest": latest_te})
        for j in range(end + 1):
            for key, (_, span, kind) in STATS.items():
                if np.isfinite(pub[key][j]):
                    note = ("The Vault's own period return does not compound from its monthly figures"
                            if kind == "ir" and skip[span][j] else "")
                    figures.append([e, name, part, months[j], MEASURES[kind], span // 12, _num(pub[key][j]),
                                    _num(method[key][j]), _num(page[key][j]), note])
            if (np.isfinite(r[j]) and np.isfinite(rv[j]) and abs(r[j] - rv[j]) > INPUT_TOLERANCE) or \
                    (np.isfinite(b[j]) and np.isfinite(bv[j]) and abs(b[j] - bv[j]) > INPUT_TOLERANCE):
                inputs.append([e, name, part, months[j], _num(rv[j]), _num(r[j]), _num(bv[j]), _num(b[j])])
    return {"rows": rows, "worst": {k: round(v, 6) for k, v in worst.items()}, "tolerance": TOLERANCE,
            "irFromTe": IR_FROM_TE, "inputTolerance": INPUT_TOLERANCE, "periodTolerance": PERIOD_TOLERANCE,
            "from": min((r["from"] for r in rows), default=None), "to": max((r["to"] for r in rows), default=None),
            "figures": total}, {"figures": figures, "inputs": inputs}


def _num(v) -> float | None:
    return None if not np.isfinite(v) else round(float(v), 6)


def _span(s: dict) -> str:
    when = (label(s["from"]) if s["months"] == 1
            else f"{s['months']} months from {label(s['from'])} to {label(s['to'])}")
    return f"{when}, by up to {pp(s['largest'], 3)}"


def check(summary: dict | None, spread: float | None) -> dict:
    """The tie-out as a data check: a warning if the method misses the Vault's figures on the Vault's own monthly
    figures, a note if only the monthly figures differ (so the published figures differ from the page's)."""
    title = "Ex-post risk method ties to the Vault's own risk figures"
    if not summary or not summary["rows"]:
        return {"id": "risk", "title": title, "status": "note",
                "detail": "The Vault's risk figures were not pulled, so the Risk tab's method is not tied out this "
                          "time and Sharpe ratios are not shown. Refresh again to pull them."}
    rows, w = summary["rows"], summary["worst"]
    over = [r for r in rows if r["over"]]
    differ = [r for r in rows if r["inputs"]["r"] or r["inputs"]["b"]]
    odd = [r for r in rows if r.get("periods")]
    status = "warn" if over else "note" if differ or odd else "pass"
    text = (f"The Vault publishes tracking error, volatility and information ratios for single holdings only, so the "
            f"page works them out itself with the Vault's method. On the Vault's own monthly figures, the method "
            f"matches the {summary['figures']:,} risk figures it publishes for {len(rows)} holdings from "
            f"{label(summary['from'])} to {label(summary['to'])}: tracking error to within {pp(w['te'], 4)}, "
            f"volatility {pp(w['vol'], 4)} and information ratios {w['ir']:.4f} (where tracking error is at least "
            f"{pp(IR_FROM_TE)}).")
    if over:
        names = [f"{r['name']} ({r['part']}, {r['entity']}): " + ", ".join(
            f"{KINDS[k]} {pp(r['worst'][k], 3) if k != 'ir' else format(r['worst'][k], '.3f')}" for k in r["over"])
            for r in over]
        text += f" Beyond {pp(TOLERANCE['te'])}: {listing(names)}."
    if odd:
        words = {1: "one", 3: "three", 5: "five"}
        items = [f"{r['name']} ({r['part']}, {r['entity']}), whose {' and '.join(words[y] for y in r['periods']['years'])}"
                 f"-year return{'s differ' if len(r['periods']['years']) > 1 else ' differs'} in "
                 f"{_span(r['periods'])}" for r in odd]
        text += (f" The Vault works each information ratio out from its own one, three or five-year return and "
                 f"benchmark, which compound from its monthly figures for every holding except {listing(items)}; "
                 f"its published information ratios there are left out.")
    text += " The page runs the method on the dashboard's official monthly returns and benchmarks, so its alphas " \
            "are the Returns tab's."
    if differ:
        items = []
        for r in differ:
            bits = [f"its {word} in {_span(r['inputs'][k])}" for k, word in (("b", "benchmark"), ("r", "return"))
                    if r["inputs"][k]]
            items.append(f"{r['name']} ({r['part']}, {r['entity']}): " + " and ".join(bits))
        text += (f" In months a holding is worth at least $1m, those match the risk view's to "
                 f"{pp(INPUT_TOLERANCE, 4)} a month, except {listing(items)}. So these holdings' published risk "
                 f"figures differ from the page's; the Risk tab shows both.")
    else:
        text += (f" In months a holding is worth at least $1m, those match the risk view's to within "
                 f"{pp(INPUT_TOLERANCE, 4)} a month.")
    if spread is not None:
        text += (f" The bank bill return behind the Sharpe ratios is the Vault's risk-free rate, the same for every "
                 f"holding to within {pp(spread, 4)} a month.")
    return {"id": "risk", "title": title, "status": status, "detail": text}