"""Manager lines for the FCIM + VIF dashboard's Managers tab: every asset class split into the managers and
strategies that run it, month by month, tied exactly to the asset-class attribution (Net of fees 2, 505).

Where the figures come from
  Holding trees   FCIM's holdings (fund tree 126088) and VIF's (145763): each asset class's holdings, with their
                  opening values, returns, benchmarks and contributions.
  Trust trees     the VFMC trusts those holdings invest in (LOOK below), looked through to the managers inside,
                  up to three levels (feeder trust, master trust, manager).
  DIM_ENTITY      each entity's long name, manager, and internal or external flag, to group lines by manager.

How a month splits
  Each class holding's share of its class part (FCIM or VIF) comes from the holding tree's contributions,
  scaled so they add to the attribution's own figure for the part: q = CTR x (part return / part CTR). Where
  that ratio is unstable the opening-value share is used instead, and what is left goes to "Flows and timing".
  A trust holding is looked through: each manager inside gets the holding's share of the class times its own
  share of the trust (its contribution, or opening-value share times return). What the managers leave of the
  holding's return is the trust's own costs and timing, except in trusts that hedge their currency at the unit
  level (HEDGED), where it is mostly the hedge and is shared across the trust's managers by value.
  Each line's weight is its share of the total (per cent), its contribution in percentage points of the total.
  A holding worth under $1m at the start of a month (being funded or wound up) has no weight to judge it by, so
  that month's contribution goes to "Transitions and implementation" and a manager's record starts with its
  first full month. A manager's last month, as it is wound up, goes there too. A holding named as a market
  exposure (futures that keep a class at its weight) is "Futures and overlays"; a synthetic exposure is VFMC's.
  Value added to the class is contribution less weight times the class benchmark; it splits into the manager's
  skill (against its own benchmark) and benchmark misfit (its own benchmark against the class's). The lines of
  a class add up exactly to the class's alpha in the attribution.
  Fees are each line's gross (501) less Net of fees 2 return times its weight, where the Vault shows both; the
  class fee those lines leave is VFMC's own and the trusts' costs.

Lines are merged across FCIM, VIF and sibling trusts by asset class and name, and grouped into parent managers
from DIM_ENTITY's manager description (a holding's own, or that of another holding with the same name), an
optional local override file (data/manager_map.json, never committed), or the name itself. Holdings DIM_ENTITY
flags internal, or whose names start with VFMC or describe a synthetic exposure, are VFMC's own strategies.
Official months are built and tied to the attribution; provisional months, including a part month to its latest
daily row, are estimated from the holdings' daily figures and are not tied, as the fund has no totals for them.
"""
from __future__ import annotations

import json
import re
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd

import fcim_attrib as fa
import fcim_vault as fv
from fcim_vault import label

HOLDING_TREES = {"126088": "FCIM", "145763": "VIF"}
# Trust holdings and the trust fund tree each is looked through to (feeder trusts to their master's tree).
LOOK = {
    "DTVF": "106506", "DTVZ": "106515", "FFAE003V": "106515",
    "DTVK": "105307", "DTVQ": "105304", "FFIE004V": "105304",
    "DTLVE1": "140701", "DTLVE2": "140702", "FFIE005V": "140702",
    "DTV9": "105300", "FFIE002V": "105300",
    "DTVG": "105302", "FFAB001V": "105302", "DTVI": "105308", "FFIB002V": "105308",
    "DTVU": "125935", "FFUB001V": "125935",
    "DTI2": "105269", "DTI4": "105298", "DTP1": "133111", "DTP2": "133112",
    "DTINIF1": "149642", "DTINIF2": "149665", "FFIN006V": "149665", "F1IN002V": "149664", "F2IN002V": "149664",
    "DTI7": "105296", "FFPC004V": "105296", "DTVALT": "140961", "FFPC003V": "140961",
    "DTH1": "156944", "DTH2": "156947", "FFHF006V": "156947", "H1HF001V": "156943", "H2HF001V": "156943",
    "DTHL": "156950", "DTOTOSAA": "158693", "FFOS003E": "158693",
}
TRUST_TREES = tuple(sorted(set(LOOK.values())))
# Trusts whose units are currency hedged while the managers inside are not: what the managers leave of the
# holding's return is mostly the hedge, so it is shared across them by value.
HEDGED = ("105269", "105298", "133111", "133112", "149642", "149665", "125935", "140961")
DEPTH = 3
FROM = "2019-07-31"
COLUMNS = ["entityId", "entityName", "endDate", "statusFlag", "RETURN_TYPE_CODE", "FUND_TREE_ID", "LEVEL_NUMBER",
           "SEQUENCE_NUM", "NODE_ID", "PARENT_NODE_ID", "BMV_WITH_ACCRUALS", "ONE_MONTH_ROR", "Return - 1 Month",
           "ONE_MONTH_CTR"]
ENTITY_COLUMNS = ["EntityId", "EntityName", "EntityLongName", "Manager Code", "ManagerDesc", "Int/Ext Fund Manager",
                  "Fund Type (Trust/Mandate)", "AssetClassDesc", "InceptionDate"]
ENTITY_FILE = "mgr_entities.csv"
MAP_FILE = "manager_map.json"
BASIS = "505"


def tree_file(rt: str) -> str:
    return f"mgr_trees_{rt}.csv"


FILES = (tree_file(BASIS), tree_file("501"), ENTITY_FILE)


def tree_sql(rt: str, start: str, end: str) -> str:
    cols = ", ".join(f'"{c}"' for c in COLUMNS)
    trees = ", ".join(f"'{t}'" for t in (*HOLDING_TREES, *TRUST_TREES))
    return (f"SELECT {cols} FROM SSC_PERFORMANCE_VDM(fromeffectivedate='{start}', toeffectivedate='{end}', "
            f"FUND_TREE_ID=[{trees}], perfFreqCode='M', RETURN_TYPE_CODE='{rt}')")


def entity_sql() -> str:
    return "SELECT * FROM DIM_ENTITY_VDM(entityType=['COMP','PORT'])"


def _years(start: str, end: str):
    """Financial-year chunks from start to end: the trust trees time out over the whole history at once."""
    s = pd.Timestamp(start)
    while s <= pd.Timestamp(end):
        fy_end = pd.Timestamp(year=s.year + (s.month >= 7), month=6, day=30)
        e = min(fy_end, pd.Timestamp(end))
        yield str(s.date()), str(e.date())
        s = e + pd.offsets.MonthEnd(1)


def pull(vault, raw: Path, to_month: str) -> list[dict]:
    """The holding and trust trees at Net of fees 2 and gross, and the entity details, for the Managers tab."""
    out = []
    keep = set()
    for rt in (BASIS, "501"):
        parts, secs, sqls = [], 0.0, []
        for s, e in _years(FROM, to_month):
            df, sql, t = fv._run(vault, lambda end, r=rt, st=s: tree_sql(r, st, end), e)
            parts.append(df)
            secs += t
            sqls.append(sql)
        df = pd.concat([p for p in parts if not p.empty], ignore_index=True)
        missing = [c for c in COLUMNS if c not in df.columns]
        if df.empty or missing:
            raise RuntimeError("the manager trees returned " + (f"no {', '.join(missing)}" if missing else "no rows"))
        df.to_csv(raw / tree_file(rt), index=False)
        keep |= set(df["entityId"].dropna())
        last = fv.month_ends(df["endDate"]).max()
        print(f"  manager trees, type {rt}: {len(df):>6} rows to {label(last)} ({secs:.0f} s)")
        out.append({"file": tree_file(rt), "tree": ", ".join((*HOLDING_TREES, *TRUST_TREES)),
                    "returnType": rt if rt == BASIS else "501 (gross)",
                    "use": "the Managers tab: FCIM's and VIF's holdings and the VFMC trusts they invest in, looked "
                           "through to each manager (queried a financial year at a time)",
                    "sql": sqls[0], "rows": len(df), "seconds": round(secs, 1), "lastMonth": last})
    df, sql, secs = fv._run(vault, lambda end: entity_sql(), to_month)
    df = df[df["EntityId"].isin(keep)]
    df = df[[c for c in ENTITY_COLUMNS if c in df.columns]].drop_duplicates("EntityId", keep="last")
    df.to_csv(raw / ENTITY_FILE, index=False)
    print(f"  entity details: {len(df):>6} entities ({secs:.0f} s)")
    out.append({"file": ENTITY_FILE, "tree": "none (entity details)", "returnType": "none",
                "use": "the Managers tab: each holding's long name and manager, to group lines into managers",
                "sql": sql, "rows": len(df), "seconds": round(secs, 1), "lastMonth": None})
    return out


# ---------------------------------------------------------------------------------------------------------------
# Building the lines

TINY = fa.TINY
SMALL = 1e6  # dollars: a line holding less than this shows no return of its own
ABSURD = 50.0  # per cent a month: a holding return or contribution beyond this is a data error, taken as nil
TOO_BIG = 1.0  # percentage points a month: a gross less net gap beyond this is a data error, not a fee
MIN_CTR = 0.002  # a class contribution smaller than this is too small to scale its holdings' contributions by
STABLE = (0.5, 2.0)  # the class's contribution over its return, against its value share, within this to scale by
HOLDING = {"FCIM": "126088", "VIF": "145763"}
HEDGE, FUTURES, TRANSITION, COSTS, FLOWS = ("Currency hedging", "Futures and overlays",
                                            "Transitions and implementation", "Trust costs and timing",
                                            "Flows and timing")
NOT_ITEMISED, NOT_LOOKED, OVERLAY = "Not itemised", "Trusts not looked through", "AAA overlay and WoP"
STRUCTURE = [  # bucket, words in a holding's name or manager that make it part of the structure, not a manager
    (HEDGE, r"currency hedging|\bfx hedging|\bhedging account"),
    # A holding named as a market exposure (futures held to keep a class at its weight) is implementation; a
    # synthetic exposure is a VFMC strategy (SYNTHETIC). Only the name, before " | ", is read.
    (FUTURES, r"future|\bswaps?\b|overlay|equiti[sz]|derivative|^(?![^|]*\bsynthetic\b)[^|]*\bexposure\b"),
    (TRANSITION, r"transition|implementation|\butility\b"),
    (COSTS, r"\bfees?\b|expense"),
]
INTERNAL_NAME = r"^(vfmc|victorian funds)\b"
SYNTHETIC = r"\bsynthetic\b"  # every synthetic exposure DIM_ENTITY flags is VFMC's own
STRUCTURE_PARENT, INTERNAL_PARENT = "Implementation and timing", "VFMC"
LEGAL = {"ltd", "limited", "pty", "plc", "inc", "llc", "lp", "llp", "sa", "ag", "nv", "co", "corp", "corporation",
         "the", "and"}
GENERIC = {"capital", "management", "managers", "manager", "partners", "partner", "fund", "funds", "investment",
           "investments", "investors", "asset", "assets", "global", "group", "trust", "vfmc", "australia",
           "australian", "wholesale", "property", "infrastructure", "first", "new", "advisors", "advisers", "real",
           "estate", "equity", "equities", "credit", "income", "international", "pacific", "asia", "class",
           "series", "unit", "units", "a", "b", "i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "lp"}
# Legal words cut from the end of a manager's name for display, and the descriptive words a short label drops.
LEGAL_TAIL = r"\s+(?:pty|ltd|limited|llc|inc|llp|lp|l\.\s?p|plc|&\s*co|co|australia)\.?$"
DESCRIPTIVE = {"management", "investment", "investments", "capital", "partners", "group", "associates", "advisors",
               "advisers", "investors", "asset", "funds", "fund", "global", "international", "infrastructure",
               "property", "pacific", "trust", "wholesale", "class", "no"}
NUMBERED = r"^(?:no\.?\d*|\d+|[ivx]+)$"


def _key(text) -> str:
    """A manager's grouping key: the first distinctive word of its name, lower case."""
    toks = [t for t in re.sub(r"[^a-z0-9 ]", " ", str(text).lower()).split() if t not in LEGAL]
    for t in toks:
        if t not in GENERIC and not t.isdigit() and len(t) > 1:
            return t[:-1] if t.endswith("s") and len(t) > 4 else t
    return toks[0] if toks else ""


def _display(text: str) -> str:
    """A manager's name as shown: up to its first comma, without trailing legal words ("Pty Ltd", "LLC", "& Co",
    a trailing "Australia"), and with an all-capitals name of several words in title case, acronyms kept."""
    text = re.sub(r"\s+", " ", str(text)).strip().split(",")[0].strip()
    if text.isupper() and " " in text:
        text = " ".join(w if len(w) <= 3 and w.lower() not in LEGAL else w.capitalize() for w in text.split())
    while True:
        cut = re.search(LEGAL_TAIL, text, re.I)
        if not cut or not text[:cut.start()].strip():
            return text
        text = text[:cut.start()].strip()


def _short(name: str) -> str:
    """A short label for charts: the name without trailing descriptive words ("Asset Management", "Partners",
    "Fund No. 2"), as long as a distinctive word of three letters or more is left."""
    words = name.split()
    while len(words) > 1:
        last = words[-1].lower().strip(".")
        if last not in DESCRIPTIVE and not re.match(NUMBERED, last):
            break
        rest = [re.sub(r"[^a-z0-9]", "", w.lower()) for w in words[:-1]]
        if not any(len(w) >= 3 and w not in GENERIC and w not in LEGAL for w in rest):
            break
        words = words[:-1]
    return " ".join(words)


def _near(a: str, b: str) -> bool:
    """Whether two keys are at most one letter apart (an insertion, deletion or substitution)."""
    if abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        return sum(x != y for x, y in zip(a, b)) <= 1
    a, b = (a, b) if len(a) < len(b) else (b, a)
    i = 0
    while i < len(a) and a[i] == b[i]:
        i += 1
    return a[i:] == b[i + 1:]


def _norm(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(text).lower()).strip()


def _read_trees(raw: Path, rt: str) -> pd.DataFrame | None:
    path = raw / tree_file(rt)
    if not path.exists():
        return None
    d = pd.read_csv(path, low_memory=False)
    num = ["LEVEL_NUMBER", "SEQUENCE_NUM", "NODE_ID", "PARENT_NODE_ID", "BMV_WITH_ACCRUALS", "ONE_MONTH_ROR",
           "Return - 1 Month", "ONE_MONTH_CTR"]
    d = d.assign(**{c: pd.to_numeric(d[c], errors="coerce") for c in num})
    tree = pd.to_numeric(d["FUND_TREE_ID"], errors="coerce").fillna(0).astype("int64").astype(str).to_numpy()
    d = d.assign(tree=tree, m=fv.month_ends(d["endDate"]).str[:7].to_numpy(),
                 entityId=d["entityId"].fillna("").astype(str).to_numpy(), _nob=d["Return - 1 Month"].isna())
    # A node can come twice in a month with different benchmarks: keep the row that has one.
    return d.sort_values(["tree", "m", "NODE_ID", "_nob"]).drop_duplicates(["tree", "m", "NODE_ID"])


class _Tree:
    """One fund tree in one month, in tree order: SEQUENCE_NUM walks the tree depth first, so a node's
    descendants are the rows after it down to the next row at its level or above. Some intermediate nodes are
    missing from the Vault, so a leaf is a node no row names as its parent."""

    def __init__(self, g: pd.DataFrame):
        g = g.sort_values("SEQUENCE_NUM")
        self.e = g["entityId"].tolist()
        self.lvl = g["LEVEL_NUMBER"].to_numpy(float)
        parents = set(g["PARENT_NODE_ID"].dropna().tolist())
        self.leaf = np.array([nd not in parents for nd in g["NODE_ID"].tolist()])
        self.bmv = g["BMV_WITH_ACCRUALS"].to_numpy(float)
        self.r = g["ONE_MONTH_ROR"].to_numpy(float)
        self.b = g["Return - 1 Month"].to_numpy(float)
        self.ctr = g["ONE_MONTH_CTR"].to_numpy(float)
        self.r1 = g["r501"].to_numpy(float)
        self.b1 = g["b501"].to_numpy(float)
        self.pos = {}
        for i, e in enumerate(self.e):
            self.pos.setdefault(e, i)
        self.root = int(np.argmin(np.nan_to_num(self.lvl, nan=99)))

    def below(self, i: int) -> range:
        j = i + 1
        while j < len(self.e) and not self.lvl[j] <= self.lvl[i]:
            j += 1
        return range(i + 1, j)


def load_trees(raw: Path) -> dict | None:
    """{(fund tree, month): _Tree} at Net of fees 2, with each row's gross return and benchmark alongside."""
    net = _read_trees(raw, BASIS)
    if net is None:
        return None
    gross = _read_trees(raw, "501")
    if gross is not None:
        gross = (gross[["tree", "m", "entityId", "ONE_MONTH_ROR", "Return - 1 Month"]]
                 .drop_duplicates(["tree", "m", "entityId"])
                 .rename(columns={"ONE_MONTH_ROR": "r501", "Return - 1 Month": "b501"}))
        net = net.merge(gross, on=["tree", "m", "entityId"], how="left")
    else:
        net = net.assign(r501=np.nan, b501=np.nan)
    return {k: _Tree(g) for k, g in net.groupby(["tree", "m"], sort=False)}


def provisional_trees(raw: Path, daily: dict | None, spans: list[dict], cap: str) -> dict:
    """{(fund tree, month): _Tree} for each provisional month: the latest official trees' structure
    with each node's opening value from its first daily row and its returns estimated the way fcim_daily
    estimates a holding's (gross month to date plus its usual gap to Net of fees 2, and its benchmark from the
    daily figures or its month-end history). Contributions are left out, so each leaf counts at its opening
    weight times its return. A node with no daily rows counts as nothing, so its class's share falls to flows.
    In a part month only nodes with a row on its latest day count, as in fcim_daily.estimate."""
    import fcim_daily as fd  # here, not at the top: fcim_daily is only needed for provisional months
    net, gross = _read_trees(raw, BASIS), _read_trees(raw, "501")
    whole = list(spans)
    if net is None or gross is None or daily is None or not whole:
        return {}
    cols = ["entityId", "m", fd.R, fd.B]
    off = net[net["m"] <= cap[:7]][cols].drop_duplicates(["entityId", "m"], keep="last")
    grs = gross[gross["m"] <= cap[:7]][cols].drop_duplicates(["entityId", "m"], keep="last")
    if off.empty:
        return {}
    gaps = fd._gaps(off, grs, cap[:7])
    last = net[net["m"] == off["m"].max()]
    nob = set(last.loc[last[fd.B].isna(), "entityId"])
    d_all, out = daily["daily"], {}
    for sp in whole:
        d = d_all[(d_all["m"] == sp["month"]) & (d_all["day"] <= sp["asof"])]
        if not sp.get("complete"):
            d = d[d["entityId"].isin(set(d.loc[d["day"] == sp["asof"], "entityId"]))]
        by = {e: g for e, g in d.groupby("entityId")}
        est = {e: fd._naive(by[e], off, e, cap[:7], sp["share"], gaps.get(e, {}), e not in nob)
               for e in set(last["entityId"]) if e in by}
        for tree, g in last.groupby("tree", sort=False):
            g = g.copy()
            x = [est.get(e) for e in g["entityId"]]
            gr = [np.nan_to_num(gaps.get(e, {}).get("r", np.nan)) * sp["share"] for e in g["entityId"]]
            gb = [np.nan_to_num(gaps.get(e, {}).get("b", np.nan)) * sp["share"] for e in g["entityId"]]
            g["BMV_WITH_ACCRUALS"] = [v["bmv"] if v else np.nan for v in x]
            g["ONE_MONTH_ROR"] = [v["r"] if v else np.nan for v in x]
            g["Return - 1 Month"] = [v["b"] if v else np.nan for v in x]
            g["r501"] = [v["r"] - a if v else np.nan for v, a in zip(x, gr)]
            g["b501"] = [v["b"] - a if v else np.nan for v, a in zip(x, gb)]
            g["ONE_MONTH_CTR"] = np.nan
            g["m"] = sp["month"]
            t = _Tree(g)
            # A node with no daily row of its own is the sum of the leaves below it that have one (in a part
            # month, where the class aggregates can lag, every such node; otherwise just the root).
            t.bmv = t.bmv.copy()
            for j in (range(len(t.e)) if not sp.get("complete") else [t.root]):
                if not t.leaf[j] and not np.isfinite(t.bmv[j]):
                    t.bmv[j] = np.nansum([t.bmv[k] for k in t.below(j) if t.leaf[k]]) or np.nan
            out[(tree, sp["month"])] = t
    return out


def load_entities(raw: Path) -> dict:
    path = raw / ENTITY_FILE
    if not path.exists():
        return {}
    e = pd.read_csv(path, low_memory=False, dtype=str)
    out = {}
    for row in e.to_dict("records"):
        get = lambda k: (str(row.get(k)).strip() if row.get(k) is not None and str(row.get(k)) not in ("nan", "") else "")
        out[get("EntityId")] = {"name": get("EntityLongName") or get("EntityName"), "manager": get("ManagerDesc"),
                                "code": get("Manager Code"), "who": get("Int/Ext Fund Manager").upper(),
                                "type": get("Fund Type (Trust/Mandate)").upper()}
    return out


def load_map(folder: Path) -> dict:
    """The optional local override (never committed): {"entities": {entity: parent}, "names": {words in a
    holding's name, lower case: parent}, "rename": {parent as found: parent to show}}."""
    path = folder / MAP_FILE
    if not path.exists():
        return {"entities": {}, "names": {}, "rename": {}}
    m = json.loads(path.read_text(encoding="utf-8-sig"))
    return {"entities": m.get("entities", {}), "names": {k.lower(): v for k, v in m.get("names", {}).items()},
            "rename": m.get("rename", {})}




class _Lines:
    """Every month's manager lines, merged by asset class and name."""

    SUMS = ("w", "c", "v", "rw", "rww", "bw", "bww", "f", "fw", "seen", "own", "hedged", "dollars")

    def __init__(self, trees: dict, ents: dict, n: int):
        self.trees, self.ents, self.n = trees, ents, n
        self.lines = {}

    def info(self, e: str) -> dict:
        return self.ents.get(e) or {"name": e, "manager": "", "code": "", "who": "", "type": ""}

    def bucket(self, e: str, cls: str | None = None) -> str | None:
        """The structure bucket a holding belongs to, or None for a manager or a VFMC strategy. An external
        manager's trust is never structure, whatever its name ("... Transition Fund"), and in Cash the utility
        account is the cash itself."""
        i = self.info(e)
        if i["who"].startswith("EXT") and i["type"] == "TRUST":
            return None
        text = f"{i['name']} | {i['manager']}".lower()
        found = next((name for name, pat in STRUCTURE if re.search(pat, text)), None)
        return None if found == TRANSITION and cls == "CH" else found

    def internal(self, e: str) -> bool:
        """Run by VFMC: DIM_ENTITY's internal or external flag where it has one, else a VFMC name or manager, or
        a synthetic exposure."""
        i = self.info(e)
        if i["who"].startswith("EXT"):
            return False
        return (i["who"] == "INTERNAL" or any(re.search(INTERNAL_NAME, s.lower()) for s in (i["name"], i["manager"]))
                or bool(re.search(SYNTHETIC, i["name"].lower())))

    def add(self, key: tuple, i: int, w: float, c: float, v: float, r: float, b: float, f: float, own: bool,
            meta: dict) -> None:
        ln = self.lines.get(key)
        if ln is None:
            ln = self.lines[key] = {"cls": key[0], "kinds": defaultdict(float), "bucket": meta.get("bucket"),
                                    "names": defaultdict(float), "entities": defaultdict(float),
                                    "held": np.zeros(self.n, bool), **{k: np.zeros(self.n) for k in self.SUMS}}
        ln["held"][i] = True
        ln["kinds"][meta["kind"]] += abs(w) + 1e-12
        ln["w"][i] += w
        ln["c"][i] += c
        ln["v"][i] += v
        ln["dollars"][i] += meta.get("dollars", 0.0)
        if np.isfinite(r):
            ln["rw"][i] += w * r
            ln["rww"][i] += w
        if np.isfinite(b):
            ln["bw"][i] += w * b
            ln["bww"][i] += w
        if own:
            ln["own"][i] += abs(w)
        if meta.get("hedged"):
            ln["hedged"][i] += abs(w)
        if np.isfinite(f):
            ln["f"][i] += f
            ln["fw"][i] += abs(w)
            ln["seen"][i] += abs(w) if abs(f) > 1e-9 else 0.0
        ln["names"][meta["name"]] += abs(w) + 1e-12
        if meta.get("e"):
            ln["entities"][meta["e"]] += abs(w) + 1e-12

    def structure(self, cls: str, bucket: str, i: int, w: float, c: float, v: float, Bk: float, e=None) -> None:
        self.add((cls, "structure", bucket), i, w, c, v, np.nan, Bk, np.nan, False,
                 {"bucket": bucket, "name": bucket, "e": e, "kind": "structure"})

    def expand(self, e: str, u: float, q: float, row: tuple, month: str, depth: int, hedged: bool,
               cls: str) -> list[dict]:
        """A holding with share u of its class holding and contribution q to that holding's return, looked
        through to the managers inside if it is a VFMC trust. `row` is its own (return, gross return,
        benchmark, gross benchmark)."""
        tree = LOOK.get(e)
        if tree is None or depth >= DEPTH:
            return [{"e": e, "u": u, "q": q, "row": row, "hedged": hedged, "fx": 0.0, "depth": depth}]
        t = self.trees.get((tree, month))
        whole = t.bmv[t.root] if t is not None else np.nan
        if t is None or not abs(whole) >= TINY:
            return [{"e": None, "bucket": NOT_LOOKED, "u": u, "q": q, "of": e}]
        out = []
        inner = hedged or tree in HEDGED
        for j in t.below(t.root):
            if not t.leaf[j]:
                continue
            bmv = t.bmv[j]
            ul = bmv / whole if np.isfinite(bmv) else 0.0
            ok = np.isfinite(bmv) and abs(bmv) >= TINY and np.isfinite(t.r[j]) and abs(t.r[j]) <= ABSURD
            qt = t.ctr[j] if np.isfinite(t.ctr[j]) else (ul * t.r[j] if ok else 0.0)
            if not np.isfinite(qt) or abs(qt) > ABSURD:
                qt = 0.0
            out += self.expand(t.e[j], u * ul, u * qt, (t.r[j], t.r1[j], t.b[j], t.b1[j]), month, depth + 1, inner,
                               cls)
        eps, rest = q - sum(x["q"] for x in out), u - sum(x["u"] for x in out)
        if tree in HEDGED:
            # The trust hedges its units while its managers report unhedged: what they leave of the holding's
            # return is chiefly the hedge, so it is shared across them by value, as the return each earned
            # once hedged.
            mine = [x for x in out if x.get("e") and self.bucket(x["e"], cls) is None]
            U = sum(x["u"] for x in mine)
            if U > 0:
                for x in mine:
                    x["q"] += eps * x["u"] / U
                    x["fx"] += eps / U
                eps = 0.0
        out.append({"e": None, "bucket": COSTS, "u": rest, "q": eps})
        return out

    def hedge(self, parts: list[dict], cls: str) -> None:
        """Share a class's own currency hedging accounts (in Hedge funds and Private credit) across the external
        managers they hedge, by value, as the trusts that hedge their units do. VFMC's own strategies and lines
        hedged already inside a trust take no share; with no one to share with, the hedge stays as structure."""
        hedges = [x for x in parts if x.get("e") and x["depth"] == 0 and self.bucket(x["e"], cls) == HEDGE]
        mine = [x for x in parts if x.get("e") and not x["hedged"] and self.bucket(x["e"], cls) is None
                and not self.internal(x["e"])]
        U = sum(x["u"] for x in mine)
        if not hedges or U <= 0:
            return
        q = sum(x["q"] for x in hedges)
        for x in mine:
            x["q"] += q * x["u"] / U
            x["fx"] += q / U
            x["hedged"] = True
        for x in hedges:
            x["q"] = 0.0

    def put(self, comp: dict, i: int, Bk: float, parts: list[dict]) -> None:
        """Record one class holding's split for one month: weights in per cent of the total, contributions and
        value added in percentage points of the total."""
        W, key, dollars = comp["w"][i], comp["key"], comp["bmv"][i]
        for x in parts:
            u, q = x["u"], x["q"]
            w, c, v = W * u * 100, W * q, W * (q - u * Bk)
            e = x.get("e")
            bucket = x.get("bucket") or (self.bucket(e, key) if e else None)
            if not bucket and not abs(dollars * u) >= SMALL:
                # A holding that starts the month all but empty, being funded or wound up: the month's
                # contribution is the transition's, and the manager's record starts with its first full month.
                bucket = TRANSITION
            if bucket:
                self.structure(key, bucket, i, w, c, v, Bk, e or x.get("of"))
                continue
            r5, r1, b5, b1 = x["row"]
            inf = self.info(e)
            inside = self.internal(e)
            kind = "internal" if inside else ("mandate" if inf["type"] == "MANDATE" else "fund")
            hedged = x["hedged"]
            if hedged:
                b_own, own = Bk, False
            elif np.isfinite(b5):
                b_own, own = b5, True
            elif np.isfinite(b1):
                b_own, own = b1, True
            else:
                b_own, own = Bk, False
            gap = r1 - r5
            f = W * u * gap if np.isfinite(gap) and abs(gap) <= TOO_BIG else np.nan
            r = r5 + x["fx"] if np.isfinite(r5) and abs(r5) <= ABSURD else np.nan
            name = inf["name"] or e
            # A manager's mandate and fund of the same name are one line.
            self.add((key, "internal" if inside else "external", _norm(name)), i, w, c, v, r, b_own, f, own,
                     {"name": name, "e": e, "hedged": hedged, "dollars": dollars * u, "kind": kind})

    def component(self, comp: dict, i: int, month: str, Bk: float) -> None:
        """Split one class holding (a component of the attribution) in one month into lines."""
        W, c, key, part = comp["w"][i], comp["c"][i], comp["key"], comp["part"]
        if part == "CASH":
            self.add((key, "internal", "cash account"), i, W * 100, c, c - W * Bk, c / W if W else np.nan, Bk,
                     np.nan, True, {"name": "Cash account", "e": comp["entity"], "dollars": comp["bmv"][i],
                                    "kind": "internal"})
            return
        t = self.trees.get((HOLDING[part], month))
        k = t.pos.get(comp["entity"]) if t is not None else None
        leaves = [j for j in t.below(k) if t.leaf[j]] if k is not None else []
        if not W or not leaves:
            self.structure(key, NOT_ITEMISED, i, W * 100, c, c - W * Bk, Bk, comp["entity"])
            return
        rhat = c / W
        bk, root = t.bmv[k], t.bmv[t.root]
        share = bk / root if np.isfinite(bk) and np.isfinite(root) and root else np.nan
        ratio = (t.ctr[k] / t.r[k] / share if np.isfinite(t.r[k]) and t.r[k] and np.isfinite(share) and share
                 else np.nan)
        if np.isfinite(t.ctr[k]) and abs(t.ctr[k]) > MIN_CTR and STABLE[0] <= ratio <= STABLE[1]:
            s = rhat / t.ctr[k]
        else:
            s = 1 / share if np.isfinite(share) and share else np.nan
        out = []
        for j in leaves:
            u = t.bmv[j] / bk if np.isfinite(t.bmv[j]) and np.isfinite(bk) and bk else 0.0
            ok = np.isfinite(t.bmv[j]) and abs(t.bmv[j]) >= TINY and np.isfinite(t.r[j]) and abs(t.r[j]) <= ABSURD
            q = t.ctr[j] * s if np.isfinite(t.ctr[j]) and np.isfinite(s) else (u * t.r[j] if ok else 0.0)
            if not np.isfinite(q) or abs(q) > ABSURD:
                q = 0.0
            out += self.expand(t.e[j], u, q, (t.r[j], t.r1[j], t.b[j], t.b1[j]), month, 0, False, key)
        out.append({"e": None, "bucket": FLOWS, "u": 1.0 - sum(x["u"] for x in out),
                    "q": rhat - sum(x["q"] for x in out)})
        self.hedge(out, key)
        self.put(comp, i, Bk, out)


def _prefix(names: list[str]) -> str:
    """The words the names share at the start, or empty."""
    words = [n.split() for n in names]
    out = []
    for group in zip(*words):
        if len({g.lower() for g in group}) > 1:
            break
        out.append(group[0])
    return " ".join(out)


def _parents(lines: list[dict], ents: dict, override: dict) -> list[dict]:
    """Group the lines into parent managers. Each external line's parent comes from, in order: the local
    override file, the manager DIM_ENTITY gives its holdings (or another holding of the same name: the trusts'
    holdings often have no manager of their own), or the first distinctive word of its name. That word counts as
    a mapped manager when DIM_ENTITY has a manager of that name with entities named after it, and a word one
    letter from a mapped manager's joins it ("Exmple" joins "Example"). The override file's renames apply before
    grouping, so two names renamed to one join."""
    skip = lambda m: (re.search(INTERNAL_NAME, m.lower()) or any(re.search(p, m.lower()) for _, p in STRUCTURE))
    rename = {_norm(k): v for k, v in override["rename"].items()}
    renamed = lambda *names: next((rename[_norm(n)] for n in names if n and _norm(n) in rename), None)
    firm = lambda m: renamed(m, _display(m)) or _display(m)
    namesake, known = defaultdict(lambda: defaultdict(int)), defaultdict(lambda: defaultdict(int))
    for inf in ents.values():
        m = inf["manager"]
        # A VFMC-branded mandate's manager description names the strategy, not a firm, so teaches nothing.
        if not m or skip(m) or re.search(INTERNAL_NAME, inf["name"].lower()):
            continue
        namesake[_norm(inf["name"])][m] += 1
        if _key(inf["name"]) in (_key(m), _key(firm(m))):
            known[_key(inf["name"])][firm(m)] += 1
    namesake = {k: max(v, key=v.get) for k, v in namesake.items()}
    known = {k: max(v, key=v.get) for k, v in known.items()}
    groups = {}
    for ln in lines:
        ln["name"] = max(ln["names"], key=ln["names"].get)
        size = float(np.abs(ln["w"]).sum()) + 1e-12
        if ln["kind"] == "structure":
            pk, show, how = "~structure", STRUCTURE_PARENT, "structure"
        elif ln["kind"] == "internal":
            pk, show, how = "~vfmc", INTERNAL_PARENT, "internal"
        else:
            hit = next((override["entities"][e] for e in ln["entities"] if e in override["entities"]), None)
            low = ln["name"].lower()
            hit = hit or next((v for s, v in override["names"].items() if s in low), None)
            mgr = defaultdict(float)
            for e, wt in ln["entities"].items():
                m = ents.get(e, {}).get("manager", "")
                if m and not skip(m):
                    mgr[m] += wt
            if not mgr:
                for nm, wt in ln["names"].items():
                    if _norm(nm) in namesake:
                        mgr[namesake[_norm(nm)]] += wt
            tok = _key(ln["name"])
            if hit:
                show, how = hit, "override"
            elif mgr:
                show, how = firm(max(mgr, key=mgr.get)), "manager"
            elif renamed(ln["name"]):
                show, how = renamed(ln["name"]), "override"
            elif tok in known:
                show, how = known[tok], "learned"
            else:
                show, how = None, "name"
            pk = (_key(show) or _norm(show)) if show else tok
        ln["how"] = how
        g = groups.setdefault(pk, {"shows": defaultdict(float), "names": [], "how": set(), "size": 0.0,
                                   "lines": []})
        if show:
            g["shows"][show] += size * (1e6 if how in ("override", "structure", "internal") else 1)
        g["names"].append(ln["name"])
        g["how"].add(how)
        g["size"] += size
        g["lines"].append(ln)
    named = [k for k, g in groups.items() if not k.startswith("~") and g["how"] - {"name"}]
    for k in [k for k, g in groups.items() if g["how"] == {"name"} and len(k) >= 6]:
        near = [m for m in named if len(m) >= 6 and _near(k, m)]
        if len(near) == 1:
            g, to = groups.pop(k), groups[near[0]]
            for ln in g["lines"]:
                ln["how"] = "near"
            to["names"] += g["names"]
            to["how"].add("near")
            to["size"] += g["size"]
            to["lines"] += g["lines"]
    out = []
    for pk, g in sorted(groups.items(), key=lambda kv: -kv[1]["size"]):
        if g["shows"]:
            name = max(g["shows"], key=g["shows"].get)
        elif len(set(g["names"])) == 1:
            name = g["names"][0]
        else:
            name = _prefix(g["names"]) or pk.title()
        name = renamed(name) or name
        kind = ("structure" if pk == "~structure" else "internal" if pk == "~vfmc" else "external")
        idx = len(out)
        out.append({"name": name, "short": _short(name) if kind == "external" else name, "kind": kind,
                    "mapped": g["how"] != {"name"}})
        for ln in g["lines"]:
            ln["parent"] = idx
    return out


def _cut(a: np.ndarray, s: int, e: int, dp: int) -> list:
    return [None if not np.isfinite(x) else round(float(x), dp) for x in a[s:e + 1]]


def part_components(frames: dict, months: list[str], at: dict, B: np.ndarray, partial: set[str],
                    top: str) -> tuple[dict, np.ndarray]:
    """The attribution's components and total benchmark with each part month filled from the holdings' own
    month-to-date figures, which the attribution leaves blank while the fund aggregates are missing. Each
    holding's weight is its opening value over the sum of all of them (its own opening value, or the month before's
    closing value), its contribution weight times its return where it has one (else it is not itemised), and the
    total benchmark the weighted benchmarks of those with one. The overlay has no return of its own this way, so it
    is not itemised. Only for the Managers tab: the totals stay blank."""
    idx = [i for i, m in enumerate(months) if m in partial]
    if not idx:
        return at, B
    src = {"FCIM": frames.get((fa.FCIM_TREE, BASIS)), "VIF": frames.get((fa.VIF_TREE, BASIS)),
           "CASH": frames.get((top, BASIS))}

    def col(part, e, c):
        f = src.get(part)
        if f is None:
            return np.full(len(months), np.nan)
        try:
            return sum(f.get(x, c) for x in e.split("+")) if "+" in e else f.get(e, c)
        except KeyError:
            return np.full(len(months), np.nan)

    comps = [{k: (v.copy() if isinstance(v, np.ndarray) else v) for k, v in c.items()} for c in at["components"]]
    B = B.copy()
    for i in idx:
        got = []
        for c in comps:
            e = c["entity"]
            op = col(c["part"], e, "BMV_WITH_ACCRUALS")[i]
            if not np.isfinite(op) and i:
                op = col(c["part"], e, "EMV_WITH_ACCRUALS")[i - 1]
            r = col(c["part"], e, "ONE_MONTH_ROR")[i] if c["key"] != "OV" else np.nan
            b = col(c["part"], e, "Return - 1 Month")[i] if c["key"] != "OV" else np.nan
            got.append((op, r, b))
        tot = sum(op for op, _, _ in got if np.isfinite(op))
        for c, (op, r, b) in zip(comps, got):
            held = np.isfinite(op) and tot
            w = op / tot if held else np.nan
            c["bmv"][i] = op if held else np.nan
            c["w"][i] = w
            c["c"][i] = w * r if held and np.isfinite(r) else np.nan
            c["b"][i] = b if held and np.isfinite(b) else np.nan
            c["saa"][i] = c["saa"][i - 1] if held and i else 0.0
            c["sub"][i] = False
        ww = [(c["w"][i], c["b"][i]) for c in comps if np.isfinite(c["w"][i]) and np.isfinite(c["b"][i])]
        sw = sum(w for w, _ in ww)
        B[i] = sum(w * b for w, b in ww) / sw if sw else np.nan
    return {**at, "components": comps}, B


def part_summary(at: dict, months: list[str], B: np.ndarray, partial: set[str]) -> dict:
    """For each part month, from part_components' figures: the fund's opening value, and each held class's weight
    (per cent) with its return and benchmark where every holding in it has a return (else null)."""
    num = lambda x, dp: round(float(x), dp) if np.isfinite(x) else None
    cl = fa.classes(at["components"], len(months), B)
    out = {}
    for i, m in enumerate(months):
        if m not in partial:
            continue
        held = [k for k in at["components"] if np.isfinite(k["bmv"][i])]
        classes = {}
        for c in cl:
            if not c["held"][i]:
                continue
            whole = c["key"] != "OV" and all(np.isfinite(k["c"][i]) for k in held if k["key"] == c["key"])
            classes[c["key"]] = {"w": num(c["w"][i], 4), "r": num(c["r"][i], 4) if whole else None,
                                 "b": num(c["b"][i], 4) if whole else None}
        out[m] = {"bmv": num(sum(k["bmv"][i] for k in held), 0), "classes": classes}
    return out


def build(raw: Path, months: list[str], official: np.ndarray, at: dict, B: np.ndarray, folder: Path,
          extra: dict | None = None, partial: set[str] = frozenset(), trees: dict | None = None):
    """The Managers tab's lines at Net of fees 2, and the check on how they tie to the attribution.
    `at` is the 505 attribution (fa.attribution), `B` the total's benchmark, `official` marks the months to build
    (official ones and provisional ones), and `extra` holds the provisional months' trees. `partial` names part
    months, whose components carry the holdings' own month-to-date figures (part_components) while the
    attribution's classes do not, so the check leaves them out. `trees` can pass trees already loaded
    (load_trees); the provisional months' are added to them."""
    trees = load_trees(raw) if trees is None else trees
    if trees is not None and extra:
        trees.update(extra)
    if trees is None:
        return None, {"id": "managers", "title": "Manager lines", "status": "note",
                      "detail": "The manager trees have not been pulled yet, so the Managers tab is empty. "
                                "Refresh online to fill it."}
    ents = load_entities(raw)
    n = len(months)
    L = _Lines(trees, ents, n)
    B0 = np.nan_to_num(B)
    first = months.index(fa.FCIM_FROM)
    on = [i for i in range(first, n) if official[i]]
    # Months the last pull of the trees reaches; later official months stay whole as "Not itemised".
    itemised = [i for i in on if (HOLDING["FCIM"], months[i]) in trees]
    if not itemised:
        return None, {"id": "managers", "title": "Manager lines", "status": "warn",
                      "detail": "The manager trees have no official months, so the Managers tab is empty. Refresh "
                                "online to fill it."}
    for i in on:
        for comp in at["components"]:
            if np.isnan(comp["bmv"][i]):
                continue
            W = float(np.nan_to_num(comp["w"][i]))
            if comp["key"] == "OV":
                c = comp["c"][i]
                if np.isfinite(c):
                    # The overlay's contribution is all value added; a return on its own small capital means
                    # nothing, so it shows none.
                    L.add(("OV", "internal", "overlay"), i, W * 100, c, c, np.nan, np.nan, np.nan, False,
                          {"name": OVERLAY, "e": comp["entity"], "dollars": comp["bmv"][i], "kind": "internal"})
                elif months[i] in partial:
                    L.structure("OV", NOT_ITEMISED, i, W * 100, 0.0, 0.0, np.nan, comp["entity"])
                continue
            Bk = comp["b"][i] if np.isfinite(comp["b"][i]) else B0[i]
            if not np.isfinite(comp["c"][i]):
                L.structure(comp["key"], NOT_ITEMISED, i, W * 100, 0.0, 0.0, Bk, comp["entity"])
                continue
            L.component(comp, i, months[i], Bk)
    # A manager's last month, when it is being wound up, is a transition too: money leaving during the month
    # makes the opening weight a poor measure of what it earned. The month moves whole (weight, contribution and
    # value added) to "Transitions and implementation", so each class still ties to the attribution. Only a
    # month followed by one the trees reach can be told to be a last month, and not by a provisional one, where a
    # manager can be missing only because its daily rows are.
    estimated = {m for _, m in (extra or {})}
    done = {i for i in itemised if months[i] not in estimated}
    nxt = {on[k]: on[k + 1] for k in range(len(on) - 1)}
    for key, ln in list(L.lines.items()):
        if key[1] == "structure" or key[0] == "OV" or key[2] == "cash account":
            continue
        for i in on:
            j = nxt.get(i)
            if not ln["held"][i] or j is None or j not in done or ln["held"][j]:
                continue
            w, c, v = ln["w"][i], ln["c"][i], ln["v"][i]
            Bk = (c - v) * 100 / w if w else 0.0
            e = max(ln["entities"], key=ln["entities"].get) if ln["entities"] else None
            L.structure(key[0], TRANSITION, i, w, c, v, Bk, e)
            for k in _Lines.SUMS:
                ln[k][i] = 0.0
            ln["held"][i] = False
    lines = sorted((ln for ln in L.lines.values() if ln["held"].any()),
                   key=lambda ln: ([c[0] for c in fa.CLASSES].index(ln["cls"]), -float(np.abs(ln["w"]).sum())))
    for ln in lines:
        ln["kind"] = max(ln["kinds"], key=ln["kinds"].get)
    parents = _parents(lines, ents, load_map(folder))
    full = [i for i in itemised if months[i] not in partial] or itemised
    check = _check(lines, parents, at, months, [i for i in on if months[i] not in partial] or on, full[-1])
    out = []
    for ln in lines:
        held = np.flatnonzero(ln["held"])
        s, e = int(held[0]), int(held[-1])
        with np.errstate(divide="ignore", invalid="ignore"):
            r = np.where((np.abs(ln["rww"]) > 1e-12) & (np.abs(ln["dollars"]) >= SMALL), ln["rw"] / ln["rww"], np.nan)
            b = np.where(np.abs(ln["bww"]) > 1e-12, ln["bw"] / ln["bww"], np.nan)
        f = np.where(ln["fw"] > 0, ln["f"], np.nan)
        size = float(np.abs(ln["w"]).sum()) or 1.0
        ents_top = sorted(ln["entities"], key=ln["entities"].get, reverse=True)[:6]
        out.append({"name": ln["name"], "parent": ln["parent"], "cls": ln["cls"], "kind": ln["kind"],
                    "bucket": ln["bucket"], "how": ln["how"], "entities": ents_top,
                    "own": round(float(ln["own"].sum()) / size, 3), "hedged": round(float(ln["hedged"].sum()) / size, 3),
                    "feeSeen": round(float(ln["seen"].sum()) / size, 3), "s": s,
                    "w": _cut(np.where(ln["held"], ln["w"], np.nan), s, e, 4), "c": _cut(ln["c"], s, e, 6),
                    "v": _cut(ln["v"], s, e, 6),
                    "r": _cut(r, s, e, 4), "b": _cut(b, s, e, 4), "f": _cut(f, s, e, 6)})
    page = {"from": months[on[0]], "to": months[itemised[-1]], "basis": BASIS, "parents": parents, "lines": out,
            "provisional": sorted({m for _, m in (extra or {})} & {months[i] for i in itemised}),
            "partial": sorted(set(partial) & {months[i] for i in itemised})}
    return page, check


def _check(lines: list[dict], parents: list[dict], at: dict, months: list[str], on: list[int], last: int) -> dict:
    """How the lines tie to the attribution, and how much of the total they explain by manager in `last`, the
    latest month the trees reach."""
    worst, where = 0.0, ""
    for c in at["classes"]:
        mine = [ln for ln in lines if ln["cls"] == c["key"]]
        total = sum(ln["v"] for ln in mine) if mine else np.zeros(len(months))
        for i in on:
            a = c["a"][i] if np.isfinite(c["a"][i]) else 0.0
            gap = abs(total[i] - a)
            if gap > worst:
                worst, where = gap, f"{c['name']}, {label(months[i])}"
    w = lambda pick: sum(ln["w"][last] for ln in lines if pick(ln))
    whole = w(lambda ln: True) or 1.0
    managed = w(lambda ln: ln["kind"] != "structure")
    unmapped = w(lambda ln: ln["kind"] in ("mandate", "fund") and not parents[ln["parent"]]["mapped"])
    residual = {b: sum(ln["w"][last] for ln in lines if ln["bucket"] == b)
                for b in (FUTURES, HEDGE, TRANSITION, COSTS, FLOWS, NOT_ITEMISED, NOT_LOOKED)}
    n_ext = sum(1 for p in parents if p["kind"] == "external")
    status = "pass" if worst < 1e-6 else ("note" if worst < 1e-3 else "warn")
    detail = (f"{len(lines)} lines under {n_ext} external managers, VFMC and the structure, "
              f"{label(months[on[0]])} to {label(months[last])}. In every month each asset class's lines add up to "
              f"its alpha in the attribution (largest difference {worst:.1e}pp{', ' + where if where else ''}). "
              f"In {label(months[last])} managers and VFMC strategies hold {managed / whole * 100:.1f}% of the "
              f"total; the rest is structure ("
              + ", ".join(f"{k.lower()} {v / whole * 100:.1f}%" for k, v in residual.items()
                          if abs(v / whole) >= 0.0005)
              + f"). External lines grouped by name alone, with no manager in DIM_ENTITY: "
              f"{unmapped / whole * 100:.1f}% of the total.")
    if last != on[-1]:
        status = "warn"
        detail += (f" The manager trees stop at {label(months[last])}, so later months are not split by manager: "
                   "refresh online to fill them.")
    return {"id": "managers", "title": "Manager lines", "status": status, "detail": detail}
