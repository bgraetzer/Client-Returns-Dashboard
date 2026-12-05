"""Fees by asset class for the FCIM + VIF dashboard's Fees tab, from the Vault's official monthly figures.

A holding's fee each month is its gross of fees return (return type 501) less its Net of fees 2 return (505), in
percentage points. An asset class's fee is its holdings' fees weighted by their opening values, over the holdings
that have both returns; its coverage is the share of the class's opening value those holdings make up, and its
dollars are each holding's fee times its opening value. Fees a pooled fund charges inside its unit price are in
both returns, so they are not in the difference: the fee is what the Vault takes off between the two.

Some Net of fees 2 benchmarks carry a fee allowance, a benchmark lowered by the fee the Vault expects. The
allowance is the gross benchmark less the Net of fees 2 one, weighted the same way, so gross alpha (gross return
less gross benchmark) is net alpha plus the fee less the allowance.

The total's fee is the official total's gross return less its Net of fees 2 one (DTFCIM2 from July 2023, FCIM
before), and its allowance is its parts' allowances weighted by their shares, as its benchmark is. The overlay
accounts are left out of the classes: their returns sit on small balances, so a fee rate on them means nothing.
Only official months count; provisional months have no fees.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

import fcim_attrib as fa
import fcim_series as fs
from fcim_vault import GROSS_PULLS, gross_file, label

NET = "505"
SKIP = ("OV",)
# Percentage points a month: a holding's gross less net return beyond this is taken as a data error, not a fee
# (more than 12% a year). Such a month counts as uncovered.
TOO_BIG = 1.0
# The fee check: the classes' fee dollars over the last LOOKBACK months should come to the total's own fee dollars
# to within this share (the overlay and rounding make up the rest).
LOOKBACK = 36
CLOSE = 0.15


def read(raw: Path, months: list[str]) -> dict | None:
    """The gross figures read onto the dashboard's months, or None if any fund tree's file is missing."""
    paths = {t: raw / gross_file(t) for t, _ in GROSS_PULLS}
    if not all(p.exists() for p in paths.values()):
        return None
    return {t: fs.Frame(pd.read_csv(p, low_memory=False), months) for t, p in paths.items()}


def _holdings(frames: dict, gross: dict, months: list[str]):
    """Every holding the attribution counts outside the overlay: class, part, entity, its net and gross figures,
    and the first month it counts."""
    first = {"FCIM": months.index(fa.FCIM_FROM), "VIF": months.index(fa.VIF_CLASSES_FROM),
             "CASH": months.index(fs.SPLICE)}
    for key, _, _, fents, vents in fa.CLASSES:
        if key in SKIP:
            continue
        for e in fents:
            yield key, "FCIM", e, frames[(fa.FCIM_TREE, NET)], gross[fa.FCIM_TREE], first["FCIM"]
        for e in vents:
            yield key, "VIF", e, frames[(fa.VIF_TREE, NET)], gross[fa.VIF_TREE], first["VIF"]
    yield "CH", "CASH", fs.CASH, frames[(fs.TOP, NET)], gross[fs.TOP], first["CASH"]


def _pair(net: fs.Frame, gross: fs.Frame, entity: str, column: str, live: np.ndarray) -> np.ndarray:
    """Gross less net for one column, NaN where either is missing, the month is out of range or the gap is absurd."""
    d = gross.get(entity, column) - net.get(entity, column)
    return np.where(live & (np.abs(d) <= TOO_BIG), d, np.nan)


def holdings(frames: dict, gross: dict, months: list[str], official: np.ndarray) -> list[dict]:
    """Each holding's monthly fee and allowance (percentage points), opening value and fee dollars."""
    idx, out = np.arange(len(months)), []
    for key, part, e, net, grs, first in _holdings(frames, gross, months):
        live = (idx >= first) & official
        bmv = np.where(live, net.get(e, "BMV_WITH_ACCRUALS"), np.nan)
        held = live & (np.abs(np.nan_to_num(bmv)) >= fa.TINY)
        if not held.any():
            continue
        fee = np.where(held, _pair(net, grs, e, "ONE_MONTH_ROR", live), np.nan)
        allow = np.where(held, _pair(net, grs, e, "Return - 1 Month", live), np.nan)
        out.append({"key": key, "part": part, "entity": e, "name": net.name(e), "bmv": np.where(held, bmv, np.nan),
                    "fee": fee, "allow": allow, "dollars": bmv * fee / 100})
    return out


def _weighted(rows: list[dict], field: str, n: int) -> tuple[np.ndarray, np.ndarray]:
    """Opening-value weighted average of a field over the holdings that have it, and their share of the value."""
    num, den, held = np.zeros(n), np.zeros(n), np.zeros(n)
    for h in rows:
        bmv = np.nan_to_num(h["bmv"])
        has = ~np.isnan(h[field]) & (bmv != 0)
        num += np.where(has, bmv * np.nan_to_num(h[field]), 0.0)
        den += np.where(has, bmv, 0.0)
        held += bmv
    with np.errstate(divide="ignore", invalid="ignore"):
        avg = np.where(den != 0, num / den, np.nan)
        cover = np.where(held != 0, den / held, np.nan)
    return avg, cover


def by_class(rows: list[dict], n: int) -> list[dict]:
    out = []
    for key, name, family, _, _ in fa.CLASSES:
        mine = [h for h in rows if h["key"] == key]
        if not mine:
            continue
        fee, cover = _weighted(mine, "fee", n)
        allow, _ = _weighted(mine, "allow", n)
        held = np.any([~np.isnan(h["bmv"]) for h in mine], axis=0)
        bmv = np.where(held, np.nansum([np.nan_to_num(h["bmv"]) for h in mine], axis=0), np.nan)
        dollars = np.where(held, np.nansum([np.nan_to_num(h["dollars"]) for h in mine], axis=0), np.nan)
        out.append({"key": key, "name": name, "family": family, "fee": fee, "allow": allow, "cover": cover,
                    "bmv": bmv, "dollars": np.where(np.isnan(fee), np.nan, dollars)})
    return out


def total(frames: dict, gross: dict, months: list[str], official: np.ndarray, t: dict) -> dict:
    """The total's fee (gross less Net of fees 2 return of the official total, FCIM before July 2023) and its
    allowance (its parts' benchmark allowances weighted by their shares, as the derived benchmark is)."""
    n = len(months)
    post = np.arange(n) >= months.index(fs.SPLICE)
    net, grs = frames[(fs.TOP, NET)], gross[fs.TOP]
    whole = np.where(post, grs.get(fs.TOTAL, "ONE_MONTH_ROR") - net.get(fs.TOTAL, "ONE_MONTH_ROR"), np.nan)
    fcim = grs.get(fs.FCIM, "ONE_MONTH_ROR") - net.get(fs.FCIM, "ONE_MONTH_ROR")
    fee = np.where(post, whole, fcim)
    num, cover = np.zeros(n), np.zeros(n)
    for key, entity, _, _, _ in fs.PARTS:
        a = grs.get(entity, "Return - 1 Month") - net.get(entity, "Return - 1 Month")
        x = np.nan_to_num(t["share"][key])
        has = ~np.isnan(a) & (x > 0)
        num += np.where(has, x * np.nan_to_num(a), 0.0)
        cover += np.where(has, x, 0.0)
    with np.errstate(divide="ignore", invalid="ignore"):
        allow = np.where(cover > 0.5, num / cover, np.nan)
    allow = np.where(post, allow, grs.get(fs.FCIM, "Return - 1 Month") - net.get(fs.FCIM, "Return - 1 Month"))
    ok = official & ~np.isnan(fee) & (np.abs(fee) <= TOO_BIG)
    fee = np.where(ok, fee, np.nan)
    return {"fee": fee, "allow": np.where(ok, allow, np.nan), "bmv": t["bmv"], "dollars": t["bmv"] * fee / 100}


def fees(raw: Path, frames: dict, months: list[str], official: np.ndarray, t: dict) -> dict | None:
    """Everything the Fees tab needs, or None without gross figures. `t` is the Net of fees 2 total."""
    gross = read(raw, months)
    if gross is None:
        return None
    n = len(months)
    rows = holdings(frames, gross, months, official)
    tot = total(frames, gross, months, official, t)
    has = ~np.isnan(tot["fee"])
    if not has.any():
        return None
    return {"from": months[int(np.flatnonzero(has)[0])], "to": months[int(np.flatnonzero(has)[-1])],
            "total": tot, "classes": by_class(rows, n), "holdings": rows}


def check(f: dict | None, months: list[str]) -> dict:
    """The classes' fee dollars against the total's own over the last LOOKBACK months both have."""
    title = "Fees by asset class add up to the total's fee"
    if not f:
        return {"id": "fees", "title": title, "status": "note",
                "detail": "The Vault's gross of fees figures were not pulled, so the Fees tab has no figures this "
                          "time. Refresh again to pull them."}
    tot = f["total"]["dollars"]
    parts = np.nansum([np.nan_to_num(c["dollars"]) for c in f["classes"]], axis=0)
    have = np.flatnonzero(~np.isnan(tot))[-LOOKBACK:]
    whole, split = float(np.nansum(tot[have])), float(parts[have].sum())
    gap = (split - whole) / whole if whole else 0.0
    cover = []
    for c in f["classes"]:
        cv = c["cover"][have]
        cv = cv[~np.isnan(cv)]
        if len(cv) and cv.mean() < 0.95:
            cover.append(f"{c['name']} {cv.mean() * 100:.0f}%")
    text = (f"Over the {len(have)} months from {label(months[have[0]])} to {label(months[have[-1]])}, "
            f"the asset classes' fees come to {100 + gap * 100:.1f}% of the total's own fee (gross less Net of fees 2 "
            f"return of the official total). The overlay accounts, which are left out of the classes, and rounding "
            f"make up the difference.")
    if cover:
        text += (" Some holdings have no gross figures, so their class's fee is the average of the rest: coverage "
                 "by opening value is " + ", ".join(cover) + ".")
    return {"id": "fees", "title": title, "status": "pass" if abs(gap) <= CLOSE else "note", "detail": text}
