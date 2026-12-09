"""Qualitative manager assessments for the MCRF tabs, from the asset class teams' workbooks.

Under the Manager Concentration Risk Framework (section 3.7) an asset class team scores a manager out of 10 on each of
a set of considerations (governance, reputation, team, strategy, termination and so on), with commentary, and the
manager's score moves its limit within the band. The teams keep these in Excel workbooks in one folder, set in
data/mcrf_config.json as assessments.folder. Each refresh reads every workbook there and finds each scored column:
the considerations down the side, a score out of 10 for each, the commentary beside it and the total. Every version
found is kept in data/manager_assessments.json (git-ignored, never committed), keyed by its content, so a score and
its commentary stay on record after the workbook is changed, renamed or removed.

The workbooks follow two layouts, both with "Assessment Considerations" heading the considerations: the template
(categories in one column, considerations, an explanation, then the score and "Assessment" commentary) and the
newer sheet per manager (one or two score columns, each followed by its commentary, with a "Total" column that
combines two asset classes). The manager's name sits above its score column or in its heading; the asset class comes
from the name ("Example Co - Infrastructure"), the column heading ("Property") or, failing both, the only class the manager
is held in. Columns that copy another column, and a "Total" over a single class, are not assessments.

Each assessment is matched to a manager on the tab and an asset class; data/mcrf_config.json can name them where
the workbook does not (assessments.managers, assessments.classes), date a workbook (assessments.dates) or leave one
out (assessments.skip). A version is dated by the earliest workbook it was found in, by that workbook's last change
unless a date is set; the latest for a manager and class is current, the rest are kept as its history.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import math
import os
import re
import warnings
from pathlib import Path

import fcim_shared

STORE_FILE = "manager_assessments.json"
REVIEW_MONTHS = 12  # the framework's annual review

# The considerations, in the template's order, matched on their names (checked in this order: "Ability to change
# manager ... governance failures" is termination, not governance).
CRITERIA = [
    ("remuneration", r"remuneration"),
    ("alignment", r"manager is a co-?investor|^alignment"),
    ("cohort", r"fund-of-one|club structure|^cohort"),
    ("capital", r"capital deployment|veto"),
    ("key_person", r"key person"),
    ("depth", r"depth (and breadth )?of talent"),
    ("distractions", r"distraction"),
    ("maturity", r"mature strategy"),
    ("transferability", r"transferab"),
    ("fof_direct", r"fund-of-fund|direct investment"),
    ("importance", r"percentage of fum|importance"),
    ("co_investors", r"character and size|other co-?investors"),
    ("esg", r"\besg\b"),
    ("odd", r"operational due diligence"),
    ("termination", r"change manager|sell assets|termination"),
    ("liquidity", r"liquidity"),
    ("governance", r"governance"),
    ("reputation", r"reputation"),
    ("partnership", r"partnership"),
]
ORDER = ["governance", "reputation", "partnership", "alignment", "cohort", "capital", "key_person", "depth",
         "remuneration", "distractions", "maturity", "transferability", "fof_direct", "importance", "co_investors",
         "esg", "termination", "liquidity", "odd"]

# Asset class words in a manager's name or a column heading; "EQ" is equities, Australian or international by where
# the manager is held.
CLASS_WORDS = [
    (r"australian equit", "AE"), (r"international equit|global equit|overseas equit", "IE"), (r"\bequit", "EQ"),
    (r"\binfra", "IN"), (r"\bproperty\b|real estate", "PT"), (r"private credit", "PC"), (r"hedge fund", "HF"),
    (r"private equity", "PE"), (r"insurance", "IS"), (r"emerging market debt", "ED"), (r"\baus\.?\s*eq", "AE"),
    (r"cash\s*/\s*fi\b|fixed income|\bbonds?\b", "FI"),
]
# "FI" is fixed income: Australian bonds, credit, US bonds, cash or enhanced income, by where the manager is held.
FI_CLASSES = {"AB", "AC", "UB", "CH", "EI", "IB"}
# Words in an assessment's commentary that point to an asset class, where its name and headings do not say.
TEXT_CLASS = [
    ("IE", r"international equit|global equit"), ("AE", r"australian equit"), ("PC", r"private credit|\bcredit\b|\blending\b|\bloans?\b"),
    ("HF", r"hedge fund"), ("IN", r"infrastructure"), ("PT", r"\bproperty\b|real estate"), ("PE", r"private equity"),
]
# Words that say nothing about which manager it is.
GENERIC = (r"\b(vfmc|the|capital|management|managers?|investments?|investors?|asset|assets|partners|group|holdings|"
           r"limited|ltd|pty|inc|llc|lp|funds?|global|international|australia|australian|active|extended|alpha|"
           r"concentration|risk|template|framework|copy|of|combined|only|and|updated?)\b")
MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
GENERIC_SHEETS = {"template", "sheet1", "sheet2", "combined", "explanation", "summary"}

ABOUT = ("Qualitative manager assessments read from the asset class teams' workbooks by the dashboard refresh. Every "
         "version found is kept here, keyed by its content, so scores and commentary stay on record after a workbook "
         "changes. Internal: never commit or share this file.")


def _text(v) -> str:
    return " ".join(str(v).split()) if v is not None else ""


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(s).lower()).strip()


def _num(v) -> float | None:
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return None
    return float(v) if math.isfinite(v) else None


def _cidx(col: str) -> int:
    n = 0
    for ch in col:
        n = n * 26 + ord(ch) - 64
    return n


def _col(n: int) -> str:
    s = ""
    while n:
        n, r = divmod(n - 1, 26)
        s = chr(65 + r) + s
    return s


def criterion(name: str) -> str:
    """A consideration's key, the same across the templates' wordings."""
    low = name.lower()
    for key, pat in CRITERIA:
        if re.search(pat, low):
            return key
    return _norm(name).replace(" ", "_")[:40] or "other"


def class_of(text: str) -> str | None:
    low = str(text or "").lower()
    for pat, cls in CLASS_WORDS:
        if re.search(pat, low):
            return cls
    return None


def name_date(file: str) -> str | None:
    """The month (YYYY-MM) or year a workbook's name gives, if any."""
    low = file.lower()
    m = re.search(r"\b(" + "|".join(MONTHS) + r")[a-z]*\.?\s*(20\d{2})\b", low)
    if m:
        return f"{m.group(2)}-{MONTHS.index(m.group(1)) + 1:02d}"
    m = re.search(r"\b(20\d{2})\b", low)
    return m.group(1) if m else None


# ---------------------------------------------------------------------------------------------------------------
# Reading a workbook

def _header(ws) -> tuple[int, int] | None:
    for r in range(1, min(ws.max_row, 12) + 1):
        for c in range(1, min(ws.max_column, 8) + 1):
            if _norm(ws.cell(r, c).value or "") == "assessment considerations":
                return r, c
    return None


def _copy_of(fs, rows: list[int], c: int) -> bool:
    """A column whose figures all just point at another column on the same row."""
    refs = 0
    for r in rows:
        f = fs.cell(r, c).value
        if f is None:
            continue
        m = re.fullmatch(r"=\s*\$?([A-Z]{1,3})\$?(\d+)\s*", str(f))
        if not m or int(m.group(2)) != r or m.group(1) == _col(c):
            return False
        refs += 1
    return refs > 0


def _weights(formula: str | None) -> dict[str, float]:
    """{column: weight} from a combining formula such as =(2/3)*G20+(1/3)*E20 or =G4/2+E4/2."""
    out = {}
    if not formula:
        return out
    f = str(formula).replace(" ", "")
    for a, b, col in re.findall(r"\(?([\d.]+)(?:/([\d.]+))?\)?\*\$?([A-Z]{1,3})\$?\d+", f):
        out[col] = float(a) / float(b or 1)
    for col, d in re.findall(r"\$?([A-Z]{1,3})\$?\d+/([\d.]+)", f):
        out.setdefault(col, 1 / float(d))
    return out


def read_workbook(path: Path) -> tuple[list[dict], dict]:
    """Each assessment in a workbook ({kind, sheet, col, label, header, items, total, formula, average, n, asAt} for
    a class; {kind: "combined", ..., parts} for a total over two classes) and the considerations' explanations."""
    import openpyxl

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        wv = openpyxl.load_workbook(path, data_only=True)
        wf = openpyxl.load_workbook(path, data_only=False)
    out, why = [], {}
    for si, ws in enumerate(wv.worksheets):
        fs = wf[ws.title]
        found = _header(ws)
        if not found:
            out += _read_table(ws, fs, si)
            continue
        r0, c0 = found
        rows, total_row, cat = [], None, ""
        for r in range(r0 + 1, min(ws.max_row, r0 + 45) + 1):
            first, name = _text(ws.cell(r, c0).value), _text(ws.cell(r, c0 + 1).value)
            if first.lower().startswith("total"):
                total_row = r
                break
            if first:
                cat = first
            if name:
                rows.append((r, cat, name))
        if not rows:
            continue
        rnums = [r for r, _, _ in rows]
        # Classify the columns beyond the considerations: scores out of 10, text, or the explanation.
        kinds = {}
        for c in range(c0 + 2, ws.max_column + 1):
            head = _text(ws.cell(r0, c).value)
            vals = [ws.cell(r, c).value for r in rnums]
            nums = [v for v in (_num(x) for x in vals) if v is not None]
            texts = [x for x in vals if isinstance(x, str) and len(x.strip()) > 2]
            if head.lower().startswith("explanation"):
                kinds[c] = "why"
            elif len(nums) >= 3 and all(0 <= v <= 10 for v in nums) and len(nums) >= len(texts):
                kinds[c] = "score"
            elif texts:
                kinds[c] = "text"
        for c, k in kinds.items():
            if k == "why":
                for r, _, name in rows:
                    t = _text(ws.cell(r, c).value)
                    if t:
                        why[criterion(name)] = t
        # Score columns: a "Total" combines the others; a column that copies another is left out.
        cols = []
        for c in sorted(kinds):
            if kinds[c] != "score":
                continue
            head = _text(ws.cell(r0, c).value)
            if _copy_of(fs, rnums, c):
                continue
            cols.append({"c": c, "head": head, "total": head.lower().startswith("total"), "text": None, "pending": True})
        # Commentary: the text column after a run of score columns belongs to each of them; text columns after
        # that are reviewers' notes.
        notes, pending, cl = [], [], {x["c"]: x for x in cols}
        for c in sorted(kinds):
            if c in cl:
                if not cl[c]["total"]:
                    pending.append(cl[c])
            elif kinds[c] == "text":
                if pending:
                    for x in pending:
                        x["text"] = c
                    pending = []
                elif any(x["text"] for x in cols):
                    notes.append(c)
        classes = [x for x in cols if not x["total"]]
        date_at = None
        for r in range(1, r0 + 2):
            for c in range(1, ws.max_column + 1):
                v = ws.cell(r, c).value
                if isinstance(v, (dt.datetime, dt.date)):
                    date_at = date_at or v.strftime("%Y-%m-%d")
        # Names over the columns other than the one assessed: a template copied from another manager's workbook
        # may still carry the first manager's name.
        above = {_text(ws.cell(r, c).value) for r in range(1, r0) for c in range(c0 + 2, ws.max_column + 1)
                 if isinstance(ws.cell(r, c).value, str)}
        above = {t for t in above if _names_manager(t) and not re.search(r"assess|risk|template|concentration", t, re.I)}
        # Columns a "Total" counts in that hold no scores (a template whose second asset class was never filled in).
        blank = []
        for x in cols:
            if not x["total"]:
                continue
            f0 = fs.cell(rnums[0], x["c"]).value
            for col in sorted(set(re.findall(r"\$?([A-Z]{1,3})\$?\d+", str(f0 or "")))):
                cc = next((y["c"] for y in cols if _col(y["c"]) == col), None)
                if cc is None:
                    h = _text(ws.cell(r0, _cidx(col)).value)
                    if h:
                        blank.append(h)
        for x in cols:
            c = x["c"]
            label = _label(ws, r0, c, c0)
            if x["total"] and len(classes) < 2:
                continue
            tv = _num(ws.cell(total_row, c).value) if total_row else None
            tf = fs.cell(total_row, c).value if total_row else None
            tf = str(tf) if isinstance(tf, str) and tf.startswith("=") else None
            if x["total"]:
                w = _weights(tf) or {_col(y["c"]): 1 / len(classes) for y in classes}
                parts = [{"col": _col(y["c"]), "label": _label(ws, r0, y["c"], c0) or ws.title, "header": y["head"],
                          "w": round(w.get(_col(y["c"]), 0.0), 6)} for y in classes]
                if tv is None:
                    continue
                out.append({"kind": "combined", "sheet": ws.title, "col": _col(c), "label": label or ws.title,
                            "header": x["head"], "total": tv, "formula": tf, "parts": parts, "asAt": date_at})
                continue
            items = []
            for r, cat_, name in rows:
                s = _num(ws.cell(r, c).value)
                s = s if s is not None and 0 <= s <= 10 else None
                text = _text(ws.cell(r, x["text"]).value) if x["text"] else ""
                note = " ".join(t for t in (_text(ws.cell(r, n).value) for n in notes) if t)
                if s is None and not text:
                    continue
                items.append({"key": criterion(name), "cat": cat_, "name": name, "score": s, "text": text, "note": note})
            scores = [i["score"] for i in items if i["score"] is not None]
            if len(scores) < 3:
                continue
            avg = sum(scores) / len(scores)
            less = re.search(r"AVERAGE\([^)]*\)\s*-\s*([\d.]+)", tf or "", re.I)
            if tv is None and less:
                tv = avg - float(less.group(1))
            out.append({"kind": "class", "sheet": ws.title, "col": _col(c), "label": label or "", "header": x["head"],
                        "items": items, "total": tv if tv is not None and 0 <= tv <= 10 else None, "formula": tf,
                        "average": round(avg, 6), "n": len(scores), "less": float(less.group(1)) if less else 0.0,
                        "asAt": date_at, "idx": si,
                        "others": sorted(t for t in above if _phrase(t) and _phrase(t) != _phrase(label or "")),
                        "blank": blank})
    return out, why


def _read_table(ws, fs, si: int) -> list[dict]:
    """A cross-manager table of scores: "Manager" and "Asset Class" across the top rows (a manager's name over its
    first column), the considerations down column B and "Total" at the foot; scores only, no commentary. A manager's
    "Total" columns and its listed holdings are left out."""
    rm = next((r for r in range(1, min(ws.max_row, 8) + 1) if _norm(ws.cell(r, 1).value or "") == "manager"), None)
    if rm is None or not _norm(ws.cell(rm + 1, 1).value or "").startswith("asset class"):
        return []
    ra = rm + 1
    rows, cat, total_row = [], "", None
    for r in range(ra + 1, min(ws.max_row, ra + 45) + 1):
        first, name = _text(ws.cell(r, 1).value), _text(ws.cell(r, 2).value)
        if first.lower().startswith("total"):
            total_row = r
            break
        if first.lower().startswith("exposure"):
            continue
        if first:
            cat = first
        if name:
            rows.append((r, cat, name))
    if not rows or not total_row:
        return []
    out, who = [], ""
    for c in range(3, ws.max_column + 1):
        who = _text(ws.cell(rm, c).value) or who
        cls_text = _text(ws.cell(ra, c).value)
        kind = " ".join(_text(ws.cell(r, c).value) for r in range(ra + 1, rows[0][0]) if isinstance(ws.cell(r, c).value, str))
        if not who or not cls_text or cls_text.lower().startswith("total") or re.search(r"\blisted\b", kind, re.I):
            continue
        items = []
        for r, cat_, name in rows:
            s = _num(ws.cell(r, c).value)
            if s is not None and 0 <= s <= 10:
                items.append({"key": criterion(name), "cat": cat_, "name": name, "score": s, "text": "", "note": ""})
        if len(items) < 3:
            continue
        scores = [i["score"] for i in items]
        tv = _num(ws.cell(total_row, c).value)
        tf = fs.cell(total_row, c).value
        tf = str(tf) if isinstance(tf, str) and tf.startswith("=") else None
        less = re.search(r"AVERAGE\([^)]*\)\s*-\s*([\d.]+)", tf or "", re.I)
        avg = sum(scores) / len(scores)
        out.append({"kind": "class", "sheet": ws.title, "col": _col(c), "label": who, "header": cls_text, "items": items,
                    "total": tv if tv is not None and 0 <= tv <= 10 else None, "formula": tf, "average": round(avg, 6),
                    "n": len(scores), "less": float(less.group(1)) if less else 0.0, "asAt": None, "idx": si,
                    "others": [], "blank": [], "table": True})
    return out


def _names_manager(t: str) -> bool:
    return bool(t) and not class_of(t) and not re.match(r"(total|score|assessment|explanation|manager|listed)\b", t.lower())


def _label(ws, r0: int, c: int, c0: int) -> str:
    """The manager named over a score column: its heading, when that names a manager rather than an asset class or a
    word like "Total"; else the name above it, or above the nearest column to its left; else the sheet's name."""
    head = _text(ws.cell(r0, c).value)
    if _names_manager(head):
        return head
    for cc in range(c, c0 + 1, -1):
        for r in range(r0 - 1, 0, -1):
            t = _text(ws.cell(r, cc).value)
            if t and not isinstance(ws.cell(r, cc).value, (dt.datetime, dt.date, int, float)):
                return t
    title = ws.title.strip()
    return "" if title.lower() in GENERIC_SHEETS else title


def _vid(x: dict) -> str:
    if x["kind"] == "combined":
        key = {"total": round(x["total"], 6), "formula": x["formula"],
               "parts": [[_norm(p["label"]), _norm(p["header"]), round(p["w"], 6)] for p in x["parts"]]}
    else:
        key = {"label": _norm(x["label"]), "header": _norm(x["header"]),
               "items": [[i["key"], i["score"], i["text"]] for i in x["items"]]}
    return hashlib.sha1(json.dumps(key, sort_keys=True).encode("utf-8")).hexdigest()[:16]


# ---------------------------------------------------------------------------------------------------------------
# The kept versions

def load_store(folder: Path) -> dict:
    path = folder / STORE_FILE
    fresh = {"about": ABOUT, "versions": [], "criteria": {}, "documents": [], "updated": None}
    if not path.exists():
        return fresh
    try:
        store = json.loads(path.read_text(encoding="utf-8"))
    except ValueError:
        # Never overwrite what was kept: set the unreadable file aside and start again.
        path.rename(path.with_suffix(f".unreadable-{dt.datetime.now():%Y%m%d%H%M%S}.json"))
        return fresh
    for k, v in fresh.items():
        store.setdefault(k, v)
    return store


def save_store(folder: Path, store: dict) -> None:
    path = folder / STORE_FILE
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(store, indent=1, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, path)


def scan(src: Path, store: dict, today: str | None = None) -> list[str]:
    """Reads every workbook in the folder into the store, keeping every version found before; returns notes on
    workbooks that could not be read."""
    today = today or dt.date.today().isoformat()
    notes = []
    by_id = {v["id"]: v for v in store["versions"]}
    seen = set()
    readable = True
    try:
        entries = sorted(src.iterdir(), key=lambda p: p.name.lower())
    except OSError as exc:
        return [f"the folder could not be read ({exc})"]
    docs = []
    for p in entries:
        if p.name.startswith("~$") or not p.is_file():
            continue
        modified = dt.datetime.fromtimestamp(p.stat().st_mtime).isoformat(timespec="seconds")
        if p.suffix.lower() not in (".xlsx", ".xlsm"):
            if p.suffix.lower() in (".docx", ".doc", ".pdf", ".msg", ".pptx"):
                docs.append({"file": p.name, "modified": modified, "named": name_date(p.name)})
            continue
        try:
            found, why = read_workbook(p)
        except Exception as exc:  # a workbook open elsewhere, or not a workbook
            readable = False
            notes.append(f"{p.name} could not be read ({type(exc).__name__}: {exc})")
            continue
        for k, t in why.items():
            store["criteria"][k] = t
        for x in found:
            vid = _vid(x)
            v = by_id.get(vid)
            if v is None:
                v = {"id": vid, **{k: x[k] for k in x if k not in ("sheet", "col", "asAt", "idx")}, "sources": []}
                store["versions"].append(v)
                by_id[vid] = v
            for k in ("others", "blank", "table"):
                if x.get(k):
                    v[k] = x[k]
            src_ = next((s for s in v["sources"] if (s["file"], s["sheet"], s["col"]) == (p.name, x["sheet"], x["col"])),
                        None)
            if src_ is None:
                # The workbook's last change when this content was first found in it: later saves that do not change
                # it do not move its date.
                src_ = {"file": p.name, "sheet": x["sheet"], "col": x["col"], "modified": modified,
                        "named": name_date(p.name), "asAt": x["asAt"], "firstSeen": today}
                v["sources"].append(src_)
            src_.update(lastSeen=today, present=True, idx=x.get("idx", 0))
            seen.add((vid, p.name, x["sheet"], x["col"]))
    if readable:
        for v in store["versions"]:
            for s in v["sources"]:
                if (v["id"], s["file"], s["sheet"], s["col"]) not in seen:
                    s["present"] = False
    store["documents"] = docs
    store["updated"] = dt.datetime.now().isoformat(timespec="seconds")
    return notes


# ---------------------------------------------------------------------------------------------------------------
# Matching to the tab's managers

def _phrase(label: str) -> str:
    head = re.split(r"\s+-\s+|\s+–\s+", label)[0]
    head = re.sub(r"\(.*?\)", " ", head)
    for pat, _ in CLASS_WORDS:
        head = re.sub(pat + r"\w*", " ", head, flags=re.I)
    return " ".join(re.sub(GENERIC, " ", _norm(head)).split())


def match_parent(label: str, parents: list[dict], held: dict[int, set], cls: str | None, overrides: dict) -> tuple[int | None, str]:
    """The external parent manager an assessment is of: the configuration's, else the one whose name holds the
    workbook's distinctive words, preferring one held in the assessed class."""
    want = overrides.get(label)
    if want:
        for i, p in enumerate(parents):
            if _norm(p["name"]) == _norm(want):
                return i, "set"
        return None, f'assessments.managers names "{want}", which is not a manager on the tab'
    phrase = _phrase(label)
    if not phrase:
        return None, "the workbook does not name the manager"
    tries = [phrase] + ([phrase.split()[0]] if " " in phrase and len(phrase.split()[0]) >= 3 else [])
    for t in tries:
        rx = re.compile(r"\b" + re.escape(t) + r"\b")
        hits = [i for i, p in enumerate(parents) if p.get("kind") == "external" and rx.search(_norm(p["name"]))]
        if not hits:
            continue
        if len(hits) > 1 and cls and cls != "EQ":
            inc = [i for i in hits if cls in held.get(i, set())]
            hits = inc or hits
        if len(hits) > 1 and cls == "EQ":
            inc = [i for i in hits if held.get(i, set()) & {"AE", "IE"}]
            hits = inc or hits
        if len(hits) == 1:
            return hits[0], "name"
        return None, "it could be " + ", ".join(parents[i]["name"] for i in hits[:4])
    # Initials, as in "ABC" for "Alpha Beta Capital".
    if " " not in phrase and 2 < len(phrase) <= 6:
        hits = [i for i, p in enumerate(parents) if p.get("kind") == "external" and
                "".join(w[0] for w in _norm(p["name"]).split()) == phrase]
        if len(hits) == 1:
            return hits[0], "initials"
    return None, f'no manager on the tab is named like "{phrase}"'


def _fund_initials(name: str) -> str:
    """A fund's initials as a team writes them, e.g. "ABC" for "Alpha Beta Credit Fund IV" (numerals left off)."""
    words = [w for w in re.sub(r"\[.*?\]|\(.*?\)", " ", name).split()
             if w.isalpha() and not re.fullmatch(r"[ivxlc]+", w, re.I)]
    return "".join(w[0] for w in words).lower() if len(words) >= 2 else ""


def _resolve_class(x: dict, held: set, overrides: dict, key: str, funds: dict | None = None) -> tuple[str | None, str]:
    set_ = overrides.get(key) or overrides.get(x["label"])
    if set_:
        return set_, "set"
    cls = class_of(x["label"]) or class_of(x["header"])
    if cls == "FI":
        fi = held & FI_CLASSES
        if len(fi) == 1:
            return fi.pop(), "name"
        cls = None
    if cls == "EQ":
        eq = held & {"AE", "IE"}
        if len(eq) == 1:
            return eq.pop(), "name"
        return ("AE" if re.search(r"australian", x["label"] + " " + x["header"], re.I) else "IE"), "name"
    if cls:
        return cls, "name"
    if len(held) == 1:
        return next(iter(held)), "held"
    # The class the commentary speaks of, among those the manager is held in, where one stands out.
    text = " ".join(i.get("text", "") for i in x.get("items", [])).lower()
    hits = sorted(((len(re.findall(pat, text)), k) for k, pat in TEXT_CLASS if k in held), reverse=True)
    if hits and hits[0][0] and (len(hits) == 1 or hits[0][0] >= 2 * hits[1][0]):
        return hits[0][1], "text"
    # Funds the commentary names by their initials.
    named = {c for c, ini in (funds or {}).items() if c in held and
             any(i and len(i) >= 3 and re.search(r"\b" + i + r"\b", text) for i in ini)}
    if len(named) == 1:
        return named.pop(), "text"
    return None, "the workbook does not say which asset class"


def _month_add(ym: str, n: int) -> str:
    y, m = int(ym[:4]), int(ym[5:7]) - 1 + n
    return f"{y + m // 12}-{m % 12 + 1:02d}"


def build(folder: Path, cfg: dict | None, parents: list[dict], lines: list[dict], months: list[str]) -> tuple[dict | None, dict]:
    """Reads the assessments folder into the kept versions and matches them to the tab's managers: the page's
    assessments and a check."""
    acfg = (cfg or {}).get("assessments") or {}
    store = load_store(folder)
    notes, read_now = [], False
    src = acfg.get("folder")
    if src:
        # The folder as this computer reaches it, where the configuration was written on another (fcim_shared).
        path = fcim_shared.locate(src) or Path(os.path.expandvars(str(src)))
        if path.is_dir():
            notes += scan(path, store)
            save_store(folder, store)
            read_now = True
        else:
            notes.append("the assessments folder is not reachable from this computer, so the assessments kept from "
                         "earlier refreshes are shown")
    if not store["versions"]:
        detail = ("No qualitative assessments are on record. Set assessments.folder in data/mcrf_config.json to the "
                  "folder that holds the asset class teams' workbooks and refresh." if not src else
                  "No assessments were found in the assessments folder" + (f": {'; '.join(notes)}" if notes else "."))
        return None, {"id": "assessments", "title": "Manager assessments", "status": "note", "detail": detail}
    skip = {str(s) for s in acfg.get("skip") or []}
    dates = acfg.get("dates") or {}
    mgr_over = acfg.get("managers") or {}
    cls_over = acfg.get("classes") or {}
    held: dict[int, set] = {}
    funds: dict[int, dict] = {}
    for ln in lines:
        if any(v for v in ln["v"] if v):
            held.setdefault(ln["parent"], set()).add(ln["cls"])
            funds.setdefault(ln["parent"], {}).setdefault(ln["cls"], set()).add(_fund_initials(ln.get("name") or ""))

    def src_date(s: dict) -> str:
        d = dates.get(s["file"])
        if d:
            return str(d)
        # A workbook saved after the month in its name (copied or opened since) whose date cell is in that month.
        named, at = s.get("named") or "", s.get("asAt") or ""
        if len(named) == 7 and s["modified"][:7] > named and at[:7] == named:
            return at[:10]
        return s["modified"][:10]

    def stamp(s: dict) -> str:
        # Within a day, the order the workbooks were last changed (a draft in the morning, the final that evening);
        # within a workbook, the order of its sheets.
        same = dates.get(s["file"]) or src_date(s) != s["modified"][:10]
        return src_date(s) + ("" if same else s["modified"][10:]) + f"#{int(s.get('idx') or 0):02d}"

    def order(s: dict) -> tuple:
        # Earliest first; on the same day, a workbook whose name gives that year before one whose name says otherwise.
        named = s.get("named") or ""
        return src_date(s), 0 if named and src_date(s).startswith(named[:4]) else 1, stamp(s)

    crit_keys = sorted(store["criteria"].keys() | {i["key"] for v in store["versions"] for i in v.get("items", [])},
                       key=lambda k: (ORDER.index(k) if k in ORDER else 99, k))
    names = {}
    for v in store["versions"]:
        for i in v.get("items", []):
            names.setdefault(i["key"], (i["cat"], i["name"]))
    criteria = [{"key": k, "cat": names.get(k, ("", k))[0], "name": names.get(k, ("", k))[1],
                 "why": store["criteria"].get(k, "")} for k in crit_keys]
    ci = {c["key"]: j for j, c in enumerate(criteria)}
    rule = str(acfg.get("score") or "workbook")
    out, combined, unmatched = [], [], []
    for v in store["versions"]:
        srcs = [s for s in v["sources"] if s["file"] not in skip and f"{s['file']}|{s['sheet']}" not in skip]
        if not srcs:
            continue
        first = min(srcs, key=order)
        date = src_date(first)
        key = f"{first['file']}|{first['sheet']}|{first['col']}"
        where = [{"file": s["file"], "sheet": s["sheet"], "col": s["col"], "date": src_date(s), "named": s.get("named"),
                  "present": s.get("present", False), "asAt": s.get("asAt")} for s in sorted(srcs, key=order)]
        if v["kind"] == "combined":
            parts = []
            for x in v["parts"]:
                hint = class_of(x["label"]) or class_of(x["header"])
                pi, _ = match_parent(x["label"] or v["label"], parents, held, hint, mgr_over)
                pc_ = _resolve_class(x, held.get(pi, set()), {}, "")[0] if pi is not None else hint
                parts.append({"label": x["label"], "header": x["header"], "w": x["w"], "p": pi, "cls": pc_})
            gs = {parents[q["p"]].get("group") for q in parts if q["p"] is not None}
            combined.append({"id": v["id"], "g": gs.pop() if len(gs) == 1 else None, "label": v["label"], "date": date,
                             "score": round(v["total"], 4), "formula": v.get("formula"), "parts": parts,
                             "sources": where})
            continue
        cls_hint = class_of(v["label"]) or class_of(v["header"])
        p, how = match_parent(v["label"], parents, held, cls_hint, mgr_over)
        if p is None:
            unmatched.append({"id": v["id"], "label": v["label"], "header": v["header"], "date": date,
                              "file": first["file"], "sheet": first["sheet"], "why": how})
            continue
        cls, how_c = _resolve_class(v, held.get(p, set()), cls_over, key, funds.get(p))
        checks = []
        if how == "initials":
            checks.append({"k": "initials", "label": v["label"]})
        if how_c in ("held", "text"):
            checks.append({"k": how_c})
        if v.get("others"):
            checks.append({"k": "others", "names": v["others"]})
        if v.get("blank"):
            checks.append({"k": "blank", "names": v["blank"]})
        if v.get("table"):
            checks.append({"k": "table"})
        if cls is None:
            unmatched.append({"id": v["id"], "label": v["label"], "header": v["header"], "date": date,
                              "file": first["file"], "sheet": first["sheet"], "why": how_c})
            continue
        recorded = v.get("total")
        score = v["average"] if rule == "average" or recorded is None else recorded
        out.append({
            "id": v["id"], "p": p, "cls": cls, "clsFrom": how_c, "label": v["label"], "header": v["header"],
            "date": date, "stamp": stamp(first), "month": date[:7], "score": round(score, 4),
            "recorded": None if recorded is None else round(recorded, 4), "average": round(v["average"], 4),
            "less": v.get("less", 0.0), "n": v["n"], "formula": v.get("formula"),
            "items": [[ci[i["key"]], i["score"], i["text"], i["note"]] for i in v["items"]],
            "sources": where, "due": _month_add(date[:7], int(acfg.get("reviewMonths") or REVIEW_MONTHS)),
            "table": bool(v.get("table")), "checks": checks,
        })
    # A table of scores alone is for reference where the manager and class have an assessment with commentary.
    full = {(a["p"], a["cls"]) for a in out if not a["table"]}
    for a in out:
        a["ref"] = a["table"] and (a["p"], a["cls"]) in full
        if a["ref"]:
            a["checks"].append({"k": "ref"})
    # A total that is the plain average where the template's other workbooks take 1 off.
    big = [a for a in out if not a["table"] and a["n"] >= 15]
    if sum(1 for a in big if a["less"]) * 2 > len(big):
        for a in big:
            if not a["less"]:
                a["checks"].append({"k": "plain"})
    # Two sets of scores for one manager and class in the same sheet: one is likely a draft.
    for a in out:
        twin = [b for b in out if b is not a and (b["p"], b["cls"]) == (a["p"], a["cls"]) and
                (b["sources"][0]["file"], b["sources"][0]["sheet"]) == (a["sources"][0]["file"], a["sources"][0]["sheet"])]
        if twin:
            a["checks"].append({"k": "twin", "cols": [b["sources"][0]["col"] for b in twin]})
            # Where only some take 1 off as the template does, the others are taken as the earlier draft.
            if not a["less"] and any(b["less"] for b in twin):
                a["checks"].append({"k": "plain"})
                a["stamp"] = a["stamp"][:-3] + "#!" + a["stamp"][-2:]
    # Current: the latest version for each manager and class (by date, then the time its workbook last changed).
    out.sort(key=lambda a: (a["p"], a["cls"], a["stamp"]))
    latest = {}
    for a in out:
        if not a["ref"]:
            latest[(a["p"], a["cls"])] = a["id"]
    for a in out:
        a["current"] = latest.get((a["p"], a["cls"])) == a["id"]
    docs = []
    for d in store.get("documents") or []:
        file = _norm(d["file"])
        ps = sorted(i for i, p in enumerate(parents) if p.get("kind") == "external" and _phrase(p["name"]) and
                    re.search(r"\b" + re.escape(_phrase(p["name"])) + r"\b", file))
        # A document is dated by the date in its name (a memo's month), else its last change.
        named = d.get("named")
        when = dates.get(d["file"]) or (named + "-01" if named and len(named) == 7 else d["modified"][:10])
        docs.append({"file": d["file"], "date": str(when), "named": named, "p": ps})
    page = {"criteria": criteria, "list": out, "combined": combined, "unmatched": unmatched, "documents": docs,
            "folder": str(src or ""), "score": rule, "reviewMonths": int(acfg.get("reviewMonths") or REVIEW_MONTHS),
            "read": store.get("updated"), "readNow": read_now}
    cur = [a for a in out if a["current"]]
    gone = sum(1 for v in store["versions"] if v["sources"] and not any(s.get("present") for s in v["sources"]))
    detail = (f"{len(cur)} current qualitative assessments of {len({a['p'] for a in cur})} managers, with "
              f"{len(out) - len(cur)} earlier versions and {len(combined)} combined scores, from the asset class "
              f"teams' workbooks" + (" (read this refresh)" if read_now else " (kept from earlier refreshes)") + ".")
    if gone:
        detail += f" {gone} versions are no longer in any workbook and are kept on record."
    if unmatched:
        detail += (" Not matched to a manager and asset class on the tab: " +
                   "; ".join(f"{u['label'] or u['file']} ({u['file']}, {u['sheet']}): {u['why']}" for u in unmatched[:4]) +
                   (f" and {len(unmatched) - 4} more" if len(unmatched) > 4 else "") +
                   ". Name them in assessments.managers or assessments.classes in data/mcrf_config.json.")
    if notes:
        detail += " " + "; ".join(n[0].upper() + n[1:] for n in notes) + "."
    status = "pass" if not unmatched and not notes else "note"
    return page, {"id": "assessments", "title": "Manager assessments", "status": status, "detail": detail}
