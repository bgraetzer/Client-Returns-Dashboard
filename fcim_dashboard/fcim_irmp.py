"""Investment policy limits for the Fees, Portfolio and Insights tabs: asset-class ranges, which classes are hard
to trade, the alpha target, each client's SAA with any glide path, and capital market assumptions (CMAs).

They come from a local file, data/irmp_constraints.json, which is never committed: it holds the policy's own
figures. irmp_constraints.template.json shows its shape. Each part of the file is checked on its own; a part that
is missing or fails a check falls back to the default and the Checks section says why. Without the file the tabs
use defaults: no alpha target, each class within 10 points of its SAA, the unlisted classes as hard to trade, and
no CMAs (expected returns then come from the record alone).
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import numpy as np

import fcim_attrib as fa
import fcim_series as fs

HERE = Path(__file__).resolve().parent
PATH = HERE / "data" / "irmp_constraints.json"
KEYS = [c[0] for c in fa.CLASSES if c[0] != "OV"]
ILLIQUID = ["PT", "IN", "PC", "OP", "PE"]  # unlisted: priced by valuation, and slow to buy or sell
SEMI = ["HF"]  # redeemable, but on notice
MOVE = 2.0  # points of the total a year an unlisted class can be moved by, at most
SUM_TOLERANCE = 0.5  # points: a client SAA must add up to 100 within this
GAP = 1.0  # points: FCIM's SAA in the Vault should be within this of its clients' SAAs weighted by value
MONTH = re.compile(r"^\d{4}-\d{2}$")


def defaults() -> dict:
    return {"source": "default", "name": None, "alphaTarget": None, "alphaTargetText": None, "ranges": None,
            "illiquid": list(ILLIQUID), "semiLiquid": list(SEMI), "illiquidCap": None, "move": MOVE,
            "governance": None, "clients": None, "cma": None}


def _num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and np.isfinite(v)


def _ranges(raw, problems: list[str]):
    if raw is None:
        return None
    if not isinstance(raw, dict):
        problems.append("ranges should map each asset class to [lowest, highest]")
        return None
    out = {}
    for k, v in raw.items():
        if k.startswith("_"):
            continue
        if k not in KEYS:
            problems.append(f"ranges: {k} is not an asset class the dashboard knows")
            continue
        if not isinstance(v, list) or len(v) != 2 or v == [None, None]:
            if v not in (None, [None, None]):
                problems.append(f"ranges: {k} should be [lowest, highest]")
            continue
        lo, hi = v
        if not (_num(lo) and _num(hi) and 0 <= lo <= hi <= 100):
            problems.append(f"ranges: {k} should run from 0 to 100 with the lowest first")
            continue
        out[k] = [float(lo), float(hi)]
    return out or None


def _keys(raw, name: str, fallback: list[str], problems: list[str]) -> list[str]:
    if raw is None:
        return list(fallback)
    if not isinstance(raw, list) or not all(k in KEYS for k in raw):
        problems.append(f"{name} should list asset classes the dashboard knows")
        return list(fallback)
    return list(raw)


def _clients(raw, problems: list[str]):
    if raw is None:
        return None
    if not isinstance(raw, dict):
        problems.append("clients should map each client code to its SAAs")
        return None
    out = {}
    for code, steps in raw.items():
        if code.startswith("_"):
            continue
        if not isinstance(steps, list):
            problems.append(f"clients: {code} should list its SAAs, earliest first")
            continue
        good = []
        for s in steps:
            saa = s.get("saa") if isinstance(s, dict) else None
            if not isinstance(saa, dict) or any(v is None for v in saa.values()):
                continue
            frm = s.get("from")
            if frm is not None and not (isinstance(frm, str) and MONTH.match(frm)):
                problems.append(f"clients: {code}'s 'from' should be a month such as 2025-07, or null")
                good = []
                break
            if not all(k in KEYS and _num(v) and v >= 0 for k, v in saa.items()):
                problems.append(f"clients: {code}'s SAA should give asset classes the dashboard knows, none below 0")
                good = []
                break
            if abs(sum(saa.values()) - 100) > SUM_TOLERANCE:
                problems.append(f"clients: {code}'s {s.get('label') or 'SAA'} adds up to {sum(saa.values()):g}, not 100")
                good = []
                break
            good.append({"from": frm, "label": str(s.get("label") or "SAA"),
                         "saa": {k: float(v) for k, v in saa.items()}})
        if good:
            out[code] = good
    return out or None


def _psd(r: np.ndarray) -> tuple[np.ndarray, bool]:
    """The correlation matrix, or the nearest one with no negative eigenvalues if it has any."""
    w, v = np.linalg.eigh(r)
    if w.min() >= -1e-10:
        return r, False
    fixed = v @ np.diag(np.clip(w, 1e-6, None)) @ v.T
    d = np.sqrt(np.diag(fixed))
    return fixed / np.outer(d, d), True


def _cma(raw, problems: list[str], notes: list[str]):
    """Class-level expected returns, volatilities and correlations. A class can blend several of the CMAs' asset
    classes: its return is the blend's, and its risk follows from their volatilities and correlations. The CMAs'
    foreign-currency asset (named by `currency`, else one called FX), which no class maps to, comes back as `fx`: its
    volatility and its correlation with each class, so a currency exposure can be added to the SAA's risk."""
    if raw is None:
        return None
    try:
        assets = {k: v for k, v in raw["assets"].items() if not k.startswith("_")}
        names = list(raw["corr"]["keys"])
        lower = raw["corr"]["lower"]
        cmap = {k: v for k, v in raw["map"].items() if not k.startswith("_")}
    except (KeyError, TypeError, AttributeError):
        problems.append("cma should have assets, corr (keys and lower) and map")
        return None
    if not all(isinstance(a, dict) for a in assets.values()):
        problems.append("cma: each asset should have a return and a volatility")
        return None
    if all(a.get("return") is None and a.get("vol") is None for a in assets.values()):
        return None  # left blank, as in the template
    if not all(_num(a.get("return")) and _num(a.get("vol")) and a["vol"] >= 0 for a in assets.values()):
        problems.append("cma: each asset needs a return and a volatility of 0 or more")
        return None
    if set(names) != set(assets) or len(names) != len(set(names)):
        problems.append("cma: corr keys should name each asset once")
        return None
    n = len(names)
    if not isinstance(lower, list) or len(lower) != n or any(
            not isinstance(row, list) or len(row) != k + 1 or not all(_num(x) for x in row) for k, row in enumerate(lower)):
        problems.append("cma: corr lower should be a lower triangle, one row per asset, ending with 1")
        return None
    r = np.eye(n)
    for p, row in enumerate(lower):
        for q, x in enumerate(row):
            r[p, q] = r[q, p] = x
    if np.any(np.abs(np.diag(r) - 1) > 1e-9) or np.any(np.abs(r) > 1):
        problems.append("cma: correlations should run from -1 to 1, with 1 down the diagonal")
        return None
    keys = []
    for k, blend in cmap.items():
        if k not in KEYS:
            problems.append(f"cma map: {k} is not an asset class the dashboard knows")
            return None
        if not isinstance(blend, dict) or not all(a in assets and _num(w) for a, w in blend.items()) \
                or abs(sum(blend.values()) - 1) > 0.01:
            problems.append(f"cma map: {k} should blend the CMA assets with weights adding up to 1")
            return None
        keys.append(k)
    keys = [k for k in KEYS if k in keys]
    cur = raw.get("currency") or ("FX" if "FX" in assets else None)
    if cur is not None and cur not in assets:
        problems.append(f"cma currency: {cur} is not one of the CMA assets")
        cur = None
    used = [p for p, a in enumerate(names) if any(cmap[k].get(a) for k in keys) or a == cur]
    names = [names[p] for p in used]
    raw_r = r[np.ix_(used, used)]
    r, fixed = _psd(raw_r)
    if fixed:
        moved = float(np.abs(r - raw_r).max())
        notes.append("The CMA correlations, as published to one decimal place, are not a consistent set (one or "
                     "more negative eigenvalues), so the nearest consistent set is used, which changes no "
                     f"correlation by more than {moved:.2f}.")
    m = np.array([[cmap[k].get(a, 0.0) for a in names] for k in keys])
    mu = m @ np.array([assets[a]["return"] for a in names], dtype=float)
    vol = np.array([assets[a]["vol"] for a in names], dtype=float)
    cov = m @ (np.outer(vol, vol) * r) @ m.T
    sd = np.sqrt(np.clip(np.diag(cov), 0, None))
    with np.errstate(divide="ignore", invalid="ignore"):
        rho = np.where(np.outer(sd, sd) > 0, cov / np.outer(sd, sd), 0.0)
    np.fill_diagonal(rho, 1.0)
    out = {"horizon": str(raw.get("horizon") or ""), "keys": keys, "ret": [round(float(x), 4) for x in mu],
           "vol": [round(float(x), 4) for x in sd], "corr": [[round(float(x), 4) for x in row] for row in rho]}
    if cur is not None and assets[cur]["vol"] > 0:
        f = names.index(cur)
        cov_f = m @ (vol * vol[f] * r[:, f])
        with np.errstate(divide="ignore", invalid="ignore"):
            rf = np.where(sd > 0, cov_f / (sd * vol[f]), 0.0)
        out["fx"] = {"asset": cur, "vol": round(float(vol[f]), 4), "corr": [round(float(x), 4) for x in rf]}
    return out


def load(path: Path = PATH) -> tuple[dict, list[str], list[str]]:
    """The policy limits, the problems that made any part fall back to its default, and notes."""
    cfg, problems, notes = defaults(), [], []
    if not path.exists():
        return cfg, problems, notes
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        return cfg, [f"the file could not be read ({e})"], notes
    if not isinstance(raw, dict):
        return cfg, ["the file should hold one JSON object"], notes
    cfg["source"] = "file"
    cfg["name"] = str(raw.get("name") or path.name)
    t = raw.get("alphaTarget")
    if _num(t) and -5 <= t <= 5:
        cfg["alphaTarget"] = float(t)
        cfg["alphaTargetText"] = raw.get("alphaTargetText") if isinstance(raw.get("alphaTargetText"), str) else None
    elif t is not None:
        problems.append("alphaTarget should be percentage points a year, from -5 to 5, or null")
    cfg["ranges"] = _ranges(raw.get("ranges"), problems)
    cfg["illiquid"] = _keys(raw.get("illiquid"), "illiquid", ILLIQUID, problems)
    cfg["semiLiquid"] = _keys(raw.get("semiLiquid"), "semiLiquid", SEMI, problems)
    cap = raw.get("illiquidCap")
    if _num(cap) and 0 < cap <= 100:
        cfg["illiquidCap"] = float(cap)
    elif cap is not None:
        problems.append("illiquidCap should be a share of the total from 0 to 100, or null")
    mv = raw.get("move")
    if _num(mv) and 0 < mv <= 100:
        cfg["move"] = float(mv)
    elif mv is not None:
        problems.append("move should be points of the total a year, above 0")
    gov = raw.get("governance")
    if isinstance(gov, dict) and all(isinstance(v, str) for v in gov.values()):
        cfg["governance"] = {k: v for k, v in gov.items() if not k.startswith("_")} or None
    cfg["clients"] = _clients(raw.get("clients"), problems)
    cfg["cma"] = _cma(raw.get("cma"), problems, notes)
    return cfg, problems, notes


def policy_saa(cfg: dict, frames: dict, months: list[str], i: int, t: dict) -> dict | None:
    """The total's SAA (per cent of the total) that the clients' policy SAAs imply at month i, and at the end of
    their glide paths, beside FCIM's own SAA in the Vault. FCIM's part is its clients' SAAs weighted by their
    opening values; VIF keeps its SAA in the Vault; the cash account has none."""
    steps = cfg.get("clients")
    if not steps:
        return None
    month = months[i]
    value = {}
    for c in fs.clients(frames, months, "505"):
        v = c["bmv"][i]
        if c["code"] in steps and np.isfinite(v) and v > 0:
            value[c["code"]] = float(v)
    if not value:
        return None
    whole = sum(value.values())

    def now(s):
        dated = [x for x in s if x["from"] and x["from"] <= month]
        return dated[-1] if dated else s[0]

    cur, dest = dict.fromkeys(KEYS, 0.0), dict.fromkeys(KEYS, 0.0)
    for code, v in value.items():
        for target, step in ((cur, now(steps[code])), (dest, steps[code][-1])):
            for k, x in step["saa"].items():
                target[k] += v / whole * x
    fc, vf = frames[(fa.FCIM_TREE, "505")], frames[(fa.VIF_TREE, "505")]
    vault, vif = {}, {}
    for key, _, _, fents, vents in fa.CLASSES:
        if key == "OV":
            continue
        vault[key] = float(sum(np.nan_to_num(fc.get(e, "SAA")[i]) for e in fents))
        vif[key] = float(sum(np.nan_to_num(vf.get(e, "SAA")[i]) for e in vents))
    x = {k: float(np.nan_to_num(t["share"][k][i])) for k in ("FCIM", "VIF", "CASH") if k in t["share"]}
    r4 = lambda d: {k: round(v, 4) for k, v in d.items()}  # noqa: E731
    return {
        "month": month,
        "current": r4({k: x["FCIM"] * cur[k] + x["VIF"] * vif[k] for k in KEYS}),
        "destination": r4({k: x["FCIM"] * dest[k] + x["VIF"] * vif[k] for k in KEYS}),
        "cashAccount": round(x.get("CASH", 0.0) * 100, 4),
        "fcim": {"vault": r4(vault), "policy": r4(cur), "destination": r4(dest)},
        "clients": {code: {"share": round(v / whole * 100, 4), "now": now(steps[code])["label"],
                           "end": steps[code][-1]["label"], "glide": len(steps[code]) > 1}
                    for code, v in value.items()},
    }


def page(cfg: dict, pol: dict | None) -> dict:
    """What the page needs: the limits, with the policy SAAs."""
    return {**{k: v for k, v in cfg.items() if k != "clients"}, "saa": pol}


def check(cfg: dict, problems: list[str], notes: list[str], pol: dict | None) -> dict:
    title = "Investment policy limits read"
    if cfg["source"] == "default" and not problems:
        return {"id": "irmp", "title": title, "status": "note",
                "detail": "There is no local investment policy file (data/irmp_constraints.json), so the Portfolio "
                          "and Insights tabs use defaults: no alpha target, each asset class within 10 points of "
                          "its SAA, and expected returns from the record alone. The README says how to add one."}
    if cfg["source"] == "default":
        return {"id": "irmp", "title": title, "status": "warn",
                "detail": "The investment policy file could not be used: " + "; ".join(problems) + "."}
    parts = []
    if cfg["ranges"]:
        parts.append(f"ranges for {len(cfg['ranges'])} asset classes")
    if cfg["alphaTarget"] is not None:
        parts.append(f"an alpha target of {cfg['alphaTarget']:+.2f}pp a year")
    if cfg["clients"]:
        parts.append(f"SAAs for {len(cfg['clients'])} clients")
    if cfg["cma"]:
        parts.append(f"capital market assumptions for {len(cfg['cma']['keys'])} asset classes"
                     + (f" ({cfg['cma']['horizon']})" if cfg["cma"]["horizon"] else ""))
    text = f"Read {cfg['name']}: " + (", ".join(parts) if parts else "nothing the tabs use") + "."
    status = "pass"
    if pol:
        gaps = {k: pol["fcim"]["vault"][k] - pol["fcim"]["policy"][k] for k in KEYS}
        worst = max(gaps, key=lambda k: abs(gaps[k]))
        names = {c[0]: c[1] for c in fa.CLASSES}
        if abs(gaps[worst]) <= GAP:
            text += (f" FCIM's SAA in the Vault for {pol['month']} is within {abs(gaps[worst]):.2f} points of its "
                     f"clients' policy SAAs weighted by value in every asset class.")
        else:
            off = [f"{names[k]} {gaps[k]:+.1f}" for k in sorted(gaps, key=lambda k: -abs(gaps[k])) if abs(gaps[k]) > GAP]
            text += (f" FCIM's SAA in the Vault for {pol['month']} differs from its clients' policy SAAs weighted by "
                     f"value by more than {GAP:g} point in: " + ", ".join(off) + " (Vault less policy). The file may "
                     "be out of date, or a client may be part way through a change.")
            status = "note"
    if problems:
        text += " Parts that fell back to their defaults: " + "; ".join(problems) + "."
        status = "warn"
    if notes:
        text += " " + " ".join(notes)
    return {"id": "irmp", "title": title, "status": status, "detail": text}
