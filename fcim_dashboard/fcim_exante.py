"""Ex-ante risk for the Risk ex-ante tab, read-only from two sources.

- MSCI RiskManager's forecasts in the Data Vault (RISK_MANAGER_CONTRIBUTION_VDM). The primary portfolio (RMAACT3) is
  daily and runs down to each position. The reference portfolios are the SAA weights with actual positions (SAA TA:
  the risk of not being at SAA weight is the gap to it), the benchmarks at SAA weights (SAA TB), SAA plus the AAA
  targets (SAA+DAA TA) and the raw portfolio before the best-practice modelling of unlisted assets (RMAACT1), with
  the what-if portfolios at month-ends.
- The semantic model behind the Tracking Error dashboard in Power BI: RiskManager's active risk against the benchmark
  for the whole fund, each asset class and the internal teams, and the correlations between asset classes. Its
  workspace, model and labels are set in data/exante_config.json (git-ignored; see exante_config.template.json) and it
  is read with the same Windows sign-in as the Vault.

The pull keeps its extracts in data/raw/exante. The build gives DATA.exante a summary and writes, under data/exante/,
series.js (the time series), one file per date with the detail and one with every position, which the page loads when
it needs them. Where RiskManager's total row disagrees with its own asset classes (it has carried a duration near zero and
scenario results shifted one place along), the classes' sums are used and the checks say so; where a run of the
reference portfolios has no figures, the latest complete run stands in, named.

  python fcim_exante.py --pull      pull (only what is new) and build into data/
  python fcim_exante.py             rebuild from the last pull
"""
from __future__ import annotations

import argparse
import bisect
import datetime as dt
import hashlib
import json
import math
import re
import shutil
import time
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
CONFIG = DATA / "exante_config.json"
SUB = "exante"

VIEW = "RISK_MANAGER_CONTRIBUTION_VDM"
ACTUAL, SAA_ACTUAL, SAA_BENCH, SAA_TILT, RAW = "RMAACT3", "RMCSAATA", "RMCSAATB", "RMCSDAA", "RMAACT1"
REFS = (SAA_ACTUAL, SAA_BENCH, SAA_TILT, RAW)
WHATIF = "RMW"
AC, CIS, CISPOS = "VFMC-Risk-AssetClassModel", "VFMC-ClientInvestmentStrategyModel", "VFMC-RiskCISPosModel"
FROM = "2020-07-01"
SNAP_FROM = "2024-07-01"   # month-end detail from here: the Tracking Error dashboard starts in July 2024
SNAP_WEEKS = 8             # and the latest Wednesdays, when the reference portfolios are run
WINDOW_DAYS = 366
PBI_SCOPE = "https://analysis.windows.net/powerbi/api/.default"
PBI_API = "https://api.powerbi.com/v1.0/myorg"

HIST_FILE, REF_FILE, TE_FILE, CORR_FILE = "rm_history.csv.gz", "rm_refs.csv.gz", "te_rows.csv.gz", "te_corr.csv.gz"
SNAP_PREFIX = "rm_snap_"

M = {  # short key: RiskManager column (all in AUD; volatility and VaR as positive amounts)
    "pv": "RM PV AUD - Total", "vol": "Annualised Volatility - Monthly - Total",
    "volD": "Annualised Volatility - Daily - Total", "volW": "Annualised Volatility - Weekly - Total",
    "isd": "Incremental SD - Monthly - Total", "v95": "VaR Hist 95 - 1Y LB - Total",
    "v95l": "VaR Hist 95 - 20Y LB - Total", "v99": "VaR Hist 99 - 20Y LB - Total",
    "i95": "Incremental VaR 95% - 1Y LB - Total", "i95l": "Incremental VaR 95% - 20Y LB - Total",
    "i99": "Incremental VaR 99% - 20Y LB - Total", "beta": "Equity Beta Total",
    "dv01": "DV01 Yield Curve +1 bp - Total", "cv01": "Delta CV01 (Credit Spread + 1bp) - Total",
    "idv01": "DV01 Inflation +1bp - Total", "nexp": "Net Exposure",
}
# Incremental VaR by kind of risk; IR Total is IR Market plus Issuer Specific, so it is left out.
TYPES = {"equity": "Equity Risk", "fx": "FX Risk", "rates": "IR Market Risk", "credit": "Issuer Specific Risk",
         "inflation": "Inflation Risk", "property": "Private Real Estate Risk", "vega": "Vega Risk",
         "commodity": "Commodity Risk", "idio": "Idiosyncratic Risk"}
TYPE_COLS = {"99": "Incremental VaR 99% - 20Y LB - ", "95": "Incremental VaR 95% - 1Y LB - "}
STRESS = [  # key, column, kind
    ("gfc", "Delta PV - Total - Total - GFC", "hist"), ("covid", "Covid Market Crash Delta PV Total", "hist"),
    ("dotcom", "Delta PV - Total - Total - Dot Com Bust", "hist"),
    ("crash87", "Delta PV - Total - Total - 1987 Stock Crash", "hist"),
    ("bond94", "Delta PV - Total - 1994 Bond Crash", "hist"),
    ("asia", "Delta PV - Total - Total - Asian Financial Crisis", "hist"),
    ("russia", "Delta PV - Total - Total - Russian Crisis", "hist"),
    ("rec90", "Delta PV - Total - Total - Early 1990s recession", "hist"),
    ("rec80", "Delta PV - Total - Total - Early 1980s Recession", "hist"),
    ("usdoil", "Delta PV - Total - Total - USD Devaluation & Oil Shock", "hist"),
    ("eqdn", "Delta PV - Total - Total - Equity -10%", "shock"), ("equp", "Delta PV - Total -Total - Equity +10%", "shock"),
    ("rup", "Delta PV - Total - Rates +100bps", "shock"), ("rdn", "Delta PV - Total - Rates -100bps", "shock"),
    ("cup", "Delta PV - Total - Credit Spread +100bps", "shock"), ("cdn", "Delta PV - Total - Credit Spread -100bps", "shock"),
    ("iup", "Delta PV - Total - Inflation +100bps", "shock"), ("idn", "Delta PV - Total - Inflation -100bps", "shock"),
    ("audup", "Delta PV - Total - AUD FX +10%", "shock"), ("auddn", "Delta PV - Total - AUD FX -10%", "shock"),
    ("ca1", "Delta PV - Total - Cycle Aware 1", "cycle"), ("ca2", "Delta PV - Total - Cycle Aware 2", "cycle"),
    ("ca3", "Delta PV - Total - Cycle Aware 3", "cycle"),
]
KEY_RATES = [("3M", "3M"), ("6M", "6M"), ("1Y", "12M"), ("2Y", "24M"), ("3Y", "36M"), ("4Y", "48M"), ("5Y", "60M"),
             ("7Y", "84M"), ("10Y", "120M"), ("15Y", "180M"), ("20Y", "240M"), ("30Y", "360M")]
KR_COL = "DV01 Yield Curve +1 bp - "
ID_COLS = ["begin_effective_date", "entity_id", "Entity Name", "Entity Long Name", "dictionaryName", "Level", "Name",
           "perf_freq_code"]
POS_TEXT = ["issueName", "ISIN", "Ticker", "VFMC_SecurityName", "RMG_SecurityDescription", "VFMC_Asset Class",
            "VFMC_Sub Asset Class", "VFMC_Strategy", "VFMC_ManagerName", "VFMC_Int_Ext", "VFMC_Instrument_Type",
            "VFMC_SecType", "VFMC_IsDerivative", "VFMC_IsCash", "gicsSector", "VFMC_Country", "VFMC_ClientGroup",
            "VFMC_ClientInvestmentStrategy", "S&P Rtg", "Moody Rtg", "RMG_PositionIsProxied", "currencyCode"]


def _num_cols(types=True, stress=True, rates=False):
    cols = list(M.values())
    if types:
        cols += [p + t for p in TYPE_COLS.values() for t in TYPES.values()]
    if stress:
        cols += [c for _, c, _ in STRESS]
    if rates:
        cols += [KR_COL + k for _, k in KEY_RATES]
    return cols


HIST_COLS = ID_COLS + _num_cols()
SNAP_COLS = ID_COLS + POS_TEXT + _num_cols(rates=True)


def q(cols) -> str:
    return ", ".join('"' + c.replace('"', '""') + '"' for c in cols)


def rm_sql(cols, d0: str, d1: str, entities=None, levels=None, dicts=None) -> str:
    args = [f"fromeffectivedate='{d0}'", f"toeffectivedate='{d1}'"]
    if entities:
        args.append("entityId=[" + ",".join(f"'{e}'" for e in entities) + "]")
    if levels is not None:
        args.append("Level=[" + ",".join(str(int(v)) for v in levels) + "]")
    if dicts:
        args.append("dictionaryName=[" + ",".join(f"'{d}'" for d in dicts) + "]")
    return f"SELECT {q(cols)} FROM {VIEW}({', '.join(args)})"


def load_config(path: Path = CONFIG) -> dict:
    """The local settings: the Tracking Error dashboard's model and labels, and the client names. Empty if unset."""
    if not path.exists():
        return {}
    try:
        cfg = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return cfg if isinstance(cfg, dict) else {}


# ------------------------------------------------------------------------------------------------- pull

def _query(vault, sql: str, tries: int = 3) -> pd.DataFrame:
    for attempt in range(tries):
        try:
            return vault.query(sql)
        except (OSError, RuntimeError):
            if attempt == tries - 1:
                raise
            time.sleep(4 * (attempt + 1))
    return pd.DataFrame()


def _windows(d0: dt.date, d1: dt.date, days: int = WINDOW_DAYS):
    s = d0
    while s <= d1:
        e = min(s + dt.timedelta(days=days - 1), d1)
        yield s.isoformat(), e.isoformat()
        s = e + dt.timedelta(days=1)


def _merge_cache(path: Path, new: pd.DataFrame, since: str) -> pd.DataFrame:
    """Rows already pulled before `since`, with the new pull from it on."""
    if path.exists() and since:
        old = pd.read_csv(path, low_memory=False)
        old = old[old["begin_effective_date"].astype(str).str[:10] < since]
        new = pd.concat([old, new], ignore_index=True) if not new.empty else old
    return new


def _since(path: Path, back_days: int = 14) -> str | None:
    if not path.exists():
        return None
    d = pd.read_csv(path, usecols=["begin_effective_date"])["begin_effective_date"].astype(str).str[:10].max()
    return (dt.date.fromisoformat(d) - dt.timedelta(days=back_days)).isoformat() if isinstance(d, str) else None


def snapshot_dates(total_dates, ref_dates, snap_from: str = SNAP_FROM, weeks: int = SNAP_WEEKS) -> list[str]:
    """The dates with full detail: the last RiskManager date of each month from `snap_from`, the latest Wednesdays
    the reference portfolios were run, and the latest date."""
    days = sorted({str(d)[:10] for d in total_dates})
    if not days:
        return []
    out = {days[-1]}
    by_month = {}
    for d in days:
        if d >= snap_from:
            by_month[d[:7]] = d
    latest_month = days[-1][:7]
    out |= {d for m, d in by_month.items() if m < latest_month}
    refs = sorted({str(d)[:10] for d in ref_dates if str(d)[:10] in set(days)})
    weds = [d for d in refs if dt.date.fromisoformat(d).weekday() == 2]
    out |= set(weds[-weeks:])
    return sorted(out)


def ref_date_for(day: str, ref_dates) -> str | None:
    """The reference portfolios' latest run at or before `day`."""
    earlier = [str(d)[:10] for d in ref_dates if str(d)[:10] <= day]
    return max(earlier) if earlier else None


def pull_rm(vault, rdir: Path, today: dt.date | None = None) -> list[dict]:
    today = today or dt.date.today()
    rdir.mkdir(parents=True, exist_ok=True)
    out = []
    # History: the primary portfolio's total, asset classes and clients, every day.
    t0, path = time.monotonic(), rdir / HIST_FILE
    since = _since(path) or FROM
    parts, sql = [], None
    for d0, d1 in _windows(dt.date.fromisoformat(since), today):
        sql = rm_sql(HIST_COLS, d0, d1, [ACTUAL], [-1, 0], [AC, CISPOS])
        parts.append(_query(vault, sql))
    new = pd.concat([p for p in parts if not p.empty], ignore_index=True) if parts else pd.DataFrame()
    hist = _merge_cache(path, new, since)
    if hist.empty:
        raise RuntimeError(f"RiskManager returned no rows for {ACTUAL}")
    hist.to_csv(path, index=False, compression="gzip")
    last = str(hist["begin_effective_date"].astype(str).str[:10].max())
    out.append({"file": f"{SUB}/{HIST_FILE}", "tree": f"{ACTUAL} (RiskManager)", "returnType": "ex-ante risk",
                "use": "the Risk ex-ante tab: the primary portfolio's forecast risk each day, for the whole fund, "
                       "its asset classes and its clients (queried a year at a time)", "sql": sql, "rows": len(hist),
                "seconds": round(time.monotonic() - t0, 1), "lastMonth": last})
    print(f"  RiskManager history: {len(hist):>6} rows to {last} ({time.monotonic() - t0:.0f} s)")
    # The reference portfolios: their totals, asset classes and clients, on each date they were run.
    t0, path = time.monotonic(), rdir / REF_FILE
    since = _since(path) or FROM
    parts = []
    for d0, d1 in _windows(dt.date.fromisoformat(since), today):
        sql = rm_sql(HIST_COLS, d0, d1, list(REFS), [-1, 0], [AC, CIS])
        parts.append(_query(vault, sql))
    new = pd.concat([p for p in parts if not p.empty], ignore_index=True) if parts else pd.DataFrame()
    refs = _merge_cache(path, new, since)
    refs.to_csv(path, index=False, compression="gzip")
    out.append({"file": f"{SUB}/{REF_FILE}", "tree": ", ".join(REFS) + " (RiskManager)", "returnType": "ex-ante risk",
                "use": "the Risk ex-ante tab: the reference portfolios (SAA weights with actual positions, the SAA "
                       "benchmark, SAA plus AAA targets, and the portfolio before unlisted assets' best-practice "
                       "modelling) on each date they were run", "sql": sql, "rows": len(refs),
                "seconds": round(time.monotonic() - t0, 1), "lastMonth": str(refs["begin_effective_date"].astype(str).str[:10].max())})
    print(f"  RiskManager reference portfolios: {len(refs):>6} rows ({time.monotonic() - t0:.0f} s)")
    # Each chosen date in full: positions, clients, the reference portfolios' detail and every portfolio's total.
    tot_dates = hist.loc[(hist["Level"] == -1) & (hist["dictionaryName"] == AC), "begin_effective_date"].astype(str).str[:10]
    ref_dates = refs.loc[refs["Level"] == -1, "begin_effective_date"].astype(str).str[:10].unique()
    want = snapshot_dates(tot_dates.unique(), ref_dates)
    have = {p.name[len(SNAP_PREFIX):len(SNAP_PREFIX) + 10] for p in rdir.glob(SNAP_PREFIX + "*.csv.gz")}
    t0, n, rows = time.monotonic(), 0, 0
    for day in want:
        if day in have and day != want[-1]:
            continue
        pos = _query(vault, rm_sql(SNAP_COLS, day, day, [ACTUAL], None, [AC]))
        cis = _query(vault, rm_sql(SNAP_COLS, day, day, [ACTUAL], [-1, 0, 1, 2], [CISPOS]))
        rd = ref_date_for(day, ref_dates) or day
        ref = _query(vault, rm_sql(SNAP_COLS, rd, rd, list(REFS), [-1, 0, 1], [AC, CIS]))
        tot = _query(vault, rm_sql(SNAP_COLS, rd, rd, None, [-1], [AC]))
        tot = tot[tot["entity_id"].astype(str).str.startswith(WHATIF)] if not tot.empty else tot
        frame = pd.concat([f for f in (pos, cis, ref, tot) if not f.empty], ignore_index=True)
        if frame.empty:
            continue
        frame.to_csv(rdir / f"{SNAP_PREFIX}{day}.csv.gz", index=False, compression="gzip")
        n, rows = n + 1, rows + len(frame)
        print(f"    {day}: {len(pos):>6} positions, references as at {rd}")
    # A date that is no longer wanted (an earlier "latest" day) is dropped.
    for p in rdir.glob(SNAP_PREFIX + "*.csv.gz"):
        if p.name[len(SNAP_PREFIX):len(SNAP_PREFIX) + 10] not in set(want):
            p.unlink()
    out.append({"file": f"{SUB}/{SNAP_PREFIX}<date>.csv.gz", "tree": f"{ACTUAL}, references and what-ifs (RiskManager)",
                "returnType": "ex-ante risk", "use": f"the Risk ex-ante tab: {len(want)} dates in full, down to each "
                f"position ({n} pulled this time)", "sql": rm_sql(SNAP_COLS, want[-1], want[-1], [ACTUAL], None, [AC]),
                "rows": rows, "seconds": round(time.monotonic() - t0, 1), "lastMonth": want[-1]})
    print(f"  RiskManager detail: {n} dates pulled, {len(want)} kept ({time.monotonic() - t0:.0f} s)")
    return out


def _pbi_session(vault):
    import requests  # noqa: PLC0415 - only the pull needs it
    token = vault.credential.get_token(PBI_SCOPE).token
    s = requests.Session()
    s.headers["Authorization"] = f"Bearer {token}"
    return s


def dax(session, group: str, dataset: str, query: str) -> pd.DataFrame:
    r = session.post(f"{PBI_API}/groups/{group}/datasets/{dataset}/executeQueries",
                     json={"queries": [{"query": query}], "serializerSettings": {"includeNulls": True}}, timeout=300)
    if r.status_code != 200:
        raise RuntimeError(f"the Tracking Error dashboard's model refused the query (HTTP {r.status_code}): {r.text[:200]}")
    rows = r.json()["results"][0]["tables"][0].get("rows", [])
    df = pd.DataFrame(rows)
    df.columns = [c.split("[", 1)[1].rstrip("]") if "[" in c else c for c in df.columns]
    return df


def pull_te(vault, rdir: Path, cfg: dict, today: dt.date | None = None) -> list[dict]:
    pbi = cfg.get("powerbi") or {}
    group, dataset = pbi.get("workspace"), pbi.get("model")
    table, corr = pbi.get("table", "Tracking Error"), pbi.get("correlation", "Correlation")
    if not group or not dataset:
        raise RuntimeError("the Tracking Error dashboard is not set up in data/exante_config.json")
    today = today or dt.date.today()
    t0 = time.monotonic()
    s = _pbi_session(vault)
    t = f"'{table}'"
    parts, query = [], None

    def window(a: dt.date, b: dt.date) -> None:
        """One stretch of dates. The service cuts a long reply short without saying so (about 15 MB), so each stretch
        is counted first, and one that comes back short is split in two."""
        nonlocal query
        cond = (f"{t}[Date] >= DATE({a.year},{a.month},{a.day}) && {t}[Date] <= DATE({b.year},{b.month},{b.day})")
        want = dax(s, group, dataset, f'EVALUATE ROW("n", COUNTROWS(FILTER({t}, {cond})))')
        n = int(want.iloc[0, 0]) if len(want) and want.iloc[0, 0] == want.iloc[0, 0] else 0
        if not n:
            return
        query = f"EVALUATE FILTER({t}, {cond})"
        got = dax(s, group, dataset, query)
        if len(got) >= n:
            parts.append(got)
        elif a < b:
            mid = a + (b - a) // 2
            window(a, mid)
            window(mid + dt.timedelta(days=1), b)
        else:
            raise RuntimeError(f"the Tracking Error dashboard returned {len(got)} of {n} rows for {a}")

    start = dt.date.fromisoformat(pbi.get("from", "2024-01-01"))
    for d0, d1 in _windows(start, today, 31):
        window(dt.date.fromisoformat(d0), dt.date.fromisoformat(d1))
    te = pd.concat([p for p in parts if not p.empty], ignore_index=True)
    if te.empty:
        raise RuntimeError("the Tracking Error dashboard's model returned no rows")
    te.columns = [c.strip() for c in te.columns]
    te.to_csv(rdir / TE_FILE, index=False, compression="gzip")
    cr = dax(s, group, dataset, f"EVALUATE '{corr}'")
    n = dax(s, group, dataset, f"EVALUATE ROW(\"n\", COUNTROWS('{corr}'))")
    if len(n) and len(cr) < int(n.iloc[0, 0]):
        raise RuntimeError(f"the Tracking Error dashboard returned {len(cr)} of {int(n.iloc[0, 0])} correlations")
    cr.to_csv(rdir / CORR_FILE, index=False, compression="gzip")
    last = str(pd.to_datetime(te["Date"]).max().date())
    print(f"  Tracking Error dashboard: {len(te):>6} rows to {last}, {len(cr)} correlations ({time.monotonic() - t0:.0f} s)")
    return [{"file": f"{SUB}/{TE_FILE}", "tree": "Tracking Error dashboard (Power BI)", "returnType": "ex-ante active risk",
             "use": "the Risk ex-ante tab: RiskManager's tracking error and value at risk against the benchmark, for "
                    "the whole fund, each asset class and the internal teams (read a quarter at a time)",
             "sql": query, "rows": len(te), "seconds": round(time.monotonic() - t0, 1), "lastMonth": last},
            {"file": f"{SUB}/{CORR_FILE}", "tree": "Tracking Error dashboard (Power BI)", "returnType": "correlations",
             "use": "the Risk ex-ante tab: correlations between asset classes, absolute and active",
             "sql": f"EVALUATE '{corr}'", "rows": len(cr), "seconds": 0, "lastMonth": None}]


def pull(vault, raw: Path, today: dt.date | None = None) -> list[dict]:
    """Both sources into data/raw/exante. RiskManager's failing stops this pull; the Tracking Error dashboard's
    failing keeps its last extract."""
    rdir = raw / SUB
    out = pull_rm(vault, rdir, today)
    try:
        out += pull_te(vault, rdir, load_config(), today)
    except Exception as exc:  # noqa: BLE001 - any failure here leaves the last extract in place
        print(f"  The Tracking Error dashboard could not be read ({str(exc)[:200]}); its last extract stands.")
    return out


# ------------------------------------------------------------------------------------------------- build

BUILD = 11  # raised when the files' shape changes, so every date is built again
SLIM = ("pv", "nexp", "isd", "i95", "i95l", "i99", "dv01", "cv01", "idv01")
STD = ("vol", "volD", "volW", "v95", "v95l", "v99")
BLANK = {"", "nan", "NaN", "None", "UNK", "*Unspecified"}
TYPOS = (("VMFC", "VFMC"), ("Stragegy", "Strategy"))
# How far a total row may sit from the sum of its asset classes before the classes' sum is used: a basis-point value by
# 0.02 years of duration (0.002 years for one key rate), a scenario's result by 0.05% of the fund.
TOL_YEARS, TOL_KEY_RATE, TOL_STRESS = 0.02, 0.002, 5e-4


def sig(v, n: int = 5):
    """A float rounded to n significant figures, or None."""
    if v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(f):
        return None
    if f == 0:
        return 0
    return float(f"{f:.{n}g}")


def _fix(text: str) -> str:
    for a, b in TYPOS:
        text = text.replace(a, b)
    return text


def clean(text) -> str | None:
    if text is None or (isinstance(text, float) and not math.isfinite(text)):
        return None
    s = str(text).strip()
    return None if s in BLANK else _fix(s.replace("|", "/"))


def _numeric(df: pd.DataFrame, cols) -> pd.DataFrame:
    for c in cols:
        if c in df.columns:
            df[c] = pd.to_numeric(df[c], errors="coerce")
        else:
            df[c] = np.nan
    return df


def _text(df: pd.DataFrame, col: str) -> pd.Series:
    """A text column with blanks as missing, and no "|", which the page's paths use."""
    if col not in df.columns:
        return pd.Series(np.nan, index=df.index, dtype=object)
    s = df[col]
    # A non-breaking space read as Latin-1 in the source ("\u00c2\u00a0") is a space.
    v = (s.astype(str).str.replace("\u00c2\u00a0", " ", regex=False).str.replace("\u00a0", " ", regex=False).str.strip()
         .str.replace("|", "/", regex=False))
    for a, b in TYPOS:
        v = v.str.replace(a, b, regex=False)
    return v.where(s.notna() & ~v.isin(BLANK))


def measures(row, rates=False, types=True, stress=True, slim=False, std=False) -> dict:
    """One row's figures, in AUD, as short keys; zeros and blanks left out. Stand-alone figures only for a total
    (std); a slim row keeps what the page sums and draws for a security, to four figures, and its exposure only where
    it differs from its value (a derivative)."""
    n = 4 if slim else 5
    out = {}
    for k, c in M.items():
        if k == "beta" or (k in STD and not std) or (slim and k not in SLIM):
            continue
        v = sig(row.get(c), n)
        if v:
            out[k] = v
    if slim and "nexp" in out and abs(out["nexp"] - (out.get("pv") or 0)) <= 0.01 * abs(out.get("pv") or 0):
        del out["nexp"]
    pv, beta = sig(row.get(M["pv"]), 12), sig(row.get(M["beta"]), 12)
    if pv is not None and beta is not None:
        b = sig(pv * beta, n)
        if b:
            out["bpv"] = b
    if types:
        for lb, pre in TYPE_COLS.items():
            if slim and lb != "99":
                continue
            rt = {k: sig(row.get(pre + c), n) for k, c in TYPES.items()}
            rt = {k: v for k, v in rt.items() if v}
            if rt:
                out["t" + lb] = rt
    if stress:
        st = {k: sig(row.get(c), n) for k, c, _ in STRESS}
        st = {k: v for k, v in st.items() if v}
        if st:
            out["st"] = st
    if rates:
        kr = {k: sig(row.get(KR_COL + c), n) for k, c in KEY_RATES}
        kr = {k: v for k, v in kr.items() if v}
        if kr:
            out["kr"] = kr
    return out


ADD = [M[k] for k in ("pv", "isd", "i95", "i95l", "i99", "dv01", "cv01", "idv01", "nexp")]


def _add_cols():
    cols = list(ADD) + ["_bpv"] + [p + c for p in TYPE_COLS.values() for c in TYPES.values()]
    cols += [c for _, c, _ in STRESS] + [KR_COL + c for _, c in KEY_RATES]
    return cols


def _sum_measures(g: pd.DataFrame, rates=True, stress=True, types=True, slim=False) -> dict:
    row = g[[c for c in _add_cols() if c in g.columns]].sum(min_count=1).to_dict()
    pv = row.get(M["pv"])
    return measures({**row, M["beta"]: (row.get("_bpv") / pv) if pv else None}, rates=rates, types=types, stress=stress, slim=slim)


# ---- RiskManager's total rows

def _repair(df: pd.DataFrame) -> tuple[pd.DataFrame, list[dict]]:
    """Each portfolio's total row, with its asset classes' sums wherever its additive figures disagree with them while
    the classes' values tie to its own. On some dates RiskManager's total row carries a basis-point value near zero and
    its scenario results shifted one place along, while its asset classes and positions are right. `df` needs a "d"
    column of dates; it is changed in place and returned, with what was changed."""
    if df is None or df.empty:
        return df, []
    pvc = M["pv"]
    bp = [M[k] for k in ("dv01", "cv01", "idv01")]
    kr = [KR_COL + c for _, c in KEY_RATES]
    st = [c for _, c, _ in STRESS]
    cols = [c for c in bp + kr + st if c in df.columns]
    is_tot = (df["Level"] == -1) & (df["dictionaryName"] == AC)
    cls = df[(df["Level"] == 0) & (df["dictionaryName"] == AC)]
    if cls.empty or not is_tot.any() or not cols:
        return df, []
    sums = cls.groupby(["entity_id", "d"])[[pvc] + cols].sum(min_count=1)
    tot = df.loc[is_tot, ["entity_id", "d", pvc] + cols]
    s = sums.reindex(pd.MultiIndex.from_frame(tot[["entity_id", "d"]]))
    s.index = tot.index
    pv = tot[pvc].abs()
    ties = (s[pvc] - tot[pvc]).abs() <= 0.005 * pv
    fixes = []
    for c in cols:
        tol = (TOL_YEARS * 1e-4 if c in bp else TOL_KEY_RATE * 1e-4 if c in kr else TOL_STRESS) * pv
        off = ties & s[c].notna() & ((tot[c].fillna(0) - s[c]).abs() > tol)
        if not off.any():
            continue
        rows = off[off].index
        for i in rows:
            fixes.append({"entity": tot.at[i, "entity_id"], "date": tot.at[i, "d"], "col": c,
                          "rm": sig(tot.at[i, c]), "parts": sig(s.at[i, c]), "pv": sig(tot.at[i, pvc])})
        df.loc[rows, c] = s.loc[rows, c]
    return df, fixes


def _complete_refs(refs: pd.DataFrame) -> list[str]:
    """The dates RiskManager ran both SAA reference portfolios with figures."""
    if refs is None or refs.empty:
        return []
    t = refs[(refs["Level"] == -1) & (refs["dictionaryName"] == AC) & refs[M["vol"]].notna()]
    have = t.groupby("d")["entity_id"].apply(set)
    return sorted(d for d, ents in have.items() if {SAA_ACTUAL, SAA_BENCH} <= ents)


def _empty_refs(refs: pd.DataFrame, day: str | None) -> list[str]:
    """The reference portfolios RiskManager ran on `day` without figures."""
    if not day or refs is None or refs.empty:
        return []
    t = refs[(refs["d"] == day) & (refs["Level"] == -1) & (refs["dictionaryName"] == AC)]
    return sorted(t.loc[t[M["vol"]].isna(), "entity_id"].astype(str).unique())


# RiskManager's derivatives whose net exposure is a fair measure of their money: futures (equity index and bond), total
# return swaps (their index leg) and currency forwards. A short-rate future's exposure is its face value, and an
# option's is its value with the sign turned, so those are kept at value.
EXPOSED_TYPES = {"Future", "Total return swap", "FX forward"}
# A bank bill or 3-month rate future is typed "Future" too: known by its name, or by its duration for its exposure, about
# a quarter of a year (a bond future's is more than a year; an equity future's is below zero). As shortRate in
# fcim_exante.js.
SHORT_RATE = re.compile(r"\bbank bill|\bbills?\b|\b(30|90)[- ]?day\b|\b[13] ?mo\b|\b[13][- ]?month|\bsofr\b|\bsonia\b|\beuribor\b"
                        r"|\bcorra\b|\bbbsw\b|eurodollar|fed funds|\bestr\b|\bsaron\b|\btona\b", re.I)


def _short_rate(kind, name, dv01: float, ne: float) -> bool:
    if kind != "Future":
        return False
    if SHORT_RATE.search(str(name or "")):
        return True
    if not (math.isfinite(dv01) and math.isfinite(ne)) or not ne:
        return False
    return 0.1 <= -dv01 * 1e4 / ne <= 0.6
SEC_META = {"ticker": "Ticker", "isin": "ISIN", "type": "VFMC_Instrument_Type", "sector": "gicsSector",
            "country": "VFMC_Country", "ccy": "currencyCode", "sp": "S&P Rtg", "moody": "Moody Rtg",
            "proxy": "RMG_PositionIsProxied", "ie": "VFMC_Int_Ext"}


def _positions(snap: pd.DataFrame) -> pd.DataFrame:
    pos = snap[(snap["entity_id"] == ACTUAL) & (snap["dictionaryName"] == AC)]
    pos = pos[pos["Level"] == pos["Level"].max()].copy()
    _numeric(pos, [c for c in _add_cols() if c != "_bpv"] + [M["beta"]])
    pos["_bpv"] = pos[M["pv"]] * pos[M["beta"]].fillna(0)
    pos["_cls"] = _text(pos, "VFMC_Asset Class").fillna("Unclassified")
    pos["_str"] = _text(pos, "VFMC_Strategy").fillna("Strategy not named")
    # A position RiskManager names no manager for (a hedge fund, an infrastructure asset) is grouped by its asset class.
    pos["_mgr"] = _text(pos, "VFMC_ManagerName").fillna(pos["_cls"] + ": no manager named")
    key = pd.Series(np.nan, index=pos.index, dtype=object)
    for c in ("ISIN", "Ticker", "Name"):
        v = _text(pos, c)
        key = key.where(key.notna(), (f"{c[0]}:" + v.fillna("")).where(v.notna()))
    pos["_key"] = key.fillna("N:?")
    name = pd.Series(np.nan, index=pos.index, dtype=object)
    for c in ("VFMC_SecurityName", "issueName", "RMG_SecurityDescription", "Name"):
        name = name.where(name.notna(), _text(pos, c))
    pos["_name"] = name.fillna("Unnamed position")
    for c in SEC_META.values():
        pos[c] = _text(pos, c)
    # A total return swap's legs carry opposite exposures that cancel when summed: its exposure is its index leg (the one
    # that moves with equities; a minimum-volatility index's beta is near 0.5), and a funding leg (beta near 0), alone or
    # beside it, carries none.
    deriv = pos[SEC_META["type"]] == "Total return swap"
    eq = pos[M["beta"]].abs() >= 0.2
    pos[M["nexp"]] = pos[M["nexp"]].where(~(deriv & ~eq), 0.0)
    return pos


def _sec_rows(g: pd.DataFrame, top: int, extra: int = 2, types: bool = False) -> list[dict]:
    """The largest securities in a group by contribution to volatility, and to VaR, with the rest as one row."""
    sums = g.groupby("_key", sort=False)[[c for c in _add_cols() if c in g.columns]].sum(min_count=1)
    order = sums[M["isd"]].abs().sort_values(ascending=False).index[:top].tolist()
    if extra:
        order += [x for x in sums[M["i99"]].abs().sort_values(ascending=False).index[:extra] if x not in order]
    agg = g[g["_key"].isin(order)].groupby("_key", sort=False)
    meta = agg[list(SEC_META.values()) + ["_name", "_mgr", "_cls"]].first()
    many = agg[["_mgr", "_cls"]].nunique()
    size = agg.size()
    out = []
    for k in order:
        r = sums.loc[k].to_dict()
        pv = r.get(M["pv"])
        node = measures({**r, M["beta"]: (r["_bpv"] / pv) if pv else None}, types=types, slim=True)
        node.update({"id": k, "n": meta.at[k, "_name"], "kind": "sec", "cnt": int(size.loc[k])})
        m = {s: meta.at[k, c] for s, c in SEC_META.items() if isinstance(meta.at[k, c], str)}
        if m:
            node["meta"] = m
        node["mgr"] = "Several" if many.at[k, "_mgr"] > 1 else meta.at[k, "_mgr"]
        node["cls"] = "Several" if many.at[k, "_cls"] > 1 else meta.at[k, "_cls"]
        out.append(node)
    rest = g[~g["_key"].isin(order)]
    if len(rest):
        node = _sum_measures(rest, rates=False, types=types, slim=True)
        node.update({"id": "rest", "n": f"{rest['_key'].nunique()} other positions", "kind": "rest", "cnt": len(rest),
                     "secs": int(rest["_key"].nunique())})
        out.append(node)
    return out


def _std(row) -> dict:
    """Stand-alone figures RiskManager gives for its own groupings: volatility and VaR as if held alone."""
    out = {}
    for k in ("vol", "v95", "v95l", "v99"):
        v = sig(row.get(M[k]))
        if v:
            out[k] = v
    return out


def _tree(snap: pd.DataFrame, pos: pd.DataFrame) -> list[dict]:
    """Asset class, strategy, manager and security: additive figures summed from the positions, stand-alone ones
    from RiskManager's own asset class and strategy rows. A node's id is its path, so its parent is the id up to the
    last "|", and a node keeps its id from one date to the next."""
    ac = snap[(snap["entity_id"] == ACTUAL) & (snap["dictionaryName"] == AC)].copy()
    _numeric(ac, [M[k] for k in ("vol", "v95", "v95l", "v99")])
    std0 = {clean(r["Name"]) or "Unclassified": _std(r) for _, r in ac[ac["Level"] == 0].iterrows()}
    std1 = {(clean(r.get("VFMC_Asset Class")) or "Unclassified", clean(r["Name"]) or "Strategy not named"): _std(r)
            for _, r in ac[ac["Level"] == 1].iterrows()}
    nodes = []
    for cls, gc in pos.groupby("_cls", sort=False):
        cid = f"c:{cls}"
        nodes.append({**_sum_measures(gc), "id": cid, "n": cls, "kind": "cls", "cnt": len(gc), "sa": std0.get(cls, {})})
        for st, gs in gc.groupby("_str", sort=False):
            sid = f"{cid}|s:{st}"
            nodes.append({**_sum_measures(gs), "id": sid, "n": st, "kind": "str", "cnt": len(gs), "sa": std1.get((cls, st), {})})
            for mg, gm in gs.groupby("_mgr", sort=False):
                mid = f"{sid}|m:{mg}"
                node = {**_sum_measures(gm, rates=False), "id": mid, "n": mg, "kind": "mgr", "cnt": len(gm),
                        "secs": int(gm["_key"].nunique())}
                ie = gm["VFMC_Int_Ext"].dropna()
                if len(ie):
                    node["ie"] = ie.iloc[0]
                nodes.append(node)
                for s in _sec_rows(gm, 6, types=True):
                    s["id"] = f"{mid}|{s['id']}"
                    s.pop("mgr", None)
                    s.pop("cls", None)
                    nodes.append(s)
    return nodes


def _clients(snap: pd.DataFrame, names: dict) -> list[dict]:
    """Each client's investment strategy, its asset classes and strategies, from RiskManager's client grouping:
    stand-alone figures as RiskManager gives them, and contributions to the whole fund."""
    cl = snap[(snap["entity_id"] == ACTUAL) & (snap["dictionaryName"] == CISPOS)].copy()
    _numeric(cl, _num_cols(rates=True) + [M["beta"]])
    out, seen = [], set()
    for lv in (0, 1, 2):
        for _, r in cl[cl["Level"] == lv].iterrows():
            cis = clean(r.get("VFMC_ClientInvestmentStrategy")) or clean(r["Name"]) or "Unnamed"
            path = [cis]
            if lv >= 1:
                path.append(clean(r.get("VFMC_Asset Class")) or clean(r["Name"]) or "Unclassified")
            if lv >= 2:
                path.append(clean(r["Name"]) or "Strategy not named")
            nid = "k:" + "|".join(path)
            if nid in seen:
                continue
            seen.add(nid)
            node = measures(r.to_dict(), rates=lv == 0, types=lv == 0)
            node.update({"id": nid, "n": names.get(path[0], path[0]) if lv == 0 else path[-1],
                         "kind": ("client", "cls", "str")[lv], "sa": _std(r)})
            if lv == 0:
                node["code"] = path[0]
            out.append(node)
    return out


def _stocks(pos: pd.DataFrame) -> list[dict]:
    """The securities across the whole fund that carry the most risk: by contribution to volatility, to each VaR
    and to the global financial crisis scenario."""
    sums = pos.groupby("_key")[[M["isd"], M["i99"], M["i95"], STRESS[0][1]]].sum()
    keep = set()
    for c, n in ((M["isd"], 150), (M["i99"], 150), (M["i95"], 100), (STRESS[0][1], 100)):
        keep |= set(sums[c].abs().sort_values(ascending=False).index[:n])
    sub = pos[pos["_key"].isin(keep)]
    rows = [r for r in _sec_rows(sub, len(keep), extra=0, types=True) if r["kind"] == "sec"]
    mg = sub.groupby("_key")["_mgr"].nunique()
    for r in rows:
        r["nm"] = int(mg.get(r["id"], 1))
    return rows


def _refs(snap: pd.DataFrame, names: dict) -> dict:
    """Each reference and what-if portfolio's total, asset classes and clients."""
    out = {}
    snap = snap[snap["entity_id"] != ACTUAL].copy()
    _numeric(snap, _num_cols(rates=True) + [M["beta"]])
    for ent, g in snap.groupby("entity_id"):
        tot = g[(g["Level"] == -1) & (g["dictionaryName"] == AC)]
        if tot.empty:
            continue
        r0 = tot.iloc[0]
        entry = {"name": clean(r0.get("Entity Name")), "long": clean(r0.get("Entity Long Name")),
                 "date": str(r0["begin_effective_date"])[:10],
                 "total": {**measures(r0.to_dict(), rates=True, std=True), "sa": _std(r0)}}
        cls = g[(g["Level"] == 0) & (g["dictionaryName"] == AC)]
        if len(cls):
            entry["cls"] = [{"n": clean(r["Name"]) or "Unclassified", **measures(r.to_dict(), types=False), "sa": _std(r)}
                            for _, r in cls.iterrows()]
        cl = g[(g["Level"] == 0) & (g["dictionaryName"] == CIS)]
        if len(cl):
            entry["clients"] = [{"code": clean(r["Name"]), "n": names.get(clean(r["Name"]), clean(r["Name"])),
                                 **measures(r.to_dict(), types=False), "sa": _std(r)} for _, r in cl.iterrows()]
        out[ent] = entry
    return out


def _total(snap: pd.DataFrame) -> dict:
    t = snap[(snap["entity_id"] == ACTUAL) & (snap["dictionaryName"] == AC) & (snap["Level"] == -1)].copy()
    if t.empty:
        return {}
    _numeric(t, _num_cols(rates=True) + [M["beta"]])
    r = t.iloc[0].to_dict()
    return {**measures(r, rates=True, std=True), "sa": _std(r)}


def _at_ref(hist: pd.DataFrame, rd: str) -> dict | None:
    """The primary portfolio's total and asset classes on the reference portfolios' date, from the daily history,
    for a date the reference portfolios were not run on."""
    h = hist[(hist["d"] == rd) & (hist["dictionaryName"] == AC)]
    t = h[h["Level"] == -1]
    if t.empty:
        return None
    r0 = t.iloc[0].to_dict()
    return {"date": rd, "total": {**measures(r0, std=True), "sa": _std(r0)},
            "cls": [{"n": clean(r["Name"]) or "Unclassified", **measures(r.to_dict(), types=False), "sa": _std(r)}
                    for _, r in h[h["Level"] == 0].iterrows()]}


POS_META = ("ticker", "isin", "type", "sector", "country", "ccy")


def _pos_num(v):
    """An amount to four significant figures, as a whole number of dollars where it is one."""
    if v is None or not math.isfinite(v):
        return None
    if v == 0:
        return 0
    r = float(f"{v:.4g}")
    return int(round(r)) if abs(r) >= 1e4 else r


def _pos_file(pos: pd.DataFrame) -> dict:
    """Every position, summed by security within each manager: the full look-through the page loads when asked. Paths,
    securities and their names are listed once; each row points into them. Exposure is kept only where it differs from
    value (a derivative)."""
    cols = [M["pv"], M["isd"], M["i99"], M["i95l"], M["dv01"], STRESS[0][1], M["nexp"]]
    path = "c:" + pos["_cls"] + "|s:" + pos["_str"] + "|m:" + pos["_mgr"]
    g = pos.assign(_path=path).groupby(["_path", "_key"], sort=False)
    sums = g[cols].sum(min_count=1)
    cnt = g.size().reindex(sums.index)
    p_idx = sums.index.get_level_values(0)
    k_idx = sums.index.get_level_values(1)
    paths = list(dict.fromkeys(p_idx))
    keys = list(dict.fromkeys(k_idx))
    pmap = {p: i for i, p in enumerate(paths)}
    kmap = {k: i for i, k in enumerate(keys)}
    first = pos.drop_duplicates("_key").set_index("_key").reindex(keys)
    meta = {s: [v if isinstance(v, str) else None for v in first[SEC_META[s]]] for s in POS_META}
    rows = {"p": [pmap[p] for p in p_idx], "k": [kmap[k] for k in k_idx], "n": [int(x) for x in cnt]}
    for short, c in zip(("pv", "isd", "i99", "i95l", "dv01", "gfc"), cols):
        rows[short] = [_pos_num(v) for v in sums[c].to_numpy(dtype=float)]
    pvv = np.nan_to_num(sums[M["pv"]].to_numpy(dtype=float))
    ne = sums[M["nexp"]].to_numpy(dtype=float)
    exposed = first[SEC_META["type"]].isin(EXPOSED_TYPES).to_numpy()
    kinds = first[SEC_META["type"]].to_numpy()
    names = first["_name"].fillna("").astype(str).to_numpy()
    dv = sums[M["dv01"]].to_numpy(dtype=float)
    keep = [bool(exposed[kmap[k]]) and not _short_rate(kinds[kmap[k]], names[kmap[k]], dv[i], ne[i]) for i, k in enumerate(k_idx)]
    rows["ne"] = {str(i): _pos_num(ne[i]) for i in range(len(ne)) if keep[i] and math.isfinite(ne[i])
                  and abs(ne[i] - pvv[i]) > max(1e5, 0.01 * abs(pvv[i]))}
    return {"paths": paths, "keys": keys, "names": [str(v) for v in first["_name"].fillna("Unnamed position")],
            "meta": meta, "rows": rows}


# ---- the Tracking Error dashboard

TE_LB = ("1Y", "5Y", "10Y", "20Y")
TE_TYPES = {"equity": "Equity Risk", "fx": "FX Risk", "rates": "IR Market Risk", "credit": "Issuer Specific Risk",
            "inflation": "Inflation Risk", "property": "Private Real Estate Risk", "vega": "Vega Risk",
            "commodity": "Commodity Risk"}


def read_te(rdir: Path, cfg: dict):
    path = rdir / TE_FILE
    if not path.exists():
        return None
    te = pd.read_csv(path, low_memory=False)
    te.columns = [c.strip() for c in te.columns]
    te["Date"] = pd.to_datetime(te["Date"]).dt.strftime("%Y-%m-%d")
    labels = cfg.get("te") or {}
    role = {labels.get("total"): "total", labels.get("selection"): "selection", labels.get("standalone"): "standalone"}
    fund = labels.get("fund")
    te["_role"] = [role.get(t, "team") if p == fund else ("team" if p == labels.get("internal") else "other")
                   for p, t in zip(te["Portfolio"], te["Team"])]
    team_name = labels.get("teams") or {}
    te["_team"] = [_fix(str(team_name.get(t, t))) for t in te["Team"]]
    # The internal side's "combined" groupings are the teams together on a few early dates, not a team.
    te.loc[(te["_role"] == "team") & te["_team"].str.lower().str.startswith("combined"), "_role"] = "other"
    te["Fund"] = te["Fund"].astype(str).str.strip().map(_fix)
    return te[te["_role"] != "other"]


def te_row(r) -> dict:
    def g(c):
        # A tracking error, VaR or weight beyond 1,000% is an error in the dashboard's data, so it is left blank.
        v = sig(r.get(c))
        return v if v is None or c.startswith("PV") or abs(v) <= 1000 else None
    out = {"fund": clean(r.get("Fund")), "lvl": int(r.get("Level", 0) or 0), "pvp": g("PV portfolio"),
           "pvb": g("PV benchmark"), "wp": g("Weights portfolio"), "wb": g("Weights benchmark"), "wt": g("Weights Total"),
           "v99": g("VaR Hist 99 - 20Y LB Total"), "i99": g("IVaR Hist 99 Total"), "v95": g("VaR Hist 95 Total"),
           "i95": g("IVaR Hist 95 Total"), "beta": g("Equity Beta Total")}
    for lb in TE_LB:
        out[lb] = {"t": g(f"{lb} Tracking Error Total"), "p": g(f"{lb} Tracking Error portfolio"),
                   "b": g(f"{lb} Tracking Error benchmark"), "i": g(f"{lb} Tracking Error Incremental Total"),
                   "ty": {k: g(f"{lb} Tracking Error Incremental {c}") for k, c in TE_TYPES.items()}}
    out["ty99"] = {k: g(f"IVaR Hist 99 {c}") for k, c in TE_TYPES.items()}
    return out


def _te_day(te_days: list[str], day: str) -> str | None:
    k = bisect.bisect_right(te_days, day)
    return te_days[k - 1] if k else None


def te_dates(te: pd.DataFrame) -> dict:
    """The days the Tracking Error dashboard has each kind of top row: the fund against its SAA benchmark (total),
    against benchmarks at actual weights (selection), and the internal teams. Some days have teams but no fund."""
    if te is None or te.empty:
        return {}
    top = te[te["Level"] == -1]
    return {r: sorted(top.loc[top["_role"] == r, "Date"].unique()) for r in ("total", "selection", "team")}


def _te_at(te: pd.DataFrame, day: str, days: dict | None = None):
    """The Tracking Error dashboard on `day`: the fund's rows from its latest day with them at or before `day`, and the
    teams' from theirs. Returns the fund's day (else the teams') and the rows."""
    if te is None or te.empty:
        return None, None
    days = days or te_dates(te)
    d_fund = _te_day(days.get("total", []), day)
    d_base = d_fund or _te_day(days.get("selection", []), day)
    d_team = _te_day(days.get("team", []), day)
    if not d_base and not d_team:
        return None, None
    out = {"total": [], "selection": [], "standalone": [], "teams": {}, "teamDate": d_team, "fundDate": d_fund}
    if d_base:
        for _, r in te[(te["Date"] == d_base) & (te["_role"] != "team")].iterrows():
            out[r["_role"]].append(te_row(r.to_dict()))
    if d_team:
        for _, r in te[(te["Date"] == d_team) & (te["_role"] == "team")].iterrows():
            out["teams"].setdefault(r["_team"], []).append(te_row(r.to_dict()))
    return d_base or d_team, out


def read_corr(rdir: Path):
    path = rdir / CORR_FILE
    if not path.exists():
        return None
    c = pd.read_csv(path, low_memory=False)
    c["Date"] = pd.to_datetime(c["Date"]).dt.strftime("%Y-%m-%d")
    return c


def _corr_matrix(g: pd.DataFrame):
    """One date's correlations as names and rows, or None and why not. Since July 2025 the extract's column labels come
    from a different list from its row labels, so each row's 1 sits under another class's name. The row labels are the
    right ones (rebuilding tracking error from them reproduces the dashboard's, see `_corr_fit`), so each column is named
    after the row whose 1 sits in it. A class with no active risk has a row of zeros and no 1; such classes, and the
    columns left over once every 1 is placed, are left out when those columns are zeros too. The matrix is kept only
    when it is then symmetric within 0.01."""
    if g["Name"].isna().any():
        return None, "its rows carry no class names"
    rows = {_fix(str(nm)).strip(): dict(zip(r["Attribute"], r["Value"])) for nm, r in g.groupby("Name")}
    cols = sorted(set(g["Attribute"].dropna()))
    if len(rows) != len(cols):
        return None, f"it has {len(rows)} rows but {len(cols)} columns"
    zero = lambda vals: all(x != x or abs(x) < 1e-12 for x in vals)  # noqa: E731
    col_of, flat = {}, []
    for nm, v in rows.items():
        ones = [c for c, x in v.items() if x == x and abs(x - 1) < 1e-6]
        if len(ones) > 1 or (ones and ones[0] in col_of.values()):
            return None, "a row's own class cannot be told from where its 1 falls"
        if ones:
            col_of[nm] = ones[0]
        elif zero(v.values()):
            flat.append(nm)
        else:
            return None, f"the row for {nm} has no 1"
    left = [c for c in cols if c not in col_of.values()]
    if not all(zero(rows[a].get(c, np.nan) for a in col_of) for c in left):
        return None, "the classes with no active risk can't be told apart from the rest"
    for nm in flat:
        del rows[nm]
    names = sorted(rows)
    rho = [[rows[a].get(col_of[b], np.nan) for b in names] for a in names]
    gaps = [abs(rho[i][j] - rho[j][i]) for i in range(len(names)) for j in range(i)
            if rho[i][j] == rho[i][j] and rho[j][i] == rho[j][i]]
    gap = max(gaps, default=0.0)
    if gap > 0.01:
        return None, f"it is not symmetric (pairs differ by up to {gap:.2f})"
    return {"names": names, "rho": [[sig(v, 3) for v in row] for row in rho],
            "renamed": sum(col_of[n] != n for n in names), "gap": sig(gap, 2), "flat": sorted(flat)}, None


def _corr_fit(m: dict, te_snap) -> dict:
    """How well a matrix rebuilds the Tracking Error dashboard's own figures, at each look-back: each class's part of
    tracking error at actual weights from its weight, its own tracking error and the correlations, against the
    dashboard's part. {look-back: {worst: largest gap in pp, te: rebuilt, dash: the dashboard's}}, or None at a
    look-back where a class with a part of 0.01pp or more is missing from the matrix."""
    if not te_snap:
        return {}
    clean = lambda rows, lvl: {str(r["fund"]).strip(): r for r in rows or [] if r.get("lvl") == lvl and r.get("fund")}  # noqa: E731
    tot, sel = clean(te_snap.get("total"), 0), clean(te_snap.get("selection"), 0)
    stand = {str(r["fund"]).strip(): r for r in te_snap.get("standalone") or [] if r.get("fund") and r["fund"] != "Total"}
    top = next((r for r in te_snap.get("selection") or [] if r.get("lvl") == -1), None)
    idx = {n: k for k, n in enumerate(m["names"])}
    own = lambda n, lb: ((stand.get(n) or {}).get(lb) or {}).get("t")  # noqa: E731
    out = {}
    for lb in TE_LB:
        dash = {n: (r.get(lb) or {}).get("i") for n, r in sel.items()}
        names = [n for n in m["names"] if n in tot and tot[n].get("wp") is not None and own(n, lb) is not None]
        if not names or any(n not in names and v is not None and abs(v) >= 0.01 for n, v in dash.items()):
            out[lb] = None
            continue
        x = np.array([tot[n]["wp"] / 100 * own(n, lb) for n in names])
        P = np.nan_to_num(np.array([[m["rho"][idx[a]][idx[b]] if m["rho"][idx[a]][idx[b]] is not None else np.nan
                                     for b in names] for a in names], dtype=float))
        np.fill_diagonal(P, 1.0)
        var = float(x @ P @ x)
        if var <= 0:
            out[lb] = None
            continue
        T = math.sqrt(var)
        c = x * (P @ x) / T
        diffs = [abs(c[k] - dash[n]) for k, n in enumerate(names) if dash.get(n) is not None]
        out[lb] = {"worst": sig(max(diffs, default=0.0), 2), "te": sig(T, 3), "dash": sig(((top or {}).get(lb) or {}).get("t"), 3)}
    return out


CORR_EXACT = 0.03  # pp: a fit further than this is called approximate
CORR_EXACT_TE = 0.05  # and one whose total is further than this share from the dashboard's
CORR_TOL = 0.08  # pp: a matrix whose rebuilt parts of tracking error are further than this from the dashboard's is not shown
CORR_TE_TOL = 0.12  # nor one whose rebuilt tracking error is further than this share from the dashboard's own


def corr_fit_words(ca: dict) -> str:
    """How well a shown matrix rebuilds the dashboard's figures, in the words the page uses beside the matrix too."""
    best = ca["best"]
    fit = ca["fit"][best]
    off = lambda v: abs(v["te"] / v["dash"] - 1) if v.get("dash") else 0.0  # noqa: E731
    near = [k for k, v in ca["fit"].items() if v and k != best and v["worst"] - fit["worst"] <= 0.01 and off(v) <= CORR_EXACT_TE]
    dash = f" against its {fit['dash']:.2f}% on {ca['date']}" if fit.get("dash") else ""
    rough = fit["worst"] > CORR_EXACT or off(fit) > CORR_EXACT_TE
    return (f"The dashboard doesn't say which look-back its correlations are on. Rebuilt from them, the classes' parts of "
            f"tracking error at actual weights come within {fit['worst']:.2f}pp of its own at the {best} look-back "
            f"({fit['te']:.2f}% in all{dash}){', an approximate fit' if rough else ''}"
            + (f"; the {' and '.join(f'{k} look-back' for k in near)} {'fits' if len(near) == 1 else 'fit'} about as well" if near else "")
            + ".")


def _corr_at(cr: pd.DataFrame, day: str, te=None, tdays=None):
    """The latest correlation matrices at or before `day`: each as names and rows, or with why it can't be used. The
    active matrix is checked against the Tracking Error dashboard's figures on its own date."""
    if cr is None or cr.empty:
        return None
    out = {}
    for kind, g in cr.groupby("Correlation Type"):
        g = g[(g["Date"] <= day) & g["Attribute"].notna()]
        if g.empty:
            continue
        d = g["Date"].max()
        key = "active" if "ctive" in kind else "absolute"
        m, why = _corr_matrix(g[g["Date"] == d])
        if m and key == "active":
            snap = _te_at(te, d, tdays)[1] if te is not None else None
            fit = _corr_fit(m, snap)
            good = {lb: v for lb, v in fit.items() if v}
            if not good:
                m, why = None, "the Tracking Error dashboard has no figures on that date to check it against"
            else:
                ties = lambda v: v["worst"] <= CORR_TOL and (not v.get("dash") or abs(v["te"] / v["dash"] - 1) <= CORR_TE_TOL)  # noqa: E731
                ok = {k: v for k, v in good.items() if ties(v)}
                if ok:
                    m["fit"], m["best"] = fit, min(ok, key=lambda k: ok[k]["worst"])
                else:
                    v = good[min(good, key=lambda k: good[k]["worst"])]
                    m, why = None, (f"rebuilt from it, the classes' parts of tracking error differ from the dashboard's by "
                                    f"{v['worst']:.2f}pp or more" if v["worst"] > CORR_TOL else
                                    f"rebuilt from it, tracking error is {v['te']:.2f}% against the dashboard's {v['dash']:.2f}%")
        out[key] = {"date": d, **m} if m else {"date": d, "fault": why}
    return out or None


# ---- series

def _arr(values, n: int = 5) -> list:
    return [sig(v, n) for v in values]


def _clean_days(tot: pd.DataFrame) -> tuple[pd.DataFrame, list[dict]]:
    """The primary portfolio's daily totals without the days that can't be right: the leading days before its first
    with a value, and any day whose volatility is more than three times its median (RiskManager's first days in July
    2020 give 46%). Returns the rest and the days left out, each with why."""
    pv = pd.to_numeric(tot[M["pv"]], errors="coerce").to_numpy(dtype=float)
    with np.errstate(divide="ignore", invalid="ignore"):
        vol = np.where(pv > 0, pd.to_numeric(tot[M["vol"]], errors="coerce").to_numpy(dtype=float) / pv * 100, np.nan)
    med = np.nanmedian(vol) if np.isfinite(vol).any() else np.nan
    wild = vol > 3 * med if med == med else np.zeros(len(tot), dtype=bool)
    has = (pv > 0) & ~wild
    lead = np.arange(len(tot)) < (int(np.argmax(has)) if has.any() else 0)
    drop = wild | (lead & ~has)
    gone = [{"date": d, "why": (f"volatility of {v:.0f}% against a usual {med:.1f}%" if w else "no value")}
            for d, v, w in zip(tot["d"].to_numpy()[drop], vol[drop], wild[drop])]
    return tot[~drop], gone


def _series(hist: pd.DataFrame, refs: pd.DataFrame, te) -> dict:
    """The time series: the primary portfolio's totals every day, its kinds of risk and stress results on the
    reference portfolios' dates with the reference portfolios' own totals, and the Tracking Error dashboard's
    tracking error for the fund and each internal team every day."""
    tot = hist[(hist["Level"] == -1) & (hist["dictionaryName"] == AC)].drop_duplicates("d", keep="last").sort_values("d")
    tot, gone = _clean_days(tot)
    days = tot["d"].tolist()
    out = {"dates": days, "dropped": gone, "total": {k: _arr(tot[M[k]]) for k in ("pv", "vol", "volD", "volW", "v95", "v95l", "v99", "isd",
                                                                     "dv01", "cv01", "idv01")}}
    out["total"]["beta"] = _arr(tot[M["beta"]], 4)
    out["total"]["gfc"] = _arr(tot[STRESS[0][1]])
    rdays = sorted(set(refs.loc[refs["Level"] == -1, "d"]) & set(days)) if len(refs) else []
    out["refDates"] = rdays
    w = tot.set_index("d").reindex(rdays)
    out["weekly"] = {"pv": _arr(w[M["pv"]]), "v99": _arr(w[M["v99"]]), "v95": _arr(w[M["v95"]]), "v95l": _arr(w[M["v95l"]]),
                     "t99": {k: _arr(w[TYPE_COLS["99"] + c], 4) for k, c in TYPES.items()},
                     "t95": {k: _arr(w[TYPE_COLS["95"] + c], 4) for k, c in TYPES.items()},
                     "st": {k: _arr(w[c], 4) for k, c, _ in STRESS}}
    out["refs"] = {}
    for ent in (ACTUAL,) + REFS:
        src = tot if ent == ACTUAL else refs[(refs["entity_id"] == ent) & (refs["Level"] == -1) & (refs["dictionaryName"] == AC)]
        src = src.drop_duplicates("d", keep="last").set_index("d").reindex(rdays)
        out["refs"][ent] = {k: _arr(src[M[k]]) for k in ("pv", "vol", "v95", "v95l", "v99", "dv01")}
        out["refs"][ent]["beta"] = _arr(src[M["beta"]], 4)
        out["refs"][ent]["gfc"] = _arr(src[STRESS[0][1]])
    if te is not None and not te.empty:
        tdays = sorted(te["Date"].unique())
        out["teDates"] = tdays
        ser = {}
        top = te[(te["Level"] == -1) & (te["_role"] != "standalone")]
        for (role, team), g in top.groupby(["_role", "_team"]):
            if role != "team":
                g = g[g["Fund"] == "Total"]
            g = g.drop_duplicates("Date", keep="last").set_index("Date").reindex(tdays)
            # A team the dashboard carried for only a few days, such as an early grouping, is left out.
            if g["5Y Tracking Error Total"].notna().sum() < 20:
                continue
            row = {f"t{lb}": _arr(g[f"{lb} Tracking Error Total"], 4) for lb in TE_LB}
            if role != "team":
                row["v99"] = _arr(g["VaR Hist 99 - 20Y LB Total"], 4)
                for k, c in (("p5Y", "5Y Tracking Error portfolio"), ("b5Y", "5Y Tracking Error benchmark")):
                    if c in g.columns:
                        row[k] = _arr(g[c], 4)
            ser[role if role != "team" else f"team:{team}"] = row
        out["te"] = ser
    return out


# ---- checks

def _row(day, what, a, b, unit="$m", status=None, note=None, gap=None, tol=0.5) -> dict:
    """One check: a figure against what it should tie to, with the gap in % (or in the unit, for years and pp)."""
    if gap is None and a is not None and b is not None:
        gap = sig(a - b, 3) if unit in ("years", "pp") else (sig((a - b) / abs(b) * 100, 3) if b else None)
    st = status or ("ok" if gap is None or abs(gap) < tol else "warn")
    out = {"date": day, "what": what, "a": sig(a), "b": sig(b), "unit": unit, "gap": gap, "status": st, "note": note}
    return {k: v for k, v in out.items() if v is not None}


def _check(day: str, total: dict, tree: list[dict], te_day, te_snap, extra=()) -> list[dict]:
    """How one date's figures tie: the positions to RiskManager's own totals, the duration to the rate shocks, the
    Tracking Error dashboard's parts to its total, and anything found wrong or missing on the way (`extra`)."""
    out = []
    top = [n for n in tree if n["kind"] == "cls"]
    s = lambda k: sum(n.get(k, 0) or 0 for n in top)  # noqa: E731
    pv = total.get("pv")
    if pv:
        out.append(_row(day, "Positions' value against RiskManager's total", s("pv"), pv))
    if total.get("vol"):
        out.append(_row(day, "Positions' contributions to volatility against the fund's", s("isd") * math.sqrt(12),
                        total["vol"], "$m a year"))
    for k, against, label in (("i99", "v99", "VaR 99%, 1 month"), ("i95l", "v95l", "VaR 95%, 1 month"),
                              ("i95", "v95", "VaR 95%, 1 day")):
        if total.get(against):
            out.append(_row(day, f"Positions' contributions to {label} against the fund's", s(k), total[against]))
    st = total.get("st") or {}
    if pv and total.get("dv01") and st.get("rup") and st.get("rdn"):
        dur = -total["dv01"] * 1e4 / pv
        shock = (st["rdn"] - st["rup"]) / 2 / pv * 100
        out.append(_row(day, "Duration against the rate shocks' (half a 1pp fall less a 1pp rise)", dur, shock, "years",
                        tol=0.25))
    out += list(extra)
    if te_snap and te_snap.get("total"):
        rows = te_snap["total"]
        t = next((r for r in rows if r["lvl"] == -1), None)
        parts = [r for r in rows if r["lvl"] == 0]
        if t and parts and t["5Y"]["t"]:
            sm = sum(r["5Y"]["i"] or 0 for r in parts)
            out.append(_row(te_day, "Asset classes' contributions to tracking error against the total", sm, t["5Y"]["t"], "%"))
        if t and t.get("pvp") and pv:
            out.append(_row(te_day, "Tracking Error dashboard's portfolio value against RiskManager's", t["pvp"], pv,
                            tol=1.0))
    return out


def _fix_rows(day: str, fixes: list[dict], pv) -> list[dict]:
    """What was rebuilt in the primary portfolio's total row on `day`, as checks."""
    mine = [f for f in fixes if f["entity"] == ACTUAL and f["date"] == day]
    out = []
    dv = next((f for f in mine if f["col"] == M["dv01"]), None)
    if dv and pv:
        out.append(_row(day, "Duration in RiskManager's total row, rebuilt from its asset classes",
                        -dv["parts"] * 1e4 / pv, -dv["rm"] * 1e4 / pv if dv["rm"] is not None else None, "years",
                        status="fixed", note="RiskManager's total row gives the figure on the right; its asset classes "
                        "and positions add up to the one on the left, which this page uses."))
    other = [f for f in mine if f["col"] in (M["cv01"], M["idv01"])]
    if other:
        out.append(_row(day, "Spread and inflation sensitivity in RiskManager's total row, rebuilt", None, None,
                        status="fixed", note=f"{len(other)} figures differed from the asset classes' sums."))
    stc = {c: k for k, c, _ in STRESS}
    sts = [f for f in mine if f["col"] in stc]
    if sts:
        out.append(_row(day, "Scenario results in RiskManager's total row, rebuilt from its asset classes", None, None,
                        status="fixed", note=f"{len(sts)} of {len(STRESS)} scenarios differed from the asset classes' sums "
                        "(" + ", ".join(stc[f["col"]] for f in sts[:6]) + ("…" if len(sts) > 6 else "") + ")."))
    kr_cols = {KR_COL + c for _, c in KEY_RATES}
    krs = [f for f in mine if f["col"] in kr_cols]
    if krs:
        out.append(_row(day, "Key rates in RiskManager's total row, rebuilt from its asset classes", None, None,
                        status="fixed", note=f"{len(krs)} key rates differed from the asset classes' sums."))
    return out


def _safe(obj):
    """The figures as JSON allows them: a blank or infinite float becomes null, and numpy scalars plain numbers."""
    if isinstance(obj, dict):
        return {k: _safe(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_safe(v) for v in obj]
    if isinstance(obj, (float, np.floating)):
        return float(obj) if math.isfinite(obj) else None
    if isinstance(obj, np.integer):
        return int(obj)
    if isinstance(obj, np.bool_):
        return bool(obj)
    return obj


def _hash(h, frame: pd.DataFrame | None) -> None:
    if frame is not None and len(frame):
        h.update(pd.util.hash_pandas_object(frame, index=False).values.tobytes())


def _write(path: Path, var: str, body) -> int:
    text = json.dumps(_safe(body), separators=(",", ":"), allow_nan=False)
    path.write_text("// Generated by fcim_exante.py. Official figures, internal use only. Do not commit.\n"
                    f"{var} = {text};\n", encoding="utf-8")
    return len(text)


def _words(text: str) -> str:
    """A check's words as the page writes them: dates as 2 Dec 2026, and the reference portfolios by name."""
    plain = {SAA_ACTUAL: "SAA weights with our holdings", SAA_BENCH: "the SAA benchmark", SAA_TILT: "SAA plus the AAA targets",
             RAW: "the portfolio before unlisted modelling"}
    text = re.sub(r"\b\d{4}-\d{2}-\d{2}\b",
                  lambda m: f"{int(m.group()[8:])} {dt.date.fromisoformat(m.group()).strftime('%b %Y')}", text)
    for code, name in plain.items():
        text = re.sub(rf"\b{re.escape(code)}\b", name, text)
    return text


def _stat(p: Path) -> str:
    st = p.stat()
    return f"{st.st_size}|{st.st_mtime_ns}"


def build(raw: Path, out: Path, cfg: dict | None = None, seed: Path | None = DATA / SUB) -> tuple[dict | None, list[dict]]:
    """DATA.exante's summary, with series.js and two files per date written under out/exante: its detail, and every
    position (loaded only when the page looks through to them). None if never pulled. A date is built again only when
    what it is built from has changed; an index beside the files says what each was built from. Building elsewhere (a
    refresh's temporary folder) starts from the dates already in data/exante."""
    rdir = raw / SUB
    if not (rdir / HIST_FILE).exists():
        return None, [{"id": "exante", "title": "Ex-ante risk", "status": "note",
                       "detail": "RiskManager's forecasts have not been pulled yet, so the Risk ex-ante tab is empty."}]
    cfg = load_config() if cfg is None else cfg
    names = cfg.get("clients") or {}
    hist = pd.read_csv(rdir / HIST_FILE, low_memory=False)
    hist["d"] = hist["begin_effective_date"].astype(str).str[:10]
    _numeric(hist, _num_cols() + [M["beta"]])
    hist, hfix = _repair(hist)
    refs = pd.read_csv(rdir / REF_FILE, low_memory=False) if (rdir / REF_FILE).exists() else pd.DataFrame(columns=HIST_COLS)
    refs["d"] = refs["begin_effective_date"].astype(str).str[:10]
    _numeric(refs, _num_cols() + [M["beta"]])
    refs, rfix = _repair(refs)
    te = read_te(rdir, cfg)
    tdays = te_dates(te)
    cr = read_corr(rdir)
    series = _series(hist, refs, te)
    odir = out / SUB
    odir.mkdir(parents=True, exist_ok=True)
    if seed is not None and not (odir / "index.json").exists() and (seed / "index.json").exists() and odir.resolve() != seed.resolve():
        for p in [seed / "index.json", *seed.glob("????-??-??.js"), *seed.glob("????-??-??.pos.js")]:
            shutil.copy2(p, odir / p.name)
    old = json.loads((odir / "index.json").read_text(encoding="utf-8")) if (odir / "index.json").exists() else {}
    index, snaps, checks = {}, [], []
    ref_all = sorted(refs.loc[refs["Level"] == -1, "d"].unique()) if len(refs) else []
    ref_ok = _complete_refs(refs)
    files = {p.name[len(SNAP_PREFIX):len(SNAP_PREFIX) + 10]: p for p in rdir.glob(SNAP_PREFIX + "*.csv.gz")}
    days = sorted(files)
    month_ends = [d for k, d in enumerate(days) if k + 1 < len(days) and days[k + 1][:7] != d[:7]]
    hdays = series["dates"]
    aux = {}

    def aux_rows(d: str) -> pd.DataFrame:
        """The reference and what-if rows of another date's extract, repaired."""
        if d not in aux:
            f = pd.read_csv(files[d], low_memory=False)
            f["Level"] = pd.to_numeric(f["Level"], errors="coerce")
            f = f[f["entity_id"] != ACTUAL].copy()
            f["d"] = f["begin_effective_date"].astype(str).str[:10]
            _numeric(f, _num_cols(rates=True) + [M["beta"]])
            aux[d] = _repair(f)[0]
        return aux[d]

    for day in days:
        path = files[day]
        pulled = ref_date_for(day, ref_all)
        rd = ref_date_for(day, ref_ok)
        wd = day if day in month_ends else next((d for d in reversed(month_ends) if d < day), None)
        te_day = _te_day(tdays.get("total", []), day) or _te_day(tdays.get("selection", []), day) if tdays else None
        team_day = _te_day(tdays.get("team", []), day) if tdays else None
        k = bisect.bisect_left(hdays, day)
        prev = hdays[k - 1] if k > 0 else None
        h = hashlib.sha1(f"{BUILD}|{_stat(path)}|{json.dumps(names, sort_keys=True)}|{te_day}|{team_day}|{pulled}|{rd}|{wd}|{prev}".encode())
        if rd and rd != pulled and rd in files:
            h.update(_stat(files[rd]).encode())
        if wd and wd != day:
            h.update(_stat(files[wd]).encode())
        if te is not None:
            _hash(h, te[te["Date"].isin([te_day, team_day])])
        if cr is not None:
            c = cr[cr["Date"] <= day]
            _hash(h, c[c["Date"] == c["Date"].max()] if len(c) else None)
        for d in {rd, pulled, prev, day} - {None}:
            _hash(h, hist[(hist["d"] == d) & (hist["Level"] <= 0)])
            _hash(h, refs[refs["d"] == d])
        key = h.hexdigest()
        if old.get(day, {}).get("sig") == key and (odir / f"{day}.js").exists() and (odir / f"{day}.pos.js").exists():
            index[day] = old[day]
            snaps.append(old[day]["snap"])
            checks += old[day]["checks"]
            continue
        snap = pd.read_csv(path, low_memory=False)
        snap["Level"] = pd.to_numeric(snap["Level"], errors="coerce")
        snap["d"] = snap["begin_effective_date"].astype(str).str[:10]
        _numeric(snap, _num_cols(rates=True) + [M["beta"]])
        snap, sfix = _repair(snap)
        pos = _positions(snap)
        if pos.empty:
            continue
        total = _total(snap)
        tree = _tree(snap, pos)
        te_at, te_snap = _te_at(te, day, tdays)
        # The reference portfolios: this date's own run when it is complete, else the latest complete run before it.
        if not rd or rd == pulled:
            ref_frame = snap[snap["entity_id"].isin(REFS)]
        elif rd in files:
            ref_frame = aux_rows(rd)
            ref_frame = ref_frame[ref_frame["entity_id"].isin(REFS)]
        else:
            ref_frame = refs[(refs["d"] == rd) & refs["entity_id"].isin(REFS)]
        refs_at = _refs(ref_frame, names)
        # The what-if portfolios: RiskManager runs them at month-ends, so a date in a month shows the month-end before.
        if wd:
            wf = snap if wd == day else aux_rows(wd)
            refs_at.update(_refs(wf[wf["entity_id"].astype(str).str.startswith(WHATIF)], names))
        ref_date = rd if rd and SAA_ACTUAL in refs_at else None
        body = {"date": day, "total": total, "tree": tree, "clients": _clients(snap, names), "stocks": _stocks(pos),
                "secCount": int(pos["_key"].nunique()), "refs": refs_at, "refDate": ref_date, "whatifDate": wd,
                "teDate": te_at, "teTeamDate": te_snap.get("teamDate") if te_snap else None,
                "te": te_snap, "corr": _corr_at(cr, day, te, tdays), "positions": len(pos)}
        if ref_date and ref_date != day:
            body["atRef"] = _at_ref(hist, ref_date)
        extra = _fix_rows(day, sfix, total.get("pv"))
        flags = ["fixed"] if extra else []
        ca = (body["corr"] or {}).get("active")
        if ca and ca.get("fault"):
            extra.append(_row(ca["date"], "Correlations of the asset classes' active returns", None, None, status="warn",
                              note=f"The Tracking Error dashboard's matrix on {ca['date']} is not shown: {ca['fault']}."))
        elif ca:
            extra.append(_row(ca["date"], "Correlations of the asset classes' active returns", None, None,
                              status="fixed" if ca["renamed"] else "ok",
                              note=(f"In the Tracking Error dashboard, {ca['renamed']} of the {len(ca['names'])} columns carry "
                                    "another class's name; each is named after the row whose 1 sits in it. " if ca["renamed"]
                                    else "Each row's 1 sits on its own class. ") +
                                   f"The matrix is symmetric within {ca['gap']:.2f}. " + corr_fit_words(ca)))
        if pulled and ref_date and pulled != ref_date:
            gone = _empty_refs(refs, pulled)
            body["refNote"] = {"pulled": pulled, "missing": gone}
            extra.append(_row(day, "Reference portfolios", None, None, status="warn",
                              note=f"RiskManager's run on {pulled} has no figures for {', '.join(gone) or 'some of them'}, so "
                                   f"comparisons use {ref_date}, its latest complete run."))
            flags.append("refs")
        elif not ref_date:
            flags.append("norefs")
        latest_te = _te_day(sorted(te["Date"].unique()), day) if te is not None else None
        if te_snap and te_snap.get("fundDate") and latest_te and te_snap["fundDate"] < latest_te:
            extra.append(_row(day, "Tracking Error dashboard", None, None, status="warn",
                              note=f"The Tracking Error dashboard has no fund figures on {latest_te}, so they are from "
                                   f"{te_snap['fundDate']}, its latest day with them."))
            flags.append("te")
        if prev:
            hp = hist[(hist["d"].isin([prev, day])) & (hist["Level"] == -1) & (hist["dictionaryName"] == AC)]
            hp = hp.drop_duplicates("d", keep="last").set_index("d")
            if prev in hp.index and day in hp.index:
                f = lambda d, c: hp.at[d, c] / hp.at[d, M["pv"]] * 100 if hp.at[d, M["pv"]] else np.nan  # noqa: E731
                dv, dg = f(day, M["vol"]) - f(prev, M["vol"]), f(day, STRESS[0][1]) - f(prev, STRESS[0][1])
                if abs(dv) > 0.3 or abs(dg) > 1.5:
                    extra.append(_row(day, f"Moves since {prev}", None, None, status="warn",
                                      note=f"Volatility moved {dv:+.2f}pp and the global financial crisis scenario "
                                           f"{dg:+.1f}pp in a day: check RiskManager's run before relying on it."))
                    flags.append("jump")
        chk = _check(day, total, tree, te_at, te_snap, extra)
        tie = max((abs(c["gap"]) for c in chk if c.get("gap") is not None and c["what"].startswith("Positions'")), default=0)
        if day == days[-1] and tie > 0.1:
            chk.append(_row(day, "The latest day", None, None, status="warn",
                            note=f"Its positions tie to RiskManager's totals within {tie:.2f}%, wider than usual: the "
                                 "run may still be loading."))
            flags.append("loading")
        body["checks"] = chk
        size = _write(odir / f"{day}.js", f'(window.FCIM_EXANTE = window.FCIM_EXANTE || {{}})["{day}"]', body)
        psize = _write(odir / f"{day}.pos.js", f'(window.FCIM_EXANTE_POS = window.FCIM_EXANTE_POS || {{}})["{day}"]',
                       _pos_file(pos))
        meta = {"date": day, "refDate": ref_date, "teDate": te_at, "positions": len(pos), "kb": round(size / 1024),
                "posKb": round(psize / 1024), "flags": sorted(set(flags))}
        index[day] = {"sig": key, "snap": meta, "checks": chk}
        snaps.append(meta)
        checks += chk
    for p in list(odir.glob("????-??-??.js")) + list(odir.glob("????-??-??.pos.js")):
        if p.name[:10] not in index:
            p.unlink()
    (odir / "index.json").write_text(json.dumps(_safe(index), separators=(",", ":")), encoding="utf-8")
    _write(odir / "series.js", "window.FCIM_EXANTE_SERIES", series)
    pos_gap = [abs(c["gap"]) for c in checks if c.get("gap") is not None and c["what"].startswith("Positions'")]
    te_gap = [abs(c["gap"]) for c in checks if c.get("gap") is not None and "tracking error" in c["what"]]
    worst, te_worst = max(pos_gap, default=None), max(te_gap, default=None)
    latest = index[days[-1]]["checks"] if days and days[-1] in index else []
    fixed = sorted({c["date"] for c in checks if c.get("status") == "fixed" and "total row" in c["what"]})
    hdays_fixed = sorted({f["date"] for f in hfix if f["entity"] == ACTUAL})
    status = "pass" if (worst is None or worst < 0.5) and (te_worst is None or te_worst < 0.5) and \
        not any(c.get("status") == "warn" for c in latest) else "warn"
    detail = (f"{len(snaps)} dates in full to {snaps[-1]['date']}; positions add up to RiskManager's totals within "
              f"{worst:.2f}%" if snaps and worst is not None else "No dates in full yet")
    if te is None:
        detail += "; the Tracking Error dashboard has not been read, so active risk is not shown"
    elif te_worst is not None:
        detail += f"; asset classes' tracking error contributions add up to the total within {te_worst:.2f}%"
    if fixed or hdays_fixed:
        detail += (f"; RiskManager's total row disagreed with its own asset classes on {len(hdays_fixed)} days of history "
                   f"and {len(fixed)} dates in full (duration and scenario results), so their sums are used")
    warn = [c for c in latest if c.get("status") == "warn"]
    if warn:
        detail += "; on the latest date: " + "; ".join(c.get("note", c["what"]).rstrip(".") for c in warn)
    summary = {"from": series["dates"][0] if series["dates"] else None, "to": series["dates"][-1] if series["dates"] else None,
               "snaps": snaps, "entities": {"actual": ACTUAL, "saaActual": SAA_ACTUAL, "saaBench": SAA_BENCH,
                                            "saaTilt": SAA_TILT, "raw": RAW},
               "te": te is not None, "teTo": te_days_last(te), "teFirst": (tdays.get("total") or [None])[0] if tdays else None,
               "stress": [{"key": k, "kind": kind} for k, _, kind in STRESS], "types": list(TYPES),
               "keyRates": [k for k, _ in KEY_RATES], "teTypes": list(TE_TYPES),
               "repaired": hdays_fixed, "dropped": series.get("dropped", []),
               # Names to show for RiskManager's abbreviated ones (a fund's name as the Vault gives it), set locally.
               "names": {str(k).strip(): str(v).strip() for k, v in (cfg.get("names") or {}).items()
                         if isinstance(v, str) and str(k).strip() and v.strip()},
               # What changed on a date, written by the team, to explain a step in the charts.
               "events": [{"date": str(e["date"])[:10], "text": str(e["text"])} for e in (cfg.get("events") or [])
                          if isinstance(e, dict) and e.get("date") and e.get("text")]}
    return summary, [{"id": "exante", "title": "Ex-ante risk ties to RiskManager", "status": status, "detail": _words(detail) + "."}]


def te_days_last(te) -> str | None:
    return str(te["Date"].max()) if te is not None and not te.empty else None


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pull", action="store_true", help="pull what is new first")
    ap.add_argument("--raw-dir", type=Path, default=DATA / "raw")
    ap.add_argument("--out-dir", type=Path, default=DATA)
    args = ap.parse_args()
    if args.pull:
        import fcim_vault as fv  # noqa: PLC0415 - sets up the Vault's path
        vault = fv.Vault()
        print(f"Connected to the Data Vault ({vault.auth_mode}).")
        pull(vault, args.raw_dir)
    summary, checks = build(args.raw_dir, args.out_dir)
    if summary:
        print(f"Built {len(summary['snaps'])} dates to {summary['to']}. " + checks[0]["detail"])
    else:
        print(checks[0]["detail"])


if __name__ == "__main__":
    main()
