"""Read-only pulls from VFMC's BNY Data Vault, through the VFMC Data Layer, for the FCIM + VIF dashboard.

Every performance pull is filtered by fund tree only, never by entity: in SSC_PERFORMANCE_VDM an entityId
filter blanks the benchmark columns ("Return - 1 Month" and the like). Entities are picked out afterwards.
"""
from __future__ import annotations

import datetime as dt
import json
import sys
import time
from pathlib import Path

import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "vault_dashboard"))
from refresh_vault_data import CLIENTS, Vault, add_months, label  # noqa: E402,F401  (shared helpers)

START = "2010-01-31"
PERF_COLUMNS = [
    "entityId", "entityName", "endDate", "ASAT", "updateTimestamp", "statusFlag", "RETURN_TYPE_CODE",
    "FUND_TREE_ID", "FUND_TREE_NAME", "LEVEL_NUMBER", "SEQUENCE_NUM", "NODE_ID", "PARENT_NODE_ID", "indexId",
    "BM_RETURN_TYPE_CODE", "SAA", "BMV_WITH_ACCRUALS", "EMV_WITH_ACCRUALS", "NET_CASH_FLOW", "ONE_MONTH_ROR",
    "FISCAL_YTD_ROR", "ONE_YEAR_TRAILING_ROR", "THREE_YEAR_TRAILING_ROR", "Return - 1 Month",
    "Return - Fiscal YTD", "Return - 1 Year", "Return - Annualized - 3 Year", "ONE_MONTH_CTR",
]
PERF_PULLS = [
    # fund tree, return type, first month requested, what it provides
    ("147482", "505", START, "Total VFMC (CAA) New: the FCIM + VIF total, FCIM, VIF, the cash account and clients"),
    ("147482", "509", START, "the same, Net of fees 4 (including franking credits)"),
    ("129089", "505", "2016-01-31", "DTF PLA (CAA): FCIM's asset classes"),
    ("129089", "509", "2016-01-31", "the same, Net of fees 4 (including franking credits)"),
    ("145594", "505", "2023-01-31", "VIF Performance NOF (CAA): VIF's asset classes and their contributions"),
]
ATTR_TREES = ("129089", "145578")
ATTR_FILE = "attr.csv"
# Gross of fees (501) monthly figures over the same history as the Net of fees 2 pulls: the Fees tab's fees are
# gross less Net of fees 2 (fcim_fees.py), and provisional months (fcim_daily.py) learn each holding's usual gap
# between net and gross from the last 12 of them. Provisional months also need State Street's daily rows since
# the start of the back-test months.
GROSS_PULLS = [(t, s) for t, rt, s, _ in PERF_PULLS if rt == "505"]
GROSS_TREES = tuple(t for t, _ in GROSS_PULLS)
BACKTEST_MONTHS = 3
DAILY_FILE = "daily.csv"
DAILY_SOURCE = "SSC_501_AUD"  # the gross AUD daily series; a few rows in other currencies or types also come
DAILY_COLUMNS = ["entityId", "entityName", "endDate", "ASAT", "updateTimestamp", "statusFlag", "sourceName",
                 "ONE_DAY_ROR", "ONE_MONTH_ROR", "Return - 1 Day", "BMV_WITH_ACCRUALS", "EMV_WITH_ACCRUALS"]
DAILY_WINDOW = 15  # days per daily query: about 1,700 rows a day, and longer windows can drop the connection
DAILY_TRIES = 3
# Each build stops at the latest month all of these have: the total, FCIM and VIF.
REQUIRED = {
    ("147482", "505"): ("DTFCIM2", "DTCAA", "FFTLTCA"),
    ("147482", "509"): ("DTFCIM2", "DTCAA"),
    ("129089", "505"): ("DTCAA",),
    ("129089", "509"): ("DTCAA",),
    ("145594", "505"): ("FFTLTCA",),
}


def perf_file(tree: str, rt: str) -> str:
    return f"perf_{tree}_{rt}.csv"


def perf_sql(tree: str, rt: str, start: str, end: str) -> str:
    cols = ", ".join(f'"{c}"' for c in PERF_COLUMNS)
    return (f"SELECT {cols} FROM SSC_PERFORMANCE_VDM(fromeffectivedate='{start}', toeffectivedate='{end}', "
            f"FUND_TREE_ID=['{tree}'], perfFreqCode='M', RETURN_TYPE_CODE='{rt}')")


def gross_file(tree: str) -> str:
    return perf_file(tree, "501")


def daily_sql(start: str, end: str) -> str:
    """Daily rows have no fund tree, so they are filtered by date only and the entities picked out after."""
    cols = ", ".join(f'"{c}"' for c in DAILY_COLUMNS)
    return (f"SELECT {cols} FROM SSC_PERFORMANCE_VDM(fromeffectivedate='{start}', toeffectivedate='{end}', "
            "perfFreqCode='D')")


def attr_sql(start: str, end: str) -> str:
    trees = ", ".join(f"'{t}'" for t in ATTR_TREES)
    return (f"SELECT * FROM SSC_ATTRIBUTION_VDM(fromeffectivedate='{start}', toeffectivedate='{end}', "
            f"FUND_TREE_ID=[{trees}])")


def month_ends(values) -> pd.Series:
    return (pd.to_datetime(pd.Series(values)) + pd.offsets.MonthEnd(0)).dt.strftime("%Y-%m-%d")


def latest_common(raw: Path) -> tuple[str, list[str]]:
    """The latest month every required entity has a return for, and a warning if some have more."""
    found = {}
    for (tree, rt), entities in REQUIRED.items():
        path = raw / perf_file(tree, rt)
        if not path.exists():
            raise SystemExit(f"Missing {path}. Run the refresh without --offline first (see README.md).")
        df = pd.read_csv(path, usecols=["entityId", "endDate", "ONE_MONTH_ROR"], low_memory=False)
        df = df[df["ONE_MONTH_ROR"].notna()]
        ends = month_ends(df["endDate"]).to_numpy()
        for e in entities:
            mask = (df["entityId"] == e).to_numpy()
            if not mask.any():
                raise RuntimeError(f"{e} has no monthly returns in fund tree {tree} (return type {rt}).")
            found[(e, tree, rt)] = max(ends[mask])
    latest = min(found.values())
    ahead = sorted({e for (e, _, _), m in found.items() if m > latest})
    warnings = []
    if ahead:
        warnings.append(f"{label(max(found.values()))} is loaded for {', '.join(ahead)} but not for every part "
                        f"of the pool yet, so the dashboard stops at {label(latest)}.")
    return latest, warnings


def _run(vault: Vault, build_sql, to_month: str):
    """Run one query. If the view rejects an end date past its latest loaded month, step back a month once."""
    t0 = time.monotonic()
    try:
        sql = build_sql(to_month)
        return vault.query(sql), sql, time.monotonic() - t0
    except RuntimeError:
        sql = build_sql(add_months(to_month, -1))
        return vault.query(sql), sql, time.monotonic() - t0


def pull(raw: Path, to_month: str) -> dict:
    """Pull every fund tree the dashboard needs into data/raw, with a manifest of what was asked for."""
    vault = Vault()
    print(f"Connected to the Data Vault ({vault.auth_mode}).")
    raw.mkdir(parents=True, exist_ok=True)
    pulls = []
    for tree, rt, start, use in PERF_PULLS:
        df, sql, secs = _run(vault, lambda end, t=tree, r=rt, s=start: perf_sql(t, r, s, end), to_month)
        if df.empty:
            raise RuntimeError(f"The Vault returned no rows for fund tree {tree}, return type {rt}.")
        missing = [c for c in PERF_COLUMNS if c not in df.columns]
        if missing:
            raise RuntimeError(f"Fund tree {tree} ({rt}) is missing columns: {', '.join(missing)}.")
        df.to_csv(raw / perf_file(tree, rt), index=False)
        last = month_ends(df["endDate"]).max()
        pulls.append({"file": perf_file(tree, rt), "tree": tree, "returnType": rt, "use": use, "sql": sql,
                      "rows": len(df), "seconds": round(secs, 1), "lastMonth": last})
        print(f"  fund tree {tree}, type {rt}: {len(df):>6} rows to {label(last)} ({secs:.0f} s)")
    df, sql, secs = _run(vault, lambda end: attr_sql(START, end), to_month)
    df.to_csv(raw / ATTR_FILE, index=False)
    last = month_ends(df["endDate"]).max() if not df.empty else None
    pulls.append({"file": ATTR_FILE, "tree": " and ".join(ATTR_TREES), "returnType": "513 (gross)",
                  "use": "State Street's attribution of FCIM and VIF, gross of fees (a cross-check only)",
                  "sql": sql, "rows": len(df), "seconds": round(secs, 1), "lastMonth": last})
    print(f"  State Street attribution: {len(df):>6} rows" + (f" to {label(last)}" if last else ""))
    # The Vault's own risk figures tie out the Risk tab; without them the page still works out its own.
    import fcim_risk  # here, not at the top: fcim_risk imports this module
    try:
        pulls.append(fcim_risk.pull(vault, raw, to_month))
    except (OSError, RuntimeError, ValueError, KeyError) as exc:
        (raw / fcim_risk.RISK_FILE).unlink(missing_ok=True)
        print(f"  The Vault's risk figures could not be pulled ({str(exc)[:200]}), so the Risk tab is not tied out.")
    # The Fees tab and provisional months need the gross figures; if they fail the refresh carries on without both.
    gross = []
    try:
        for tree, start in GROSS_PULLS:
            df, sql, secs = _run(vault, lambda end, t=tree, s=start: perf_sql(t, "501", s, end), to_month)
            df.to_csv(raw / gross_file(tree), index=False)
            last = month_ends(df["endDate"]).max() if not df.empty else None
            gross.append({"file": gross_file(tree), "tree": tree, "returnType": "501 (gross)",
                          "use": "gross of fees: the Fees tab's fees (gross less Net of fees 2), and each holding's "
                                 "usual gap between net and gross returns in provisional months", "sql": sql,
                          "rows": len(df), "seconds": round(secs, 1), "lastMonth": last})
            print(f"  fund tree {tree}, type 501: {len(df):>6} rows" + (f" to {label(last)}" if last else ""))
        pulls.extend(gross)
    except (OSError, RuntimeError, ValueError, KeyError) as exc:
        for tree in GROSS_TREES:
            (raw / gross_file(tree)).unlink(missing_ok=True)
        print(f"  Gross figures could not be pulled ({str(exc)[:200]}), so there are no fees or provisional months.")
    # Provisional months are a guide only, so if these pulls fail the refresh carries on without them.
    try:
        if len(gross) < len(GROSS_PULLS):
            raise RuntimeError("no gross figures")
        # Daily rows run to today unless an earlier month was asked for, when they stop at that month.
        today = dt.date.today()
        current = to_month >= str(today.replace(day=1) - dt.timedelta(days=1))
        end = today if current else dt.date.fromisoformat(to_month)
        pulls.append(pull_daily(vault, raw, latest_common(raw)[0], end))
    except (OSError, RuntimeError, ValueError, KeyError) as exc:
        (raw / DAILY_FILE).unlink(missing_ok=True)
        print(f"  Daily figures could not be pulled ({str(exc)[:200]}), so there are no provisional months.")
    # The Managers tab looks through to each manager. If its pull fails, the last one stands (the tab stops at the
    # month it reaches, and Checks says so) and the rest of the refresh carries on.
    import fcim_managers  # here, not at the top: fcim_managers imports this module
    try:
        pulls.extend(fcim_managers.pull(vault, raw, to_month))
    except (OSError, RuntimeError, ValueError, KeyError) as exc:
        pulls.extend(p for p in read_manifest(raw).get("pulls", [])
                     if p.get("file") in fcim_managers.FILES and (raw / p["file"]).exists())
        print(f"  The manager trees could not be pulled ({str(exc)[:200]}), so the Managers tab keeps the last pull.")
    manifest = {"pulledAt": dt.datetime.now().isoformat(timespec="seconds"), "requestedTo": to_month,
                "signIn": vault.auth_mode, "pulls": pulls}
    (raw / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


def pull_daily(vault: Vault, raw: Path, latest: str, today: dt.date) -> dict:
    """State Street's daily rows from the start of the back-test months to today, for every holding the
    monthly pulls have in the latest official month, in short date windows."""
    entities = set()
    for tree, rt, _, _ in PERF_PULLS:
        df = pd.read_csv(raw / perf_file(tree, rt), usecols=["entityId", "endDate"], low_memory=False)
        entities |= set(df.loc[month_ends(df["endDate"]).str[:7].to_numpy() == latest[:7], "entityId"])
    start = (pd.Timestamp(add_months(latest, -BACKTEST_MONTHS)) + pd.Timedelta(days=1)).date()
    parts, secs, s = [], 0.0, start
    while s <= today:
        e = min(s + dt.timedelta(days=DAILY_WINDOW - 1), today)
        for attempt in range(DAILY_TRIES):
            t0 = time.monotonic()
            try:
                df = vault.query(daily_sql(s.isoformat(), e.isoformat()))
                break
            except (OSError, RuntimeError):
                if attempt == DAILY_TRIES - 1:
                    raise
                time.sleep(5 * (attempt + 1))
        secs += time.monotonic() - t0
        if not df.empty:
            keep = df["entityId"].isin(entities) & (df["sourceName"] == DAILY_SOURCE)
            parts.append(df.loc[keep, [c for c in DAILY_COLUMNS if c in df.columns]])
        s = e + dt.timedelta(days=1)
    df = pd.concat(parts, ignore_index=True) if parts else pd.DataFrame(columns=DAILY_COLUMNS)
    df.to_csv(raw / DAILY_FILE, index=False)
    last = str(pd.to_datetime(df["endDate"]).max().date()) if len(df) else None
    print(f"  daily rows: {len(df):>6} rows for {df['entityId'].nunique()} holdings"
          + (f" to {last}" if last else "") + f" ({secs:.0f} s)")
    return {"file": DAILY_FILE, "tree": "none (daily rows have no fund tree)", "returnType": "501 (gross, daily)",
            "use": "State Street's daily figures, for provisional months until the official month is loaded "
                   f"(queried {DAILY_WINDOW} days at a time; entities picked out after)",
            "sql": daily_sql(start.isoformat(), today.isoformat()), "rows": len(df), "seconds": round(secs, 1),
            "lastMonth": last}


def read_manifest(raw: Path) -> dict:
    path = raw / "manifest.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return {"pulledAt": None, "requestedTo": None, "signIn": None, "pulls": []}


def pull_list(manifest: dict, latest: str) -> list[dict]:
    """What each raw file is and the exact query behind it (rebuilt if the manifest predates this build)."""
    if manifest.get("pulls"):
        return manifest["pulls"]
    out = [{"file": perf_file(t, r), "tree": t, "returnType": r, "use": u, "sql": perf_sql(t, r, s, latest)}
           for t, r, s, u in PERF_PULLS]
    out.append({"file": ATTR_FILE, "tree": " and ".join(ATTR_TREES), "returnType": "513 (gross)",
                "use": "State Street's attribution of FCIM and VIF, gross of fees (a cross-check only)",
                "sql": attr_sql(START, latest)})
    return out
