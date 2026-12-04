/* FCIM + VIF returns dashboard. Draws the page from window.FCIM_DATA, which
   refresh_fcim_data.py builds from the BNY Data Vault. No figures live in this file. */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const C = window.FcimCalc;
  const G = window.FcimCharts;
  const DATA = window.FCIM_DATA;

  if (!C || !G || !DATA || !DATA.bases || !Array.isArray(DATA.months) || !DATA.months.length) {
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
    const sel = $("month-select");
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
    sel.innerHTML = `${out}</optgroup>`;
    sel.value = String(state.i);
    sel.addEventListener("change", () => select(Number(sel.value)));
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
    bindChart(ch);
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
      const j = indexAt(ch, e);
      const i = j == null ? null : ch.toMonth(j);
      if (i != null) select(i);
    });
    ch.fig.addEventListener("keydown", (e) => onKey(ch, e));
  }

  function onKey(ch, e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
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
    renderAll();
    if (changed) settle();
  }

  // The page's one motion moment: the statement fades back in when its figures change.
  function settle() {
    const s = $("statement-text");
    s.classList.add("settle");
    void s.offsetWidth;
    s.classList.remove("settle");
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
    $("print-button").addEventListener("click", () => window.print());
    $("csv-button").addEventListener("click", downloadCsv);
  }

  function renderAll() {
    press($("franking-control"), "data-franking", state.key);
    renderStatement();
    renderYear();
    renderAttribution();
    renderClasses();
    renderClients();
    renderStateStreet();
    renderChecks();
    renderBacktest();
    renderWhen();
    renderCharts();
  }

  let lastWidth = 0;
  function renderCharts() {
    lastWidth = $("content").clientWidth;
    Object.values(charts).forEach((ch) => {
      ch.draw();
      paint(ch);
    });
    fillWaterfall();
    fillClassBars();
    renderLegends();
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
  function renderProvisional() {
    const el = $("provisional-note");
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

  /* Print headings: what each section shows, for the printed page. */
  function renderWhen() {
    const m = C.longMonth(months[state.i]);
    const base = ` · ${m}, franking ${franked() ? "included" : "excluded"}`;
    ["statement-when", "year-when", "clients-when"].forEach((id) => put(id, C.esc(base)));
    put("attribution-when", C.esc(`${base} · ${C.PERIODS[state.attrPeriod].label}`));
    put("classes-when", C.esc(`${base} · ${C.PERIODS[state.classPeriod].label}`));
    put("ss-when", C.esc(` · ${m}`));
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
  $("content").hidden = false;
  $("actions").hidden = false;
  renderMethod();
  renderAll();
  watchWidth();
  printFolds();
})();
