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
    manifest = {"pulledAt": dt.datetime.now().isoformat(timespec="seconds"), "requestedTo": to_month,
                "signIn": vault.auth_mode, "pulls": pulls}
    (raw / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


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
