"""Checks behind the FCIM + VIF dashboard: what ties, what does not, and why.

Every check's text is built from this refresh's figures, so no official number is written into the code.
Status is "pass" (ties), "note" (a known or explained difference, shown for transparency) or "warn" (needs a
look before the figures are relied on). Month flags explain a single month's figures where they need it.
"""
from __future__ import annotations

import numpy as np

import fcim_attrib as fa
import fcim_series as fs
from fcim_vault import CLIENTS, label

MINUS, DASH = "\u2212", "\u2013"
DOLLARS = 1000.0  # opening values that differ by less than this tie
CLOSE = 1e-8  # percentage points: attribution that misses by less than this closes
MIX_FLAG = 0.10  # percentage points: a month's benchmark mix and timing worth explaining
MEASURES = {"r": "return, month", "b": "benchmark, month", "rFytd": "return, FYTD", "bFytd": "benchmark, FYTD",
            "r1y": "return, 1 year", "b1y": "benchmark, 1 year", "r3y": "return, 3 years annualised",
            "b3y": "benchmark, 3 years annualised"}
CODES = {"o": "official", "x": "official, marked", "f": "filled from FYTD or 1 month", "c": "chain-linked",
         "d": "derived benchmark", "5": "Net of fees 2 standing in", "p": "provisional", "-": "not available"}
COMBINED = {fs.FCIM: "FCIM", fs.VIF: "VIF", fs.TOTAL: "the total"}


def num(v: float, dp: int = 2) -> str:
    s = f"{abs(v):,.{dp}f}"
    return (MINUS if v < 0 and float(s.replace(",", "")) else "") + s


def pp(v: float, dp: int = 2) -> str:
    return num(v, dp) + "pp"


def money(v: float) -> str:
    a, sign = abs(v), (MINUS if v < 0 else "")
    for div, unit, dp in ((1e9, "bn", 2), (1e6, "m", 1), (1e3, "k", 1)):
        if a >= div:
            return f"{sign}${a / div:,.{dp}f}{unit}"
    return f"{sign}${a:,.0f}"


def runs(mask, months: list[str]) -> list[tuple[str, str]]:
    out, start = [], None
    for i, on in enumerate([*mask, False]):
        if on and start is None:
            start = i
        elif not on and start is not None:
            out.append((months[start], months[i - 1]))
            start = None
    return out


def span(a: str, b: str) -> str:
    return label(a) if a == b else f"{label(a)} {DASH} {label(b)}"


def spans(mask, months: list[str]) -> str:
    return ", ".join(span(a, b) for a, b in runs(mask, months))


def listing(items: list[str], limit: int = 8) -> str:
    more = len(items) - limit
    return "; ".join(items[:limit]) + (f"; and {more} more" if more > 0 else "")


def _bmv(frame, entities, n):
    return sum((np.nan_to_num(frame.get(e, "BMV_WITH_ACCRUALS")) for e in entities), np.zeros(n))


def _day(d: str) -> str:
    return f"{int(d[8:10])} {label(d[:7]).split()[0]}"


def provisional(spans: list[dict], bt: list[dict], acc: dict) -> dict | None:
    """What the provisional months rest on, and how close the method came on recent official months."""
    if not spans and not acc:
        return None
    names = {e: n for _, n, _, f, v in fa.CLASSES for e in (*f, *v)}
    parts = []
    for s in spans:
        text = (f"{label(s['month'])} is provisional: State Street's daily figures to {_day(s['asof'])}"
                + (" (the whole month)" if s["complete"] else f" ({s['days']} business days so far)") + ".")
        if s.get("incomplete"):
            text += (" Required fund aggregates are missing; whole-fund figures and attribution are unavailable. "
                    "Only individual holdings available on the stated date are estimated.")
        mended = s.get("mended") or {}
        if mended:
            days = sorted({d for v in mended.values() for d in v})
            who = [COMBINED.get(e, e) for e in mended]
            who = ", ".join(who[:-1]) + " and " + who[-1] if len(who) > 1 else who[0]
            text += (f" State Street worked out {who} for {', '.join(_day(d) for d in days)} before "
                     "the holdings in them were final, so " + ("that day is" if len(days) == 1 else "those days are")
                     + " rebuilt from the holdings.")
        rebuilt = s.get("rebuilt") or {}
        if rebuilt:
            who = [COMBINED.get(e, e) for e in rebuilt]
            who = ", ".join(who[:-1]) + " and " + who[-1] if len(who) > 1 else who[0]
            text += (f" State Street has not yet worked out {who} this month, so "
                     + ("it is" if len(rebuilt) == 1 else "they are")
                     + " built from the holdings in them, weighted by value; a client account without its own "
                     "figure shows n/a.")
        excluded = s.get("excluded") or []
        if excluded:
            text += (" Left out as not yet final: "
                     + "; ".join(f"{_day(x['day'])} ({x['reason']})" for x in excluded)
                     + ". State Street's first figure for a day comes the next business day and most are corrected "
                     "the day after, so the month runs to the latest day whose figures are near final.")
        ends = sorted({names.get(e, e).lower() for e in s.get("monthEnd") or []})
        if ends:
            text += (f" Benchmarks set only at month end ({', '.join(ends)}) use their 12-month average"
                     + ("." if s["complete"] else ", scaled to the part of the month gone."))
        parts.append(text)
    if acc:
        def g(k):
            return pp(acc[k], 2) if k in acc else "n/a"
        which = ", ".join(label(r["month"]) for r in bt)
        parts.append(
            f"Run on {which} as if they were not yet official, the total's return came within {g('total.r')} of "
            f"the official figure, its benchmark within {g('total.b')} and net alpha within {g('total.a')}. "
            f"FCIM's net alpha came within {g('FCIM.a')}, VIF's {g('VIF.a')} and the clients' {g('clients.a')}; "
            f"asset-class returns within {g('classes.r')} and benchmarks within {g('classes.b')}. Benchmarks miss "
            "most because State Street does not update its daily benchmark figures once they are written.")
    else:
        parts.append("There are no recent official months with daily figures to test the method on.")
    return {"id": "provisional", "title": "Provisional months from State Street's daily figures", "status": "note",
            "detail": " ".join(parts)}


def run(frames: dict, months: list[str], bases: dict, ss: dict, stamps: dict, warnings: list[str]):
    """All checks and each basis's month flags. `bases` maps "509" and "505" to {"total", "attribution"}."""
    n, out = len(months), []
    idx = np.arange(n)
    first, post = months.index(fa.FCIM_FROM), idx >= months.index(fs.SPLICE)

    def add(key, title, status, detail):
        out.append({"id": key, "title": title, "status": status, "detail": detail})

    add("latest", "Every pull has the latest month", "warn" if warnings else "pass",
        " ".join(warnings) or f"Performance and attribution pulls all run to {label(months[-1])}.")
    ss_last = int(np.flatnonzero(~np.isnan(ss["parts"]["FCIM"]["month"]["fund"]))[-1]) \
        if (~np.isnan(ss["parts"]["FCIM"]["month"]["fund"])).any() else None
    add("stateStreet", "State Street attribution is up to date",
        "pass" if ss_last == n - 1 else "note",
        f"State Street's gross attribution runs from {label(ss['from'])} to "
        f"{label(months[ss_last]) if ss_last is not None else 'no month'}.")
    flags = ", ".join(f"{k} on {v:,} rows" for k, v in stamps["statusFlags"].items())
    older = sorted({str(s) for f in frames.values() for s in f.df.loc[f.df["_i"] < f.n - 1, "statusFlag"].dropna()})
    same = set(stamps["statusFlags"]) <= set(older)
    add("status", "Vault status flags for the latest month", "pass" if same else "note",
        f"{flags or 'No flags'}; earlier months carry {', '.join(older) or 'none'}"
        + (", so the latest month looks no different." if same else ", so the latest month is flagged differently.")
        + f" Loaded {stamps['asat']}; last updated {stamps['updated'][:16]}.")

    worst = 0.0
    for b in bases.values():
        a = b["attribution"]
        worst = max([worst, *(float(np.nanmax(np.abs(x))) for x in
                              (a["closes"], *(p["closes"] for p in a["periods"].values())) if (~np.isnan(x)).any())])
    add("closes", "Attribution adds up to net alpha", "pass" if worst < CLOSE else "warn",
        f"Month, FYTD and 1 year items add up to net alpha at both bases from {label(fa.FCIM_FROM)}"
        + (" (to within 0.000001pp)." if worst < 1e-6 else f" (largest miss {pp(worst, 6)})."))

    t = bases["505"]["total"]
    p, whole = t["parts"], t["whole"]
    gap = whole["bmv"] - sum(np.nan_to_num(v["bmv"]) for v in p.values())
    bad = post & (np.abs(np.nan_to_num(gap)) > DOLLARS)
    add("parts", "FCIM + VIF total equals its parts", "warn" if bad.any() else "pass",
        (f"Opening value differs from FCIM + VIF + cash account in {spans(bad, months)}." if bad.any() else
         f"Opening value equals FCIM + VIF + cash account every month from {label(fs.SPLICE)} "
         f"(largest difference {money(float(np.nanmax(np.abs(np.where(post, gap, 0)))))})."))

    f5 = frames[(fs.TOP, "505")]
    dt = f5.get(fs.FCIM, "BMV_WITH_ACCRUALS")
    mine = [c["entity"] for c in CLIENTS if c["entity"] != fs.VIF]
    gap = _bmv(f5, mine, n) - dt
    every = ~np.isnan(dt) & np.logical_and.reduce([~np.isnan(f5.get(e, "BMV_WITH_ACCRUALS")) for e in mine])
    bad = every & (np.abs(np.nan_to_num(gap)) > DOLLARS)
    start = months[int(np.flatnonzero(every)[0])] if every.any() else months[-1]
    if not bad.any():
        status, text = "pass", f"add up to FCIM's in every month from {label(start)}."
    else:
        last = int(np.flatnonzero(bad)[-1])
        big = float(np.nanmax(np.abs(gap[bad]) / dt[bad])) * 100
        why = ", when FCIM held money outside these five accounts" if np.all(gap[bad] < 0) else ""
        status = "warn" if last >= first else "note"
        text = (f"differ from FCIM's in {spans(bad, months)}, by up to {money(float(np.nanmax(np.abs(gap[bad]))))} "
                f"({big:.1f}% of FCIM){why}." + (f" They add up in every month from {label(months[last + 1])}."
                                                 if last < n - 1 else ""))
    add("clients", "Client accounts add up to FCIM", status,
        f"All five client accounts have Vault records from {label(start)}. Their opening values " + text)

    fc = frames[(fa.FCIM_TREE, "505")]
    ents = [e for _, _, _, f, _ in fa.CLASSES for e in f]
    gap = _bmv(fc, ents, n) - fc.get(fs.FCIM, "BMV_WITH_ACCRUALS")
    bad = (idx >= first) & (np.abs(np.nan_to_num(gap)) > DOLLARS)
    add("classes", "FCIM's asset classes add up to FCIM", "note" if bad.any() else "pass",
        (f"In the Vault, FCIM's asset-class opening values differ from FCIM's own in "
         f"{listing([f'{label(months[i])} ({money(float(gap[i]))})' for i in np.flatnonzero(bad)])}. "
         "Weights use FCIM's own opening value, so the overlay item takes the difference."
         if bad.any() else f"They add up every month from {label(fa.FCIM_FROM)}."))

    vf, on_v = frames[(fa.VIF_TREE, "505")], idx >= months.index(fa.VIF_CLASSES_FROM)
    ctr = sum((np.nan_to_num(vf.get(e, "ONE_MONTH_CTR")) for _, _, _, _, v in fa.CLASSES for e in v), np.zeros(n))
    miss = np.where(on_v, ctr - p["VIF"]["r"], np.nan)
    big = float(np.nanmax(np.abs(miss)))
    add("vifCtr", "VIF's asset-class contributions add up to VIF's return", "pass" if big < 0.01 else "note",
        f"From {label(fa.VIF_CLASSES_FROM)} the largest gap is {pp(big, 4)}; any gap is in the rounding item.")

    saa = {"FCIM": (sum((np.nan_to_num(fc.get(e, "SAA")) for e in ents), np.zeros(n)), idx >= first),
           "VIF": (sum((np.nan_to_num(vf.get(e, "SAA")) for _, _, _, _, v in fa.CLASSES for e in v), np.zeros(n)), on_v)}
    rng = {k: (float(v[m].min()), float(v[m].max())) for k, (v, m) in saa.items()}
    off = any(abs(lo - 100) > 0.05 or abs(hi - 100) > 0.05 for lo, hi in rng.values())
    add("saa", "Strategic asset allocations add up to 100%", "note" if off else "pass",
        "SAA totals range " + "; ".join(f"{k} {num(lo)}% to {num(hi)}%" for k, (lo, hi) in rng.items())
        + ". Allocation uses the SAA as published.")

    a5 = bases["505"]["attribution"]
    on_ss = idx >= months.index(ss["from"])
    gap = np.where(on_ss, a5["residual"] - ss["overlay"], np.nan)
    if (~np.isnan(gap)).any():
        wide = np.flatnonzero(np.abs(np.nan_to_num(gap)) > 0.05)
        add("overlay", "Overlay item compared with State Street", "note",
            f"From {label(ss['from'])}, what FCIM's asset classes leave unexplained (net) is within "
            f"{pp(float(np.nanmedian(np.abs(gap))), 3)} of State Street's gross overlay contribution in a typical "
            "month" + (f"; it differs by more than 0.05pp in {listing([f'{label(months[i])} ({pp(float(gap[i]))})' for i in wide])}."
                       if len(wide) else "."))

    marked = []
    for basis, b in bases.items():
        fr = frames[(fs.TOP, basis)]
        series = [("FCIM", fs.FCIM, None, b["total"]["parts"]["FCIM"]), ("FCIM + VIF", fs.TOTAL, None,
                                                                       b["total"]["whole"])]
        series += [(c["code"], c["entity"], c.get("inception"), None) for c in CLIENTS
                   if basis == "505" or c.get("franking")]
        for code, entity, start, s in series:
            s = s if s is not None else fs.series(fr, entity, months, start[:7] if start else None)
            for d in fs.disagreements(s, months):
                marked.append(f"{code} {MEASURES[d['measure']]}{' (franking on)' if basis == '509' else ''}"
                              f" {span(d['from'], d['to'])} (up to {pp(d['gap'])})")
    add("published", "Published figures that disagree with their own monthly figures", "note" if marked else "pass",
        ("Shown as published and marked x: " + listing(sorted(set(marked)), 12) + "." if marked else
         "Every published period figure agrees with its own monthly figures compounded, within 0.10pp."))

    for i in t["funded"]:
        v = p["VIF"]
        add("funded", "VIF funding month", "note",
            f"VIF was funded during {label(months[i])} (opening value {money(float(np.nan_to_num(v['bmv'][i])))}, "
            f"closing {money(float(v['emv'][i]))}). That month its share of the total, "
            f"{num(t['share']['VIF'][i] * 100, 1)}%, is the share the official total return implies.")

    gapb = post & (t["benchGap"] > 1e-6)
    add("benchGap", "Every part of the total has a benchmark", "note" if gapb.any() else "pass",
        (f"Part of the total has no benchmark in {spans(gapb, months)}; the derived benchmark uses the parts that have one."
         if gapb.any() else f"FCIM, VIF and the cash account all have benchmarks whenever held from {label(fs.SPLICE)}."))

    cash = p["CASH"]
    gone = np.flatnonzero(post & (np.abs(np.nan_to_num(cash["bmv"])) > fs.EMPTY) & (np.abs(np.nan_to_num(cash["emv"])) <= fs.EMPTY))
    if len(gone):
        i = int(gone[-1])
        add("cash", "Cash account (DRCH001V)", "note",
            f"Its {money(float(cash['bmv'][i]))} balance was paid out during {label(months[i])}; it has held nothing since.")

    flags = {}
    for basis, b in bases.items():
        a, fl = b["attribution"], []
        nob = np.zeros(n, bool)
        names = {}
        for c in a["classes"]:
            m = np.array(["n" in k for k in c["marks"]]) & (np.nan_to_num(c["w"]) >= 1)
            nob |= m
            for j in np.flatnonzero(m):
                names.setdefault(j, []).append(c["name"].lower())
        for j in np.flatnonzero(np.abs(np.nan_to_num(a["mix"])) >= MIX_FLAG):
            if j in names:
                one = len(names[j]) == 1
                why = (f"{' and '.join(names[j])} {'has' if one else 'have'} no Vault benchmark and "
                       f"{'is' if one else 'are'} measured against the total benchmark")
            else:
                why = "the official FCIM and VIF benchmarks weight their asset classes differently from the SAA"
            fl.append({"month": months[j], "text": f"Benchmark mix and timing is {pp(float(a['mix'][j]))}: {why}."})
        for i in t["funded"]:
            fl.append({"month": months[i], "text": "VIF was funded during this month, so it counts as one block "
                                                   "rather than by asset class."})
        flags[basis] = sorted(fl, key=lambda f: f["month"])
        if basis == "505":
            mix, on = np.abs(a["mix"]), idx >= first
            grp = [(nob & on, "while a holding of 1% or more had no Vault benchmark"), (~nob & on, "in other months")]
            add("mix", "Benchmark mix and timing", "note",
                "This item is what the class benchmarks, weighted by actual holdings, leave against the total "
                "benchmark after allocation. It averages " + "; and ".join(
                    f"{pp(float(np.nanmean(mix[m])))} a month (largest {pp(float(np.nanmax(mix[m])))}) {w}"
                    for m, w in grp if m.any()) + ".")
            nb = [f"{c['name']} {spans(np.array(['n' in k for k in c['marks']]), months)}" for c in a["classes"]
                  if any("n" in k for k in c["marks"])]
            add("noBenchmark", "Holdings with no benchmark in the Vault", "note" if nb else "pass",
                ("Measured against the total benchmark: " + listing(nb) + "." if nb else "Every holding has a benchmark."))
        else:
            sb = [f"{c['name']} {spans(np.array(['5' in k for k in c['marks']]), months)}" for c in a["classes"]
                  if any("5" in k for k in c["marks"])]
            if sb:
                add("standIn", "Net of fees 2 benchmarks standing in", "note",
                    "With franking on, these classes use the Net of fees 2 benchmark because the Vault has no "
                    "Net of fees 4 one: " + listing(sb) + ".")

    counts = {}
    for basis, b in bases.items():
        codes = [c for k in MEASURES for c in b["total"]["src"][k]]
        counts[basis] = {CODES[k]: codes.count(k) for k in CODES if codes.count(k)}
    add("sources", "Where the headline figures come from", "pass",
        " ".join(f"{'With' if k == '509' else 'Without'} franking: "
                 + ", ".join(f"{v:,} {w}" for w, v in c.items()) + "." for k, c in counts.items()))
    return out, flags
