"""Monthly return series for the FCIM + VIF dashboard: the official total, its three parts and the clients.

Returns are in per cent, as the Data Vault publishes them, and every array lines up with the month list.
Each figure carries a one-letter source code:
  o  official, straight from the Vault
  x  official, but more than TOO_FAR away from the Vault's own monthly figures compounded (shown as published)
  f  filled from the matching official 1-month or financial-year-to-date figure
  c  computed by chain-linking official monthly returns
  d  a benchmark derived from the parts' official benchmarks (the total has no published benchmark)
  5  a Net of fees 2 figure standing in for a missing Net of fees 4 one
  p  provisional: estimated from State Street's daily figures until the official month is loaded
     (fcim_daily.py), or a period figure that includes such a month
  -  not available
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

from fcim_vault import CLIENTS, PERF_PULLS, month_ends, perf_file

SPLICE = "2023-07"  # the official FCIM + VIF total (DTFCIM2) starts; before it the total is FCIM alone
VIF_FROM = next(c["inception"][:7] for c in CLIENTS if c["code"] == "VIF")
TOP = "147482"
TOTAL, FCIM, VIF, CASH = "DTFCIM2", "DTCAA", "FFTLTCA", "DRCH001V"
COLS = {"r": "ONE_MONTH_ROR", "b": "Return - 1 Month", "rFytd": "FISCAL_YTD_ROR", "bFytd": "Return - Fiscal YTD",
        "r1y": "ONE_YEAR_TRAILING_ROR", "b1y": "Return - 1 Year",
        "r3y": "THREE_YEAR_TRAILING_ROR", "b3y": "Return - Annualized - 3 Year"}
PAIRS = (("r", "b"), ("rFytd", "bFytd"), ("r1y", "b1y"), ("r3y", "b3y"))
YEARS = (("r1y", "b1y", 12), ("r3y", "b3y", 36))
PARTS = [  # key, entity, name, first month, return type at either basis (None: the basis itself)
    ("FCIM", FCIM, "FCIM", None, None),
    ("VIF", VIF, "VIF", VIF_FROM, "505"),
    ("CASH", CASH, "Cash account", SPLICE, "505"),
]
FUNDED_SHARE = 0.01  # a part opening below 1% of its closing value was funded during the month
EMPTY = 1000.0  # dollars: opening and closing values both below this mean nothing was held that month
TOO_FAR = 0.10  # percentage points between an official period figure and its own monthly figures


class Frame:
    """One raw pull, read onto the dashboard's month list. Rows with a true `_prov` column are provisional
    (fcim_daily.py); `part` marks months whose provisional figures cover only part of the month."""

    def __init__(self, df: pd.DataFrame, months: list[str], part: np.ndarray | None = None):
        pos = {m: i for i, m in enumerate(months)}
        keys = month_ends(df["endDate"]).str[:7].to_numpy()
        df = df.assign(_i=[pos.get(k, -1) for k in keys])
        if "_prov" not in df:
            df = df.assign(_prov=False)
        df["_prov"] = df["_prov"].fillna(False).astype(bool)
        self.df = df[df["_i"] >= 0]
        self.months = months
        self.n = len(months)
        self.part = np.zeros(self.n, bool) if part is None else part
        self.rows = {e: g for e, g in self.df.groupby("entityId")}

    def get(self, entity: str, column: str) -> np.ndarray:
        out = np.full(self.n, np.nan)
        g = self.rows.get(entity)
        if g is not None:
            out[g["_i"].to_numpy(dtype=int)] = pd.to_numeric(g[column], errors="coerce").to_numpy(dtype=float)
        return out

    def prov(self, entity: str) -> np.ndarray:
        """Months where the entity's figures are provisional."""
        out = np.zeros(self.n, bool)
        g = self.rows.get(entity)
        if g is not None:
            out[g.loc[g["_prov"], "_i"].to_numpy(dtype=int)] = True
        return out

    def name(self, entity: str) -> str:
        g = self.rows.get(entity)
        return str(g["entityName"].iloc[-1]) if g is not None else entity


def load(raw: Path, latest: str, extra: dict | None = None, part: list[str] | tuple = (),
         through: str | None = None) -> tuple[list[str], dict]:
    """Every pull read onto the months from January 2010 to `latest`, or to the last month of `extra`:
    provisional rows (fcim_daily.py) for each (fund tree, return type), added after the official ones."""
    extra = extra or {}
    last = max([latest[:7], through or latest[:7],
                *(m for df in extra.values() for m in month_ends(df["endDate"]).str[:7])])
    months = [str(p) for p in pd.period_range("2010-01", last, freq="M")]
    mask = np.array([m in part for m in months])
    frames = {}
    for t, r, _, _ in PERF_PULLS:
        df = pd.read_csv(raw / perf_file(t, r), low_memory=False)
        if (t, r) in extra and len(extra[(t, r)]):
            df = pd.concat([df, extra[(t, r)].assign(_prov=True)], ignore_index=True)
        frames[(t, r)] = Frame(df, months, mask)
    return months, frames


def provisional(codes_: list[str], prov: np.ndarray) -> list[str]:
    """Code every figure from an entity's first provisional month on as provisional."""
    if not prov.any():
        return codes_
    p0 = int(np.flatnonzero(prov)[0])
    return [("p" if c != "-" else c) if i >= p0 else c for i, c in enumerate(codes_)]


def blank_years(s: dict, part: np.ndarray) -> None:
    """A part month has no 1-year or 3-year figures: they would mix a few days with whole months."""
    if not part.any():
        return
    for rk, bk, _ in YEARS:
        for k in (rk, bk):
            s[k] = np.where(part, np.nan, s[k])
            s["src"][k] = ["-" if q else c for c, q in zip(s["src"][k], part)]


def julys(months: list[str]) -> np.ndarray:
    return np.array([m.endswith("-07") for m in months])


def codes(values, code: str = "o") -> list[str]:
    return [code if v == v else "-" for v in values]  # v == v is False only for NaN


def fill_pair(m1: np.ndarray, fy: np.ndarray, july: np.ndarray):
    """Fill gaps in an official 1-month series from its FYTD series, and the other way round."""
    m1, fy = m1.copy(), fy.copy()
    c1, cf = codes(m1), codes(fy)
    for i in range(len(m1)):
        if np.isnan(m1[i]) and not np.isnan(fy[i]):
            if july[i]:
                m1[i], c1[i] = fy[i], "f"
            elif i and not np.isnan(fy[i - 1]):
                m1[i], c1[i] = ((1 + fy[i] / 100) / (1 + fy[i - 1] / 100) - 1) * 100, "f"
        if np.isnan(fy[i]) and not np.isnan(m1[i]):
            if july[i]:
                fy[i], cf[i] = m1[i], "f"
            elif i and not np.isnan(fy[i - 1]):
                fy[i], cf[i] = ((1 + fy[i - 1] / 100) * (1 + m1[i] / 100) - 1) * 100, "f"
    return m1, fy, c1, cf


def fytd_link(m1: np.ndarray, july: np.ndarray) -> np.ndarray:
    """Chain-link monthly returns from each July. Stays empty until a July with a full run of months."""
    out, acc = np.full(len(m1), np.nan), np.nan
    for i, v in enumerate(m1):
        if july[i]:
            acc = 1.0
        acc *= 1 + v / 100
        out[i] = (acc - 1) * 100
    return out


def rolling(m1: np.ndarray, n: int = 36) -> np.ndarray:
    """Chain-linked return over the last n months, annualised when n is over 12."""
    g, out = 1 + m1 / 100, np.full(len(m1), np.nan)
    for i in range(n - 1, len(m1)):
        w = g[i - n + 1:i + 1]
        if not np.isnan(w).any():
            out[i] = (np.prod(w) ** (12 / max(n, 12)) - 1) * 100
    return out


def prefer(official: np.ndarray, computed: np.ndarray, code: str):
    """Official figures wherever the Vault has them; the computed figure (with `code`) only to fill a gap.
    An official figure more than TOO_FAR from the computed one keeps its value but is coded x."""
    has = ~np.isnan(official)
    far = has & ~np.isnan(computed) & (np.abs(official - computed) > TOO_FAR)
    out = np.where(has, official, computed)
    return out, ["x" if f else ("o" if h else (code if c == c else "-")) for h, c, f in zip(has, computed, far)]


def series(frame: Frame, entity: str, months: list[str], start: str | None = None) -> dict:
    """An entity's official 1-month, FYTD, 1-year and 3-year return and benchmark, gaps filled where possible.
    `linked` keeps each period figure as the Vault's monthly figures compound, for the consistency checks."""
    july = julys(months)
    raw = {k: frame.get(entity, c) for k, c in COLS.items()}
    s = {"bmv": frame.get(entity, "BMV_WITH_ACCRUALS"), "emv": frame.get(entity, "EMV_WITH_ACCRUALS")}
    if start:
        cut = months.index(start)
        for a in (*raw.values(), *s.values()):
            a[:cut] = np.nan
    empty = (np.abs(np.nan_to_num(s["bmv"])) < EMPTY) & (np.abs(np.nan_to_num(s["emv"])) < EMPTY)
    for a in raw.values():
        a[empty] = np.nan  # nothing held that month (the cash account after August 2026)
    s["src"], s["linked"] = {}, {}
    for m, fy in (("r", "rFytd"), ("b", "bFytd")):
        s[m], filled, s["src"][m], _ = fill_pair(raw[m], raw[fy], july)
        link = fytd_link(s[m], july)
        s[fy], s["src"][fy] = prefer(raw[fy], np.where(np.isnan(link), filled, link), "f")
        s["linked"][fy] = link
    for rk, bk, n in YEARS:
        for k, m in ((rk, "r"), (bk, "b")):
            s["linked"][k] = rolling(s[m], n)
            s[k], s["src"][k] = prefer(raw[k], s["linked"][k], "c")
    prov = frame.prov(entity)
    s["prov"] = prov
    s["src"] = {k: provisional(v, prov) for k, v in s["src"].items()}
    blank_years(s, frame.part & prov)
    s["raw"] = raw
    return s


def disagreements(s: dict, months: list[str]) -> list[dict]:
    """Runs of months where an official period figure is coded x, with the largest gap in each run."""
    out = []
    for key, link in s["linked"].items():
        run = None
        for i, code in enumerate([*s["src"][key], "-"]):
            if code == "x":
                gap = float(s[key][i] - link[i])
                if run is None:
                    run = {"measure": key, "from": months[i], "to": months[i], "gap": gap}
                    out.append(run)
                run["to"] = months[i]
                run["gap"] = gap if abs(gap) > abs(run["gap"]) else run["gap"]
            else:
                run = None
    return out


def parts(frames: dict, months: list[str], basis: str) -> dict:
    return {key: series(frames[(TOP, rt or basis)], entity, months, start)
            for key, entity, _, start, rt in PARTS}


def shares(p: dict, whole: dict, post: np.ndarray) -> tuple[dict, list[int]]:
    """Each part's share of the total each month, from opening values (FCIM is the whole before the splice).

    A part funded during a month (VIF in September 2023) has almost no opening value but counts in the
    official total for the month. That month its share is the one the official total return implies."""
    bmv = {k: np.nan_to_num(v["bmv"]) for k, v in p.items()}
    tot = sum(bmv.values())
    safe = np.where(tot > 0, tot, 1.0)
    x = {k: np.where(post, v / safe, 0.0) for k, v in bmv.items()}
    x["FCIM"] = np.where(post, x["FCIM"], 1.0)
    funded = []
    vif, fcim, cash = p["VIF"], p["FCIM"], p["CASH"]
    for i in np.flatnonzero(post):
        closing = sum(np.nan_to_num(v["emv"][i]) for v in p.values())
        if not (vif["emv"][i] > FUNDED_SHARE * closing and bmv["VIF"][i] < FUNDED_SHARE * vif["emv"][i]):
            continue
        xc, rc, rf, rv = x["CASH"][i], np.nan_to_num(cash["r"][i]), fcim["r"][i], vif["r"][i]
        xv = (whole["r"][i] - rf * (1 - xc) - xc * rc) / (rv - rf) if rv != rf else np.nan
        if 0 < xv < 1 - xc:
            x["VIF"][i], x["FCIM"][i] = xv, 1 - xv - xc
            funded.append(i)
    return x, funded


def splice(pre: dict, post_s: dict, key: str, post: np.ndarray):
    vals = np.where(post, post_s[key], pre[key])
    src = [b if q else a for a, b, q in zip(pre["src"][key], post_s["src"][key], post)]
    return vals, src


def total(frames: dict, months: list[str], basis: str) -> dict:
    """The headline: official DTFCIM2 from July 2023 (FCIM alone before), against a derived benchmark."""
    july, n = julys(months), len(months)
    post = np.arange(n) >= months.index(SPLICE)
    p = parts(frames, months, basis)
    whole = series(frames[(TOP, basis)], TOTAL, months, start=SPLICE)
    x, funded = shares(p, whole, post)
    num, cover, gap = np.zeros(n), np.zeros(n), np.zeros(n)
    for k, v in p.items():
        has = ~np.isnan(v["b"])
        num += np.where(has, x[k] * np.nan_to_num(v["b"]), 0.0)
        cover += np.where(has, x[k], 0.0)
        gap += np.where(has, 0.0, x[k])
    derived = np.where(cover > 0, num / np.where(cover > 0, cover, 1.0), np.nan)
    t = {"src": {}}
    t["r"], t["src"]["r"] = splice(p["FCIM"], whole, "r", post)
    t["rFytd"], t["src"]["rFytd"] = splice(p["FCIM"], whole, "rFytd", post)
    t["b"] = np.where(post, derived, p["FCIM"]["b"])
    t["src"]["b"] = [("d" if v == v else "-") if q else s for v, q, s in zip(t["b"], post, p["FCIM"]["src"]["b"])]
    linked = {"bFytd": fytd_link(t["b"], july)}
    for rk, bk, months_n in YEARS:
        official = np.where(post, whole["raw"][rk], p["FCIM"][rk])
        t[rk], src = prefer(official, rolling(t["r"], months_n), "c")
        t["src"][rk] = [s if not q else c for s, c, q in zip(p["FCIM"]["src"][rk], src, post)]
        linked[bk] = rolling(t["b"], months_n)
    for key, values in linked.items():
        t[key] = np.where(post, values, p["FCIM"][key])
        t["src"][key] = [("d" if v == v else "-") if q else s
                         for v, q, s in zip(t[key], post, p["FCIM"]["src"][key])]
    t["bmv"] = np.where(post, whole["bmv"], p["FCIM"]["bmv"])
    t["emv"] = np.where(post, whole["emv"], p["FCIM"]["emv"])
    prov = np.where(post, whole["prov"] | p["FCIM"]["prov"] | p["VIF"]["prov"] | p["CASH"]["prov"], p["FCIM"]["prov"])
    t["prov"] = prov
    t["src"] = {k: provisional(v, prov) for k, v in t["src"].items()}
    blank_years(t, frames[(TOP, basis)].part & prov)
    t["share"], t["funded"], t["parts"], t["whole"] = x, funded, p, whole
    t["benchGap"] = gap  # share of the total whose benchmark is missing that month
    return t


def clients(frames: dict, months: list[str], basis: str) -> list[dict]:
    """Each client's official figures. With franking on, ESSDB and ESSSF use Net of fees 4 where the Vault
    has both the return and the benchmark for that period, and Net of fees 2 otherwise."""
    out = []
    for c in CLIENTS:
        start = c["inception"][:7] if c.get("inception") else None
        s5 = series(frames[(TOP, "505")], c["entity"], months, start)
        s9 = series(frames[(TOP, "509")], c["entity"], months, start) if basis == "509" and c.get("franking") else None
        row = {"code": c["code"], "entity": c["entity"], "franking": bool(c.get("franking")),
               "bmv": s5["bmv"], "src": {}}
        for a, b in PAIRS:
            if s9 is None:
                for k in (a, b):
                    row[k], row["src"][k] = s5[k], s5["src"][k]
                continue
            ok = ~np.isnan(s9[a]) & ~np.isnan(s9[b])
            for k in (a, b):
                row[k] = np.where(ok, s9[k], s5[k])
                row["src"][k] = [s if q else (("p" if f == "p" else "5") if f != "-" else "-")
                                 for s, f, q in zip(s9["src"][k], s5["src"][k], ok)]
        out.append(row)
    return out


def stamps(frames: dict, latest: str) -> dict:
    """When the Vault's latest official month was loaded, and its status flags (recorded, not acted on)."""
    rows = pd.concat([f.df[(f.df["_i"] == f.months.index(latest[:7])) & ~f.df["_prov"]] for f in frames.values()])
    flags = rows["statusFlag"].astype(str).value_counts().to_dict()
    return {"asat": str(pd.to_datetime(rows["ASAT"]).max().date()),
            "updated": str(pd.to_datetime(rows["updateTimestamp"]).max()),
            "statusFlags": {k: int(v) for k, v in flags.items()}}
