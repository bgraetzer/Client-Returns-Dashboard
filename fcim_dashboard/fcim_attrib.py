"""Asset-class attribution of the FCIM + VIF total, month by month, and the State Street cross-check.

Each month the total's official return R splits into contributions that add up exactly:
  FCIM classes            FCIM's share x class opening value / FCIM opening value x the class's return
  VIF classes             VIF's share x the Vault's contribution to VIF's return (from October 2023)
  VIF, before class data  VIF's share x VIF's return (September 2023, the month VIF was funded)
  Cash account            its share x its return, counted in Cash
  AAA overlay and WoP     whatever in FCIM's return its classes leave unexplained, plus FFLTDA and FFLTCA
  Rounding                R less all of the above (the parts are separately rounded official figures)
Net alpha (R less the benchmark B) splits the same way. Each holding adds its contribution less its weight
times its benchmark (selection). A holding with no benchmark in the Vault is measured against B; the overlay's
whole contribution counts as alpha. Allocation is each class's weight less its strategic asset allocation
(SAA), times its benchmark less B. Benchmark mix and timing is what the weighted benchmarks leave against B
after allocation: chiefly how each part's official benchmark weights its classes differently from the SAA.
With rounding it closes the sum exactly. Over a financial year or 12 months each month's items are scaled by
the total's growth to the month before; a compounding item and the difference to the official period figure
close the period exactly.
Weights and SAA are in per cent of the total; returns in per cent; contributions and alpha in percentage points.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

from fcim_series import fytd_link, julys, rolling
from fcim_vault import ATTR_FILE, month_ends

FCIM_TREE, VIF_TREE = "129089", "145594"
FCIM_FROM = "2019-10"  # FCIM's asset classes are in the Vault from here
VIF_CLASSES_FROM = "2023-10"  # the first month VIF held its asset classes for the whole month
TINY = 1e6  # dollars: a class holding less than this shows no return or benchmark
CLASSES = [  # key, name, family, FCIM entities, VIF entities
    ("AE", "Australian equities", "equities", ("DTEQAE",), ("FFLTAE",)),
    ("IE", "International equities", "equities", ("DTEQIE",), ("FFLTIE",)),
    ("IN", "Infrastructure", "real", ("DTRAIN",), ("FFLTIN",)),
    ("PT", "Property", "real", ("DTRAPT",), ("FFLTPT",)),
    ("HF", "Hedge funds", "alternatives", ("DTASHF",), ("FFLTHF",)),
    ("PC", "Private credit", "alternatives", ("DTCRPC",), ("FFLTPC",)),
    ("ED", "Emerging market debt", "alternatives", ("DTCRED",), ("FFLTED",)),
    ("IS", "Insurance", "alternatives", ("DTOTIS",), ("FFLTIS",)),
    ("PE", "Private equity", "alternatives", ("DTOTPE",), ()),
    ("OP", "Other strategies", "alternatives", ("DTOTOP",), ("FFLTOP", "FFOTOSAA")),
    ("IB", "Inflation-linked bonds", "defensive", ("DTCFIB",), ("FFLTIB",)),
    ("AB", "Australian bonds", "defensive", ("DTCFAB",), ("FFLTAB",)),
    ("UB", "US bonds", "defensive", ("DTCFUB",), ("FFLTUB",)),
    ("CH", "Cash", "cash", ("DTCFCH",), ("FFLTCH", "FFST")),
    ("OV", "AAA overlay and WoP", "overlay", ("DTOTSO", "DTOL"), ("FFLTDA", "FFLTCA")),
]
SS_FIELDS = {  # dashboard key: (State Street monthly column, financial-year-to-date column)
    "fund": ("RETURN_FUND_MONTHLY", "FISCAL_YTD_RETURN_FUND"),
    "target": ("RETURN_TARGET_MONTHLY", "FISCAL_YTD_RETURN_TARGET"),
    "allocation": ("TOTAL_ALLOCATION_MONTHLY", "FISCAL_YTD_TOTAL_ALLOCATION"),
    "selection": ("SELECTION_MONTHLY", "FISCAL_YTD_SELECTION"),
    "valueAdded": ("TOTAL_VALUE_ADDED_MONTHLY", "FISCAL_YTD_TOTAL_VALUE_ADDED"),
}
SS_PARTS = (("FCIM", "DTCAA"), ("VIF", "FFLTTCA"))


def _nz(a: np.ndarray) -> np.ndarray:
    return np.nan_to_num(a, nan=0.0)


def components(frames: dict, months: list[str], basis: str, t: dict) -> tuple[list[dict], np.ndarray]:
    """Every holding's weight, contribution, return and benchmark each month (NaN where it is not held).
    `sub` marks months where a Net of fees 2 benchmark stands in for a missing Net of fees 4 one."""
    n = len(months)
    idx = np.arange(n)
    on_f, on_v = idx >= months.index(FCIM_FROM), idx >= months.index(VIF_CLASSES_FROM)
    x, p = t["share"], t["parts"]
    fc, f5, vf = frames[(FCIM_TREE, basis)], frames[(FCIM_TREE, "505")], frames[(VIF_TREE, "505")]
    out, explained, dtol = [], np.zeros(n), np.zeros(n)

    def add(key, part, entity, bmv, w, c, b, saa=None, sub=None):
        held = ~np.isnan(bmv)
        out.append({"key": key, "part": part, "entity": entity, "bmv": bmv,
                    "w": np.where(held, w, np.nan), "c": np.where(held, c, np.nan), "b": np.where(held, b, np.nan),
                    "saa": np.zeros(n) if saa is None else np.where(held, _nz(saa), 0.0),
                    "sub": np.zeros(n, bool) if sub is None else held & sub})

    ov_f = next(f for k, _, _, f, _ in CLASSES if k == "OV")
    for key, _, _, fents, _ in CLASSES:
        for e in (fents if key != "OV" else ()):
            bmv = np.where(on_f, fc.get(e, "BMV_WITH_ACCRUALS"), np.nan)
            w = x["FCIM"] * bmv / p["FCIM"]["bmv"]
            b, b5 = fc.get(e, "Return - 1 Month"), f5.get(e, "Return - 1 Month")
            sub = np.isnan(b) & ~np.isnan(b5)
            add(key, "FCIM", e, bmv, w, w * fc.get(e, "ONE_MONTH_ROR"), np.where(sub, b5, b),
                x["FCIM"] * fc.get(e, "SAA"), sub)
            explained += _nz(out[-1]["c"])
    bmv = sum(_nz(fc.get(e, "BMV_WITH_ACCRUALS")) for e in ov_f)
    bmv = np.where(on_f & ~np.isnan(p["FCIM"]["r"]), bmv, np.nan)
    w = x["FCIM"] * bmv / p["FCIM"]["bmv"]
    add("OV", "FCIM", "+".join(ov_f), bmv, w, x["FCIM"] * p["FCIM"]["r"] - explained, np.nan)
    dtol = _nz(fc.get("DTOL", "BMV_WITH_ACCRUALS") / p["FCIM"]["bmv"] * fc.get("DTOL", "ONE_MONTH_ROR"))
    for key, _, _, _, vents in CLASSES:
        for e in vents:
            bmv = np.where(on_v, vf.get(e, "BMV_WITH_ACCRUALS"), np.nan)
            add(key, "VIF", e, bmv, x["VIF"] * bmv / p["VIF"]["bmv"], x["VIF"] * vf.get(e, "ONE_MONTH_CTR"),
                vf.get(e, "Return - 1 Month"), x["VIF"] * vf.get(e, "SAA"))
    cash = p["CASH"]
    add("CH", "CASH", "DRCH001V", np.where(on_f, cash["bmv"], np.nan), x["CASH"], x["CASH"] * cash["r"], cash["b"])
    residual = np.where(on_f, p["FCIM"]["r"] - explained / x["FCIM"] - dtol, np.nan)
    return out, residual


def classes(comps: list[dict], n: int, B: np.ndarray) -> list[dict]:
    """Combine each class's holdings. Return is contribution over the weight of the holdings with a return;
    the benchmark shown is weighted over the holdings with a Vault benchmark. Alpha (selection) adds each
    holding's contribution less its weight times its benchmark; a holding with a return but no Vault benchmark
    (other than the overlay) is measured against the total benchmark B. Allocation is the class's weight less
    its SAA, times its benchmark (those holdings counted at B) less B."""
    out, B0 = [], _nz(B)
    for key, name, family, _, _ in CLASSES:
        z = {k: np.zeros(n) for k in ("w", "c", "wr", "wb", "wbw", "bw", "bww", "a", "dollars", "saa")}
        held, sub, nob = np.zeros(n, bool), np.zeros(n, bool), np.zeros(n, bool)
        for k in (c for c in comps if c["key"] == key):
            h = ~np.isnan(k["bmv"])
            hr = h & ~np.isnan(k["c"])
            hb = hr & ~np.isnan(k["b"])
            fill = hr & ~hb & (key != "OV")
            wb = np.where(hb, k["w"] * k["b"], np.where(fill, k["w"] * B0, 0.0))
            held |= h
            z["w"] += _nz(k["w"])
            z["dollars"] += _nz(k["bmv"])
            z["saa"] += k["saa"]
            z["c"] += np.where(hr, k["c"], 0.0)
            z["wr"] += np.where(hr, k["w"], 0.0)
            z["wb"] += wb
            z["wbw"] += np.where(hb | fill, k["w"], 0.0)
            z["bw"] += np.where(hb, k["w"] * k["b"], 0.0)
            z["bww"] += np.where(hb, k["w"], 0.0)
            z["a"] += np.where(hr, k["c"] - wb, 0.0)
            sub |= k["sub"] & hb
            nob |= fill & (np.abs(_nz(k["bmv"])) >= TINY)
        big = held & (np.abs(z["dollars"]) >= TINY) & (key != "OV")
        with np.errstate(divide="ignore", invalid="ignore"):
            r = np.where(big & (z["wr"] != 0), z["c"] / z["wr"], np.nan)
            b_all = np.where(z["wbw"] != 0, z["wb"] / z["wbw"], np.nan)
            b = np.where(big & (z["bww"] != 0), z["bw"] / z["bww"], np.nan)
        al = np.where(held & ~np.isnan(b_all) & ~np.isnan(B), (z["w"] * 100 - z["saa"]) / 100 * (b_all - B), 0.0)
        marks = ["".join(m for m, on in (("5", s), ("n", q)) if on) for s, q in zip(sub, nob)]
        out.append({"key": key, "name": name, "family": family, "held": held,
                    "w": np.where(held, z["w"] * 100, np.nan), "saa": np.where(held, z["saa"], np.nan),
                    "r": r, "b": b, "c": np.where(held, z["c"], np.nan), "a": np.where(held, z["a"], np.nan),
                    "al": np.where(held, al, np.nan), "wb": z["wb"],
                    "bmv": np.where(held, z["dollars"], np.nan), "marks": marks})
    return out


def window(items: np.ndarray, R: np.ndarray, B: np.ndarray, s: int, e: int):
    """Link monthly items (rows of `items`, in percentage points) over months s..e. Each month's item is scaled
    by the total's growth up to the month before; `compounding` collects B x (growth of R less growth of B)
    up to the month before. The linked items plus compounding equal the chain-linked R less B exactly."""
    gR = np.concatenate(([1.0], np.cumprod(1 + R[s:e + 1] / 100)))
    gB = np.concatenate(([1.0], np.cumprod(1 + B[s:e + 1] / 100)))
    linked = items[:, s:e + 1] @ gR[:-1]
    compounding = float(B[s:e + 1] @ (gR[:-1] - gB[:-1]))
    return linked, compounding, (gR[-1] - 1) * 100, (gB[-1] - 1) * 100


def linked(items: dict, R: np.ndarray, B: np.ndarray, months: list[str], first: int, span: int | None) -> dict:
    """Every item linked over the financial year to date (span None) or the last `span` months, for each
    month from `first`. Empty where the period starts before `first` or has a gap."""
    keys, n = list(items), len(months)
    rows = np.vstack([items[k] for k in keys])
    out = {k: np.full(n, np.nan) for k in keys + ["compounding", "r", "b"]}
    start = None
    for e in range(first, n):
        if span is None:
            start = e if months[e].endswith("-07") else start
            s = start
        else:
            s = e - span + 1
        if s is None or s < first:
            continue
        if np.isnan(rows[:, s:e + 1]).any() or np.isnan(R[s:e + 1]).any() or np.isnan(B[s:e + 1]).any():
            continue
        v, comp, r, b = window(rows, R, B, s, e)
        for k, x in zip(keys, v):
            out[k][e] = x
        out["compounding"][e], out["r"][e], out["b"][e] = comp, r, b
    return out


def attribution(frames: dict, months: list[str], basis: str, t: dict) -> dict:
    """The attribution of the total at one basis: monthly from October 2019, and linked over the financial
    year to date (from July 2020) and the last 12 months. Each set of items closes exactly on R less B."""
    n = len(months)
    idx = np.arange(n)
    first = months.index(FCIM_FROM)
    on_f = idx >= first
    comps, residual = components(frames, months, basis, t)
    R, B = t["r"], t["b"]
    cl = classes(comps, n, B)
    xv, pv = _nz(t["share"]["VIF"]), t["parts"]["VIF"]
    on_vb = on_f & (idx < months.index(VIF_CLASSES_FROM)) & (xv > 0) & ~np.isnan(pv["r"])
    vb = {"w": np.where(on_vb, xv * 100, np.nan), "r": np.where(on_vb, pv["r"], np.nan),
          "b": np.where(on_vb, pv["b"], np.nan), "c": np.where(on_vb, xv * pv["r"], np.nan)}
    vb_wb = np.where(on_vb, _nz(xv * pv["b"]), 0.0)
    vb["a"] = np.where(on_vb, vb["c"] - vb_wb, np.nan)
    total_c = sum(_nz(c["c"]) for c in cl) + _nz(vb["c"])
    balancing = np.where(on_f, sum(c["wb"] for c in cl) + vb_wb - B, np.nan)
    allocation = np.where(on_f, sum(_nz(c["al"]) for c in cl), np.nan)
    mix = balancing - allocation
    rounding = np.where(on_f, R - total_c, np.nan)
    selection = np.where(on_f, sum(_nz(c["a"]) for c in cl), np.nan)
    closes = (R - B) - (selection + _nz(vb["a"]) + allocation + mix + rounding)
    items = {f"a:{c['key']}": np.where(on_f, _nz(c["a"]), np.nan) for c in cl}
    items |= {f"al:{c['key']}": np.where(on_f, _nz(c["al"]), np.nan) for c in cl}
    items |= {"vif": np.where(on_f, _nz(vb["a"]), np.nan), "mix": mix, "rounding": rounding}
    periods = {}
    for name, span in (("fytd", None), ("1y", 12)):
        lk = linked(items, R, B, months, first, span)
        official = (t["rFytd"] - t["bFytd"]) if span is None else (t["r1y"] - t["b1y"])
        lk["toOfficial"] = official - (lk["r"] - lk["b"])
        lk["selection"] = sum(lk[f"a:{c['key']}"] for c in cl)
        lk["allocation"] = sum(lk[f"al:{c['key']}"] for c in cl)
        lk["closes"] = official - (lk["selection"] + lk["allocation"] + lk["vif"] + lk["mix"] + lk["rounding"]
                                   + lk["compounding"] + lk["toOfficial"])
        periods[name] = lk
    july = julys(months)
    for c in cl:
        c["rFytd"], c["bFytd"] = (fytd_link(c[k], july) for k in ("r", "b"))
        for k, span in (("1y", 12), ("3y", 36)):
            c["r" + k], c["b" + k] = (rolling(c[v], span) for v in ("r", "b"))
    return {"from": FCIM_FROM, "vifFrom": VIF_CLASSES_FROM, "classes": cl, "vifBlock": vb,
            "selection": selection, "allocation": allocation, "mix": mix, "rounding": rounding,
            "balancing": balancing, "residual": residual, "closes": closes, "periods": periods,
            "components": comps}


def benchmark_names(raw: Path) -> dict:
    """Each class's and part's benchmark description: State Street's latest non-empty BMK_NAME."""
    a = pd.read_csv(raw / ATTR_FILE, low_memory=False)
    if "BMK_NAME" not in a:
        return {}
    a = a.dropna(subset=["BMK_NAME"]).sort_values("endDate")
    last = a.groupby("entityId")["BMK_NAME"].last().astype(str).str.strip().to_dict()
    out = {key: next((last[e] for e in (*f, *v) if last.get(e)), None) for key, _, _, f, v in CLASSES}
    out |= {part: last.get(e) for part, e in SS_PARTS}
    return {k: v for k, v in out.items() if v}


def state_street(raw: Path, months: list[str]) -> dict:
    """State Street's gross (return type 513) attribution of FCIM and VIF's long-term portfolio, month and FYTD,
    and its contribution for FCIM's overlay. Shown beside the dashboard's net figures as a cross-check only."""
    a = pd.read_csv(raw / ATTR_FILE, low_memory=False)
    pos = {m: i for i, m in enumerate(months)}
    a = a.assign(_i=[pos.get(k, -1) for k in month_ends(a["endDate"]).str[:7]])
    a = a[a["_i"] >= 0]

    def arr(entity: str, column: str) -> np.ndarray:
        out, g = np.full(len(months), np.nan), a[a["entityId"] == entity]
        if column not in a:
            return out
        out[g["_i"].to_numpy(dtype=int)] = pd.to_numeric(g[column], errors="coerce").to_numpy(dtype=float)
        return out

    first = int(a["_i"].min()) if len(a) else len(months) - 1
    return {"from": months[first], "returnType": "513",
            "parts": {key: {"entity": e, "month": {k: arr(e, m) for k, (m, _) in SS_FIELDS.items()},
                            "fytd": {k: arr(e, f) for k, (_, f) in SS_FIELDS.items()}} for key, e in SS_PARTS},
            "overlay": arr("DTOTSO", "CONTRIBUTION_TO_RETURN_FUND_MONTHLY")}
