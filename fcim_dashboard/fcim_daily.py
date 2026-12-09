"""Provisional figures for the months after the latest official month, from State Street's daily rows.

The Vault's official monthly figures arrive some weeks after each month end. Until then SSC_PERFORMANCE_VDM
has daily rows (status P, preliminary) for some holdings: the gross month-to-date return (fees are not taken
off daily) and each day's benchmark return. Each provisional month is built to the latest good day (below)
that the total, FCIM and VIF all have. If they have no good common day, only holdings available at the latest
recognised date are estimated and whole-fund figures are unavailable. Rows are shaped like the official ones:
  return     the gross month-to-date return, plus the holding's usual gap between its official return at
             the basis (Net of fees 2 or 4) and its official gross return: the average of the last 12
             official months, scaled by the share of the month gone
  benchmark  the daily benchmark returns compounded. A day with no benchmark yet counts at the holding's own
             gross return that day. A benchmark the Vault sets only at month end (every daily figure zero or
             missing) is the average of its last 12 official months, scaled by the share of the month gone;
             where Net of fees 4 has no such history, Net of fees 2's stands in, as it does in official months.
             A holding the Vault gives no benchmark keeps none, so it is measured against the total's
             benchmark as in official months, even though its daily rows carry one.
             FCIM's and VIF's benchmarks are their asset classes' estimates weighted by SAA, which is how the
             official ones are made (to within about 0.01pp a month). A client's is its own daily benchmark
             moved by as much as FCIM's estimate moves FCIM's.
  values     opening and closing values from the first and last daily rows of the month
  SAA        carried from the latest official month
State Street sometimes computes a combined holding's day (FCIM, VIF or the total) before the holdings it is
made of are final for that day, and does not compute it again. Such a day - written over an hour before its
parts, and more than 0.01pp away from them - is replaced by its parts' day returns weighted by the previous
day's closing values, and the combined month-to-date return and closing value move with it. FCIM's parts are
its five client accounts, VIF's the bottom holdings of its fund tree, and the total's FCIM, VIF and cash.
A combined holding State Street has not yet worked out for a day (FCIM and the total, early in a month, are
often the last it computes) is built the same way, from the first set of parts with nearly all their value
priced: FCIM from its client accounts, else the bottom holdings of its asset class tree.
The latest day or two are often not final: State Street writes a first figure the next business day and
corrects most of them the business day after. A provisional month runs to the latest good day, one on which
FCIM's and VIF's bottom holdings are nearly all priced and at least SETTLED_SHARE of their value was written
SETTLE_BDAYS or more business days after the day. Later days are left out, each with its reason.
The same build run on recent official months, from their own daily rows, measures how close it gets.
A provisional month drops out by itself once the Vault has the official month.
"""
from __future__ import annotations

import calendar
from pathlib import Path

import numpy as np
import pandas as pd

import fcim_attrib as fa
import fcim_series as fs
from fcim_vault import DAILY_FILE, DAILY_SOURCE, GROSS_TREES, PERF_COLUMNS, PERF_PULLS, gross_file, month_ends, perf_file

GAP_MONTHS = 12  # official months behind each holding's usual gap between net and gross returns
BENCH_MONTHS = 12  # official months behind a month-end-only benchmark's estimate (12 missed least, back-tested)
KEY = (fs.TOTAL, fs.FCIM, fs.VIF)  # a provisional month runs to the latest day all of these have
MEND_LAG_HOURS = 1  # a combined day written this long before its parts was computed too early...
MEND_TOLERANCE = 0.01  # ...if it is also more than this far (pp) from its parts' return that day
MEND_COVER = 0.99  # share of the parts' value that must have a figure that day before it is used
SETTLE_BDAYS = 2  # State Street's first figure for a day lands the next business day; the corrected one after
SETTLED_SHARE = 0.75  # share of FCIM's and VIF's bottom holdings past the first pass for a day to count (every
                      # official day since daily rows began has been at least 0.79)
R, B = "ONE_MONTH_ROR", "Return - 1 Month"
FCIM_CLASSES = tuple(e for k, _, _, f, _ in fa.CLASSES if k != "OV" for e in f)
VIF_CLASSES = tuple(e for k, _, _, _, v in fa.CLASSES if k != "OV" for e in v)
CLIENT_ENTITIES = tuple(c["entity"] for c in fs.CLIENTS if c["entity"] not in (fs.VIF,))
STATIC = ("entityName", "FUND_TREE_ID", "FUND_TREE_NAME", "LEVEL_NUMBER", "SEQUENCE_NUM", "NODE_ID",
          "PARENT_NODE_ID", "indexId", "BM_RETURN_TYPE_CODE", "RETURN_TYPE_CODE", "SAA")


def _month(values) -> np.ndarray:
    return month_ends(values).str[:7].to_numpy()


def read(raw: Path) -> dict | None:
    """The official, gross and daily rows a provisional build needs, or None if a file is missing."""
    paths = [raw / DAILY_FILE, *(raw / gross_file(t) for t in GROSS_TREES)]
    if not all(p.exists() for p in paths):
        return None
    perf = {(t, r): pd.read_csv(raw / perf_file(t, r), low_memory=False) for t, r, _, _ in PERF_PULLS}
    gross = {t: pd.read_csv(raw / gross_file(t), low_memory=False) for t in GROSS_TREES}
    daily = pd.read_csv(raw / DAILY_FILE, low_memory=False)
    if daily.empty:
        return None
    if "sourceName" in daily:
        daily = daily[daily["sourceName"] == DAILY_SOURCE]
    daily = daily.assign(day=pd.to_datetime(daily["endDate"]).dt.strftime("%Y-%m-%d"))
    daily = daily.assign(m=daily["day"].str[:7])
    daily = daily.sort_values(["entityId", "day", "updateTimestamp"]).drop_duplicates(["entityId", "day"], keep="last")
    for df in (*perf.values(), *gross.values()):
        df["m"] = _month(df["endDate"])
    return {"perf": perf, "gross": gross, "daily": daily}


def prepare(data: dict, month: str, cap: str) -> tuple[pd.DataFrame, dict, dict]:
    """A month's daily rows with missing combined days rebuilt from their parts, then too-early days mended.
    Returns the rows, the days rebuilt and the days mended, each by holding."""
    d = data["daily"][data["daily"]["m"] == month]
    d, rebuilt = fill(d, data["daily"], sources(data, cap))
    d, mended = mend(d, composites(data, cap))
    return d, rebuilt, mended


def _quality(d: pd.DataFrame, members: tuple) -> pd.DataFrame | None:
    """Per day, the share of the parts' value (at the previous day's close) with a figure, and the share
    whose figure was written at least SETTLE_BDAYS business days after the day, so is past the first pass."""
    x = d[d["entityId"].isin(members)].sort_values("day")
    if x.empty:
        return None
    parts = _parts_days(d, members)
    if parts is None:
        return None
    emv = x.pivot(index="day", columns="entityId", values="EMV_WITH_ACCRUALS").apply(pd.to_numeric, errors="coerce")
    opening = pd.to_numeric(x.groupby("entityId")["BMV_WITH_ACCRUALS"].first(), errors="coerce")
    w = emv.shift(1).ffill().fillna(opening).fillna(0.0)
    written = pd.to_datetime(x["updateTimestamp"], format="mixed").dt.strftime("%Y-%m-%d")
    lag = np.busday_count(np.array(x["day"].tolist(), dtype="datetime64[D]"),
                          np.array(written.tolist(), dtype="datetime64[D]"))
    ok = x.assign(ok=(lag >= SETTLE_BDAYS).astype(float)).pivot(index="day", columns="entityId", values="ok")
    settled = (w * ok.reindex_like(w).fillna(0.0)).sum(axis=1) / w.sum(axis=1).replace(0.0, np.nan)
    return pd.DataFrame({"cover": parts["cover"], "settled": settled})


def span_of(data: dict, month: str, cap: str) -> dict | None:
    """How far a month's daily rows go: the latest good day, whether that is the month's last business day,
    and the share of the month gone. A day is good once KEY all have it (rebuilt from parts where State
    Street has not yet computed a combined holding) and FCIM's and VIF's bottom holdings are near fully
    priced (MEND_COVER) and mostly past State Street's first pass (SETTLED_SHARE). The latest day or two
    usually fail: State Street writes a first figure the next business day and corrects most of them the day
    after. Bad days at the end of the month are left out, each with its reason."""
    d, rebuilt, _ = prepare(data, month, cap)
    k = d[d["entityId"].isin(KEY) & np.isfinite(pd.to_numeric(d[R], errors="coerce"))]
    have = k.groupby("day")["entityId"].agg(set)
    names = {fs.TOTAL: "total", fs.FCIM: "FCIM", fs.VIF: "VIF"}
    days = sorted(x for x, s in have.items() if len(s) == len(KEY))
    excluded = [] if not days else [{"day": str(x), "reason": "too few holdings priced yet for "
                 + ", ".join(names[e] for e in KEY if e not in have.get(x, set()))}
                for x in sorted(d["day"].unique()) if x > days[-1]]
    checks = [(name, _quality(d, leaves)) for name, leaves in
              (("FCIM", _leaves(data, fa.FCIM_TREE, cap)), ("VIF", _leaves(data, fa.VIF_TREE, cap))) if leaves]
    while days:
        day = days[-1]
        why = []
        for name, q in checks:
            row = q.loc[day] if q is not None and day in q.index else None
            if row is None or not row["cover"] >= MEND_COVER:
                why.append(f"{name}: only {0 if row is None else row['cover']:.0%} of holdings priced")
            elif not row["settled"] >= SETTLED_SHARE:
                why.append(f"{name}: only {row['settled']:.0%} of holdings past State Street's first figure")
        if not why:
            break
        excluded.insert(0, {"day": str(day), "reason": ", ".join(why)})
        days.pop()
    incomplete = not days
    if incomplete:
        # No good day that the total, FCIM and VIF share: the latest day with recognised holdings, alone.
        valid = np.isfinite(pd.to_numeric(d[R], errors="coerce"))
        recognised = set(KEY + CLIENT_ENTITIES + FCIM_CLASSES + VIF_CLASSES)
        days = sorted(d.loc[d["entityId"].isin(recognised) & valid, "day"].unique())
        excluded = []
        if not days:
            return None
    asof = str(days[-1])
    end = pd.Timestamp(month) + pd.offsets.MonthEnd(0)
    last_bd = str(np.busday_offset(end.strftime("%Y-%m-%d"), 0, roll="backward"))
    complete = asof >= last_bd
    n = calendar.monthrange(end.year, end.month)[1]
    rebuilt = {e: [x for x in v if x <= asof] for e, v in rebuilt.items()}
    return {"month": month, "asof": asof, "complete": bool(complete),
            "share": 1.0 if complete else int(asof[8:10]) / n, "days": len(days),
            "excluded": excluded, "rebuilt": {e: v for e, v in rebuilt.items() if v},
            "incomplete": incomplete}


def months_after(data: dict, latest: str) -> list[dict]:
    """Every month after the latest official one that the daily rows reach."""
    later = sorted(m for m in data["daily"]["m"].unique() if m > latest[:7])
    return [s for s in (span_of(data, m, latest[:7]) for m in later) if s]


def _history(df: pd.DataFrame, cap: str, n: int) -> pd.DataFrame:
    keep = sorted(m for m in df["m"].unique() if m <= cap)[-n:]
    return df[df["m"].isin(keep)]


def _gaps(off: pd.DataFrame, gross: pd.DataFrame, cap: str) -> dict:
    """Each holding's average official-at-the-basis less official-gross figure, return and benchmark."""
    o = _history(off, cap, GAP_MONTHS).drop_duplicates(["entityId", "m"]).set_index(["entityId", "m"])[[R, B]]
    g = _history(gross, cap, GAP_MONTHS).drop_duplicates(["entityId", "m"]).set_index(["entityId", "m"])[[R, B]]
    diff = o.apply(pd.to_numeric, errors="coerce") - g.reindex(o.index).apply(pd.to_numeric, errors="coerce")
    means = diff.groupby(level=0).mean()
    return {e: {"r": row[R], "b": row[B]} for e, row in means.iterrows()}


def _leaves(data: dict, tree: str, cap: str) -> tuple:
    """The bottom holdings of a fund tree, as at the latest official month to `cap`."""
    if (tree, "505") not in data.get("perf", {}):
        return ()
    v = _history(data["perf"][(tree, "505")], cap, 1)
    parents = set(v["PARENT_NODE_ID"].dropna())
    return tuple(sorted(set(v.loc[~v["NODE_ID"].isin(parents), "entityId"])))


def composites(data: dict, cap: str) -> tuple:
    """Each combined holding and the holdings it is made of, in the order they are mended."""
    return ((fs.FCIM, CLIENT_ENTITIES), (fs.VIF, _leaves(data, fa.VIF_TREE, cap)), (fs.TOTAL, (fs.FCIM, fs.VIF, fs.CASH)))


def sources(data: dict, cap: str) -> tuple:
    """Each combined holding and the sets of holdings it can be rebuilt from, in order of preference: FCIM
    from its client accounts, else the bottom of its asset class tree (the client accounts are sometimes the
    last rows State Street computes)."""
    return ((fs.FCIM, (CLIENT_ENTITIES, _leaves(data, fa.FCIM_TREE, cap))),
            (fs.VIF, (_leaves(data, fa.VIF_TREE, cap),)),
            (fs.TOTAL, ((fs.FCIM, fs.VIF, fs.CASH),)))


def fill(d: pd.DataFrame, daily: pd.DataFrame, srcs: tuple) -> tuple[pd.DataFrame, dict]:
    """A month's daily rows with each combined holding's missing days rebuilt from the first set of its parts
    that is near fully priced that day (MEND_COVER): the parts' day return weighted by the previous day's
    closing values, compounded into the month to date, and the closing value grown from the holding's last
    one. No benchmark is set, so its month counts as a month-end benchmark (FCIM's and VIF's are rebuilt from
    their asset classes anyway). Returns the rows and, for each holding rebuilt, the days."""
    done = {}
    for comp, sets in srcs:
        days = sorted(d["day"].unique())
        own = d[d["entityId"] == comp].set_index("day")
        missing = [x for x in days if x not in own.index]
        if not missing:
            continue
        parts = [p for p in (_parts_days(d, m) for m in sets) if p is not None]
        before = daily[(daily["entityId"] == comp) & (daily["m"] < d["m"].iloc[0])].sort_values("day")
        template = daily[daily["entityId"] == comp].tail(1)
        if template.empty or not parts:
            continue
        emv = (float(pd.to_numeric(before["EMV_WITH_ACCRUALS"], errors="coerce").iloc[-1]) if len(before) else np.nan)
        if emv != emv:
            first = d[d["entityId"].isin(sets[0]) & (d["day"] == days[0])]
            emv = float(pd.to_numeric(first["BMV_WITH_ACCRUALS"], errors="coerce").sum())
        bmv, mtd, new = emv, 0.0, []
        for x in days:
            if x in own.index:
                o = own.loc[x]
                mtd = float(pd.to_numeric(o[R], errors="coerce"))
                emv = float(pd.to_numeric(o["EMV_WITH_ACCRUALS"], errors="coerce"))
                if not new and x == days[0]:
                    bmv = float(pd.to_numeric(o["BMV_WITH_ACCRUALS"], errors="coerce"))
                continue
            p = next((p.loc[x] for p in parts if x in p.index and p.loc[x, "cover"] >= MEND_COVER), None)
            if p is None:
                break  # without enough parts this day, later days cannot be linked either
            r = float(p["r"])
            mtd = ((1 + mtd / 100) * (1 + r / 100) - 1) * 100
            open_ = emv
            emv = emv * (1 + r / 100)
            row = template.iloc[0].to_dict()
            row |= {"endDate": x, "day": x, "m": x[:7], "ASAT": x, "statusFlag": "P",
                    "updateTimestamp": p["stamp"].strftime("%Y-%m-%d %H:%M:%S"),
                    "ONE_DAY_ROR": r, R: mtd, "Return - 1 Day": np.nan,
                    "BMV_WITH_ACCRUALS": bmv if x == days[0] else open_, "EMV_WITH_ACCRUALS": emv}
            new.append(row)
        if new:
            d = pd.concat([d, pd.DataFrame(new)], ignore_index=True)
            done[comp] = [r["day"] for r in new]
    return d, done


def _parts_days(d: pd.DataFrame, members: tuple) -> pd.DataFrame | None:
    """The parts' day return (weighted by each part's closing value the day before), the share of their value
    with a figure that day, and when the latest of them was written."""
    x = d[d["entityId"].isin(members)].sort_values("day")
    if x.empty or not set(members).issubset(set(x["entityId"])):
        return None
    ret = x.pivot(index="day", columns="entityId", values="ONE_DAY_ROR").apply(pd.to_numeric, errors="coerce")
    emv = x.pivot(index="day", columns="entityId", values="EMV_WITH_ACCRUALS").apply(pd.to_numeric, errors="coerce")
    opening = pd.to_numeric(x.drop_duplicates("entityId").set_index("entityId")["BMV_WITH_ACCRUALS"], errors="coerce")
    if not np.isfinite(opening.reindex(members)).all():
        return None
    w = emv.shift(1).ffill().fillna(opening).fillna(0.0)
    total = w.sum(axis=1).replace(0.0, np.nan)
    return pd.DataFrame({"r": (w * ret.fillna(0.0)).sum(axis=1) / total,
                         "cover": (w * ret.notna()).sum(axis=1) / total,
                         "stamp": pd.to_datetime(x.groupby("day")["updateTimestamp"].max(), format="mixed")})


def mend(d: pd.DataFrame, comps: tuple) -> tuple[pd.DataFrame, dict]:
    """A month's daily rows with each combined holding's too-early days replaced from its parts (see the
    module docstring). Returns the rows and, for each holding mended, the days replaced."""
    d, done = d.copy(), {}
    for comp, members in comps:
        own = d[d["entityId"] == comp].sort_values("day")
        parts = _parts_days(d, members)
        if own.empty or parts is None:
            continue
        p = parts.reindex(own["day"])
        r_own = pd.to_numeric(own["ONE_DAY_ROR"], errors="coerce").to_numpy(dtype=float)
        mtd_own = pd.to_numeric(own[R], errors="coerce").to_numpy(dtype=float)
        lag = (p["stamp"].to_numpy() - pd.to_datetime(own["updateTimestamp"], format="mixed").to_numpy()) / np.timedelta64(1, "h")
        bad = ((lag > MEND_LAG_HOURS) & (p["cover"].to_numpy() >= MEND_COVER)
               & ~(np.abs(p["r"].to_numpy() - r_own) <= MEND_TOLERANCE))
        if not bad.any():
            continue
        k = int(np.flatnonzero(bad)[0])
        r = np.where(bad, p["r"].to_numpy(), r_own)
        base = 1 + (np.nan_to_num(mtd_own[k - 1]) / 100 if k else 0.0)
        mtd = mtd_own.copy()
        mtd[k:] = (base * np.cumprod(1 + np.nan_to_num(r[k:]) / 100) - 1) * 100
        emv = pd.to_numeric(own["EMV_WITH_ACCRUALS"], errors="coerce").to_numpy(dtype=float)
        idx = own.index
        d.loc[idx, "ONE_DAY_ROR"] = r
        d.loc[idx, R] = mtd
        d.loc[idx, "EMV_WITH_ACCRUALS"] = emv * (1 + mtd / 100) / (1 + mtd_own / 100)
        d.loc[idx[bad], "updateTimestamp"] = p["stamp"][bad].dt.strftime("%Y-%m-%d %H:%M:%S").to_numpy()
        done[comp] = [str(day) for day in own["day"].to_numpy()[bad]]
    return d, done


def _linked(v: pd.Series) -> float:
    return float((np.prod(1 + v.to_numpy(dtype=float) / 100) - 1) * 100)


def _naive(rows: pd.DataFrame, off: pd.DataFrame, entity: str, cap: str, share: float, gap: dict,
           bench: bool = True, alt: pd.DataFrame | None = None) -> dict:
    """One holding's estimate from its own daily rows (see the module docstring). `bench` is False for a
    holding the Vault gives no benchmark; `alt` (Net of fees 2) stands in for a month-end benchmark's history
    where `off` has none, as it does in official months."""
    mtd = pd.to_numeric(rows[R], errors="coerce").dropna()
    gross = mtd.iloc[-1] if len(mtd) else np.nan
    fee = share * np.nan_to_num(gap.get("r", 0.0))
    r = gross + fee
    day = pd.to_numeric(rows["Return - 1 Day"], errors="coerce")
    own = pd.to_numeric(rows["ONE_DAY_ROR"], errors="coerce")
    filled = 0
    if not bench:
        b, kind = np.nan, "none"  # no Vault benchmark: the official month measures it against the total's
    elif (day.dropna().abs() < 1e-12).all():
        hist = pd.to_numeric(_history(off[off["entityId"] == entity], cap, BENCH_MONTHS)[B], errors="coerce")
        if hist.isna().all() and alt is not None:
            hist = pd.to_numeric(_history(alt[alt["entityId"] == entity], cap, BENCH_MONTHS)[B], errors="coerce")
        b = share * hist.mean()
        kind = "month-end"
    else:
        b = _linked(day.fillna(own).fillna(0.0)) + share * np.nan_to_num(gap.get("b", 0.0))
        kind = "daily"
        filled = int((day.isna() & own.notna()).sum())
    return {"r": float(r), "b": float(b) if b == b else np.nan, "kind": kind,
            "gross": float(gross), "fee": float(fee), "b0": float(b) if b == b else np.nan, "filled": filled,
            "bmv": float(pd.to_numeric(rows["BMV_WITH_ACCRUALS"], errors="coerce").iloc[0]),
            "emv": float(pd.to_numeric(rows["EMV_WITH_ACCRUALS"], errors="coerce").iloc[-1])}


def _weighted(est: dict, saa: dict, members: tuple, strict: bool = False) -> float:
    if strict and any(saa.get(e, 0.0) > 0 and
                      (e not in est or not np.isfinite(est[e]["b"])) for e in members):
        return np.nan
    pairs = [(saa.get(e, 0.0), est[e]["b"]) for e in members if e in est and saa.get(e, 0.0) > 0 and est[e]["b"] == est[e]["b"]]
    w = sum(s for s, _ in pairs)
    return sum(s * b for s, b in pairs) / w if w > 0 else np.nan


def estimate(data: dict, span: dict, cap: str) -> dict:
    """Synthetic monthly rows for one month, for every (fund tree, return type) pull, using official figures
    to `cap` (YYYY-MM) only. Holdings with an official figure for the month already are left alone."""
    month, share = span["month"], span["share"]
    d, _, span["mended"] = prepare(data, month, cap)
    d = d[d["day"] <= span["asof"]]
    span["mended"] = {e: [x for x in v if x <= span["asof"]] for e, v in span["mended"].items()}
    span["mended"] = {e: v for e, v in span["mended"].items() if v}
    if span.get("incomplete"):
        current = set(d.loc[d["day"] == span["asof"], "entityId"])
        d = d[d["entityId"].isin(current)]
    by = {e: g for e, g in d.groupby("entityId")}
    est, rows_out, nodaily = {}, {}, {}
    for (tree, rt), off in data["perf"].items():
        last = _history(off, cap, 1)
        have = set(off.loc[(off["m"] == month) & off[R].notna(), "entityId"])
        gaps = _gaps(off, data["gross"][tree], cap)
        ref = _history(data["perf"].get((tree, "505"), off), cap, 1).drop_duplicates("entityId", keep="last")
        nob = set(ref.loc[pd.to_numeric(ref[B], errors="coerce").isna(), "entityId"])
        alt = data["perf"].get((tree, "505"))
        e_here = {}
        for e, row in last.drop_duplicates("entityId", keep="last").set_index("entityId").iterrows():
            if e in have:
                continue
            if e not in by:
                if rt == "505":
                    nodaily.setdefault(e, {"entity": e, "name": _label(e, row.get("entityName")),
                                           "value": _num(row.get("EMV_WITH_ACCRUALS"))})
                continue
            if span.get("incomplete") and not np.isfinite(gaps.get(e, {}).get("r", np.nan)):
                continue
            e_here[e] = {**_naive(by[e], off, e, cap, share, gaps.get(e, {}), e not in nob, alt), "row": row}
        est[(tree, rt)] = e_here
    for rt in ("505", "509"):
        fcim_tree, top = est.get((fa.FCIM_TREE, rt), {}), est.get((fs.TOP, rt), {})
        saa = _saa(data["perf"][(fa.FCIM_TREE, rt)], cap)
        b_fcim = _weighted(fcim_tree, saa, FCIM_CLASSES, strict=span.get("incomplete", False))
        for frame in (fcim_tree, top):
            if fs.FCIM in frame and b_fcim == b_fcim:
                naive = frame[fs.FCIM]["b"]
                frame[fs.FCIM]["b"], frame[fs.FCIM]["kind"] = b_fcim, "classes"
                if frame is top:
                    for c in CLIENT_ENTITIES:
                        if c in top and top[c]["b"] == top[c]["b"]:
                            top[c]["b"] += b_fcim - naive
                            top[c]["kind"] = "fcim"
    vif = est.get((fa.VIF_TREE, "505"), {})
    b_vif = _weighted(vif, _saa(data["perf"][(fa.VIF_TREE, "505")], cap), VIF_CLASSES,
                      strict=span.get("incomplete", False))
    for key in ((fa.VIF_TREE, "505"), (fs.TOP, "505"), (fs.TOP, "509")):
        if fs.VIF in est.get(key, {}) and (b_vif == b_vif or span.get("incomplete")):
            est[key][fs.VIF]["b"], est[key][fs.VIF]["kind"] = b_vif, "classes"
    vif_bmv = vif.get(fs.VIF, {}).get("bmv", np.nan)
    end = (pd.Timestamp(month) + pd.offsets.MonthEnd(0)).strftime("%Y-%m-%d")
    asat = str(d["ASAT"].max()) if "ASAT" in d and len(d) else span["asof"]
    stamp = str(d["updateTimestamp"].max()) if "updateTimestamp" in d and len(d) else span["asof"]
    for (tree, rt), e_here in est.items():
        out = []
        for e, x in e_here.items():
            row = {c: x["row"].get(c) for c in STATIC if c in x["row"]}
            ctr = x["bmv"] / vif_bmv * x["r"] if tree == fa.VIF_TREE and vif_bmv == vif_bmv and vif_bmv else np.nan
            row |= {"entityId": e, "endDate": end, "ASAT": asat, "updateTimestamp": stamp, "statusFlag": "P",
                    "BMV_WITH_ACCRUALS": x["bmv"], "EMV_WITH_ACCRUALS": x["emv"], R: x["r"], B: x["b"],
                    "ONE_MONTH_CTR": ctr, "benchmarkFrom": x["kind"]}
            out.append(row)
        cols = [c for c in PERF_COLUMNS if c not in ("ONE_MONTH_CTR",)] + ["ONE_MONTH_CTR", "benchmarkFrom"]
        rows_out[(tree, rt)] = pd.DataFrame(out, columns=cols)
    span["assumptions"] = _explain(est, cap, share, nodaily)
    return rows_out


def _num(v) -> float | None:
    v = pd.to_numeric(v, errors="coerce")
    return float(v) if v == v else None


def _text(v) -> str | None:
    return v if isinstance(v, str) and v.strip() else None


def _label(e: str, name) -> str:
    """A holding as the page names it: the total, FCIM, VIF, a client's code, or an asset class and its fund."""
    if e in _LABELS:
        return _LABELS[e]
    return _text(name) or e


_LABELS = ({e: f"{n}, FCIM" for _, n, _, f, _ in fa.CLASSES for e in f}
           | {e: f"{n}, VIF" for _, n, _, _, v in fa.CLASSES for e in v}
           | {c["entity"]: c["code"] for c in fs.CLIENTS}
           | {fs.TOTAL: "Total", fs.FCIM: "FCIM", fs.VIF: "VIF"})


def _explain(est: dict, cap: str, share: float, nodaily: dict) -> dict:
    """What a provisional month's figures assume, in numbers: for the total, FCIM, VIF and the clients on each
    basis, State Street's gross month to date, the fee and franking step added, and the benchmark and where it
    came from; the asset class benchmarks estimated from their history; the holdings whose missing daily
    benchmarks counted at their own return; and the holdings with no daily figures at all."""
    funds = {}
    for rt in ("505", "509"):
        top = est.get((fs.TOP, rt), {})
        funds[rt] = [{"entity": e, "name": _label(e, top[e]["row"].get("entityName")), "gross": _num(top[e]["gross"]),
                      "fee": _num(top[e]["fee"]), "r": _num(top[e]["r"]), "b": _num(top[e]["b"]),
                      "dailyB": _num(top[e]["b0"]), "from": top[e]["kind"]}
                     for e in KEY + CLIENT_ENTITIES if e in top]
    seen, month_end, filled = set(), [], []
    for (tree, rt), e_here in est.items():
        if rt != "505":
            continue
        for e, x in e_here.items():
            if e in seen:
                continue
            seen.add(e)
            name = _label(e, x["row"].get("entityName"))
            if x["kind"] == "month-end" and e in FCIM_CLASSES + VIF_CLASSES:
                month_end.append({"entity": e, "name": name, "b": _num(x["b"])})
            if x["filled"]:
                filled.append({"entity": e, "name": name, "days": x["filled"]})
    missing = sorted(nodaily.values(), key=lambda m: -(m["value"] or 0))
    return {"from": cap, "gapMonths": GAP_MONTHS, "benchMonths": BENCH_MONTHS, "share": share, "funds": funds,
            "monthEndBench": sorted(month_end, key=lambda m: m["entity"]),
            "benchFilled": sorted(filled, key=lambda m: -m["days"]), "noDaily": missing}


def _saa(off: pd.DataFrame, cap: str) -> dict:
    last = _history(off, cap, 1).drop_duplicates("entityId", keep="last")
    return dict(zip(last["entityId"], pd.to_numeric(last["SAA"], errors="coerce").fillna(0.0)))


def build(data: dict, latest: str) -> tuple[dict, list[dict]]:
    """Synthetic rows for every month after `latest` (YYYY-MM-DD) that the daily rows reach."""
    spans = months_after(data, latest)
    extra: dict = {}
    for s in spans:
        for key, df in estimate(data, s, latest[:7]).items():
            extra[key] = pd.concat([extra[key], df], ignore_index=True) if key in extra else df
    for s in spans:
        kinds = {}
        for (tree, rt), df in extra.items():
            if rt != "505":
                continue
            sel = df[_month(df["endDate"]) == s["month"]]
            for e, k in zip(sel["entityId"], sel["benchmarkFrom"]):
                kinds.setdefault(e, k)
        s["monthEnd"] = sorted(e for e, k in kinds.items() if k == "month-end" and e in FCIM_CLASSES + VIF_CLASSES)
    return extra, spans


def backtest(data: dict, latest: str, months: list[str], real: dict, n: int = 3) -> list[dict]:
    """The provisional method run on the last `n` official months that have daily rows, each from official
    figures to the month before only, against what the Vault then published (`real`: the official frames
    over `months`). Returns, per month and basis, [estimate, official] for the total, FCIM, VIF, the clients
    and the asset classes."""
    out = []
    official = sorted(m for m in data["daily"]["m"].unique() if m <= latest[:7])
    for month in official[-n:]:
        prior = months[months.index(month) - 1] if month in months else None
        span = span_of(_without(data, month), month, prior) if prior else None
        if not span or not span["complete"]:
            continue
        rows = estimate(_without(data, month), span, prior)
        res = {"month": month, "asof": span["asof"], "bases": {}}
        test = _frames(data, months, rows, month)
        i = months.index(month)
        for basis in ("509", "505"):
            t_est, t_off = fs.total(test, months, basis), fs.total(real, months, basis)
            a_est = fa.attribution(test, months, basis, t_est)
            a_off = fa.attribution(real, months, basis, t_off)

            def pair(e, o):
                return {k: [_f(e[k][i]), _f(o[k][i])] for k in ("r", "b", "rFytd", "bFytd")}

            res["bases"][basis] = {
                "total": pair(t_est, t_off),
                "parts": {k: pair(t_est["parts"][k], t_off["parts"][k]) for k in ("FCIM", "VIF")},
                "clients": {c["code"]: pair(c, o) for c, o in zip(fs.clients(test, months, basis),
                                                                  fs.clients(real, months, basis))},
                "classes": {c["key"]: {k: [_f(c[k][i]), _f(o[k][i])] for k in ("r", "b", "a")}
                            for c, o in zip(a_est["classes"], a_off["classes"]) if o["held"][i]},
            }
        out.append(res)
    return out


def _f(v) -> float | None:
    return None if v is None or not np.isfinite(v) else round(float(v), 6)


def accuracy(bt: list[dict]) -> dict:
    """The largest miss in the back-test, in percentage points, for each figure: return, benchmark and net
    alpha for the total, FCIM, VIF and the clients, and return and benchmark for the asset classes."""
    worst: dict = {}

    def see(key, est, off):
        if est is None or off is None:
            return
        worst[key] = max(worst.get(key, 0.0), abs(est - off))

    for res in bt:
        for b in res["bases"].values():
            groups = {"total": [b["total"]], "FCIM": [b["parts"]["FCIM"]], "VIF": [b["parts"]["VIF"]],
                      "clients": list(b["clients"].values())}
            for g, items in groups.items():
                for x in items:
                    for k in ("r", "b", "rFytd", "bFytd"):
                        see(f"{g}.{k}", *x[k])
                    if None not in (*x["r"], *x["b"]):
                        see(f"{g}.a", x["r"][0] - x["b"][0], x["r"][1] - x["b"][1])
            for c in b["classes"].values():
                for k in ("r", "b"):
                    see(f"classes.{k}", *c[k])
    return {k: round(v, 4) for k, v in worst.items()}


def _without(data: dict, month: str) -> dict:
    """The data with one official month and everything after it taken out of the official figures."""
    return {**data, "perf": {k: df[df["m"] < month] for k, df in data["perf"].items()},
            "gross": {k: df[df["m"] < month] for k, df in data["gross"].items()}}


def _frames(data: dict, months: list[str], rows: dict, month: str) -> dict:
    """Frames over `months` from the official rows, with `month` replaced by `rows`."""
    out = {}
    for key, df in data["perf"].items():
        df = df[df["m"] != month]
        if key in rows:
            df = pd.concat([df, rows[key]], ignore_index=True)
        out[key] = fs.Frame(df, months)
    return out
