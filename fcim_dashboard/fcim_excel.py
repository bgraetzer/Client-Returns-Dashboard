"""Write the FCIM + VIF returns check workbook from the dashboard's data, for tying out in Excel."""
from __future__ import annotations

from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font
from openpyxl.utils import get_column_letter

BASES = (("509", "franking on"), ("505", "franking off"))
PCT, DOLLARS = "0.0000", "#,##0"


def _sheet(wb, title: str, header: list[str], rows: list[list], formats: dict | None = None, widths=None):
    ws = wb.create_sheet(title[:31])
    ws.append(header)
    for cell in ws[1]:
        cell.font = Font(bold=True)
        cell.alignment = Alignment(wrap_text=True, vertical="top")
    for row in rows:
        ws.append(row)
    for col, fmt in (formats or {}).items():
        for cell in ws[get_column_letter(col)][1:]:
            cell.number_format = fmt
    for i, w in enumerate(widths or [], start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = "B2"
    return ws


def _sub(a, b):
    return None if a is None or b is None else round(a - b, 6)


def write(path: Path, data: dict, risk: dict | None = None, fees: dict | None = None) -> None:
    """`risk` holds the Risk tie-out's rows (fcim_risk.tieout), if the Vault's risk figures were pulled; `fees`
    the fee engine's output (fcim_fees.fees), whose holdings the Fees sheets list."""
    months, wb = data["months"], Workbook()
    ws = wb.active
    ws.title = "Read me"
    prov = [f"{p['month']} (State Street's daily figures to {p['asof']}"
            + ("" if p["complete"] else ", part month") + ")" for p in data.get("provisional", [])]
    lines = [
        ("FCIM + VIF returns check", True),
        (f"Latest official month {data['latestMonth']}; loaded {data['asat']}; built {data['generatedAt']}.", False),
        *(((f"Provisional months, until the official figures are loaded: {'; '.join(prov)}.", False),)
          if prov else ()),
        ("Official figures from the VFMC Data Layer. Internal use only.", False),
        ("Returns and benchmarks in per cent; net alpha and attribution in percentage points.", False),
        ("Risk: tracking error and volatility in per cent a year, over the 1, 3 or 5 years to each month; "
         "information ratios are annualised net alpha over tracking error. 'Risk tie-out' sets the Vault's own "
         "risk figures for each holding beside the page's method on the Vault's monthly figures and on the "
         "dashboard's official ones; 'Risk inputs' lists the months where those monthly figures differ.", False),
        ("Fees: each month's fee is the gross of fees return less the Net of fees 2 return, in percentage points, "
         "for each asset class weighted by opening value ('Fees') and for each holding ('Fees by holding'). The "
         "allowance is the same gap between gross and Net of fees 2 benchmarks.", False),
        ("Managers: each manager line's weight (per cent of the total), contribution and value added to its asset "
         "class (percentage points of the total), its own return and benchmark, and its fee, each month at Net of "
         "fees 2 (franking off). 'Managers tie' adds each class's lines and sets them beside its selection in the "
         "attribution.", False),
        ("Source codes: o official; x official but more than 0.10pp from its own monthly figures compounded "
         "(shown as published); f filled between month and FYTD; c chain-linked; d derived benchmark; "
         "5 Net of fees 2 standing in for Net of fees 4; p provisional, from State Street's daily figures; "
         "- not available.", False),
        ("", False), ("Assumptions", True), *((a, False) for a in data["assumptions"]),
    ]
    for text, bold in lines:
        ws.append([text])
        ws.cell(ws.max_row, 1).font = Font(bold=bold)
    ws.column_dimensions["A"].width = 140

    for basis, name in BASES:
        b = data["bases"][basis]
        t, sh = b["total"], b["total"]["share"]
        rows = []
        for i, m in enumerate(months):
            rows.append([m, t["r"][i], t["b"][i], _sub(t["r"][i], t["b"][i]),
                         t["rFytd"][i], t["bFytd"][i], _sub(t["rFytd"][i], t["bFytd"][i]),
                         t["r1y"][i], t["b1y"][i], _sub(t["r1y"][i], t["b1y"][i]),
                         t["r3y"][i], t["b3y"][i], _sub(t["r3y"][i], t["b3y"][i]),
                         "".join(t["src"][k][i] for k in ("r", "b", "rFytd", "bFytd", "r1y", "b1y", "r3y", "b3y")),
                         sh["FCIM"][i], sh["VIF"][i], sh["CASH"][i], t["bmv"][i]])
        _sheet(wb, f"Total ({name})",
               ["Month", "Return", "Benchmark", "Net alpha", "FYTD return", "FYTD benchmark", "FYTD alpha",
                "1y return", "1y benchmark", "1y alpha", "3y return pa", "3y benchmark pa", "3y alpha pa",
                "Sources (r b fytd 1y 3y)", "FCIM share %", "VIF share %", "Cash account share %",
                "Opening value $"], rows,
               {**{c: PCT for c in range(2, 14)}, 15: "0.00", 16: "0.00", 17: "0.00", 18: DOLLARS},
               [9] + [11] * 12 + [14, 9, 9, 9, 18])

        a, cls = b["attribution"], b["attribution"]["classes"]
        first = months.index(data["attributionFrom"])
        mo = a["month"]
        rows = []
        for i in range(first, len(months)):
            rows.append([months[i], _sub(t["r"][i], t["b"][i]), *(c["a"][i] for c in cls), mo["vif"][i],
                         *(c["al"][i] for c in cls), mo["mix"][i], mo["rounding"][i], mo["closes"][i]])
        _sheet(wb, f"Attribution ({name})",
               ["Month", "Net alpha", *(f"Selection: {c['name']}" for c in cls), "VIF, before class data",
                *(f"Allocation: {c['name']}" for c in cls), "Benchmark mix and timing", "Rounding",
                "Check (should be 0)"], rows, {c: PCT for c in range(2, 2 * len(cls) + 7)},
               [9] + [12] * (2 * len(cls) + 5))

        rows = []
        for key, label in (("fytd", "FYTD"), ("1y", "1 year")):
            p = a["periods"][key]
            for i in range(first, len(months)):
                if p["closes"][i] is None:
                    continue
                official = _sub(t["rFytd"][i], t["bFytd"][i]) if key == "fytd" else _sub(t["r1y"][i], t["b1y"][i])
                rows.append([months[i], label, official, p["selection"][i], p["allocation"][i], p["vif"][i],
                             p["mix"][i], p["rounding"][i], p["compounding"][i], p["toOfficial"][i], p["closes"][i]])
        _sheet(wb, f"Linked ({name})",
               ["Month", "Period", "Net alpha (official)", "Selection", "Allocation", "VIF, before class data",
                "Benchmark mix and timing", "Rounding", "Compounding", "Difference to official",
                "Check (should be 0)"], rows, {c: PCT for c in range(3, 12)}, [9, 8] + [13] * 9)

        for j in sorted({months.index(data["latestMonth"]), months.index(data.get("focusMonth") or months[-1])}):
            rows = [[c["name"], c["w"][j], c["saa"][j], c["r"][j], c["b"][j], _sub(c["r"][j], c["b"][j]),
                     c["c"][j], c["a"][j], c["al"][j], c["rFytd"][j], c["bFytd"][j], c["aFytd"][j],
                     c["alFytd"][j], c["r1y"][j], c["b1y"][j], c["r3y"][j], c["b3y"][j], c["bmv"][j],
                     c["marks"][j], c.get("benchmark") or ""] for c in cls]
            _sheet(wb, f"Classes {months[j]} ({name})",
                   ["Asset class", "Weight %", "SAA %", "Return", "Benchmark", "Relative", "Contribution",
                    "Selection", "Allocation", "FYTD return", "FYTD benchmark", "FYTD selection",
                    "FYTD allocation", "1y return", "1y benchmark", "3y return pa", "3y benchmark pa",
                    "Opening value $", "Marks", "Benchmark (State Street description)"], rows,
                   {**{c: PCT for c in range(2, 18)}, 2: "0.00", 3: "0.00", 18: DOLLARS},
                   [24] + [11] * 16 + [16, 7, 70])

        rows = []
        for c in b["clients"]:
            for i, m in enumerate(months):
                if c["r"][i] is None and c["rFytd"][i] is None:
                    continue
                rows.append([c["code"], m, *(c[k][i] for k in ("r", "b", "rFytd", "bFytd", "r1y", "b1y", "r3y", "b3y")),
                             "".join(c["src"][k][i] for k in ("r", "b", "rFytd", "bFytd", "r1y", "b1y", "r3y", "b3y")),
                             c["bmv"][i]])
        _sheet(wb, f"Clients ({name})",
               ["Client", "Month", "Return", "Benchmark", "FYTD return", "FYTD benchmark", "1y return",
                "1y benchmark", "3y return pa", "3y benchmark pa", "Sources", "Opening value $"], rows,
               {**{c: PCT for c in range(3, 11)}, 12: DOLLARS}, [8, 9] + [11] * 8 + [10, 18])

        rk = (data.get("risk") or {}).get("total", {}).get(basis)
        if rk:
            rf = data["risk"].get("riskFree") or [None] * len(months)
            stats = [(k, y) for k in ("te", "vol", "ir") for y in (1, 3, 5)]
            rows = [[m, t["r"][i], t["b"][i], _sub(t["r"][i], t["b"][i]), rf[i],
                     *(rk[f"{k}{y}"][i] for k, y in stats)] for i, m in enumerate(months)]
            words = {"te": "Tracking error", "vol": "Volatility", "ir": "Information ratio"}
            _sheet(wb, f"Risk ({name})",
                   ["Month", "Return", "Benchmark", "Net alpha", "Bank bill return",
                    *(f"{words[k]} {y}y" for k, y in stats)], rows,
                   {c: PCT for c in range(2, 6 + len(stats))}, [9] + [11] * (4 + len(stats)))

    if risk:
        _sheet(wb, "Risk tie-out",
               ["Holding", "Asset class", "Part", "Month", "Measure", "Years", "Vault",
                "Method on the Vault's monthly figures", "Page on the dashboard's monthly figures", "Note"],
               risk["figures"], {7: PCT, 8: PCT, 9: PCT}, [10, 22, 6, 9, 17, 6, 11, 15, 15, 60])
        _sheet(wb, "Risk inputs",
               ["Holding", "Asset class", "Part", "Month", "Vault return", "Dashboard return", "Vault benchmark",
                "Dashboard benchmark"], risk["inputs"], {c: PCT for c in range(5, 9)}, [10, 22, 6, 9] + [12] * 4)

    f = data.get("fees")
    if f:
        rows = []
        for i, m in enumerate(months):
            if f["total"]["fee"][i] is None:
                continue
            for c in [{"name": "FCIM + VIF total", **f["total"], "cover": [None] * len(months)}, *f["classes"]]:
                if c["fee"][i] is None and c["bmv"][i] is None:
                    continue
                rows.append([m, c["name"], c["fee"][i], c["allow"][i], c["cover"][i], c["bmv"][i], c["dollars"][i]])
        _sheet(wb, "Fees",
               ["Month", "Asset class", "Fee (gross less Net of fees 2 return)", "Benchmark fee allowance",
                "Coverage (share of opening value)", "Opening value $", "Fee $"], rows,
               {3: PCT, 4: PCT, 5: "0.0%", 6: DOLLARS, 7: DOLLARS}, [9, 24, 14, 14, 12, 18, 14])
    if fees:
        rows = []
        for h in fees["holdings"]:
            for i, m in enumerate(months):
                if h["bmv"][i] != h["bmv"][i]:
                    continue
                cell = lambda v: None if v != v else round(float(v), 6)  # noqa: E731
                rows.append([m, h["entity"], h["name"], h["key"], h["part"], cell(h["fee"][i]), cell(h["allow"][i]),
                             cell(h["bmv"][i]), cell(h["dollars"][i])])
        _sheet(wb, "Fees by holding",
               ["Month", "Holding", "Name", "Asset class", "Part", "Fee (gross less Net of fees 2 return)",
                "Benchmark fee allowance", "Opening value $", "Fee $"], rows,
               {6: PCT, 7: PCT, 8: DOLLARS, 9: DOLLARS}, [9, 11, 30, 8, 6, 14, 14, 18, 14])

    mg = data.get("managers")
    if mg:
        cls = data["bases"]["505"]["attribution"]["classes"]
        order = {c["key"]: k for k, c in enumerate(cls)}
        names = {c["key"]: c["name"] for c in cls}
        first, last = months.index(mg["from"]), months.index(mg["to"])
        keyed, sums = [], {}
        for ln in mg["lines"]:
            p = mg["parents"][ln["parent"]]
            for j, w in enumerate(ln["w"]):
                i = ln["s"] + j
                if w is None or i > last:
                    continue
                keyed.append(((i, order.get(ln["cls"], 99), -abs(w)),
                              [months[i], names.get(ln["cls"], ln["cls"]), p["name"], ln["name"], ln["kind"],
                               ", ".join(ln["entities"]), w, ln["c"][j], ln["v"][j], ln["r"][j], ln["b"][j],
                               ln["f"][j]]))
                sums[(i, ln["cls"])] = sums.get((i, ln["cls"]), 0.0) + (ln["v"][j] or 0.0)
        rows = [r for _, r in sorted(keyed, key=lambda t: t[0])]
        _sheet(wb, "Managers",
               ["Month", "Asset class", "Manager", "Line", "Kind", "Holdings", "Weight % of total",
                "Contribution", "Value added to the class", "Return", "Own benchmark", "Fee"], rows,
               {7: "0.00", **{c: PCT for c in range(8, 13)}}, [9, 22, 30, 40, 10, 30, 10, 12, 12, 10, 10, 10])
        rows = [[months[i], c["name"], c["a"][i], round(sums.get((i, c["key"]), 0.0), 6),
                 _sub(c["a"][i] or 0.0, sums.get((i, c["key"]), 0.0))]
                for i in range(first, last + 1) for c in cls if c["a"][i] is not None or (i, c["key"]) in sums]
        _sheet(wb, "Managers tie",
               ["Month", "Asset class", "Selection (Attribution, franking off)", "Sum of the lines' value added",
                "Difference (rounding only)"], rows, {3: PCT, 4: PCT, 5: PCT}, [9, 24, 16, 16, 14])

    _sheet(wb, "Checks", ["Status", "Check", "Detail"],
           [[c["status"], c["title"], c["detail"]] for c in data["checks"]], widths=[8, 44, 140])
    _sheet(wb, "Queries", ["File", "Fund tree", "Return type", "Used for", "Rows", "Last month", "SQL"],
           [[s.get("file"), s.get("tree"), s.get("returnType"), s.get("use"), s.get("rows"), s.get("lastMonth"),
             s.get("sql")] for s in data["sources"]], widths=[22, 16, 12, 50, 8, 12, 140])
    wb.save(path)
