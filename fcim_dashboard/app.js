/* FCIM + VIF returns dashboard. Draws the page from window.FCIM_DATA, which
   refresh_fcim_data.py builds from the BNY Data Vault. No figures live in this file. */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const C = window.FcimCalc;
  const G = window.FcimCharts;
  const R = window.FcimRisk;
  const DATA = window.FCIM_DATA;

  if (!C || !G || !R || !DATA ||  !DATA.bases || !Array.isArray(DATA.months) || !DATA.months.length) {
    $("empty").hidden = false;
    $("asat-line").textContent = "No Vault data has been loaded on this computer yet.";
    return;
  }

  const months = DATA.months;
  const L = months.length - 1;
  const IDX = new Map(months.map((m, i) => [m, i]));
  const NA = '<span class="muted">n/a</span>';
  const NAMES = {
    ESSDB: "Emergency Services Superannuation Scheme",
    ESSSF: "Ex State Superannuation Fund",
    TAC: "Transport Accident Commission",
    VMIA: "Victorian Managed Insurance Authority",
    VWA: "Victorian Workcover Authority",
    VIF: "Victorian Investment Fund",
  };
  const FAMILY = {
    equities: "Equities", real: "Real assets", alternatives: "Alternatives",
    defensive: "Defensive", cash: "Cash", overlay: "Overlay", vif: "VIF",
  };
  const MARK_TEXT = {
    x: "official, but more than 0.10pp away from the Vault's own monthly returns compounded; shown as published",
    f: "filled in from the matching official 1 month or financial year to date figure",
    c: "chain-linked from official monthly returns, as the Vault has no figure for this period",
    d: "derived from the official benchmarks of FCIM, VIF and the cash account, as the Vault publishes no benchmark for the total",
    "5": "Net of fees 2 standing in for a missing Net of fees 4 figure",
    n: "all or part of this class has no benchmark in the Vault; that part is measured against the total benchmark, and any benchmark shown covers the rest",
    p: "provisional: estimated from State Street's daily figures until the official month-end figures are in the Vault",
  };
  const MARK_SHORT = {
    x: "published figure, differs from monthly", f: "filled in", c: "chain-linked",
    d: "derived", "5": "Net of fees 2", n: "partly against the total benchmark", p: "provisional",
  };
  // The data codes Net of fees 2 standing in as "5"; the page shows a letter, so the mark is not read as a power.
  const MARK_SHOW = { "5": "s" };
  const shown = (code) => MARK_SHOW[code] || code;
  const SERIES = {
    r: "monthly return", b: "monthly benchmark", rFytd: "financial year to date return",
    bFytd: "financial year to date benchmark", r1y: "1 year return", b1y: "1 year benchmark",
    r3y: "3 year return", b3y: "3 year benchmark",
  };
  const WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
  const PERIOD_KEYS = ["month", "fytd", "1y", "3y"];
  const SHORT_PERIOD = { month: "Month", fytd: "FY to date", "1y": "1 year", "3y": "3 years" };

  // Months estimated from State Street's daily figures until the official month-end figures are in the Vault.
  const provOf = (i) => C.provisionalOf(DATA, months[i]);
  const isProv = (i) => i >= 0 && i <= L && !!provOf(i);
  const FOCUS = IDX.has(DATA.focusMonth) ? IDX.get(DATA.focusMonth) : L;
  const provIn = (i0, i1) => {
    for (let k = Math.max(0, i0); k <= Math.min(L, i1); k++) if (isProv(k)) return true;
    return false;
  };
  // The stretch of a line chart, as [from, to] in its own positions, that runs into provisional figures.
  // `toMonth` maps a position to its month; positions without a figure in `series` are left out.
  function provZone(toMonth, series, j0, j1) {
    let lo = null, hi = null;
    for (let j = j0; j <= j1; j++) {
      if (!isProv(toMonth(j)) || !C.isNum(C.at(series, j))) continue;
      if (lo === null) lo = j;
      hi = j;
    }
    return lo === null ? null : [lo - 1, hi];
  }

  const state = {
    key: DATA.bases["509"] ? "509" : Object.keys(DATA.bases)[0],
    i: FOCUS,
    attrPeriod: "month",
    classPeriod: "month",
    range: "60",
    rollRange: "120",
    recEnd: L,
    tab: location.hash === "#risk" ? "risk" : "returns",
    win: "3y",
    measure: "te",
  };

  const basis = () => DATA.bases[state.key];
  const franked = () => state.key === "509";
  const indexOf = (m) => (IDX.has(m) ? IDX.get(m) : null);
  const pct = (v, dp = 2) => (C.isNum(v) ? `${C.fmt(v, dp)}%` : "n/a");
  const pp = (v, dp = 2) => (C.isNum(v) ? `${C.signed(v, dp)}pp` : "n/a");
  const toneOf = (v, kind = "month") => {
    const cat = C.category(v, kind);
    return cat ? C.TONE[cat.key] || "" : "";
  };
  const kindOf = (period) => (period === "month" ? "month" : "period");

  // innerHTML only when it changes, so re-renders do not disturb the page.
  const written = new Map();
  function put(id, text) {
    if (written.get(id) === text) return false;
    written.set(id, text);
    $(id).innerHTML = text;
    return true;
  }

  // A figure can carry more than one mark, such as "np": no benchmark for part of the class, and provisional.
  function mark(code) {
    const list = [...(code || "")].filter((c) => MARK_SHORT[c]);
    if (!list.length) return "";
    return `<sup class="mark">${C.esc(list.map(shown).join(","))}</sup><span class="visually-hidden"> (${list.map((c) => MARK_SHORT[c]).join("; ")})</span>`;
  }
  const useMarks = (used, code) => [...(code || "")].forEach((c) => MARK_SHORT[c] && used.add(c));
  const codeAt = (src, k, i) => (src && src[k] && src[k][i] ? src[k][i] : "");

  function num(v, dp = 2, code = "", extra = "") {
    if (!C.isNum(v)) return `<td${extra}>${NA}${mark(code === "-" ? "" : String(code || "").replace("p", ""))}</td>`;
    return `<td${extra} title="${C.fmt(v, 4)}">${C.fmt(v, dp)}${mark(code)}</td>`;
  }
  function alphaCell(v, kind = "month", dp = 2) {
    if (!C.isNum(v)) return `<td>${NA}</td>`;
    const tone = toneOf(v, kind);
    return `<td${tone ? ` class="${tone}"` : ""} title="${C.signed(v, 4)}">${C.signed(v, dp)}</td>`;
  }
  function wordCell(v, kind = "month") {
    const cat = C.category(v, kind);
    if (!cat) return '<td class="word"></td>';
    const tone = C.TONE[cat.key] || "";
    return `<td class="word${tone ? ` ${tone}` : ""}">${cat.word}</td>`;
  }
  const swatchSpan = (family) => (family ? `<span class="swatch fam-${C.esc(family)}" aria-hidden="true"></span>` : "");

  const sample = (cls) =>
    `<svg width="24" height="10" aria-hidden="true" focusable="false"><line class="${cls}" x1="1" y1="5" x2="23" y2="5"/></svg>`;
  const box = (cls) =>
    `<svg width="14" height="10" aria-hidden="true" focusable="false"><rect class="${cls}" width="14" height="10"/></svg>`;
  const key = (svg, text) => `<span class="key">${svg}${text}</span>`;
  const hatchBox = (cls) =>
    `<svg width="14" height="10" aria-hidden="true" focusable="false"><rect class="${cls}" width="14" height="10"/><rect class="hatch" width="14" height="10"/></svg>`;
  const HINT = '<span class="screen-only">Point at a chart, or select it and use the arrow keys, to read any month.</span>';

  // Half the drawn width of a chart label, so labels can be placed without overlapping.
  const halves = new Map();
  let ruler;
  function half(word) {
    if (!halves.has(word)) {
      if (ruler === undefined) {
        ruler = null;
        try {
          ruler = document.createElement("canvas").getContext("2d");
          if (ruler) ruler.font = `600 11px ${getComputedStyle(document.body).fontFamily}`;
        } catch (e) {
          ruler = null;
        }
      }
      const w = ruler ? ruler.measureText(word).width : word.length * 6.6;
      halves.set(word, w / 2 + 1);
    }
    return halves.get(word);
  }

  function press(group, attr, value) {
    group.querySelectorAll(`button[${attr}]`).forEach((b) => b.setAttribute("aria-pressed", String(b.getAttribute(attr) === value)));
  }
  function segmented(group, attr, choose) {
    group.addEventListener("click", (e) => {
      const b = e.target.closest(`button[${attr}]`);
      if (!b || !group.contains(b)) return;
      const value = b.getAttribute(attr);
      press(group, attr, value);
      choose(value);
    });
  }

  function timeLabel(iso) {
    const s = String(iso || "");
    const h = Number(s.slice(11, 13));
    const mi = s.slice(14, 16);
    if (s.length < 16 || !Number.isFinite(h) || !/^\d\d$/.test(mi)) return "";
    return `${((h + 11) % 12) + 1}:${mi} ${h < 12 ? "am" : "pm"}`;
  }
  const stamp = (iso) => {
    if (!iso) return "";
    const t = timeLabel(iso);
    return `${C.dateLabel(String(iso).slice(0, 10))}${t ? `, ${t}` : ""}`;
  };

  // A provisional month's daily figures run to `asof`; "(part month)" when the month has not yet ended.
  const provSpan = (p) => `${C.dateLabel(p.asof)}${p.complete ? "" : " (part month)"}`;

  function asatLine() {
    const bits = [`Official monthly figures to ${C.longMonth(DATA.latestMonth)}, after fees`];
    (DATA.provisional || []).forEach((p) => {
      if (IDX.has(p.month)) bits.push(`provisional ${C.longMonth(p.month)} from State Street's daily figures to ${provSpan(p)}`);
    });
    if (DATA.asat) bits.push(`Vault as at ${C.dateLabel(DATA.asat)}${DATA.updated ? ` (updated ${stamp(DATA.updated)})` : ""}`);
    if (DATA.pulledAt) bits.push(`pulled ${stamp(DATA.pulledAt)}`);
    else if (DATA.generatedAt) bits.push(`built ${stamp(DATA.generatedAt)} from saved Vault extracts`);
    $("asat-line").textContent = bits.join(" · ");
  }

  function downloadCsv() {
    const text = "\ufeff" + C.toCsv(C.monthlyRows(DATA, state.key));
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `fcim-vif-monthly-${franked() ? "with" : "without"}-franking-to-${months[L]}${isProv(L) ? "-provisional" : ""}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function buildMonthSelect() {
    let out = "";
    let fy = null;
    for (let i = L; i >= 0; i--) {
      const name = C.fyName(months[i]);
      if (name !== fy) {
        if (fy !== null) out += "</optgroup>";
        out += `<optgroup label="Financial year ${C.esc(name)}">`;
        fy = name;
      }
      const p = provOf(i);
      out += `<option value="${i}">${C.longMonth(months[i])}${p ? (p.complete ? " · provisional" : " · part month") : ""}</option>`;
    }
    // The Returns and Risk tabs each have a month list; both choose the one month for the page.
    ["month-select", "risk-month-select"].forEach((id) => {
      const sel = $(id);
      sel.innerHTML = `${out}</optgroup>`;
      sel.value = String(state.i);
      sel.addEventListener("change", () => select(Number(sel.value)));
    });
  }

  /* Charts. Each maps a position j on its own axis to a month on the page.
     Choosing a position chooses that month for the whole page; pointing only previews it. */
  const charts = {};
  function chart(name, base, spec) {
    const ch = Object.assign(
      { name, fig: $(`${base}-chart`), plot: $(`${base}-plot`), readout: $(`${base}-readout`), geom: null, hover: null, a: [], o: [] },
      spec
    );
    charts[name] = ch;
    if (ch.kind === "pick") bindPick(ch);
    else bindChart(ch);
    return ch;
  }
  const plotWidth = (ch) => Math.max(240, Math.round(ch.plot.clientWidth) || 320);

  function readoutHtml(parts) {
    const [first, ...rest] = parts;
    const tail = rest.map((p) => (p.tone ? `<span class="${p.tone}">${p.text}</span>` : p.text));
    return [`<b>${first.text}</b>`].concat(tail).join(" · ");
  }
  const readoutText = (parts) => parts.map((p) => p.text).join(", ");

  // Readout parts for a return, its benchmark and the net alpha between them.
  function rba(label, r, b, kind = "month", unit = "") {
    const a = C.diff(r, b);
    const parts = [{ text: label }, { text: `return ${pct(r)}${unit}` }, { text: `benchmark ${pct(b)}${unit}` }];
    if (C.isNum(a)) parts.push({ text: `net alpha ${pp(a)}${unit}`, tone: toneOf(a, kind) });
    return parts;
  }

  function indexAt(ch, e) {
    const g = ch.geom;
    const svg = ch.plot.querySelector("svg");
    if (!g || !svg) return null;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / (r.width || 1)) * g.W;
    const j =
      ch.kind === "bars"
        ? g.i0 + Math.floor((x - g.m.l) / g.slot)
        : Math.round(g.i0 + ((x - g.m.l) / Math.max(1, g.W - g.m.l - g.m.r)) * (g.i1 - g.i0));
    return Math.max(g.i0, Math.min(g.i1, j));
  }

  function dot(c, x, v, g) {
    if (!c) return;
    if (!C.isNum(v)) {
      c.style.display = "none";
      return;
    }
    c.setAttribute("cx", String(x));
    c.setAttribute("cy", String(g.py(v)));
    c.style.display = "";
  }

  function paint(ch) {
    if (ch.kind === "pick") {
      paintPick(ch);
      return;
    }
    const g = ch.geom;
    const svg = ch.plot.querySelector("svg");
    if (!g || !svg) return;
    const j = ch.hover != null ? ch.hover : ch.toJ(state.i);
    ch.readout.innerHTML = j != null ? readoutHtml(ch.parts(j)) : ch.idle();
    if (ch.kind === "bars") {
      const slot = svg.querySelector(".slot-hover");
      if (!slot) return;
      if (ch.hover == null) {
        slot.style.display = "none";
        return;
      }
      slot.setAttribute("x", String(g.px(ch.hover) - g.slot / 2));
      slot.style.display = "";
      return;
    }
    const crosses = ch.plot.querySelectorAll(".cross");
    if (!crosses.length) return;
    if (j == null) {
      crosses.forEach((c) => (c.style.display = "none"));
      return;
    }
    // The first cross is the chart's own; any after it belong to the net alpha strip beneath, which shares its x.
    const x = g.px(j);
    crosses.forEach((c) => {
      const line = c.querySelector(".crosshair");
      if (line) {
        line.setAttribute("x1", String(x));
        line.setAttribute("x2", String(x));
      }
      c.style.display = "";
    });
    // Charts of several lines keep them in `series`, and each dot names its line.
    if (ch.series) {
      crosses[0].querySelectorAll("circle[data-k]").forEach((c) => dot(c, x, C.at(ch.series[Number(c.dataset.k)], j), g));
      return;
    }
    dot(crosses[0].querySelector(".dot-return"), x, ch.a[j], g);
    dot(crosses[0].querySelector(".dot-benchmark"), x, ch.o[j], g);
  }

  function bindChart(ch) {
    const move = (e) => {
      const j = indexAt(ch, e);
      if (j === ch.hover) return;
      ch.hover = j;
      paint(ch);
    };
    ch.plot.addEventListener("pointermove", move);
    ch.plot.addEventListener("pointerdown", move);
    ch.plot.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "touch" || ch.hover == null) return;
      ch.hover = null;
      paint(ch);
    });
    ch.plot.addEventListener("click", (e) => {
      // A preview chart reads months without choosing them.
      if (ch.preview) return;
      const j = indexAt(ch, e);
      const i = j == null ? null : ch.toMonth(j);
      if (i != null) select(i);
    });
    ch.fig.addEventListener("keydown", (e) => (ch.preview ? previewKey(ch, e) : onKey(ch, e)));
  }

  // Keys pressed on a control inside a chart's head belong to that control.
  const onControl = (e) => !!(e.target && e.target.closest && e.target.closest("button, select, a"));

  function onKey(ch, e) {
    if (e.altKey || e.ctrlKey || e.metaKey || onControl(e)) return;
    let i = state.i;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      const [lo, hi] = ch.limits();
      i = Math.max(lo, Math.min(hi, i + (e.shiftKey ? 12 : 1) * (e.key === "ArrowLeft" ? -1 : 1)));
    } else if (e.key === "Home" || e.key === "End") {
      i = ch.ends()[e.key === "Home" ? 0 : 1];
    } else if (e.key === "Escape") {
      if (ch.hover == null) return;
      ch.hover = null;
      paint(ch);
      e.preventDefault();
      return;
    } else {
      return;
    }
    e.preventDefault();
    ch.hover = null;
    select(i);
    const j = ch.toJ(state.i);
    $("chart-live").textContent = ch.live ? ch.live() : j != null ? readoutText(ch.parts(j)) : "";
  }

  /* The month chosen for the whole page, and redrawing. */
  function select(i) {
    const next = Math.max(0, Math.min(L, Math.round(Number(i))));
    if (!Number.isFinite(next)) return;
    const changed = next !== state.i;
    state.i = next;
    $("month-select").value = String(next);
    $("risk-month-select").value = String(next);
    renderAll();
    if (changed) settle();
  }

  // The page's one motion moment: the statement fades back in when its figures change.
  function settle() {
    ["statement-text", "risk-statement"].forEach((id) => {
      const s = $(id);
      s.classList.add("settle");
      void s.offsetWidth;
      s.classList.remove("settle");
    });
  }

  function bindControls() {
    segmented($("franking-control"), "data-franking", (v) => {
      if (!DATA.bases[v] || v === state.key) return;
      state.key = v;
      renderAll();
      settle();
    });
    segmented($("record-range"), "data-range", (v) => {
      state.range = v;
      renderCharts();
    });
    segmented($("attribution-period"), "data-period", (v) => {
      state.attrPeriod = v;
      renderAll();
    });
    segmented($("classes-period"), "data-period", (v) => {
      state.classPeriod = v;
      renderAll();
    });
    segmented($("rolling-range"), "data-range", (v) => {
      state.rollRange = v;
      renderCharts();
    });
    segmented($("risk-franking-control"), "data-franking", (v) => {
      if (!DATA.bases[v] || v === state.key) return;
      state.key = v;
      renderAll();
      settle();
    });
    segmented($("risk-window"), "data-win", (v) => {
      if (v === state.win) return;
      state.win = v;
      renderAll();
      settle();
    });
    segmented($("risk-measure"), "data-measure", (v) => {
      state.measure = v;
      press($("risk-measure"), "data-measure", v);
      renderCharts();
    });
    $("print-button").addEventListener("click", () => window.print());
    $("csv-button").addEventListener("click", downloadCsv);
  }

  function renderAll() {
    press($("franking-control"), "data-franking", state.key);
    press($("risk-franking-control"), "data-franking", state.key);
    press($("risk-window"), "data-win", state.win);
    press($("risk-measure"), "data-measure", state.measure);
    // Only the tab on show is drawn; the other catches up when it is opened.
    if (state.tab === "risk") {
      renderRisk();
    } else {
      renderStatement();
      renderYear();
      renderAttribution();
      renderClasses();
      renderClients();
      renderStateStreet();
    }
    renderChecks();
    renderBacktest();
    renderWhen();
    renderCharts();
  }

  let lastWidth = 0;
  function renderCharts() {
    lastWidth = $("content").clientWidth;
    Object.values(charts).forEach((ch) => {
      if (ch.fig.closest("[hidden]")) return;
      ch.draw();
      paint(ch);
    });
    if (state.tab === "risk") {
      fillRiskBars();
      renderRiskLegends();
    } else {
      fillWaterfall();
      fillClassBars();
      renderLegends();
    }
  }

  /* The month in brief */
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  function marksKey(codes) {
    const list = [...codes].filter((c) => MARK_TEXT[c]);
    if (!list.length) return "";
    return `<p>${list.map((c) => `<sup class="mark">${C.esc(shown(c))}</sup> ${cap(MARK_TEXT[c])}.`).join(" ")}</p>`;
  }
  function periodPhrase(p, i) {
    const m = C.longMonth(months[i]);
    if (p === "fytd") return `In the financial year to ${m}`;
    if (p === "1y") return `Over the year to ${m}`;
    if (p === "3y") return `Over the 3 years to ${m}, a year`;
    return `In ${m}`;
  }

  // "August to October 2026", or "November 2025 to January 2026" across a year end.
  function monthRun(list) {
    const a = list[0];
    const z = list[list.length - 1];
    if (a === z) return C.longMonth(a);
    return `${a.slice(0, 4) === z.slice(0, 4) ? C.longMonth(a).split(" ")[0] : C.longMonth(a)} to ${C.longMonth(z)}`;
  }

  // Over a provisional month: where its figures come from, how close the method has come on recent official
  // months, and that the official figures take over by themselves.
  function renderProvisional(id = "provisional-note") {
    const el = $(id);
    const p = provOf(state.i);
    el.hidden = !p;
    if (!p) {
      el.innerHTML = "";
      return;
    }
    const m = C.longMonth(p.month);
    const first = p.complete
      ? `${m} is estimated from State Street's daily figures to ${C.dateLabel(p.asof)}, ahead of the official month-end figures.`
      : `${m} is not over yet. Its figures are estimated from State Street's daily figures to ${C.dateLabel(p.asof)}, ` +
        `${p.days} business ${p.days === 1 ? "day" : "days"} in; 1 and 3 year figures wait for the full month.`;
    const out = [
      `<p><span class="prov-label">${hatchBox("bar-return")}Provisional</span>${C.esc(first)} ` +
        "Some figures will move once the month is final. The official figures replace these by themselves at the first refresh after they reach the Vault.</p>",
    ];
    const bt = DATA.backtest || {};
    const acc = bt.accuracy || {};
    if ((bt.months || []).length && C.isNum(acc["total.r"]) && C.isNum(acc["total.a"])) {
      out.push(
        `<p>Tried on ${C.esc(monthRun(bt.months))} as if their official figures were not yet out, the method came within ` +
          `${C.fmt(acc["total.r"])}pp of the total's official return and ${C.fmt(acc["total.a"])}pp of its net alpha. ` +
          'Asset classes and clients are rougher; <a href="#method">Method and sources</a> has the detail.</p>'
      );
    }
    el.innerHTML = out.join("");
  }

  function renderStatement() {
    const t = basis().total;
    const i = state.i;
    const st = C.statement(DATA, state.key, i);
    put("statement-text", st.html.map((h) => `<p>${h}</p>`).join(""));
    renderProvisional();

    const used = new Set();
    const rows = PERIOD_KEYS.map((p) => {
      const P = C.PERIODS[p];
      const r = C.at(t[P.r], i);
      const b = C.at(t[P.b], i);
      const rc = codeAt(t.src, P.r, i);
      const bc = codeAt(t.src, P.b, i);
      [rc, bc].forEach((c) => MARK_SHORT[c] && used.add(c));
      const a = C.diff(r, b);
      const label = p === "3y" ? '3 years<span class="sub">a year</span>' : SHORT_PERIOD[p];
      return `<tr><th class="text" scope="row">${label}</th>${num(r, 2, rc)}${num(b, 2, bc)}${alphaCell(a, kindOf(p))}${wordCell(a, kindOf(p))}</tr>`;
    });
    put(
      "periods-table",
      `<caption class="visually-hidden">Returns to the end of ${C.longMonth(months[i])}</caption>` +
        '<thead><tr><th class="text" scope="col">Period</th><th scope="col">Return %</th><th scope="col">Benchmark %</th>' +
        '<th scope="col">Net alpha pp</th><th class="text" scope="col"><span class="visually-hidden">Against benchmark</span></th></tr></thead>' +
        `<tbody>${rows.join("")}</tbody>`
    );

    const share = t.share || {};
    const fcim = C.at(share.FCIM, i);
    const vif = C.at(share.VIF, i);
    const cash = C.at(share.CASH, i);
    const bmv = C.at(t.bmv, i);
    const bits = [franked() ? "ESS franking credits included" : "ESS franking credits excluded"];
    if (DATA.vifFrom && months[i] < DATA.vifFrom) bits.push(`FCIM only, as VIF was funded in ${C.longMonth(DATA.vifFrom)}`);
    else if (C.isNum(fcim) && C.isNum(vif)) {
      const extra = C.isNum(cash) && C.fixed(cash, 1) !== 0 ? `, cash account ${C.fmt(cash, 1)}%` : "";
      bits.push(`FCIM ${C.fmt(fcim, 1)}%, VIF ${C.fmt(vif, 1)}%${extra} of the money`);
    }
    if (C.isNum(bmv)) bits.push(`opening value ${C.money(bmv)}`);
    put("basis-line", C.esc(bits.join(" · ")));

    put(
      "statement-notes",
      marksKey(used) +
        "<p>Net alpha is the return less the benchmark, worked out before rounding, so it can differ by 0.01 from the gap between the rounded figures shown.</p>" +
        (DATA.splice
          ? `<p>Before ${C.longMonth(DATA.splice)} the figures are FCIM's alone. From then on they are the combined FCIM + VIF total.</p>`
          : "")
    );
  }

  // The record chart shows a window of months that always includes the chosen month.
  function recordWindow() {
    const n = state.range === "all" ? L + 1 : Math.min(L + 1, Number(state.range) || 60);
    let end = Math.min(L, Math.max(state.recEnd, n - 1));
    if (state.i > end) end = state.i;
    if (state.i < end - n + 1) end = state.i + n - 1;
    end = Math.min(L, end);
    state.recEnd = end;
    return [Math.max(0, end - n + 1), end];
  }

  chart("record", "record", {
    kind: "bars",
    toMonth: (j) => (j >= 0 && j <= L ? j : null),
    toJ(i) {
      const g = this.geom;
      return g && i >= g.i0 && i <= g.i1 ? i : null;
    },
    parts(j) {
      const t = basis().total;
      const r = C.at(t.r, j);
      const b = C.at(t.b, j);
      const parts = rba(C.monthLabel(months[j]), r, b);
      const cat = C.category(C.diff(r, b));
      if (cat) parts.push({ text: cat.word.toLowerCase(), tone: C.TONE[cat.key] || "" });
      const avg = this.mean ? C.at(this.mean, j) : null;
      if (C.isNum(avg)) parts.push({ text: `12-month average ${pp(avg)}` });
      return parts;
    },
    idle: () => "",
    ends() {
      const g = this.geom;
      return g ? [g.i0, g.i1] : [0, L];
    },
    limits: () => [0, L],
    live: () => C.statement(DATA, state.key, state.i).sentences[0] || "",
    draw() {
      const t = basis().total;
      const [i0, i1] = recordWindow();
      const alpha = t.r.map((r, k) => C.diff(C.at(t.r, k), C.at(t.b, k)));
      this.mean = C.trailingMean(alpha, 12);
      const W = plotWidth(this);
      const H = Math.round(Math.min(320, Math.max(200, W * 0.24)));
      const out = G.alphaBars({ months, alpha, i0, i1, sel: state.i, W, H, mean: this.mean, half, prov: isProv });
      this.plot.innerHTML = out.svg;
      this.geom = out.geom;
      this.prov = provIn(i0, i1);
    },
  });

  function recordLegend() {
    const [lo, hi] = C.STEPS.month;
    return (
      key(box("bar-ahead"), "Ahead") +
      key(box("bar-behind"), "Behind") +
      key(box("bar-even"), "In line") +
      key(sample("line-mean"), "12-month average") +
      (charts.record.prov ? key(hatchBox("bar-even"), "Provisional") : "") +
      `<span class="legend-note">In line is within ${C.fmt(lo)}pp of the benchmark; well ahead or behind is ${C.fmt(hi)}pp or more. ` +
      `The 12-month average is worked out here, as the mean of the 12 monthly figures to each month. ${HINT}</span>`
    );
  }

  /* The financial year so far, as at the chosen month */
  function fyFrame(i) {
    const pos = (Number(months[i].slice(5, 7)) + 5) % 12;
    return { pos, s: i - pos, start: C.fyStart(months[i]) };
  }
  const fyLabel = (f, j) => C.monthLabel(C.addMonths(f.start, j));
  const chartHeight = (W) => Math.round(Math.min(250, Math.max(170, W * 0.55)));
  // Why a slot in the chosen financial year has no figures to read.
  const fyGap = (k) => (k < 0 ? "before these records" : k > L ? "no figures yet" : k > state.i ? "after the chosen month" : null);

  chart("fyBars", "fy-bars", {
    kind: "bars",
    toMonth(j) {
      const k = fyFrame(state.i).s + j;
      return k >= 0 && k <= L ? k : null;
    },
    toJ: () => fyFrame(state.i).pos,
    parts(j) {
      const f = fyFrame(state.i);
      const k = f.s + j;
      if (fyGap(k)) return [{ text: fyLabel(f, j) }, { text: fyGap(k) }];
      const t = basis().total;
      return rba(fyLabel(f, j), C.at(t.r, k), C.at(t.b, k));
    },
    idle: () => "",
    ends() {
      const f = fyFrame(state.i);
      return [Math.max(0, f.s), Math.min(L, f.s + 11)];
    },
    limits: () => [0, L],
    draw() {
      const f = fyFrame(state.i);
      const t = basis().total;
      const r = [];
      const b = [];
      for (let j = 0; j < 12; j++) {
        const k = f.s + j;
        const ok = k >= 0 && k <= state.i;
        r.push(ok ? C.at(t.r, k) : null);
        b.push(ok ? C.at(t.b, k) : null);
      }
      const W = plotWidth(this);
      const out = G.pairedBars({ r, b, start: f.start, W, H: chartHeight(W), sel: f.pos, prov: (k) => f.s + k <= state.i && isProv(f.s + k) });
      this.plot.innerHTML = out.svg;
      this.geom = out.geom;
      this.prov = provIn(Math.max(0, f.s), state.i);
    },
  });

  // Point 0 is 1 July, at zero; point j is the end of the j-th month of the year.
  chart("fyLine", "fy-line", {
    kind: "line",
    toMonth(j) {
      const k = fyFrame(state.i).s + j - 1;
      return j > 0 && k >= 0 && k <= L ? k : null;
    },
    toJ: () => fyFrame(state.i).pos + 1,
    parts(j) {
      const f = fyFrame(state.i);
      if (j === 0) return [{ text: `1 July ${f.start.slice(0, 4)}` }, { text: "start of the financial year" }];
      const k = f.s + j - 1;
      if (fyGap(k)) return [{ text: fyLabel(f, j - 1) }, { text: fyGap(k) }];
      const t = basis().total;
      return rba(fyLabel(f, j - 1), C.at(t.rFytd, k), C.at(t.bFytd, k), "period");
    },
    idle: () => "",
    ends() {
      const f = fyFrame(state.i);
      return [Math.max(0, f.s), Math.min(L, f.s + 11)];
    },
    limits: () => [0, L],
    draw() {
      const f = fyFrame(state.i);
      const t = basis().total;
      const a = [0];
      const o = [0];
      for (let j = 0; j < 12; j++) {
        const k = f.s + j;
        const ok = k >= 0 && k <= state.i;
        a.push(ok ? C.at(t.rFytd, k) : null);
        o.push(ok ? C.at(t.bFytd, k) : null);
      }
      this.a = a;
      this.o = o;
      const W = plotWidth(this);
      const slot = (W - G.M.l - G.M.r) / 12;
      const every = slot >= 30 ? 1 : slot >= 18 ? 2 : 3;
      const ticks = [];
      for (let j = 1; j <= 12; j++) if ((j - 1) % every === 0) ticks.push({ j, text: C.monthName(C.addMonths(f.start, j - 1)) });
      const [lo, hi] = C.extent(a.concat(o).filter(C.isNum));
      const scale = C.niceScale(lo, hi, 5);
      // Point j is the end of month f.s + j - 1, so a provisional month is the stretch into its point.
      const zone = provZone((j) => (j > 0 ? f.s + j - 1 : -1), a, 1, f.pos + 1);
      const out = G.lineBand({ a, o, i0: 0, i1: 12, to: f.pos + 1, W, H: chartHeight(W), scale, ticks, half, zone });
      this.plot.innerHTML = out.svg;
      this.geom = out.geom;
      this.unnamed = out.unnamed;
    },
  });

  function renderYear() {
    const t = basis().total;
    const i = state.i;
    const f = fyFrame(i);
    const from = Math.max(0, f.s);
    const fy = C.fyName(months[i]);
    const name = C.headlineName(DATA, months[i]);
    const used = new Set();
    const rows = [];
    let best = null;
    let worst = null;
    for (let k = from; k <= i; k++) {
      const r = C.at(t.r, k);
      const b = C.at(t.b, k);
      const a = C.diff(r, b);
      const rf = C.at(t.rFytd, k);
      const bf = C.at(t.bFytd, k);
      const codes = ["r", "b", "rFytd", "bFytd"].map((s) => codeAt(t.src, s, k));
      codes.forEach((c) => MARK_SHORT[c] && used.add(c));
      if (C.isNum(a)) {
        if (!best || a > best.a) best = { k, a };
        if (!worst || a < worst.a) worst = { k, a };
      }
      rows.push(
        `<tr${k === i ? ' class="is-current"' : ""}><th class="text" scope="row">${C.longMonth(months[k])}</th>` +
          `${num(r, 2, codes[0])}${num(b, 2, codes[1])}${alphaCell(a)}` +
          `${num(rf, 2, codes[2])}${num(bf, 2, codes[3])}${alphaCell(C.diff(rf, bf), "period")}</tr>`
      );
    }
    put(
      "year-table",
      `<caption class="visually-hidden">Each month of ${fy} to ${C.longMonth(months[i])}</caption><thead>` +
        '<tr><th rowspan="2" class="text" scope="col">Month</th><th colspan="3" scope="colgroup" class="group-head">That month</th>' +
        '<th colspan="3" scope="colgroup" class="group-head">Financial year to date</th></tr><tr>' +
        '<th scope="col">Return %</th><th scope="col">Benchmark %</th><th scope="col">Net alpha pp</th>'.repeat(2) +
        `</tr></thead><tbody>${rows.join("")}</tbody>`
    );

    const rf = C.at(t.rFytd, i);
    const bf = C.at(t.bFytd, i);
    const figures = `${name} returned ${pct(rf)} against a benchmark of ${pct(bf)}, a net alpha of ${pp(C.diff(rf, bf))}.`;
    let lede;
    if (f.s < 0) lede = `These records start in ${C.longMonth(months[0])}, part way through ${fy}. In the financial year to ${C.longMonth(months[i])}, ${figures}`;
    else if (f.pos === 0) lede = `July is the first month of ${fy}. ${figures}`;
    else lede = `In the first ${WORDS[f.pos]} months of ${fy}, to ${C.longMonth(months[i])}, ${figures}`;
    if (best && worst && best.k !== worst.k) {
      lede += ` Its best month against benchmark was ${C.longMonth(months[best.k])}, at ${pp(best.a)}; its weakest was ${C.longMonth(months[worst.k])}, at ${pp(worst.a)}.`;
    }
    put("year-lede", C.esc(lede));
    const provHere = provIn(from, i);
    put(
      "year-notes",
      marksKey(used) +
        "<p>The bars are each month's return beside its benchmark. The line shows the Vault's official financial year to date figures, compounded from 1 July" +
        (provHere ? "; for a provisional month, the official figures to the month before compounded with its estimate, hatched on the chart" : "") +
        ".</p>"
    );
  }

  /* Where net alpha came from */
  let attrRows = [];
  let attrScale = null;
  const plainSigned = (v) => (C.isNum(v) ? `<td title="${C.signed(v, 3)}">${C.signed(v, 2)}</td>` : `<td>${NA}</td>`);
  const attrSource = (b, p) => (p === "month" ? b.attribution.month : b.attribution.periods[p]);
  // The first month an attribution period to month i takes in.
  const firstOf = (p, i) => (p === "month" ? i : p === "fytd" ? Math.max(0, fyFrame(i).s) : i - 11);

  function firstClose(b, p) {
    const closes = (attrSource(b, p) || {}).closes || [];
    for (let k = 0; k <= L; k++) if (C.isNum(closes[k])) return k;
    return null;
  }

  function renderAttribution() {
    const b = basis();
    const i = state.i;
    const p = state.attrPeriod;
    const at = C.attribution(b, p, i);
    attrRows = [];
    attrScale = null;
    if (!at) {
      const first = firstClose(b, p);
      put(
        "attribution-lede",
        first != null && i < first
          ? `Attribution for this period starts in ${C.longMonth(months[first])}, once the Vault has asset class data for it. Choose a later month to see it.`
          : `There is no attribution for this period in ${C.longMonth(months[i])}.`
      );
      put("attribution-table", "");
      put("attribution-tie", "");
    } else {
      const rows = C.waterfall(at.items, at.total);
      const ends = [0];
      rows.forEach((r) => ends.push(r.start, r.end));
      const [lo, hi] = C.extent(ends);
      attrScale = C.niceScale(lo, hi, 4);
      attrRows = rows;
      let body = "";
      let group = null;
      let family = null;
      rows.forEach((row, n) => {
        if (row.kind === "total") return;
        const g = row.kind === "selection" ? "selection" : "other";
        if (g !== group) {
          const title = g === "selection" ? "Selection, by asset class" : "Allocation and other effects";
          body += `<tr class="group"><th class="text" colspan="3" scope="colgroup">${title}</th></tr>`;
          group = g;
          family = null;
        }
        const fam = row.family || null;
        const start = g === "selection" && family !== null && fam !== family;
        family = fam;
        body +=
          `<tr${start ? ' class="family-start"' : ""}><th class="text" scope="row">${swatchSpan(fam)}${C.esc(row.label)}</th>` +
          `${plainSigned(row.value)}<td class="bar-cell" data-wf="${n}"></td></tr>`;
      });
      const total = rows.length - 1;
      put(
        "attribution-table",
        `<caption class="visually-hidden">Net alpha by source, ${C.PERIODS[p].label.toLowerCase()} to ${C.longMonth(months[i])}</caption>` +
          '<thead><tr><th class="text" scope="col">Source</th><th scope="col">Effect pp</th>' +
          '<th class="bar-cell" scope="col"><span class="visually-hidden">Running total</span></th></tr></thead>' +
          `<tbody>${body}</tbody><tfoot><tr class="total"><th class="text" scope="row">Net alpha</th>` +
          `${alphaCell(at.total, kindOf(p))}<td class="bar-cell" data-wf="${total}"></td></tr>` +
          '<tr class="axis-row"><th scope="row"><span class="visually-hidden">Scale, percentage points</span></th><td></td>' +
          '<td class="bar-cell" data-wf-axis="1"></td></tr></tfoot>'
      );
      const T = b.total;
      const P = C.PERIODS[p];
      const label = p === "month" ? "monthly" : p === "fytd" ? "financial year to date" : "1 year";
      const picks = at.items.filter((x) => x.kind === "selection" && C.fixed(x.value, 2) !== 0);
      const most = (sign) =>
        picks.filter((x) => sign * x.value > 0).reduce((m, x) => (!m || Math.abs(x.value) > Math.abs(m.value) ? x : m), null);
      const help = most(1);
      const drag = most(-1);
      const extremes = [
        help ? `The biggest help was ${help.label}, at ${pp(help.value)}` : "",
        drag ? `${help ? "the" : "The"} biggest drag was ${drag.label}, at ${pp(drag.value)}` : "",
      ].filter(Boolean);
      put(
        "attribution-lede",
        C.esc(`${periodPhrase(p, i)}, net alpha was ${pp(at.total)}. `) +
          `<b>Selection</b>, how each asset class did against its own benchmark, gave ${C.esc(pp(at.selection))}. ` +
          `<b>Allocation</b>, holding more or less of a class than its strategic weight, gave ${C.esc(pp(at.allocation))}.` +
          (extremes.length ? ` ${C.esc(extremes.join("; "))}.` : "")
      );
      put(
        "attribution-tie",
        `The rows add up to <b>${C.esc(pp(at.total))}</b>, the ${provIn(firstOf(p, i), i) ? "provisional" : "official"} ${label} return of ${C.esc(pct(C.at(T[P.r], i)))} ` +
          `less the benchmark's ${C.esc(pct(C.at(T[P.b], i)))}. Each row is rounded on its own, so the rows shown can be 0.01 out.`
      );
    }
    renderHeat();
    put(
      "attribution-notes",
      "<p><b>Selection</b> is each asset class's return against its own benchmark, scaled by its weight. A holding with no benchmark in the Vault is measured against the total benchmark, and the AAA overlay and WoP counts wholly as selection.</p>" +
        "<p><b>Allocation</b> is each class's weight less its strategic weight (SAA), times how its benchmark did against the total benchmark. <b>Benchmark mix and timing</b> is what the weighted class benchmarks leave against the total benchmark once allocation is counted. <b>Rounding</b> closes the month to the official net alpha.</p>" +
        "<p>Over longer periods each month's effects are scaled by the growth before it and added up; rounding and compounding, and any difference to the official figure, close the period exactly.</p>"
    );
  }

  function cellWidth(td) {
    const cs = getComputedStyle(td);
    return Math.max(60, Math.round(td.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0)) || 120);
  }

  function axisSvg(scale, W) {
    const span = scale.max - scale.min || 1;
    const dp = scale.step >= 1 ? 0 : scale.step >= 0.1 ? 1 : 2;
    const ticks = scale.ticks.map((v) => {
      const x = 6 + ((v - scale.min) / span) * (W - 12);
      const label = C.fmt(v, dp);
      // Glyph widths at the axis's 11px, rounded up: the minus is wider than a figure and the point far narrower.
      const w = [...label].reduce((s, ch) => s + (ch === "." ? 3 : ch === C.MINUS ? 8 : 6.5), 0);
      const anchor = x < 16 ? "start" : x > W - 16 ? "end" : "middle";
      const left = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
      return { x, label, anchor, left, right: left + w };
    });
    // In a narrow cell, label every second or third tick, keeping zero, until no two labels come within 6px.
    const zero = Math.max(0, scale.ticks.indexOf(0));
    const pick = (every) => ticks.filter((t, k) => (k - zero) % every === 0);
    const clear = (list) => list.every((t, k) => k === 0 || t.left - list[k - 1].right >= 6);
    let every = 1;
    while (every < ticks.length && !clear(pick(every))) every++;
    const text = pick(every)
      .map((t) => `<text x="${t.x.toFixed(1)}" y="11" text-anchor="${t.anchor}">${t.label}</text>`)
      .join("");
    return `<svg viewBox="0 0 ${W} 14" width="${W}" height="14" aria-hidden="true" focusable="false">${text}</svg>`;
  }

  function fillWaterfall() {
    const table = $("attribution-table");
    const cells = table.querySelectorAll("td.bar-cell[data-wf]");
    if (!cells.length || !attrScale) return;
    const W = cellWidth(cells[0]);
    cells.forEach((td) => {
      const row = attrRows[Number(td.dataset.wf)];
      td.innerHTML = row ? G.waterfallBar(row, attrScale, W) : "";
    });
    const axis = table.querySelector("td[data-wf-axis]");
    if (axis) axis.innerHTML = axisSvg(attrScale, W);
  }

  // Heat grid: the selection for each class, then the other effects, for the 12 months to the chosen month.
  function renderHeat() {
    const b = basis();
    const A = b.attribution;
    const i = state.i;
    const start = indexOf(DATA.attributionFrom);
    if (start == null || i < start) {
      put("heat-lede", C.esc(`Month by month figures start in ${C.longMonth(DATA.attributionFrom)}, when the Vault's asset class data begins.`));
      put("heat-table", "");
      return;
    }
    const i0 = Math.max(start, i - 11);
    const cols = [];
    for (let k = i0; k <= i; k++) cols.push(k);
    const has = (arr) => cols.some((k) => C.isNum(C.at(arr, k)) && C.fixed(arr[k], 2) !== 0);
    const rows = A.classes.filter((cl) => has(cl.a)).map((cl) => ({ label: cl.name, family: cl.family, arr: cl.a }));
    if (A.month.vif && has(A.month.vif)) rows.push({ label: "VIF, before class data", family: "vif", arr: A.month.vif });
    rows.push({ label: "Allocation", arr: A.month.allocation, other: true });
    rows.push({ label: "Benchmark mix and timing", arr: A.month.mix, other: true });
    const alpha = cols.map((k) => C.diff(C.at(b.total.r, k), C.at(b.total.b, k)));
    const step = C.STEPS.month[1];
    const cell = (v, k) => {
      const cls = [];
      let style = "";
      if (C.isNum(v)) {
        const f = C.fixed(v, 2);
        if (f !== 0) {
          cls.push(f > 0 ? "pos" : "neg");
          // Square-root shading keeps small effects visible; at the cap ink text still has ample contrast.
          style = ` style="--t:${(0.55 * Math.min(1, Math.sqrt(Math.abs(v) / step))).toFixed(2)}"`;
        }
      }
      if (k === i) cls.push("is-current");
      const attr = cls.length ? ` class="${cls.join(" ")}"` : "";
      if (!C.isNum(v)) return `<td${attr}><span class="visually-hidden">n/a</span></td>`;
      return `<td${attr}${style} title="${C.monthLabel(months[k])}: ${C.signed(v, 3)}pp">${C.signed(v, 2)}</td>`;
    };
    const head = cols
      .map((k) => {
        const year = k === i0 || months[k].endsWith("-01") ? `<span class="sub">${months[k].slice(0, 4)}</span>` : "";
        return `<th scope="col"${k === i ? ' class="is-current"' : ""}>${C.monthName(months[k])}${isProv(k) ? mark("p") : ""}${year}</th>`;
      })
      .join("");
    let family = null;
    const body = rows
      .map((r) => {
        const fam = r.other ? "other" : r.family;
        const startRow = family !== null && fam !== family;
        family = fam;
        return (
          `<tr${startRow ? ' class="family-start"' : ""}><th class="text" scope="row">${swatchSpan(r.other ? null : r.family)}${C.esc(r.label)}</th>` +
          `${cols.map((k) => cell(C.at(r.arr, k), k)).join("")}</tr>`
        );
      })
      .join("");
    put(
      "heat-table",
      `<caption class="visually-hidden">Net alpha by source, each month to ${C.longMonth(months[i])}, percentage points</caption>` +
        `<thead><tr><th class="text" scope="col"><span class="visually-hidden">Source</span></th>${head}</tr></thead>` +
        `<tbody>${body}</tbody><tfoot><tr class="total"><th class="text" scope="row">Net alpha</th>` +
        `${cols.map((k, n) => cell(alpha[n], k)).join("")}</tr></tfoot>`
    );
    const n = cols.length;
    const span = n === 1 ? `in ${C.longMonth(months[i])}` : `in the ${n === 12 ? "12" : WORDS[n - 1]} months to ${C.longMonth(months[i])}`;
    put(
      "heat-lede",
      C.esc(`Each asset class's selection ${span}, then allocation, benchmark mix and net alpha, in percentage points. `) +
        "Blue cells added to net alpha and orange cells took away from it; the deeper the colour, the bigger the effect. Rounding is left out, so a column can be 0.01 or so away from its net alpha." +
        (provIn(i0, i) ? ` A month marked <sup class="mark">${C.esc(shown("p"))}</sup> is provisional, estimated from State Street's daily figures.` : "")
    );
  }

  /* Asset classes */
  // Bars drawn into the table once it is laid out: each class's tilt from SAA and its excess return.
  let classRows = {};
  let tiltScale = null;
  let excessScale = null;

  function renderClasses() {
    const b = basis();
    const A = b.attribution;
    const i = state.i;
    const p = state.classPeriod;
    const P = C.PERIODS[p];
    const start = indexOf(DATA.attributionFrom);
    classRows = {};
    tiltScale = null;
    excessScale = null;
    if (start == null || i < start) {
      put("classes-lede", C.esc(`Asset class figures start in ${C.longMonth(DATA.attributionFrom)}, when the Vault's asset class data begins. Choose a later month to see them.`));
      ["classes-legend", "classes-table", "classes-notes"].forEach((id) => put(id, ""));
      return;
    }
    const showSel = !!P.a;
    const showC = p === "month";
    const unit = P.annual ? "% a year" : "%";
    const kind = kindOf(p);
    const cols = 8 + (showSel ? 2 : 0) + (showC ? 1 : 0);
    const used = new Set();
    const families = new Set();
    const tilts = [];
    const excesses = [];
    const sums = { w: 0, saa: 0, c: 0 };
    const rows = [];
    let family = null;

    A.classes.forEach((cl, n) => {
      const w = C.at(cl.w, i);
      const saa = C.at(cl.saa, i);
      const r = C.at(cl[P.r], i);
      const bm = C.at(cl[P.b], i);
      const sel = showSel ? C.at(cl[P.a], i) : null;
      const al = showSel ? C.at(cl[P.al], i) : null;
      const c = showC ? C.at(cl.c, i) : null;
      const any = [w, r, bm, sel, al, c].some(C.isNum) || (C.isNum(saa) && saa !== 0);
      const cls = [family !== null && cl.family !== family ? "family-start" : "", any ? "" : "not-held"].filter(Boolean);
      family = cl.family;
      const open = `<tr${cls.length ? ` class="${cls.join(" ")}"` : ""}>`;
      const title = cl.benchmark ? ` title="Benchmark: ${C.esc(cl.benchmark)}"` : "";
      const th = `<th class="text" scope="row"${title}>${swatchSpan(cl.family)}${C.esc(cl.name)}</th>`;
      if (!any) {
        rows.push(`${open}${th}<td class="text" colspan="${cols - 1}">Not held</td></tr>`);
        return;
      }
      families.add(cl.family);
      if (C.isNum(w)) sums.w += w;
      if (C.isNum(saa)) sums.saa += saa;
      if (C.isNum(c)) sums.c += c;
      const mk = cl.marks && cl.marks[i] ? cl.marks[i] : "";
      useMarks(used, mk);
      const tilt = C.diff(w, saa);
      const ex = C.diff(r, bm);
      tilts.push(tilt);
      excesses.push(ex);
      classRows[n] = { tilt, ex, family: cl.family, kind };
      rows.push(
        `${open}${th}${num(w, 1)}${num(saa, 1)}<td class="bar-cell mini" data-tilt="${n}"></td>` +
          `${num(r, 2, mk.includes("p") ? "p" : "")}${num(bm, 2, mk)}${alphaCell(ex, kind)}<td class="bar-cell mini" data-ex="${n}"></td>` +
          `${showSel ? alphaCell(sel, kind) + alphaCell(al, kind) : ""}${showC ? plainSigned(c) : ""}</tr>`
      );
    });

    const vb = A.vifBlock;
    if (showC && vb && C.isNum(C.at(vb.w, i))) {
      const w = vb.w[i];
      const r = C.at(vb.r, i);
      const bm = C.at(vb.b, i);
      const ex = C.diff(r, bm);
      sums.w += w;
      if (C.isNum(C.at(vb.c, i))) sums.c += vb.c[i];
      families.add("vif");
      excesses.push(ex);
      classRows.vif = { tilt: null, ex, family: "vif", kind };
      rows.push(
        `<tr class="family-start"><th class="text" scope="row">${swatchSpan("vif")}VIF, before class data</th>${num(w, 1)}<td>${NA}</td>` +
          `<td class="bar-cell mini"></td>${num(r)}${num(bm)}${alphaCell(ex, kind)}<td class="bar-cell mini" data-ex="vif"></td>` +
          `${alphaCell(C.at(vb.a, i), kind)}<td>${NA}</td>${plainSigned(C.at(vb.c, i))}</tr>`
      );
    }

    const T = b.total;
    const tr = C.at(T[P.r], i);
    const tb = C.at(T[P.b], i);
    const rc = codeAt(T.src, P.r, i);
    const bc = codeAt(T.src, P.b, i);
    [rc, bc].forEach((c) => MARK_SHORT[c] && used.add(c));
    const at = showSel ? C.attribution(b, p, i) : null;
    const tex = C.diff(tr, tb);
    excesses.push(tex);
    classRows.total = { tilt: null, ex: tex, family: null, kind, total: true };
    const around0 = (list) => {
      const [lo, hi] = C.extent(list);
      return C.niceScale(Math.min(0, lo), Math.max(0, hi), 4);
    };
    tiltScale = around0(tilts);
    excessScale = around0(excesses);
    const exUnit = P.annual ? "pp a year" : "pp";

    put(
      "classes-table",
      `<caption class="visually-hidden">Asset classes, ${P.label.toLowerCase()} to ${C.longMonth(months[i])}</caption>` +
        '<thead><tr><th class="text" scope="col">Asset class</th><th scope="col">Weight %</th><th scope="col">SAA %</th>' +
        '<th class="bar-cell mini" scope="col">Over or under SAA</th>' +
        `<th scope="col">Return ${unit}</th><th scope="col">Benchmark ${unit}</th><th scope="col">Excess ${exUnit}</th>` +
        '<th class="bar-cell mini" scope="col">Against benchmark</th>' +
        (showSel ? '<th scope="col">Selection pp</th><th scope="col">Allocation pp</th>' : "") +
        (showC ? '<th scope="col">Contribution pp</th>' : "") +
        `</tr></thead><tbody>${rows.join("")}</tbody><tfoot><tr class="total">` +
        `<th class="text" scope="row">${C.headlineName(DATA, months[i])}</th>${num(sums.w, 1)}${num(sums.saa, 1)}<td></td>` +
        `${num(tr, 2, rc)}${num(tb, 2, bc)}${alphaCell(tex, kind)}<td class="bar-cell mini" data-ex="total"></td>` +
        `${showSel ? alphaCell(at ? at.selection : null, kind) + alphaCell(at ? at.allocation : null, kind) : ""}` +
        `${showC ? plainSigned(sums.c) : ""}</tr>` +
        '<tr class="axis-row"><th scope="row"><span class="visually-hidden">Scales, percentage points</span></th><td></td><td></td>' +
        '<td class="bar-cell mini" data-axis="tilt"></td><td></td><td></td><td></td><td class="bar-cell mini" data-axis="ex"></td>' +
        `${showSel ? "<td></td><td></td>" : ""}${showC ? "<td></td>" : ""}</tr></tfoot>`
    );

    const m = C.longMonth(months[i]);
    put(
      "classes-lede",
      C.esc(
        p === "month"
          ? `How each asset class did in ${m} against its own benchmark, and how its weight at the start of the month sat against the strategic asset allocation (SAA).`
          : `${p === "3y" ? "3 year" : P.label} returns to ${m}${P.annual ? ", a year," : ""} for each asset class, against its own benchmark. Weights are at the start of ${m}.`
      )
    );
    put(
      "classes-legend",
      [...families].map((f) => key(swatchSpan(f), FAMILY[f] || C.esc(f))).join("") +
        key(box("wf-ahead"), "Ahead of benchmark") +
        key(box("wf-behind"), "Behind benchmark") +
        key(box("wf-even"), "In line")
    );
    const linked =
      p === "fytd" ? " Financial year to date figures compound each month's figures from 1 July." : p === "month" ? "" : " 1 and 3 year figures are chain-linked from monthly returns.";
    put(
      "classes-notes",
      marksKey(used) +
        `<p>Asset class figures cover FCIM from ${C.longMonth(DATA.attributionFrom)} and VIF from ${C.longMonth(DATA.vifClassesFrom)}, each weighted by its share of the total.${linked} A class holding less than $1m shows no return or benchmark (n/a).</p>` +
        "<p>Excess is the class return less its benchmark. Selection and allocation are in percentage points of the total's return, so a small class can beat its benchmark well and still add little.</p>" +
        "<p>Over or under SAA draws each class's weight less its strategic weight, in percentage points, in the family's colour. Against benchmark draws the excess. Each column of bars shares one scale, shown beneath it.</p>" +
        (showC ? "<p>Contribution is each class's share of the total's return, in percentage points.</p>" : "")
    );
  }

  function fillClassBars() {
    const table = $("classes-table");
    const fill = (attr, scale, draw) => {
      const cells = table.querySelectorAll(`td[data-${attr}]`);
      if (!cells.length || !scale) return;
      const W = cellWidth(cells[0]);
      cells.forEach((td) => {
        const d = classRows[td.dataset[attr]];
        td.innerHTML = d ? draw(d, W) : "";
      });
      const axis = table.querySelector(`td[data-axis="${attr}"]`);
      if (axis) axis.innerHTML = axisSvg(scale, W);
    };
    fill("tilt", tiltScale, (d, W) => G.classBar({ v: d.tilt, scale: tiltScale, cls: `tilt-bar fam-${d.family}`, W }));
    fill("ex", excessScale, (d, W) =>
      G.classBar({ v: d.ex, scale: excessScale, cls: `wf wf-${toneOf(d.ex, d.kind) || "even"}`, W, total: !!d.total })
    );
  }

  /* Rolling returns against benchmark */
  function rollWindow() {
    const n = state.rollRange === "all" ? L + 1 : Math.min(L + 1, Number(state.rollRange) || 120);
    return [L - n + 1, L];
  }

  function rollChart(name, base, rk, bk) {
    return chart(name, base, {
      kind: "line",
      rk,
      bk,
      toMonth: (j) => (j >= 0 && j <= L ? j : null),
      toJ(i) {
        const g = this.geom;
        return g && i >= g.i0 && i <= g.i1 ? i : null;
      },
      parts(j) {
        const t = basis().total;
        return rba(C.monthLabel(months[j]), C.at(t[rk], j), C.at(t[bk], j), "period");
      },
      idle: () => `<b>${C.monthLabel(months[state.i])}</b> · before the months shown; point at the chart to read one`,
      ends() {
        const t = basis().total;
        const [i0, i1] = rollWindow();
        let lo = i0;
        while (lo < i1 && !C.isNum(C.at(t[rk], lo))) lo++;
        return [lo, i1];
      },
      limits() {
        return this.ends();
      },
      draw() {
        const t = basis().total;
        const [i0, i1] = rollWindow();
        this.a = t[rk];
        this.o = t[bk];
        const vals = [0];
        for (let k = i0; k <= i1; k++) vals.push(C.at(t[rk], k), C.at(t[bk], k));
        const [lo, hi] = C.extent(vals.filter(C.isNum));
        const W = plotWidth(this);
        const ticks = G.yearTicks(months, i0, i1, W - G.M.l - G.M.r);
        const zone = provZone((j) => j, this.a, i0, i1);
        const out = G.lineBand({ a: this.a, o: this.o, i0, i1, W, H: chartHeight(W), scale: C.niceScale(lo, hi, 5), ticks, half, zone });
        const alpha = this.a.map((r, k) => C.diff(C.at(this.a, k), C.at(this.o, k)));
        const strip = G.alphaStrip({ alpha, i0, i1, px: out.geom.px, m: out.geom.m, W, prov: isProv });
        this.plot.innerHTML = out.svg + strip.svg;
        this.geom = out.geom;
        this.unnamed = out.unnamed;
      },
    });
  }
  rollChart("roll1", "roll1", "r1y", "b1y");
  rollChart("roll3", "roll3", "r3y", "b3y");

  // Runs of months where a series is not plain official, described in words from the data.
  function runs(codes, code) {
    const out = [];
    let from = -1;
    for (let k = 0; k <= L + 1; k++) {
      const on = k <= L && codes && codes[k] === code;
      if (on && from < 0) from = k;
      if (!on && from >= 0) {
        out.push([from, k - 1]);
        from = -1;
      }
    }
    return out;
  }
  function runWords(list) {
    if (list.length > 3) return `in ${list.length} separate stretches, most recently ${C.span(months[list[list.length - 1][0]], months[list[list.length - 1][1]])}`;
    return list.map(([a, z]) => (z === L ? `since ${C.longMonth(months[a])}` : `for ${C.span(months[a], months[z])}`)).join(" and ");
  }
  function sourceNotes(src, series) {
    const out = [];
    ["c", "d", "f", "x", "5"].forEach((code) => {
      series.forEach((s) => {
        const list = runs(src && src[s], code);
        if (list.length) out.push(`<p>The ${SERIES[s]} is ${MARK_TEXT[code]}, ${runWords(list)}.</p>`);
      });
    });
    const prov = [];
    for (let k = 0; k <= L; k++) if (isProv(k) && series.some((s) => src && src[s] && src[s][k] === "p")) prov.push(k);
    if (prov.length) {
      out.push(`<p>Figures for ${C.span(months[prov[0]], months[prov[prov.length - 1]])} are hatched as they are ${MARK_TEXT.p}.</p>`);
    }
    return out.join("");
  }

  function renderRollingNotes() {
    const t = basis().total;
    put(
      "rolling-notes",
      sourceNotes(t.src, ["r1y", "b1y", "r3y", "b3y"]) +
        "<p>Each point is the return for the 1 or 3 years to that month end; 3 year figures are a year, compounded.</p>"
    );
  }

  // Charts name their own lines and shading where the words fit; the legends key only what is left unnamed.
  function renderLegends() {
    put("record-legend", recordLegend());
    const bands = (u) =>
      (u.has("ahead") ? key(box("band-ahead"), "Return ahead of benchmark") : "") +
      (u.has("behind") ? key(box("band-behind"), "Return behind benchmark") : "");
    const note = `<span class="legend-note">${HINT}</span>`;
    const zoneBox = '<svg width="14" height="10" aria-hidden="true" focusable="false"><rect class="prov-zone" width="14" height="10"/></svg>';
    const fy = charts.fyLine.unnamed || new Set();
    const fyLines = fy.has("lines");
    put(
      "year-legend",
      key(box("bar-return") + (fyLines ? sample("line-return") : ""), "Return") +
        key(box("bar-benchmark") + (fyLines ? sample("line-benchmark") : ""), "Benchmark") +
        bands(fy) +
        (charts.fyBars.prov ? key(hatchBox("bar-return") + (fy.has("provisional") ? zoneBox : ""), "Provisional") : "") +
        note
    );
    const roll = new Set([...(charts.roll1.unnamed || []), ...(charts.roll3.unnamed || [])]);
    const lines = roll.has("lines") ? key(sample("line-return"), "Return") + key(sample("line-benchmark"), "Benchmark") : "";
    const [pLo, pHi] = C.STEPS.period;
    put(
      "rolling-legend",
      lines + bands(roll) +
        key(box("bar-ahead"), "Net alpha ahead") + key(box("bar-behind"), "Behind") + key(box("bar-even"), "In line") +
        (roll.has("provisional") ? key(zoneBox + hatchBox("bar-even"), "Provisional") : "") +
        `<span class="legend-note">The bars under each chart are its net alpha, the return less the benchmark. In line is within ${C.fmt(pLo)}pp; ` +
        `well ahead or behind is ${C.fmt(pHi)}pp or more. ${HINT}</span>`
    );
    renderRollingNotes();
  }

  /* Each client's official figures */
  function renderClients() {
    const b = basis();
    const i = state.i;
    const used = new Set();
    const cells = (obj) =>
      PERIOD_KEYS.map((p) => {
        const P = C.PERIODS[p];
        const r = C.at(obj[P.r], i);
        const bm = C.at(obj[P.b], i);
        const rc = codeAt(obj.src, P.r, i);
        const bc = codeAt(obj.src, P.b, i);
        [rc, bc].forEach((c) => MARK_SHORT[c] && used.add(c));
        return num(r, 2, rc) + num(bm, 2, bc) + alphaCell(C.diff(r, bm), kindOf(p));
      }).join("");
    const rows = (b.clients || []).map((cl) => {
      const sub = `${C.esc(NAMES[cl.code] || cl.entity || "")}${cl.franking && franked() ? " · franking credits included" : ""}`;
      const th = `<th class="text" scope="row">${C.esc(cl.code)}<span class="sub">${sub}</span></th>`;
      if (PERIOD_KEYS.some((p) => C.isNum(C.at(cl[C.PERIODS[p].r], i)))) return `<tr>${th}${cells(cl)}</tr>`;
      let first = null;
      for (let k = 0; k <= L && first == null; k++) if (C.isNum(C.at(cl.r, k))) first = k;
      const why = first != null && i < first ? "Not yet invested" : "No figures in the Vault for this month";
      return `<tr class="not-held">${th}<td class="text" colspan="12">${why}</td></tr>`;
    });
    const name = C.headlineName(DATA, months[i]);
    const official = isProv(i) ? "" : "official ";
    document.getElementById("clients-official").textContent = official;
    put(
      "clients-table",
      `<caption class="visually-hidden">Each client's ${official}figures to ${C.longMonth(months[i])}</caption><thead><tr>` +
        '<th rowspan="2" class="text" scope="col">Client</th>' +
        PERIOD_KEYS.map((p) => `<th colspan="3" scope="colgroup" class="group-head">${p === "3y" ? "3 years, a year" : SHORT_PERIOD[p]}</th>`).join("") +
        "</tr><tr>" +
        '<th scope="col">Return %</th><th scope="col">Benchmark %</th><th scope="col">Net alpha pp</th>'.repeat(4) +
        `</tr></thead><tbody>${rows.join("")}</tbody><tfoot><tr class="total"><th class="text" scope="row">${name}` +
        `<span class="sub">The total used across this page</span></th>${cells(b.total)}</tr></tfoot>`
    );
    put(
      "clients-lede",
      C.esc(
        isProv(i)
          ? `Each client's return and benchmark to ${C.longMonth(months[i])}, after fees` +
              `${franked() ? ", with the ESS funds' franking credits included" : ", without franking credits"}. ` +
              `${C.longMonth(months[i])} is provisional: each client's official figures to ${C.longMonth(months[i - 1])}, carried forward with State Street's daily figures.`
          : `Each client's official return and benchmark in the Vault to ${C.longMonth(months[i])}, after fees` +
              `${franked() ? ", with the ESS funds' franking credits included" : ", without franking credits"}. They are shown as published, not recalculated.`
      )
    );
    const nameKey = (b.clients || [])
      .map((cl) => `${C.esc(cl.code)}: ${C.esc(NAMES[cl.code] || cl.entity || cl.code)}${cl.franking && franked() ? ", franking credits included" : ""}`)
      .join(" · ");
    put("clients-notes", (nameKey ? `<p class="narrow-only">${nameKey}.</p>` : "") + marksKey(used));
  }

  /* State Street's attribution, gross of fees */
  const SS_FIELDS = [
    ["fund", "Return %", false],
    ["target", "Benchmark %", false],
    ["allocation", "Allocation pp", true],
    ["selection", "Selection pp", true],
    ["valueAdded", "Value added pp", true],
  ];
  function renderStateStreet() {
    const ss = DATA.stateStreet;
    const i = state.i;
    const from = ss ? indexOf(ss.from) : null;
    if (!ss || !ss.parts || from == null || i < from) {
      put("ss-lede", C.esc(`State Street's attribution in the Vault starts in ${ss && ss.from ? C.longMonth(ss.from) : "a later month"}. Choose a later month to see it.`));
      put("ss-table", "");
      put("ss-overlay", "");
      return;
    }
    if (isProv(i)) {
      put("ss-lede", C.esc(`State Street's attribution for ${C.longMonth(months[i])} comes with the official month-end figures. Choose an earlier month to see it.`));
      put("ss-table", "");
      put("ss-overlay", "");
      return;
    }
    let body = "";
    Object.keys(ss.parts).forEach((name) => {
      const part = ss.parts[name];
      body += `<tr class="group"><th class="text" colspan="${SS_FIELDS.length + 1}" scope="colgroup">${C.esc(name)} · ${C.esc(part.entity || "")}</th></tr>`;
      [["month", "Month"], ["fytd", "FY to date"]].forEach(([p, label]) => {
        const v = part[p] || {};
        const cells = SS_FIELDS.map(([f, , signed]) => (signed ? alphaCell(C.at(v[f], i), kindOf(p)) : num(C.at(v[f], i)))).join("");
        body += `<tr><th class="text" scope="row">${label}</th>${cells}</tr>`;
      });
    });
    put(
      "ss-table",
      `<caption class="visually-hidden">State Street's attribution to ${C.longMonth(months[i])}, gross of fees</caption>` +
        `<thead><tr><th class="text" scope="col">Fund and period</th>${SS_FIELDS.map(([, h]) => `<th scope="col">${h}</th>`).join("")}</tr></thead>` +
        `<tbody>${body}</tbody>`
    );
    put(
      "ss-lede",
      C.esc(
        `State Street's own attribution to ${C.longMonth(months[i])}, before fees (return type ${ss.returnType}). ` +
          "It is a cross-check on the after-fee figures above, so expect it to differ by the fees and by method."
      )
    );
    const ov = C.at(ss.overlay, i);
    const res = C.at(ss.fcimResidual, i);
    put(
      "ss-overlay",
      C.isNum(ov) || C.isNum(res)
        ? `In ${C.esc(C.longMonth(months[i]))}, what FCIM's asset classes leave unexplained after fees came to <b>${C.esc(pp(res))}</b>, ` +
            `which this page counts as the AAA overlay and WoP. State Street's gross overlay contribution to FCIM was <b>${C.esc(pp(ov))}</b>.`
        : ""
    );
  }

  /* Data checks */
  const STATUS = {
    pass: '<span class="status status-pass">Pass</span>',
    note: '<span class="status">Note</span>',
    warn: '<span class="status">Needs a look</span>',
  };
  function renderChecks() {
    const checks = DATA.checks || [];
    const RANK = { warn: 0, note: 1, pass: 2 };
    const rank = (c) => (c.status in RANK ? RANK[c.status] : 3);
    const ordered = [...checks].sort((x, y) => rank(x) - rank(y));
    const count = (s) => checks.filter((c) => c.status === s).length;
    const warn = count("warn");
    put(
      "checks-lede",
      C.esc(
        `${count("pass")} of ${checks.length} checks pass and ${count("note")} are notes to know about` +
          `${warn ? `; ${warn} need a look` : ""}. They test that this page ties to the Vault's official figures.`
      )
    );
    const paras = (s) => String(s || "").split(/\n+/).filter(Boolean);
    const open = ordered.filter((c) => c.status !== "pass");
    const passed = ordered.filter((c) => c.status === "pass");
    put(
      "findings",
      open
        .map(
          (c) =>
            `<article class="finding"><div><h3>${C.esc(c.title)}</h3><p class="facts">${STATUS[c.status] || C.esc(c.status)}</p></div>` +
            `<div class="body">${paras(c.detail)
              .map((s) => `<p>${C.esc(s)}</p>`)
              .join("")}</div></article>`
        )
        .join("")
    );
    // Passes are one line each: what was tied, and to what.
    $("passed-block").hidden = !passed.length;
    put("passed-count", passed.length ? `(${passed.length})` : "");
    put("passed-list", passed.map((c) => `<li><b>${C.esc(c.title)}</b>: ${C.esc(paras(c.detail).join(" "))}</li>`).join(""));
    const flags = basis().flags || [];
    const now = flags.filter((f) => f.month === months[state.i]);
    const flagItem = (f) => `<li${f.month === months[state.i] ? ' class="is-current"' : ""}><b>${C.esc(C.longMonth(f.month))}</b>: ${C.esc(f.text)}</li>`;
    put("flags-count", `(${flags.length})`);
    put("flags-now", now.map(flagItem).join(""));
    put("flags-list", flags.length ? flags.map(flagItem).join("") : "<li>No months to flag.</li>");
    const assumptions = DATA.assumptions || [];
    put("assumptions-count", `(${assumptions.length})`);
    put("assumptions-list", assumptions.map((a) => `<li>${C.esc(a)}</li>`).join(""));
  }

  /* Method and sources */
  function renderMethod() {
    const sources = (DATA.sources || [])
      .map((s) => {
        const bits = [s.tree ? `fund tree ${C.esc(s.tree)}` : "", s.returnType ? `return type ${C.esc(s.returnType)}` : ""].filter(Boolean);
        if (C.isNum(s.rows)) bits.push(`${s.rows.toLocaleString("en-AU")} rows${s.lastMonth ? ` to ${C.esc(C.longMonth(String(s.lastMonth).slice(0, 7)))}` : ""}`);
        const sql = s.sql ? `<details class="print-skip"><summary>The query</summary><pre><code>${C.esc(s.sql)}</code></pre></details>` : "";
        return `<li><b>${C.esc(s.file)}</b>: ${C.esc(s.use || "")}${bits.length ? ` (${bits.join(", ")})` : ""}.${sql}</li>`;
      })
      .join("");
    const names = Object.assign({}, ...(basis().attribution.classes || []).map((cl) => ({ [cl.key]: cl.name })), { FCIM: "FCIM total", VIF: "VIF total" });
    const bench = Object.keys(DATA.benchmarks || {})
      .map((k) => `<tr><th class="text" scope="row">${C.esc(names[k] || k)}</th><td class="text wrap">${C.esc(DATA.benchmarks[k])}</td></tr>`)
      .join("");
    const [mLo, mHi] = C.STEPS.month;
    const [pLo, pHi] = C.STEPS.period;
    const codes = Object.keys(MARK_TEXT)
      .map((c) => `<li><sup class="mark">${C.esc(shown(c))}</sup> ${C.esc(cap(MARK_TEXT[c]))}.</li>`)
      .join("");
    const sourceCount = (DATA.sources || []).length;
    put(
      "method-body",
      "<div><h3>Where the figures come from</h3>" +
        "<p>Every return and benchmark is read from the VFMC Data Layer (the BNY Data Vault), after fees. Where the Vault has a gap, the page fills it from other official figures and marks the result (see Reading the marks). It also builds the attribution from the Vault's asset class figures, closing it exactly to the official net alpha.</p>" +
        (sourceCount ? `<details class="fold"><summary>The ${sourceCount} Vault sources</summary><ul>${sources}</ul></details>` : "") +
        `<h3>How the total is built</h3><p>Before ${C.esc(C.longMonth(DATA.splice))} the total is FCIM's (DTCAA). From then it is the combined FCIM + VIF total (DTFCIM2): FCIM, the cash account and VIF, which was funded in ${C.esc(C.longMonth(DATA.vifFrom))}.</p>` +
        '<div id="backtest-body"></div>' +
        "</div><div><h3>Reading the marks</h3>" +
        `<ul>${codes}</ul>` +
        "<h3>Words for net alpha</h3>" +
        `<p>A month is in line when its return is within ${C.fmt(mLo)}pp of its benchmark, ahead or behind by up to ${C.fmt(mHi)}pp, and well ahead or behind beyond that. Longer periods use ${C.fmt(pLo)}pp and ${C.fmt(pHi)}pp.</p>` +
        "<h3>Benchmarks</h3>" +
        `<details class="print-skip"><summary>The benchmark for each asset class</summary><div class="table-wrap"><table class="data"><thead><tr><th class="text" scope="col">Asset class</th><th class="text" scope="col">Benchmark</th></tr></thead><tbody>${bench}</tbody></table></div></details>` +
        "</div>"
    );
  }

  // Provisional months, and how close the method came on recent official months for the chosen basis.
  function renderBacktest() {
    const bt = DATA.backtest || {};
    const detail = (bt.detail || []).filter((d) => d.bases && d.bases[state.key]);
    if (!detail.length && !(DATA.provisional || []).length) {
      put("backtest-body", "");
      return;
    }
    const cell = (v) => num(v, 2);
    const rows = detail.map((d) => {
      const t = d.bases[state.key].total;
      const [re, ro] = t.r;
      const [be, bo] = t.b;
      return (
        `<tr><th class="text" scope="row">${C.esc(C.monthLabel(d.month))}</th>${cell(re)}${cell(ro)}${cell(be)}${cell(bo)}` +
        `${plainSigned(C.diff(re, be))}${plainSigned(C.diff(ro, bo))}</tr>`
      );
    });
    const table = rows.length
      ? '<details class="fold"><summary>How close it came on recent official months</summary>' +
        "<p>Each month built as if its official figures were not yet out, from the official figures to the month before and that month's daily figures, beside what the Vault then published.</p>" +
        '<div class="table-wrap"><table class="data"><thead><tr><th rowspan="2" class="text" scope="col">Month</th>' +
        '<th colspan="2" scope="colgroup" class="group-head">Return %</th><th colspan="2" scope="colgroup" class="group-head">Benchmark %</th>' +
        '<th colspan="2" scope="colgroup" class="group-head">Net alpha pp</th></tr><tr>' +
        '<th scope="col">Estimate</th><th scope="col">Official</th>'.repeat(3) +
        `</tr></thead><tbody>${rows.join("")}</tbody></table></div></details>`
      : "";
    put(
      "backtest-body",
      "<h3>Provisional months</h3>" +
        "<p>Until the Vault has a month's official figures, the page estimates the month from State Street's daily figures, which come before fees: each holding's return for the month so far, plus its usual gap between its after-fee and before-fee returns. Benchmarks link the daily benchmark returns. Once the official month is in the Vault, the next refresh replaces the estimate.</p>" +
        table
    );
  }

  /* ---------- The Risk tab: ex-post risk worked out from the official monthly figures ---------- */
  const RISK = DATA.risk || {};
  const SHORT = {
    AE: "Aus equities", IE: "Intl equities", IN: "Infrastructure", PT: "Property", HF: "Hedge funds",
    PC: "Private credit", ED: "EM debt", IS: "Insurance", PE: "Private equity", OP: "Other",
    IB: "Inflation-linked", AB: "Aus bonds", UB: "US bonds", CH: "Cash", OV: "Overlay",
  };
  const shortName = (c) => SHORT[c.key] || c.name;
  const WIN_KEYS = ["1y", "3y", "5y", "all"];
  const WIN_WORD = { "1y": "1 year", "3y": "3 years", "5y": "5 years", all: "all months" };
  const WIN_LEAD = { "1y": "year", "3y": "3 years", "5y": "5 years" };
  // Risk is measured on whole months, so a month still under way is left out.
  const isPart = (i) => {
    const p = provOf(i);
    return !!p && !p.complete;
  };
  const LW = isPart(L) ? L - 1 : L;
  const riskEnd = () => Math.max(0, Math.min(state.i, LW));
  const whole = (v) => (v || []).map((x, k) => (isPart(k) ? null : x));
  // The bank bill return each month, the Vault's risk-free rate, carried into provisional months from the last official one.
  const riskFree = (() => {
    const out = [];
    let last = null;
    for (let k = 0; k <= L; k++) {
      const v = C.at(RISK.riskFree, k);
      if (C.isNum(v)) last = v;
      out.push(C.isNum(v) ? v : isProv(k) ? last : null);
    }
    return out;
  })();
  const A0 = indexOf(DATA.attributionFrom);
  const MEASURE_TITLE = { te: "Rolling tracking error, % a year", ir: "Rolling information ratio", vol: "Rolling volatility, % a year" };
  const ROLL_LINES = [
    { years: 1, win: "1y", cls: "line-thin", dot: "dot-thin", label: "1 year" },
    { years: 3, win: "3y", cls: "line-mid", dot: "dot-return", label: "3 years" },
    { years: 5, win: "5y", cls: "line-dash", dot: "dot-dash", label: "5 years" },
  ];
  const figSpan = (text, tone = "") => `<span class="fig${tone ? ` ${tone}` : ""}">${C.esc(text)}</span>`;
  const PICK_HINT = '<span class="screen-only">Point at a dot, or select the chart and use the arrow keys, to read it.</span>';
  const ZONE_BOX = '<svg width="14" height="10" aria-hidden="true" focusable="false"><rect class="prov-zone" width="14" height="10"/></svg>';

  // The scorecard for the months a window covers, or null if any month lacks a figure.
  function figuresOver(r, b, w) {
    if (!w) return null;
    const rr = R.run(r || [], w.i0, w.i1);
    const bb = R.run(b || [], w.i0, w.i1);
    return rr && bb ? R.figures(rr, bb, R.run(riskFree, w.i0, w.i1)) : null;
  }
  function meanOver(v, w) {
    if (!w) return null;
    const x = [];
    for (let k = w.i0; k <= w.i1; k++) if (C.isNum(C.at(v, k))) x.push(v[k]);
    return R.mean(x);
  }
  // "Over the 3 years to October 2026", or "From January 2010 to October 2026" for every month.
  const winLead = (w, e) =>
    state.win === "all" ? `From ${C.longMonth(months[w.i0])} to ${C.longMonth(months[e])}` : `Over the ${WIN_LEAD[state.win]} to ${C.longMonth(months[e])}`;

  // Tracking error, volatility and information ratio over 1, 3 and 5 years to each month: the refresh's own figures,
  // which the tests tie to this page's method, unless a month is still under way.
  const rolls = new Map();
  function rollOf() {
    if (!rolls.has(state.key)) {
      const t = basis().total;
      const own = RISK.total && RISK.total[state.key];
      rolls.set(state.key, own && LW === L ? own : R.rolling(whole(t.r), whole(t.b)));
    }
    return rolls.get(state.key);
  }

  // Everything the Risk tab shows for the chosen month, basis and window, worked out once. Asset class figures start
  // later than the total's, so the class window `cw` can be shorter than the total's `tw`.
  const riskFrames = new Map();
  function riskFrame() {
    const e = riskEnd();
    const id = `${state.key}|${e}|${state.win}`;
    if (riskFrames.has(id)) return riskFrames.get(id);
    const b = basis();
    const t = b.total;
    const A = b.attribution;
    const tw = R.windowOf(state.win, e, 0);
    const fig = figuresOver(t.r, t.b, tw);
    const bmv = meanOver(t.bmv, tw);
    const f = { e, tw, fig, bmv, dollars: fig && C.isNum(bmv) ? (fig.te / 100) * bmv : null, cw: null, held: [], classes: [] };
    const n = R.WINDOWS[state.win];
    if (A0 !== null && A && e >= A0) {
      const i0 = n === null ? A0 : Math.max(A0, e - n + 1);
      if (e - i0 + 1 >= R.LEAST) f.cw = { i0, i1: e, n: e - i0 + 1, short: !tw || i0 > tw.i0 };
    }
    const cw = f.cw;
    if (cw) {
      f.cfig = figuresOver(t.r, t.b, cw);
      f.cbmv = meanOver(t.bmv, cw);
      if (R.run(t.r, cw.i0, cw.i1) && R.run(t.b, cw.i0, cw.i1)) {
        f.src = R.sources(b, cw.i0, cw.i1);
        f.split = R.split(f.src.rows.map((x) => x.v), f.src.alpha);
      }
      const alphaOf = (s) => (s.r || []).map((r, k) => C.diff(r, C.at(s.b, k)));
      f.classes = A.classes.map((c) => ({ c, h: c.r && c.b ? R.holding(c.r, c.b, cw.i0, cw.i1) : { n: 0, at: [] } }));
      f.held = f.classes.filter((x) => x.c.key !== "OV" && x.h.n >= R.LEAST);
      f.labels = ["Total", ...f.held.map((x) => shortName(x.c))];
      f.mAlpha = R.matrix([alphaOf(t), ...f.held.map((x) => alphaOf(x.c))], cw.i0, cw.i1, R.LEAST);
      f.mReturn = R.matrix([t.r, ...f.held.map((x) => x.c.r)], cw.i0, cw.i1, R.LEAST);
    }
    f.score = WIN_KEYS.map((k) => {
      const w = R.windowOf(k, e, 0);
      return { key: k, w, fig: figuresOver(t.r, t.b, w) };
    });
    riskFrames.set(id, f);
    return f;
  }

  /* Rolling tracking error, information ratio or volatility of the total, over 1, 3 and 5 years */
  chart("riskRoll", "risk-roll", {
    kind: "line",
    toMonth: (j) => (j >= 0 && j <= LW ? j : null),
    toJ(i) {
      const g = this.geom;
      const j = Math.min(i, LW);
      return g && j >= g.i0 && j <= g.i1 ? j : null;
    },
    parts(j) {
      const ro = rollOf();
      const m = state.measure;
      const show = (v) => (m === "ir" ? C.fmt(v, 2) : pct(v));
      return [
        { text: C.monthLabel(months[j]) + (isProv(j) ? " (provisional)" : "") },
        ...ROLL_LINES.map((l) => ({ text: `${l.label} ${show(C.at(ro[`${m}${l.years}`], j))}` })),
      ];
    },
    idle: () => `<b>${C.monthLabel(months[state.i])}</b> · before the months shown; point at the chart to read one`,
    ends() {
      const ro = rollOf();
      let lo = 0;
      while (lo < LW && !ROLL_LINES.some((l) => C.isNum(C.at(ro[`${state.measure}${l.years}`], lo)))) lo++;
      return [lo, LW];
    },
    limits() {
      return this.ends();
    },
    draw() {
      const ro = rollOf();
      const m = state.measure;
      this.series = ROLL_LINES.map((l) => ro[`${m}${l.years}`] || []);
      const [i0, i1] = this.ends();
      const vals = [];
      this.series.forEach((s) => {
        for (let k = i0; k <= i1; k++) if (C.isNum(C.at(s, k))) vals.push(s[k]);
      });
      const [lo, hi] = vals.length ? C.extent(vals) : [0, 1];
      const scale = m === "ir" ? C.niceScale(Math.min(0, lo), Math.max(0, hi), 5) : C.niceScale(0, Math.max(hi, 0.1), 5);
      const W = plotWidth(this);
      const ticks = G.yearTicks(months, i0, i1, W - G.M.l - G.M.r);
      const zone = provZone((j) => j, this.series[1], i0, i1);
      const out = G.lines({
        series: ROLL_LINES.map((l, k) => ({
          v: this.series[k],
          cls: l.cls + (l.win === state.win ? " is-chosen" : ""),
          label: l.label,
          labelCls: l.win === state.win ? "label-return" : "",
          dot: l.dot,
        })),
        i0, i1, W, H: chartHeight(W), scale, ticks, half, zone,
      });
      this.plot.innerHTML = out.svg;
      this.geom = out.geom;
      this.unnamed = out.unnamed;
      put("risk-roll-title", MEASURE_TITLE[m]);
    },
  });

  /* Drawdowns over the chosen window: how far below its high each line stood at each month end. These charts read
     months without choosing them, as each shows only the window. */
  function ddChart(name, base, lines) {
    return chart(name, base, {
      kind: "line",
      preview: true,
      toMonth: () => null,
      toJ() {
        const g = this.geom;
        return g ? g.i1 : null;
      },
      parts(j) {
        const out = [{ text: C.monthLabel(months[j]) + (isProv(j) ? " (provisional)" : "") }];
        lines.forEach((l, k) => {
          const v = C.at(this.series && this.series[k], j);
          if (!C.isNum(v)) return;
          out.push({ text: v < -0.005 ? `${l.word} ${C.fmt(-v, 2)}% below its high` : `${l.word} at its high` });
        });
        return out;
      },
      idle: () => "Not enough months in the window",
      ends() {
        const g = this.geom;
        return g ? [g.i0, g.i1] : [0, L];
      },
      limits() {
        return this.ends();
      },
      draw() {
        const f = riskFrame();
        if (!f.fig || !f.tw) {
          this.plot.innerHTML = "";
          this.geom = null;
          this.series = null;
          this.unnamed = null;
          this.readout.innerHTML = "Not enough months in the window";
          return;
        }
        const w0 = f.tw.i0;
        const i1 = f.tw.i1;
        const i0 = Math.max(0, w0 - 1);
        // The month before the window is its starting point, at its high by definition.
        this.series = lines.map((l) => {
          const s = new Array(L + 1).fill(null);
          if (w0 >= 1) s[w0 - 1] = 0;
          f.fig.dd[l.key].path.forEach((v, k) => (s[w0 + k] = v));
          return s;
        });
        if (this.hover != null && (this.hover < i0 || this.hover > i1)) this.hover = null;
        const W = plotWidth(this);
        const ticks = G.yearTicks(months, i0, i1, W - G.M.l - G.M.r);
        const zone = provZone((j) => j, this.series[0], i0, i1);
        const out = G.underwater({
          series: lines.map((l, k) => ({ v: this.series[k], cls: l.cls, area: l.area, dot: l.dot })),
          i0, i1, W, H: chartHeight(W), ticks, zone,
        });
        this.plot.innerHTML = out.svg;
        this.geom = out.geom;
        this.unnamed = out.unnamed;
      },
    });
  }
  ddChart("ddFund", "dd-fund", [
    { key: "r", cls: "line-return", area: "dd-area", dot: "dot-return", word: "return" },
    { key: "b", cls: "line-benchmark", dot: "dot-benchmark", word: "benchmark" },
  ]);
  ddChart("ddAlpha", "dd-alpha", [{ key: "a", cls: "line-dd-alpha", area: "dd-alpha-area", dot: "dot-return", word: "net alpha" }]);

  // Keys on a chart that reads months without choosing them.
  function previewKey(ch, e) {
    if (e.altKey || e.ctrlKey || e.metaKey || onControl(e) || !ch.geom) return;
    const [lo, hi] = ch.ends();
    let j = ch.hover != null ? ch.hover : ch.toJ(state.i);
    if (j == null) j = hi;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") j += (e.shiftKey ? 12 : 1) * (e.key === "ArrowLeft" ? -1 : 1);
    else if (e.key === "Home") j = lo;
    else if (e.key === "End") j = hi;
    else if (e.key === "Escape") {
      if (ch.hover == null) return;
      ch.hover = null;
      paint(ch);
      e.preventDefault();
      return;
    } else return;
    e.preventDefault();
    ch.hover = Math.max(lo, Math.min(hi, j));
    paint(ch);
    $("chart-live").textContent = readoutText(ch.parts(ch.hover));
  }

  /* Charts read by pointing at a dot or a cell rather than a month. Each gives count(), pickAt(point), say(k),
     idle() and mark(k), and may give step(k, key) for arrow keys. */
  function svgPoint(ch, e) {
    const svg = ch.plot.querySelector("svg");
    const g = ch.geom;
    if (!svg || !g) return null;
    const r = svg.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / (r.width || 1)) * g.W, y: ((e.clientY - r.top) / (r.height || 1)) * g.H };
  }
  function bindPick(ch) {
    const move = (e) => {
      const p = svgPoint(ch, e);
      const k = p ? ch.pickAt(p) : null;
      if (k === ch.hover) return;
      ch.hover = k;
      paint(ch);
    };
    ch.plot.addEventListener("pointermove", move);
    ch.plot.addEventListener("pointerdown", move);
    ch.plot.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "touch" || ch.hover == null) return;
      ch.hover = null;
      paint(ch);
    });
    ch.fig.addEventListener("keydown", (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || onControl(e) || !ch.geom) return;
      const n = ch.count();
      if (!n) return;
      let k = ch.hover;
      if (e.key === "Escape") {
        if (k == null) return;
        k = null;
      } else if (e.key === "Home") k = 0;
      else if (e.key === "End") k = n - 1;
      else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
        if (k == null) k = 0;
        else if (ch.step) k = ch.step(k, e.key);
        else k = Math.max(0, Math.min(n - 1, k + (e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1)));
      } else return;
      e.preventDefault();
      ch.hover = k;
      paint(ch);
      $("chart-live").textContent = k == null ? "" : readoutText(ch.say(k));
    });
  }
  function paintPick(ch) {
    if (!ch.geom) return;
    if (ch.hover != null && ch.hover >= ch.count()) ch.hover = null;
    ch.readout.innerHTML = ch.hover != null ? readoutHtml(ch.say(ch.hover)) : ch.idle();
    ch.mark(ch.hover);
  }

  /* Each asset class's net alpha against its tracking error over the window, with the total. A point far from the
     rest, by three interquartile ranges on either scale, is drawn at the edge so the others stay readable. */
  function fences(vals) {
    const s = [...vals].sort((a, b) => a - b);
    const q = (p) => {
      const x = (s.length - 1) * p;
      const lo = Math.floor(x);
      return s[lo] + (s[Math.ceil(x)] - s[lo]) * (x - lo);
    };
    const q1 = q(0.25);
    const q3 = q(0.75);
    const lo = q1 - 3 * (q3 - q1);
    const hi = q3 + 3 * (q3 - q1);
    const inner = s.filter((v) => v >= lo && v <= hi);
    const pad = Math.max((inner[inner.length - 1] - inner[0]) * 0.12, 0.1);
    return { lo, hi, min: inner[0] - pad, max: inner[inner.length - 1] + pad };
  }

  chart("riskMap", "risk-map", {
    kind: "pick",
    pts: [],
    off: false,
    count() {
      return this.geom ? this.pts.length : 0;
    },
    pickAt(p) {
      let best = null;
      let dist = 18;
      this.geom.at.forEach((d, k) => {
        const h = Math.hypot(d.x - p.x, d.y - p.y);
        if (h <= dist) {
          dist = h;
          best = k;
        }
      });
      return best;
    },
    say(k) {
      const p = this.pts[k];
      const out = [
        { text: p.name },
        { text: `net alpha ${pp(p.ex)} a year`, tone: toneOf(p.ex, "period") },
        { text: `tracking error ${pct(p.te)}` },
        { text: `information ratio ${C.fmt(p.ir, 2)}` },
        { text: `${p.n} months` },
      ];
      if (p.off) out.push({ text: "off the scale, drawn at its edge" });
      return out;
    },
    idle() {
      return this.pts.length ? readoutHtml(this.say(0)) : "";
    },
    mark(k) {
      const ring = this.plot.querySelector(".spot-ring");
      if (!ring) return;
      const at = k == null ? null : this.geom.at[k];
      if (!at) {
        ring.style.display = "none";
        return;
      }
      ring.setAttribute("cx", String(at.x));
      ring.setAttribute("cy", String(at.y));
      ring.style.display = "";
    },
    draw() {
      const f = riskFrame();
      const pts = [];
      const g = f.cfig;
      if (g && C.isNum(g.te) && C.isNum(g.alpha)) pts.push({ name: "Total", label: "Total", cls: "pt-total", te: g.te, ex: g.alpha, ir: g.ir, n: g.n });
      f.held.forEach(({ c, h }) => {
        if (C.isNum(h.te) && C.isNum(h.alpha)) pts.push({ name: c.name, label: shortName(c), cls: `fam-${c.family}`, te: h.te, ex: h.alpha, ir: h.ir, n: h.n });
      });
      this.pts = pts;
      this.off = false;
      if (!pts.length) {
        this.plot.innerHTML = "";
        this.geom = null;
        this.readout.innerHTML = "Not enough months of asset class figures in the window";
        return;
      }
      pts.forEach((p) => {
        p.x = p.te;
        p.y = p.ex;
      });
      if (pts.length >= 5) {
        const fx = fences(pts.map((p) => p.te));
        const fy = fences(pts.map((p) => p.ex));
        pts.forEach((p) => {
          if (p.te > fx.hi || p.te < fx.lo) {
            p.x = p.te > fx.hi ? fx.max : Math.max(0, fx.min);
            p.edgeX = p.te > fx.hi ? 1 : -1;
            p.off = true;
          }
          if (p.ex > fy.hi || p.ex < fy.lo) {
            p.y = p.ex > fy.hi ? fy.max : fy.min;
            p.edgeY = p.ex > fy.hi ? 1 : -1;
            p.off = true;
          }
          if (p.off) {
            p.cls += " pt-off";
            this.off = true;
          }
        });
      }
      const W = plotWidth(this);
      const H = Math.round(Math.min(420, Math.max(260, W * 0.5)));
      const out = G.scatter({
        points: pts.map((p) => ({ x: p.x, y: p.y, edgeX: p.edgeX, edgeY: p.edgeY, label: p.label, cls: p.cls })),
        W, H, rays: [1, 0.5, -0.5], half,
        xTitle: "Tracking error, % a year", yTitle: "Net alpha, pp a year",
      });
      this.plot.innerHTML = out.svg;
      this.geom = out.geom;
    },
  });

  /* Correlations between each pair, as a staircase of dots: the total first, then each asset class held long enough. */
  function matrixChart(name, base, which) {
    return chart(name, base, {
      kind: "pick",
      count() {
        return this.geom ? this.geom.cells.length : 0;
      },
      pickAt(pt) {
        const g = this.geom;
        const q = Math.floor((pt.x - g.left) / g.size);
        const p = Math.floor((pt.y - g.top) / g.size) + 1;
        if (q < 0 || p < 1 || p >= g.n || q >= p) return null;
        return (p * (p - 1)) / 2 + q;
      },
      step(k, keyName) {
        const g = this.geom;
        let { p, q } = g.cells[k];
        if (keyName === "ArrowLeft") q = Math.max(0, q - 1);
        else if (keyName === "ArrowRight") q = Math.min(p - 1, q + 1);
        else if (keyName === "ArrowUp" && p > 1) {
          p -= 1;
          q = Math.min(q, p - 1);
        } else if (keyName === "ArrowDown" && p < g.n - 1) p += 1;
        return (p * (p - 1)) / 2 + q;
      },
      say(k) {
        const f = riskFrame();
        const { p, q } = this.geom.cells[k];
        const M = f[which];
        const v = M.rho[p][q];
        return [
          { text: `${f.labels[p]} and ${f.labels[q]}` },
          { text: C.isNum(v) ? `correlation ${C.signed(v, 2)}` : "too few months in common" },
          { text: `${M.count[p][q]} months` },
        ];
      },
      idle() {
        const f = riskFrame();
        const avg = f[which] ? R.averagePair(f[which].rho.slice(1).map((row) => row.slice(1))) : null;
        return avg ? `<b>Average between asset classes</b> · ${C.signed(avg.mean, 2)} · ${avg.pairs} pairs` : "";
      },
      mark(k) {
        const g = this.geom;
        const hover = this.plot.querySelector(".m-hover");
        this.plot.querySelectorAll(".m-label.is-on").forEach((t) => t.classList.remove("is-on"));
        if (!hover) return;
        const cell = k == null ? null : g.cells[k];
        if (!cell) {
          hover.style.display = "none";
          return;
        }
        hover.setAttribute("x", String(g.left + cell.q * g.size));
        hover.setAttribute("y", String(g.top + (cell.p - 1) * g.size));
        hover.style.display = "";
        this.plot.querySelectorAll(`.m-label[data-p="${cell.p}"], .m-label[data-q="${cell.q}"]`).forEach((t) => t.classList.add("is-on"));
      },
      draw() {
        const f = riskFrame();
        if (!f[which] || f.held.length < 2) {
          this.plot.innerHTML = "";
          this.geom = null;
          this.readout.innerHTML = "Not enough months of asset class figures in the window";
          return;
        }
        const W = plotWidth(this);
        const out = G.dotMatrix({ labels: f.labels, rho: f[which].rho, W, half });
        this.plot.innerHTML = out.svg;
        this.geom = out.geom;
      },
    });
  }
  matrixChart("corrAlpha", "corr-alpha", "mAlpha");
  matrixChart("corrReturn", "corr-return", "mReturn");

  /* ---------- Drawing the Risk tab ---------- */
  function renderRisk() {
    renderProvisional("risk-provisional-note");
    const f = riskFrame();
    riskBrief(f);
    riskSources(f);
    riskClasses(f);
    riskCorr(f);
    riskDrawdowns(f);
    riskScore(f);
    riskTie();
  }

  const SOURCE_NAME = { allocation: "Allocation", vif: "VIF, before class data", rest: "Benchmark mix and timing" };
  function sourceName(row) {
    if (row.kind !== "class") return SOURCE_NAME[row.kind];
    const c = basis().attribution.classes.find((x) => x.key === row.key);
    return c ? c.name : row.key;
  }

  // The 1 and 3 year returns rebuilt from the monthly figures the risk is measured on, against the official ones:
  // the widest gap, in percentage points.
  function rebuiltGap(t, e) {
    let worst = null;
    [["r1y", "r", 12], ["b1y", "b", 12], ["r3y", "r", 36], ["b3y", "b", 36]].forEach(([k, s, n]) => {
      const official = C.at(t[k], e);
      const x = R.run(t[s] || [], e - n + 1, e);
      if (!C.isNum(official) || !x) return;
      worst = Math.max(worst || 0, Math.abs(R.annualise(x) - official));
    });
    return worst;
  }

  /* Risk in brief */
  function riskBrief(f) {
    const e = f.e;
    const g = f.fig;
    const t = basis().total;
    const paras = [];
    if (!g) {
      paras.push(C.esc(`There are not ${WIN_WORD[state.win]} of whole months to ${C.longMonth(months[e])} yet. Choose a later month or a shorter window.`));
    } else {
      paras.push(
        `${C.esc(winLead(f.tw, e))}, the total's tracking error was ${figSpan(pct(g.te))} a year: in two years out of three, ` +
          `net alpha would be expected to land within about ${figSpan(`${C.fmt(g.te, 1)}pp`)} of its average.` +
          (C.isNum(f.dollars) ? ` On the average opening value of ${figSpan(C.money(f.bmv))}, that is about ${figSpan(C.money(f.dollars))} a year.` : "")
      );
      paras.push(
        `Net alpha was ${figSpan(pp(g.alpha), toneOf(g.alpha, "period"))} a year, an information ratio of ${figSpan(C.fmt(g.ir, 2))}. ` +
          `The total beat its benchmark in ${figSpan(`${C.fmt(g.hit * 100, 0)}%`)} of months.`
      );
    }
    if (f.split && f.cw) {
      const S = f.split;
      const top = f.src.rows
        .map((row, k) => ({ row, x: S.rows[k] }))
        .reduce((m, o) => (!m || o.x.contribution > m.x.contribution ? o : m), null);
      const lead = f.cw.short ? `Since ${C.longMonth(months[f.cw.i0])}, when asset class figures start` : winLead(f.cw, e);
      paras.push(
        `${C.esc(lead)}, ${C.esc(sourceName(top.row))} gave the most tracking error, ${figSpan(`${C.fmt(top.x.share * 100, 0)}%`)} of it. ` +
          `Taken alone, the sources' tracking errors add up to ${figSpan(`${C.fmt(S.scaled, 2)}pp`)}; as they partly offset one another, ` +
          `the total's is ${figSpan(pct(S.te))}, a diversification benefit of ${figSpan(`${C.fmt(S.diversification, 2)}pp`)}.`
      );
    }
    if (g) {
      const d = g.dd.a;
      const at = (k) => C.monthLabel(months[f.tw.i0 + k]);
      if (d.peak === null) paras.push("Net alpha never fell below its high in the window.");
      else
        paras.push(
          `Net alpha's deepest fall was ${figSpan(`${C.fmt(-d.deepest, 2)}%`, "behind")}, from its high ` +
            `${C.esc(d.peak === -1 ? "at the start of the window" : `in ${at(d.peak)}`)} to its low in ${C.esc(at(d.trough))}; ` +
            (d.recovered !== null ? `it was made up by ${C.esc(at(d.recovered))}.` : "it has not been made up yet.") +
            (d.now < -0.005 ? ` It stands ${figSpan(`${C.fmt(-d.now, 2)}%`)} below its high now.` : " It is at its high now.")
        );
    }
    put("risk-statement", paras.map((h) => `<p>${h}</p>`).join(""));

    const rows = f.score.map(({ key: k, w, fig: s }) => {
      const label = k === "all" && w ? `All<span class="sub">from ${C.esc(C.monthLabel(months[w.i0]))}</span>` : C.esc(cap(WIN_WORD[k]));
      return (
        `<tr${k === state.win ? ' class="is-current"' : ""}><th class="text" scope="row">${label}</th>` +
        (s ? `${alphaCell(s.alpha, "period")}${num(s.te)}${num(s.ir)}${num(s.volR)}` : `<td>${NA}</td>`.repeat(4)) +
        "</tr>"
      );
    });
    put(
      "risk-windows-table",
      `<caption class="visually-hidden">Risk over each window to ${C.longMonth(months[e])}, each a year</caption>` +
        '<thead><tr><th class="text" scope="col">Window</th><th scope="col">Net alpha pp</th><th scope="col">Tracking error %</th>' +
        '<th scope="col">Information ratio</th><th scope="col">Volatility %</th></tr></thead>' +
        `<tbody>${rows.join("")}</tbody>`
    );
    const bits = [franked() ? "ESS franking credits included" : "ESS franking credits excluded", "net of fees", "each a year"];
    if (f.tw) bits.push(`${f.tw.n} months, ${C.monthLabel(months[f.tw.i0])} to ${C.monthLabel(months[f.tw.i1])}`);
    put("risk-basis-line", C.esc(bits.join(" · ")));

    // Provisional months' period returns are this page's own estimates, so the check is made at the latest official month.
    let ok = e;
    while (ok >= 0 && isProv(ok)) ok--;
    const gap = ok >= 0 ? rebuiltGap(t, ok) : null;
    const notes = [
      "<p><b>Tracking error</b> is how widely monthly net alpha varied: its standard deviation over the window, times the square root of 12 to make it a yearly figure. " +
        "<b>Volatility</b> is the same for the return itself. The <b>information ratio</b> is net alpha a year over tracking error. " +
        "Every figure is worked out from the official monthly returns and benchmarks, net of fees, over whole months.</p>",
    ];
    if (C.isNum(gap))
      notes.push(
        `<p>The 1 and 3 year returns rebuilt from these monthly figures match the official ones for ${C.esc(C.longMonth(months[ok]))}${ok < e ? ", the latest official month," : ""} ` +
          (gap < 0.005 ? "to the second decimal place.</p>" : `to within ${C.esc(C.fmt(gap, 2))}pp.</p>`)
      );
    if (LW < L) notes.push(`<p>${C.esc(C.longMonth(months[L]))} is not over yet, so risk is measured to ${C.esc(C.longMonth(months[LW]))}.</p>`);
    if (f.tw && provIn(f.tw.i0, f.tw.i1))
      notes.push("<p>The window takes in provisional months, estimated from State Street's daily figures. Their risk figures will move a little once the official month-end figures are in.</p>");
    put("risk-brief-notes", notes.join(""));
  }

  /* Where tracking error comes from: each source of net alpha in the attribution, alone and in the mix */
  let teRows = [];
  let teScale = null;
  function riskSources(f) {
    const S = f.split;
    teRows = [];
    teScale = null;
    if (!S || !f.cw) {
      put("risk-sources-lede", C.esc(`Asset class figures start in ${C.longMonth(DATA.attributionFrom)}. Choose a month at least a year later to see where tracking error comes from.`));
      ["risk-sources-table", "risk-sources-tie", "risk-sources-notes"].forEach((id) => put(id, ""));
      return;
    }
    const A = basis().attribution;
    const fams = new Map(A.classes.map((c) => [c.key, c.family]));
    const own = new Map(f.classes.map(({ c, h }) => [c.key, h.n >= R.LEAST ? h.te : null]));
    const money = (v) => (C.isNum(v) && C.isNum(f.cbmv) ? ((v / 100) * f.cbmv) / 1e6 : null);
    let body = "";
    let prev = null;
    f.src.rows.forEach((row, k) => {
      const x = S.rows[k];
      if (row.kind === "class" && !(x.scaled > 1e-6)) return;
      const fam = row.kind === "class" ? fams.get(row.key) : row.kind === "vif" ? "vif" : null;
      const grp = row.kind === "class" ? fam : row.kind;
      const start = prev !== null && grp !== prev;
      prev = grp;
      const n = teRows.length;
      teRows.push({ scaled: x.scaled, contribution: x.contribution, cls: fam ? `fam-${fam}` : "te-other" });
      body +=
        `<tr${start ? ' class="family-start"' : ""}><th class="text" scope="row">${swatchSpan(fam)}${C.esc(sourceName(row))}</th>` +
        `${num(row.w, 1)}${num(row.kind === "class" ? own.get(row.key) : null)}${num(x.scaled)}${plainSigned(x.contribution)}` +
        `${num(C.isNum(x.share) ? x.share * 100 : null, 0)}${num(x.diversification)}${num(money(x.contribution), 1)}` +
        `<td class="bar-cell" data-te="${n}"></td></tr>`;
    });
    const n = teRows.length;
    teRows.push({ scaled: S.scaled, contribution: S.te, cls: "te-other", total: true });
    const cs = teRows.map((x) => x.contribution);
    const lo = Math.min(0, ...cs);
    teScale = C.niceScale(lo, Math.max(...teRows.map((x) => x.scaled), ...cs), 4);
    // A small offset needs only a margin left of zero, not a whole step of the scale.
    if (teScale && lo < 0 && lo > -teScale.step / 2)
      teScale = { ...teScale, min: Math.min(lo * 1.2, -teScale.max * 0.04), ticks: teScale.ticks.filter((t) => t >= 0) };
    const lead = f.cw.short ? `Since ${C.longMonth(months[f.cw.i0])}, when asset class figures start` : winLead(f.cw, f.e);
    put(
      "risk-sources-table",
      `<caption class="visually-hidden">Tracking error by source, ${C.esc(lead.toLowerCase())}, each a year</caption>` +
        '<thead><tr><th class="text" scope="col">Source</th><th scope="col">Weight %<span class="sub">average</span></th>' +
        '<th scope="col">Own TE %<span class="sub">against its benchmark</span></th><th scope="col">Standalone pp<span class="sub">scaled by weight</span></th>' +
        '<th scope="col">Contribution pp<span class="sub">to the total</span></th><th scope="col">Share %</th>' +
        '<th scope="col">Diversification pp</th><th scope="col">$m a year<span class="sub">contribution</span></th>' +
        '<th class="bar-cell" scope="col"><span class="visually-hidden">Standalone and contribution</span></th></tr></thead>' +
        `<tbody>${body}</tbody><tfoot><tr class="total"><th class="text" scope="row">Total</th><td></td>${num(S.te)}${num(S.scaled)}` +
        `${plainSigned(S.contribution)}${num(100, 0)}${num(S.diversification)}${num(money(S.te), 1)}<td class="bar-cell" data-te="${n}"></td></tr>` +
        `<tr class="axis-row"><th scope="row"><span class="visually-hidden">Scale, percentage points</span></th>${"<td></td>".repeat(7)}` +
        '<td class="bar-cell" data-te-axis="1"></td></tr></tfoot>'
    );
    put(
      "risk-sources-lede",
      C.esc(`${lead}, the total's tracking error was ${pct(S.te)} a year. Taken alone, the sources of its net alpha add up to ${C.fmt(S.scaled, 2)}pp; `) +
        C.esc(`the ${C.fmt(S.diversification, 2)}pp between the two is the diversification benefit, what the sources cancel out in one another.`)
    );
    const tied = f.cfig && Math.abs(S.contribution - f.cfig.te) < 0.005;
    put(
      "risk-sources-tie",
      `The contributions add up to <b>${C.esc(pct(S.contribution))}</b>${tied ? ", the tracking error of the total's official monthly net alpha over the same months" : ""}. ` +
        "Each row is rounded on its own, so the rows shown can be 0.01 out."
    );
    put(
      "risk-sources-notes",
      "<p><b>Own TE</b> is an asset class's tracking error against its own benchmark. <b>Standalone</b> is the tracking error of what the source added to the total's net alpha each month, so a class's is scaled by its weight in the fund. " +
        "<b>Contribution</b> is how much of the total's tracking error the source accounts for once its correlation with the rest is counted: its covariance with net alpha over net alpha's spread. Contributions add up to the total's tracking error, and a negative one means the source offset the rest. " +
        "<b>Diversification</b> is standalone less contribution.</p>" +
        "<p>The sources are the attribution's: each class's selection, all of allocation, and benchmark mix and timing, which closes each month to the official net alpha. " +
        `$m a year is the contribution on the average opening value over the months, ${C.esc(C.money(f.cbmv))}. Classes that never moved net alpha are left out.</p>`
    );
  }

  /* Asset classes' risk and return, each against its own benchmark */
  // Against a benchmark that barely moves, such as a margin over cash or inflation, the slope of beta means nothing.
  const BETA_FLOOR = 1;
  const flatBench = (s) => C.isNum(s.volB) && s.volB < BETA_FLOOR;
  const betaCell = (s) => num(flatBench(s) ? null : s.beta);
  function riskClasses(f) {
    if (!f.cw) {
      put("risk-classes-lede", C.esc(`Asset class figures start in ${C.longMonth(DATA.attributionFrom)}. Choose a month at least a year later to compare the asset classes.`));
      ["risk-classes-table", "risk-classes-notes"].forEach((id) => put(id, ""));
      return;
    }
    const A = basis().attribution;
    const lead = f.cw.short ? `Since ${C.longMonth(months[f.cw.i0])}, when asset class figures start` : winLead(f.cw, f.e);
    const cells = (h) =>
      `${num(h.n, 0)}${alphaCell(h.alpha, "period")}${num(h.te)}${num(h.ir)}${num(h.volR)}${num(h.volB)}${betaCell(h)}` +
      `${num(C.isNum(h.hit) ? h.hit * 100 : null, 0)}${num(h.persistence)}`;
    const short = [];
    let flat = false;
    let body = "";
    let prev = null;
    f.classes.forEach(({ c, h }) => {
      if (c.key === "OV" || !h.n) return;
      const cls = [prev !== null && c.family !== prev ? "family-start" : "", h.n < R.LEAST ? "not-held" : ""].filter(Boolean).join(" ");
      prev = c.family;
      const th = `<th class="text" scope="row">${swatchSpan(c.family)}${C.esc(c.name)}</th>`;
      if (h.n < R.LEAST) short.push(c.name);
      else if (flatBench(h)) flat = true;
      body += `<tr${cls ? ` class="${cls}"` : ""}>${th}${h.n < R.LEAST ? num(h.n, 0) + `<td>${NA}</td>`.repeat(8) : cells(h)}</tr>`;
    });
    const g = f.cfig;
    put(
      "risk-classes-table",
      `<caption class="visually-hidden">Asset classes' risk and return, ${C.esc(lead.toLowerCase())}</caption>` +
        '<thead><tr><th class="text" scope="col">Asset class</th><th scope="col">Months</th><th scope="col">Net alpha pp<span class="sub">a year</span></th>' +
        '<th scope="col">Tracking error %</th><th scope="col">Information ratio</th><th scope="col">Volatility %</th>' +
        '<th scope="col">Benchmark volatility %</th><th scope="col">Beta</th><th scope="col">Months ahead %</th><th scope="col">Persistence</th></tr></thead>' +
        `<tbody>${body}</tbody>` +
        (g ? `<tfoot><tr class="total"><th class="text" scope="row">Total</th>${cells(g)}</tr></tfoot>` : "")
    );
    const held = f.held.filter(({ h }) => C.isNum(h.ir));
    const ahead = held.filter(({ h }) => h.alpha > 0).length;
    const by = (sign) => held.reduce((m, x) => (!m || sign * (x.h.ir - m.h.ir) > 0 ? x : m), null);
    const best = by(1);
    const worst = by(-1);
    put(
      "risk-classes-lede",
      C.esc(`${lead}, ${ahead} of the ${held.length} asset classes measured beat their benchmarks.`) +
        (best && worst && best !== worst
          ? C.esc(` ${best.c.name} had the best information ratio, ${C.fmt(best.h.ir, 2)}, and ${worst.c.name} the weakest, ${C.fmt(worst.h.ir, 2)}.`)
          : "")
    );
    const ov = A.classes.find((c) => c.key === "OV");
    put(
      "risk-classes-notes",
      "<p>Each class is measured against its own benchmark over the months in the window it was held with both, which must be at least 12." +
        (short.length ? C.esc(` ${short.join(", ")} had fewer, so ${short.length === 1 ? "it shows" : "they show"} only the count.`) : "") +
        "</p>" +
        (ov ? `<p>${C.esc(ov.name)} has no return or benchmark of its own, so it is left out here. Its effect is in the total and in where tracking error comes from.</p>` : "") +
        "<p><b>Beta</b> is how far the class's monthly return moved with its benchmark's: the slope of one on the other." +
        (flat ? ` It is left out where the benchmark's volatility is under ${BETA_FLOOR}% a year, as for cash and for benchmarks set as a margin over cash or inflation: the slope on a benchmark that barely moves means nothing.` : "") +
        " <b>Months ahead</b> is the share of months it beat its benchmark. " +
        "<b>Persistence</b> is how alike each month's net alpha is to the month before's. It runs high where valuations are smoothed, as in unlisted assets valued now and then, and then tracking error and volatility understate the risk.</p>"
    );
  }

  /* How the asset classes move together */
  function corrTable(id, title, M, labels) {
    const n = labels.length;
    let body = "";
    for (let p = 1; p < n; p++) {
      let cells = "";
      for (let q = 0; q < n - 1; q++) cells += q < p ? num(M.rho[p][q], 2) : "<td></td>";
      body += `<tr><th class="text" scope="row">${C.esc(labels[p])}</th>${cells}</tr>`;
    }
    put(
      id,
      `<caption>${C.esc(title)}</caption><thead><tr><td></td>` +
        `${labels.slice(0, n - 1).map((l) => `<th scope="col">${C.esc(l)}</th>`).join("")}</tr></thead><tbody>${body}</tbody>`
    );
  }

  function riskCorr(f) {
    if (!f.cw || f.held.length < 2) {
      put("risk-corr-lede", C.esc(`Asset class figures start in ${C.longMonth(DATA.attributionFrom)}. Choose a month at least a year later to see how the asset classes move together.`));
      ["corr-alpha-table", "corr-return-table", "risk-corr-notes"].forEach((id) => put(id, ""));
      return;
    }
    const lead = f.cw.short ? `Since ${C.longMonth(months[f.cw.i0])}, when asset class figures start` : winLead(f.cw, f.e);
    const inner = (M) => R.averagePair(M.rho.slice(1).map((row) => row.slice(1)));
    const a = inner(f.mAlpha);
    const r = inner(f.mReturn);
    let hi = null;
    let lo = null;
    for (let p = 2; p < f.labels.length; p++)
      for (let q = 1; q < p; q++) {
        const v = f.mAlpha.rho[p][q];
        if (!C.isNum(v)) continue;
        if (!hi || v > hi.v) hi = { v, p, q };
        if (!lo || v < lo.v) lo = { v, p, q };
      }
    const pair = (x) => `${f.labels[x.p]} and ${f.labels[x.q]}, ${C.signed(x.v, 2)}`;
    put(
      "risk-corr-lede",
      C.esc(a && r ? `${lead}, the average correlation between two asset classes was ${C.signed(a.mean, 2)} for net alpha and ${C.signed(r.mean, 2)} for returns.` : `${lead}.`) +
        (hi && lo && hi !== lo ? C.esc(` The net alphas most alike were ${pair(hi)}; the least alike, ${pair(lo)}.`) : "") +
        " Net alphas that go their own ways are what give the diversification benefit."
    );
    corrTable("corr-alpha-table", "Net alpha: correlation between each pair", f.mAlpha, f.labels);
    corrTable("corr-return-table", "Returns: correlation between each pair", f.mReturn, f.labels);
    put(
      "risk-corr-notes",
      `<p>Correlation runs from ${C.MINUS}1, always moving in opposite directions, through 0, unrelated, to +1, always moving together. ` +
        `Each pair is measured over the months in the window that both have figures, which must be at least ${R.LEAST}.</p>` +
        "<p>Net alpha is each class's return less its own benchmark, and the total's less the total benchmark, so its correlations show whether results against benchmark go together. " +
        "Returns are what each made, which mostly follow markets.</p>"
    );
  }

  /* Drawdowns: the worst falls from a high, in the window */
  function ddRow(label, d, at, extra = "") {
    const when = (k) => (k === -1 ? "Start" : C.esc(C.monthLabel(months[at(k)])));
    const dash = '<td><span class="muted">–</span></td>';
    const th = `<th class="text" scope="row">${label}</th>`;
    if (!d) return `<tr${extra}>${th}${`<td>${NA}</td>`.repeat(5)}</tr>`;
    if (d.peak === null) return `<tr${extra}>${th}${num(0)}${dash}${dash}${dash}${num(d.now)}</tr>`;
    return (
      `<tr${extra}>${th}${num(d.deepest)}<td>${when(d.peak)}</td><td>${when(d.trough)}</td>` +
      `<td>${d.recovered !== null ? when(d.recovered) : "Not yet"}</td>${num(d.now)}</tr>`
    );
  }

  function riskDrawdowns(f) {
    const g = f.fig;
    if (!g) {
      put("risk-dd-lede", C.esc(`There are not ${WIN_WORD[state.win]} of whole months to ${C.longMonth(months[f.e])} yet.`));
      ["risk-dd-table", "risk-dd-notes"].forEach((id) => put(id, ""));
      return;
    }
    const at = (k) => f.tw.i0 + k;
    let body =
      '<tr class="group"><th class="text" colspan="6" scope="colgroup">The total</th></tr>' +
      ddRow("Return", g.dd.r, at) + ddRow("Benchmark", g.dd.b, at) + ddRow("Net alpha", g.dd.a, at);
    if (f.held.length) {
      const from = f.cw.short ? `, from ${C.monthLabel(months[f.cw.i0])}` : "";
      body += `<tr class="group"><th class="text" colspan="6" scope="colgroup">Each asset class's net alpha${C.esc(from)}</th></tr>`;
      let prev = null;
      f.held.forEach(({ c, h }) => {
        const start = prev !== null && c.family !== prev;
        prev = c.family;
        body += ddRow(`${swatchSpan(c.family)}${C.esc(c.name)}`, h.dd.a, (k) => h.at[k], start ? ' class="family-start"' : "");
      });
    }
    put(
      "risk-dd-table",
      `<caption class="visually-hidden">Drawdowns, ${C.esc(winLead(f.tw, f.e).toLowerCase())}</caption>` +
        '<thead><tr><th class="text" scope="col">Line</th><th scope="col">Deepest fall %</th><th scope="col">High</th><th scope="col">Low</th>' +
        '<th scope="col">Made up</th><th scope="col">Below high now %</th></tr></thead>' +
        `<tbody>${body}</tbody>`
    );
    const fall = (d) => (d.peak === null ? "nothing" : `${C.fmt(-d.deepest, 2)}%`);
    const d = g.dd.a;
    put(
      "risk-dd-lede",
      C.esc(`${winLead(f.tw, f.e)}, the total's deepest fall from a high was ${fall(g.dd.r)}, against ${fall(g.dd.b)} for its benchmark. `) +
        C.esc(`Net alpha's, the total's growth against its benchmark's, was ${fall(d)}`) +
        C.esc(d.peak === null ? "." : d.recovered !== null ? `, made up by ${C.monthLabel(months[at(d.recovered)])}.` : ", not made up yet.")
    );
    put(
      "risk-dd-notes",
      "<p>A drawdown is how far a line stood below its highest point so far, at each month end. The month before the window counts as a high, so a fall is measured from the start of the window at the earliest; Start in the table means that month.</p>" +
        "<p>Net alpha's drawdown follows the total's growth over its benchmark's, compounded month by month, so it shows the worst stretch against the benchmark and how long it took to make up. " +
        "Each asset class's is measured over the months in the window it was held with a return and a benchmark.</p>"
    );
  }

  /* Scorecard: every measure for the total over each window, side by side */
  // A cell in the chosen window's column, keeping any tone the cell has.
  const chosenCell = (td) => (td.startsWith('<td class="') ? td.replace('<td class="', '<td class="is-chosen ') : td.replace("<td", '<td class="is-chosen"'));
  function monthCell(x, w) {
    if (!x || !C.isNum(x.v) || !w) return `<td>${NA}</td>`;
    const tone = toneOf(x.v, "month");
    return (
      `<td${tone ? ` class="${tone}"` : ""} title="${C.signed(x.v, 4)}">${C.signed(x.v, 2)}` +
      `<span class="sub">${C.esc(C.monthLabel(months[w.i0 + x.k]))}</span></td>`
    );
  }
  const SCORE_ROWS = [
    ["Returns, each a year"],
    ["Return %", (s) => num(s.rp)],
    ["Benchmark %", (s) => num(s.bp)],
    ["Net alpha pp", (s) => alphaCell(s.alpha, "period")],
    ["Risk, each a year"],
    ["Tracking error %", (s) => num(s.te)],
    ["Volatility %", (s) => num(s.volR)],
    ["Benchmark volatility %", (s) => num(s.volB)],
    ["Beta", (s) => betaCell(s)],
    ["Correlation with benchmark", (s) => num(s.corr)],
    ["Ratios"],
    ["Information ratio", (s) => num(s.ir)],
    ["Sharpe ratio", (s) => num(s.sharpeR)],
    ["Benchmark Sharpe ratio", (s) => num(s.sharpeB)],
    ["Consistency"],
    ["Months ahead %", (s) => num(s.hit * 100, 0)],
    ["Up capture %", (s) => num(s.up, 1)],
    ["Down capture %", (s) => num(s.down, 1)],
    ["Best month, net alpha pp", (s, w) => monthCell(s.best, w)],
    ["Worst month, net alpha pp", (s, w) => monthCell(s.worst, w)],
    ["Persistence", (s) => num(s.persistence)],
    ["Deepest fall from a high %"],
    ["Return", (s) => num(s.dd.r.deepest)],
    ["Benchmark", (s) => num(s.dd.b.deepest)],
    ["Net alpha", (s) => num(s.dd.a.deepest)],
  ];

  function riskScore(f) {
    const cols = f.score;
    const head = cols
      .map(({ key: k, w }) => {
        const sub = w ? `from ${C.monthLabel(months[w.i0])}` : "not enough months";
        return `<th scope="col"${k === state.win ? ' class="is-chosen"' : ""}>${C.esc(k === "all" ? "All" : cap(WIN_WORD[k]))}<span class="sub">${C.esc(sub)}</span></th>`;
      })
      .join("");
    const body = SCORE_ROWS.map(([label, cell]) => {
      if (!cell) return `<tr class="group"><th class="text" colspan="${cols.length + 1}" scope="colgroup">${C.esc(label)}</th></tr>`;
      const tds = cols.map(({ key: k, w, fig: s }) => {
        const td = s ? cell(s, w) : `<td>${NA}</td>`;
        return k === state.win ? chosenCell(td) : td;
      });
      return `<tr><th class="text" scope="row">${C.esc(label)}</th>${tds.join("")}</tr>`;
    }).join("");
    put(
      "risk-score-table",
      `<caption class="visually-hidden">The total's scorecard over each window to ${C.esc(C.longMonth(months[f.e]))}</caption>` +
        `<thead><tr><th class="text" scope="col">Measure</th>${head}</tr></thead><tbody>${body}</tbody>`
    );
    // Where the table scrolls sideways, as on a phone, the chosen window's column is brought in beside the measures.
    const wrap = $("risk-score-table").parentElement;
    const chosen = wrap.querySelector("thead th.is-chosen");
    if (chosen && wrap.scrollWidth > wrap.clientWidth) wrap.scrollLeft = Math.max(0, chosen.offsetLeft - wrap.querySelector("thead th").offsetWidth);
    const s = f.fig;
    let lede = `Every measure for the total over each window to ${C.longMonth(months[f.e])}, side by side. The chosen window, ${WIN_WORD[state.win]}, is shaded.`;
    if (s && C.isNum(s.sharpeR) && C.isNum(s.sharpeB))
      lede += ` ${winLead(f.tw, f.e)}, the Sharpe ratio was ${C.fmt(s.sharpeR, 2)} against the benchmark's ${C.fmt(s.sharpeB, 2)}.`;
    if (s && C.isNum(s.up) && C.isNum(s.down))
      lede += ` The total kept ${C.fmt(s.up, 0)}% of the benchmark's average gain in the months it rose, and took ${C.fmt(s.down, 0)}% of its average fall in the months it fell.`;
    put("risk-score-lede", C.esc(lede));
    put(
      "risk-score-notes",
      "<p><b>Sharpe ratio</b> is return less the bank bill return, both a year, over volatility: the return for each unit of risk. The bank bill return is the Vault's risk-free rate; provisional months carry the last official month's. " +
        "<b>Correlation</b> is how closely the total's monthly return moved with its benchmark's, and <b>beta</b> how far.</p>" +
        "<p><b>Up</b> and <b>down capture</b> compare the total's average monthly return with its benchmark's, over the months the benchmark rose and the months it fell, each compounded. " +
        "Above 100% on the way up and below 100% on the way down are both good. <b>Best</b> and <b>worst month</b> are the total's net alpha, with the month it came in. " +
        "<b>Deepest fall</b> is the largest drop from a high in the window, as under Drawdowns.</p>"
    );
  }

  /* Ties to the Vault's own risk figures */
  const TIE_SPAN = { te1: "1 year", te3: "3 years", te5: "5 years" };
  function differs(word, g) {
    if (!g) return "";
    const when = g.months === 1 ? C.monthLabel(g.from) : `${g.months} months, ${C.monthLabel(g.from)} to ${C.monthLabel(g.to)}`;
    return `${word} in ${when}, by up to ${C.fmt(g.largest, 2)}pp`;
  }
  function riskTie() {
    const T = RISK.tieout;
    if (!T || !T.rows || !T.rows.length) {
      put("risk-tie-lede", "The Vault's own risk figures were not read in this refresh, so the page's method is not tied out here.");
      ["risk-tie-table", "risk-tie-notes"].forEach((id) => put(id, ""));
      return;
    }
    const tol = T.tolerance;
    const over = T.rows.filter((r) => r.over && r.over.length);
    const differ = T.rows.filter((r) => r.inputs && (r.inputs.r || r.inputs.b));
    const odd = T.rows.filter((r) => r.periods);
    const n = T.rows.length;
    const span = `from ${C.monthLabel(T.from)} to ${C.monthLabel(T.to)}`;
    const widest = `The widest gaps were ${C.fmt(T.worst.te, 4)}pp in tracking error, ${C.fmt(T.worst.vol, 4)}pp in volatility and ${C.fmt(T.worst.ir, 4)} in information ratio.`;
    let lede =
      "The Vault publishes no risk figures for FCIM, VIF or the total, so the page works them out from the official monthly returns, with the Vault's own method. " +
      `To prove the method, it reworks the ${C.fmt(T.figures, 0)} tracking errors, volatilities and information ratios the Vault publishes for ${n} single holdings, ${span}, from the Vault's own monthly figures. `;
    lede += over.length
      ? `${n - over.length} of the ${n} holdings tie to within ${C.fmt(tol.te, 2)}; ${over.map((r) => `${r.name} (${r.part})`).join(", ")} ${over.length === 1 ? "is" : "are"} further out. ${widest}`
      : `Every one ties to within ${C.fmt(tol.te, 2)}. ${widest}`;
    put("risk-tie-lede", C.esc(lede));
    const rows = T.rows.map((r) => {
      const L1 = r.latest;
      const text = [differs("Return", r.inputs && r.inputs.r), differs("Benchmark", r.inputs && r.inputs.b)].filter(Boolean).join("; ");
      return (
        `<tr${r.over && r.over.length ? ' class="is-current"' : ""}><th class="text" scope="row">${C.esc(r.name)}<span class="sub">${C.esc(`${r.part} · ${r.entity}`)}</span></th>` +
        `${num(r.months, 0)}${num(r.figures, 0)}${num(r.worst.te, 4)}${num(r.worst.vol, 4)}${num(r.worst.ir, 4)}` +
        (L1
          ? `<td title="${C.fmt(L1.vault, 4)}">${C.fmt(L1.vault, 2)}<span class="sub">${C.esc(`${TIE_SPAN[L1.key] || ""} · ${C.monthLabel(L1.month)}`)}</span></td>${num(L1.page)}`
          : `<td>${NA}</td><td>${NA}</td>`) +
        `<td class="text wrap">${text ? C.esc(text) : '<span class="muted">–</span>'}</td></tr>`
      );
    });
    put(
      "risk-tie-table",
      '<caption class="visually-hidden">Each holding\'s risk figures from the page\'s method against the Vault\'s own</caption>' +
        '<thead><tr><th rowspan="2" class="text" scope="col">Holding</th><th rowspan="2" scope="col">Months</th><th rowspan="2" scope="col">Figures</th>' +
        '<th colspan="3" scope="colgroup" class="group-head">Widest gap to the Vault</th><th colspan="2" scope="colgroup" class="group-head">Latest tracking error %</th>' +
        '<th rowspan="2" class="text" scope="col">Where the official monthly figures differ from the risk view\'s</th></tr>' +
        '<tr><th scope="col">Tracking error pp</th><th scope="col">Volatility pp</th><th scope="col">Information ratio</th>' +
        '<th scope="col">Vault</th><th scope="col">This page</th></tr></thead>' +
        `<tbody>${rows.join("")}</tbody>`
    );
    const notes = [
      `<p>Each holding's figures are compared over 1, 3 and 5 years at every month end the Vault publishes them. An information ratio is compared only where tracking error is at least ${C.fmt(T.irFromTe, 2)}%, as below that it swings on rounding.</p>`,
    ];
    if (differ.length)
      notes.push(
        `<p>For ${differ.length} of the holdings, the Vault's risk view carries a different monthly return or benchmark from the official one in some months, as the last column shows. ` +
          "The page always uses the official figures, so for those holdings its tracking error, under This page, can differ from the Vault's. Both are worked out the same way.</p>"
      );
    if (odd.length)
      notes.push(
        `<p>${C.esc(odd.map((r) => `${r.name} (${r.part})`).join(", "))}: the Vault's own period returns behind ${odd.length === 1 ? "its" : "their"} information ratios do not compound from ${odd.length === 1 ? "its" : "their"} monthly figures in some months, so those information ratios are not compared.</p>`
      );
    notes.push("<p>The Excel workbook's Risk tie-out sheet lists every figure compared, month by month, and its Risk inputs sheet each month where the two sets of monthly figures differ.</p>");
    put("risk-tie-notes", notes.join(""));
  }

  /* The tracking error bars, drawn once their cells have a width */
  function fillRiskBars() {
    const table = $("risk-sources-table");
    const cells = table.querySelectorAll("td.bar-cell[data-te]");
    if (!cells.length || !teScale) return;
    const W = cellWidth(cells[0]);
    cells.forEach((td) => {
      const row = teRows[Number(td.dataset.te)];
      td.innerHTML = row ? G.teBar({ ...row, scale: teScale, W }) : "";
    });
    const axis = table.querySelector("td[data-te-axis]");
    if (axis) axis.innerHTML = axisSvg(teScale, W);
  }

  // The risk charts name what they can; the legends key the rest.
  const ICON = (inner, w = 14) => `<svg width="${w}" height="12" aria-hidden="true" focusable="false">${inner}</svg>`;
  function renderRiskLegends() {
    const roll = charts.riskRoll.unnamed || new Set();
    put(
      "risk-roll-legend",
      (roll.has("provisional") ? key(ZONE_BOX, "Provisional") : "") +
        `<span class="legend-note">Each line is named at its end; the chosen window's is drawn heavier. ${HINT}</span>`
    );
    put(
      "risk-sources-legend",
      key(ICON('<rect class="te-scaled te-other" x="0.75" y="1.75" width="12.5" height="8.5"/>'), "Standalone, scaled by weight") +
        key(ICON('<rect class="te-part te-other" x="0" y="3.5" width="14" height="5"/>'), "Contribution to the total") +
        '<span class="legend-note">Both in percentage points a year, on the scale at the foot. A contribution left of zero offset the rest.</span>'
    );
    const dot = (cls) => ICON(`<circle class="${cls}" cx="6" cy="6" r="4.5"/>`, 12);
    put(
      "risk-classes-legend",
      key(dot("pt pt-total"), "Total") +
        (charts.riskMap.off ? key(dot("pt te-other pt-off"), "Off the scale, drawn at its edge") : "") +
        `<span class="legend-note">Each asset class is coloured by its family. The lines from zero mark information ratios; a point above a line has a higher one. ${PICK_HINT}</span>`
    );
    const f = riskFrame();
    const gaps = ["mAlpha", "mReturn"].some((w) => f[w] && f[w].rho.some((row, p) => row.some((v, q) => q < p && !C.isNum(v))));
    put(
      "risk-corr-legend",
      key(dot("m-pos"), "Moved together") +
        key(dot("m-neg"), "Moved apart") +
        (gaps ? key(ICON('<line class="m-none" x1="3" x2="9" y1="6" y2="6"/>', 12), "Too few months in common") : "") +
        `<span class="legend-note">A dot's area is the size of the correlation; one filling its cell is a correlation of 1. ${PICK_HINT}</span>`
    );
    const dd = new Set([...(charts.ddFund.unnamed || []), ...(charts.ddAlpha.unnamed || [])]);
    put(
      "risk-dd-legend",
      key(box("dd-area") + sample("line-return"), "Return") +
        key(sample("line-benchmark"), "Benchmark") +
        key(box("dd-alpha-area") + sample("line-dd-alpha"), "Net alpha") +
        (dd.has("provisional") ? key(ZONE_BOX, "Provisional") : "") +
        `<span class="legend-note">Each line starts the window at its high. The dot marks the deepest fall, with its size. ${HINT}</span>`
    );
  }

  /* The Returns and Risk tabs. The address carries #risk, so a link or a reload opens the same tab. */
  const TABS = ["returns", "risk"];
  function showTab(tab, init = false) {
    const was = state.tab;
    TABS.forEach((t) => {
      const on = t === tab;
      const b = $(`tab-${t}`);
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      $(`panel-${t}`).hidden = !on;
    });
    state.tab = tab;
    if (init) return;
    if (tab !== was) renderAll();
    if ((location.hash === "#risk") !== (tab === "risk")) {
      try {
        history.replaceState(null, "", tab === "risk" ? "#risk" : location.pathname + location.search);
      } catch (e) {
        // A host that refuses address changes, such as a preview pane, still gets the tab; only the link is lost.
      }
    }
  }
  function bindTabs() {
    TABS.forEach((t, k) => {
      const b = $(`tab-${t}`);
      b.addEventListener("click", () => showTab(t));
      b.addEventListener("keydown", (e) => {
        const n = TABS.length;
        const to = { ArrowLeft: (k + n - 1) % n, ArrowRight: (k + 1) % n, Home: 0, End: n - 1 }[e.key];
        if (to === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        $(`tab-${TABS[to]}`).focus();
        showTab(TABS[to]);
      });
    });
    window.addEventListener("hashchange", () => showTab(location.hash === "#risk" ? "risk" : "returns"));
    $("tabs").hidden = false;
  }

  /* Print headings: what each section shows, for the printed page. */
  function renderWhen() {
    const m = C.longMonth(months[state.i]);
    const base = ` · ${m}, franking ${franked() ? "included" : "excluded"}`;
    ["statement-when", "year-when", "clients-when"].forEach((id) => put(id, C.esc(base)));
    put("attribution-when", C.esc(`${base} · ${C.PERIODS[state.attrPeriod].label}`));
    put("classes-when", C.esc(`${base} · ${C.PERIODS[state.classPeriod].label}`));
    put("ss-when", C.esc(` · ${m}`));
    const risk = ` · ${C.longMonth(months[riskEnd()])}, ${WIN_WORD[state.win]}, franking ${franked() ? "included" : "excluded"}`;
    ["risk-brief-when", "risk-sources-when", "risk-classes-when", "risk-corr-when", "risk-dd-when", "risk-score-when"].forEach((id) => put(id, C.esc(risk)));
  }

  function watchWidth() {
    let frame = 0;
    const redraw = () => {
      if ($("content").clientWidth === lastWidth) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(renderCharts);
    };
    if ("ResizeObserver" in window) new ResizeObserver(redraw).observe($("content"));
    else window.addEventListener("resize", redraw);
  }

  // Folded lists print in full; each is put back as it was afterwards.
  function printFolds() {
    window.addEventListener("beforeprint", () => {
      document.querySelectorAll("details.fold:not([open])").forEach((d) => {
        d.dataset.wasShut = "1";
        d.open = true;
      });
    });
    window.addEventListener("afterprint", () => {
      document.querySelectorAll("details.fold[data-was-shut]").forEach((d) => {
        d.open = false;
        delete d.dataset.wasShut;
      });
    });
  }

  asatLine();
  buildMonthSelect();
  bindControls();
  bindTabs();
  showTab(state.tab, true);
  $("content").hidden = false;
  $("actions").hidden = false;
  renderMethod();
  renderAll();
  watchWidth();
  printFolds();
})();
