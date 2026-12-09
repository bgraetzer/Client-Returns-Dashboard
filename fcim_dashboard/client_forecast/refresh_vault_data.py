"""Refresh the data behind the Vault returns dashboard (read-only).

Pulls official monthly returns, objectives and market values from VFMC's BNY Data Vault
through the VFMC Data Layer package (for the ESS funds, also returns including franking credits),
optionally refreshes inflation inputs from a local
Bloomberg Terminal, checks the existing dashboard's history (../../client_data.json) against
the Vault, and writes:

    data/vault_data.js             loaded by index.html
    data/vault_data.json           the same content, for tests and other tools
    data/Vault returns check.xlsx  data check, official figures and monthly series
    data/raw/                      the raw pulls, so the build can be repeated offline

Everything under data/ is git-ignored. It holds official client figures and Bloomberg-derived
values (licensed for internal use only), and this repository is public.

Usage, from this folder, with the Python environment that has VFMCDataLayer installed:

    python refresh_vault_data.py               pull the latest Vault data; reuse saved Bloomberg inputs
    python refresh_vault_data.py --bloomberg   also refresh Bloomberg inputs (Terminal must be signed in)
    python refresh_vault_data.py --offline     rebuild from data/raw without connecting to anything
"""
from __future__ import annotations

import argparse
import datetime as dt
import io
import json
import math
import os
import re
import sys
import time
from collections import defaultdict
from pathlib import Path

import pandas as pd

HERE = Path(__file__).resolve().parent
DATA_DIR = HERE / "data"
RAW_DIR = DATA_DIR / "raw"
LEGACY_FILE = HERE.parent.parent / "client_data.json"  # fcim_dashboard/client_forecast sits two levels below it

CLIENTS = [
    # The performance team reports the ESS funds including franking credits, so these two also get the
    # franking-inclusive series. The page shows it by default and can switch it off.
    {"code": "ESSDB", "entity": "DBCAA", "objective_id": "ESSDBOBJ", "franking": True},
    {"code": "ESSSF", "entity": "SFCAA", "objective_id": "SSFOBJ", "franking": True},
    {"code": "TAC", "entity": "TACAA", "objective_id": "TACOBJ"},
    {"code": "VMIA", "entity": "VMCAA", "objective_id": "VMIAOBJ"},
    {"code": "VWA", "entity": "VWCAA", "objective_id": "VWAOBJ"},
    # Vault months before inception are not part of the fund's record.
    {"code": "VIF", "entity": "FFTLTCA", "objective_id": "VIFOBJ", "inception": "2023-09-30"},
]

VAULT_START = "1990-01-31"
TOLERANCE = 0.0005  # percentage points; both sources carry six decimals
RECENT_MONTHS = 3  # months at the end of the existing file treated as "recent"
MIN_QUERY_SECONDS = 1.2
KEY_VAULT_SCOPE = "https://vault.azure.net/.default"

# Forecast conventions carried over from the team's saved assumptions
# (Forecast_Assumptions_2026-05-19 updated v2.xlsx).
WPI_MARGIN_Q, AWE_MARGIN_Q = 0.0625, 0.125  # % per quarter above CPI
WPI_MARGIN_LT, AWE_MARGIN_LT = 0.25, 0.5  # % p.a. above long-term CPI
TEAM_RETURN_Q, TEAM_RETURN_LT, TEAM_CPI_LT = 1.94, 8.0, 2.77
FORECAST_YEARS, INPUT_QUARTERS = 8, 8

PERF_COLUMNS = [
    "entityId", "entityName", "endDate", "statusFlag", "ASAT", "RETURN_TYPE_CODE", "FUND_TREE_NAME",
    "ONE_MONTH_ROR", "FISCAL_YTD_ROR", "ONE_YEAR_TRAILING_ROR", "THREE_YEAR_TRAILING_ROR",
    "FIVE_YEAR_TRAILING_ROR", "SEVEN_YEAR_TRAILING_ROR", "EIGHT_YEAR_TRAILING_ROR",
    "TEN_YEAR_TRAILING_ROR", "SINCE_INCEPTION_ROR", "BMV_WITH_ACCRUALS", "EMV_WITH_ACCRUALS",
]
RETURN_TYPE = "505"  # Net of fees 2: what SIMCO uses; excludes franking credits
FRANKING_RETURN_TYPE = "509"  # Net of fees 4: the same returns including franking credits
# The Vault's trailing returns at each month, by window length in months (annualised beyond a year).
TRAILING_COLUMNS = {12: "ONE_YEAR_TRAILING_ROR", 36: "THREE_YEAR_TRAILING_ROR", 60: "FIVE_YEAR_TRAILING_ROR",
                    84: "SEVEN_YEAR_TRAILING_ROR", 96: "EIGHT_YEAR_TRAILING_ROR", 120: "TEN_YEAR_TRAILING_ROR"}
OBJ_SQL = "SELECT * FROM SSC_Client_Objective_VDM(fromeffectivedate='{d}', toeffectivedate='{d}')"
SIMCO_SQL = "SELECT * FROM SIMCO_PERFORMANCE_OBJECTIVE_VDM(fromeffectivedate='{d}', toeffectivedate='{d}')"


def perf_sql(entity: str, start: str, end: str, return_type: str = RETURN_TYPE) -> str:
    cols = ", ".join(f'"{c}"' for c in PERF_COLUMNS)
    return (f"SELECT {cols} FROM SSC_PERFORMANCE_VDM(fromeffectivedate='{start}', toeffectivedate='{end}', "
            f"entityId='{entity}', RETURN_TYPE_CODE='{return_type}', perfFreqCode='M')")


def perf_file(entity: str, return_type: str = RETURN_TYPE) -> str:
    return f"perf_{entity}.csv" if return_type == RETURN_TYPE else f"perf_{entity}_{return_type}.csv"


# ---------------------------------------------------------------- dates

def month_end(value) -> str:
    ts = pd.Timestamp(value)
    return (ts + pd.offsets.MonthEnd(0)).strftime("%Y-%m-%d")


def add_months(month: str, n: int) -> str:
    return (pd.Timestamp(month) + pd.offsets.MonthEnd(n)).strftime("%Y-%m-%d")


def month_range(start: str, end: str) -> list[str]:
    out, m = [], month_end(start)
    while m <= end:
        out.append(m)
        m = add_months(m, 1)
    return out


def label(month: str) -> str:
    return pd.Timestamp(month).strftime("%b %Y")


def quarter_end(month: str) -> str:
    ts = pd.Timestamp(month)
    return month_end(dt.date(ts.year, ((ts.month - 1) // 3 + 1) * 3, 1))


def quarter_label(q_end: str) -> str:
    return pd.Timestamp(q_end).strftime("%b qtr %Y")


# ---------------------------------------------------------------- maths

def annualise(values: list) -> float | None:
    if not values or any(v is None for v in values):
        return None
    product = 1.0
    for v in values:
        product *= 1 + v / 100
    return (product ** (12 / len(values)) - 1) * 100


def parse_objective(text: str) -> dict:
    t = text or ""
    index = next((k for k in ("CPI", "WPI", "AWE") if t.upper().startswith(k)), None)
    spread = re.search(r"\+\s*([\d.]+)\s*%", t)
    years = re.search(r"rolling\s+(\d+)\s+year", t, re.I)
    return {
        "text": t,
        "index": index,
        "spread": float(spread.group(1)) if spread else None,
        "horizonYears": int(years.group(1)) if years else None,
    }


def clean(value, places=6):
    if value is None:
        return None
    try:
        f = float(value)
    except (TypeError, ValueError):
        return value
    return None if math.isnan(f) or math.isinf(f) else round(f, places)


# ---------------------------------------------------------------- Data Vault

def pad(ds) -> None:
    """Keep each query at or above 1.2 s so the package's whole-second confirmation never sees 0."""
    data_object = ds._data_object
    original = data_object._run_query

    def padded(*a, **k):
        t0 = time.monotonic()
        try:
            return original(*a, **k)
        finally:
            left = MIN_QUERY_SECONDS - (time.monotonic() - t0)
            if left > 0:
                time.sleep(left)

    data_object._run_query = padded


def make_credential():
    """Silent Windows single sign-on first (no prompt, nothing saved); browser sign-in only as a fallback."""
    from azure.identity import InteractiveBrowserCredential

    scope = os.getenv("AZURE_TOKEN_SERVICE")
    try:
        import msal
        from azure.identity.broker import InteractiveBrowserBrokerCredential

        cred = InteractiveBrowserBrokerCredential(
            parent_window_handle=msal.PublicClientApplication.CONSOLE_WINDOW_HANDLE,
            use_default_broker_account=True, disable_interactive_fallback=True,
            tenant_id=os.getenv("VFMC_TENANT_ID") or None)
        cred.get_token(scope)
        cred.get_token(KEY_VAULT_SCOPE, enable_cae=True)
        return cred, "Windows sign-in"
    except Exception as exc:  # noqa: BLE001 - any failure falls back to the browser
        print(f"Silent Windows sign-in unavailable ({type(exc).__name__}); opening browser sign-in.")
    cred = InteractiveBrowserCredential(disable_automatic_authentication=True, timeout=900)
    cred.authenticate(scopes=[scope])
    cred.authenticate(scopes=[KEY_VAULT_SCOPE], enable_cae=True)
    return cred, "browser sign-in"


class Vault:
    def __init__(self):
        try:
            from VFMCDataLayer import BNYDataVault  # importing sets the token service and tenant
        except ImportError as exc:
            raise SystemExit("VFMCDataLayer is not installed in this Python environment. See README.md.") from exc
        self.credential, self.auth_mode = make_credential()
        self.ds = BNYDataVault(credential=self.credential)
        pad(self.ds)

    def query(self, sql: str) -> pd.DataFrame:
        self.ds.query = " ".join(sql.split())
        text = self.ds.get_data()
        text = "" if text is None else str(text)
        if not text.strip():
            return pd.DataFrame()
        df = pd.read_csv(io.StringIO(text), low_memory=False)
        if df.shape[1] <= 1:
            raise RuntimeError(f"The Data Vault returned an error: {text[:400]}")
        return df


def pull_returns(vault: Vault, entity: str, to_month: str, return_type: str = RETURN_TYPE) -> pd.DataFrame:
    try:
        return vault.query(perf_sql(entity, VAULT_START, to_month, return_type))
    except RuntimeError:
        # Some views reject an end date past the latest loaded month; step back once.
        return vault.query(perf_sql(entity, VAULT_START, add_months(to_month, -1), return_type))


def pull_vault(raw: Path, to_month: str) -> None:
    vault = Vault()
    print(f"Connected to the Data Vault ({vault.auth_mode}).")
    raw.mkdir(parents=True, exist_ok=True)
    last_months = []
    for c in CLIENTS:
        df = pull_returns(vault, c["entity"], to_month)
        if df.empty:
            raise RuntimeError(f"No monthly returns found for {c['code']} ({c['entity']}).")
        df.to_csv(raw / perf_file(c["entity"]), index=False)
        last = month_end(pd.to_datetime(df["endDate"]).max())
        last_months.append(last)
        line = f"  {c['code']:<6} returns to {label(last)}"
        if c.get("franking"):
            path = raw / perf_file(c["entity"], FRANKING_RETURN_TYPE)
            fr = pull_returns(vault, c["entity"], to_month, FRANKING_RETURN_TYPE)
            if fr.empty:
                path.unlink(missing_ok=True)
                line += "; none found including franking credits"
            else:
                fr.to_csv(path, index=False)
                line += f"; including franking credits to {label(month_end(pd.to_datetime(fr['endDate']).max()))}"
        print(line)
    latest = min(last_months)
    obj = vault.query(OBJ_SQL.format(d=latest))
    obj.to_csv(raw / "objectives.csv", index=False)
    print(f"  objectives: {len(obj)} rows")
    entities = {c["entity"] for c in CLIENTS}
    simco_month, simco = latest, pd.DataFrame()
    for _ in range(3):
        simco = vault.query(SIMCO_SQL.format(d=simco_month))
        if not simco.empty and simco["ClientId"].isin(entities).any():
            break
        simco_month = add_months(simco_month, -1)
    simco.to_csv(raw / "simco.csv", index=False)
    print(f"  official objective results (SIMCO) for {label(simco_month)}")
    manifest = {"pulledAt": dt.datetime.now().isoformat(timespec="seconds"), "requestedTo": to_month,
                "latestMonth": latest, "simcoMonth": simco_month, "signIn": vault.auth_mode}
    (raw / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")


# ---------------------------------------------------------------- Bloomberg (optional)

def pull_bloomberg(raw: Path) -> bool:
    """Read-only Bloomberg Desktop API pull from the Terminal on this machine (localhost:8194)."""
    try:
        import blpapi
    except ImportError:
        print("Bloomberg skipped: the blpapi package is not installed. Install it with\n"
              "  python -m pip install --index-url=https://blpapi.bloomberg.com/repository/releases/python/simple/ blpapi")
        return False
    opts = blpapi.SessionOptions()
    opts.setServerHost("localhost")
    opts.setServerPort(8194)
    session = blpapi.Session(opts)
    if not session.start() or not session.openService("//blp/refdata"):
        print("Bloomberg skipped: could not connect to the Terminal. Is it running and signed in?")
        return False
    service = session.getService("//blp/refdata")

    def responses():
        while True:
            event = session.nextEvent(30000)
            yield from event
            if event.eventType() in (blpapi.Event.RESPONSE, blpapi.Event.TIMEOUT):
                return

    def as_text(value):
        return value.isoformat() if hasattr(value, "isoformat") else value

    def reference(tickers, fields):
        req = service.createRequest("ReferenceDataRequest")
        for t in tickers:
            req.getElement("securities").appendValue(t)
        for f in fields:
            req.getElement("fields").appendValue(f)
        session.sendRequest(req)
        out = {}
        for msg in responses():
            if not msg.hasElement("securityData"):
                continue
            arr = msg.getElement("securityData")
            for i in range(arr.numValues()):
                sd = arr.getValueAsElement(i)
                if not sd.hasElement("fieldData"):
                    continue
                fd = sd.getElement("fieldData")
                out[sd.getElementAsString("security")] = {
                    str(f.name()): as_text(f.getValue()) for f in fd.elements() if not f.isNull()}
        return out

    def history(ticker, start):
        req = service.createRequest("HistoricalDataRequest")
        req.getElement("securities").appendValue(ticker)
        req.getElement("fields").appendValue("PX_LAST")
        req.set("startDate", start)
        req.set("endDate", dt.date.today().strftime("%Y%m%d"))
        req.set("periodicitySelection", "MONTHLY")
        session.sendRequest(req)
        out = {}
        for msg in responses():
            if not msg.hasElement("securityData"):
                continue
            fd = msg.getElement("securityData").getElement("fieldData")
            for i in range(fd.numValues()):
                row = fd.getValueAsElement(i)
                if row.hasElement("PX_LAST"):
                    out[month_end(as_text(row.getElement("date").getValue()))] = row.getElementAsFloat("PX_LAST")
        return out

    today = dt.date.today()
    start = dt.date(today.year - 4, 1, 1).strftime("%Y%m%d")
    q_tickers = {}
    for year in range(today.year - 1, today.year + 4):
        for q in range(1, 5):
            q_tickers[f"ECPIAU Q{q}{year % 100:02d} Index"] = month_end(dt.date(year, q * 3, 1))
    a_tickers = {f"ECPIAU {y % 100:02d} Index": str(y) for y in range(today.year - 1, today.year + 5)}
    other = ["ADGGBE10 Index", "ADGGBE05 Index", "AUCPI Index", "ACPMYOY Index"]
    try:
        ref = reference(list(q_tickers) + list(a_tickers) + other, ["PX_LAST", "LAST_UPDATE_DT", "ECO_RELEASE_DT"])

        def point(ticker):
            r = ref.get(ticker, {})
            return {"value": r.get("PX_LAST"), "date": r.get("LAST_UPDATE_DT")}

        data = {
            "pulledAt": dt.datetime.now().isoformat(timespec="seconds"),
            "source": "Bloomberg Terminal (Desktop API)",
            "cpiQuarterlyIndex": history("AUCPI Index", start),
            "cpiMonthlyIndex": history("AMCPI Index", start),
            "wpiAnnualGrowth": history("AUWCBY Index", start),
            "consensusQuarterlyYoY": {q: {"ticker": t, "value": ref[t]["PX_LAST"], "updated": ref[t].get("LAST_UPDATE_DT")}
                                      for t, q in q_tickers.items() if "PX_LAST" in ref.get(t, {})},
            "consensusAnnual": {y: {"ticker": t, "value": ref[t]["PX_LAST"], "updated": ref[t].get("LAST_UPDATE_DT")}
                                for t, y in a_tickers.items() if "PX_LAST" in ref.get(t, {})},
            "breakeven10y": point("ADGGBE10 Index"),
            "breakeven5y": point("ADGGBE05 Index"),
            "nextCpiRelease": {"monthly": ref.get("ACPMYOY Index", {}).get("ECO_RELEASE_DT"),
                               "quarterly": ref.get("AUCPI Index", {}).get("ECO_RELEASE_DT")},
        }
    finally:
        session.stop()
    if not data["cpiQuarterlyIndex"] or not data["consensusQuarterlyYoY"]:
        print("Bloomberg returned no CPI data; keeping the saved inputs.")
        return False
    raw.mkdir(parents=True, exist_ok=True)
    (raw / "bloomberg.json").write_text(json.dumps(data, indent=1), encoding="utf-8")
    print(f"  Bloomberg: {len(data['consensusQuarterlyYoY'])} quarterly CPI forecasts, "
          f"CPI index to {label(max(data['cpiQuarterlyIndex']))}")
    return True


# ---------------------------------------------------------------- build

def load_perf(raw: Path, client: dict, return_type: str = RETURN_TYPE) -> tuple[dict, list[str]]:
    df = pd.read_csv(raw / perf_file(client["entity"], return_type), low_memory=False)
    df["month"] = df["endDate"].map(month_end)
    if client.get("inception"):
        df = df[df["month"] >= client["inception"]]
    what = client["code"] + (" including franking credits" if return_type != RETURN_TYPE else "")
    warnings, out = [], {}
    for month, grp in df.groupby("month"):
        values = grp["ONE_MONTH_ROR"].dropna().round(6)
        if values.nunique() > 1:
            warnings.append(f"{what} {label(month)}: fund trees disagree; using the most common value")
        ror = float(values.mode().iloc[0]) if len(values) else None
        first = grp.iloc[0]
        agreed = grp[grp["ONE_MONTH_ROR"].round(6) == ror].iloc[0] if ror is not None else first
        out[month] = {
            "ror": ror,
            "emv": clean(first["EMV_WITH_ACCRUALS"], 2),
            "asat": str(first["ASAT"])[:10],
            "status": str(first["statusFlag"]),
            "trailing": {**{n: clean(agreed[col]) for n, col in TRAILING_COLUMNS.items()},
                         "fytd": clean(agreed["FISCAL_YTD_ROR"])},
        }
    return out, warnings


def fill_gaps(series: dict, what: str) -> tuple[list[str], str | None]:
    """Fill months missing inside a return series from the Vault's own trailing returns.

    At every month it has, the Vault also publishes 1, 3, 5, 7, 8 and 10-year and financial-year-to-date
    returns. Each fixes the compounded return over its window, so missing months inside the series can be
    solved for (least squares on log returns). They are filled only if the answer is unique and reproduces
    every trailing return used; otherwise the gaps stay and a warning is returned.
    """
    import numpy as np

    have = sorted(m for m, v in series.items() if v["ror"] is not None)
    span = month_range(have[0], have[-1]) if have else []
    missing = [m for m in span if (series.get(m) or {}).get("ror") is None]
    if not missing:
        return [], None
    pos, unknown = {m: i for i, m in enumerate(span)}, {m: k for k, m in enumerate(missing)}
    logs = [None if m in unknown else math.log1p(series[m]["ror"] / 100) for m in span]
    rows, rhs = [], []
    for m in have:
        end, trailing = pos[m], series[m]["trailing"]
        checks = [(n, trailing.get(n), n / 12) for n in TRAILING_COLUMNS]  # annualised
        checks.append(((int(m[5:7]) - 7) % 12 + 1, trailing.get("fytd"), 1))  # cumulative from July
        for n, value, years in checks:
            if value is None or end - n + 1 < 0:
                continue
            row, known = [0.0] * len(missing), 0.0
            for i in range(end - n + 1, end + 1):
                if logs[i] is None:
                    row[unknown[span[i]]] = 1.0
                else:
                    known += logs[i]
            if any(row):
                rows.append(row)
                rhs.append(years * math.log1p(value / 100) - known)
    period = f"{len(missing)} months between {label(missing[0])} and {label(missing[-1])}"
    if rows:
        a, b = np.array(rows), np.array(rhs)
        x, _, rank, _ = np.linalg.lstsq(a, b, rcond=None)
        if rank == len(missing) and float(np.max(np.abs(a @ x - b))) < 1e-6:
            for m, k in unknown.items():
                series[m] = {"ror": round(math.expm1(float(x[k])) * 100, 6), "trailing": {}, "derived": True}
            return missing, None
    return [], (f"{what}: the Vault has no monthly figure for {period}, and they could not be worked out "
                "from its trailing returns. Rolling figures that need those months are left blank.")


def load_objectives(raw: Path) -> dict:
    df = pd.read_csv(raw / "objectives.csv", low_memory=False)
    df = df[df["ObjId"].isin({c["objective_id"] for c in CLIENTS})]
    out = defaultdict(dict)
    for oid, month, value, desc in zip(df["ObjId"], df["endDate"], df["[1 Month Obj]"], df["ObjectiveDesc"]):
        out[oid][month_end(month)] = {"obj": float(value), "desc": str(desc)}
    return out


def load_legacy(path: Path):
    if not path.exists():
        return None
    d = json.loads(path.read_text(encoding="utf-8"))
    months = [s[:10] for s in d["dates"]]
    series = {code: {"actual": dict(zip(months, map(clean, v["actual"]))),
                     "objective": dict(zip(months, map(clean, v["benchmark"])))}
              for code, v in d["clients"].items()}
    return months, series


NOTES = {
    "sign": "The existing file has the sign the wrong way round.",
    "typo": "Looks like a typing slip in the existing file: one digit differs.",
    "preliminary": "The existing file has an early (preliminary) figure; the Vault has the final one.",
    "placeholder": ("The existing file carried the previous month's objective forward as a stand-in; "
                    "the Vault has the final figure."),
    "wage": ("Wage figures (WPI and AWE) arrive late and can be revised; "
             "the existing file probably used an earlier figure."),
    "vaultRepeat": ("The Vault repeats the previous month's objective here, while the existing file has a "
                    "different figure. Worth checking with the performance team."),
    "restated": ("Several clients differ in the same month, which points to a later restatement. "
                 "The Vault has the current official figure."),
    "longrun": "Differs in most months of this period. The Vault figure is the official one.",
    "small": "A small difference (under 0.01 percentage points in the month).",
    "other": "Differs from the Vault. The Vault figure is the official one.",
}
MIN_LONGRUN = 24  # unexplained differences in one client's series before they are treated as one pattern


def rolling_pa(values: list, windows: list) -> list:
    """Annualised rolling return ending at each month; windows[j] is the window length (None to skip)."""
    cum, gaps = [0.0], [0]
    for v in values:
        cum.append(cum[-1] + (math.log1p(v / 100) if v is not None else 0.0))
        gaps.append(gaps[-1] + (v is None))
    out = []
    for j, n in enumerate(windows):
        if not n or j + 1 - n < 0 or gaps[j + 1] - gaps[j + 1 - n]:
            out.append(None)
        else:
            out.append((math.exp((cum[j + 1] - cum[j + 1 - n]) * 12 / n) - 1) * 100)
    return out


def windows_for(client: dict, info: dict, months: list[str]) -> list:
    """Rolling window per month: the objective horizon, or months since inception (from 12) until it is reached."""
    horizon = (info.get("horizonYears") or 0) * 12 or None
    if not client.get("inception"):
        return [horizon] * len(months)
    start = months.index(client["inception"])
    return [None if j - start + 1 < 12 else min(horizon or 10 ** 6, j - start + 1) for j in range(len(months))]


def largest_gap(base: list, alt: list, windows: list, months: list[str], last: int | None = None):
    """Largest difference in the rolling figure (base minus alt), in % p.a., up to index `last`, and its month."""
    best = None
    pairs = zip(rolling_pa(base, windows), rolling_pa(alt, windows))
    for j, (x, y) in enumerate(pairs):
        if last is not None and j > last:
            break
        if x is not None and y is not None and (best is None or abs(x - y) > abs(best[0])):
            best = (x - y, j)
    if best is None or abs(best[0]) < 5e-5:
        return None
    return {"pa": round(best[0], 4), "month": months[best[1]]}


def reconcile(legacy, vault_series: dict, client_index: dict, months_v: list[str], windows: dict) -> dict:
    """Compare the existing dashboard's monthly figures with the Vault and explain each difference."""
    months, old = legacy
    recent, last_year = set(months[-RECENT_MONTHS:]), set(months[-12:])
    pos = {m: i for i, m in enumerate(months_v)}
    end = pos.get(months[-1])
    raw_diffs, per_client = [], {}
    for code, series in vault_series.items():
        per_client[code] = {}
        for name in ("actual", "objective"):
            existing, ours = old.get(code, {}).get(name, {}), series[name]
            overlay = list(ours)
            compared = matched = 0
            not_verifiable = [m for m, v in existing.items() if v is not None and (m not in pos or ours[pos[m]] is None)]
            new_months = [m for m in months_v if m > months[-1] and ours[pos[m]] is not None]
            for m, v in existing.items():
                w = ours[pos[m]] if m in pos else None
                if v is None or w is None:
                    continue
                compared += 1
                overlay[pos[m]] = v
                if abs(w - v) <= TOLERANCE:
                    matched += 1
                else:
                    raw_diffs.append({"client": code, "series": name, "month": m, "existing": v, "vault": w,
                                      "diff": round(w - v, 6), "kind": None})
            at_end = None
            if end is not None:
                shown = rolling_pa([existing.get(m) for m in months_v], windows[code])[end]
                official = rolling_pa(ours, windows[code])[end]
                at_end = {"existingPa": clean(shown, 4), "vaultPa": clean(official, 4)}
            per_client[code][name] = {
                "compared": compared, "matched": matched,
                "notVerifiable": {"count": len(not_verifiable), "from": min(not_verifiable, default=None),
                                  "to": max(not_verifiable, default=None)},
                "newInVault": {"count": len(new_months), "from": min(new_months, default=None),
                               "to": max(new_months, default=None)},
                "atBaselineEnd": at_end,
                "rollingEffect": largest_gap(ours, overlay, windows[code], months_v, end),
            }

    def previous(values: dict | list, month: str, legacy_months=False):
        if legacy_months:
            i = months.index(month)
            return values.get(months[i - 1]) if i else None
        j = pos[month]
        return values[j - 1] if j else None

    for d in raw_diffs:
        code, month, e, v, diff = d["client"], d["month"], d["existing"], d["vault"], d["diff"]
        idx = client_index.get(code)
        if d["series"] == "actual":
            digits = f"{abs(diff):.6f}".replace(".", "").strip("0")
            if e * v < 0 and abs(v) >= 0.01 and abs(abs(e) - abs(v)) < 0.001:
                d["kind"] = "sign"
            elif len(digits) == 1 and abs(diff) < 0.1:
                d["kind"] = "typo"
            elif month in recent:
                d["kind"] = "preliminary"
            continue
        prev_e = previous(old[code]["objective"], month, legacy_months=True)
        prev_v = previous(vault_series[code]["objective"], month)
        if month in recent and idx == "CPI" and prev_e is not None and abs(e - prev_e) < 0.01 and abs(diff) >= 0.05:
            d["kind"] = "placeholder"
        elif idx in ("WPI", "AWE") and month in last_year:
            d["kind"] = "wage"
        elif prev_v is not None and prev_e is not None and abs(v - prev_v) < 1e-6 and abs(prev_e - prev_v) <= TOLERANCE:
            d["kind"] = "vaultRepeat"

    same_month = defaultdict(int)
    for d in raw_diffs:
        if d["kind"] is None:
            same_month[(d["series"], d["month"])] += 1
    for d in raw_diffs:
        if d["kind"] is None and same_month[(d["series"], d["month"])] >= 4:
            d["kind"] = "restated"
    per_series = defaultdict(int)
    for d in raw_diffs:
        if d["kind"] is None:
            per_series[(d["client"], d["series"])] += 1
    for d in raw_diffs:
        if d["kind"] is None:
            if per_series[(d["client"], d["series"])] >= MIN_LONGRUN:
                d["kind"] = "longrun"
            else:
                d["kind"] = "small" if abs(d["diff"]) < 0.01 else "other"

    order, codes = list(NOTES), [c["code"] for c in CLIENTS]
    groups = defaultdict(list)
    for d in raw_diffs:
        groups[(d["kind"], d["series"], d["client"] if d["kind"] == "longrun" else "")].append(d)
    findings = []
    for (kind, series, _), items in sorted(groups.items(), key=lambda kv: (order.index(kv[0][0]), kv[0][1], kv[0][2])):
        effect = None
        by_series = defaultdict(list)
        for i in items:
            by_series[i["client"]].append(i)
        for code, its in by_series.items():
            base = vault_series[code][series]
            alt = list(base)
            for i in its:
                alt[pos[i["month"]]] = i["existing"]
            gap = largest_gap(base, alt, windows[code], months_v, end)
            if gap and (effect is None or abs(gap["pa"]) > abs(effect["pa"])):
                effect = {**gap, "client": code}
        findings.append({
            "kind": kind, "series": series, "note": finding_note(kind, items, vault_series, pos),
            "count": len(items), "clients": sorted({i["client"] for i in items}, key=codes.index),
            "from": min(i["month"] for i in items), "to": max(i["month"] for i in items),
            "largest": max(abs(i["diff"]) for i in items), "effect": effect,
            "items": [{k: i[k] for k in ("client", "month", "existing", "vault", "diff")} for i in items],
        })
    return {
        "baseline": "client_data.json (existing dashboard)",
        "baselineFrom": months[0], "baselineTo": months[-1], "tolerance": TOLERANCE,
        "clients": per_client, "findings": findings,
    }


def finding_note(kind: str, items: list, vault_series: dict, pos: dict) -> str:
    if kind == "longrun":
        quarters = defaultdict(list)
        for i in items:
            quarters[quarter_end(i["month"])].append(i["diff"])
        means = [sum(v) / len(v) for v in quarters.values()]
        centre = sum(means) / len(means)
        spread = math.sqrt(sum((m - centre) ** 2 for m in means) / len(means))
        within = sum(max(v) - min(v) for v in quarters.values()) / len(quarters)
        span = len(month_range(min(i["month"] for i in items), max(i["month"] for i in items)))
        text = f"Differs in {len(items)} of the {span} months in this period"
        if len(quarters) >= 4 and within < 0.25 * spread:
            text += (", by amounts that hold steady within each quarter and change between quarters. That is the "
                     "pattern you would expect if the existing file used a different quarterly inflation series")
        return text + ". The Vault figure is the official one."
    if kind == "vaultRepeat":
        def between(i):
            series = vault_series[i["client"]]["objective"]
            j = pos[i["month"]]
            if j + 1 >= len(series) or series[j + 1] is None:
                return False
            lo, hi = sorted((series[j - 1], series[j + 1]))
            return lo <= i["existing"] <= hi
        if all(between(i) for i in items):
            return ("The Vault repeats the previous month's objective here. The existing file's figure sits between "
                    "the months either side, so the Vault value may be stale. Worth checking with the performance team.")
    return NOTES[kind]


def provisional_checks(clients_out: list, months: list[str], bbg) -> None:
    """Flag a latest-month CPI objective that does not use the published monthly CPI."""
    amcpi = (bbg or {}).get("cpiMonthlyIndex") or {}
    pulled = ((bbg or {}).get("pulledAt") or "")[:10]
    i = len(months) - 1
    latest = months[i]

    def published(month):
        a, b = amcpi.get(month), amcpi.get(add_months(month, -1))
        return (a / b - 1) * 100 if a and b else None

    national = []
    for c in clients_out:
        o, objective = c["objectiveInfo"], c["objective"]
        if (o["index"] != "CPI" or o["spread"] is None or "melb" in o["text"].lower()
                or objective[i] is None or objective[i - 1] is None):
            continue
        spread_m = ((1 + o["spread"] / 100) ** (1 / 12) - 1) * 100
        implied, implied_prev = objective[i] - spread_m, objective[i - 1] - spread_m
        pub, pub_prev = published(latest), published(months[i - 1])
        if pub is None:
            c["provisional"] = {"month": latest, "status": "unchecked", "quantified": False,
                                "note": f"Not checked: the saved Bloomberg inputs (pulled {pulled or 'never'}) "
                                        f"have no monthly CPI for {label(latest)}."}
            national.append("unchecked")
            continue
        if pub_prev is not None and abs(implied_prev - pub_prev) < 0.02 and abs(implied - pub) > 0.02:
            n = c["window"]
            adjusted = list(objective)
            adjusted[i] = objective[i] - implied + pub
            effect = annualise(adjusted[i - n + 1:i + 1]) - annualise(objective[i - n + 1:i + 1])
            c["provisional"] = {
                "month": latest, "status": "provisional", "quantified": True,
                "impliedInflation": round(implied, 4), "publishedInflation": round(pub, 4),
                "effectPa": round(effect, 4),
                "note": (f"The Vault's {label(latest)} objective assumes CPI rose {implied:.2f}% in the month; "
                         f"the ABS has since published {pub:.2f}%."),
            }
            national.append("provisional")
    for c in clients_out:
        o = c["objectiveInfo"]
        if o["index"] == "CPI" and "melb" in o["text"].lower() and "provisional" in national:
            c["provisional"] = {"month": latest, "status": "provisional", "quantified": False,
                                "note": (f"Uses Melbourne CPI from the same ABS release, so the {label(latest)} "
                                         "objective is likely provisional too. Melbourne CPI is not in the "
                                         "Bloomberg inputs, so the effect is not estimated.")}


def forecast_defaults(bbg, latest: str) -> dict:
    first_month = add_months(latest, 1)
    q_ends = [add_months(quarter_end(first_month), 3 * k) for k in range(INPUT_QUARTERS)]
    lt_cpi, lt_source = TEAM_CPI_LT, "Previous team assumption (19 May 2026 workbook)"
    presets = [{"label": "Previous team assumption (May 2026)", "cpi": TEAM_CPI_LT}]
    if bbg:
        annual = bbg.get("consensusAnnual") or {}
        if annual:
            year = max(annual)
            lt_cpi = float(annual[year]["value"])
            lt_source = f"Bloomberg consensus for calendar {year} ({annual[year]['ticker'].replace(' Index', '')})"
            presets.insert(0, {"label": f"Bloomberg consensus for {year}", "cpi": lt_cpi})
        be = (bbg.get("breakeven10y") or {}).get("value")
        if be is not None:
            presets.append({"label": "10-year breakeven inflation (ADGGBE10)", "cpi": float(be)})
    presets.append({"label": "RBA target midpoint", "cpi": 2.5})
    lt_q = ((1 + lt_cpi / 100) ** 0.25 - 1) * 100

    index = dict(sorted(((bbg or {}).get("cpiQuarterlyIndex") or {}).items()))
    consensus = (bbg or {}).get("consensusQuarterlyYoY") or {}
    sources = {}
    if index:
        q = add_months(max(index), 3)
        while q <= q_ends[-1]:
            year_ago, prev = add_months(q, -12), add_months(q, -3)
            if q in consensus and year_ago in index:
                index[q] = index[year_ago] * (1 + consensus[q]["value"] / 100)
                sources[q] = (f"Bloomberg consensus {consensus[q]['value']:g}% year on year "
                              f"({consensus[q]['ticker'].replace(' Index', '')}, {consensus[q]['updated']})")
            else:
                index[q] = index[prev] * (1 + lt_q / 100)
                sources[q] = "No consensus available: long-term rate"
            q = add_months(q, 3)
    quarters = []
    for q in q_ends:
        prev = add_months(q, -3)
        if q in index and prev in index:
            cpi, source = (index[q] / index[prev] - 1) * 100, sources.get(q, "Published ABS CPI")
        else:
            cpi, source = lt_q, "No Bloomberg inputs saved: long-term rate"
        months_in_q = [m for m in (add_months(q, -2), add_months(q, -1), q) if m >= first_month]
        quarters.append({"end": q, "label": quarter_label(q), "months": months_in_q,
                         "cpi": round(cpi, 4), "wpi": round(cpi + WPI_MARGIN_Q, 4),
                         "awe": round(cpi + AWE_MARGIN_Q, 4), "actual": TEAM_RETURN_Q, "cpiSource": source})
    wpi = (bbg or {}).get("wpiAnnualGrowth") or {}
    return {
        "firstMonth": first_month, "years": FORECAST_YEARS, "quarters": quarters,
        "longTerm": {"cpi": round(lt_cpi, 4), "wpi": round(lt_cpi + WPI_MARGIN_LT, 4),
                     "awe": round(lt_cpi + AWE_MARGIN_LT, 4), "actual": TEAM_RETURN_LT},
        "longTermCpiSource": lt_source, "presets": presets,
        "margins": {"wpiQ": WPI_MARGIN_Q, "aweQ": AWE_MARGIN_Q, "wpiLT": WPI_MARGIN_LT, "aweLT": AWE_MARGIN_LT},
        "bloombergPulledAt": (bbg or {}).get("pulledAt"),
        "context": {
            "breakeven10y": (bbg or {}).get("breakeven10y"),
            "latestWpiGrowth": {"date": max(wpi), "value": wpi[max(wpi)]} if wpi else None,
            "nextCpiRelease": (bbg or {}).get("nextCpiRelease"),
        },
    }


def build(raw: Path, out: Path, legacy_path: Path) -> dict:
    for needed in [f"perf_{c['entity']}.csv" for c in CLIENTS] + ["objectives.csv", "simco.csv"]:
        if not (raw / needed).exists():
            raise SystemExit(f"Missing {raw / needed}. Run without --offline first to pull from the Vault.")
    manifest_path, bbg_path = raw / "manifest.json", raw / "bloomberg.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}
    bbg = json.loads(bbg_path.read_text(encoding="utf-8")) if bbg_path.exists() else None
    objectives = load_objectives(raw)
    perf, franking, warnings = {}, {}, []
    for c in CLIENTS:
        perf[c["code"]], w = load_perf(raw, c)
        warnings += w
        if not c.get("franking"):
            continue
        if not (raw / perf_file(c["entity"], FRANKING_RETURN_TYPE)).exists():
            warnings.append(f"{c['code']}: no returns including franking credits are saved on this computer, so "
                            "only returns excluding franking are shown. Run without --offline to pull them.")
            continue
        series, w = load_perf(raw, c, FRANKING_RETURN_TYPE)
        derived, problem = fill_gaps(series, f"{c['code']} including franking credits")
        warnings += w + ([problem] if problem else [])
        franking[c["code"]] = (series, derived)
    latest = min(max(p) for p in perf.values())
    first = min(min(min(p) for p in perf.values()), min(min(objectives[c["objective_id"]]) for c in CLIENTS))
    months = month_range(first, latest)
    latest_i = len(months) - 1

    simco = pd.read_csv(raw / "simco.csv")
    simco = simco[simco["ClientId"].isin({c["entity"] for c in CLIENTS})]
    clients_out, vault_series, client_index, windows = [], {}, {}, {}
    for c in CLIENTS:
        p, o = perf[c["code"]], objectives[c["objective_id"]]
        actual = [p.get(m, {}).get("ror") for m in months]
        objective = [o.get(m, {}).get("obj") for m in months]
        fum = [None if p.get(m, {}).get("emv") is None else round(p[m]["emv"] / 1e6, 2) for m in months]
        desc_month = max(m for m in o if m <= latest)
        info = parse_objective(o[desc_month]["desc"])
        history, prev = [], None
        for m in sorted(o):
            if m > latest:
                break
            if o[m]["desc"] != prev:
                history.append({"from": m, "to": m, "text": o[m]["desc"]})
                prev = o[m]["desc"]
            else:
                history[-1]["to"] = m
        windows[c["code"]] = windows_for(c, info, months)
        n = windows[c["code"]][latest_i]
        srow = simco[simco["ClientId"] == c["entity"]]
        official = None
        if not srow.empty:
            s = srow.iloc[0]
            official = {"date": month_end(s["Date"]), "returnPa": clean(s["Annualized SPAR Return"]),
                        "objectivePa": clean(s["Benchmark Annualized SPAR Return"]),
                        "excess": clean(s["Excess Return"]), "objectiveRate": clean(s["Objective Rate"]),
                        "inflationRate": clean(s["Inflation Rate"]), "text": str(s["Objective Desc"])}
        actual, objective = [clean(v) for v in actual], [clean(v) for v in objective]
        actual_fr, fr = None, None
        if c["code"] in franking:
            series, derived = franking[c["code"]]
            actual_fr = [clean((series.get(m) or {}).get("ror")) for m in months]
            starts = [m for m in months if (series.get(m) or {}).get("ror") is not None]
            row = series.get(latest) or {}
            published = (row.get("trailing") or {}).get(n)
            fr = {
                "fromMonth": starts[0] if starts else None,
                "derivedMonths": derived,
                # The Vault's own trailing figure for the objective's horizon, as the team reports it.
                "official": {"date": latest, "months": n, "returnPa": published} if published is not None else None,
                "computed": {"date": latest, "months": n,
                             "returnPa": clean(annualise(actual_fr[latest_i - n + 1:latest_i + 1]))},
            }
            if not starts or starts[-1] < latest:
                warnings.append(f"{c['code']}: the Vault has no return including franking credits for "
                                f"{label(latest)} yet.")
        clients_out.append({
            "code": c["code"], "entity": c["entity"], "objectiveId": c["objective_id"],
            "inception": c.get("inception"),
            "objectiveInfo": {**info, "history": history},
            "window": n, "sinceInception": bool(c.get("inception")) and n < (info["horizonYears"] or 0) * 12,
            "actual": actual, "objective": objective, "fum": fum,
            "actualFranking": actual_fr, "franking": fr,
            "asAt": p[latest]["asat"], "status": p[latest]["status"],
            "official": official,
            "computed": {"date": latest, "months": n,
                         "returnPa": clean(annualise(actual[latest_i - n + 1:latest_i + 1])),
                         "objectivePa": clean(annualise(objective[latest_i - n + 1:latest_i + 1]))},
            "provisional": None,
        })
        vault_series[c["code"]] = {"actual": actual, "objective": objective}
        client_index[c["code"]] = info["index"]

    provisional_checks(clients_out, months, bbg)
    legacy = load_legacy(legacy_path)
    asats = sorted({c["asAt"] for c in clients_out})
    data = {
        "schema": 2,
        "generatedAt": dt.datetime.now().isoformat(timespec="seconds"),
        "vaultPulledAt": manifest.get("pulledAt"),
        "latestMonth": latest,
        "vaultAsAt": {"from": asats[0], "to": asats[-1]},
        "months": months,
        "clients": clients_out,
        "reconciliation": reconcile(legacy, vault_series, client_index, months, windows) if legacy else None,
        "forecast": forecast_defaults(bbg, latest),
        "warnings": warnings,
        "sources": {
            "returns": "BNY Data Vault, SSC_PERFORMANCE_VDM, return type 505 (Net of fees 2), monthly",
            "returnsFranking": ("BNY Data Vault, SSC_PERFORMANCE_VDM, return type 509 (Net of fees 4), which adds "
                                "franking credits, monthly; ESS funds only"),
            "objectives": "BNY Data Vault, SSC_Client_Objective_VDM (1 Month Obj)",
            "official": "BNY Data Vault, SIMCO_PERFORMANCE_OBJECTIVE_VDM",
            "fum": "BNY Data Vault, closing market value with accruals (EMV_WITH_ACCRUALS)",
            "inflation": "Bloomberg: ECPIAU consensus, AUCPI, AMCPI, AUWCBY, ADGGBE10",
        },
    }
    out.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, allow_nan=False, separators=(",", ":"))
    (out / "vault_data.json").write_text(text, encoding="utf-8")
    (out / "vault_data.js").write_text(
        "// Generated by refresh_vault_data.py. Official figures, internal use only. Do not commit.\n"
        f"window.VAULT_DATA = {text};\n", encoding="utf-8")
    write_workbook(out / "Vault returns check.xlsx", data)
    return data


def write_workbook(path: Path, data: dict) -> None:
    months, clients = data["months"], data["clients"]
    with_franking = [c for c in clients if c.get("franking")]
    derived = "; ".join(f"{c['code']}: {len(c['franking']['derivedMonths'])} months "
                        f"({', '.join(label(m) for m in c['franking']['derivedMonths'])})"
                        for c in with_franking if c["franking"]["derivedMonths"]) or "None"
    readme = pd.DataFrame({"Item": [
        "Latest month", "Vault as at", "Vault pulled", "Bloomberg pulled", "Built", "Returns",
        "Returns including franking credits", "Months worked out from the Vault's trailing returns", "Objectives",
        "Official results", "Market value", "Note"], "Value": [
        data["latestMonth"], f"{data['vaultAsAt']['from']} to {data['vaultAsAt']['to']}", data["vaultPulledAt"],
        data["forecast"]["bloombergPulledAt"], data["generatedAt"], data["sources"]["returns"],
        data["sources"]["returnsFranking"], derived,
        data["sources"]["objectives"], data["sources"]["official"], data["sources"]["fum"],
        "Official VFMC client figures and Bloomberg-derived values. Internal use only."]})
    official = pd.DataFrame([{
        "Client": c["code"], "Objective": c["objectiveInfo"]["text"], "Months in window": c["window"],
        "Official return % p.a.": (c["official"] or {}).get("returnPa"),
        "Official objective % p.a.": (c["official"] or {}).get("objectivePa"),
        "Official excess % p.a.": (c["official"] or {}).get("excess"),
        "Recomputed return % p.a.": c["computed"]["returnPa"],
        "Recomputed objective % p.a.": c["computed"]["objectivePa"],
        "Vault return incl. franking % p.a.": ((c.get("franking") or {}).get("official") or {}).get("returnPa"),
        "Recomputed return incl. franking % p.a.": ((c.get("franking") or {}).get("computed") or {}).get("returnPa"),
        "FUM $m": c["fum"][-1], "Vault as at": c["asAt"],
        "Latest month's objective": (c["provisional"] or {}).get("note", "Final"),
    } for c in clients])
    recon = data["reconciliation"] or {}
    findings = pd.DataFrame([{
        "What": f["kind"], "Series": f["series"], "Clients": ", ".join(f["clients"]), "From": f["from"],
        "To": f["to"], "Months": f["count"], "Largest difference": f["largest"],
        "Largest effect on rolling figure % p.a.": (f["effect"] or {}).get("pa"),
        "Effect client": (f["effect"] or {}).get("client"), "Effect month": (f["effect"] or {}).get("month"),
        "Explanation": f["note"],
    } for f in recon.get("findings", [])])
    summary = pd.DataFrame([{
        "Client": code, "Series": name, "Months compared": s["compared"], "Months matching": s["matched"],
        "Months only in existing file": s["notVerifiable"]["count"],
        "New months in Vault": s["newInVault"]["count"],
        "Existing dashboard % p.a. (baseline end)": (s.get("atBaselineEnd") or {}).get("existingPa"),
        "Vault % p.a. (baseline end)": (s.get("atBaselineEnd") or {}).get("vaultPa"),
        "Largest effect % p.a.": (s["rollingEffect"] or {}).get("pa"),
        "Effect month": (s["rollingEffect"] or {}).get("month"),
    } for code, series in recon.get("clients", {}).items() for name, s in series.items()])
    diffs = pd.DataFrame([{
        "Client": i["client"], "Series": f["series"], "Month": i["month"], "Existing dashboard": i["existing"],
        "Data Vault": i["vault"], "Difference (Vault minus existing)": i["diff"], "Explanation": f["note"],
    } for f in recon.get("findings", []) for i in f["items"]],
        columns=["Client", "Series", "Month", "Existing dashboard", "Data Vault",
                 "Difference (Vault minus existing)", "Explanation"])
    forecast = pd.DataFrame([{"Quarter": x["label"], "CPI %": x["cpi"], "WPI %": x["wpi"], "AWE %": x["awe"],
                              "Portfolio return %": x["actual"], "CPI source": x["cpiSource"]}
                             for x in data["forecast"]["quarters"]])
    with pd.ExcelWriter(path, engine="openpyxl") as xl:
        readme.to_excel(xl, sheet_name="Read me", index=False)
        official.to_excel(xl, sheet_name="Official figures", index=False)
        summary.to_excel(xl, sheet_name="Check by client", index=False)
        findings.to_excel(xl, sheet_name="Check findings", index=False)
        diffs.to_excel(xl, sheet_name="Check detail", index=False)
        for name, key in (("Monthly returns", "actual"), ("Monthly objectives", "objective"), ("FUM $m", "fum")):
            pd.DataFrame({"Month": months, **{c["code"]: c[key] for c in clients}}).to_excel(
                xl, sheet_name=name, index=False)
        if with_franking:
            sheet = {"Month": months}
            for c in with_franking:
                worked_out = set(c["franking"]["derivedMonths"])
                sheet[c["code"]] = c["actualFranking"]
                sheet[f"{c['code']} source"] = [
                    "Worked out from the Vault's trailing returns" if m in worked_out
                    else ("Vault" if v is not None else "") for m, v in zip(months, c["actualFranking"])]
            pd.DataFrame(sheet).to_excel(xl, sheet_name="Monthly returns incl. franking", index=False)
        forecast.to_excel(xl, sheet_name="Forecast inputs", index=False)
        for ws in xl.book.worksheets:
            for col in ws.columns:
                width = max(len(str(cell.value or "")) for cell in col[:60])
                ws.column_dimensions[col[0].column_letter].width = min(max(10, width + 2), 70)


def fmt(value) -> str:
    return "   n/a" if value is None else f"{value:7.3f}"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--bloomberg", action="store_true", help="refresh inflation inputs from the Bloomberg Terminal")
    ap.add_argument("--offline", action="store_true", help="rebuild from saved raw data without connecting")
    ap.add_argument("--to-month", help="last month to request (YYYY-MM-DD); default: last month end")
    ap.add_argument("--raw-dir", type=Path, default=RAW_DIR, help=argparse.SUPPRESS)
    ap.add_argument("--legacy", type=Path, default=LEGACY_FILE, help=argparse.SUPPRESS)
    args = ap.parse_args()
    to_month = month_end(args.to_month) if args.to_month else add_months(month_end(dt.date.today()), -1)
    if not args.offline:
        pull_vault(args.raw_dir, to_month)
    if args.bloomberg:
        pull_bloomberg(args.raw_dir)
    data = build(args.raw_dir, DATA_DIR, args.legacy)
    print(f"\nBuilt data to {label(data['latestMonth'])} for {len(data['clients'])} clients.")
    for c in data["clients"]:
        off = c["official"] or {}
        print(f"  {c['code']:<6} official return {fmt(off.get('returnPa'))} objective {fmt(off.get('objectivePa'))}"
              f"   recomputed {fmt(c['computed']['returnPa'])} {fmt(c['computed']['objectivePa'])}")
        if c.get("franking"):
            fr = c["franking"]
            worked_out = len(fr["derivedMonths"])
            print(f"  {'':<6} incl. franking  {fmt((fr['official'] or {}).get('returnPa'))}{'':<18}"
                  f"   recomputed {fmt(fr['computed']['returnPa'])}"
                  + (f"   ({worked_out} months worked out from the Vault's trailing returns)" if worked_out else ""))
    if data["reconciliation"]:
        findings = data["reconciliation"]["findings"]
        print(f"  Data check: {sum(f['count'] for f in findings)} monthly differences from the existing "
              f"dashboard's data, in {len(findings)} groups (details in the Excel file):")
        for f in findings:
            period = label(f["from"]) if f["from"] == f["to"] else f"{label(f['from'])} to {label(f['to'])}"
            print(f"    {f['kind']:<12} {f['series']:<9} {period:<21} {f['count']:>4} months  "
                  f"{', '.join(f['clients'])}")
    for w in data["warnings"]:
        print(f"  Warning: {w}")
    print(f"Wrote {DATA_DIR / 'vault_data.js'} and {DATA_DIR / 'Vault returns check.xlsx'}.")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(1)
