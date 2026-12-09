"""Manager concentration for the MCRF tabs (the Manager Concentration Risk Framework): what each external manager
runs for the whole of VFMC (FCIM, VIF and the pooled funds), asset class by asset class, with the exposure VFMC has
to each manager's group through the securities and deposits it holds with it and the derivatives it trades with it;
and each internal team's active risk.

Where the figures come from
  Total VFMC tree   fund tree 153207, Net of fees 2: every FCIM, VIF and pooled-fund holding, summed across the
                    clients, down to the VFMC trusts. Each month's closing value (EMV) is its exposure at the month's
                    end. Fund tree 153204 gives each client's share.
  Trust trees       the VFMC trusts, looked through to the managers inside as the Managers tab does, split by the
                    values the managers open the next month with (or, for the latest month, their opening values
                    grown by their returns).
  Positions         IBOR_POSITION_ONLY_VDM on each month's last business day: every security, deposit and derivative
                    VFMC holds directly, by issuer. Units in funds are left out: the trees count them.
  Issuers           ISSUER_VDM: each issuer's group (its ultimate listed parent), which also names the bank behind
                    each derivative counterparty code.
  DIM_ENTITY        names, managers, internal or external, investment style and property sector.

Where a node of the total tree is not the sum of its children (an overlay wrapper worth nothing, or a class
before futures that holds less than its trust), the gap is "Futures and overlays", so every class and the total
tie to the tree exactly.

Manager groups come from data/manager_groups.json and the framework's parameters, scores, classifications and
internal teams from data/mcrf_config.json; neither is ever committed (the templates beside this file show their
shape). Without the configuration the data is still built, and the tabs say what is missing.
"""
from __future__ import annotations

import datetime as dt
import json
import re
import time
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd

import fcim_assess as fas
import fcim_attrib as fa
import fcim_managers as fm
import fcim_shared
import fcim_vault as fv
from fcim_vault import label

DA_TREE, CLIENT_TREE = "153207", "153204"
ROOT = "DA"
TREES_FROM = "2024-07-31"  # the total tree starts in January 2025; the client tree a little earlier
TREE_FILE, ENTITY_FILE, POS_FILE, ISSUER_FILE = ("mcrf_trees.csv", "mcrf_entities.csv", "mcrf_positions.csv",
                                                 "mcrf_issuers.csv")
FILES = (TREE_FILE, ENTITY_FILE, POS_FILE, ISSUER_FILE)
CONFIG_FILE, GROUPS_FILE = "mcrf_config.json", "manager_groups.json"
TREE_COLUMNS = ["entityId", "entityName", "endDate", "FUND_TREE_ID", "LEVEL_NUMBER", "SEQUENCE_NUM", "NODE_ID",
                "PARENT_NODE_ID", "BMV_WITH_ACCRUALS", "EMV_WITH_ACCRUALS", "ONE_MONTH_ROR"]
EXTRA_ENTITY = ["Investment Style", "Property Sector", "StrategyDesc", "Model Portfolio Owner"]
POS_KEEP = ["SECURITY_TYPE", "ISSUER_ID", "ISSUE_NAME", "MARKET_VALUE", "EFF_EXP_VALUE_BASE",
            "IRMP - AssetClassDescription"]
# The same positions security by security, for the drill-down into what a group's companies issue and the derivatives
# traded with them, kept for the latest few month-ends pulled.
SEC_FILE = "mcrf_securities.csv"
SEC_KEEP = ["ENTITY_ID", "ISSUER_ID", "SECURITY_TYPE", "ISSUE_NAME", "ISSUE_DESCRIPTION", "PRIMARY_ASSET_ID", "ISIN",
            "TICKER", "SEDOL", "LOCAL_CURRENCY", "MAT_DATE", "COUNTRY_OF_RISK_DESCRIPTION", "GICS_SECTOR_DESCRIPTION",
            "IRMP - AssetClassDescription", "IRMP - SubAssetClassDescription", "MARKET_VALUE", "EFF_EXP_VALUE_BASE"]
SEC_MONTHS = 3
PORTFOLIO_FILE = "mcrf_portfolios.csv"  # the names of the portfolios those positions sit in
DETAIL_ROWS = 150  # rows kept for each group, month and side (what it issues; derivatives), largest first
HELD_NAMES = 40  # portfolios named for each row, most held first
ISSUER_COLUMNS = ["issuerId", "issuerName", "IssuerGroup", "IssuerGroupName", "isCounterparty"]
# Clients in the client tree: the FCIM clients, VIF and the pooled funds.
CLIENTS = {"VWCAA": "FCIM", "TACAA": "FCIM", "DBCAA": "FCIM", "SFCAA": "FCIM", "VMCAA": "FCIM", "FFTLTCA": "VIF",
           "MLCAA": "Pooled funds"}
# Classes the total tree has beyond FCIM's: the pooled funds' own.
EXTRA_CLASSES = [("AC", "Australian credit", "DACRAU"), ("EI", "Enhanced income", "DAEI")]
WRAPPER = 1e6  # dollars: a node worth less than this whose children are worth more is an overlay that nets out
MONEY = 1.0  # dollars: gaps smaller than this are rounding

# Position types, by what they are to the issuer's group.
SECURITIES = {"LISTED EQ", "UNLIST EQ", "FIXED RATE", "FLOAT RATE", "ABS", "ILB", "DISCOUNT", "LOANS", "EQ WARRANT",
              "RIGHT"}
ILLIQUID_SECURITIES = {"UNLIST EQ", "LOANS"}
# Securities that are cash whatever sleeve holds them: bank bills, certificates of deposit and other discount securities.
# Without cash leaves these out with deposits; a bank's floating-rate notes count, even held in a cash sleeve.
CASH_SECURITIES = {"DISCOUNT"}
CASH = {"DEPOSITS", "CALL", "CASHBUCKET"}
DERIVATIVES = {"FX FORWARD", "SWAP OIS", "SWAP IRATE", "SWAPINFL", "SWAP TRS", "SWAP CRCCY", "SWAPTION", "CDS",
               "EQUITY OPT", "FIXINT OPT", "EQUITY FUT", "IRFUT", "FIXINT FUT", "IRF"}
TWO_LEGS = {"FX FORWARD", "SWAP OIS", "SWAP IRATE", "SWAPINFL", "SWAP TRS", "SWAP CRCCY"}
SKIPPED = {"UNIT TRUST", "CAPITAL", "SECLENDING"}  # fund units (in the trees), commitments, lending collateral
COLLATERAL, MARGIN = r"^VCL\b", r"^(VMC|VCH)\b"  # counterparty codes: collateral accounts, futures and clearing margin
IRMP_CLASS = {"australian equities": "AE", "international equities": "IE", "au bonds": "AB", "us bonds": "UB",
              "inflation linked bonds": "IB", "diversified fixed interest": "AB", "cash": "CH", "property": "PT",
              "infrastructure": "IN", "private credit": "PC", "hedge funds": "HF", "australian credit": "AC",
              "enhanced income": "EI"}

# Inferred classification for the asset-class limits (data/mcrf_config.json can override any line's).
COINVEST = r"co-?invest|single asset"
SECTOR_WORDS = (r"retail|office|industrial|logistic|storage|\bdebt\b|\bloans?\b|\bcredit\b|residential|housing|"
                r"shopping|town cent|hardware|data cent|renewable|transition fund|digital|transport|airport|energy")
SECTOR_PROPERTY = {"RETAIL - DISCRETIONARY", "RETAIL - DEFENSIVE", "OFFICE", "INDUSTRIAL", "PROPERTY DEBT"}
RULES = {"AE": ("passive", "active"), "IE": ("passive", "active"), "IN": ("diversified", "sector", "coinvest"),
         "PT": ("diversified", "sector", "coinvest"), "HF": ("fof", "individual"), "PC": ("fof", "individual"),
         "AB": ("fund",), "UB": ("fund",), "IB": ("fund",), "ED": ("fund",)}
LIQUID_CLASSES = {"AE", "IE", "AB", "UB", "IB", "ED", "AC", "CH", "OV", "EI"}
TE_LOOK, VAR_LOOK = 60, 240  # months
TE_NEED, VAR_NEED = 12, 24  # months a figure needs


# ---------------------------------------------------------------------------------------------------------------
# Pulling

def tree_sql(start: str, end: str) -> str:
    cols = ", ".join(f'"{c}"' for c in TREE_COLUMNS)
    return (f"SELECT {cols} FROM SSC_PERFORMANCE_VDM(fromeffectivedate='{start}', toeffectivedate='{end}', "
            f"FUND_TREE_ID=['{DA_TREE}', '{CLIENT_TREE}'], perfFreqCode='M', RETURN_TYPE_CODE='{fm.BASIS}')")


def position_sql(day: str) -> str:
    return f"SELECT * FROM IBOR_POSITION_ONLY_VDM(fromEFFECTIVE_DATE='{day}', toEFFECTIVE_DATE='{day}')"


def issuer_sql(day: str) -> str:
    return f"SELECT * FROM ISSUER_VDM(effectiveDate=['{day}'])"


def business_day(month: str) -> dt.date:
    """The last weekday of a month (YYYY-MM)."""
    d = (pd.Timestamp(month + "-01") + pd.offsets.MonthEnd(0)).date()
    while d.weekday() >= 5:
        d -= dt.timedelta(days=1)
    return d


def _back(d: dt.date) -> dt.date:
    d -= dt.timedelta(days=1)
    while d.weekday() >= 5:
        d -= dt.timedelta(days=1)
    return d


def _positions(df: pd.DataFrame, day: str, month: str) -> pd.DataFrame:
    """One day's positions summed by issuer, type and asset class, units in funds left out."""
    df = df[[c for c in POS_KEEP if c in df.columns]].copy()
    df = df[~df["SECURITY_TYPE"].isin(SKIPPED)]
    for c in ("MARKET_VALUE", "EFF_EXP_VALUE_BASE"):
        df[c] = pd.to_numeric(df[c], errors="coerce").fillna(0.0)
    df["ISSUER_ID"] = df["ISSUER_ID"].fillna("").astype(str)
    df["cls"] = df["IRMP - AssetClassDescription"].fillna("").astype(str)
    df["gross"] = df["EFF_EXP_VALUE_BASE"].abs()
    df = df.sort_values("MARKET_VALUE", key=np.abs, ascending=False)
    g = df.groupby(["ISSUER_ID", "SECURITY_TYPE", "cls"], sort=False).agg(
        mv=("MARKET_VALUE", "sum"), eff=("EFF_EXP_VALUE_BASE", "sum"), gross=("gross", "sum"),
        n=("MARKET_VALUE", "size"), name=("ISSUE_NAME", "first")).reset_index()
    return g.assign(date=day, month=month)


def _securities(df: pd.DataFrame, day: str, month: str) -> pd.DataFrame:
    """One day's positions, one row a position (units in funds, commitments and lending collateral left out), with
    what the drill-down shows of each."""
    d = df[[c for c in SEC_KEEP if c in df.columns]].copy()
    d = d[~d["SECURITY_TYPE"].isin(SKIPPED)]
    for c in ("MARKET_VALUE", "EFF_EXP_VALUE_BASE"):
        d[c] = pd.to_numeric(d[c], errors="coerce").fillna(0.0)
    return d.assign(date=day, month=month)


def _portfolio_names(raw: Path) -> dict:
    path = raw / PORTFOLIO_FILE
    if not path.exists():
        return {}
    d = pd.read_csv(path, low_memory=False, dtype=str).fillna("")
    return {r["EntityId"]: {"name": r.get("EntityLongName") or r.get("EntityName") or r["EntityId"]}
            for r in d.to_dict("records")}


def _read_securities(raw: Path) -> pd.DataFrame:
    path = raw / SEC_FILE
    if not path.exists():
        return pd.DataFrame(columns=SEC_KEEP + ["date", "month"])
    d = pd.read_csv(path, low_memory=False,
                    dtype={c: str for c in SEC_KEEP if c not in ("MARKET_VALUE", "EFF_EXP_VALUE_BASE")})
    for c in ("MARKET_VALUE", "EFF_EXP_VALUE_BASE"):
        d[c] = pd.to_numeric(d[c], errors="coerce").fillna(0.0)
    return d


def pull(vault, raw: Path, to_month: str) -> list[dict]:
    """The total VFMC and client trees, their entities, each month-end's positions (only months not pulled
    before) and the issuers, for the MCRF tabs."""
    out = []
    parts, secs, sqls = [], 0.0, []
    for s, e in fm._years(TREES_FROM, to_month):
        df, sql, t = fv._run(vault, lambda end, st=s: tree_sql(st, end), e)
        parts.append(df)
        secs += t
        sqls.append(sql)
    trees = pd.concat([p for p in parts if not p.empty], ignore_index=True)
    missing = [c for c in TREE_COLUMNS if c not in trees.columns]
    if trees.empty or missing:
        raise RuntimeError("the total VFMC tree returned " + (f"no {', '.join(missing)}" if missing else "no rows"))
    trees.to_csv(raw / TREE_FILE, index=False)
    months = sorted(set(fv.month_ends(trees.loc[trees["FUND_TREE_ID"].astype(str).str.startswith(DA_TREE),
                                                "endDate"]).str[:7]))
    last = fv.month_ends(trees["endDate"]).max()
    print(f"  total VFMC trees: {len(trees):>6} rows to {label(last)} ({secs:.0f} s)")
    out.append({"file": TREE_FILE, "tree": f"{DA_TREE}, {CLIENT_TREE}", "returnType": fm.BASIS,
                "use": "the MCRF tabs: every FCIM, VIF and pooled-fund holding, summed "
                       "across the clients, down to the VFMC trusts, and each client's share (queried a financial "
                       "year at a time)", "sql": sqls[0], "rows": len(trees), "seconds": round(secs, 1),
                "lastMonth": last})
    # Entity details for the total tree, the trusts and the holdings, with their style and sector.
    keep = set(trees["entityId"].dropna().astype(str))
    path = raw / fm.tree_file(fm.BASIS)
    if path.exists():
        keep |= set(pd.read_csv(path, usecols=["entityId"], low_memory=False)["entityId"].dropna().astype(str))
    ent_all, sql, t = fv._run(vault, lambda end: fm.entity_sql(), to_month)
    df = ent_all[ent_all["EntityId"].isin(keep)]
    df = df[[c for c in fm.ENTITY_COLUMNS + EXTRA_ENTITY if c in df.columns]].drop_duplicates("EntityId",
                                                                                            keep="last")
    df.to_csv(raw / ENTITY_FILE, index=False)
    print(f"  limits entity details: {len(df):>6} entities ({t:.0f} s)")
    out.append({"file": ENTITY_FILE, "tree": "none (entity details)", "returnType": "none",
                "use": "the MCRF tabs: names, managers, investment style and property sector",
                "sql": sql, "rows": len(df), "seconds": round(t, 1), "lastMonth": None})
    # Positions at each month-end of the total tree; a month pulled before is kept. The latest few are also kept
    # security by security, for the drill-down, pulled again where they are missing from that file.
    old = pd.read_csv(raw / POS_FILE, low_memory=False) if (raw / POS_FILE).exists() else pd.DataFrame()
    have = set(old["month"].astype(str)) if not old.empty else set()
    fine_have = set(_read_securities(raw)["month"].astype(str))
    fine_want = set(months[-SEC_MONTHS:])
    got, secs, sql = [old] if not old.empty else [], 0.0, None
    detail = []
    for m in [m for m in months if m not in have or (m in fine_want and m not in fine_have)]:
        d = business_day(m)
        for _ in range(5):
            t0 = time.monotonic()
            sql = position_sql(d.isoformat())
            df = vault.query(sql)
            secs += time.monotonic() - t0
            if not df.empty:
                break
            d = _back(d)
        if df.empty:
            print(f"  positions: none near the end of {label(m)}")
            continue
        if m not in have:
            got.append(_positions(df, d.isoformat(), m))
        if m in fine_want:
            detail.append(_securities(df, d.isoformat(), m))
        print(f"  positions {d}: {len(df):>6} rows")
    pos = pd.concat(got, ignore_index=True) if got else pd.DataFrame()
    pos.to_csv(raw / POS_FILE, index=False)
    if detail:
        sec = pd.concat([_read_securities(raw)] + detail, ignore_index=True)
        keep_months = sorted(set(sec["month"].astype(str)))[-SEC_MONTHS:]
        sec[sec["month"].astype(str).isin(keep_months)].to_csv(raw / SEC_FILE, index=False)
    # The names of the portfolios the positions kept security by security sit in (currency hedges and futures
    # accounts among them), apart from the entity details the exposures use.
    ids = set(_read_securities(raw)["ENTITY_ID"].dropna().astype(str))
    cols = [c for c in ("EntityId", "EntityName", "EntityLongName", "StrategyDesc") if c in ent_all.columns]
    ent_all[ent_all["EntityId"].isin(ids)][cols].drop_duplicates("EntityId", keep="last").to_csv(raw / PORTFOLIO_FILE,
                                                                                                  index=False)
    out.append({"file": POS_FILE, "tree": "none (positions)", "returnType": "none",
                "use": "the MCRF tabs: the securities, deposits and derivatives VFMC holds on each month's "
                       "last business day, summed by issuer (fund units left out; months pulled before are kept)",
                "sql": sql or position_sql(business_day(months[-1]).isoformat()), "rows": len(pos),
                "seconds": round(secs, 1), "lastMonth": max(pos["date"]) if len(pos) else None})
    # Issuers: the view holds its latest day only.
    d, t0 = dt.date.today(), time.monotonic()
    df = pd.DataFrame()
    for _ in range(10):
        sql = issuer_sql(d.isoformat())
        df = vault.query(sql)
        if not df.empty:
            break
        d -= dt.timedelta(days=1)
    if df.empty:
        raise RuntimeError("ISSUER_VDM returned no rows for the last ten days")
    df = df[[c for c in ISSUER_COLUMNS if c in df.columns]].drop_duplicates("issuerId")
    df.to_csv(raw / ISSUER_FILE, index=False)
    print(f"  issuers: {len(df):>6} rows ({time.monotonic() - t0:.0f} s)")
    out.append({"file": ISSUER_FILE, "tree": "none (issuers)", "returnType": "none",
                "use": "the MCRF tabs: each issuer's group, and the bank behind each counterparty code",
                "sql": sql, "rows": len(df), "seconds": round(time.monotonic() - t0, 1), "lastMonth": str(d)})
    return out


# ---------------------------------------------------------------------------------------------------------------
# Local configuration

def load_config(folder: Path) -> tuple[dict | None, list[str]]:
    """The framework's parameters, scores, classifications and teams, and anything wrong with them."""
    path = folder / CONFIG_FILE
    if not path.exists():
        return None, [f"data/{CONFIG_FILE} is missing. It comes from the team's shared settings folder "
                      f"({fcim_shared.WHERE}) when OneDrive syncs it to this computer (see README.md, Share the "
                      "settings with the team); otherwise copy mcrf_config.template.json there and fill it in."]
    try:
        cfg = json.loads(path.read_text(encoding="utf-8-sig"))
    except ValueError as exc:
        return None, [f"data/{CONFIG_FILE} is not valid JSON: {exc}"]
    problems = []
    wop = cfg.get("wop") or {}
    for liq in ("liquid", "illiquid"):
        for kind in ("individual", "fof"):
            if not isinstance((wop.get(liq) or {}).get(kind), (int, float)):
                problems.append(f"wop.{liq}.{kind} is not set")
    for key in ("band", "amber"):
        if not isinstance(wop.get(key), (int, float)):
            problems.append(f"wop.{key} is not set")
    for cls, types in RULES.items():
        for typ in types:
            rule = ((cfg.get("classes") or {}).get(cls) or {}).get(typ)
            if not isinstance(rule, dict) or not isinstance(rule.get("band"), (int, float)):
                problems.append(f"classes.{cls}.{typ} is not set")
    teams = cfg.get("teams") or {}
    if not isinstance(teams.get("limit"), (int, float)):
        problems.append("teams.limit is not set")
    for name, pats in (teams.get("members") or {}).items():
        for p in pats:
            try:
                re.compile(p)
            except re.error:
                problems.append(f"teams.members.{name}: {p!r} is not a valid pattern")
    return cfg, problems


def load_groups(folder: Path) -> list[dict]:
    """Manager groups: {"groups": [{"name", "managers": [patterns], "issuers": [issuer group codes],
    "issuerNames": [patterns], "note"}]}."""
    path = folder / GROUPS_FILE
    if not path.exists():
        return []
    out = []
    for g in json.loads(path.read_text(encoding="utf-8-sig")).get("groups", []):
        if g.get("name") and g.get("managers"):
            out.append({"name": g["name"], "managers": [re.compile(p, re.I) for p in g["managers"]],
                        "issuers": {str(x).upper() for x in g.get("issuers", [])},
                        "issuerNames": [re.compile(p, re.I) for p in g.get("issuerNames", [])],
                        "note": g.get("note", "")})
    return out


# ---------------------------------------------------------------------------------------------------------------
# Reading the raw files

def _loose(name: str) -> str:
    """A holding's name without a note in brackets, VFMC's or trust words, numbers or plurals, to match a total-tree
    holding to the trust it stands for ("Emerging Markets Debt" to "VFMC Emerging Market Debt Trust 2")."""
    s = fm._norm(re.sub(r"\(.*?\)", " ", str(name)))
    return " ".join(re.sub(r"\b(vfmc|vfm|the|trust|total|fund|\d+)\b|s\b", " ", s).split())


def _entities(raw: Path, ids: set[str]) -> dict:
    """{entity: info} for the Managers tab's holdings and the total tree's, each total-tree holding taking its
    manager and internal or external flag from the FCIM or VIF holding of the same code or name, or failing that
    from holdings of nearly the same name, where they agree."""
    base = fm.load_entities(raw)
    extra = {}
    path = raw / ENTITY_FILE
    if path.exists():
        e = pd.read_csv(path, low_memory=False, dtype=str)
        for row in e.to_dict("records"):
            get = lambda k: (str(row.get(k)).strip() if row.get(k) is not None and str(row.get(k)) not in ("nan", "")
                             else "")
            extra[get("EntityId")] = {
                "name": get("EntityLongName") or get("EntityName"), "manager": get("ManagerDesc"),
                "code": get("Manager Code"), "who": get("Int/Ext Fund Manager").upper(),
                "type": get("Fund Type (Trust/Mandate)").upper(), "style": get("Investment Style").upper(),
                "sector": get("Property Sector").upper(), "owner": get("Model Portfolio Owner").upper()}
    ents = {}
    for k, v in base.items():
        ents[k] = {**{"style": "", "sector": "", "owner": ""}, **extra.get(k, {}), **v}
    for k, v in extra.items():
        ents.setdefault(k, v)
    named, loose = defaultdict(list), defaultdict(list)
    for k, v in ents.items():
        if not k.startswith(ROOT):
            named[fm._norm(v["name"])].append(k)
            loose[_loose(v["name"])].append(k)
    for e in ids:
        info = ents.get(e) or {"name": e, "manager": "", "code": "", "who": "", "type": "", "style": "", "sector": "",
                               "owner": ""}
        if e.startswith(ROOT) and not (info["manager"] or info["who"]):
            peers = [p for p in ("DT" + e[2:], "FF" + e[2:]) if p in ents]
            peers += [p for p in named.get(fm._norm(info["name"]), []) if p not in peers]
            best = next((ents[p] for p in peers if ents[p]["manager"] or ents[p]["who"]), None)
            key = _loose(info["name"])
            if best is None and key:
                alike = [ents[p] for p in loose.get(key, []) if ents[p]["manager"] or ents[p]["who"]]
                if alike and len({(a["manager"], a["who"][:3]) for a in alike}) == 1:
                    best = alike[0]
            if best:
                info = {**best, "name": info["name"] or best["name"],
                        **{k: info.get(k) or best.get(k, "") for k in ("style", "sector", "owner")}}
        ents[e] = info
    return ents


def _read_trees(raw: Path) -> tuple[dict, dict, list[str]]:
    """{month: total tree rows}, {month: {client: value}} and the months the total tree has."""
    path = raw / TREE_FILE
    if not path.exists():
        return {}, {}, []
    d = pd.read_csv(path, low_memory=False)
    for c in ("LEVEL_NUMBER", "SEQUENCE_NUM", "NODE_ID", "PARENT_NODE_ID", "BMV_WITH_ACCRUALS", "EMV_WITH_ACCRUALS",
              "ONE_MONTH_ROR"):
        d[c] = pd.to_numeric(d[c], errors="coerce")
    d["entityId"] = d["entityId"].fillna("").astype(str)
    d["tree"] = pd.to_numeric(d["FUND_TREE_ID"], errors="coerce").fillna(0).astype("int64").astype(str)
    d["m"] = fv.month_ends(d["endDate"]).str[:7].to_numpy()
    d = d.drop_duplicates(["tree", "m", "NODE_ID"])
    da = {m: g for m, g in d[d["tree"] == DA_TREE].groupby("m") if (g["entityId"] == ROOT).any() and len(g) > 20}
    clients = {}
    for m, g in d[d["tree"] == CLIENT_TREE].groupby("m"):
        clients[m] = {e: float(_value(r)) for e, r in zip(g["entityId"], g.itertuples()) if e in CLIENTS}
    return da, clients, sorted(da)


def _value(row) -> float:
    """A node's value at the month's end: its closing value, or its opening value grown by its return."""
    emv, bmv, r = row.EMV_WITH_ACCRUALS, row.BMV_WITH_ACCRUALS, row.ONE_MONTH_ROR
    if np.isfinite(emv):
        return float(emv)
    if np.isfinite(bmv):
        return float(bmv * (1 + (r if np.isfinite(r) else 0.0) / 100))
    return 0.0


def _issuers(raw: Path) -> dict:
    path = raw / ISSUER_FILE
    if not path.exists():
        return {}
    d = pd.read_csv(path, low_memory=False, dtype=str).fillna("")
    return {r["issuerId"]: {"name": r["issuerName"], "group": r["IssuerGroup"].upper(),
                            "groupName": r["IssuerGroupName"], "cpty": r.get("isCounterparty", "") == "YES"}
            for r in d.to_dict("records")}


def _read_positions(raw: Path) -> pd.DataFrame:
    path = raw / POS_FILE
    if not path.exists():
        return pd.DataFrame(columns=["ISSUER_ID", "SECURITY_TYPE", "cls", "mv", "eff", "gross", "n", "name", "date",
                                     "month"])
    d = pd.read_csv(path, low_memory=False)
    for c in ("ISSUER_ID", "SECURITY_TYPE", "cls", "name", "date", "month"):
        d[c] = d[c].fillna("").astype(str)
    return d


# ---------------------------------------------------------------------------------------------------------------
# The total tree, looked through

def class_ids() -> dict:
    out = {}
    for key, _, _, fcim, _ in fa.CLASSES:
        for e in fcim:
            out[ROOT + e[2:]] = key
    out["DAOS"] = "OP"
    out.update({e: k for k, _, e in EXTRA_CLASSES})
    return out


def class_names() -> dict:
    return {**{k: n for k, n, *_ in fa.CLASSES}, **{k: n for k, n, _ in EXTRA_CLASSES}}


def walk(g: pd.DataFrame, cls_of: dict, expected: set[str] = frozenset(),
         name_of=None) -> tuple[list[tuple], dict, float, list]:
    """Every leaf of one month's total tree as (class, entity, value, bucket), where bucket marks a gap between a
    node and its children; each class node's value; the root's; and the classes whose value had to be derived. A
    holding named like a sleeve the tree itemises elsewhere (a pooled fund's share of it) is looked through to that
    sleeve's holdings. A gap above the classes belongs to the one class missing that month, if only one is, and is
    not itemised. `name_of` gives an entity's long name."""
    g = g.sort_values("SEQUENCE_NUM")
    node = {int(n): (e, _value(r)) for n, e, r in zip(g["NODE_ID"], g["entityId"], g.itertuples())
            if np.isfinite(n)}
    kids = defaultdict(list)
    for n, p in zip(g["NODE_ID"], g["PARENT_NODE_ID"]):
        if np.isfinite(n) and np.isfinite(p) and int(p) in node:
            kids[int(p)].append(int(n))
    root = int(g.loc[g["entityId"] == ROOT, "NODE_ID"].iloc[0])
    name_of = name_of or (lambda e: e)
    names = {e: name_of(e) for e in g["entityId"]}
    out, classes, derived = [], {}, []

    def leaves_of(n: int) -> list[tuple]:
        ch = kids.get(n, [])
        return [(node[n][0], node[n][1])] if not ch else [x for c in ch for x in leaves_of(c)]

    def go(n: int, cls: str | None) -> None:
        e, v = node[n]
        if e in cls_of:
            cls = cls_of[e]
            classes[cls] = classes.get(cls, 0.0) + v
        ch = kids.get(n, [])
        if not ch:
            out.append((cls, e, v, None))
            return
        s = sum(node[c][1] for c in ch)
        if abs(v) < WRAPPER <= abs(s):
            # An overlay wrapper: its children net to nothing at this level, so only its own value counts.
            out.append((cls, e, v, fm.FUTURES))
            return
        for c in ch:
            go(c, cls)
        if abs(v - s) >= MONEY:
            if cls is None:
                missing = sorted(set(expected) - set(classes) - {None})
                to = missing[0] if len(missing) == 1 else "OV"
                derived.append(to)
                classes[to] = classes.get(to, 0.0) + (v - s)
                out.append((to, e, v - s, fm.NOT_ITEMISED))
            else:
                out.append((cls, e, v - s, fm.FUTURES))

    go(root, None)
    # A leaf named like a sleeve with holdings of its own is a share of that sleeve.
    sleeves = {}
    for n, (e, v) in node.items():
        if kids.get(n):
            sleeves.setdefault(fm._norm(names.get(e, "")), n)
    final = []
    for cls, e, v, b in out:
        sl = sleeves.get(fm._norm(names.get(e, ""))) if b is None and e else None
        parts = leaves_of(sl) if sl is not None and node[sl][0] != e else []
        whole = sum(x[1] for x in parts)
        if parts and abs(whole) >= MONEY:
            final += [(cls, x, v * xv / whole, None) for x, xv in parts]
        else:
            final.append((cls, e, v, b))
    final = [("OV" if c is None else c, e, v, b) for c, e, v, b in final]
    # A holding above the classes (the client-level overlay) is part of the overlay class.
    above = sum(v for (c, e, v, b) in out if c is None)
    if abs(above) >= MONEY:
        classes["OV"] = classes.get("OV", 0.0) + above
    return final, classes, node[root][1], derived


def trust_finder(ents: dict, trees: dict):
    """A function from a total-tree holding to the trust tree it looks through to: the FCIM holding of the same
    code, or a holding or trust of the same name."""
    names, loose = {}, {}
    strip = lambda s: re.sub(r"\b(vfmc|vfm|the|trust|total|fund)\b|s\b", " ", re.sub(r"\(.*?\)", " ", s))
    for h, tree in fm.LOOK.items():
        n = fm._norm(ents.get(h, {}).get("name", ""))
        if n:
            names.setdefault(n, tree)
            loose.setdefault(" ".join(strip(n).split()), tree)
    for (tree, _), t in trees.items():
        if tree in fm.TRUST_TREES:
            n = fm._norm(ents.get(t.e[t.root], {}).get("name", ""))
            if n:
                names.setdefault(n, tree)
                loose.setdefault(" ".join(strip(n).split()), tree)

    def find(e: str) -> str | None:
        if e in fm.LOOK:
            return fm.LOOK[e]
        if e.startswith(ROOT) and "DT" + e[2:] in fm.LOOK:
            return fm.LOOK["DT" + e[2:]]
        n = fm._norm(ents.get(e, {}).get("name", ""))
        return names.get(n) or (loose.get(" ".join(strip(n).split())) if n else None)

    return find


def _split(trees: dict, tree: str, m: str, nxt: str) -> list[tuple] | None:
    """A trust's leaves and their shares of it at the end of month m: from the values they open month m+1 with, or
    failing that their opening values in m grown by their returns."""
    t, grow = trees.get((tree, nxt)), False
    if t is None:
        t, grow = trees.get((tree, m)), True
    if t is None:
        return None
    vals = np.where(np.isfinite(t.bmv), t.bmv, np.nan)
    if grow:
        vals = vals * (1 + np.where(np.isfinite(t.r) & (np.abs(t.r) <= fm.ABSURD), t.r, 0.0) / 100)
    whole = vals[t.root]
    if not abs(whole) >= MONEY:
        return None
    return [(t.e[j], vals[j] / whole) for j in t.below(t.root) if t.leaf[j] and np.isfinite(vals[j])]


def expand(e: str, v: float, m: str, nxt: str, trees: dict, find, depth: int = 0) -> list[tuple]:
    """A holding worth v, looked through to the managers inside if it is a VFMC trust: (entity, value, bucket)."""
    tree = find(e) if depth == 0 else fm.LOOK.get(e)
    if tree is None or depth >= fm.DEPTH:
        return [(e, v, None)]
    parts = _split(trees, tree, m, nxt)
    if parts is None:
        return [(e, v, fm.NOT_LOOKED)]
    out = []
    for x, u in parts:
        out += expand(x, v * u, m, nxt, trees, find, depth + 1)
    rest = v - sum(x[1] for x in out)
    if abs(rest) >= MONEY:
        out.append((e, rest, fm.COSTS))
    return out


def _next(m: str) -> str:
    return (pd.Timestamp(m + "-01") + pd.offsets.MonthBegin(1)).strftime("%Y-%m")


def kind_of(L, e: str, cls: str, bucket: str | None) -> tuple[str, str, str]:
    """(group, line name, kind) for one looked-through holding: a structure bucket, VFMC, or an external manager's
    fund or mandate. Cash and the active allocation overlay are VFMC's whole."""
    info = L.info(e)
    if bucket:
        return "structure", bucket, "structure"
    if cls == "OV":
        return "internal", fm.OVERLAY, "internal"
    external = info["who"].startswith("EXT")
    if cls == "CH" and not external:
        return "internal", "Cash", "internal"
    # The pooled funds' own sleeves (enhanced income, Australian credit) are VFMC's.
    if cls in ("AC", "EI") and not external:
        return "internal", info["name"] or e, "internal"
    b = L.bucket(e, cls)
    if b:
        return "structure", b, "structure"
    if L.internal(e) or re.match(r"vfm\b", (info["name"] or "").lower()):
        return "internal", info["name"] or e, "internal"
    return "external", info["name"] or e, "mandate" if info["type"] == "MANDATE" else "fund"


def exposure_lines(da: dict, months: list[str], ents: dict, trees: dict) -> tuple[list[dict], dict, dict]:
    """Every month's exposure lines, merged by asset class and name as on the Managers tab; each class's value and
    the total, from the total tree."""
    find = trust_finder(ents, trees)
    L = fm._Lines(trees, ents, len(months))
    cls_of = class_ids()
    name_of = lambda e: (ents.get(e) or {}).get("name") or e
    expected = set()
    for m in months:
        expected |= {cls_of[e] for e in set(da[m]["entityId"]) if e in cls_of}
    lines, classes, total = {}, defaultdict(lambda: np.zeros(len(months))), np.zeros(len(months))
    derived = {}
    for k, m in enumerate(months):
        leaves, cv, root, dv = walk(da[m], cls_of, expected, name_of)
        total[k] = root
        if dv:
            derived[m] = sorted(set(dv))
        for c, v in cv.items():
            classes[c][k] = v
        for cls, e, v, bucket in leaves:
            parts = [(e, v, bucket)] if bucket else expand(e, v, m, _next(m), trees, find)
            for x, val, b in parts:
                grp, name, kind = kind_of(L, x, cls, b)
                key = (cls, grp, fm._norm(name))
                ln = lines.get(key)
                if ln is None:
                    ln = lines[key] = {"cls": cls, "bucket": name if grp == "structure" else None,
                                       "kinds": defaultdict(float), "names": defaultdict(float),
                                       "entities": defaultdict(float), "w": np.zeros(len(months)),
                                       "held": np.zeros(len(months), bool)}
                ln["w"][k] += val
                ln["held"][k] = True
                ln["kinds"][kind] += abs(val) + 1e-9
                ln["names"][name] += abs(val) + 1e-9
                if x:
                    ln["entities"][x] += abs(val) + 1e-9
    out = [ln for ln in lines.values() if ln["held"].any()]
    for ln in out:
        ln["kind"] = max(ln["kinds"], key=ln["kinds"].get)
    order = [c[0] for c in fa.CLASSES] + [c[0] for c in EXTRA_CLASSES]
    out.sort(key=lambda ln: (order.index(ln["cls"]) if ln["cls"] in order else 99, -float(np.abs(ln["w"]).sum())))
    return out, dict(classes), {"total": total, "derived": derived}


def line_type(ln: dict, ents: dict, cfg: dict, parent: str = "") -> tuple[str | None, str]:
    """The asset-class limit a line falls under (passive or active; diversified, sector or co-investment; fund of
    funds or individual; or a bond fund), and whether that was set in the configuration or inferred. Patterns in
    the configuration are matched against the line's names and its parent manager's."""
    cls = ln["cls"]
    if cls not in RULES or ln["kind"] not in ("fund", "mandate"):
        return None, ""
    names = " | ".join([*ln["names"], parent]).lower()
    for pat, typ in ((cfg or {}).get("classify") or {}).items():
        if re.search(pat, names, re.I) and typ in RULES[cls]:
            return typ, "set"
    styles, sectors = defaultdict(float), defaultdict(float)
    for e, wt in ln["entities"].items():
        info = ents.get(e, {})
        if info.get("style"):
            styles[info["style"]] += wt
        if info.get("sector"):
            sectors[info["sector"]] += wt
    style = max(styles, key=styles.get) if styles else ""
    if cls in ("AE", "IE"):
        return ("passive" if style == "PASSIVE" else "active"), "inferred"
    if cls in ("HF", "PC"):
        fof = style == "FOFUNDS" or any(re.search(p, names, re.I) for p in ((cfg or {}).get("fof") or []))
        return ("fof" if fof else "individual"), "inferred"
    if cls in ("IN", "PT"):
        own = " | ".join(ln["names"]).lower()
        if re.search(COINVEST, own):
            return "coinvest", "inferred"
        sector = max(sectors, key=sectors.get) if sectors else ""
        if sector in SECTOR_PROPERTY or re.search(SECTOR_WORDS, own):
            return "sector", "inferred"
        return "diversified", "inferred"
    return "fund", "inferred"


def liquid(cls: str, typ: str | None, cfg: dict) -> bool:
    """Liquid (out within a month) or not, for the whole-of-portfolio limit: listed and bond classes are, unlisted
    and alternative classes are not, unless the configuration says otherwise."""
    ill = set(((cfg or {}).get("liquidity") or {}).get("illiquid") or [])
    if ill:
        return cls not in ill
    return cls in LIQUID_CLASSES


SECTORS = [("retail", r"retail|shopping|town cent|hardware"), ("office", r"office"),
           ("industrial", r"industrial|logistic"), ("storage", r"storage"), ("debt", r"\bdebt\b|\bloans?\b|\bcredit\b"),
           ("residential", r"residential|housing"), ("digital", r"data cent|digital"),
           ("energy", r"renewable|transition fund|energy"), ("transport", r"transport|airport")]


def spread_types(lines: list[dict]) -> None:
    """A manager whose infrastructure or property funds held now span more than one sector, or include a
    diversified fund, is one diversified exposure, as the framework's own examples treat them; co-investments stay
    apart."""
    by = defaultdict(list)
    for ln in lines:
        if ln["cls"] in ("IN", "PT") and ln.get("type") in ("diversified", "sector") and ln.get("typeSrc") == "inferred":
            by[(ln["parent"], ln["cls"])].append(ln)
    for group in by.values():
        now = [ln for ln in group if ln["w"][-1] > 0] or group
        if len(now) < 2:
            continue
        labels = set()
        for ln in now:
            text = " | ".join(ln["names"]).lower()
            labels.add(next((lab for lab, pat in SECTORS if re.search(pat, text)), "diversified"))
        if len(labels) > 1 or "diversified" in labels:
            for ln in group:
                ln["type"] = "diversified"


# ---------------------------------------------------------------------------------------------------------------
# Groups and their direct exposure

def group_parents(parents: list[dict], lines: list[dict], groups: list[dict]) -> tuple[list[dict], list[int]]:
    """Each external parent's group: the first configured group whose manager patterns match the parent or one of
    its lines, else the parent alone."""
    names = defaultdict(set)
    for ln in lines:
        names[ln["parent"]] |= set(ln["names"])
    out, of = [], [None] * len(parents)
    index = {}
    for i, p in enumerate(parents):
        if p["kind"] != "external":
            continue
        # The parent's own name first, across every group; its holdings' names only if that finds none.
        g = next((g for g in groups if any(rx.search(p["name"]) for rx in g["managers"])), None)
        if g is None:
            g = next((g for g in groups if any(rx.search(t) for rx in g["managers"] for t in names[i])), None)
        key = g["name"] if g else f"~{i}"
        if key not in index:
            index[key] = len(out)
            out.append({"name": g["name"] if g else p["name"], "short": g["name"] if g else p["short"],
                        "parents": [], "linked": bool(g), "note": g["note"] if g else "",
                        "rule": g})
        out[index[key]]["parents"].append(i)
        of[i] = index[key]
    return out, of


FUND_LIKE = r"\betf\b|\bfund\b|\bunit trust\b|\bspdr\b|\bishares\b|\bindex\b|\breit\b"  # funds a group manages


def _matches(g: dict, iss: dict, issuer_id: str) -> bool:
    """Whether an issuer is one of a group's companies: its own name must match the group's name patterns (codes
    alone are not trusted, as an exchange code can name two companies, and the Data Layer's issuer groups put funds a
    firm manages under the firm); a group with no name patterns goes by codes."""
    if not g:
        return False
    info = iss.get(issuer_id)
    if g["issuerNames"]:
        texts = [issuer_id] + ([info["name"]] if info else [])
        return any(rx.search(t) for rx in g["issuerNames"] for t in texts if t)
    codes = {issuer_id.upper()} | ({info["group"]} if info and info["group"] else set())
    return bool(codes & g["issuers"])


class _Owners:
    """Which linked group an issuer belongs to, or, for a security whose issuer record is stale or shared (an old
    code), the group its own name belongs to; worked out once each."""

    def __init__(self, groups: list[dict], linked, iss: dict):
        self.groups, self.linked, self.iss = groups, list(linked), iss
        self._issuer, self._name = {}, {}

    def issuer(self, issuer: str):
        if issuer not in self._issuer:
            self._issuer[issuer] = next((gi for gi in self.linked if _matches(self.groups[gi]["rule"], self.iss, issuer)),
                                        None)
        return self._issuer[issuer]

    def name(self, nm: str):
        if nm not in self._name:
            self._name[nm] = next((gi for gi in self.linked
                                   if any(rx.search(str(nm)) for rx in self.groups[gi]["rule"]["issuerNames"])), None)
        return self._name[nm]

    def of(self, issuer: str, nm: str, typ: str):
        gi = self.issuer(issuer)
        return gi if gi is not None or typ not in SECURITIES else self.name(nm)


def _kind(typ: str, issuer: str, name: str) -> str | None:
    """What a position is to its issuer's group: a security it issues (not a fund it manages), cash with it
    (collateral, futures margin or a deposit, by the counterparty code), or a derivative traded with it."""
    if typ in SECURITIES:
        return None if re.search(FUND_LIKE, str(name), re.I) else "securities"
    if typ in CASH:
        return "collateral" if re.search(COLLATERAL, issuer) else "margin" if re.search(MARGIN, issuer) else "deposits"
    return "derivatives" if typ in DERIVATIVES else None


ISSUED = {"securities", "deposits"}


def _detail(rows: pd.DataFrame, iss: dict, ents: dict) -> list[dict]:
    """A group's positions at one month-end, security by security: each security it issues in each asset class, each
    derivative contract (its legs together) and each cash account in each currency, with where it is held and what it
    is, largest first on each side (what it issues; derivatives with the collateral and margin against them), the rest
    summed."""
    bag = {}
    text = lambda r, k: ("" if r.get(k) is None or str(r.get(k)) in ("nan", "NaN") else
                         re.sub(r"\s+", " ", str(r.get(k))).strip())
    for r in rows.to_dict("records"):
        issuer = str(r.get("ISSUER_ID") or "")
        name = re.sub(r"\s+", " ", str(r.get("ISSUE_NAME") or "")).strip()
        typ = str(r.get("SECURITY_TYPE") or "")
        kind = _kind(typ, issuer, name)
        if kind is None:
            continue
        cls_text = text(r, "IRMP - AssetClassDescription")
        cls = IRMP_CLASS.get(cls_text.lower(), "CH")
        ccy = text(r, "LOCAL_CURRENCY")
        leg = ""
        if kind == "derivatives":
            # A contract's legs (a swap's paying and receiving legs, a forward's two currencies) are one, whatever
            # class each leg sits in; the contract takes the class of its receiving leg (what VFMC gets), else of
            # its larger leg.
            leg = name[-1] if re.search(r"_[PR]$", name) else ""
            name = re.sub(r"_[PR]$", "", name)
            key = (kind, issuer, typ, name)
        elif kind == "securities":
            key = (kind, str(r.get("PRIMARY_ASSET_ID") or "") or name, cls)
        else:
            # Cash with a counterparty is one row a currency and type.
            key = (kind, issuer, typ, ccy)
        b = bag.get(key)
        if b is None:
            desc = text(r, "ISSUE_DESCRIPTION")
            coupon = re.search(r"COUPON (\d+(?:\.\d+)?)", desc)
            cpty = (iss.get(issuer) or {}).get("name") or issuer
            cash = kind in ("deposits", "collateral", "margin")
            b = bag[key] = {
                "k": kind,
                "nm": (f"{ccy} {'cash' if kind == 'deposits' else kind}".strip() if cash else name or cpty),
                "ds": "" if kind == "derivatives" or cash or fm._norm(desc) == fm._norm(name) else desc,
                "id": text(r, "ISIN") or text(r, "TICKER") or text(r, "SEDOL"), "ty": typ, "c": cls, "cd": cls_text,
                "sc": text(r, "IRMP - SubAssetClassDescription"), "is": cpty,
                "cp": round(float(coupon.group(1)), 4) if coupon else None, "mt": text(r, "MAT_DATE")[:10],
                "co": "" if cash else text(r, "COUNTRY_OF_RISK_DESCRIPTION"), "se": text(r, "GICS_SECTOR_DESCRIPTION"),
                "il": int(kind == "securities" and typ in ILLIQUID_SECURITIES),
                "ca": int(kind == "securities" and typ in CASH_SECURITIES),
                "cc": set(), "held": defaultdict(float), "names": set(), "subs": set(), "v": 0.0, "gross": 0.0, "n": 0,
                "rank": (-1, -1.0),
            }
        mv = float(r.get("MARKET_VALUE") or 0.0)
        eff = float(r.get("EFF_EXP_VALUE_BASE") or 0.0)
        if kind == "derivatives" and (leg == "R", abs(eff)) > b["rank"]:
            b["rank"] = (leg == "R", abs(eff))
            b["c"], b["cd"], b["sc"] = cls, cls_text, text(r, "IRMP - SubAssetClassDescription")
        b["v"] += mv
        b["gross"] += abs(eff)
        b["n"] += 1
        if ccy:
            b["cc"].add(ccy)
        b["names"].add(name)
        if kind != "derivatives":
            b["subs"].add(text(r, "IRMP - SubAssetClassDescription"))
        b["held"][str(r.get("ENTITY_ID") or "")] += abs(mv) + abs(eff) * 1e-6
    out = []
    for b in bag.values():
        held = sorted(b["held"].items(), key=lambda kv: -kv[1])
        names = list(dict.fromkeys((ents.get(e) or {}).get("name") or e for e, _ in held if e))
        two = b["ty"] in TWO_LEGS
        x = {k: v for k, v in b.items() if k not in ("cc", "held", "names", "subs", "gross", "rank")}
        if b["k"] in ("deposits", "collateral", "margin"):
            # The account's own name where every position shares it; a sub-class only where they agree.
            x["ds"] = next(iter(b["names"])) if len(b["names"]) == 1 else ""
            x["sc"] = next(iter(b["subs"])) if len(b["subs"]) == 1 else ""
        out.append({**x, "v": round(b["v"], 0), "cc": ", ".join(sorted(b["cc"])),
                    "nt": round(b["gross"] / (2 if two else 1), 0) if b["k"] == "derivatives" else None,
                    "n": b["n"] // 2 if two and b["n"] > 1 else b["n"], "h": names[:HELD_NAMES], "nh": len(names)})
    rows_out = []
    for side in (ISSUED, {"derivatives", "collateral", "margin"}):
        xs = sorted((x for x in out if x["k"] in side and (abs(x["v"]) >= MONEY or x["nt"])),
                    key=lambda x: (-abs(x["v"]), -(x["nt"] or 0)))
        rows_out += xs[:DETAIL_ROWS]
        rest = xs[DETAIL_ROWS:]
        if rest:
            rows_out.append({"k": "securities" if side is ISSUED else "derivatives", "rest": len(rest),
                             "v": round(sum(x["v"] for x in rest), 0),
                             "nt": round(sum(x["nt"] or 0 for x in rest), 0) if side is not ISSUED else None})
    return rows_out


def direct(groups: list[dict], pos: pd.DataFrame, iss: dict, months: list[str], sec: pd.DataFrame | None = None,
           ents: dict | None = None) -> tuple[dict, list[str]]:
    """For each group and month: the securities and cash VFMC holds with it, and what it is owed on derivatives
    with it (marked to market, after collateral and margin), with the notional and the largest items; and, for the
    month-ends kept security by security (sec), every position behind them (detail)."""
    n = len(months)
    out = {gi: {"securities": [0.0] * n, "deposits": [0.0] * n, "mtm": [0.0] * n, "collateral": [0.0] * n,
                "margin": [0.0] * n, "notional": [0.0] * n, "parts": [[] for _ in range(n)],
                "items": [[] for _ in range(n)], "detail": [None] * n}
           for gi, g in enumerate(groups) if g["linked"]}
    dates = [""] * n
    at = {m: k for k, m in enumerate(months)}
    # Month-ends kept security by security are summed from those, so each security is judged on its own name (a
    # company's shares are not left out with an index fund of its own beside them).
    if sec is not None and not sec.empty:
        fine_months = set(sec["month"].astype(str)) & set(at)
        if fine_months:
            fine = sec[sec["month"].astype(str).isin(fine_months)]
            fine = fine.assign(ISSUER_ID=fine["ISSUER_ID"].fillna("").astype(str),
                               cls=fine["IRMP - AssetClassDescription"].fillna("").astype(str),
                               name=fine["ISSUE_NAME"].fillna("").astype(str), gross=fine["EFF_EXP_VALUE_BASE"].abs())
            fine = fine.groupby(["ISSUER_ID", "SECURITY_TYPE", "cls", "name", "date", "month"], sort=False).agg(
                mv=("MARKET_VALUE", "sum"), eff=("EFF_EXP_VALUE_BASE", "sum"), gross=("gross", "sum"),
                n=("MARKET_VALUE", "size")).reset_index()
            pos = pd.concat([pos[~pos["month"].astype(str).isin(fine_months)], fine], ignore_index=True)
    if not pos.empty:
        for m, d in pos.groupby("month")["date"].max().items():
            if m in at:
                dates[at[m]] = str(d)
    if pos.empty or not out:
        return out, dates
    pos = pos[pos["month"].isin(at)]
    own = _Owners(groups, out, iss)
    who = [own.of(i, nm, t) for i, nm, t in zip(pos["ISSUER_ID"], pos["name"], pos["SECURITY_TYPE"])]
    pos = pos.assign(_g=who)
    pos = pos[pos["_g"].notna()]
    bags = {gi: [defaultdict(lambda: {"v": 0.0, "notional": 0.0}) for _ in range(n)] for gi in out}
    for (m, issuer, gi), rows in pos.groupby(["month", "ISSUER_ID", "_g"]):
        k = at[m]
        o = out[int(gi)]
        cpty = (iss.get(issuer) or {}).get("name") or issuer
        for r in rows.itertuples():
            typ = r.SECURITY_TYPE
            cls = IRMP_CLASS.get(str(r.cls).lower(), "CH")
            kind = _kind(typ, issuer, r.name)
            if kind == "securities":
                o["securities"][k] += r.mv
                o["parts"][k].append({"kind": "securities", "cls": cls, "liquid": typ not in ILLIQUID_SECURITIES,
                                      "cash": typ in CASH_SECURITIES, "v": r.mv})
                key = ("securities", str(r.name) or cpty, typ, cls)
            elif kind in ("collateral", "margin"):
                o[kind][k] += r.mv
                key = (kind, cpty, typ, "CH")
            elif kind == "deposits":
                o["deposits"][k] += r.mv
                o["parts"][k].append({"kind": "deposits", "cls": "CH", "liquid": True, "cash": True, "v": r.mv})
                key = ("deposits", cpty, typ, "CH")
            elif kind == "derivatives":
                o["mtm"][k] += r.mv
                o["notional"][k] += r.gross / (2 if typ in TWO_LEGS else 1)
                key = ("derivatives", cpty, typ, "CH")
            else:
                continue
            # One item per security, and per counterparty and instrument type for cash and derivatives (a swap's
            # two legs are one item).
            b = bags[int(gi)][k][key]
            b["v"] += r.mv
            if typ in DERIVATIVES:
                b["notional"] += r.gross / (2 if typ in TWO_LEGS else 1)
    for gi, o in out.items():
        for k in range(n):
            # Parts of the same kind, class, liquidity and cash-ness are one; derivatives count only what VFMC is owed.
            merged = defaultdict(float)
            for p in o["parts"][k]:
                merged[(p["kind"], p["cls"], p["liquid"], p["cash"])] += p["v"]
            owed = o["mtm"][k] + o["collateral"][k] + o["margin"][k]
            if owed > MONEY:
                merged[("derivatives", "CH", True, False)] += owed
            o["parts"][k] = [{"kind": a, "cls": c, "liquid": q, "cash": h, "v": round(v, 0)}
                             for (a, c, q, h), v in merged.items() if abs(v) >= MONEY]
            items = [{"kind": kind, "name": name, "type": typ, "cls": cls, "v": round(b["v"], 0),
                      "notional": round(b["notional"], 0) if kind == "derivatives" else None}
                     for (kind, name, typ, cls), b in bags[gi][k].items() if abs(b["v"]) >= MONEY or b["notional"]]
            o["items"][k] = sorted(items, key=lambda x: (-abs(x["v"]), -(x["notional"] or 0)))[:12]
            for key in ("securities", "deposits", "mtm", "collateral", "margin", "notional"):
                o[key][k] = round(o[key][k], 0)
    if sec is not None and not sec.empty:
        s = sec[sec["month"].astype(str).isin(at)]
        if not s.empty:
            s = s.assign(_g=[own.of(str(i), str(nm), str(t)) for i, nm, t in
                             zip(s["ISSUER_ID"].fillna(""), s["ISSUE_NAME"].fillna(""), s["SECURITY_TYPE"].fillna(""))])
            for (m, gi), rows in s[s["_g"].notna()].groupby(["month", "_g"]):
                out[int(gi)]["detail"][at[str(m)]] = _detail(rows, iss, ents or {})
    return out, dates


def suggestions(parents: list[dict], groups: list[dict], of: list, pos: pd.DataFrame, iss: dict,
                month: str) -> list[dict]:
    """Issuer groups whose name starts with the distinctive word of a manager not linked to any group: links to
    confirm, not counted."""
    if pos.empty:
        return []
    held = pos[pos["month"] == month]
    if held.empty:
        return []
    by = defaultdict(float)
    names = {}
    for issuer, mv in zip(held["ISSUER_ID"], held["mv"]):
        info = iss.get(issuer)
        if not info:
            continue
        key = info["group"] or issuer
        by[key] += mv
        names[key] = info["groupName"] or info["name"]
    keys = defaultdict(list)
    for key, nm in names.items():
        # Only a firm that could own a manager: a name with a financial word, not a chip maker of the same name.
        if re.search(r"\b(capital|partners?|asset|management|investments?|group|holdings|financial|bank|securities|"
                     r"advisors?|advisers?|lp|llc)\b", nm, re.I):
            keys[fm._key(nm)].append(key)
    out = []
    for i, p in enumerate(parents):
        if p["kind"] != "external" or of[i] is None or groups[of[i]]["linked"]:
            continue
        k = fm._key(p["name"])
        if len(k) < 4:
            continue
        for key in keys.get(k, []):
            if abs(by[key]) >= 1e6:
                out.append({"parent": i, "issuerGroup": key, "name": names[key], "v": round(by[key], 0)})
    return sorted(out, key=lambda x: -abs(x["v"]))[:20]


# ---------------------------------------------------------------------------------------------------------------
# Risk inputs and internal teams

def _mgr_series(mgr: dict | None, months_all: list[str]) -> dict:
    """{(class, normalised name): (returns, own benchmarks, the line's place on the Managers tab)} over every dashboard
    month, from the Managers tab."""
    out = {}
    if not mgr:
        return out
    n = len(months_all)
    for i, ln in enumerate(mgr["lines"]):
        r, b = np.full(n, np.nan), np.full(n, np.nan)
        s = ln["s"]
        for j, (x, y) in enumerate(zip(ln["r"], ln["b"])):
            if s + j < n:
                r[s + j] = np.nan if x is None else x
                b[s + j] = np.nan if y is None else y
        key = (ln["cls"], fm._norm(ln["name"]))
        if key in out:  # a name on two lines (one external, one VFMC's): keep the first
            continue
        out[key] = (r, b, i)
    return out


def _blend(series: list[np.ndarray], weights: list[float], lo: int, hi: int) -> np.ndarray:
    """The weighted average of several monthly series from lo to hi, in months where those with figures hold at
    least half the weight."""
    R = np.array([s[lo:hi + 1] for s in series])
    w = np.array(weights, float)[:, None]
    ok = np.isfinite(R)
    W = (w * ok).sum(0)
    with np.errstate(invalid="ignore", divide="ignore"):
        x = (np.where(ok, R, 0.0) * w).sum(0) / W
    return np.where(W >= 0.5 * w.sum(), x, np.nan)


def te(x: np.ndarray) -> float | None:
    x = x[np.isfinite(x)]
    return float(np.std(x, ddof=1) * np.sqrt(12)) if len(x) >= TE_NEED else None


def var(x: np.ndarray, level: float, need: int = VAR_NEED) -> float | None:
    """Historical value at risk: the loss at the given confidence, from monthly figures (positive is a loss)."""
    x = x[np.isfinite(x)]
    return float(-np.percentile(x, (1 - level) * 100)) if len(x) >= need else None


def _series_of(ln: dict, series: dict):
    """A line's returns from the Managers tab: under its own name, else under any name it holds."""
    for nm in [ln["name"], *ln["names"]]:
        s = series.get((ln["cls"], fm._norm(nm)))
        if s is not None:
            return s
    return None


def _links_of(ln: dict, series: dict) -> list[int]:
    """Every Managers tab line a line holds, by any of its names in its class: a holding can sit there as two
    entities, one under each name."""
    out = []
    for nm in [ln["name"], *ln["names"]]:
        s = series.get((ln["cls"], fm._norm(nm)))
        if s is not None and s[2] not in out:
            out.append(s[2])
    return out


def slots(lines: list[dict], months: list[str], months_all: list[str], series: dict) -> list[dict]:
    """The asset-class limit rows: each parent's lines in a class under one type, with the risk input their limit
    needs (tracking error for active equity managers, value at risk for individual hedge fund and private credit
    managers), worked out from the returns of the lines it holds at each month-end, weighted as held then."""
    groups = defaultdict(list)
    for i, ln in enumerate(lines):
        if ln.get("type"):
            groups[(ln["parent"], ln["cls"], ln["type"])].append(i)
    out = []
    pos = {m: months_all.index(m) for m in months if m in months_all}
    found = {i: _series_of(lines[i], series) for idx in groups.values() for i in idx}
    for (parent, cls, typ), idx in groups.items():
        need_te = cls in ("AE", "IE") and typ == "active"
        need_var = cls in ("HF", "PC") and typ == "individual"
        row = {"parent": parent, "cls": cls, "type": typ, "lines": idx}
        if need_te or need_var:
            vals, ns = [], []
            for k, m in enumerate(months):
                i = pos.get(m)
                have = [(found[j], lines[j]["w"][k]) for j in idx if found[j] is not None and lines[j]["w"][k] > 0]
                if i is None or not have:
                    vals.append(None)
                    ns.append(0)
                    continue
                w = [h[1] for h in have]
                if need_te:
                    lo = max(0, i - TE_LOOK + 1)
                    x = _blend([h[0][0] - h[0][1] for h in have], w, lo, i)
                    vals.append(None if te(x) is None else round(te(x), 4))
                else:
                    lo = max(0, i - VAR_LOOK + 1)
                    x = _blend([h[0][0] for h in have], w, lo, i)
                    v = var(x, 0.99)
                    vals.append(None if v is None else round(v, 4))
                ns.append(int(np.isfinite(x).sum()))
            row["input"] = "te" if need_te else "var"
            row["x"], row["n"] = vals, ns
        out.append(row)
    return out


def teams(lines: list[dict], months: list[str], months_all: list[str], series: dict, total: np.ndarray,
          cfg: dict) -> tuple[list[dict], list[int]]:
    """Each internal team's weight, and its tracking error (5 years) and active value at risk (95%, all the
    history there is up to 20 years) in per cent of the total: today's weights times each strategy's history of
    return against its benchmark, as the framework measures them. Lines in no team are listed separately."""
    tcfg = (cfg or {}).get("teams") or {}
    members = tcfg.get("members") or {}
    level = float(tcfg.get("varLevel") or 0.95)
    te_look = int(tcfg.get("teLookback") or TE_LOOK)
    var_look = int(tcfg.get("varLookback") or VAR_LOOK)
    of = {}
    for i, ln in enumerate(lines):
        if ln["kind"] != "internal":
            continue
        text = " | ".join(ln["names"])
        of[i] = next((t for t, pats in members.items() if any(re.search(p, text, re.I) for p in pats)), None)
    pos = {m: months_all.index(m) for m in months if m in months_all}
    found = {i: _series_of(lines[i], series) for i in of}
    out = []
    for name in members:
        idx = [i for i, t in of.items() if t == name]
        row = {"name": name, "lines": idx, "w": [], "te": [], "var": [], "n": [], "nVar": [], "parts": []}
        for k, m in enumerate(months):
            i = pos.get(m)
            W = sum(lines[j]["w"][k] for j in idx) / total[k] * 100 if total[k] else 0.0
            row["w"].append(round(W, 4))
            uniq = [(j, found[j]) for j in idx if found[j] is not None and lines[j]["w"][k] > 0]
            if i is None or not uniq or W <= 0:
                for key in ("te", "var"):
                    row[key].append(None)
                row["n"].append(0)
                row["nVar"].append(0)
                row["parts"].append([])
                continue
            wts = [lines[j]["w"][k] / total[k] * 100 for j, _ in uniq]
            act = [s[0] - s[1] for _, s in uniq]
            lo_te, lo_var = max(0, i - te_look + 1), max(0, i - var_look + 1)
            # In per cent of the total: the team's weighted active return times its whole weight (strategies with no
            # record taken to behave like those with one).
            x_te = _blend(act, wts, lo_te, i) * W / 100
            x_var = _blend(act, wts, lo_var, i) * W / 100
            t, v = te(x_te), var(x_var, level)
            row["te"].append(None if t is None else round(t, 5))
            row["var"].append(None if v is None else round(v, 5))
            row["n"].append(int(np.isfinite(x_te).sum()))
            row["nVar"].append(int(np.isfinite(x_var).sum()))
            parts = []
            for (j, s), wt, a in zip(uniq, wts, act):
                own = te(a[lo_te:i + 1] * wt / 100)
                parts.append({"line": j, "w": round(wt, 4), "te": None if own is None else round(own, 5)})
            row["parts"].append(parts)
        out.append(row)
    rest = [i for i, t in of.items() if t is None]
    return out, rest


# ---------------------------------------------------------------------------------------------------------------
# The page

def build(raw: Path, folder: Path, months_all: list[str], mgr: dict | None, trees: dict | None):
    """The MCRF tabs' data, with the qualitative assessments, and the checks on how it ties
    to the total tree and on the assessments read."""
    da, clients, months = _read_trees(raw)
    if not months or trees is None:
        return None, [{"id": "limits", "title": "MCRF limits", "status": "note",
                       "detail": "The total VFMC tree has not been pulled yet, so the MCRF "
                                 "tabs are empty. Refresh online to fill them."}]
    cfg, problems = load_config(folder)
    ids = set()
    for g in da.values():
        ids |= set(g["entityId"])
    ents = _entities(raw, ids)
    lines, classes, tot = exposure_lines(da, months, ents, trees)
    total = tot["total"]
    parents = fm._parents(lines, ents, fm.load_map(folder))
    for ln in lines:
        ln["type"], ln["typeSrc"] = line_type(ln, ents, cfg, parents[ln["parent"]]["name"])
        ln["liquid"] = liquid(ln["cls"], ln["type"], cfg)
    spread_types(lines)
    rules = load_groups(folder)
    groups, of = group_parents(parents, lines, rules)
    for i, p in enumerate(parents):
        p["group"] = of[i]
    pos, iss = _read_positions(raw), _issuers(raw)
    dex, dates = direct(groups, pos, iss, months, _read_securities(raw), {**_portfolio_names(raw), **ents})
    series = _mgr_series(mgr, months_all)
    for ln in lines:
        ln["mgr"] = _links_of(ln, series)
    sl = slots(lines, months, months_all, series)
    tm, rest = teams(lines, months, months_all, series, total, cfg)
    names = class_names()
    page = {
        "months": months, "dates": dates, "configured": cfg is not None and not problems,
        "problems": problems, "params": cfg or {}, "total": [round(float(x), 0) for x in total],
        "derived": tot["derived"],
        "clients": {c: [round(sum(v for e, v in clients.get(m, {}).items() if CLIENTS[e] == c), 0) for m in months]
                    for c in dict.fromkeys(CLIENTS.values())},
        "classes": [{"key": c, "name": names.get(c, c), "v": [round(float(x), 0) for x in v]}
                    for c, v in sorted(classes.items(), key=lambda kv: -kv[1][-1])],
        "parents": [{k: p[k] for k in ("name", "short", "kind", "mapped", "group")} for p in parents],
        "groups": [{"name": g["name"], "short": g["short"], "parents": g["parents"], "linked": g["linked"],
                    "note": g["note"], **({"direct": dex[gi]} if gi in dex else {})} for gi, g in enumerate(groups)],
        "lines": [{"name": ln["name"], "parent": ln["parent"], "cls": ln["cls"], "kind": ln["kind"],
                   "bucket": ln["bucket"], "type": ln["type"], "typeSrc": ln["typeSrc"], "liquid": ln["liquid"],
                   "mgr": ln["mgr"], "v":  [round(float(x), 0) if h else None for x, h in zip(ln["w"], ln["held"])]} for ln in lines],
        "slots": sl, "teams": tm, "unteamed": rest,
        "suggest": suggestions(parents, groups, of, pos, iss, months[-1]),
    }
    page["assess"], assess_check = fas.build(folder, cfg, page["parents"], page["lines"], months)
    return page, [_check(page, lines, classes, total, clients, problems, rules), assess_check] + _class_check(page)


# What a derivative is, and what an asset class holds, to spot a contract in a class unlike it.
TYPE_FAMILY = {"EQUITY FUT": "equity", "EQUITY OPT": "equity", "IRFUT": "rates", "IRF": "rates", "FIXINT FUT": "rates",
               "FIXINT OPT": "rates", "SWAP OIS": "rates", "SWAP IRATE": "rates", "SWAPTION": "rates",
               "SWAPINFL": "rates"}
CLASS_FAMILY = {"AE": "equity", "IE": "equity", "AB": "rates", "UB": "rates", "IB": "rates", "ED": "rates",
                "AC": "rates", "EI": "rates"}
TYPE_WORD = {"EQUITY FUT": "equity futures", "EQUITY OPT": "equity option", "IRFUT": "interest rate futures",
             "IRF": "interest rate futures", "FIXINT FUT": "bond futures", "FIXINT OPT": "bond option",
             "SWAP OIS": "overnight index swap", "SWAP IRATE": "interest rate swap", "SWAPTION": "swaption",
             "SWAPINFL": "inflation swap"}


def _class_check(page: dict) -> list[dict]:
    """Derivative contracts the Data Layer puts in an asset class unlike them (an equity index option in a bond class,
    say), at the latest month-end kept position by position: shown as they are, listed to check."""
    def detail_at(g, i):
        det = (g.get("direct") or {}).get("detail") or []
        return det[i] if i < len(det) else None
    k = next((i for i in range(len(page["months"]) - 1, -1, -1) if any(detail_at(g, i) for g in page["groups"])), None)
    if k is None:
        return []
    odd = []
    for g in page["groups"]:
        for x in detail_at(g, k) or []:
            a, b = TYPE_FAMILY.get(x.get("ty", "")), CLASS_FAMILY.get(x.get("c", ""))
            if x.get("k") == "derivatives" and a and b and a != b:
                odd.append(f"{x['nm']} with {g['name']} ({TYPE_WORD[x['ty']]}, in {x.get('cd') or x['c']})")
    if not odd:
        return []
    return [{"id": "limitsClasses", "title": "MCRF derivatives' asset classes", "status": "note",
             "detail": f"{len(odd)} derivative contract{'s' if len(odd) != 1 else ''} at {label(page['months'][k])} "
                       f"sit in an asset class unlike what they are: " + "; ".join(odd[:8])
                       + (f"; and {len(odd) - 8} more" if len(odd) > 8 else "")
                       + ". The drill-downs show the class the dashboard gives it, with the Data Layer's wording beneath. A "
                         "derivative counts towards its group's whole-of-portfolio limit as what VFMC is owed on it, whatever "
                         "its class."}]


def _check(page: dict, lines: list[dict], classes: dict, total: np.ndarray, clients: dict, problems: list[str],
           rules: list[dict]) -> dict:
    months = page["months"]
    worst, where = 0.0, ""
    for k, m in enumerate(months):
        gap = abs(sum(ln["w"][k] for ln in lines) - total[k])
        if gap > worst:
            worst, where = gap, f"the total, {label(m)}"
        for c, v in classes.items():
            gap = abs(sum(ln["w"][k] for ln in lines if ln["cls"] == c) - v[k])
            if gap > worst:
                worst, where = gap, f"{c}, {label(m)}"
    k = len(months) - 1
    share = lambda pick: sum(ln["w"][k] for ln in lines if pick(ln)) / total[k] * 100 if total[k] else 0.0
    ext = share(lambda ln: ln["kind"] in ("fund", "mandate"))
    inn = share(lambda ln: ln["kind"] == "internal")
    cl = clients.get(months[-1], {})
    cgap = abs(sum(cl.values()) - total[k]) if cl else None
    linked = sum(1 for g in page["groups"] if g["linked"])
    status = "pass" if worst < 1.0 and (cgap is None or cgap < 1e6) else ("note" if worst < 1e3 else "warn")
    detail = (f"{len(lines)} exposure lines under {sum(1 for p in page['parents'] if p['kind'] == 'external')} external "
              f"managers, VFMC and the structure, {label(months[0])} to {label(months[-1])}, add up to the total "
              f"VFMC tree and each of its asset classes in every month (largest difference ${worst:,.0f}"
              + (f", {where}" if where and worst >= 1 else "") + f"). In {label(months[-1])} external managers run "
              f"{ext:.1f}% of ${total[k] / 1e9:,.1f}bn, VFMC's own strategies {inn:.1f}% and the structure the rest"
              + (f"; the clients add up to the total within ${cgap / 1e6:,.1f}m" if cgap is not None else "")
              + f". {linked} manager groups are linked to their companies' securities and derivatives"
              + ("" if rules else " (data/manager_groups.json is missing, so none are)") + ".")
    if problems:
        status = "warn" if status == "pass" else status
        detail += " The framework's configuration is incomplete: " + "; ".join(problems[:4]) + (
            f" and {len(problems) - 4} more" if len(problems) > 4 else "") + "."
    return {"id": "limits", "title": "MCRF limits", "status": status, "detail": detail}
