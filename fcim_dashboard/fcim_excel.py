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


def write(path: Path, data: dict, risk: dict | None = None) -> None:
    """`risk` holds the Risk tie-out's rows (fcim_risk.tieout), if the Vault's risk figures were pulled."""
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

    _sheet(wb, "Checks", ["Status", "Check", "Detail"],
           [[c["status"], c["title"], c["detail"]] for c in data["checks"]], widths=[8, 44, 140])
    _sheet(wb, "Queries", ["File", "Fund tree", "Return type", "Used for", "Rows", "Last month", "SQL"],
           [[s.get("file"), s.get("tree"), s.get("returnType"), s.get("use"), s.get("rows"), s.get("lastMonth"),
             s.get("sql")] for s in data["sources"]], widths=[22, 16, 12, 50, 8, 12, 140])
    wb.save(path)
