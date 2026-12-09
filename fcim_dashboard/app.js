/* FCIM + VIF returns dashboard. Draws the page from window.FCIM_DATA, which
   refresh_fcim_data.py builds from the BNY Data Vault. No figures live in this file. */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const C = window.FcimCalc;
  const G = window.FcimCharts;
  const R = window.FcimRisk;
  const DATA = window.FCIM_DATA;
  const FEES = window.FcimFees;
  const PORT = window.FcimPortfolio;
  const INS = window.FcimInsights;
  const OV = window.FcimOverview;
  const MGR = window.FcimManagers;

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

  // The managers, worked out once from the refresh's manager lines; null when there are none or they cannot be read.
  const MGR_MODEL = (() => {
    if (!MGR || !DATA.managers || !DATA.bases[MGR.KEY]) return null;
    try {
      return MGR.prep(DATA);
    } catch (err) {
      console.error(err);
      return null;
    }
  })();

  /* The tabs. Overview opens first. A tab whose engine or data did not load is taken off the page. */
  const OFFERED = {
    overview: !!(OV && INS && FEES && PORT),
    insights: !!(INS && FEES && PORT),
    returns: true,
    risk: true,
    fees: !!(FEES && DATA.fees && DATA.fees.total && DATA.bases[FEES.KEY]),
    managers: !!MGR_MODEL,
    portfolio: !!PORT,
  };
  Object.keys(OFFERED).forEach((t) => {
    if (OFFERED[t]) return;
    ["tab-", "panel-"].forEach((p) => {
      const el = document.getElementById(p + t);
      if (el) el.remove();
    });
  });
  const TABS = ["overview", "insights", "returns", "risk", "fees", "managers", "portfolio"].filter((t) => OFFERED[t]);
  function hashTab() {
    const h = location.hash.slice(1);
    return TABS.includes(h) ? h : TABS[0];
  }
  const MONTH_SELECTS = ["ov-month-select", "insights-month-select", "month-select", "risk-month-select", "fees-month-select", "mgr-month-select", "port-month-select"];
  const STATEMENTS = ["ov-statement", "insights-statement", "statement-text", "risk-statement", "fees-statement", "mgr-statement", "port-statement"];

  const state = {
    key: DATA.bases["509"] ? "509" : Object.keys(DATA.bases)[0],
    i: FOCUS,
    attrPeriod: "month",
    classPeriod: "month",
    range: "60",
    rollRange: "120",
    recEnd: L,
    tab: hashTab(),
    win: "3y",
    measure: "te",
    feeWin: "3y",
    lens: PORT ? PORT.lenses(DATA)[0] : "record",
    ovPeriod: "fytd",
    // The Managers tab: its window, the whole fund or one asset class, how the rankings and the risk table group
    // managers, the league table's columns and rows, the manager looked at up close, and its chart's measure.
    mgrWin: "3y",
    mgrScope: "",
    mgrLevel: "parent",
    mgrRiskLevel: "parent",
    mgrLens: "value",
    mgrAll: false,
    mgrOpen: new Set(),
    mgrPick: null,
    mgrStory: "cum",
    // The Returns tab's look inside one asset class: the class, its period and how its rows are ordered.
    drillClass: "",
    drillPeriod: "month",
    drillOrder: "size",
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
    // Each tab has a month list; all choose the one month for the page.
    MONTH_SELECTS.forEach((id) => {
      const sel = $(id);
      if (!sel) return;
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
  // The live region reads plain words, so the readout's escaped names are turned back into text.
  const readoutText = (parts) =>
    parts
      .map((p) => String(p.text).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&"))
      .join(", ");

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
    MONTH_SELECTS.forEach((id) => {
      const s = $(id);
      if (s) s.value = String(next);
    });
    renderAll();
    if (changed) settle();
  }

  // The page's one motion moment: the statement fades back in when its figures change.
  function settle() {
    STATEMENTS.forEach((id) => {
      const s = $(id);
      if (!s) return;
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
    if ($("class-drill-period")) {
      segmented($("class-drill-period"), "data-period", (v) => {
        state.drillPeriod = v;
        renderAll();
      });
      segmented($("class-drill-order"), "data-order", (v) => {
        state.drillOrder = v;
        renderAll();
      });
      $("class-drill-select").addEventListener("change", (e) => {
        state.drillClass = e.target.value;
        renderAll();
      });
    }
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
    if ($("fee-window"))
      segmented($("fee-window"), "data-win", (v) => {
        if (v === state.feeWin) return;
        state.feeWin = v;
        renderAll();
        settle();
      });
    if ($("port-lens"))
      segmented($("port-lens"), "data-lens", (v) => {
        if (v === state.lens) return;
        state.lens = v;
        renderAll();
        settle();
      });
    if ($("ov-franking"))
      segmented($("ov-franking"), "data-franking", (v) => {
        if (!DATA.bases[v] || v === state.key) return;
        state.key = v;
        renderAll();
        settle();
      });
    if ($("ov-period"))
      segmented($("ov-period"), "data-ovperiod", (v) => {
        if (v === state.ovPeriod) return;
        state.ovPeriod = v;
        renderAll();
      });
    if ($("panel-managers")) bindManagers();
    $("print-button").addEventListener("click", () => window.print());
    $("csv-button").addEventListener("click", downloadCsv);
  }

  function renderAll() {
    press($("franking-control"), "data-franking", state.key);
    press($("risk-franking-control"), "data-franking", state.key);
    if ($("ov-franking")) press($("ov-franking"), "data-franking", state.key);
    if ($("ov-period")) press($("ov-period"), "data-ovperiod", state.ovPeriod);
    press($("risk-window"), "data-win", state.win);
    press($("risk-measure"), "data-measure", state.measure);
    // A link from the Overview can set these periods, so the buttons follow the state rather than the last click.
    press($("attribution-period"), "data-period", state.attrPeriod);
    press($("classes-period"), "data-period", state.classPeriod);
    if ($("fee-window")) press($("fee-window"), "data-win", state.feeWin);
    if ($("port-lens")) press($("port-lens"), "data-lens", state.lens);
    // Only the tab on show is drawn; the others catch up when they are opened.
    if (state.tab === "overview") {
      renderOverview();
    } else if (state.tab === "insights") {
      renderInsights();
    } else if (state.tab === "risk") {
      renderRisk();
    } else if (state.tab === "fees") {
      renderFees();
    } else if (state.tab === "managers") {
      renderManagers();
    } else if (state.tab === "portfolio") {
      renderPortfolio();
    } else {
      renderStatement();
      renderYear();
      renderAttribution();
      renderClasses();
      renderClassDrill();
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
    } else if (state.tab === "fees") {
      fillFeeBridge();
      renderFeeLegends();
    } else if (state.tab === "managers") {
      fillManagerBars();
      renderManagerLegends();
    } else if (state.tab === "portfolio") {
      renderPortLegend();
    } else if (state.tab === "returns") {
      fillWaterfall();
      fillClassBars();
      renderLegends();
    } else if (state.tab === "overview") {
      fillOverview();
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
    const late = (p.excluded || []).map((x) => C.dateLabel(x.day));
    const held =
      late.length
        ? ` ${late.join(" and ")} ${late.length === 1 ? "is" : "are"} left out: State Street's first figures for a day are often corrected the business day after, so the month runs to the latest day whose figures are near final.`
        : "";
    const out = [
      `<p><span class="prov-label">${hatchBox("bar-return")}Provisional</span>${C.esc(first + held)} ` +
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
      const canDrill = drillClasses().some((c) => c.key === cl.key);
      const label = canDrill
        ? drillLink("returns:class-drill", C.esc(cl.name), {
            set: `drillClass=${cl.key}&drillPeriod=${p in DRILL_WIN ? p : "month"}`,
            cls: "drill-name",
            tip: `See the managers and portfolios inside ${cl.name}`,
          })
        : C.esc(cl.name);
      const th = `<th class="text" scope="row"${title}>${swatchSpan(cl.family)}${label}</th>`;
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

  /* Inside an asset class: the managers and portfolios behind a class's return and its excess over benchmark, from
     the manager lines (official months, net of fees 2). */
  const DRILL_WIN = { month: "1m", fytd: "fytd", "1y": "1y", "3y": "3y" };
  const drillClasses = () =>
    MGR_MODEL ? MGR_MODEL.classes.filter((c) => c.key !== "OV" && MGR_MODEL.lines.some((l) => l.cls === c.key)) : [];
  function renderClassDrill() {
    const sec = $("class-drill");
    if (!sec) return;
    sec.hidden = !MGR_MODEL;
    if (!MGR_MODEL) return;
    const model = MGR_MODEL;
    const list = drillClasses();
    if (!list.some((c) => c.key === state.drillClass)) state.drillClass = list.length ? list[0].key : "";
    const sel = $("class-drill-select");
    const opts = list.map((c) => `<option value="${C.esc(c.key)}">${C.esc(c.name)}</option>`).join("");
    if (sel.dataset.opts !== opts) {
      sel.innerHTML = opts;
      sel.dataset.opts = opts;
    }
    sel.value = state.drillClass;
    press($("class-drill-period"), "data-period", state.drillPeriod);
    press($("class-drill-order"), "data-order", state.drillOrder);

    const e = Math.min(officialAt(state.i), model.last);
    const off = [];
    if (e !== state.i)
      off.push(
        `${C.longMonth(months[state.i])} has no official manager figures yet, so this shows ${C.longMonth(months[e])}, the latest month the manager figures reach.`
      );
    if (franked()) off.push("Manager figures are net of fees and leave out franking credits, so they tie to the asset class figures with franking excluded.");
    const offEl = $("class-drill-official");

    const w = MGR.windowOf(model, DRILL_WIN[state.drillPeriod], e);
    const x = w ? MGR.inside(model, w, state.drillClass) : null;
    const cName = (model.byKey.get(state.drillClass) || {}).name || "";
    if (!x || !x.rows.length) {
      offEl.hidden = !off.length;
      put("class-drill-official", off.length ? `<p>${C.esc(off.join(" "))}</p>` : "");
      put(
        "class-drill-lede",
        C.esc(
          !w
            ? `The manager figures start in ${C.longMonth(model.months[model.first])}, too late for this period to ${C.longMonth(months[e])}.`
            : `${cName} held no managers or portfolios over this period.`
        )
      );
      ["class-drill-table", "class-drill-notes"].forEach((id) => put(id, ""));
      return;
    }
    const span = w.n === 1 ? C.longMonth(months[w.i1]) : `${C.longMonth(months[w.i0])} to ${C.longMonth(months[w.i1])}`;
    if (w.short) off.push(`The manager figures start in ${C.longMonth(months[w.i0])}, so the financial year to date starts there.`);
    offEl.hidden = !off.length;
    put("class-drill-official", off.length ? `<p>${C.esc(off.join(" "))}</p>` : "");
    const over = w.pa ? `, over the ${w.n} months together (not a year)` : "";
    const order = { cc: (r) => -(r.cc || 0), cva: (r) => -(r.cva || 0) }[state.drillOrder];
    const rows = order ? [...x.rows].sort((a, b) => order(a) - order(b)) : x.rows;
    const tone = (v) => toneOf(v, kindOf(state.drillPeriod));
    const pcell = (v, dp = 2) => (C.isNum(v) ? `<td class="${tone(v)}" title="${C.signed(v, 4)}">${C.signed(v, dp)}</td>` : `<td>${NA}</td>`);
    const best = (k, sign) => {
      const r = [...x.rows].filter((q) => C.isNum(q[k]) && Math.sign(q[k]) === sign).sort((a, b) => sign * (b[k] - a[k]))[0];
      return r ? { name: r.name, v: C.signed(r[k], 2) } : null;
    };
    const top = (k, sign) => {
      const r = best(k, sign);
      return r ? `${r.name} (${r.v}pp)` : null;
    };
    const body = rows
      .map((r) => {
        const parent = r.parent && r.parent.short && r.parent.short !== r.name ? `<span class="muted"> · ${C.esc(r.parent.short)}</span>` : "";
        const name = OFFERED.managers
          ? drillLink("managers:mgr-drill", C.esc(r.name), { set: `mgrPick=p${r.line.parent}&mgrWin=${DRILL_WIN[state.drillPeriod]}`, cls: "drill-name" })
          : C.esc(r.name);
        const held = r.fig.partial && r.fig.n ? `<span class="muted"> · held ${r.fig.n} of ${r.fig.months} months</span>` : "";
        return (
          `<tr><th class="text" scope="row">${name}${parent}${held}</th>${num(r.wCls, 1)}${num(r.ret)}${num(r.b)}${pcell(r.rel)}` +
          `${plainSigned(r.cc)}${pcell(r.cva)}${plainSigned(r.ct)}${pcell(r.va)}</tr>`
        );
      })
      .join("");
    const o = x.own;
    const unit = "%";
    put(
      "class-drill-table",
      `<caption class="visually-hidden">Managers and portfolios in ${C.esc(cName)}, ${C.esc(span)}</caption>` +
        '<thead><tr><th class="text" scope="col">Manager or portfolio</th><th scope="col">Weight in class %</th>' +
        `<th scope="col">Return ${unit}</th><th scope="col">Own benchmark ${unit}</th><th scope="col">Against own benchmark pp</th>` +
        '<th scope="col">Contribution to class return pp</th><th scope="col">Value added to class pp</th>' +
        '<th scope="col">Contribution to total return pp</th><th scope="col">Value added to total pp</th></tr></thead>' +
        `<tbody>${body}</tbody><tfoot>` +
        `<tr class="total"><th class="text" scope="row">Sum of the lines</th>${num(x.sum.wCls, 1)}<td></td><td></td><td></td>` +
        `${plainSigned(x.sum.cc)}${pcell(x.sum.cva)}${plainSigned(x.sum.ct)}${pcell(x.sum.va)}</tr>` +
        `<tr><th class="text" scope="row">${C.esc(cName)}, against its benchmark</th><td></td>${num(o.r)}${num(o.b)}<td></td>` +
        `${plainSigned(o.r)}${pcell(o.ex)}${plainSigned(o.ct)}<td></td></tr></tfoot>`
    );
    const lead = [top("cc", 1) && `most return came from ${top("cc", 1)}`, top("cc", -1) && `the largest drag from ${top("cc", -1)}`].filter(Boolean);
    const rel = [top("cva", 1) && `${top("cva", 1)} added most`, top("cva", -1) && `${top("cva", -1)} cost most`].filter(Boolean);
    put(
      "class-drill-lede",
      C.esc(
        `${cName}, ${span}${over}: ${C.isNum(o.r) ? `${C.fmt(o.r, 2)}% against ${C.isNum(o.b) ? `${C.fmt(o.b, 2)}%` : "no benchmark"}` : "no return"}. ` +
          (lead.length ? `${cap(lead.join("; "))}. ` : "") +
          (rel.length ? `Against the class benchmark, ${rel.join(" and ")}.` : "")
      )
    );
    const gap = C.isNum(o.ex) ? o.ex - x.sum.cva : null;
    put(
      "class-drill-notes",
      "<p>Each row is a manager's mandate or fund, a VFMC portfolio, or an implementation line such as futures overlays or flows and timing, as the Managers tab sets them out. " +
        "Contribution to class return is each line's share of the class's return: its weight in the class times its return, linked month by month, so the lines add up to the class return. " +
        "Value added to class is the contribution less what the line's money would have earned at the class benchmark, so the lines add up to the class's excess over its benchmark; it counts both the manager's skill against its own benchmark and any gap between that benchmark and the class's. " +
        "Contribution and value added to the total are the same in percentage points of the whole fund's return.</p>" +
        `<p>Weight in class is at the start of ${C.esc(C.longMonth(months[w.i1]))}. Return and own benchmark are each line's own over the months it was held${w.pa ? ", compounded over the whole period" : ""}; against own benchmark counts only months with both.` +
        (C.isNum(gap) && Math.abs(gap) >= 0.005
          ? ` Value added sums to ${C.signed(x.sum.cva, 2)}pp against the class's ${C.signed(o.ex, 2)}pp excess; the ${C.fmt(Math.abs(gap), 2)}pp gap is compounding across months.`
          : "") +
        " Figures come from the official month-end data, net of fees 2.</p>"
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

  /* ---------- Insights, fees and the asset mix ---------- */

  // The last month to i with official figures. Fees, the asset mix and the decisions rest on these, not on estimates.
  function officialAt(i) {
    let e = Math.min(i, L);
    while (e > 0 && isProv(e)) e--;
    return e;
  }
  // Over a provisional month, a note that this part of the page stays on the latest official month.
  function officialNote(id, e, what) {
    const on = !!provOf(state.i) && e !== state.i;
    $(id).hidden = !on;
    put(
      id,
      on
        ? `<p><span class="prov-label">${hatchBox("bar-return")}Provisional</span>${C.esc(
            `${C.longMonth(months[state.i])} has only estimated figures so far, so ${what} ${C.longMonth(months[e])}, the latest month with official figures.`
          )}</p>`
        : ""
    );
  }
  const TAB_NAME = { overview: "Overview", insights: "Insights", returns: "Returns", risk: "Risk", fees: "Fees", managers: "Managers", portfolio: "Portfolio" };
  const tabLink = (tab, html) => (TABS.includes(tab) && tab !== state.tab ? `<a href="#${tab}">${html}</a>` : html);
  const unitOf = (unit) => (!unit ? "" : /^(pp|%)/.test(unit) ? unit : ` ${unit}`);
  // Engine text comes as a string or as parts, whose figures are drawn as figures.
  const say = (x) => (Array.isArray(x) ? INS.html(x) : C.esc(String(x == null ? "" : x)));
  const signedCell = (v, dp = 1, tone = "") =>
    C.isNum(v) ? `<td${tone ? ` class="${tone}"` : ""} title="${C.signed(v, 3)}">${C.signed(v, dp)}</td>` : `<td>${NA}</td>`;
  const moneyCell = (v, tone = "", fmt = C.money) => (C.isNum(v) ? `<td${tone ? ` class="${tone}"` : ""}>${C.esc(fmt(v))}</td>` : `<td>${NA}</td>`);
  // Dollars in millions down a column, so a small figure reads $0.8m beside $12.4m rather than $812,345.
  const millions = (v) => (C.isNum(v) && v !== 0 && Math.abs(v) < 1e6 ? `${v < 0 ? C.MINUS : ""}$${C.fmt(Math.abs(v) / 1e6, 1)}m` : C.money(v));
  // Dollars in millions at any size, so the Overview's figures share one unit: $1,250.0m rather than $1.3bn.
  const allMillions = (v) => {
    if (!C.isNum(v)) return "n/a";
    const r = C.fixed(v / 1e6, 1);
    return `${r < 0 ? C.MINUS : ""}$${C.fmt(Math.abs(r), 1)}m`;
  };
  // Dollars toned by their own sign carry it, as net alpha in points does.
  const signedMoney = (v, fmt = C.money) => (C.isNum(v) && v > 0 ? "+" : "") + fmt(v);
  const share0 = (v) => (C.isNum(v) ? `${C.fmt(v * 100, 0)}%` : "n/a");
  const signTone = (v) => (!C.isNum(v) ? "" : v > 0 ? "ahead" : v < 0 ? "behind" : "");

  // The optimiser's plans, one for each basis, official month and lens. Each takes a moment, so it is worked out after
  // the page has drawn, and the page draws again once it is in. A plan that cannot be made is kept as null.
  const planCache = new Map();
  const planning = new Set();
  const planKey = (key, e, lens) => `${key}|${e}|${lens}`;
  function makePlan(key, e, lens) {
    try {
      const inp = PORT.build(DATA, key, e, lens);
      return inp ? { inp, plan: PORT.plan(inp), curves: null } : null;
    } catch (err) {
      console.error(err);
      return null;
    }
  }
  // The cached plan for month e and a lens: undefined while it is being worked out.
  function planned(e, lens) {
    const k = planKey(state.key, e, lens);
    return planCache.has(k) ? planCache.get(k) : undefined;
  }
  // Starts any plan still to work out for month e; true once every lens's is in.
  function whenPlanned(e) {
    const key = state.key;
    const missing = PORT.lenses(DATA).filter((lens) => !planCache.has(planKey(key, e, lens)));
    missing.forEach((lens) => {
      const k = planKey(key, e, lens);
      if (planning.has(k)) return;
      planning.add(k);
      requestAnimationFrame(() =>
        setTimeout(() => {
          planCache.set(k, makePlan(key, e, lens));
          planning.delete(k);
          if (state.tab === "insights" || state.tab === "portfolio" || state.tab === "overview") renderAll();
        }, 0)
      );
    });
    return !missing.length;
  }
  // The frontiers within this review's limits and within the ranges alone, worked out once for each plan.
  function curvesOf(entry) {
    if (!entry.curves) {
      const { e, bound, free } = entry.inp;
      try {
        entry.curves = { bound: PORT.frontier(e, bound.lo, bound.hi), free: PORT.frontier(e, free.lo, free.hi) };
      } catch (err) {
        console.error(err);
        entry.curves = { bound: [], free: [] };
      }
    }
    return entry.curves;
  }

  /* The front page: where we stand, the decisions to weigh, what each tab says and each asset class on one line. */
  let insightsMemo = null;
  function insightsAt() {
    const e = officialAt(state.i);
    const ready = whenPlanned(e);
    const lenses = PORT.lenses(DATA);
    const first = planned(e, lenses[0]);
    const memo = `${state.key}|${state.i}|${ready}|${first === undefined ? "u" : first ? "y" : "n"}`;
    if (insightsMemo && insightsMemo.memo === memo) return insightsMemo.out;
    const got = {};
    lenses.forEach((lens) => {
      const entry = planned(e, lens);
      if (entry) got[lens] = entry.plan;
    });
    const input = first === undefined ? undefined : first ? first.inp : null;
    let out = null;
    try {
      out = INS.build(DATA, state.key, state.i, { plans: ready ? got : null, input });
    } catch (err) {
      console.error(err);
    }
    insightsMemo = { memo, out };
    return out;
  }

  const COUNT_WORD = ["No decisions", "One decision", "Two decisions", "Three decisions"];
  function decisionHtml(d, k) {
    const hold = d.theme === "hold";
    const m = d.dollars || {};
    const facts = [];
    if (!hold && C.isNum(m.low) && C.isNum(m.high)) facts.push(`80% range ${C.money(m.low)} to ${C.money(m.high)} a year`);
    if (C.isNum(d.confidence)) facts.push(`${C.fmt(d.confidence * 100, 0)}% chance it adds value`);
    if (!hold && d.grade) facts.push(`Evidence: ${d.grade.word.toLowerCase()}`);
    const f = d.feasibility || {};
    const when = [f.how && f.how !== "No change" ? f.how : "", f.who ? `decided by ${f.who}` : ""].filter(Boolean);
    const worth = hold
      ? '<p class="worth">No change</p>'
      : `<p class="worth${C.isNum(m.mid) && m.mid > 0 ? " ahead" : ""}">${C.esc(signedMoney(m.mid))}<span> a year, expected</span></p>`;
    return (
      `<article class="finding decision"><div><p class="rank">${k + 1}</p><h3>${say(d.title)}</h3>${worth}` +
      (facts.length ? `<p class="facts">${C.esc(facts.join(" · "))}</p>` : "") +
      (when.length ? `<p class="facts">${C.esc(cap(when.join(", ")))}</p>` : "") +
      `</div><div class="body"><p class="action">${say(d.action)}</p>` +
      ((d.why || []).length ? `<ul class="why">${d.why.map((p) => `<li>${say(p)}</li>`).join("")}</ul>` : "") +
      (f.constraint ? `<p><b>Constraint:</b> ${say(f.constraint)}</p>` : "") +
      (d.change ? `<p><b>What would change the call:</b> ${say(d.change)}</p>` : "") +
      (TABS.includes(d.tab) ? `<p class="see">${tabLink(d.tab, `See the evidence on the ${TAB_NAME[d.tab]} tab`)}</p>` : "") +
      "</div></article>"
    );
  }

  function renderInsights() {
    renderProvisional("insights-provisional-note");
    const v = insightsAt();
    const blank = ["insights-kpis", "insights-basis-line", "decisions-lede", "decisions-list", "decisions-notes",
      "insights-findings-lede", "insights-list", "insights-score-lede", "insights-score-table", "insights-score-notes"];
    if (!v) {
      put("insights-statement", "<p>The insights could not be worked out for this month. The other tabs still show its figures.</p>");
      blank.forEach((id) => put(id, ""));
      put("decisions-count", COUNT_WORD[0]);
      return;
    }
    const em = C.longMonth(v.official);
    const kp = {};
    v.kpis.forEach((x) => (kp[x.key] = x));
    const fig = (x) => figSpan(`${x.text}${unitOf(x.unit)}`, x.tone);
    const paras = [];
    if (kp.fytd || kp["3y"]) {
      const bits = [];
      if (kp.fytd) bits.push(`${C.esc("Net alpha is ")}${fig(kp.fytd)}${C.esc(" this financial year")}`);
      if (kp["3y"]) bits.push(`${C.esc(kp.fytd ? " and " : "Net alpha is ")}${fig(kp["3y"])}${C.esc(" over 3 years")}`);
      if (v.month !== v.official) bits.push(C.esc(`, on provisional figures for ${C.longMonth(v.month)}`));
      paras.push(`${bits.join("")}.`);
    }
    if (kp.value) {
      // The word says which way, so the figure needs no sign.
      const added = kp.value.value;
      paras.push(
        C.esc(`After fees, active management ${added < 0 ? "cost" : "added"} `) + figSpan(`${C.money(Math.abs(added))} a year`, kp.value.tone) +
          C.esc(` over the 3 years to ${em}`) +
          (kp.fees ? C.esc(", on fees of ") + figSpan(`${kp.fees.text}${unitOf(kp.fees.unit)}`) : "") + "."
      );
    }
    const shown = v.decisions.slice(0, 3);
    const gains = shown.filter((d) => d.theme !== "hold" && C.isNum(d.dollars.mid) && d.dollars.mid > 0);
    if (gains.length) {
      const sum = gains.reduce((s, d) => s + d.dollars.mid, 0);
      const g = gains.length;
      const lead =
        g === shown.length
          ? g === 1 ? "The decision below is" : `The ${g} decisions below are`
          : `${COUNT_WORD[g].split(" ")[0]} of the decisions below ${g === 1 ? "is" : "are"}`;
      paras.push(
        C.esc(`${lead} worth an expected `) + figSpan(`${C.money(sum)} a year`, "ahead") + C.esc(g === 1 ? "." : " between them.")
      );
    } else if (!v.pending) paras.push(C.esc("No change below is yet worth its cost; the decisions say what would change that."));
    put("insights-statement", paras.map((h) => `<p>${h}</p>`).join(""));
    put(
      "insights-kpis",
      `<caption class="visually-hidden">Where FCIM + VIF stands, ${C.esc(C.longMonth(v.month))}</caption>` +
        '<thead><tr><th class="text" scope="col">Measure</th><th scope="col">Figure</th></tr></thead><tbody>' +
        v.kpis
          .map(
            (x) =>
              `<tr><th class="text" scope="row">${tabLink(x.tab, C.esc(x.label))}<span class="sub">${C.esc(x.note || "")}</span></th>` +
              `<td${x.tone ? ` class="${x.tone}"` : ""}>${C.esc(`${x.text}${unitOf(x.unit)}`)}${x.provisional ? mark("p") : ""}</td></tr>`
          )
          .join("") +
        "</tbody>"
    );
    put(
      "insights-basis-line",
      C.esc(
        [franked() ? "Net of fees, ESS franking credits included; fee figures exclude them, as on the Fees tab" : "Net of fees, ESS franking credits excluded",
          `fees, risk and decisions to ${em}`].join(" · ")
      )
    );
    const n = Math.min(v.decisions.length, 3);
    put("decisions-count", COUNT_WORD[n]);
    put(
      "decisions-lede",
      n
        ? C.esc(
            `The ${n === 1 ? "decision" : `${n} decisions`} with the most value for FCIM + VIF, each weighed by the chance it adds value and how soon ` +
              `it can be done within the IRMP. They rest on the official figures to ${em}.`
          )
        : C.esc(`No decision clears the bar on the official figures to ${em}.`)
    );
    put(
      "decisions-list",
      v.decisions.slice(0, 3).map(decisionHtml).join("") +
        (v.pending ? '<p class="muted pending">Working out the asset mix, which may add a decision…</p>' : "")
    );
    put(
      "decisions-notes",
      `<p><b>How decisions are chosen.</b> Each candidate is valued in expected dollars a year, then weighed by the chance it adds value and how quickly it can be done. A move needs at least a ${C.fmt(INS.SURE * 100, 0)}% chance, ${INS.LEAST} months of record and the two halves of that record to agree, and must be worth at least ${C.fmt(INS.MATERIAL * 100, 1)} basis points of the fund a year. Only the best decision on each theme is shown.</p>` +
        "<p><b>What they leave out.</b> They are prompts for the investment committee, not instructions: each rests on past returns and the IRMP's assumptions, and none counts transition costs, tax or the time a manager search takes.</p>" +
        "<p><b>Basis.</b> This page follows the franking choice on the Returns and Risk tabs, except its fee figures (fees, alpha before fees, times covered and fee verdicts). Those are on Net of fees 2, without ESS franking credits, as on the Fees tab, since fees are paid on that basis.</p>"
    );
    put(
      "insights-findings-lede",
      C.esc("Up to two findings from each tab, in the order the tabs tell the story. Each names the tab with the detail.")
    );
    put(
      "insights-list",
      v.insights
        .map((x) => `<li><span class="insight-tab">${tabLink(x.tab, TAB_NAME[x.tab] || cap(x.tab))}</span><p>${say(x.parts)}</p></li>`)
        .join("")
    );
    put(
      "insights-score-lede",
      C.esc(`Each asset class's weight, record, fee and share of active risk to ${em}, with the move the suggested asset mix makes.`)
    );
    const rows = v.scorecard
      .map((r) => {
        const fee = r.verdict ? `<td class="text${r.verdict.tone ? ` ${r.verdict.tone}` : ""}">${C.esc(r.verdict.word)}</td>` : `<td>${NA}</td>`;
        let move = `<td>${NA}</td>`;
        if (!v.pending && r.move) {
          const mv = r.move;
          move = mv.dir === 0 ? '<td class="text">Hold</td>'
            : `<td class="text${mv.sure ? "" : " muted"}" title="${C.esc(`${share0(mv.agree)} of resamples agree`)}">${C.signed(mv.delta, 1)}pp${mv.sure ? "" : ", unsure"}</td>`;
        }
        return (
          `<tr><th class="text" scope="row">${swatchSpan(r.family)}${C.esc(r.name)}` +
          (r.plus ? '<span class="sub">Target benchmark</span>' : "") + "</th>" +
          num(r.w, 1) + signedCell(r.active, 1) + alphaCell(r.fytd, "period") + alphaCell(r.y3, "period") + num(r.fee, 2) + fee +
          num(C.isNum(r.teShare) ? r.teShare * 100 : null, 0) + moneyCell(r.added, signTone(r.added), signedMoney) +
          `<td class="text">${C.esc(r.grade ? r.grade.word : "")}</td>${move}</tr>`
        );
      })
      .join("");
    put(
      "insights-score-table",
      `<caption class="visually-hidden">Each asset class on one line, ${C.esc(em)}</caption>` +
        '<thead><tr><th class="text" scope="col">Asset class</th><th scope="col">Weight %</th><th scope="col">vs SAA pp</th>' +
        '<th scope="col">FYTD net alpha pp</th><th scope="col">3 year net alpha pp a year</th><th scope="col">Fee pp a year</th>' +
        '<th class="text" scope="col">Fee verdict</th><th scope="col">Share of active risk %</th><th scope="col">Value added a year</th>' +
        '<th class="text" scope="col">Evidence, whole record</th><th class="text" scope="col">Suggested move</th></tr></thead>' +
        `<tbody>${rows}</tbody>`
    );
    const since = DATA.attributionFrom ? ` since ${C.longMonth(DATA.attributionFrom)}, or since the class was first held` : "";
    put(
      "insights-score-notes",
      "<p><b>vs SAA</b> is the weight less the strategic weight. <b>Fee</b> and <b>fee verdict</b> are as on the Fees tab over 3 years, on Net of fees 2: " +
        "the verdict weighs alpha before fees against the fee, and takes a colour only when its own evidence is moderate or strong. " +
        "<b>Share of active risk</b> is the class's share of the fund's tracking error over 3 years; a class that offsets the rest can take a negative share. " +
        "<b>Value added</b> is the class's contribution to the fund's net alpha, in dollars a year over 3 years.</p>" +
        `<p><b>Evidence, whole record</b> grades how far net alpha stands from zero in standard errors over the whole record${C.esc(since)}: ` +
        'strong at 3 or more, moderate at 2, weak at 1 and "not yet" below 1. ' +
        `<b>Suggested move</b> is the change the suggested asset mix makes at this review, in points of the fund; "unsure" when fewer than ${C.fmt(PORT.AGREE * 100, 0)}% of resamples move the same way. ` +
        "A <b>target benchmark</b>, such as inflation or cash plus a margin, measures the class against a goal rather than its market, so part of its alpha is the market's.</p>"
    );
  }

  /* ---------- Fees: what FCIM + VIF pays, and whether alpha before fees has paid for it ---------- */

  // Fees are measured on Net of fees 2, without ESS franking credits, the basis they are charged on.
  const FEE_KEY = FEES ? FEES.KEY : "505";
  const FEE_WIN = { fytd: "Financial year to date", "1y": "1 year", "3y": "3 years", all: "All months" };
  const FEE_FROM = OFFERED.fees ? indexOf(DATA.fees.from) || 0 : 0;
  const feeCache = new Map();
  // The window to the latest official month, and every class's fee figures over it.
  function feeFrame(win = state.feeWin) {
    const e = officialAt(state.i);
    const k = `${e}|${win}`;
    if (!feeCache.has(k)) {
      let w = null;
      let tab = null;
      try {
        w = FEES.windowOf(win, months, e, FEE_FROM);
        tab = w ? FEES.table(DATA.bases[FEE_KEY], DATA.fees, w) : null;
      } catch (err) {
        console.error(err);
      }
      feeCache.set(k, { e, win, w, tab });
    }
    return feeCache.get(k);
  }
  // "Over the 3 years to October 2026", and the like.
  function windowWords(w, win = w.key) {
    const to = C.longMonth(months[w.i1]);
    if (win === "fytd") return w.short ? `From ${C.longMonth(months[w.i0])}, when fee figures start, to ${to}` : `Over the financial year to ${to}`;
    if (win === "1y") return `Over the year to ${to}`;
    if (win === "3y") return `Over the 3 years to ${to}`;
    return `From ${C.longMonth(months[w.i0])} to ${to}`;
  }
  const uncap = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  const feeYear = (v) => (C.isNum(v) ? `${C.money(v)} a year` : "n/a");
  // How many times alpha before fees covered the fee, in words.
  function coverWords(t) {
    if (!C.isNum(t.gross) || t.gross <= 0) return "so it did not cover the fees";
    if (!C.isNum(t.cover)) return "";
    return t.cover >= 1 ? `${C.fmt(t.cover, 1)} times the fees` : `${C.fmt(t.cover * 100, 0)}% of the fees`;
  }
  // Times covered means nothing once alpha before fees is nil or negative.
  const coverCell = (x) =>
    C.isNum(x.gross) && x.gross > 0 ? num(x.cover, 1) : `<td title="Alpha before fees did not cover any of the fee">${NA}</td>`;
  function verdictWords(t) {
    const v = t.verdict;
    if (v.key === "early") return `too early to tell, with ${t.n} of the ${FEES.FULL} months a verdict needs`;
    if (v.key === "cheap") return `low cost, at under ${C.fmt(FEES.CHEAP, 2)}% a year`;
    const g = v.grade && v.grade.key !== "none" ? `${v.grade.word.toLowerCase()} evidence` : "evidence not yet clear";
    return `${v.word.toLowerCase()}, ${g}`;
  }

  let feeRows = [];
  let feeScale = null;
  function renderFees() {
    const f = feeFrame();
    officialNote("fees-provisional-note", f.e, "fees are measured to");
    const em = C.longMonth(months[f.e]);
    const t = f.tab && f.tab.total;
    const ids = ["fees-windows-table", "fees-basis-line", "fees-classes-lede", "fees-classes-table", "fees-classes-notes",
      "fees-bridge-lede", "fees-bridge-table", "fees-bridge-notes"];
    put(
      "fees-brief-notes",
      "<p><b>Fees</b> are the return before fees less the Net of fees 2 return: the fees charged to each portfolio, such as base and performance fees on mandates. " +
        "Fees taken inside a pooled fund's unit price are already in its return before fees, so they are not seen here, and its alpha before fees is understated by the same amount.</p>" +
        "<p><b>Alpha before fees</b> is the return before fees less the benchmark before any fee allowance. Some benchmarks are lowered by an expected fee; adding that " +
        "<b>benchmark fee allowance</b> back compares like with like, so net alpha is alpha before fees, less fees, plus the allowance.</p>" +
        `<p><b>Dollars</b> are each month's figure times the value at the start of the month, added up and divided by the years in the window. Fee figures start in ${C.esc(C.longMonth(DATA.fees.from))}` +
        (DATA.fees.from < "2023-07" ? "; before July 2023 the total's fee covers FCIM only" : "") +
        ". Figures for a window shorter than a year are annualised.</p>"
    );
    if (!t || t.n < 2) {
      feeRows = [];
      feeScale = null;
      put(
        "fees-statement",
        `<p>${C.esc(`There are not yet enough months of fee figures for this window to ${em}. Fee figures start in ${C.longMonth(DATA.fees.from)}; try a longer window or a later month.`)}</p>`
      );
      ids.forEach((id) => put(id, ""));
      put("fees-windows-table", feeWindowsTable());
      return;
    }
    const words = windowWords(f.w);
    const cover = coverWords(t);
    put(
      "fees-statement",
      `<p>${C.esc(`${words}, FCIM + VIF paid `)}${figSpan(feeYear(t.perYear.fee))}${C.esc(" in fees, ")}${figSpan(`${C.fmt(t.fee, 2)}%`)}${C.esc(" of the fund a year.")}</p>` +
        `<p>${C.esc("Alpha before fees was ")}${figSpan(`${pp(t.gross)} a year`, toneOf(t.gross, "period"))}${C.esc(cover ? `, ${cover}. ` : ". ")}` +
        `${C.esc("After fees and the benchmark's fee allowance, net alpha was ")}${figSpan(`${pp(t.net)} a year`, toneOf(t.net, "period"))}${C.esc(`, or ${C.money(t.perYear.net)} a year.`)}</p>` +
        `<p>${C.esc("Verdict: ")}${figSpan(cap(verdictWords(t)), t.verdict.tone)}.</p>`
    );
    put("fees-windows-table", feeWindowsTable());
    put(
      "fees-basis-line",
      C.esc([`Net of fees 2, ESS franking credits excluded`, "each a year", `${t.n} months, ${C.span(months[f.w.i0], months[f.w.i1])}`].join(" · "))
    );

    // Each asset class, the biggest fee bill first.
    const rows = f.tab.rows.filter((r) => r.fig.n >= 2).sort((a, b) => b.fig.perYear.fee - a.fig.perYear.fee);
    const short = f.tab.rows.filter((r) => r.fig.n < 2);
    const judged = rows.filter((r) => r.fig.n >= FEES.FULL && r.fig.verdict.key !== "cheap");
    const earning = judged.filter((r) => r.fig.verdict.key === "earning");
    const top = rows[0];
    const lede = [];
    if (top && C.isNum(top.share))
      lede.push(`${top.name} carries the biggest fee bill, ${C.money(top.fig.perYear.fee)} a year or ${share0(top.share)} of all fees.`);
    lede.push(
      judged.length
        ? `Of the ${judged.length} classes with ${FEES.FULL} months of figures and more than a token fee, ${earning.length} earned ${earning.length === 1 ? "its" : "their"} fee with alpha before fees.`
        : `No class yet has the ${FEES.FULL} months of fee figures a verdict needs.`
    );
    put("fees-classes-lede", C.esc(lede.join(" ")));
    const feeRow = (head, x, share, cls = "") =>
      `<tr${cls ? ` class="${cls}"` : ""}>${head}${num(x.fee, 2)}${moneyCell(x.perYear.fee, "", millions)}<td>${share}</td>` +
      `${alphaCell(x.gross, "period")}${alphaCell(x.net, "period")}${coverCell(x)}` +
      `<td class="text${x.verdict.tone ? ` ${x.verdict.tone}` : ""}">${C.esc(x.verdict.word)}</td>` +
      `<td class="text">${C.esc(x.verdict.grade.word)}</td></tr>`;
    put(
      "fees-classes-table",
      `<caption class="visually-hidden">Fees and alpha by asset class, ${C.esc(uncap(words))}</caption>` +
        '<thead><tr><th class="text" scope="col">Asset class</th><th scope="col">Fee pp a year</th><th scope="col">Fees a year</th>' +
        '<th scope="col">Share of fees</th><th scope="col">Alpha before fees pp a year</th><th scope="col">Net alpha pp a year</th>' +
        '<th scope="col">Times covered</th><th class="text" scope="col">Verdict</th><th class="text" scope="col">Evidence</th></tr></thead><tbody>' +
        rows
          .map((r) =>
            feeRow(
              `<th class="text" scope="row">${swatchSpan(r.family)}${C.esc(r.name)}` +
                (r.fig.hard ? '<span class="sub">Fee over half its tracking error</span>' : "") +
                (r.fig.n < f.w.n ? `<span class="sub">${r.fig.n} months</span>` : "") +
                "</th>",
              r.fig,
              share0(r.share)
            )
          )
          .join("") +
        `</tbody><tfoot>${feeRow('<th class="text" scope="row">FCIM + VIF</th>', t, "100%", "total")}</tfoot>`
    );
    put(
      "fees-classes-notes",
      `<p><b>Times covered</b> is alpha before fees divided by the fee. <b>Verdict</b> needs ${FEES.FULL} months: "Earning its fee" when alpha before fees is at least the fee, ` +
        `"Alpha below its fee" when it is positive but smaller, "No alpha before fees" when it is zero or less, ` +
        `and "Low cost" when the fee is under ${C.fmt(FEES.CHEAP, 2)}% a year, as for index portfolios. <b>Evidence</b> grades how far alpha before fees stands from the fee, in standard errors: strong at 3, moderate at 2, weak at 1; ` +
        `a verdict takes a colour only when the evidence is moderate or strong. ` +
        `A fee over half a class's tracking error needs rare skill just to break even.</p>` +
        "<p>Each class's fee is its own; the total's fee also counts fees charged at the fund level, so the classes need not add up to it.</p>" +
        (short.length ? `<p>Too few months of fee figures in the window: ${C.esc(short.map((r) => r.name).join(", "))}.</p>` : "")
    );

    // From alpha before fees to net alpha, for the total.
    const dollars = { gross: t.perYear.gross, fee: -t.perYear.fee, allow: t.perYear.allow, total: t.perYear.net };
    feeRows = FEES.waterfall(t);
    feeScale = C.niceScale(...C.extent([0, ...feeRows.flatMap((r) => [r.start, r.end])]), 4);
    put(
      "fees-bridge-lede",
      C.esc(`${words}, alpha before fees of ${pp(t.gross)} a year became net alpha of ${pp(t.net)} a year after fees and the benchmark's fee allowance.`)
    );
    // The dollar cell takes the pp cell's tone, so a step too small to colour in pp is not coloured in dollars either.
    const step = (r, k) =>
      `<th class="text" scope="row">${C.esc(r.label)}</th>${alphaCell(r.value, "period")}${moneyCell(dollars[r.key], toneOf(r.value, "period"), (v) => signedMoney(v, millions))}<td class="bar-cell" data-fb="${k}"></td>`;
    put(
      "fees-bridge-table",
      `<caption class="visually-hidden">From alpha before fees to net alpha, ${C.esc(uncap(words))}</caption>` +
        '<thead><tr><th class="text" scope="col">Step</th><th scope="col">pp a year</th><th scope="col">$ a year</th>' +
        '<th class="bar-cell" scope="col"><span class="visually-hidden">Running total</span></th></tr></thead><tbody>' +
        feeRows.map((r, k) => (r.kind === "total" ? "" : `<tr>${step(r, k)}</tr>`)).join("") +
        "</tbody><tfoot>" +
        feeRows.map((r, k) => (r.kind === "total" ? `<tr class="total">${step(r, k)}</tr>` : "")).join("") +
        '<tr class="axis-row"><th scope="row"><span class="visually-hidden">Scale, percentage points</span></th><td></td><td></td><td class="bar-cell" data-fb-axis="1"></td></tr></tfoot>'
    );
    put(
      "fees-bridge-notes",
      "<p>Each bar starts where the one above ends, so the last bar is net alpha. The allowance is the expected fee some benchmarks already take off, " +
        "added back so fees are not counted twice.</p>"
    );
  }
  // Every window side by side, to the last official month at or before the chosen one.
  function feeWindowsTable() {
    const rows = FEES.WINDOWS.map((win) => {
      const f = feeFrame(win);
      const t = f.tab && f.tab.total;
      const ok = !!t && t.n >= 2;
      const sub = !f.w ? "not enough fee figures yet" : !ok ? "too few months" : `${t.n} months${t.n < 12 ? ", annualised" : ""}`;
      return (
        `<tr${win === state.feeWin ? ' class="is-current"' : ""}><th class="text" scope="row">${C.esc(FEE_WIN[win])}<span class="sub">${C.esc(sub)}</span></th>` +
        (ok ? num(t.fee, 2) + alphaCell(t.gross, "period") + alphaCell(t.net, "period") + coverCell(t) : `<td>${NA}</td>`.repeat(4)) +
        "</tr>"
      );
    });
    return (
      `<caption class="visually-hidden">Fees and alpha over each window to ${C.esc(C.longMonth(months[officialAt(state.i)]))}</caption>` +
      '<thead><tr><th class="text" scope="col">Window</th><th scope="col">Fee pp a year</th><th scope="col">Alpha before fees</th>' +
      `<th scope="col">Net alpha</th><th scope="col">Times covered</th></tr></thead><tbody>${rows.join("")}</tbody>`
    );
  }
  function fillFeeBridge() {
    const table = $("fees-bridge-table");
    if (!table || !feeScale) return;
    const cells = table.querySelectorAll("td.bar-cell[data-fb]");
    if (!cells.length) return;
    const W = cellWidth(cells[0]);
    cells.forEach((td) => {
      const row = feeRows[Number(td.dataset.fb)];
      td.innerHTML = row ? G.waterfallBar(row, feeScale, W) : "";
    });
    const axis = table.querySelector("td[data-fb-axis]");
    if (axis) axis.innerHTML = axisSvg(feeScale, W);
  }

  // Monthly ticks for a short window, years for a long one.
  function windowTicks(i0, i1, W) {
    const inner = W - G.M.l - G.M.r;
    if (i1 - i0 > 24) return G.yearTicks(months, i0, i1, inner);
    const slot = inner / Math.max(1, i1 - i0);
    const every = slot >= 30 ? 1 : slot >= 18 ? 2 : 3;
    const ticks = [];
    for (let j = i0; j <= i1; j++) if ((i1 - j) % every === 0) ticks.push({ j, text: C.monthName(months[j]) });
    return ticks;
  }

  const FEE_LINES = [
    { key: "gross", cls: "line-dash", dot: "dot-dash", label: "Alpha before fees", word: "alpha before fees" },
    { key: "fee", cls: "line-benchmark", dot: "dot-benchmark", label: "Fees", word: "fees" },
    { key: "net", cls: "line-return", dot: "dot-return", label: "Net alpha", labelCls: "label-return", word: "net alpha" },
  ];
  if ($("fee-cum-chart"))
    chart("feeCum", "fee-cum", {
      kind: "line",
      preview: true,
      toMonth: () => null,
      toJ() {
        const g = this.geom;
        return g ? g.i1 : null;
      },
      parts(j) {
        const out = [{ text: C.monthLabel(months[j]) + (isProv(j) ? " (provisional)" : "") }];
        FEE_LINES.forEach((l, k) => {
          const v = C.at(this.series && this.series[k], j);
          if (C.isNum(v))
            out.push(l.key === "fee" ? { text: `${l.word} ${C.money(v * 1e6)}`, tone: "" } : { text: `${l.word} ${signedMoney(v * 1e6)}`, tone: signTone(v) });
        });
        return out;
      },
      idle: () => "Not enough months of fee figures in the window",
      ends() {
        const g = this.geom;
        return g ? [g.i0, g.i1] : [0, L];
      },
      limits() {
        return this.ends();
      },
      draw() {
        const f = feeFrame();
        const t = f.tab && f.tab.total;
        if (!t || t.n < 2) {
          this.plot.innerHTML = "";
          this.geom = null;
          this.series = null;
          this.unnamed = null;
          this.readout.innerHTML = "Not enough months of fee figures in the window";
          return;
        }
        const b = DATA.bases[FEE_KEY].total;
        const cum = FEES.cumulative({ r: b.r, b: b.b, bmv: b.bmv }, DATA.fees.total, f.w.i0, f.w.i1, L + 1);
        this.series = FEE_LINES.map((l) => cum[l.key].map((v) => (C.isNum(v) ? v / 1e6 : null)));
        const i0 = Math.max(0, f.w.i0 - 1);
        const i1 = f.w.i1;
        if (this.hover != null && (this.hover < i0 || this.hover > i1)) this.hover = null;
        const vals = [0];
        this.series.forEach((s) => {
          for (let k = i0; k <= i1; k++) if (C.isNum(s[k])) vals.push(s[k]);
        });
        const scale = C.niceScale(...C.extent(vals), 5);
        const W = plotWidth(this);
        const out = G.lines({
          series: FEE_LINES.map((l, k) => ({ v: this.series[k], cls: l.cls, label: l.label, labelCls: l.labelCls || "", dot: l.dot })),
          i0, i1, W, H: chartHeight(W), scale, ticks: windowTicks(i0, i1, W), half,
          zone: provZone((j) => j, this.series[2], i0, i1),
        });
        this.plot.innerHTML = out.svg;
        this.geom = out.geom;
        this.unnamed = out.unnamed;
      },
    });

  // Places the points of a map, pinning any far outside the rest to the plot's edge.
  function fencePoints(ch, pts) {
    ch.off = false;
    if (pts.length < 5) return;
    const fx = fences(pts.map((p) => p.x));
    const fy = fences(pts.map((p) => p.y));
    pts.forEach((p) => {
      if (p.x > fx.hi || p.x < fx.lo) {
        p.edgeX = p.x > fx.hi ? 1 : -1;
        p.x = p.x > fx.hi ? fx.max : Math.max(0, fx.min);
        p.off = true;
      }
      if (p.y > fy.hi || p.y < fy.lo) {
        p.edgeY = p.y > fy.hi ? 1 : -1;
        p.y = p.y > fy.hi ? fy.max : fy.min;
        p.off = true;
      }
      if (p.off) {
        p.cls += " pt-off";
        ch.off = true;
      }
    });
  }
  // The shared parts of a chart of points to pick from.
  const PICK = {
    kind: "pick",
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
    idle() {
      return this.pts.length ? readoutHtml(this.say(0)) : "";
    },
    mark(k) {
      const ring = this.plot.querySelector(".spot-ring");
      if (!ring) return;
      const at = k == null || !this.geom ? null : this.geom.at[k];
      if (!at) {
        ring.style.display = "none";
        return;
      }
      ring.setAttribute("cx", String(at.x));
      ring.setAttribute("cy", String(at.y));
      ring.style.display = "";
    },
  };
  const mapHeight = (W) => Math.round(Math.min(420, Math.max(260, W * 0.5)));

  if ($("fee-map-chart"))
    chart("feeMap", "fee-map", {
      ...PICK,
      pts: [],
      off: false,
      say(k) {
        const p = this.pts[k];
        const x = p.fig;
        const out = [
          { text: p.name },
          { text: `fee ${C.fmt(x.fee, 2)}% a year` },
          { text: `alpha before fees ${pp(x.gross)} a year`, tone: toneOf(x.gross, "period") },
          { text: `net alpha ${pp(x.net)} a year`, tone: toneOf(x.net, "period") },
          { text: x.verdict.word.toLowerCase(), tone: x.verdict.tone },
          { text: `${x.n} months` },
        ];
        if (p.off) out.push({ text: "off the scale, drawn at its edge" });
        return out;
      },
      draw() {
        const f = feeFrame();
        const pts = [];
        if (f.tab) {
          const t = f.tab.total;
          if (t.n >= 2 && C.isNum(t.fee) && C.isNum(t.gross)) pts.push({ name: "FCIM + VIF", label: "FCIM + VIF", cls: "pt-total", fig: t });
          f.tab.rows.forEach((r) => {
            if (r.fig.n >= 12 && C.isNum(r.fig.fee) && C.isNum(r.fig.gross))
              pts.push({ name: r.name, label: shortName(r), cls: `fam-${r.family}`, fig: r.fig });
          });
        }
        pts.forEach((p) => {
          p.x = p.fig.fee;
          p.y = p.fig.gross;
        });
        this.pts = pts;
        fencePoints(this, pts);
        if (!pts.length) {
          this.plot.innerHTML = "";
          this.geom = null;
          this.readout.innerHTML = "Not enough months of fee figures in the window";
          return;
        }
        const W = plotWidth(this);
        const out = G.scatter({
          points: pts.map((p) => ({ x: p.x, y: p.y, edgeX: p.edgeX, edgeY: p.edgeY, label: p.label, cls: p.cls, se: p.fig.se })),
          W, H: mapHeight(W), half, diagonal: "Pays its fee",
          xTitle: "Fee, % a year", yTitle: "Alpha before fees, % a year",
        });
        this.plot.innerHTML = out.svg;
        this.geom = out.geom;
      },
    });

  function renderFeeLegends() {
    if (charts.feeCum) {
      put(
        "fee-cum-legend",
        key(sample("line-dash"), "Alpha before fees") + key(sample("line-benchmark"), "Fees") + key(sample("line-return"), "Net alpha") +
          (charts.feeCum.unnamed && charts.feeCum.unnamed.has("provisional") ? key(ZONE_BOX, "Provisional") : "") +
          `<span class="legend-note">Running totals in $m from the start of the window. ${HINT}</span>`
      );
    }
    if (charts.feeMap) {
      const pin = (cls) => ICON(`<circle class="${cls}" cx="6" cy="6" r="4.5"/>`, 12);
      put(
        "fees-classes-legend",
        key(pin("pt pt-total"), "FCIM + VIF") +
          (charts.feeMap.off ? key(pin("pt te-other pt-off"), "Off the scale, drawn at its edge") : "") +
          key(ICON('<path class="whisker" d="M6 1V11M3 1H9M3 11H9"/>', 12), "One standard error either side") +
          `<span class="legend-note">Above the diagonal, alpha before fees has more than paid the fee. Classes with 12 months or more. ${PICK_HINT}</span>`
      );
    }
  }

  /* ---------- Managers: who added the alpha, at what risk, and for what fee ---------- */

  const MGR_WIN = { "1m": "Month", fytd: "Financial year to date", "1y": "1 year", "3y": "3 years", "5y": "5 years", all: "All months" };
  const MGR_SECTIONS = ["brief", "bridge", "classes", "rank", "risk", "league", "fees", "layers", "drill"];
  const MGR_KINDS = { external: "External managers", internal: "VFMC strategies", structure: "Implementation and timing" };
  const MGR_KIND_WORD = { external: "External manager", internal: "VFMC strategy", structure: "Implementation" };
  const mgrCache = new Map();
  const mgrMatrices = new Map();
  const mgrBars = {};

  // The window, its table of managers and the month it ends, for the chosen month, window and asset class. Manager
  // figures are measured to the latest official month, so a provisional month reads the one before it.
  function mgrFrame(win = state.mgrWin, scope = state.mgrScope) {
    const e = officialAt(state.i);
    const id = `${e}|${win}|${scope}`;
    if (!mgrCache.has(id)) {
      let w = null;
      let tab = null;
      try {
        w = MGR.windowOf(MGR_MODEL, win, e);
        tab = w ? MGR.table(MGR_MODEL, w, scope || null) : null;
      } catch (err) {
        console.error(err);
        w = null;
        tab = null;
      }
      mgrCache.set(id, { e, win, scope, w, tab });
    }
    return mgrCache.get(id);
  }

  const mgrPer = (w) => (w && w.pa ? " a year" : "");
  const mgrTone = (w) => (w && w.n > 1 ? "period" : "month");
  const mgrList = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
  const mgrClip = (s, n = 22) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
  // A window as words that follow a verb: "in October 2026", "over the 3 years to October 2026".
  function mgrSpan(w) {
    if (!w) return "";
    const to = C.longMonth(months[w.i1]);
    if (w.key === "1m") return `in ${to}`;
    if (w.short) return `from ${C.longMonth(months[w.i0])}, when manager figures start, to ${to}`;
    if (w.key === "fytd") return `over the financial year to ${to}`;
    if (w.key === "1y") return `over the year to ${to}`;
    if (w.key === "3y" || w.key === "5y") return `over the ${w.key.charAt(0)} years to ${to}`;
    return `from ${C.longMonth(months[w.i0])} to ${to}`;
  }
  // "added 0.42pp a year ($31.2m a year)" or "cost 0.10pp a year ($7.0m a year)", the figures marked.
  function addedWords(v, usd, w) {
    if (!C.isNum(v)) return "had no figure";
    const per = mgrPer(w);
    const money = C.isNum(usd) ? ` (${millions(Math.abs(usd))}${per})` : "";
    return `${v < 0 ? "cost" : "added"} ${figSpan(`${C.fmt(Math.abs(v), 2)}pp${per}${money}`, Math.abs(v) >= 0.005 ? signTone(v) : "")}`;
  }
  const ppFig = (v, w) => (C.isNum(v) ? figSpan(pp(v) + mgrPer(w), toneOf(v, mgrTone(w))) : "n/a");

  // Value added in percentage points, toned when it is more than rounding; dollars the same way.
  const vaCell = (v, dp = 2) => signedCell(v, dp, C.isNum(v) && Math.abs(v) >= 0.005 ? signTone(v) : "");
  const usdCell = (v) => moneyCell(v, C.isNum(v) && Math.abs(v) >= 5e4 ? signTone(v) : "", (x) => signedMoney(x, millions));
  const pctCell = (v, dp = 1) => (C.isNum(v) ? `<td title="${C.fmt(v, 3)}">${C.fmt(v, dp)}%</td>` : `<td>${NA}</td>`);
  const mgrWordCell = (x, title = "") =>
    x ? `<td class="text${x.tone ? ` ${x.tone}` : ""}"${title ? ` title="${C.esc(title)}"` : ""}>${C.esc(x.word)}</td>` : `<td>${NA}</td>`;
  // A manager's whole record: its verdict, with the evidence behind it on hover.
  const verdictCell = (rec) => {
    if (!rec || !rec.verdict) return `<td>${NA}</td>`;
    const t = C.isNum(rec.tNet) ? `, ${C.fmt(rec.tNet, 1)} standard errors from zero` : "";
    const net = C.isNum(rec.net) ? `${C.signed(rec.net, 2)}pp a year against its own benchmark over ${rec.n} months${t}` : "";
    return mgrWordCell(rec.verdict, net);
  };
  const CHEVRON = ICON(
    '<path d="M4.5 2.5 8.5 6l-4 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
    12
  );

  // The parent manager a row belongs to, as the key the manager page opens on.
  const mgrPickKey = (row) => `p${MGR_MODEL.lines[row.ids[0]].parent}`;
  const pickButton = (row, text = row.name) =>
    `<button type="button" class="link-button" data-pick="${C.esc(mgrPickKey(row))}">${C.esc(text)}</button>`;
  const mgrClassOf = (row) => row.cls || [...(row.classes || [])][0] || null;
  // What a row is, under its name: its kind and asset class, and how long it held money where that is not the
  // whole window.
  function mgrSub(row) {
    const ks = row.cls ? [row.cls] : [...(row.classes || [])];
    const where = ks.length === 1 ? shortName(MGR_MODEL.byKey.get(ks[0])) : `${ks.length} asset classes`;
    const held = row.fig && row.fig.partial && row.fig.n ? ` · held ${row.fig.n} of ${row.fig.months} months` : "";
    return `${MGR_KIND_WORD[row.pkind] || "Manager"} · ${where}${held}`;
  }
  // Every one of a row's asset classes has an absolute benchmark, so its managers are measured against the class's.
  const mgrAbs = (row) => {
    const ks = row.cls ? [row.cls] : [...(row.classes || [])];
    return ks.length > 0 && ks.every((k) => MGR.ABSOLUTE.has(k));
  };
  // Why a class's value added within it is not split over a window.
  const mgrHeld = (c) => (c.part ? `Held ${c.held} of ${c.n} months` : "Too small to split");
  const mgrHeldWords = (c) =>
    c.part
      ? `held money in only ${c.held} of the ${c.n} months`
      : `was at least ${C.fmt(MGR.THIN, 2)}% of the fund in only ${c.big} of the ${c.n} months`;
  // A list of clauses that carry commas of their own: "a; b; and c".
  const mgrSemi = (a) => (a.length < 3 ? a.join(a.length === 2 ? "; and " : "") : `${a.slice(0, -1).join("; ")}; and ${a[a.length - 1]}`);
  // What external managers, VFMC's own strategies and implementation each give of a tracking error, as words.
  function mgrRiskShares(rs) {
    const bits = [
      [rs.external, "external managers"],
      [rs.internal, "VFMC's own strategies"],
      [rs.structure, "implementation and timing"],
    ]
      .filter(([v]) => C.isNum(v) && Math.abs(v / rs.te) >= 0.005)
      .map(([v, who]) => `${who} ${v >= 0 ? "gave" : "offset"} ${figSpan(share0(Math.abs(v) / rs.te))}`);
    return bits.length ? mgrList(bits) : "the managers gave almost none of it";
  }
  const mgrLineSub = (row) => {
    const k = mgrClassOf(row);
    return `${row.parent.name}${k ? ` · ${shortName(MGR_MODEL.byKey.get(k))}` : ""}`;
  };
  // A row's full name: a parent's class row reads as the parent in that class.
  const mgrFull = (row) => (row.level === "class" ? `${row.parent.name}, ${shortName(MGR_MODEL.byKey.get(row.cls))}` : row.name);
  const mgrLabel = (row) => (row.level === "class" ? row.parent.short || row.parent.name : row.short || row.name);

  /* The brief: where the value came from, how many managers beat their benchmarks, and where the risk sits. */
  function mgrBrief(f) {
    const M = MGR_MODEL;
    const w = f.w;
    const out = [];
    const signedFig = (v) => figSpan(pp(v), toneOf(v, mgrTone(w)));
    if (!f.scope) {
      const b = MGR.bridge(M, w);
      const G = b.groups;
      const managed = G.external.value + G.internal.value + G.structure.value;
      const rest = C.isNum(b.total) ? b.total - managed : null;
      out.push(
        `${cap(mgrSpan(w))}, external managers ${addedWords(G.external.value, G.external.usd, w)}, VFMC's own strategies ${addedWords(G.internal.value, G.internal.usd, w)} ` +
          `and implementation and timing ${addedWords(G.structure.value, G.structure.usd, w)}. Net alpha for FCIM + VIF was ${ppFig(b.total, w)}` +
          (C.isNum(rest) ? `; asset allocation and the other steps in the bridge below make up the other ${figSpan(pp(rest) + mgrPer(w))}.` : ".")
      );
      const say = (k, words) => {
        const x = b.items.find((s) => s.key === k);
        return x ? `${words} ${addedWords(x.value, null, w)}` : null;
      };
      const ext = [
        say("ext-skill", "against their own benchmarks, external managers"),
        say("ext-fit", "their own benchmarks, against the class benchmarks,"),
        say("ext-abs", "those in unlisted and other classes, measured against the class benchmark,"),
      ].filter(Boolean);
      const own = [say("overlay", "the overlay"), say("portfolios", "its portfolios")].filter(Boolean);
      const split = (ext.length > 1 ? `${cap(mgrSemi(ext))}.` : "") + (own.length > 1 ? ` Of VFMC's own strategies, ${mgrList(own)}.` : "");
      if (split) out.push(split.trim());
    } else {
      const c = MGR.byClass(M, w).find((x) => x.key === f.scope);
      const name = C.esc(M.byKey.get(f.scope).name);
      if (!c) out.push(`No manager held ${name} ${mgrSpan(w)}.`);
      else {
        const toFund = c.all && C.isNum(c.all.va) ? ` Together its managers ${addedWords(c.all.va, null, w)} to the whole fund.` : "";
        if (c.thin || c.part)
          out.push(`${cap(mgrSpan(w))}, ${name} ${mgrHeldWords(c)}, so what its managers added within it is not split.${toFund}`);
        else {
          const bits = [
            ["external", "external managers"],
            ["internal", "VFMC's own strategies"],
            ["structure", "implementation and timing"],
          ]
            .filter(([k]) => c[k] && C.isNum(c[k].cva))
            .map(([k, label]) => `${label} ${addedWords(c[k].cva, c[k].usd, w)}`);
          out.push(
            `${cap(mgrSpan(w))}, within ${name} ${bits.length ? mgrList(bits) : "no manager had a figure"}, against the class's net alpha of ${ppFig(c.alpha, w)}.${toFund}`
          );
          const ex = c.external;
          if (ex && C.isNum(ex.cva) && !c.absolute && C.isNum(ex.cskill) && C.isNum(ex.cmisfit))
            out.push(
              `Of what external managers added, ${signedFig(ex.cskill)} came against their own benchmarks and ${signedFig(ex.cmisfit)} from their own ` +
                "benchmarks against the class benchmark."
            );
        }
        if (c.absolute) out.push("Its managers are measured against the class benchmark, not one of their own, so they are not judged.");
      }
    }
    const sc = MGR.scorecard(M, f.tab);
    let p2;
    if (sc.count) {
      const need = sc.need >= MGR.LEAST ? ", with at least a year of figures," : sc.need > 1 ? ", with figures for every month," : "";
      p2 =
        `${figSpan(`${sc.beat} of the ${sc.count}`, sc.beat * 2 > sc.count ? "ahead" : sc.beat * 2 < sc.count ? "behind" : "")} external managers ` +
        `measured against their own benchmarks${need} beat them after fees` +
        (C.isNum(sc.share) ? `; those that did ran ${figSpan(share0(sc.share))} of these managers' money.` : ".");
    } else p2 = "No external manager has a return against its own benchmark over this window.";
    if (sc.absolute)
      p2 += ` ${sc.absolute} ${sc.absolute === 1 ? "manager runs" : "managers run"} money only in classes measured against an absolute benchmark, so ${sc.absolute === 1 ? "is" : "are"} not counted.`;
    const rk = MGR.rank(f.tab.rows.filter((r) => r.pkind === "external"), (r) => r.fig.va, 1);
    const up = rk.up[0];
    const down = rk.down[0];
    if (up) p2 += ` The largest contributor was ${pickButton(up)}, which ${addedWords(up.fig.va, up.fig.usd, w)} to the fund`;
    if (down) p2 += `${up ? "; the largest detractor was" : " The largest detractor was"} ${pickButton(down)}, which ${addedWords(down.fig.va, down.fig.usd, w)}`;
    if (up || down) p2 += ".";
    out.push(p2);
    const rs = MGR.riskSplit(M, w, "parent", f.scope || null);
    if (rs && C.isNum(rs.te) && rs.te > 0) {
      let p3 = `Of the ${f.scope ? "class's" : "fund's"} ${figSpan(`${C.fmt(rs.te, 2)}%`)} tracking error ${mgrOver(rs.win, w)}, ${mgrRiskShares(rs)}.`;
      const nBig = rs.rows.filter((x) => x.item.pkind === "external" && x.contribution > 0).length;
      if (nBig && C.isNum(rs.top5)) {
        const who = nBig > 5 ? "The five largest external managers" : nBig === 1 ? "The one external manager that adds to it" : `The ${nBig} external managers that add to it`;
        let half = ".";
        if (rs.half && nBig > 1) half = rs.half === 1 ? ", and the largest alone gives half." : `, and the ${rs.half} largest give half.`;
        else if (!rs.half && nBig > 5) half = "; all of them together give less than half.";
        p3 += ` ${who} gave ${figSpan(share0(rs.top5))} of it${half}`;
      }
      out.push(p3);
    }
    put("mgr-statement", out.map((p) => `<p>${p}</p>`).join(""));
  }

  // The value added over every window at once: external managers, VFMC, implementation, the rest and the alpha they
  // make up. A class held for part of a window, or mostly too small, is not split.
  function mgrWindowsTable(f) {
    const M = MGR_MODEL;
    const body = MGR.WINDOWS.map((k) => {
      const fr = mgrFrame(k, f.scope);
      const on = k === state.mgrWin;
      const label = `<th class="text" scope="row"><button type="button" class="link-button" data-mgo="${k}"${on ? ' aria-current="true"' : ""}>${MGR_WIN[k]}</button></th>`;
      const tr = `<tr${on ? ' class="is-current"' : ""}>${label}`;
      if (!fr.w) return `${tr}<td colspan="5" class="text muted">before manager figures</td></tr>`;
      let v;
      if (!f.scope) {
        const b = MGR.bridge(M, fr.w);
        const G = b.groups;
        const managed = G.external.value + G.internal.value + G.structure.value;
        v = [G.external.value, G.internal.value, G.structure.value, C.isNum(b.total) ? b.total - managed : null, b.total];
      } else {
        const c = MGR.byClass(M, fr.w).find((x) => x.key === f.scope);
        if (c && (c.thin || c.part)) return `${tr}<td colspan="4" class="text muted">${mgrHeld(c)}</td>${alphaCell(c.alpha, mgrTone(fr.w))}</tr>`;
        const parts = ["external", "internal", "structure"].map((x) => (c && c[x] ? c[x].cva : null));
        const managed = parts.filter(C.isNum).reduce((s, x) => s + x, 0);
        v = [...parts, c && C.isNum(c.alpha) ? c.alpha - managed : null, c ? c.alpha : null];
      }
      return `${tr}${v.slice(0, 4).map((x) => vaCell(x)).join("")}${alphaCell(v[4], mgrTone(fr.w))}</tr>`;
    }).join("");
    put(
      "mgr-windows-table",
      `<caption class="visually-hidden">Value added over each window, percentage points</caption><thead><tr><th class="text" scope="col">Window</th>` +
        `<th scope="col">External</th><th scope="col">VFMC</th><th scope="col">Implementation</th>` +
        `<th scope="col">${f.scope ? "Rest of the class" : "Allocation and the rest"}</th><th scope="col">${f.scope ? "Class alpha" : "Net alpha"}</th></tr></thead><tbody>${body}</tbody>`
    );
  }

  function mgrBasis(f) {
    const M = MGR_MODEL;
    const cut = f.w && f.w.cut ? ` They stop at ${C.longMonth(months[M.last])}, so the window ends there.` : "";
    put(
      "mgr-basis",
      C.esc(
        `Net of fees 2 (505), before franking credits, official month-ends only. Manager figures run from ${C.monthLabel(months[M.first])} ` +
          `to ${C.monthLabel(months[M.last])}.${cut} Percentage points, a year over windows longer than a year.`
      )
    );
  }

  /* The bridge from the managers to the official alpha: for the whole fund, or within one asset class. */
  function mgrBridge(f) {
    const M = MGR_MODEL;
    const w = f.w;
    const per = mgrPer(w);
    let rows = [];
    let label = "FCIM + VIF net alpha";
    let c = null;
    const name = f.scope ? C.esc(M.byKey.get(f.scope).name) : "";
    if (!f.scope) rows = MGR.bridge(M, w).rows;
    else {
      c = MGR.byClass(M, w).find((x) => x.key === f.scope) || null;
      label = `${M.byKey.get(f.scope).name} alpha`;
      if (c && C.isNum(c.alpha)) {
        const items = [];
        const ex = c.external;
        if (ex && C.isNum(ex.cva)) {
          if (c.absolute) items.push({ key: "ext-abs", value: ex.cva, usd: ex.usd, label: "External managers, against the class benchmark", kind: "ext-abs" });
          else
            items.push(
              { key: "ext-skill", value: ex.cskill, usd: ex.usdSkill, label: MGR.BRIDGE_LABEL["ext-skill"], kind: "ext-skill" },
              { key: "ext-fit", value: ex.cmisfit, usd: ex.usdMisfit, label: MGR.BRIDGE_LABEL["ext-fit"], kind: "ext-fit" }
            );
        }
        ["internal", "structure"]
          .filter((k) => c[k] && C.isNum(c[k].cva))
          .forEach((k) => items.push({ key: k, value: c[k].cva, usd: c[k].usd, label: MGR.BRIDGE_LABEL[k], kind: k }));
        const managed = items.reduce((s, x) => s + x.value, 0);
        if (c.thin || c.part) {
          label = "What its managers added";
          rows = items.length ? C.waterfall(items, managed) : [];
        } else {
          items.push({ key: "rest", value: c.alpha - managed, label: "Rest of the class, and compounding", kind: "rest" });
          rows = C.waterfall(items, c.alpha);
        }
      }
    }
    mgrBars.bridge = rows;
    const at = rows.findIndex((r) => r.kind === "total");
    const body = rows
      .map((r, k) =>
        r.kind === "total"
          ? ""
          : `<tr><th class="text" scope="row">${C.esc(r.label)}</th>${vaCell(r.value)}${C.isNum(r.usd) ? usdCell(r.usd) : `<td>${NA}</td>`}<td class="bar-cell" data-mb="${k}"></td></tr>`
      )
      .join("");
    const sum = c && (c.thin || c.part);
    const foot =
      at >= 0
        ? `<tr class="total"><th class="text" scope="row">${C.esc(label)}</th>${sum ? vaCell(rows[at].value) : alphaCell(rows[at].value, mgrTone(w))}<td></td><td class="bar-cell" data-mb="${at}"></td></tr>` +
          `<tr class="axis-row"><td colspan="3"></td><td class="bar-cell" data-mb-axis="1"></td></tr>`
        : "";
    put(
      "mgr-bridge-table",
      rows.length
        ? `<caption class="visually-hidden">From the managers to ${C.esc(label)}</caption><thead><tr><th class="text" scope="col">Step</th><th scope="col">pp${per}</th>` +
            `<th scope="col">$m${per}</th><th class="bar-cell" scope="col"><span class="visually-hidden">Drawn as a bridge</span></th></tr></thead><tbody>${body}</tbody><tfoot>${foot}</tfoot>`
        : `<tbody><tr><td class="text muted">No class alpha in this window.</td></tr></tbody>`
    );
    let lede;
    if (!f.scope)
      lede =
        `How the managers' value added adds up to the official net alpha ${mgrSpan(w)}, in percentage points of the whole fund${per}. ` +
        "External managers split into what they made against their own benchmarks and what their own benchmarks made against the class " +
        "benchmarks; those in unlisted and other classes, with absolute benchmarks, are measured against the class benchmark alone. " +
        "Each manager step is linked month by month, the way the attribution links; the steps after them come from the attribution itself.";
    else if (sum)
      lede =
        `${name} ${mgrHeldWords(c)} ${mgrSpan(w)}, so its alpha is not split: this is what its managers added within it, ` +
        `in percentage points of the class${per}.`;
    else lede = `How ${name}'s managers add up to its net alpha ${mgrSpan(w)}, in percentage points of the class${per}.`;
    put("mgr-bridge-lede", lede);
    put(
      "mgr-bridge-notes",
      C.esc(
        f.scope
          ? (sum
              ? "Over so few months the class's alpha would compare unlike periods, so the managers' figures stand on their own."
              : "The class alpha is the official figure. The rest is the class's own timing, flows and compounding, which no one manager owns.") +
              (c && c.absolute ? " Its managers are measured against the class benchmark, not one of their own, so they are not judged." : "")
          : "Implementation and timing holds what no manager owns: transitions, including a manager's first month under $1m and its last " +
              "month as it is wound up; cash and currency hedges; futures sleeves, which carry part of a class's market exposure; and trust " +
              "costs and timing, which take up the differences when VFMC's own trusts are looked through. The last step closes on the official " +
              "figure: rounding for a month, compounding over longer windows, and turning the steps into a rate a year over windows longer than a year."
      )
    );
  }

  /* Each asset class: its alpha, what its managers added within it, and what they added to the whole fund. */
  function mgrClasses(f) {
    const M = MGR_MODEL;
    const w = f.w;
    const per = mgrPer(w);
    const cs = MGR.byClass(M, w);
    const cva = (x) => (x ? x.cva : null);
    const body = cs
      .map((c, k) => {
        const on = f.scope === c.key;
        let within;
        if (c.thin || c.part) within = `<td colspan="4" class="text muted">${mgrHeld(c)}</td>`;
        else {
          const v = [cva(c.external), cva(c.internal), cva(c.structure)];
          const known = v.filter(C.isNum);
          const rest = C.isNum(c.alpha) ? c.alpha - known.reduce((s, x) => s + x, 0) : null;
          within = [...v, rest].map((x) => vaCell(x)).join("");
        }
        return (
          `<tr${on ? ' class="is-current"' : ""}><th class="text" scope="row">${swatchSpan(c.family)}` +
          `<button type="button" class="link-button" data-scope="${C.esc(c.key)}" aria-pressed="${on}">${C.esc(c.name)}</button>` +
          `${c.absolute ? '<span class="sub">absolute benchmark</span>' : ""}</th><td>${c.managers}</td>${alphaCell(c.alpha, mgrTone(w))}` +
          `${within}${vaCell(c.all ? c.all.va : null)}${usdCell(c.all ? c.all.usd : null)}<td class="bar-cell" data-mc="${k}"></td></tr>`
        );
      })
      .join("");
    const b = MGR.bridge(M, w);
    const G = [b.groups.external, b.groups.internal, b.groups.structure];
    const va = G.reduce((s, x) => s + x.value, 0);
    const usd = G.reduce((s, x) => s + x.usd, 0);
    const rest = C.isNum(b.total) ? b.total - va : null;
    const whole = mgrFrame(f.win, "").tab;
    const nExt = whole ? whole.rows.filter((r) => r.pkind === "external").length : null;
    mgrBars.classes = { rows: cs.map((c) => (c.all ? c.all.va : null)), total: va };
    put(
      "mgr-classes-table",
      `<caption class="visually-hidden">Value added by asset class</caption><thead><tr><td colspan="2"></td>` +
        `<th class="group-head" colspan="5" scope="colgroup">Within the class, pp of the class${per}</th>` +
        `<th class="group-head" colspan="3" scope="colgroup">To the whole fund${per}</th></tr>` +
        `<tr><th class="text" scope="col">Asset class</th><th scope="col">External managers</th><th scope="col">Class alpha</th><th scope="col">External</th>` +
        `<th scope="col">VFMC</th><th scope="col">Implementation</th><th scope="col">The rest</th><th scope="col">pp</th><th scope="col">$m</th>` +
        `<th class="bar-cell" scope="col"><span class="visually-hidden">Drawn</span></th></tr></thead><tbody>${body}</tbody>` +
        `<tfoot><tr class="total"><th class="text" scope="row">FCIM + VIF</th><td>${C.isNum(nExt) ? nExt : NA}</td>${alphaCell(b.total, mgrTone(w))}` +
        `${G.map((x) => vaCell(x.value)).join("")}${vaCell(rest)}${vaCell(va)}${usdCell(usd)}<td class="bar-cell" data-mc="total"></td></tr>` +
        `<tr class="axis-row"><td colspan="9"></td><td class="bar-cell" data-mc-axis="1"></td></tr></tfoot>`
    );
    put(
      "mgr-classes-lede",
      `Each asset class's alpha ${mgrSpan(w)}, split into what external managers, VFMC's own strategies and implementation added within the class ` +
        "and the rest, which no manager owns; then what the class's managers added to the whole fund. Select a class to see this tab for it alone."
    );
    put(
      "mgr-classes-notes",
      C.esc(
        "Within a class, value added is against the class benchmark, in percentage points of the class, linked month by month. Class alpha is " +
          "the official figure; the rest is the class's own timing, flows and compounding. A class held for only part of the window, or below " +
          `${C.fmt(MGR.THIN, 2)}% of the fund in most of its months, is not split: its figures would compare unlike periods, or divide by a weight ` +
          "near zero. To the whole fund, each class's managers count by the class's share of the fund. For the whole fund, the rest is asset " +
          "allocation and the other steps in the bridge. Classes with absolute benchmarks are measured the same way, but their managers are not judged."
      )
    );
  }

  /* The largest external contributors and detractors, to the whole fund or within one asset class, on one scale. */
  function mgrRank(f) {
    const w = f.w;
    const per = mgrPer(w);
    const within = !!f.scope;
    const flat = state.mgrLevel === "line";
    const pick = (r) => (within ? r.fig.cva : r.fig.va);
    const rows = (flat ? f.tab.lines : f.tab.rows).filter((r) => r.pkind === "external");
    const rk = MGR.rank(rows, pick, 10);
    const top = Math.max(0, ...rk.up.map(pick), ...rk.down.map((r) => -pick(r)));
    mgrBars.rank = { scale: top > 0 ? C.niceScale(0, top, 4) : null, u: rk.up.map(pick), d: rk.down.map((r) => -pick(r)) };
    const who = flat ? "Fund" : "Manager";
    const whom = flat ? "funds" : "managers";
    const head = (what) =>
      `<caption>${what}</caption><thead><tr><th class="rank" scope="col"><span class="visually-hidden">Rank</span></th>` +
      `<th class="text" scope="col">${who}</th><th scope="col">pp${per}</th><th scope="col">$m${per}</th>` +
      `<th class="bar-cell" scope="col"><span class="visually-hidden">Drawn to one scale</span></th></tr></thead>`;
    const line = (r, k, side) =>
      `<tr><td class="rank">${k + 1}</td><th class="text" scope="row">${pickButton(r)}<span class="sub">${C.esc(flat ? mgrLineSub(r) : mgrSub(r))}</span></th>` +
      `${vaCell(pick(r))}${usdCell(r.fig.usd)}<td class="bar-cell" data-mr="${side}${k}"></td></tr>`;
    const none = (text) => `<tbody><tr><td colspan="5" class="text muted">${text}</td></tr></tbody>`;
    put("mgr-rank-up", head("Largest contributors") + (rk.up.length ? `<tbody>${rk.up.map((r, k) => line(r, k, "u")).join("")}</tbody>` : none("No external manager added value in this window.")));
    put("mgr-rank-down", head("Largest detractors") + (rk.down.length ? `<tbody>${rk.down.map((r, k) => line(r, k, "d")).join("")}</tbody>` : none("No external manager cost value in this window.")));
    put(
      "mgr-rank-lede",
      `The ten external ${whom} that added the most and the ten that cost the most ${mgrSpan(w)}, by value added ` +
        `${within ? "to the class, in percentage points of the class" : "to the whole fund, in percentage points of the fund"}${per}. ` +
        "Both lists share one scale. Select a name to open its page below."
    );
    const br = MGR.breadth(rows);
    put(
      "mgr-rank-notes",
      C.esc(
        `${rk.positive} of the ${rk.count} external ${whom} with a figure added value ${mgrSpan(w)}.` +
          (br ? ` At the end they held ${C.fmt(br.weight, 1)}% of the fund, spread like ${C.fmt(br.effective, 0)} ${whom} of equal size.` : "") +
          " VFMC's own strategies and implementation and timing are in the bridge above, not ranked here."
      )
    );
  }

  /* Where the active risk sits: each manager's tracking error on its own and what it adds to the total. */
  const MGR_OTHER = { allocation: "Asset allocation", vif: "VIF, before class data", rest: "Benchmark mix, timing and the rest" };
  const mgrFam = (classes) => {
    const ks = [...(classes || [])];
    return ks.length === 1 && MGR_MODEL.byKey.get(ks[0]) ? `fam-${MGR_MODEL.byKey.get(ks[0]).family}` : "te-other";
  };
  const mgrOver = (rw, w) =>
    rw.own ? mgrSpan(w) : `over the year to ${C.longMonth(months[rw.i1])}, as risk needs at least 12 months`;
  function mgrRisk(f) {
    const M = MGR_MODEL;
    const flat = state.mgrRiskLevel === "line";
    const rs = MGR.riskSplit(M, f.w, state.mgrRiskLevel, f.scope || null);
    if (!rs || !C.isNum(rs.te) || rs.te <= 0) {
      mgrBars.risk = null;
      put("mgr-risk-table", '<tbody><tr><td class="text muted">Too few months for risk in this window.</td></tr></tbody>');
      put("mgr-risk-lede", "Risk needs at least 12 months of manager figures.");
      put("mgr-risk-notes", "");
      put("mgr-corr-lede", "");
      return;
    }
    const sorted = rs.rows.slice().sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
    const top = sorted.slice(0, 15);
    const tail = sorted.slice(15);
    const sum = (list, k) => list.reduce((s, x) => s + (C.isNum(x[k]) ? x[k] : 0), 0);
    const parts = top.map((x) => ({ ...x, cls: mgrFam(x.item.classes) }));
    if (tail.length)
      parts.push({ label: `${tail.length} other ${flat ? "funds" : "managers"}`, scaled: sum(tail, "scaled"), contribution: sum(tail, "contribution"), corr: null, cls: "te-other", tail: true });
    rs.others.forEach((o) => parts.push({ ...o, label: o.key === "rest" && f.scope ? "Rest of the class" : MGR_OTHER[o.key] || o.key, corr: o.corr, cls: "te-other" }));
    const scaledSum = sum(parts, "scaled");
    // The scale fits the rows that stand for one manager or decision; the sum of the managers beyond the largest
    // fifteen, and the total, can run far longer, so they are cut short at its end.
    const fit = parts.filter((x) => !x.tail);
    const cs = fit.map((x) => x.contribution).filter(C.isNum);
    const sc = fit.map((x) => x.scaled).filter(C.isNum);
    const lo = Math.min(0, ...cs);
    const hi = Math.max(0, ...sc, ...cs);
    let scale = C.niceScale(lo, hi > 0 ? hi : Math.max(rs.te, scaledSum), 4);
    if (scale && lo < 0 && lo > -scale.step / 2) scale = { ...scale, min: Math.min(lo * 1.2, -scale.max * 0.04), ticks: scale.ticks.filter((t) => t >= 0) };
    const beyond = (v) => C.isNum(v) && scale && (v > scale.max + 1e-9 || v < scale.min - 1e-9);
    const broken = parts.some((x) => beyond(x.scaled) || beyond(x.contribution)) || beyond(scaledSum) || beyond(rs.te);
    mgrBars.risk = { scale, broken, rows: parts.map((x) => ({ scaled: x.scaled, contribution: x.contribution, cls: x.cls })), total: { scaled: scaledSum, contribution: rs.te } };
    const cells = (x) => {
      const div = C.isNum(x.scaled) && C.isNum(x.contribution) ? x.scaled - x.contribution : null;
      return `${pctCell(x.scaled, 2)}${pctCell(x.contribution, 2)}<td>${share0(C.isNum(x.contribution) ? x.contribution / rs.te : null)}</td>${pctCell(div, 2)}`;
    };
    const body = parts
      .map((x, k) => {
        const name = x.item
          ? `${pickButton(x.item)}<span class="sub">${C.esc(flat ? mgrLineSub(x.item) : mgrSub(x.item))}</span>`
          : `${C.esc(x.label)}${x.key && x.key !== "rest" ? '<span class="sub">The fund\'s own decision</span>' : ""}`;
        return `<tr${x.item ? "" : ' class="te-rest"'}><th class="text" scope="row">${name}</th>${cells(x)}${signedCell(x.corr, 2)}<td class="bar-cell" data-mt="${k}"></td></tr>`;
      })
      .join("");
    const div = C.isNum(rs.diversification) ? rs.diversification : scaledSum - rs.te;
    put(
      "mgr-risk-table",
      `<caption class="visually-hidden">Tracking error by ${flat ? "fund" : "manager"}, per cent a year</caption><thead><tr>` +
        `<th class="text" scope="col">${flat ? "Fund" : "Manager"}</th><th scope="col" title="Its tracking error times its weight: the active risk it would bring on its own">On its own</th>` +
        `<th scope="col" title="What it adds to the total tracking error: on its own, times its correlation with the total">Contribution</th><th scope="col">Share</th>` +
        `<th scope="col" title="On its own less its contribution: active risk that other managers' bets offset">Diversified away</th>` +
        `<th scope="col" title="Correlation between its value added and the total's">Correlation</th>` +
        `<th class="bar-cell" scope="col"><span class="visually-hidden">Drawn</span></th></tr></thead><tbody>${body}</tbody>` +
        `<tfoot><tr class="total"><th class="text" scope="row">${f.scope ? C.esc(M.byKey.get(f.scope).name) : "FCIM + VIF"}</th>${pctCell(scaledSum, 2)}${pctCell(rs.te, 2)}` +
        `<td>100%</td>${pctCell(div, 2)}<td></td><td class="bar-cell" data-mt="total"></td></tr>` +
        `<tr class="axis-row"><td colspan="6"></td><td class="bar-cell" data-mt-axis="1"></td></tr></tfoot>`
    );
    const over = mgrOver(rs.win, f.w);
    put(
      "mgr-risk-lede",
      `Where the ${f.scope ? "class's" : "fund's"} ${figSpan(`${C.fmt(rs.te, 2)}%`)} tracking error ${over} comes from, largest first. ` +
        `"On its own" is each ${flat ? "fund's" : "manager's"} tracking error scaled by its weight; its contribution is what it adds to the total. ` +
        `Of the total, ${mgrRiskShares(rs)}; bets that offset each other take ${figSpan(`${C.fmt(div, 2)}%`)} off the ` +
        `${figSpan(`${C.fmt(scaledSum, 2)}%`)} the parts would bring on their own.`
    );
    put(
      "mgr-risk-notes",
      C.esc(
        "Contribution is on its own times its correlation with the total, so the contributions add up to the total and a negative one offsets " +
          "other bets. Unlisted classes are valued with a lag, which makes their tracking error read low. " +
          (f.scope ? "Within a class, risk is in percentage points of the class." : "Asset allocation and the benchmark mix are the fund's own decisions, not a manager's.")
      )
    );
    put(
      "mgr-corr-lede",
      `How the ten largest risk takers' returns against their own benchmarks moved together ${over}. ` +
        "Low or negative correlations mean their bets diversify each other; high ones mean the same bet twice."
    );
  }

  // The correlation matrix for the ten managers that add the most active risk, kept for each month, window and class.
  function mgrCorrData() {
    const f = mgrFrame();
    const id = `${f.e}|${f.win}|${f.scope}|${state.mgrRiskLevel}`;
    if (!mgrMatrices.has(id)) {
      let out = null;
      try {
        const rs = f.w ? MGR.riskSplit(MGR_MODEL, f.w, state.mgrRiskLevel, f.scope || null) : null;
        if (rs) {
          const items = rs.rows
            .filter((x) => x.item.pkind !== "structure")
            .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
            .slice(0, 10)
            .map((x) => x.item);
          const m = items.length >= 2 ? MGR.alphaMatrix(MGR_MODEL, f.w, items) : null;
          if (m) out = { ...m, items, labels: items.map((x) => mgrClip(x.short || x.name, 28)) };
        }
      } catch (err) {
        console.error(err);
        out = null;
      }
      mgrMatrices.set(id, out);
    }
    return mgrMatrices.get(id);
  }

  /* The league table: every manager, its funds and asset classes, through four lenses. */
  const mgrHit = (r) => (r.fig.risk && C.isNum(r.fig.risk.hit) ? `<td title="${r.fig.risk.n} months">${share0(r.fig.risk.hit)}</td>` : `<td>${NA}</td>`);
  const mgrOwn = (r, k, w) => {
    const o = r.fig.own;
    if (!o || !C.isNum(o[k])) return `<td>${NA}</td>`;
    const short = w.pa && !o.pa ? ` title="Over ${o.n} months: too few for a rate a year"` : "";
    if (k === "rel") {
      const tone = toneOf(o.rel, mgrTone(w));
      return `<td${tone ? ` class="${tone}"` : ""}${short}>${C.signed(o.rel, 2)}</td>`;
    }
    return `<td${short}>${C.fmt(o[k], 2)}%</td>`;
  };
  const mgrTe = (risk) => {
    if (!risk || !C.isNum(risk.te)) return `<td>${NA}</td>`;
    const s =
      risk.smooth && C.isNum(risk.smooth.te)
        ? `Allowing for lagged valuations, about ${C.fmt(risk.smooth.te, 2)}%; the correction is modest, so true risk may be higher.`
        : C.fmt(risk.te, 3);
    return `<td title="${C.esc(s)}">${C.fmt(risk.te, 2)}%${risk.smooth ? '<span class="sub-mark" aria-hidden="true">*</span>' : ""}</td>`;
  };
  // The fee as a share of alpha before fees: all of it when the fee is larger, none to share when there was none.
  const mgrTakeCell = (fe) => {
    if (C.isNum(fe.take)) return `<td>${fe.take > 1 ? "All of it" : share0(fe.take)}</td>`;
    return fe.visible && fe.pa > 0 && C.isNum(fe.gross) ? `<td title="No alpha before fees to share">${NA}</td>` : `<td>${NA}</td>`;
  };
  // The information ratio a manager needs just to cover its fee; not for money measured against an absolute benchmark.
  const mgrNeedCell = (r) => {
    const b = r.fig.fee.band;
    return mgrAbs(r) || (b && (b.key === "absolute" || b.key === "mixed")) ? `<td>${NA}</td>` : num(r.fig.fee.breakEven, 2);
  };
  const MGR_LENS = {
    value: {
      lede: "Value added to the whole fund splits into skill, its return against its own benchmark, and benchmark fit, its own benchmark against its class's.",
      cols: (w, per) => [
        { head: "Weight", title: "Share of the fund at the end of the window", cell: (r) => pctCell(r.fig.wEnd, 1) },
        { head: `To the fund, pp${per}`, title: "Value added to the whole fund, in percentage points of the fund", cell: (r) => vaCell(r.fig.va) },
        { head: `$m${per}`, cell: (r) => usdCell(r.fig.usd) },
        { head: "From skill", title: "Its return against its own benchmark, by its weight", cell: (r) => (mgrAbs(r) ? '<td colspan="2" class="text muted">Against the class benchmark</td>' : vaCell(r.fig.skill)) },
        { head: "From benchmark fit", title: "Its own benchmark against its class's, by its weight", cell: (r) => (mgrAbs(r) ? "" : vaCell(r.fig.misfit)) },
        { head: "To its class", title: "Value added to its asset class, in percentage points of the class", cell: (r) => vaCell(r.fig.cva) },
        { head: "Whole record", title: "Net alpha against its own benchmark since its figures start", cell: (r) => verdictCell(r.rec) },
      ],
    },
    return: {
      lede: "Each manager's return after fees against its own benchmark, and how often it beat it.",
      cols: (w, per) => [
        { head: "Months", cell: (r) => (r.fig.own && r.fig.own.n ? `<td>${r.fig.own.n}</td>` : `<td>${NA}</td>`) },
        { head: `Return${per}`, cell: (r) => mgrOwn(r, "r", w) },
        { head: `Own benchmark${per}`, cell: (r) => mgrOwn(r, "b", w) },
        { head: "Relative", cell: (r) => mgrOwn(r, "rel", w) },
        { head: "Months ahead", title: "Share of months it beat its own benchmark, over the risk window", cell: mgrHit },
        { head: "Since start, a year", title: "Net alpha a year against its own benchmark since its figures start", cell: (r) => alphaCell(r.rec && r.rec.net, "period") },
        { head: "Whole record", cell: (r) => verdictCell(r.rec) },
      ],
    },
    risk: {
      lede: "Risk over the window, or over the year to its end where the window is shorter. An asterisk marks lagged valuations: hover for the tracking error allowing for them.",
      cols: () => [
        { head: "Volatility", title: "Standard deviation of its returns, a year", cell: (r) => pctCell(r.fig.risk && r.fig.risk.volR, 1) },
        { head: "Benchmark volatility", cell: (r) => pctCell(r.fig.risk && r.fig.risk.volB, 1) },
        { head: "Beta", title: "How far it moves with its own benchmark", cell: (r) => num(r.fig.risk && r.fig.risk.beta, 2) },
        { head: "Tracking error", cell: (r) => mgrTe(r.fig.risk) },
        { head: "Information ratio", title: "Net alpha a year over tracking error", cell: (r) => num(r.fig.risk && r.fig.risk.ir, 2) },
        { head: "Months ahead", cell: mgrHit },
        {
          head: "Deepest alpha fall",
          title: "Largest fall in cumulative return against its own benchmark, percentage points",
          cell: (r) => signedCell(r.fig.risk && r.fig.risk.dd && r.fig.risk.dd.a ? r.fig.risk.dd.a.deepest : null, 1),
        },
      ],
    },
    fees: {
      lede:
        "Fees are the gap between gross and net of fees returns, where the Vault shows it. A fee up to a tenth of the tracking error is fair: a good " +
        "manager, with an information ratio of about 0.3 before fees, then leaves the fund two-thirds of its alpha. Above 0.15 of the tracking error, " +
        "the fee takes more than half.",
      cols: (w, per) => [
        { head: "Fee, % a year", cell: (r) => (r.fig.fee.visible ? pctCell(r.fig.fee.pa, 2) : `<td>${NA}</td>`) },
        { head: `Fee, $m${per}`, cell: (r) => (r.fig.fee.visible ? moneyCell(r.fig.fee.usd, "", millions) : `<td>${NA}</td>`) },
        { head: "Alpha before fees", cell: (r) => alphaCell(r.fig.fee.gross, "period") },
        { head: "Net alpha", cell: (r) => alphaCell(r.fig.risk && r.fig.risk.alpha, "period") },
        { head: "Fee's share", title: "The fee as a share of alpha before fees", cell: (r) => mgrTakeCell(r.fig.fee) },
        { head: "IR needed to cover fee", title: "The information ratio the manager needs just to earn its fee: fee over tracking error", cell: mgrNeedCell },
        { head: "Fee for the risk", cell: (r) => mgrWordCell(r.fig.fee.band) },
        { head: "Earned its fee?", title: "Net alpha against its own benchmark since its figures start, after fees", cell: (r) => verdictCell(r.rec) },
      ],
    },
  };
  function mgrLeagueRow(row, depth, cols, flat) {
    const kids = !flat && row.children && row.children.length > 0;
    const open = kids && state.mgrOpen.has(row.key);
    const what = kids && row.children[0].level === "class" ? "asset classes" : "funds";
    const lead = kids
      ? `<button type="button" class="expander" data-open="${C.esc(row.key)}" aria-expanded="${open}" aria-label="${open ? "Hide" : "Show"} the ${what} of ${C.esc(mgrFull(row))}">${CHEVRON}</button>`
      : '<span class="expander-gap" aria-hidden="true"></span>';
    let name;
    if (row.level === "class") name = `${swatchSpan(MGR_MODEL.byKey.get(row.cls).family)}${C.esc(shortName(MGR_MODEL.byKey.get(row.cls)))}`;
    else if (row.level === "line" && !flat) name = C.esc(row.name);
    else name = `${pickButton(row)}<span class="sub">${C.esc(flat ? mgrLineSub(row) : mgrSub(row))}</span>`;
    return `<tr class="depth-${depth}"><th class="text" scope="row"><span class="mgr-name">${lead}<span>${name}</span></span></th>${cols.map((c) => c.cell(row)).join("")}</tr>`;
  }
  function mgrLeague(f) {
    const w = f.w;
    const per = mgrPer(w);
    const lens = MGR_LENS[state.mgrLens] || MGR_LENS.value;
    const cols = lens.cols(w, per);
    const flat = state.mgrLevel === "line";
    const pool = flat ? f.tab.lines : f.tab.rows;
    const shown = state.mgrAll ? pool : pool.slice(0, 20);
    const out = [];
    const emit = (row, depth) => {
      out.push(mgrLeagueRow(row, depth, cols, flat));
      if (!flat && state.mgrOpen.has(row.key) && row.children) row.children.forEach((c) => emit(c, depth + 1));
    };
    shown.forEach((r) => emit(r, 0));
    const t = f.tab.total;
    put(
      "mgr-league-table",
      `<caption class="visually-hidden">Every ${flat ? "fund" : "manager"}, largest first</caption><thead><tr><th class="text" scope="col">${flat ? "Fund" : "Manager"}</th>` +
        `${cols.map((c) => `<th scope="col"${c.title ? ` title="${C.esc(c.title)}"` : ""}>${C.esc(c.head)}</th>`).join("")}</tr></thead>` +
        `<tbody>${out.join("") || `<tr><td class="text muted" colspan="${cols.length + 1}">No manager held money in this window.</td></tr>`}</tbody>` +
        (t ? `<tfoot><tr class="total"><th class="text" scope="row">${C.esc(t.name)}</th>${cols.map((c) => c.cell(t)).join("")}</tr></tfoot>` : "")
    );
    const more = $("mgr-league-more");
    if (more) {
      more.hidden = pool.length <= 20;
      more.textContent = state.mgrAll ? "Show the largest 20" : `Show all ${pool.length}`;
      more.setAttribute("aria-expanded", String(state.mgrAll));
    }
    put(
      "mgr-league-lede",
      `Every ${flat ? "fund" : "manager"} that held money ${mgrSpan(w)}, largest first. ${lens.lede}` +
        (flat ? "" : " Open a manager to see its funds, or its asset classes where it runs more than one.")
    );
    put(
      "mgr-league-notes",
      C.esc(
        "Whole record weighs net alpha against a manager's own benchmark since its figures start, in standard errors from zero; it needs three " +
          'years. By luck alone, about one in seven managers with no skill would read "Likely adding" and one in seven "Likely costing", so read ' +
          "those as leanings, not proof."
      )
    );
  }

  /* Fees against the active risk taken, and against the alpha left after them. */
  // The managers whose fee can be weighed against their risk: each manager within one asset class that has a
  // relative benchmark and a year of figures, largest first.
  const mgrMapRows = (f) =>
    f && f.tab
      ? MGR.inClass(f.tab)
          .filter((r) => r.pkind !== "structure" && r.cls && !MGR.ABSOLUTE.has(r.cls) && r.fig.risk && r.fig.risk.n >= MGR.LEAST)
          .sort((a, b) => (b.fig.wAvg || 0) - (a.fig.wAvg || 0))
      : [];
  function mgrFees(f) {
    const w = f.w;
    const per = mgrPer(w);
    const paid = MGR.inClass(f.tab).filter((r) => r.pkind !== "structure" && r.fig.fee.visible && C.isNum(r.fig.fee.pa));
    const top = paid.slice().sort((a, b) => (b.fig.fee.usd || 0) - (a.fig.fee.usd || 0)).slice(0, 15);
    const usd = paid.reduce((s, r) => s + (C.isNum(r.fig.fee.usd) ? r.fig.fee.usd : 0), 0);
    const wt = paid.reduce((s, r) => s + (r.fig.wAvg || 0), 0);
    const rate = wt > 0 ? paid.reduce((s, r) => s + r.fig.fee.pa * (r.fig.wAvg || 0), 0) / wt : null;
    const row = (r) => {
      const fe = r.fig.fee;
      const ri = r.fig.risk || {};
      const abs = mgrAbs(r);
      return (
        `<tr><th class="text" scope="row">${pickButton(r, mgrFull(r))}<span class="sub">${C.esc(mgrSub(r))}</span></th>${pctCell(fe.pa, 2)}` +
        `${moneyCell(fe.usd, "", millions)}${abs ? `<td>${NA}</td>` : mgrTe(ri)}${mgrNeedCell(r)}${alphaCell(fe.gross, "period")}${alphaCell(ri.alpha, "period")}` +
        `${mgrTakeCell(fe)}${mgrWordCell(fe.band)}${verdictCell(r.rec)}</tr>`
      );
    };
    put(
      "mgr-fees-table",
      `<caption class="visually-hidden">The fifteen largest fees, with the risk and alpha behind them</caption><thead><tr><th class="text" scope="col">Manager</th>` +
        `<th scope="col">Fee, % a year</th><th scope="col">Fee, $m${per}</th><th scope="col">Tracking error</th>` +
        `<th scope="col" title="The information ratio needed just to cover the fee: fee over tracking error">IR needed to cover fee</th>` +
        `<th scope="col">Alpha before fees</th><th scope="col">Net alpha</th><th scope="col" title="The fee as a share of alpha before fees">Fee's share</th>` +
        `<th class="text" scope="col">Fee for the risk</th><th class="text" scope="col" title="Net alpha against its own benchmark since its figures start, after fees">Earned its fee?</th></tr></thead>` +
        `<tbody>${top.map(row).join("") || '<tr><td class="text muted" colspan="10">No manager shows a fee in this window.</td></tr>'}</tbody>` +
        (paid.length
          ? `<tfoot><tr class="total"><th class="text" scope="row">All ${paid.length} with a fee</th>${pctCell(rate, 2)}${moneyCell(usd, "", millions)}<td colspan="7"></td></tr></tfoot>`
          : "")
    );
    const judged = mgrMapRows(f).filter((r) => r.fig.fee.visible);
    const count = (k) => judged.filter((r) => r.fig.fee.band && r.fig.fee.band.key === k).length;
    const ink = (k) => figSpan(String(count(k)));
    const neg = count("negative");
    put(
      "mgr-fees-lede",
      paid.length
        ? `Counting each manager once in each asset class it runs, ${figSpan(String(paid.length))} show a fee ${mgrSpan(w)}: ` +
            `${figSpan(millions(usd))}${per} in all, ${figSpan(`${C.fmt(rate, 2)}%`)} a year of the money they run. ` +
            (judged.length
              ? `Of the ${figSpan(String(judged.length))} with a relative benchmark and a year of figures, ${ink("fair")} are fair for the risk they take, ` +
                `${ink("full")} dearer than fair, ${ink("rich")} rich and ${ink("cheap")} low cost` +
                (neg ? `; ${figSpan(String(neg))} ${neg === 1 ? "shows" : "show"} a net return above the gross, a question for the data.` : ".")
              : "")
        : `No manager shows a fee ${mgrSpan(w)}.`
    );
    put(
      "mgr-fees-notes",
      C.esc(
        "A fee shows where the Vault's gross and net of fees returns differ for at least half of a manager's money; most of VFMC's own strategies and " +
          "many unlisted funds do not show one. A fair fee is up to a tenth of the tracking error: a manager with an information ratio of about 0.3 " +
          "before fees then leaves the fund two-thirds of its alpha. Above 0.15 of the tracking error, the fee takes more than half. Higher risk can " +
          "warrant a higher fee, which is why it is weighed against tracking error. Classes with absolute benchmarks are not judged on fee for risk. " +
          "A net return above the gross is a question for the data, not a fee."
      )
    );
  }

  /* Managers across asset classes: what each added in each class, as layers of one manager. */
  function mgrLayers(f) {
    const M = MGR_MODEL;
    const w = f.w;
    const per = mgrPer(w);
    const g = MGR.grid(M, f.tab);
    put(
      "mgr-layers-lede",
      `Managers that run money in more than one asset class, and what each added to the whole fund in each class ${mgrSpan(w)}, in percentage points of the fund${per}. ` +
        `Stronger colour is larger. Under each total, the same in dollars${per}.`
    );
    if (!g.rows.length) {
      put("mgr-layers-table", '<tbody><tr><td class="text muted">No manager ran money in more than one asset class in this window.</td></tr></tbody>');
      return;
    }
    const vals = g.rows.flatMap((x) => [...x.cells.values()].map((c) => c.fig.va)).filter(C.isNum);
    const top = Math.max(1e-9, ...vals.map(Math.abs));
    const heat = (v) => {
      if (!C.isNum(v)) return '<td class="empty"><span class="visually-hidden">Not held</span></td>';
      const cls = Math.abs(v) < 0.005 ? "" : v > 0 ? "pos" : "neg";
      const t = Math.min(0.6, (Math.abs(v) / top) * 0.6).toFixed(2);
      return `<td${cls ? ` class="${cls}" style="--t:${t}"` : ""} title="${C.signed(v, 3)}pp">${C.signed(v, 2)}</td>`;
    };
    // A manager's total over every class, with the same in dollars beneath it.
    const total = (fig) => {
      if (!C.isNum(fig.va)) return `<td>${NA}</td>`;
      const tone = Math.abs(fig.va) >= 0.005 ? signTone(fig.va) : "";
      const usd = C.isNum(fig.usd) ? `<span class="sub">${C.esc(signedMoney(fig.usd, millions))}</span>` : "";
      return `<td class="layer-total${tone ? ` ${tone}` : ""}" title="${C.signed(fig.va, 3)}pp">${C.signed(fig.va, 2)}${usd}</td>`;
    };
    const body = g.rows
      .map(({ row, cells }) => {
        const cs = g.classes.map((k) => heat(cells.has(k) ? cells.get(k).fig.va : null)).join("");
        return `<tr><th class="text" scope="row">${pickButton(row)}<span class="sub">${C.esc(mgrSub(row))}</span></th>${cs}${total(row.fig)}</tr>`;
      })
      .join("");
    put(
      "mgr-layers-table",
      `<caption class="visually-hidden">Value added by managers across asset classes</caption><thead><tr><th class="text" scope="col">Manager</th>` +
        `${g.classes.map((k) => `<th scope="col">${swatchSpan(M.byKey.get(k).family)}${C.esc(shortName(M.byKey.get(k)))}</th>`).join("")}` +
        `<th scope="col">All classes</th></tr></thead><tbody>${body}</tbody>`
    );
  }

  /* One manager's page: its record, its windows, its funds and its story. */
  // The manager the page shows: the one chosen, else the largest external manager in view. From the whole history, so
  // a manager no longer held can still be chosen.
  function mgrPicked() {
    const all = mgrFrame("all", "");
    if (!all.tab) return null;
    const find = (key) => all.tab.rows.find((r) => r.key === key) || null;
    let row = state.mgrPick ? find(state.mgrPick) : null;
    if (!row) {
      const f = mgrFrame();
      const big = f.tab ? f.tab.rows.find((r) => r.pkind === "external") || f.tab.rows[0] : null;
      row = big ? find(mgrPickKey(big)) : null;
    }
    if (!row) row = all.tab.rows.find((r) => r.pkind === "external") || all.tab.rows[0] || null;
    return row ? { row, all } : null;
  }
  let mgrPickFor = null;
  function mgrDrill() {
    const M = MGR_MODEL;
    const got = mgrPicked();
    const sel = $("mgr-pick-select");
    if (!got) {
      put("mgr-drill-record", "<p>No manager figures for this month.</p>");
      return;
    }
    const { row, all } = got;
    if (sel && mgrPickFor !== all.e) {
      mgrPickFor = all.e;
      sel.innerHTML = ["external", "internal", "structure"]
        .map((k) => {
          const rows = all.tab.rows.filter((r) => r.pkind === k).sort((a, b) => a.name.localeCompare(b.name));
          return rows.length ? `<optgroup label="${MGR_KINDS[k]}">${rows.map((r) => `<option value="${C.esc(r.key)}">${C.esc(r.name)}</option>`).join("")}</optgroup>` : "";
        })
        .join("");
    }
    if (sel) sel.value = row.key;
    const fig = row.fig;
    const rec = row.rec || {};
    const end = all.w ? all.w.i1 : all.e;
    const funds = row.children ? MGR.walk(row.children).filter((x) => x.row.level === "line").map((x) => x.row) : [];
    const held = C.isNum(fig.wEnd) && fig.wEnd > 0;
    const facts = [
      ["Kind", MGR_KIND_WORD[row.pkind] || "Manager"],
      ["Asset classes", [...row.classes].map((k) => shortName(M.byKey.get(k))).join(", ")],
      [funds.length === 1 ? "Fund" : "Funds", String(funds.length)],
      ["Share of the fund", held ? `${C.fmt(fig.wEnd, 1)}% at ${C.monthLabel(months[end])}` : `None; last held ${C.monthLabel(months[fig.to])}`],
      ["Figures from", C.monthLabel(months[fig.from])],
      ["Fee", fig.fee.visible ? `${C.fmt(fig.fee.pa, 2)}% a year, ${fig.fee.band.word.toLowerCase()}` : "Not visible"],
      ["Whole record", rec.verdict ? rec.verdict.word : "n/a"],
    ];
    put("mgr-drill-facts", facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${C.esc(v)}</dd></div>`).join(""));
    const name = C.esc(row.name);
    const yr = { pa: true, n: 13 };
    let p;
    if (rec.structure)
      p =
        "Implementation and timing is not a manager: it gathers cash flows, rebalancing and transitions within each class, " +
        "so it has no benchmark of its own to be judged against.";
    else if (!C.isNum(rec.net)) p = `${name} has too few months against its own benchmark to judge.`;
    else {
      p =
        `Over the ${rec.n} months from ${C.longMonth(months[rec.from])}, ${name} returned ${ppFig(rec.net, yr)} against its own benchmark after fees, ` +
        `with tracking error of ${figSpan(`${C.fmt(rec.te, 2)}%`)}: an information ratio of ${figSpan(C.fmt(rec.ir, 2))}. `;
      if (rec.absolute) p += "It is measured against the class benchmark, not one of its own, so it is not judged.";
      else if (rec.n < MGR.FULL) p += "Three years is the least to judge a manager on, so it is too early to say.";
      else if (C.isNum(rec.tNet))
        p += `That is ${C.fmt(Math.abs(rec.tNet), 1)} standard errors ${rec.tNet >= 0 ? "above" : "below"} zero: ${figSpan(rec.verdict.word.toLowerCase(), rec.verdict.tone)}.`;
      if (rec.expect && C.isNum(rec.expect.mean) && !rec.absolute)
        p += ` Allowing for luck, expect about ${figSpan(`${pp(rec.expect.mean)} a year`)} after fees from here, with a ${figSpan(share0(rec.expect.above))} chance it is above zero.`;
      if (rec.halves)
        p += rec.steady
          ? ` It was ${rec.net >= 0 ? "ahead" : "behind"} in both halves of its record.`
          : ` It made ${figSpan(`${pp(rec.halves[0])} a year`)} in the first half of its record and ${figSpan(`${pp(rec.halves[1])} a year`)} in the second.`;
      if (rec.part) p += " Its funds in classes with absolute benchmarks are left out of this record.";
    }
    put("mgr-drill-record", `<p>${p}</p>`);
    const tf = MGR.timeframes(M, row.ids, all.e);
    // Longer windows that hold no more months than the one before them would only dilute the same figures.
    const chain = ["1y", "3y", "5y", "all"];
    const same = (k) => {
      let at = chain.indexOf(k);
      const n = tf[k].fig.n;
      while (at > 0 && tf[chain[at - 1]] && tf[chain[at - 1]].fig && tf[chain[at - 1]].fig.n === n) at--;
      return at >= 0 && chain[at] !== k ? chain[at] : null;
    };
    const wins = MGR.WINDOWS.map((k) => {
      const x = tf[k];
      const label = `<th class="text" scope="row">${MGR_WIN[k]}</th>`;
      if (!x || !x.fig || !x.fig.n) return `<tr>${label}<td colspan="7" class="text muted">${x ? "Not held" : "Before manager figures"}</td></tr>`;
      const first = same(k);
      if (first) return `<tr>${label}<td colspan="7" class="text muted">Held ${x.fig.n} months; see ${MGR_WIN[first].toLowerCase()}</td></tr>`;
      const g = { fig: x.fig };
      return (
        `<tr>${label}${mgrOwn(g, "r", x.w)}${mgrOwn(g, "b", x.w)}${mgrOwn(g, "rel", x.w)}${vaCell(x.fig.va)}${usdCell(x.fig.usd)}` +
        `${mgrTe(x.fig.risk)}${num(x.fig.risk && x.fig.risk.ir, 2)}</tr>`
      );
    }).join("");
    put(
      "mgr-drill-windows",
      `<caption class="visually-hidden">${name} over each window</caption><thead><tr><th class="text" scope="col">Window</th><th scope="col">Return</th>` +
        `<th scope="col">Own benchmark</th><th scope="col">Relative</th><th scope="col">To the fund, pp</th><th scope="col">$m</th>` +
        `<th scope="col">Tracking error</th><th scope="col">Information ratio</th></tr></thead><tbody>${wins}</tbody>`
    );
    const fundRow = (l) => {
      const on = C.isNum(l.fig.wEnd) && l.fig.wEnd > 0;
      const span = `${C.monthLabel(months[l.fig.from])} to ${on ? "now" : C.monthLabel(months[l.fig.to])}`;
      return (
        `<tr><th class="text" scope="row">${C.esc(l.name)}<span class="sub">${C.esc(shortName(M.byKey.get(l.cls)))}</span></th><td class="text">${span}</td>` +
        `${pctCell(on ? l.fig.wEnd : null, 2)}${vaCell(l.fig.va)}${mgrOwn(l, "rel", all.w)}${mgrTe(l.fig.risk)}` +
        `${l.fig.fee.visible ? pctCell(l.fig.fee.pa, 2) : `<td>${NA}</td>`}</tr>`
      );
    };
    put(
      "mgr-drill-funds",
      `<caption class="visually-hidden">${name}'s funds</caption><thead><tr><th class="text" scope="col">Fund</th><th class="text" scope="col">Held</th>` +
        `<th scope="col">Weight</th><th scope="col">To the fund, pp a year</th><th scope="col">Relative, a year</th><th scope="col">Tracking error</th>` +
        `<th scope="col">Fee, % a year</th></tr></thead><tbody>${funds.map(fundRow).join("")}</tbody>`
    );
    put(
      "mgr-drill-notes",
      C.esc(
        `Every window ends at ${C.longMonth(months[end])}; figures over windows longer than a year are rates a year. Tracking error and information ratio ` +
          "for windows under a year use the 12 months to the month; a window longer than a manager's record covers its record only. " +
          `The funds table runs over everything since ${C.monthLabel(months[M.first])}. A manager's funds, co-investments and mandates are grouped under one name` +
          (row.classes.length > 1 ? ", across each asset class it runs." : ".")
      )
    );
  }

  /* The managers' charts: what each kind added over the window, how their relative returns move together, their fees
     and records against the risk they take, and one manager's story since it was first held. */
  const MGR_NONE = "Not enough months of manager figures in the window";
  const MGR_PATHS = [
    { key: "external", cls: "line-return", dot: "dot-return", label: "External managers", labelCls: "label-return", word: "external managers" },
    { key: "internal", cls: "line-dash", dot: "dot-dash", label: "VFMC strategies", word: "VFMC strategies" },
    { key: "structure", cls: "line-thin", dot: "dot-thin", label: "Implementation", word: "implementation and timing" },
  ];
  const MGR_KIND_SAY = { external: "external manager", internal: "VFMC strategy", structure: "implementation" };
  // A line chart with nothing to draw says why.
  function mgrBlank(ch, text) {
    ch.plot.innerHTML = "";
    ch.geom = null;
    ch.series = null;
    ch.unnamed = null;
    ch.hover = null;
    ch.readout.innerHTML = text;
  }
  const mgrEnds = {
    toMonth: () => null,
    toJ() {
      const g = this.geom;
      return g ? g.i1 : null;
    },
    ends() {
      const g = this.geom;
      return g ? [g.i0, g.i1] : [0, L];
    },
    limits() {
      return this.ends();
    },
  };

  if ($("mgr-paths-chart"))
    chart("mgrPaths", "mgr-paths", {
      ...mgrEnds,
      kind: "line",
      preview: true,
      shown: [],
      parts(j) {
        const out = [{ text: C.monthLabel(months[j]) }];
        this.shown.forEach((l, k) => {
          const v = C.at(this.series && this.series[k], j);
          if (C.isNum(v)) out.push({ text: `${l.word} ${signedMoney(v * 1e6)}`, tone: signTone(v) });
        });
        return out;
      },
      idle: () => MGR_NONE,
      draw() {
        const f = mgrFrame();
        let p = null;
        try {
          p = f.w && f.tab ? MGR.paths(MGR_MODEL, f.w, f.scope || null) : null;
        } catch (err) {
          console.error(err);
          p = null;
        }
        const i0 = f.w ? Math.max(0, f.w.i0 - 1) : 0;
        const i1 = f.w ? f.w.i1 : 0;
        const moves = (v) => {
          for (let j = i0; j <= i1; j++) if (C.isNum(v[j]) && Math.abs(v[j]) > 0) return true;
          return false;
        };
        this.shown = p ? MGR_PATHS.filter((l) => moves(p[l.key])) : [];
        if (!this.shown.length) {
          mgrBlank(this, MGR_NONE);
          return;
        }
        this.series = this.shown.map((l) => p[l.key].map((v) => (C.isNum(v) ? v / 1e6 : null)));
        if (this.hover != null && (this.hover < i0 || this.hover > i1)) this.hover = null;
        const vals = [0];
        this.series.forEach((s) => {
          for (let k = i0; k <= i1; k++) if (C.isNum(s[k])) vals.push(s[k]);
        });
        const scale = C.niceScale(...C.extent(vals), 5);
        const W = plotWidth(this);
        const out = G.lines({
          series: this.shown.map((l, k) => ({ v: this.series[k], cls: l.cls, label: l.label, labelCls: l.labelCls || "", dot: l.dot })),
          i0, i1, W, H: chartHeight(W), scale, ticks: windowTicks(i0, i1, W), half,
        });
        this.plot.innerHTML = out.svg;
        this.geom = out.geom;
        this.unnamed = out.unnamed;
      },
    });

  if ($("mgr-corr-chart"))
    chart("mgrCorr", "mgr-corr", {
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
        const d = mgrCorrData();
        const { p, q } = this.geom.cells[k];
        const v = d.rho[p][q];
        return [
          { text: `${C.esc(mgrFull(d.items[p]))} and ${C.esc(mgrFull(d.items[q]))}` },
          { text: C.isNum(v) ? `correlation ${C.signed(v, 2)}` : "too few months in common" },
          { text: `${d.count[p][q]} months` },
        ];
      },
      idle() {
        const d = mgrCorrData();
        return d && d.average && C.isNum(d.average.mean)
          ? `<b>Average between these managers</b> · ${C.signed(d.average.mean, 2)} · ${d.average.pairs} pairs`
          : "";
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
        const d = mgrFrame().tab ? mgrCorrData() : null;
        if (!d) {
          this.plot.innerHTML = "";
          this.geom = null;
          this.readout.innerHTML = "Too few managers with a year of figures in common";
          return;
        }
        const W = plotWidth(this);
        const out = G.dotMatrix({ labels: d.labels, rho: d.rho, W, half });
        this.plot.innerHTML = out.svg;
        this.geom = out.geom;
      },
    });

  // Each manager in each asset class with a relative benchmark and a year of figures, placed by its tracking error
  // and `y`, coloured by the class's family; the eight largest by weight are named.
  function mgrPoints(f, y, keep) {
    const pts = mgrMapRows(f)
      .filter((r) => keep(r) && C.isNum(r.fig.risk.te) && C.isNum(y(r)))
      .map((r) => ({ row: r, x: r.fig.risk.te, y: y(r), cls: `fam-${MGR_MODEL.byKey.get(r.cls).family}`, label: "", pick: mgrPickKey(r) }));
    const top = pts.slice(0, 8);
    const said = new Map();
    top.forEach((p) => said.set(mgrLabel(p.row), (said.get(mgrLabel(p.row)) || 0) + 1));
    top.forEach((p) => {
      const name = mgrLabel(p.row);
      p.label = said.get(name) > 1 ? mgrClip(`${name} ${shortName(MGR_MODEL.byKey.get(p.row.cls))}`, 26) : mgrClip(name, 16);
    });
    return pts;
  }
  function mgrScatter(ch, pts, empty, opts) {
    ch.pts = pts;
    fencePoints(ch, pts);
    if (!pts.length) {
      ch.plot.innerHTML = "";
      ch.geom = null;
      ch.readout.innerHTML = empty;
      return;
    }
    const W = plotWidth(ch);
    const out = G.scatter({
      points: pts.map((p) => ({ x: p.x, y: p.y, edgeX: p.edgeX, edgeY: p.edgeY, label: p.label, cls: p.cls })),
      W, H: mapHeight(W), half, ...opts,
    });
    ch.plot.innerHTML = out.svg;
    ch.geom = out.geom;
  }

  if ($("mgr-fee-map-chart"))
    chart("mgrFeeMap", "mgr-fee-map", {
      ...PICK,
      pts: [],
      off: false,
      say(k) {
        const p = this.pts[k];
        const x = p.row.fig;
        const out = [
          { text: C.esc(mgrFull(p.row)) },
          { text: `fee ${C.fmt(x.fee.pa, 2)}% a year` },
          { text: `tracking error ${C.fmt(x.risk.te, 2)}%` },
        ];
        if (C.isNum(x.fee.breakEven)) out.push({ text: `needs an information ratio of ${C.fmt(x.fee.breakEven, 2)} to earn it` });
        if (C.isNum(x.risk.alpha)) out.push({ text: `net alpha ${pp(x.risk.alpha)} a year`, tone: toneOf(x.risk.alpha, "period") });
        out.push({ text: x.fee.band.word.toLowerCase(), tone: x.fee.band.tone });
        if (p.off) out.push({ text: "off the scale, drawn at its edge" });
        return out;
      },
      draw() {
        mgrScatter(
          this,
          mgrPoints(mgrFrame(), (r) => r.fig.fee.pa, (r) => r.pkind === "external" && r.fig.fee.visible),
          "No external manager shows a fee with a year of figures",
          {
            rays: [{ s: MGR.FAIR, label: "Fair fee" }, { s: MGR.RICH, label: "Rich fee" }],
            zones: [{ text: "Rich for the risk", corner: "tl" }, { text: "Fair for the risk", corner: "br" }],
            xTitle: "Tracking error, % a year",
            yTitle: "Fee, % a year",
          }
        );
      },
    });

  if ($("mgr-ir-map-chart"))
    chart("mgrIrMap", "mgr-ir-map", {
      ...PICK,
      pts: [],
      off: false,
      say(k) {
        const p = this.pts[k];
        const x = p.row.fig.risk;
        const out = [
          { text: C.esc(mgrFull(p.row)) },
          { text: MGR_KIND_SAY[p.row.pkind] || "manager" },
          { text: `net alpha ${pp(x.alpha)} a year`, tone: toneOf(x.alpha, "period") },
          { text: `tracking error ${C.fmt(x.te, 2)}%` },
        ];
        if (C.isNum(x.ir)) out.push({ text: `information ratio ${C.fmt(x.ir, 2)}` });
        out.push({ text: `${x.n} months` });
        if (p.off) out.push({ text: "off the scale, drawn at its edge" });
        return out;
      },
      draw() {
        mgrScatter(this, mgrPoints(mgrFrame(), (r) => r.fig.risk.alpha, () => true), "No manager has a year of figures against its own benchmark", {
          rays: [0.5, -0.5],
          xTitle: "Tracking error, % a year",
          yTitle: "Net alpha against own benchmark, % a year",
        });
      },
    });

  const MGR_STORY = {
    cum: { cls: "line-return", dot: "dot-return" },
    roll: { cls: "line-return", dot: "dot-return" },
    dd: { cls: "line-dd-alpha", dot: "dot-return", area: "dd-alpha-area" },
  };
  if ($("mgr-story-chart"))
    chart("mgrStory", "mgr-story", {
      ...mgrEnds,
      kind: "line",
      preview: true,
      measure: "cum",
      empty: MGR_NONE,
      parts(j) {
        const out = [{ text: C.monthLabel(months[j]) }];
        const v = C.at(this.series && this.series[0], j);
        if (!C.isNum(v)) return out;
        if (this.measure === "cum") out.push({ text: `value added to the fund ${signedMoney(v * 1e6)}`, tone: signTone(v) });
        else if (this.measure === "roll") out.push({ text: `12 months against its own benchmark ${pp(v)}`, tone: toneOf(v, "period") });
        else out.push(v < -0.005 ? { text: `relative return ${C.fmt(-v, 2)}% below its high`, tone: "behind" } : { text: "relative return at its high" });
        return out;
      },
      idle() {
        return this.empty;
      },
      draw() {
        const blank = (text) => {
          this.empty = text;
          mgrBlank(this, text);
        };
        const got = mgrPicked();
        if (!got) return blank("No manager figures for this month");
        const { row, all } = got;
        const fig = row.fig;
        let s = null;
        try {
          s = C.isNum(fig.from) ? MGR.story(MGR_MODEL, all.w, row.ids) : null;
        } catch (err) {
          console.error(err);
          s = null;
        }
        if (!s) return blank(MGR_NONE);
        const held = C.isNum(fig.wEnd) && fig.wEnd > 0;
        const i0 = Math.max(0, Math.max(all.w.i0, fig.from) - 1);
        const i1 = held ? all.w.i1 : Math.min(all.w.i1, fig.to);
        this.measure = state.mgrStory;
        let v;
        if (this.measure === "cum") v = s.cum.map((x) => (C.isNum(x) ? x / 1e6 : null));
        else if (this.measure === "roll") v = s.roll.slice();
        else {
          // The fall is from the best so far, which is where it stood before its first month.
          v = s.dd.slice();
          let k = i0;
          while (k <= i1 && !C.isNum(v[k])) k++;
          if (k <= i1 && k - 1 >= i0) v[k - 1] = 0;
        }
        let any = false;
        for (let j = i0; j <= i1 && !any; j++) any = C.isNum(v[j]);
        if (!any || i1 - i0 < 1)
          return blank(
            this.measure === "roll"
              ? "Fewer than 12 months against its own benchmark, so no rolling year yet"
              : this.measure === "dd"
                ? "No months with both a return and its own benchmark"
                : MGR_NONE
          );
        if (this.hover != null && (this.hover < i0 || this.hover > i1)) this.hover = null;
        this.series = [v];
        const W = plotWidth(this);
        const H = chartHeight(W);
        const ticks = windowTicks(i0, i1, W);
        const st = MGR_STORY[this.measure];
        let out;
        if (this.measure === "dd") out = G.underwater({ series: [{ v, cls: st.cls, area: st.area, dot: st.dot }], i0, i1, W, H, ticks });
        else {
          const vals = [0];
          for (let j = i0; j <= i1; j++) if (C.isNum(v[j])) vals.push(v[j]);
          out = G.lines({ series: [{ v, cls: st.cls, label: "", dot: st.dot }], i0, i1, W, H, scale: C.niceScale(...C.extent(vals), 5), ticks, half });
        }
        this.empty = MGR_NONE;
        this.plot.innerHTML = out.svg;
        this.geom = out.geom;
        this.unnamed = out.unnamed;
      },
    });

  /* The Managers tab, drawn for the chosen month, window and asset class. */
  function renderManagers() {
    const M = MGR_MODEL;
    if (state.mgrScope && !M.byKey.has(state.mgrScope)) state.mgrScope = "";
    const f = mgrFrame();
    [
      ["mgr-window", "data-mwin", state.mgrWin],
      ["mgr-level", "data-mlevel", state.mgrLevel],
      ["mgr-league-level", "data-mlevel", state.mgrLevel],
      ["mgr-risk-level", "data-mrlevel", state.mgrRiskLevel],
      ["mgr-lens", "data-mlens", state.mgrLens],
      ["mgr-story-measure", "data-mstory", state.mgrStory],
    ].forEach(([id, attr, v]) => $(id) && press($(id), attr, v));
    const sel = $("mgr-scope-select");
    if (sel && !sel.options.length) {
      const run = new Set(M.lines.map((l) => l.cls));
      sel.innerHTML =
        '<option value="">All asset classes</option>' +
        M.classes.filter((c) => run.has(c.key)).map((c) => `<option value="${C.esc(c.key)}">${C.esc(c.name)}</option>`).join("");
    }
    if (sel) sel.value = state.mgrScope;
    officialNote("mgr-provisional-note", f.e, "manager figures are measured to");
    mgrWindowsTable(f);
    mgrBasis(f);
    const on = !!(f.w && f.tab);
    MGR_SECTIONS.forEach((s) => {
      const el = $(`mgr-${s}`);
      if (el && s !== "brief") el.hidden = !on;
    });
    if (!on) {
      put(
        "mgr-statement",
        `<p>${C.esc(
          `No manager figures cover the ${MGR_WIN[state.mgrWin].toLowerCase()} to ${C.longMonth(months[f.e])}. They start in ${C.longMonth(months[M.first])}; choose a shorter window or a later month.`
        )}</p>`
      );
      Object.keys(mgrBars).forEach((k) => delete mgrBars[k]);
      return;
    }
    mgrBrief(f);
    mgrBridge(f);
    mgrClasses(f);
    mgrRank(f);
    mgrRisk(f);
    mgrLeague(f);
    mgrFees(f);
    mgrLayers(f);
    mgrDrill();
    if ($("mgr-layers")) $("mgr-layers").hidden = !!f.scope;
  }

  /* The managers' bars, drawn once their cells have a width. */
  function mgrFill(id, attr, draw, scale) {
    const table = $(id);
    if (!table) return;
    const cells = table.querySelectorAll(`td.bar-cell[data-${attr}]`);
    if (!cells.length) return;
    const W = cellWidth(cells[0]);
    cells.forEach((td) => (td.innerHTML = draw(td.getAttribute(`data-${attr}`), W) || ""));
    const axis = table.querySelector(`td[data-${attr}-axis]`);
    if (axis) axis.innerHTML = scale ? axisSvg(scale, W) : "";
  }
  const mgrScale = (vals) => C.niceScale(...C.extent([0, ...vals]), 4);
  function fillManagerBars() {
    const b = mgrBars.bridge;
    if (b && b.length) {
      const scale = mgrScale(b.flatMap((r) => [r.start, r.end]));
      mgrFill("mgr-bridge-table", "mb", (k, W) => (b[Number(k)] ? G.waterfallBar(b[Number(k)], scale, W) : ""), scale);
    }
    const c = mgrBars.classes;
    if (c) {
      const scale = mgrScale([...c.rows, c.total]);
      const bar = (v, W, total) => G.classBar({ v, scale, cls: `wf wf-${signTone(v) || "even"}`, W, total });
      mgrFill("mgr-classes-table", "mc", (k, W) => (k === "total" ? bar(c.total, W, true) : bar(c.rows[Number(k)], W, false)), scale);
    }
    const r = mgrBars.rank;
    if (r && r.scale) {
      const bar = (k, W) =>
        G.classBar({ v: (r[k[0]] || [])[Number(k.slice(1))], scale: r.scale, cls: `wf wf-${k[0] === "u" ? "ahead" : "behind"}`, W });
      mgrFill("mgr-rank-up", "mr", bar, null);
      mgrFill("mgr-rank-down", "mr", bar, null);
    }
    const t = mgrBars.risk;
    if (t && t.scale) {
      mgrFill(
        "mgr-risk-table",
        "mt",
        (k, W) => {
          const x = k === "total" ? { ...t.total, cls: "te-other", total: true } : t.rows[Number(k)];
          return x ? G.teBar({ scaled: x.scaled, contribution: x.contribution, scale: t.scale, cls: x.cls, W, total: !!x.total }) : "";
        },
        t.scale
      );
    }
  }

  // The managers' charts name what they can; the legends key the rest.
  const MGR_OPEN_HINT = '<span class="screen-only">Click a dot, or press Enter on it, to open that manager below.</span>';
  function renderManagerLegends() {
    const pin = (cls) => ICON(`<circle class="${cls}" cx="6" cy="6" r="4.5"/>`, 12);
    const r = mgrBars.risk;
    put(
      "mgr-risk-legend",
      r && r.scale
        ? key(ICON('<rect class="te-scaled te-other" x="0.75" y="1.75" width="12.5" height="8.5"/>'), "On its own, scaled by weight") +
            key(ICON('<rect class="te-part te-other" x="0" y="3.5" width="14" height="5"/>'), "Contribution to the total") +
            (r.broken
              ? key(ICON('<rect class="te-part te-other" x="0" y="3.5" width="22" height="5"/><path class="bar-break" d="M8 11 11 1M11.5 11 14.5 1"/>', 22), "Beyond the scale, cut short")
              : "") +
            "<span class=\"legend-note\">Both in percentage points a year, on the scale at the foot, coloured by the asset class's family, grey where a manager " +
            "spans classes. A contribution left of zero offsets the rest.</span>"
        : ""
    );
    if (charts.mgrPaths)
      put(
        "mgr-paths-legend",
        `<span class="legend-note">Each line is named at its end: running totals in $m from the start of the window of what each added to the whole fund${
          state.mgrScope ? " through this asset class" : ""
        }. ${HINT}</span>`
      );
    if (charts.mgrCorr) {
      const d = mgrFrame().tab ? mgrCorrData() : null;
      const gaps = !!d && d.rho.some((row, p) => row.some((v, q) => q < p && !C.isNum(v)));
      put(
        "mgr-corr-legend",
        key(pin("m-pos"), "Moved together") +
          key(pin("m-neg"), "Moved apart") +
          (gaps ? key(ICON('<line class="m-none" x1="3" x2="9" y1="6" y2="6"/>', 12), "Too few months in common") : "") +
          `<span class="legend-note">Each manager's return less its own benchmark, month by month. A dot's area is the size of the correlation; one filling its cell is a correlation of 1. ${PICK_HINT}</span>`
      );
    }
    const maps = [charts.mgrFeeMap, charts.mgrIrMap].filter(Boolean);
    if (maps.length) {
      const fams = new Set();
      maps.forEach((ch) => (ch.pts || []).forEach((p) => fams.add(MGR_MODEL.byKey.get(p.row.cls).family)));
      put(
        "mgr-fees-legend",
        [...fams].map((fm) => key(swatchSpan(fm), FAMILY[fm] || C.esc(fm))).join("") +
          (maps.some((ch) => ch.off) ? key(pin("pt te-other pt-off"), "Off the scale, drawn at its edge") : "") +
          '<span class="legend-note">Each dot is a manager in one asset class, coloured by the class&#39;s family; the largest are named. ' +
          "Left, a fee under the fair line is at most a tenth of the tracking error and one over the rich line more than 0.15 of it. " +
          `Right, the lines from zero mark information ratios of 0.5 and ${C.MINUS}0.5. ${PICK_HINT} ${MGR_OPEN_HINT}</span>`
      );
    }
    if (charts.mgrStory) {
      const m = state.mgrStory;
      const k =
        m === "dd"
          ? key(box("dd-alpha-area") + sample("line-dd-alpha"), "Below its best relative return")
          : key(sample("line-return"), m === "cum" ? "Value added to the whole fund, $m" : "Return less its own benchmark, 12 months, pp");
      const note = {
        cum: "Summed from the month before it was first held.",
        roll: "Each point is the 12 months to that month.",
        dd: "How far its return against its own benchmark is below its best so far; the dot marks the deepest fall.",
      }[m];
      put("mgr-story-legend", `${k}<span class="legend-note">${note} ${HINT}</span>`);
    }
  }

  // Opens one manager's page, and takes the reader there when asked from elsewhere on the tab.
  function mgrDrillTo(k, jump) {
    if (!k) return;
    state.mgrPick = k;
    renderAll();
    if (!jump) return;
    const el = $("mgr-drill");
    if (!el) return;
    const still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
    const sel = $("mgr-pick-select");
    if (sel) sel.focus({ preventScroll: true });
  }

  function bindManagers() {
    const panel = $("panel-managers");
    const group = (id, attr, field, motion) => {
      if (!$(id)) return;
      segmented($(id), attr, (v) => {
        if (state[field] === v) return;
        state[field] = v;
        renderAll();
        if (motion) settle();
      });
    };
    group("mgr-window", "data-mwin", "mgrWin", true);
    group("mgr-level", "data-mlevel", "mgrLevel", false);
    group("mgr-league-level", "data-mlevel", "mgrLevel", false);
    group("mgr-risk-level", "data-mrlevel", "mgrRiskLevel", false);
    group("mgr-lens", "data-mlens", "mgrLens", true);
    if ($("mgr-story-measure"))
      segmented($("mgr-story-measure"), "data-mstory", (v) => {
        if (state.mgrStory === v) return;
        state.mgrStory = v;
        renderCharts();
      });
    const scope = $("mgr-scope-select");
    if (scope)
      scope.addEventListener("change", () => {
        state.mgrScope = scope.value;
        state.mgrOpen.clear();
        renderAll();
        settle();
      });
    const pick = $("mgr-pick-select");
    if (pick) pick.addEventListener("change", () => mgrDrillTo(pick.value, false));
    // Buttons drawn into the tables: open a row, open a manager, show every row, look within a class, or change window.
    const refocus = (sel) => {
      const b = panel.querySelector(sel);
      if (b) b.focus();
    };
    panel.addEventListener("click", (e) => {
      const t = e.target.closest("button[data-open], button[data-pick], button[data-all], button[data-scope], button[data-mgo]");
      if (!t || !panel.contains(t)) return;
      const d = t.dataset;
      if (d.open != null) {
        if (state.mgrOpen.has(d.open)) state.mgrOpen.delete(d.open);
        else state.mgrOpen.add(d.open);
        renderAll();
        refocus(`button[data-open="${CSS.escape(d.open)}"]`);
      } else if (d.pick != null) {
        mgrDrillTo(d.pick, true);
      } else if (d.all != null) {
        state.mgrAll = !state.mgrAll;
        renderAll();
        refocus("#mgr-league-more:not([hidden])");
      } else if (d.scope != null) {
        const k = d.scope;
        state.mgrScope = state.mgrScope === k ? "" : k;
        state.mgrOpen.clear();
        renderAll();
        settle();
        refocus(`button[data-scope="${CSS.escape(k)}"]`);
      } else if (d.mgo != null && MGR_WIN[d.mgo] && d.mgo !== state.mgrWin) {
        const k = d.mgo;
        state.mgrWin = k;
        renderAll();
        settle();
        refocus(`button[data-mgo="${k}"]`);
      }
    });
    // A dot on either map opens its manager: clicked, or chosen with the arrow keys and Enter.
    ["mgrFeeMap", "mgrIrMap"].forEach((name) => {
      const ch = charts[name];
      if (!ch) return;
      ch.plot.addEventListener("click", (e) => {
        const p = ch.geom ? svgPoint(ch, e) : null;
        const k = p ? ch.pickAt(p) : null;
        if (k != null && ch.pts[k]) mgrDrillTo(ch.pts[k].pick, true);
      });
      ch.fig.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" || ch.hover == null || !ch.pts[ch.hover]) return;
        e.preventDefault();
        mgrDrillTo(ch.pts[ch.hover].pick, true);
      });
    });
  }

  /* ---------- The asset mix: what to hold for more return at today's risk, within the IRMP's limits ---------- */

  const WHY_WORD = {
    range: "IRMP range", assumed: "within 10pp of policy", step: "a step at each review", liquidity: "unlisted pace", reserve: "liquid reserve",
  };
  const PACE_WORD = { semi: "Semi-liquid", illiquid: "Unlisted" };
  const LENS_WORD = { irmp: "IRMP assumptions", record: "the record alone" };
  const moneyOr = (v) => (C.isNum(v) ? C.money(v) : "n/a");
  const PORT_IDS = ["port-gain-table", "port-basis-line", "port-brief-notes", "port-moves-lede", "port-moves-table", "port-moves-notes",
    "port-budget-lede", "port-budget-table", "port-budget-notes"];

  function renderPortfolio() {
    const lenses = PORT.lenses(DATA);
    if (!lenses.includes(state.lens)) state.lens = lenses[0];
    $("port-lens-control").hidden = lenses.length < 2;
    if ($("port-lens")) press($("port-lens"), "data-lens", state.lens);
    const e = officialAt(state.i);
    const em = C.longMonth(months[e]);
    officialNote("port-provisional-note", e, "the mix is worked out at");
    whenPlanned(e);
    const entry = planned(e, state.lens);
    if (!entry) {
      put(
        "port-statement",
        entry === undefined
          ? '<p class="pending">Working out the asset mix…</p>'
          : `<p>${C.esc(`Too few asset classes have the record and the limits to move at ${em}, so there is no mix to suggest.`)}</p>`
      );
      PORT_IDS.forEach((id) => put(id, ""));
      return;
    }
    const { inp, plan } = entry;
    const g = plan.gain;
    const sleeve = `the ${C.fmt(plan.s, 0)}% of the fund that can move`;
    const sure = plan.moves.filter((m) => m.sure).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
    const paras = [];
    if (sure.length) {
      // Moves can hold up one by one while the mix as a whole wins too rarely to act on.
      const weak = !(plan.odds.better >= PORT.AGREE);
      paras.push(
        C.esc("The suggested mix could add an expected ") + figSpan(`${moneyOr(g.dollars)} a year`, weak ? "" : signTone(g.dollars)) +
          C.esc(`, ${C.signed(g.geo, 2)}pp a year on ${sleeve}, at no more than today's volatility.`)
      );
      const range = `the middle 80% runs from ${moneyOr(plan.odds.dollars.low)} to ${moneyOr(plan.odds.dollars.high)} a year.`;
      paras.push(
        weak
          ? C.esc("It beats today's mix in only ") + figSpan(share0(plan.odds.better)) +
              C.esc(` of ${plan.draws} resamples of the record, short of the ${C.fmt(PORT.AGREE * 100, 0)}% needed to act; ${range}`)
          : C.esc("It beats today's mix in ") + figSpan(share0(plan.odds.better)) + C.esc(` of ${plan.draws} resamples of the record; ${range}`)
      );
      paras.push(C.esc(`Moves that hold up: ${sure.slice(0, 3).map((m) => `${m.name} ${C.signed(m.delta, 1)}pp`).join(", ")}${sure.length > 3 ? ", and more below" : ""}.`));
    } else {
      paras.push(
        C.esc(`No move holds up in ${C.fmt(PORT.AGREE * 100, 0)}% of resamples of the record, so it does not yet support changing today's mix.`)
      );
      if (C.isNum(g.dollars))
        paras.push(C.esc(`The average of the resampled mixes would add ${moneyOr(g.dollars)} a year, within the noise.`));
    }
    put("port-statement", paras.map((h) => `<p>${h}</p>`).join(""));

    const row = (label, f, cls = "") =>
      `<tr${cls ? ` class="${cls}"` : ""}><th class="text" scope="row">${C.esc(label)}</th>${num(f(plan.now), 2)}${num(f(plan.suggest), 2)}` +
      `${signedCell(f(plan.suggest) - f(plan.now), 2)}</tr>`;
    put(
      "port-gain-table",
      `<caption class="visually-hidden">Today's mix against the suggested mix, % a year on ${C.esc(sleeve)}</caption>` +
        '<thead><tr><th class="text" scope="col">% a year</th><th scope="col">Today</th><th scope="col">Suggested</th><th scope="col">Change</th></tr></thead><tbody>' +
        row("From asset class returns", (x) => x.beta) + row("From alpha", (x) => x.alpha) + row("Less volatility drag", (x) => x.geo - x.ret) +
        row("Expected return", (x) => x.geo, "total") + row("Volatility", (x) => x.vol) + row("Tracking error", (x) => x.te) +
        "</tbody>"
    );
    put(
      "port-basis-line",
      C.esc([`Expected returns from ${LENS_WORD[plan.lens] || plan.lens}`, `on ${sleeve}`, `official figures to ${em}`].join(" · "))
    );
    const names = (list) => list.join(", ");
    const desm = inp.desmoothed.map((k) => inp.names[inp.keys.indexOf(k)]).filter(Boolean);
    const notes = [
      plan.lens === "irmp"
        ? `<p><b>Expected returns</b> take each asset class's market return from the IRMP's assumptions${C.isNum(plan.horizon) ? ` over their ${C.fmt(plan.horizon, 0)}-year horizon` : ""}, ` +
          "and add the alpha its record shows, shrunk toward zero by how long and how steady that record is.</p>"
        : "<p><b>Expected returns</b> come from the record alone: each asset class's market return and alpha, each shrunk toward the average to allow for luck.</p>",
      (plan.lens === "irmp"
        ? "<p><b>Risk</b> of each asset class's market return comes from the IRMP's volatilities and correlations; the risk of alpha, and how alphas move together, come from the record. "
        : "<p><b>Risk</b> comes from the record. " +
          (desm.length ? `Returns of ${C.esc(names(desm))} are desmoothed, as their valuations lag markets and would otherwise look safer than they are. ` : "")) +
        "The optimiser looks for the most expected return at no more than today's volatility, not for more risk.</p>",
      "<p><b>Limits.</b> Each class stays within its IRMP range, moves at most a step at each review and keeps a liquid reserve; unlisted classes move only as fast as they can be bought or sold." +
        (C.isNum(plan.liquidity.dollars) && plan.liquidity.dollars > 0
          ? ` That pace costs an expected ${C.esc(C.money(plan.liquidity.dollars))} a year against moving anywhere in the ranges at once.`
          : "") +
        "</p>",
    ];
    if (inp.fixed.length)
      notes.push(
        `<p><b>Held as they are:</b> ${C.esc(names(inp.fixed.map((x) => `${x.name} (${C.fmt(x.w, 1)}%)`)))}, with too short a record or no assumed return to plan with.</p>`
      );
    notes.push("<p>A prompt for the investment committee, not an instruction: it rests on past returns and assumptions, and counts no transition costs or tax.</p>");
    put("port-brief-notes", notes.join(""));

    // Each class's move, the largest first; classes that hold last.
    const moves = plan.moves.slice().sort((a, b) => (b.dir !== 0) - (a.dir !== 0) || Math.abs(b.delta) - Math.abs(a.delta));
    put(
      "port-moves-lede",
      C.esc(
        sure.length
          ? `${sure.length === 1 ? "One move holds" : `${sure.length} moves hold`} up in at least ${C.fmt(PORT.AGREE * 100, 0)}% of resamples of the record to ${em}. The rest are within the noise.`
          : `No move holds up in ${C.fmt(PORT.AGREE * 100, 0)}% of resamples of the record to ${em}, so the record cannot yet tell the suggested mix from today's.`
      )
    );
    put(
      "port-moves-table",
      `<caption class="visually-hidden">Moves for each asset class, % of the fund, ${C.esc(em)}</caption>` +
        '<thead><tr><th class="text" scope="col">Asset class</th><th scope="col">Now %</th><th scope="col">Suggested %</th><th scope="col">Change pp</th>' +
        '<th scope="col">10 to 90% range</th><th scope="col">Resamples agreeing</th><th class="text" scope="col">Limit at this review</th></tr></thead><tbody>' +
        moves
          .map((m) => {
            const change = m.dir === 0 ? '<td class="text">Hold</td>'
              : `<td class="${m.sure ? "" : "muted"}" title="${C.signed(m.delta, 3)}">${C.signed(m.delta, 1)}</td>`;
            const edge = m.edge === "top" ? ", at its top" : m.edge === "floor" ? ", at its floor" : "";
            return (
              `<tr><th class="text" scope="row">${swatchSpan(m.family)}${C.esc(m.name)}` +
              (PACE_WORD[m.pace] ? `<span class="sub">${PACE_WORD[m.pace]}</span>` : "") + "</th>" +
              num(m.now, 1) + num(m.suggest, 1) + change +
              `<td>${C.isNum(m.low) && C.isNum(m.high) ? `${C.fmt(m.low, 1)} to ${C.fmt(m.high, 1)}` : NA}</td>` +
              `<td>${m.dir === 0 || !C.isNum(m.agree) ? NA : share0(m.agree)}</td>` +
              `<td class="text">${C.fmt(m.lo, 1)} to ${C.fmt(m.hi, 1)}%<span class="sub">${C.esc((WHY_WORD[m.why] || m.why) + edge)}</span></td></tr>`
            );
          })
          .join("") +
        "</tbody>"
    );
    put(
      "port-moves-notes",
      `<p><b>Suggested</b> is the average of the best mix in each of ${plan.draws} resamples of the record, so it keeps only moves that hold up across the noise. ` +
        `A move counts when at least ${C.fmt(PORT.AGREE * 100, 0)}% of resamples move the same way by at least ${C.fmt(PORT.STILL, 2)} points; a grey change does not. ` +
        "The range is the middle 80% of the resampled weights.</p>" +
        "<p><b>Limit at this review</b> is the tightest bound on the class now: its IRMP range, a step at each review, the pace unlisted assets can be bought or sold, or the liquid reserve.</p>"
    );

    // Where active risk sits against where the record says skill is.
    const bud = PORT.budget(inp).sort((a, b) => (b.share || 0) - (a.share || 0));
    const gaps = bud.filter((r) => C.isNum(r.gap)).sort((a, b) => b.gap - a.gap);
    const more = gaps[0];
    const less = gaps[gaps.length - 1];
    put(
      "port-budget-lede",
      C.esc(
        more && less && more !== less && more.gap > 0.02 && less.gap < -0.02
          ? `${less.name} takes ${share0(less.share)} of the active risk but shows ${share0(less.fair)} of the skill; ${more.name} takes ${share0(more.share)} and shows ${share0(more.fair)}. Active risk is best spent where skill is.`
          : "Active risk sits roughly where the record says skill is."
      )
    );
    put(
      "port-budget-table",
      `<caption class="visually-hidden">Active risk against skill for each asset class, ${C.esc(em)}</caption>` +
        '<thead><tr><th class="text" scope="col">Asset class</th><th scope="col">Weight %</th><th scope="col">Tracking error %</th>' +
        '<th scope="col">Expected alpha pp a year</th><th scope="col">Information ratio</th><th scope="col">Share of active risk %</th>' +
        '<th scope="col">Share of skill %</th><th scope="col">Gap pp</th></tr></thead><tbody>' +
        bud
          .map(
            (r) =>
              `<tr><th class="text" scope="row">${swatchSpan(r.family)}${C.esc(r.name)}</th>${num(r.w, 1)}${num(r.te, 2)}${alphaCell(r.shrunk, "period")}` +
              `${num(r.ir, 2)}${num(C.isNum(r.share) ? r.share * 100 : null, 0)}${num(C.isNum(r.fair) ? r.fair * 100 : null, 0)}` +
              `${signedCell(C.isNum(r.gap) ? r.gap * 100 : null, 0)}</tr>`
          )
          .join("") +
        "</tbody>"
    );
    put(
      "port-budget-notes",
      "<p><b>Share of active risk</b> is each class's weight times its tracking error, as a share of the total. <b>Share of skill</b> is its share of the positive " +
        "information ratios, using expected alpha: the record's alpha shrunk toward zero for luck. Spending active risk in proportion to skill is Grinold and Kahn's rule for independent managers.</p>" +
        "<p><b>Gap</b> is the share of skill less the share of active risk: positive where a class could take more active risk, negative where it takes more than its record supports. " +
        "It is a prompt to resize managers' risk or index part of a class, not a measure of value on its own.</p>"
    );
  }

  if ($("port-frontier-chart"))
    chart("portFrontier", "port-frontier", {
      ...PICK,
      pts: [],
      off: false,
      saa: false,
      say(k) {
        const p = this.pts[k];
        return [
          { text: p.name },
          { text: `expected return ${C.fmt(p.st.geo, 2)}% a year` },
          { text: `volatility ${C.fmt(p.st.vol, 2)}%` },
          { text: `asset classes ${C.fmt(p.st.beta, 2)}%` },
          { text: `alpha ${C.fmt(p.st.alpha, 2)}%` },
        ];
      },
      draw() {
        const entry = planned(officialAt(state.i), state.lens);
        this.pts = [];
        this.saa = false;
        if (!entry) {
          this.plot.innerHTML = "";
          this.geom = null;
          this.readout.innerHTML = entry === undefined ? "Working out the asset mix…" : "Too few asset classes to work out a mix";
          return;
        }
        const { plan } = entry;
        const c = curvesOf(entry);
        const pts = [
          { name: "Today's mix", label: "Today", cls: "pt-total", st: plan.now },
          { name: "Suggested mix", label: "Suggested", cls: "fam-overlay", st: plan.suggest },
        ];
        if (plan.saa) pts.push({ name: "Strategic mix", label: "Strategic", cls: "fam-cash", st: plan.saa });
        this.pts = pts.filter((p) => C.isNum(p.st.vol) && C.isNum(p.st.geo));
        this.saa = this.pts.some((p) => p.label === "Strategic");
        const xy = (s) => ({ x: s.vol, y: s.geo });
        const W = plotWidth(this);
        // On a narrow screen the curves' names crowd the dots, and the legend names them anyway.
        const named = W >= 520;
        const out = G.frontier({
          curves: [
            { pts: c.free.map(xy), cls: "line-free", label: named ? "Ranges only" : "" },
            { pts: c.bound.map(xy), cls: "line-mid", label: named ? "Within limits" : "" },
          ],
          points: this.pts.map((p) => ({ x: p.st.vol, y: p.st.geo, label: p.label, cls: p.cls })),
          W, H: mapHeight(W), half, xTitle: "Volatility, % a year", yTitle: "Expected return, % a year",
        });
        this.plot.innerHTML = out.svg;
        this.geom = out.geom;
        if (!out.geom) this.readout.innerHTML = "Not enough to draw";
      },
    });

  function renderPortLegend() {
    const ch = charts.portFrontier;
    if (!ch) return;
    if (!ch.geom) {
      put("port-frontier-legend", "");
      return;
    }
    const pin = (cls) => ICON(`<circle class="${cls}" cx="6" cy="6" r="4.5"/>`, 12);
    put(
      "port-frontier-legend",
      key(sample("line-mid"), "Best mix within this review's limits") + key(sample("line-free"), "Best mix anywhere in the ranges") +
        key(pin("pt pt-total"), "Today") + key(pin("pt fam-overlay"), "Suggested") + (ch.saa ? key(pin("pt fam-cash"), "Strategic") : "") +
        `<span class="legend-note">On the part of the fund that can move. The suggested mix averages the best mix from each resample, so it can sit below the lines. ${PICK_HINT}</span>`
    );
  }

  /* ---------- Overview: the one-page front sheet ----------
     It works nothing out afresh. Every figure is one another tab shows, and each part links to the panel with the detail. */
  let ovScore = null;
  let ovAttr = null;
  let ovDec = [];
  let ovRows = [];
  let ovTipCheck = () => {};
  const tipAttr = (tip, tip2) => (tip ? ` data-tip="${C.esc(tip)}"` : "") + (tip2 ? ` data-tip2="${C.esc(tip2)}"` : "");
  // The page's own tooltip explains each figure, so a cell's native title would only repeat it.
  const noTitle = (h) => h.replace(/ title="[^"]*"/g, "");
  const plain = (x) => (Array.isArray(x) ? INS.text(x) : String(x == null ? "" : x));
  // Names in a sentence ("A", "A and B", "A, B and C"), and a name in the possessive ("Hedge Funds'").
  const listAnd = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
  const own = (name) => (/s$/.test(name) ? `${name}'` : `${name}'s`);
  const ROUNDING = "Net alpha is worked out before rounding, so it can differ by 0.01 from the return less the benchmark as shown.";
  const rounds = (r) =>
    C.isNum(r.r) && C.isNum(r.b) && C.isNum(r.a) && C.fixed(C.fixed(r.r, 2) - C.fixed(r.b, 2), 2) !== C.fixed(r.a, 2);
  // A link to the panel with the detail. `drill` is "tab:panel id"; `set` is a page setting the panel needs, as "key=value".
  function drillLink(drill, html, { set = "", cls = "ov-row-link", tip = "", tip2 = "" } = {}) {
    const [tab, id = ""] = String(drill || "").split(":");
    if (!TABS.includes(tab)) return html;
    return (
      `<a class="${cls}" href="#${tab}" data-drill="${C.esc(`${tab}:${id}`)}"${set ? ` data-set="${C.esc(set)}"` : ""}` +
      `${tipAttr(tip, tip2)}>${html}</a>`
    );
  }
  const OV_DRILL = { month: "returns:statement", fytd: "returns:year", "1y": "returns:record-chart", "3y": "returns:rolling" };
  const OV_TILES = [
    { key: "3y", label: "Net alpha, 3 years", drill: "returns:rolling" },
    { key: "value", label: "Value added, 3 years", drill: "insights:insights-brief" },
    { key: "te", label: "Tracking error, 3 years", drill: "risk:risk-roll-chart", set: "win=3y" },
    { key: "fees", label: "Fees paid", drill: "fees:fee-cum-chart", set: "feeWin=3y" },
  ];
  const LEVEL_WORD = { act: "Act", watch: "Watch", note: "Note", info: "For information" };
  // The watch list's key is short, to sit beside its heading.
  const MARK_WORD = { act: "Act", watch: "Watch", note: "Note", info: "Info" };
  const VERDICT_SHORT = { earning: "Earning", partial: "Below fee", none: "No alpha", early: "Too early", cheap: "Low cost" };
  const ATTR_TIP = {
    selection: "How the class did against its own benchmark, scaled by its weight.",
    allocation: "Holding more or less of each class than its strategic weight, times how its benchmark did against the total benchmark.",
    mix: "What the weighted class benchmarks leave against the total benchmark, with timing and rounding, so the rows add up to the fund's net alpha.",
    vif: "VIF's net alpha in the months before the Vault has asset class data for it.",
    rounding: "The gap between the asset class figures and the Vault's official total, shown rather than hidden.",
  };

  // The last three years of the monthly record to the chosen month, or the first three years when it is earlier.
  function ovWindow() {
    const i1 = Math.min(L, Math.max(state.i, 35));
    return [Math.max(0, i1 - 35), i1];
  }
  if ($("ov-alpha-chart"))
    chart("ovAlpha", "ov-alpha", {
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
        const parts = rba(C.monthLabel(months[j]) + (isProv(j) ? " (provisional)" : ""), r, b);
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
        const [i0, i1] = ovWindow();
        const alpha = t.r.map((r, k) => C.diff(C.at(t.r, k), C.at(t.b, k)));
        this.mean = C.trailingMean(alpha, 12);
        const W = plotWidth(this);
        // On the printed sheet the chart is narrow, so it is drawn taller there to stay legible.
        const H = document.documentElement.classList.contains("ov-measure")
          ? Math.round(Math.min(220, Math.max(150, W * 0.85)))
          : Math.round(Math.min(185, Math.max(130, W * 0.34)));
        const out = G.alphaBars({ months, alpha, i0, i1, sel: state.i, W, H, mean: this.mean, half, prov: isProv });
        this.plot.innerHTML = out.svg;
        this.geom = out.geom;
        this.prov = provIn(i0, i1);
      },
    });

  function renderOverview() {
    const i = state.i;
    const m = months[i];
    const em0 = C.longMonth(m);
    const prov = provOf(i);
    // The official figures run to the last month-end, `e`. While the month is provisional, the figures that stand out
    // from their records are named on the headline, and the official figures to `e` stand beside the estimates.
    const e = officialAt(i);
    const odd = prov ? OV.outliers(DATA, state.key, i) : [];
    const offRows = prov && e !== i ? OV.periods(DATA, state.key, e) : null;
    const oddSum = odd.reduce((s, o) => s + o.pp, 0);
    const oddNames = listAnd(odd.map((o) => o.name));
    // An unlisted asset's daily figure is an estimate; a listed one's is a daily figure still to be confirmed.
    const oddAll = odd.length > 0 && odd.every((o) => o.unlisted);
    const oddWord = (n) => (oddAll ? (n === 1 ? "estimate" : "estimates") : n === 1 ? "daily figure" : "daily figures");
    const v = insightsAt();
    let kpis = v ? v.kpis : null;
    if (!kpis) {
      try {
        kpis = INS.kpis(DATA, state.key, i) || [];
      } catch (err) {
        console.error(err);
        kpis = [];
      }
    }
    const kp = {};
    kpis.forEach((x) => (kp[x.key] = x));
    const target =
      kp["3y"] && C.isNum(kp["3y"].target) ? kp["3y"].target : DATA.policy && C.isNum(DATA.policy.alphaTarget) ? DATA.policy.alphaTarget : null;

    // The headline: the financial year to date, large, beside the four periods on one shared scale.
    const rows = OV.periods(DATA, state.key, i);
    const fy = rows.find((r) => r.key === "fytd");
    const fySpan = C.span(C.fyStart(m), m);
    const against = (d) => (d < 0 ? "behind" : "ahead of");
    const offFy = offRows && C.fyStart(months[e]) === C.fyStart(m) ? offRows.find((r) => r.key === "fytd") : null;
    const off3y = offRows ? offRows.find((r) => r.key === "3y") : null;
    const offWhen = `Official to ${C.monthLabel(months[e])}`;
    // "Of which": the flagged figures are part of the financial year to date above them.
    const flag = odd.length
      ? drillLink(
          "returns:attribution",
          '<span class="ov-mark act" aria-hidden="true"></span>' +
            C.esc(
              odd.length === 1
                ? `Of which ${own(odd[0].name)} ${C.monthName(prov.month)} ${oddWord(1)}`
                : `Of which ${odd.length} ${C.monthName(prov.month)} figures to confirm`
            ) +
            ` <b>${C.esc(pp(oddSum))}</b>`,
          {
            set: "attrPeriod=month",
            cls: "ov-hero-flag",
            tip:
              odd.length === 1
                ? `${own(odd[0].name)} ${oddWord(1)} is ${pp(odd[0].pp)} of ${C.longMonth(prov.month)}'s net alpha, which the financial year to date includes, and stands out from its record.`
                : `The ${oddWord(2)} for ${oddNames} are ${pp(oddSum)} of ${C.longMonth(prov.month)}'s net alpha, which the financial year to date includes, and stand out from their records.`,
            tip2: "Confirm before quoting the month. Opens the month's attribution on the Returns tab.",
          }
        )
      : "";
    put(
      "ov-hero",
      `<p class="ov-hero-label">Financial year to date${prov ? ` <span class="prov-label">${hatchBox("bar-return")}Provisional</span>` : ""}</p>` +
        `<p class="ov-hero-fig${fy.tone ? ` ${fy.tone}` : ""}" tabindex="0"` +
        tipAttr(
          C.isNum(fy.a) ? `Net alpha after fees, ${fySpan}, on a return of ${pct(fy.r)} against the benchmark's ${pct(fy.b)}.` : "",
          "Net alpha is the fund's return after fees less its benchmark's. Dollars are each month's net alpha on the fund's value at the start of that month, added up." +
            (rounds(fy) ? ` ${ROUNDING}` : "")
        ) +
        `>${C.isNum(fy.a) ? `${C.esc(C.signed(fy.a))}<span class="ov-hero-unit">pp</span>` : NA}</p>` +
        `<p class="ov-hero-sub">${C.esc(`${pct(fy.r)} against ${pct(fy.b)}, `)}<span class="ov-nowrap">${C.esc(fySpan)}</span>` +
        (C.isNum(fy.dollars) ? `<br><b>${C.esc(allMillions(Math.abs(fy.dollars)))}</b> ${against(fy.dollars)} the benchmark after fees` : "") +
        (offFy && C.isNum(offFy.a) ? `<br>${C.esc(offWhen)}: <b>${C.esc(pp(offFy.a))}</b>` : "") +
        `</p>${flag}`
    );
    const rowWhat = {
      month: `In ${em0}`,
      fytd: `Financial year to date, ${fySpan}`,
      "1y": `Year to ${em0}`,
      "3y": `3 years to ${em0}, a year`,
    };
    let body = "";
    let anyRound = false;
    rows.forEach((r, n) => {
      const tip = C.isNum(r.a)
        ? `${rowWhat[r.key]}: return ${pct(r.r)}, benchmark ${pct(r.b)}, net alpha ${pp(r.a)}${r.word ? ` (${r.word.toLowerCase()})` : ""}.`
        : `${rowWhat[r.key]}: no figures in the Vault.`;
      const round = rounds(r);
      anyRound = anyRound || round;
      const tip2 = [
        C.isNum(r.dollars)
          ? `${cap(against(r.dollars))} the benchmark by ${allMillions(Math.abs(r.dollars))}${r.annual ? " a year" : ""} after fees${r.partial ? ", leaving out months without figures" : ""}.`
          : "",
        r.key === "3y" && C.isNum(target) ? `The IRMP's target is ${C.signed(target)}pp a year.` : "",
        prov ? `Provisional: ${C.longMonth(prov.month)} is estimated from daily figures until the official month-end figures are in.` : "",
        round ? ROUNDING : "",
      ].filter(Boolean).join(" ");
      // A provisional month marks its return and benchmark, as the Returns tab does. Dollars take the tone of the net
      // alpha they come from, so a period in line is not red for a few dollars.
      const pm = prov ? "p" : "";
      body +=
        `<tr${r.key === "fytd" ? ' class="is-key"' : ""}${tipAttr(tip, tip2)}>` +
        `<th class="text" scope="row">${drillLink(OV_DRILL[r.key], `${C.esc(SHORT_PERIOD[r.key])}${r.annual ? '<span class="sub">a year</span>' : ""}`)}</th>` +
        noTitle(num(r.r, 2, pm)) + noTitle(num(r.b, 2, pm)) + noTitle(alphaCell(r.a, r.kind)) +
        `<td class="bullet-cell" data-ovb="${n}"></td>` +
        (C.isNum(r.dollars) ? `<td${r.tone ? ` class="${r.tone}"` : ""}>${C.esc(signedMoney(r.dollars, allMillions))}</td>` : `<td>${NA}</td>`) +
        "</tr>";
    });
    put(
      "ov-score",
      `<caption class="visually-hidden">Net alpha after fees by period, to ${C.esc(em0)}</caption>` +
        '<thead><tr><th class="text" scope="col">Period</th><th scope="col">Return %</th><th scope="col">Benchmark %</th>' +
        '<th scope="col">Net alpha pp</th><th class="bullet-cell" scope="col"><span class="visually-hidden">Net alpha, drawn to scale</span></th>' +
        '<th scope="col">Value added</th></tr></thead>' +
        `<tbody>${body}</tbody>` +
        '<tfoot><tr class="axis-row"><th scope="row"><span class="visually-hidden">Scale, percentage points</span></th><td></td><td></td><td></td>' +
        '<td class="bullet-cell" data-ovb-axis="1"></td>' +
        (C.isNum(target)
          ? `<td class="ov-target-key">${ICON('<line class="bullet-target" x1="5" x2="5" y1="0" y2="12"/>', 10)}IRMP target</td>`
          : "<td></td>") +
        "</tr></tfoot>"
    );
    ovScore = { rows, target, prov: !!prov };

    // The month in a sentence, and where it sits in the record when it is among the best or worst, once its figures
    // are official: an estimate is not ranked. While it is provisional, the figures that stand out are named.
    const st = C.statement(DATA, state.key, i);
    const rec = st.sentences.findIndex((s) => /^It is the /.test(s));
    // The headline names the figures and their size; the sentence only asks for them to be confirmed.
    const caveat = !odd.length
      ? ""
      : odd.length === 1
        ? `Confirm ${own(odd[0].name)} ${oddWord(1)} before quoting the month.`
        : `Confirm the ${oddWord(2)} for ${oddNames} before quoting the month.`;
    put("ov-statement", [st.html[0] || "", rec > 0 && !prov ? st.html[rec] : "", C.esc(caveat)].filter(Boolean).join(" "));

    // Four tiles: 3 years against the IRMP target, the dollars it added, the risk taken for it, and the fees paid.
    // Each names the month it runs to: the return figures run to the month shown, risk and fees to the last official
    // month. The 3-year figures take the tone the score table gives them, and the dollars are the table's 3-year dollars.
    // While the month is provisional, the return tiles also give the official figure to the last month-end.
    const y3 = rows.find((r) => r.key === "3y");
    const off3yNote =
      off3y && C.isNum(off3y.a)
        ? `${offWhen}: ${pp(off3y.a)}` +
          (C.isNum(target)
            ? C.fixed(off3y.a, 2) < C.fixed(target, 2)
              ? `, ${C.magnitude(target - off3y.a)}pp short of the IRMP target`
              : ", meeting the IRMP target"
            : "")
        : "";
    const tiles = {
      "3y": kp["3y"]
        ? { ...kp["3y"], tone: C.TONE[(C.category(kp["3y"].value, "period") || {}).key] || "", at: i, ...(off3yNote ? { note: off3yNote } : {}) }
        : null,
      value: y3 && C.isNum(y3.dollars)
        ? {
            text: signedMoney(y3.dollars, allMillions), unit: "a year", tone: y3.tone, at: i,
            note:
              off3y && C.isNum(off3y.dollars)
                ? `${offWhen}: ${signedMoney(off3y.dollars, allMillions)} a year`
                : `${cap(against(y3.dollars))} the benchmark by ${allMillions(Math.abs(y3.dollars * 3))} over the 3 years${y3.partial ? ", leaving out months without figures" : ""}`,
          }
        : null,
      te: kp.te ? { ...kp.te, at: e, note: `Information ratio ${C.fmt(kp.te.ir)}` } : null,
      fees: kp.fees ? { ...kp.fees, at: e } : null,
    };
    // How the fees tile's cover is worked out, on the Fees tab's basis: alpha before fees is net alpha plus fees, less
    // what the benchmarks allow for fees.
    const fk = tiles.fees;
    let bridge = "";
    if (fk && [fk.gross, fk.net, fk.fee].every(C.isNum)) {
      const allow = C.isNum(fk.allowance) && C.fixed(fk.allowance, 2) !== 0 ? fk.allowance : 0;
      const adds = C.fixed(C.fixed(fk.net, 2) + C.fixed(fk.fee, 2) - C.fixed(allow, 2), 2) === C.fixed(fk.gross, 2);
      bridge =
        `Alpha before fees was ${pp(fk.gross)} a year: net alpha ${pp(fk.net)}${state.key !== FEE_KEY ? " without franking credits" : ""}, ` +
        `plus fees of ${C.fmt(fk.fee)}pp${allow ? `, less the ${C.fmt(allow)}pp the benchmarks allow for fees` : ""}.` +
        (adds ? "" : " Each figure is rounded on its own.") +
        (C.isNum(fk.netPerYear) ? ` On this basis net alpha was ${signedMoney(fk.netPerYear, allMillions)} a year.` : "");
    }
    const LINE = {
      "3y": `The line is net alpha over 3 years, a year, at each month of the last three years${C.isNum(target) ? `; the dashes are the IRMP's target of ${C.signed(target)}pp` : ""}.`,
      value: "Net alpha after fees in dollars, a year over 3 years. The line is the same figure at each month of the last three years.",
      te: "The line is tracking error over 3 years at each month of the last three years.",
      fees:
        (bridge ? `${bridge} ` : "") +
        "The lines add up alpha before fees (grey) and net alpha (navy) in dollars; the shading between them is the fees." +
        (state.key !== FEE_KEY ? " Fees are measured with franking credits excluded, the basis they are charged on." : ""),
    };
    // The fees tile names its window: 3 years, or every month of fee figures until there are 3 years of them.
    const tileLabel = (d, x) =>
      d.key === "fees" && x.win ? (x.win === "3y" ? "Fees paid, 3 years" : `Fees paid, since ${C.monthLabel(months[x.from])}`) : d.label;
    put(
      "ov-tiles",
      OV_TILES.map((d) => {
        const x = tiles[d.key];
        if (!x)
          return `<div class="ov-tile"><span class="ov-tile-label"><span class="ov-tile-name"><span>${C.esc(d.label)}</span></span></span><span class="ov-tile-note">Not enough months of figures yet</span></div>`;
        const label = tileLabel(d, x);
        const live = x.at === i && !!prov;
        const when = `to ${C.monthLabel(months[x.at])}${live ? ", provisional" : ""}${d.key === "fees" && state.key !== FEE_KEY ? ", franking excluded" : ""}`;
        const tip = `${label}, ${when}: ${x.text}${unitOf(x.unit)}.${x.note ? ` ${x.note}.` : ""}`;
        // The fees link opens the window the tile shows.
        const set = d.key === "fees" ? `feeWin=${x.win || (feeFrame("3y").w ? "3y" : "all")}` : d.set || "";
        return drillLink(
          d.drill,
          `<span class="ov-tile-label"><span class="ov-tile-name"><span>${C.esc(label)}</span><span class="ov-asof">${live ? hatchBox("bar-return") : ""}${C.esc(when)}</span></span>` +
            '<span class="ov-tile-go" aria-hidden="true">→</span></span>' +
            `<span class="ov-tile-fig${x.tone ? ` ${x.tone}` : ""}">${C.esc(x.text)}<small>${C.esc(unitOf(x.unit).trim())}</small></span>` +
            `<span class="ov-tile-spark" data-ospark="${d.key}" aria-hidden="true"></span>` +
            `<span class="ov-tile-note">${C.esc(x.note || "")}</span>`,
          { set, cls: "ov-tile", tip, tip2: LINE[d.key] }
        );
      }).join("")
    );

    // Where net alpha came from, grouped to fit: the classes that moved it most, then the other effects.
    const p = state.ovPeriod;
    const b = basis();
    const g = OV.groupAttribution(C.attribution(b, p, i));
    ovAttr = null;
    if (!g) {
      const first = firstClose(b, p);
      put("ov-attr-table", "");
      put("ov-attr-prov", "");
      put(
        "ov-attr-foot",
        C.esc(
          first != null && i < first
            ? `Attribution for this period starts in ${C.longMonth(months[first])}, once the Vault has asset class data for it.`
            : `There is no attribution for this period in ${em0}.`
        )
      );
    } else {
      const wrows = C.waterfall(g.items, g.total);
      const ends = [0];
      wrows.forEach((r) => ends.push(r.start, r.end));
      const [lo, hi] = C.extent(ends);
      // A window that takes in a provisional month hatches its bars, as the record does.
      const wprov = !!provIn(firstOf(p, i), i);
      ovAttr = { rows: wrows, scale: C.niceScale(lo, hi, 4), prov: wprov };
      put("ov-attr-prov", wprov ? ` · ${hatchBox("bar-return")}provisional` : "");
      const when = uncap(periodPhrase(p, i));
      let ab = "";
      let group = null;
      let family = null;
      wrows.forEach((row, n) => {
        if (row.kind === "total") return;
        const grp = row.kind === "selection" ? "selection" : "other";
        if (grp !== group) {
          ab += `<tr class="group"><th class="text" colspan="3" scope="colgroup">${grp === "selection" ? "Selection, by asset class" : "Allocation and other effects"}</th></tr>`;
          group = grp;
          family = null;
        }
        const fam = row.family || null;
        const start = grp === "selection" && family !== null && fam !== family;
        family = fam;
        const tip2 = row.members ? `${row.members.map((x) => `${x.label} ${pp(x.value)}`).join(", ")}.` : ATTR_TIP[row.kind] || "";
        ab +=
          `<tr${start ? ' class="family-start"' : ""}${tipAttr(`${row.label}: ${pp(row.value)} of net alpha, ${when}.`, tip2)}>` +
          `<th class="text" scope="row">${swatchSpan(fam)}${drillLink("returns:attribution", C.esc(row.label), { set: `attrPeriod=${p}` })}</th>` +
          `${noTitle(plainSigned(row.value))}<td class="bar-cell" data-ow="${n}"></td></tr>`;
      });
      put(
        "ov-attr-table",
        `<caption class="visually-hidden">Net alpha by source, ${C.esc(C.PERIODS[p].label.toLowerCase())} to ${C.esc(em0)}</caption>` +
          '<thead><tr><th class="text" scope="col">Source</th><th scope="col">pp&nbsp;of&nbsp;fund</th>' +
          '<th class="bar-cell" scope="col"><span class="visually-hidden">Running total</span></th></tr></thead>' +
          `<tbody>${ab}</tbody><tfoot><tr class="total"><th class="text" scope="row">Net alpha</th>` +
          `${noTitle(alphaCell(g.total, kindOf(p)))}<td class="bar-cell" data-ow="${wrows.length - 1}"></td></tr>` +
          '<tr class="axis-row"><th scope="row"><span class="visually-hidden">Scale, percentage points</span></th><td></td>' +
          '<td class="bar-cell" data-ow-axis="1"></td></tr></tfoot>'
      );
      const T = b.total;
      const P = C.PERIODS[p];
      put(
        "ov-attr-foot",
        `The rows add up to <b>${C.esc(pp(g.total))}</b>: ${wprov ? "a provisional" : "an official"} return of ` +
          `${C.esc(pct(C.at(T[P.r], i)))} against the benchmark's ${C.esc(pct(C.at(T[P.b], i)))}.`
      );
    }

    // Each asset class on one line: where its weight sits in its IRMP range, its net alpha, its fees and its share of risk.
    // These rest on the last official month; the suggested moves show only when the decisions include the tilt.
    const tilt = v ? v.decisions.slice(0, 3).some((d) => d.theme === "tilt") : false;
    ovRows = v ? OV.matrix(v.scorecard || [], DATA.policy, { moves: tilt }) : [];
    const ce = v && v.e != null ? v.e : e;
    put(
      "ov-classes-heading",
      ce !== i ? `Asset classes<span class="ov-asof"> · official to ${C.esc(C.monthLabel(months[ce]))}</span>` : "Asset classes"
    );
    if (!ovRows.length) {
      put("ov-class-table", "");
      put("ov-class-legend", C.esc(v ? "No asset class figures for this month." : "The asset class figures could not be worked out for this month."));
    } else {
      const cb = ovRows
        .map((r, n) => {
          const vd = r.verdict || null;
          // A class measured partly against inflation or cash plus a margin keeps its verdict but not its colour: some
          // of its gap is the market rather than the managers.
          const vdTone = vd && vd.tone && !r.plus ? vd.tone : "";
          const tip = `${r.name}: ${pct(r.w, 1)} of the fund against a strategic weight of ${pct(r.saa, 1)}` +
            (r.range ? `, in an IRMP range of ${C.fmt(r.range[0], 1)} to ${C.fmt(r.range[1], 1)}%` : "") +
            (r.status === "outside" ? ", outside it" : r.status === "near" ? ", near its edge" : "") + ".";
          const tip2 = [
            `Net alpha ${pp(r.fytd)} in the financial year to ${C.monthLabel(months[ce])} and ${pp(r.y3)} a year over the 3 years to then.`,
            vd ? (C.isNum(r.fee) ? `Fee ${C.fmt(r.fee)}pp a year: ${vd.word.toLowerCase()}.` : `Fees: ${vd.word.toLowerCase()}.`) : "",
            r.plus ? "Its benchmark is inflation or cash plus a margin in part, so some of any gap is the market rather than the managers." : "",
            C.isNum(r.teShare) ? `${share0(r.teShare)} of the fund's tracking error over 3 years.` : "",
            C.isNum(r.to) ? `The suggested asset mix would take it to ${C.fmt(r.to, 1)}%.` : "",
          ].filter(Boolean).join(" ");
          // The range drawing is for the eye; a screen reader hears its facts with the weight.
          const said = [
            C.isNum(r.saa) ? `strategic ${C.fmt(r.saa, 1)}%` : "",
            r.range ? `IRMP range ${C.fmt(r.range[0], 1)} to ${C.fmt(r.range[1], 1)}%` : "",
            r.status === "outside" ? "outside it" : r.status === "near" ? "near its edge" : "",
            C.isNum(r.to) ? `suggested ${C.fmt(r.to, 1)}%` : "",
          ].filter(Boolean).join(", ");
          return (
            `<tr${tipAttr(tip, tip2)}><th class="text" scope="row">${swatchSpan(r.family)}` +
            `${drillLink("returns:classes", C.esc(r.name), { set: "classPeriod=fytd" })}</th>` +
            (C.isNum(r.w)
              ? `<td>${C.fmt(r.w, 1)}${said ? `<span class="visually-hidden">, ${C.esc(said)}</span>` : ""}</td>`
              : `<td>${NA}</td>`) +
            `<td class="rg-cell" data-org="${n}"></td>` +
            noTitle(alphaCell(r.fytd, "period")) + noTitle(alphaCell(r.y3, "period")) +
            (vd ? `<td class="text${vdTone ? ` ${vdTone}` : ""}">${C.esc(VERDICT_SHORT[vd.key] || vd.word)}</td>` : `<td class="text">${NA}</td>`) +
            `<td>${C.esc(share0(r.teShare))}</td></tr>`
          );
        })
        .join("");
      // The columns leave out the overlay and any class the fund does not hold, so their header tips say what the rows
      // add up to.
      const sumW = ovRows.reduce((s, r) => s + (C.isNum(r.w) ? r.w : 0), 0);
      const sumTE = ovRows.reduce((s, r) => s + (C.isNum(r.teShare) ? r.teShare : 0), 0);
      const wTip = `Each class's share of the fund. Shown here they add up to ${pct(sumW, 1)}: the overlay, and any class the fund does not hold, are left out.`;
      const teTip =
        "Each class's share of the fund's tracking error over 3 years, after diversification, so a share can be below zero. " +
        `Shown here they add up to ${share0(sumTE)}; the overlay, allocation, any class no longer held and other effects carry the rest.`;
      put(
        "ov-class-table",
        `<caption class="visually-hidden">Asset classes at ${C.esc(C.longMonth(months[ce]))}</caption>` +
          `<thead><tr><th rowspan="2" class="text" scope="col">Asset class</th><th rowspan="2" scope="col" tabindex="0"${tipAttr(wTip)}>` +
          '<span class="tip-mark">Weight</span><span class="sub">%</span></th>' +
          '<th rowspan="2" class="rg-cell" scope="col">Weight in IRMP range</th>' +
          '<th colspan="2" scope="colgroup" class="group-head">Net alpha pp</th>' +
          '<th rowspan="2" class="text" scope="col">Fees<span class="sub">alpha vs fee</span></th>' +
          `<th rowspan="2" scope="col" tabindex="0"${tipAttr(teTip)}><span class="tip-mark">Risk</span><span class="sub">TE share</span></th></tr>` +
          `<tr><th scope="col">FYTD${ce !== i ? `<span class="sub">to&nbsp;${C.esc(C.monthName(months[ce]))}</span>` : ""}</th>` +
          '<th scope="col">3&nbsp;years<span class="sub">a year</span></th></tr></thead>' +
          `<tbody>${cb}</tbody>`
      );
      const near = ovRows.some((r) => r.status === "near");
      const out = ovRows.some((r) => r.status === "outside");
      const moves = ovRows.some((r) => C.isNum(r.to));
      const covered = ovRows.some((r) => !r.plus && r.verdict && r.verdict.tone === "ahead");
      const short = ovRows.some((r) => !r.plus && r.verdict && r.verdict.tone === "behind");
      const feeKey =
        covered && short
          ? 'Fees in <span class="ahead">blue</span> or <span class="behind">red</span>: alpha before fees covered, or fell short of, the fee, on moderate or strong evidence.'
          : covered
            ? 'Fees in <span class="ahead">blue</span>: alpha before fees covered the fee, on moderate or strong evidence.'
            : short
              ? 'Fees in <span class="behind">red</span>: alpha before fees fell short of the fee, on moderate or strong evidence.'
              : "";
      put(
        "ov-class-legend",
        key(ICON('<rect class="rg-band" x="0" y="2" width="14" height="8" rx="1"/>'), "IRMP range (each row on its own scale)") +
          key(ICON('<line class="rg-saa" x1="5" x2="5" y1="0" y2="12"/>', 10), "Strategic weight") +
          key(ICON('<circle class="rg-dot" cx="6" cy="6" r="4"/>', 12), "Weight") +
          (near ? key(ICON('<circle class="rg-ring" cx="7" cy="6" r="5.2"/><circle class="rg-dot rg-near" cx="7" cy="6" r="3.2"/>'), "Near a limit") : "") +
          (out ? key(ICON('<path class="rg-dot rg-out" d="M7 1.5l5 9h-10z"/>'), "Outside its range") : "") +
          (moves ? key(ICON('<line class="rg-move" x1="1" x2="9" y1="6" y2="6"/><path class="rg-head" d="M13 6l-5 -3.5v7z"/>'), "Suggested move") : "") +
          (feeKey ? `<span class="ov-legend-text">${feeKey}</span>` : "") +
          // Paper has no header tips, so the printed sheet says what the rows add up to.
          `<span class="ov-legend-text print-only">The rows are ${C.esc(pct(sumW, 1))} of the fund and ${C.esc(share0(sumTE))} of its ` +
          "tracking error over 3 years; the overlay and other effects carry the rest.</span>"
      );
    }

    // The three decisions, each with its expected dollars a year and the range they could fall in, how likely the model
    // thinks it is to add value, how strong the record is, how soon it can be made and who makes it.
    ovDec = v ? v.decisions.slice(0, 3) : [];
    // When one person or body decides them all, the note under them says so once rather than each decision repeating it.
    const whos = new Set(ovDec.map((d) => (d.feasibility || {}).who || ""));
    const decider = whos.size === 1 ? [...whos][0] : "";
    // The decisions rest on the official figures: while the month is provisional, the heading says to when, as the
    // asset classes' heading does.
    put(
      "ov-decide-heading",
      COUNT_WORD[ovDec.length] + (ce !== i ? `<span class="ov-asof"> · official to ${C.esc(C.monthLabel(months[ce]))}</span>` : "")
    );
    put(
      "ov-decisions",
      ovDec
        .map((d, k) => {
          const hold = d.theme === "hold";
          const dm = d.dollars || {};
          const f = d.feasibility || {};
          // A hold says why on its face, running on after "No change".
          const why0 = hold && Array.isArray(d.why) && d.why.length ? d.why[0] : null;
          const holdWhy = !why0 ? null
            : Array.isArray(why0) ? (typeof why0[0] === "string" ? [uncap(why0[0]), ...why0.slice(1)] : why0)
            : uncap(String(why0));
          // Each part keeps to one line, so a figure is never split from its words.
          const worth = hold
            ? `No change${holdWhy ? `: ${say(holdWhy)}` : ""}`
            : `<b${C.isNum(dm.mid) && dm.mid < 0 ? ' class="behind"' : ""}>${C.esc(signedMoney(dm.mid, allMillions))}</b> a year expected` +
              (d.theme === "managers" ? " if indexed" : "") +
              (C.isNum(dm.low) && C.isNum(dm.high)
                ? `&nbsp;· <span class="ov-nowrap">80% range ${C.esc(allMillions(dm.low))} to ${C.esc(allMillions(dm.high))}</span>`
                : "");
          const meta = [
            !hold && C.isNum(d.confidence) ? `model: ${C.fmt(d.confidence * 100, 0)}% likely to add value` : "",
            !hold && d.grade ? (d.grade.key === "none" ? "record: not yet clear" : `record: ${d.grade.word.toLowerCase()} evidence`) : "",
            f.how && f.how !== "No change" ? f.how.toLowerCase() : "",
            f.who && !decider ? `${f.who} decides` : "",
          ].filter(Boolean)
            .map((s, j) => `<span class="ov-nowrap">${C.esc(j ? s : cap(s))}</span>`)
            .join("&nbsp;· ");
          // Every "what would change the call" sentence starts with an ordinary word, so it can run on after the colon.
          const change = plain(d.change);
          const tip2 = [
            change ? `What would change the call: ${uncap(change)}` : "",
            d.theme === "managers"
              ? "The chance includes the fee saved by indexing, which is near certain; the evidence grade rates the managers' record after fees alone."
              : "",
            hold ? "" : "Model estimate, before transition costs and tax.",
          ].filter(Boolean).join(" ");
          return (
            `<li${tipAttr(plain(d.action), tip2)}><span class="ov-rank">${k + 1}</span>` +
            `<p class="ov-dec-title">${drillLink("insights:insights-decisions", say(d.title))}</p>` +
            `<p class="ov-dec-worth">${worth}</p>` +
            (hold ? "" : `<div class="ov-dec-bar" data-odb="${k}" aria-hidden="true"></div>`) +
            (meta ? `<p class="ov-dec-meta">${meta}</p>` : "") +
            "</li>"
          );
        })
        .join("")
    );
    put(
      "ov-decide-note",
      C.esc(
        v && v.pending
          ? "Working out the asset mix, which may add a decision…"
          : ovDec.length
            ? [decider ? `For ${decider} to decide.` : "", ovDec.every((d) => d.theme === "hold") ? "" : "Estimates before transition costs and tax."]
              .filter(Boolean).join(" ")
            : "No decision clears the bar."
      )
    );

    // What needs a look, most pressing first. While the month is provisional, the figures that stand out are named,
    // and the IRMP's target is judged on the official 3 years as well.
    const T3 = basis().total;
    let items = OV.watchList({
      rows: ovRows, kpis, checks: DATA.checks || [], provisional: prov, outliers: odd,
      official3y: { value: C.diff(C.at(T3.r3y, e), C.at(T3.b3y, e)), month: months[e] },
    });
    if (!items.some((x) => x.level === "act" || x.level === "watch")) {
      const fine = [];
      if (ovRows.some((r) => r.range)) fine.push("every asset class is inside its IRMP range");
      if (kp["3y"] && C.isNum(kp["3y"].target)) fine.push("net alpha over 3 years meets the IRMP's target");
      items.unshift({ level: "info", key: "clear", parts: [`Nothing needs action this month${fine.length ? `: ${fine.join(" and ")}` : ""}.`], tab: null, drill: null });
      items = items.slice(0, OV.WATCH);
    }
    put(
      "ov-watch-list",
      items
        .map(
          (x) =>
            `<li><span class="ov-mark ${x.level}" aria-hidden="true"></span><span><span class="visually-hidden">${LEVEL_WORD[x.level]}: </span>` +
            `${x.tab ? drillLink(`${x.tab}:${x.drill || ""}`, say(x.parts), { set: x.set || "" }) : say(x.parts)}</span></li>`
        )
        .join("")
    );
    // A key to the marks, for the levels on the list. A list of information alone needs none.
    const levels = OV.LEVELS.filter((l) => items.some((x) => x.level === l));
    put(
      "ov-watch-key",
      levels.some((l) => l !== "info")
        ? levels.map((l) => `<span><span class="ov-mark ${l}"></span>${MARK_WORD[l]}</span>`).join("")
        : ""
    );

    // How far the figures can be trusted, and where they come from. A note explains a difference; it is not a failure.
    // While the month is provisional, the figures that stand out are counted here too, and the pill opens the month's
    // attribution, where they can be checked.
    const trust = $("ov-trust");
    if (trust) {
      const checks = DATA.checks || [];
      const count = (s) => checks.filter((c) => c.status === s).length;
      const [pass, notes, warn] = [count("pass"), count("note"), count("warn")];
      // Figures to confirm take the act mark, as on the headline; a check that needs a look, the warning colour.
      trust.classList.toggle("is-act", odd.length > 0);
      trust.classList.toggle("is-warn", warn > 0 && !odd.length);
      put(
        "ov-trust",
        C.esc(
          (!checks.length ? "Checks" : warn ? `${warn} ${warn === 1 ? "check needs" : "checks need"} a look` : `${checks.length} checks · none fail`) +
            (odd.length ? ` · ${odd.length} ${oddWord(odd.length)} to confirm` : "")
        )
      );
      const oddTip = !odd.length
        ? ""
        : odd.length === 1
          ? ` ${own(odd[0].name)} ${oddWord(1)} for ${C.longMonth(prov.month)} stands out from its record: confirm it before quoting the month.`
          : ` The ${oddWord(2)} for ${oddNames} for ${C.longMonth(prov.month)} stand out from their records: confirm them before quoting the month.`;
      trust.setAttribute(
        "data-tip",
        (checks.length
          ? `The figures are checked against the Vault's own published figures. ${pass} pass; ${notes} ${notes === 1 ? "is a note, which explains" : "are notes, which explain"} a difference rather than a failure; ${warn ? `${warn} ${warn === 1 ? "needs" : "need"} a look` : "none needs a look"}.`
          : "No checks against the Vault have been run.") + oddTip
      );
      if (odd.length) {
        trust.setAttribute("data-drill", "returns:attribution");
        trust.setAttribute("data-set", "attrPeriod=month");
        trust.setAttribute("data-tip2", "Opens the month's attribution on the Returns tab.");
      } else {
        trust.setAttribute("data-drill", "returns:checks");
        trust.removeAttribute("data-set");
        trust.setAttribute("data-tip2", "Opens the checks at the foot of the Returns tab.");
      }
    }
    // The months covered, and how far the provisional one runs, are in the as-at line above the page, on screen and in print.
    put(
      "ov-sources",
      C.esc(
        [
          "BNY Data Vault",
          "after fees",
          franked() ? "ESS franking credits included" : "ESS franking credits excluded",
          anyRound ? "net alpha worked out before rounding" : "",
          "internal use only",
        ]
          .filter(Boolean)
          .join(" · ")
      )
    );
    ovTipCheck();
  }

  // The small drawings, once the page has laid out: each needs the width of its cell.
  function fillOverview() {
    const score = $("ov-score");
    if (score && ovScore) {
      const vals = [0];
      ovScore.rows.forEach((r) => C.isNum(r.a) && vals.push(r.a));
      if (C.isNum(ovScore.target)) vals.push(ovScore.target);
      const [lo, hi] = C.extent(vals);
      const scale = C.niceScale(lo, hi, 4);
      const cells = score.querySelectorAll("td[data-ovb]");
      const W = cells.length ? cellWidth(cells[0]) : 120;
      cells.forEach((td) => {
        const r = ovScore.rows[Number(td.dataset.ovb)];
        td.innerHTML = r ? G.bulletBar({ v: r.a, scale, W, target: r.key === "3y" ? ovScore.target : null, prov: ovScore.prov, kind: r.kind }) : "";
      });
      const ax = score.querySelector("td[data-ovb-axis]");
      if (ax && scale) ax.innerHTML = axisSvg(scale, W);
    }
    const at = $("ov-attr-table");
    if (at && ovAttr && ovAttr.scale) {
      const cells = at.querySelectorAll("td[data-ow]");
      const W = cells.length ? cellWidth(cells[0]) : 120;
      cells.forEach((td) => {
        const row = ovAttr.rows[Number(td.dataset.ow)];
        td.innerHTML = row ? G.waterfallBar(row, ovAttr.scale, W, 20, ovAttr.prov) : "";
      });
      const ax = at.querySelector("td[data-ow-axis]");
      if (ax) ax.innerHTML = axisSvg(ovAttr.scale, W);
    }
    const ct = $("ov-class-table");
    if (ct) {
      ct.querySelectorAll("td[data-org]").forEach((td) => {
        const r = ovRows[Number(td.dataset.org)];
        if (!r) return;
        td.innerHTML = G.rangeGlyph({
          lo: r.range ? r.range[0] : null, hi: r.range ? r.range[1] : null, saa: r.saa, w: r.w, to: r.to,
          W: cellWidth(td), H: 18, status: r.status,
        });
      });
    }
    const bars = [...document.querySelectorAll("#ov-decisions [data-odb]")];
    if (bars.length) {
      const vals = [0];
      ovDec.forEach((d) => {
        const dm = d.dollars || {};
        [dm.low, dm.mid, dm.high].forEach((x) => C.isNum(x) && vals.push(x));
      });
      const [lo, hi] = C.extent(vals);
      const scale = C.niceScale(lo, hi, 4);
      bars.forEach((el) => {
        const d = ovDec[Number(el.dataset.odb)];
        const dm = (d && d.dollars) || {};
        el.innerHTML = G.rangeBar({ low: dm.low, mid: dm.mid, high: dm.high, scale, W: Math.max(120, Math.round(el.clientWidth)) });
      });
    }
    const t = basis().total;
    const i = state.i;
    const e = officialAt(i);
    document.querySelectorAll("#ov-tiles [data-ospark]").forEach((el) => {
      const W = Math.max(60, Math.round(el.clientWidth));
      const H = Math.max(20, Math.round(el.clientHeight) || 34);
      const k = el.dataset.ospark;
      let svg = "";
      if (k === "3y") {
        const s = OV.rolling3y(t);
        const i0 = Math.max(0, i - 35);
        const zone = provZone((j) => j, s, i0, i);
        svg = G.spark({ series: [{ v: s, dot: true }], i0, i1: i, W, H, ref: ovScore ? ovScore.target : null, band: { v: s }, zone });
      } else if (k === "value") {
        // Dollars a year over 3 years at each month, as the tile's figure, so the line ends on it.
        const i0 = Math.max(0, i - 35);
        const s = t.r.map(() => null);
        for (let j = Math.max(i0, 35); j <= i; j++) {
          const d = OV.dollars(t, j - 35, j);
          if (C.isNum(d.value)) s[j] = d.value / 3;
        }
        svg = G.spark({ series: [{ v: s, dot: true }], i0, i1: i, W, H, band: { v: s }, zone: provZone((j) => j, s, i0, i) });
      } else if (k === "te") {
        const s = rollOf().te3 || [];
        const end = Math.min(e, LW);
        svg = G.spark({ series: [{ v: s, dot: true }], i0: Math.max(0, end - 35), i1: end, W, H, zero: false });
      } else if (k === "fees") {
        let f = feeFrame("3y");
        if (!(f.w && f.tab && f.tab.total && f.tab.total.n >= 2)) f = feeFrame("all");
        if (f.w && f.tab && f.tab.total && f.tab.total.n >= 2) {
          const fb = DATA.bases[FEE_KEY].total;
          const cum = FEES.cumulative({ r: fb.r, b: fb.b, bmv: fb.bmv }, DATA.fees.total, f.w.i0, f.w.i1, L + 1);
          svg = G.spark({
            series: [{ v: cum.gross, cls: "gross" }, { v: cum.net }],
            i0: Math.max(0, f.w.i0 - 1), i1: f.w.i1, W, H,
            band: { v: cum.net, against: cum.gross, cls: "spark-wedge" },
          });
        }
      }
      el.innerHTML = svg;
    });
    if (charts.ovAlpha && $("ov-alpha-legend"))
      put(
        "ov-alpha-legend",
        key(box("bar-ahead"), "Ahead") + key(box("bar-behind"), "Behind") + key(box("bar-even"), "In line") +
          key(sample("line-mean"), "12-month average") + (charts.ovAlpha.prov ? key(hatchBox("bar-even"), "Provisional") : "") +
          key(ICON('<path class="sel-mark" d="M7 10l-4.5 -7h9z"/>'), C.esc(C.monthLabel(months[state.i])))
      );
  }

  // One tooltip for the page, and links that open the panel with the detail. A tip opens against the figure the pointer
  // meets, beside the pointer, and then stays put, so the pointer can move into it to read it; it goes a moment after
  // the pointer leaves both, at once on Escape or a click elsewhere, and from the keyboard when focus moves on.
  function bindOverview() {
    const tip = $("ov-tip");
    const panel = $("panel-overview");
    if (!tip || !panel) return;
    const roots = [panel, $("ov-controls")].filter(Boolean);
    let owner = null;
    let described = null;
    let timer = null;
    const stay = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    const hide = () => {
      stay();
      if (described) described.removeAttribute("aria-describedby");
      owner = null;
      described = null;
      tip.hidden = true;
    };
    const later = () => {
      if (!timer && !tip.hidden) timer = setTimeout(hide, 300);
    };
    const show = (el) => {
      stay();
      if (owner === el && !tip.hidden) return true;
      hide();
      const a = el.getAttribute("data-tip");
      if (!a) return false;
      const b = el.getAttribute("data-tip2");
      tip.innerHTML = `<p>${C.esc(a)}</p>${b ? `<p>${C.esc(b)}</p>` : ""}`;
      // Over the navy decisions panel the tip turns light, so it does not merge into the panel behind it.
      tip.classList.toggle("on-navy", !!el.closest(".ov-decide"));
      tip.hidden = false;
      owner = el;
      return true;
    };
    // Above the figure, or below it where the window runs out, and always inside the window. From the pointer, the tip
    // touches the figure beside the pointer's line, so the pointer can still move straight up or down to the next row,
    // and moving towards the tip takes it in; from the keyboard or a tap, it starts at the figure's left edge.
    const place = (el, x = null) => {
      tip.style.left = "0px";
      tip.style.top = "0px";
      const vw = document.documentElement.clientWidth;
      const vh = document.documentElement.clientHeight;
      const w = tip.offsetWidth;
      const h = tip.offsetHeight;
      const r = el.getBoundingClientRect();
      const gap = x === null ? 6 : -1;
      const left = x === null ? r.left : x + 12 + w <= vw - 8 ? x + 12 : x - 12 - w;
      let top = r.top - h - gap;
      if (top < 8) top = r.bottom + gap;
      tip.style.left = `${Math.round(Math.max(8, Math.min(left, vw - w - 8)))}px`;
      tip.style.top = `${Math.round(Math.max(8, Math.min(top, vh - h - 8)))}px`;
    };
    const tipOf = (t) => (t instanceof Element ? t.closest("[data-tip]") : null);
    const keyed = () => owner && owner.contains(document.activeElement);
    roots.forEach((root) => {
      root.addEventListener("pointerover", (e) => {
        if (e.pointerType === "touch") return;
        if (tip.contains(e.target)) {
          stay();
          return;
        }
        const el = tipOf(e.target);
        if (el && root.contains(el)) {
          const fresh = owner !== el || tip.hidden;
          if (show(el) && fresh) place(el, e.clientX);
        } else if (!keyed()) later();
      });
      root.addEventListener("pointerleave", (e) => {
        if (e.pointerType !== "touch" && !keyed()) later();
      });
      root.addEventListener("focusin", (e) => {
        const el = tipOf(e.target);
        if (!el || !root.contains(el)) {
          hide();
          return;
        }
        const fresh = owner !== el || tip.hidden;
        if (!show(el)) return;
        if (fresh) place(e.target);
        if (described && described !== e.target) described.removeAttribute("aria-describedby");
        described = e.target;
        described.setAttribute("aria-describedby", "ov-tip");
      });
      root.addEventListener("focusout", (e) => {
        if (owner && owner.contains(e.target) && !(e.relatedTarget && owner.contains(e.relatedTarget))) hide();
      });
      // A tap on a figure shows what it means, and a second tap puts it away; a tap on a link follows it.
      root.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" || tip.contains(e.target)) return;
        const el = tipOf(e.target);
        if (!el || e.target.closest("a, button, select, input")) return;
        if (owner === el && !tip.hidden) hide();
        else if (show(el)) place(el);
      });
    });
    // A click or tap anywhere but a figure or the tip puts the tip away.
    document.addEventListener("pointerdown", (e) => {
      if (tip.hidden || !(e.target instanceof Element)) return;
      if (tip.contains(e.target) || e.target.closest("[data-tip]")) return;
      hide();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !tip.hidden) hide();
    });
    // A tip opened from the keyboard follows its figure as the page scrolls, until the figure leaves the window; one
    // opened by the pointer is put away.
    window.addEventListener(
      "scroll",
      () => {
        if (tip.hidden) return;
        const r = keyed() ? document.activeElement.getBoundingClientRect() : null;
        if (r && r.bottom >= 0 && r.top <= document.documentElement.clientHeight) place(document.activeElement);
        else hide();
      },
      { capture: true, passive: true }
    );
    window.addEventListener("resize", () => !tip.hidden && hide());
    $("tabs").addEventListener("click", hide);
    ovTipCheck = () => {
      if (owner && !owner.isConnected) hide();
    };

    // A drill opens the tab, sets what the panel needs, then brings the panel into view and flashes it once.
    const VALID = {
      attrPeriod: (x) => ["month", "fytd", "1y"].includes(x),
      classPeriod: (x) => x in C.PERIODS,
      feeWin: (x) => x in FEE_WIN,
      win: (x) => x in WIN_WORD,
      mgrWin: (x) => x in MGR_WIN,
      mgrPick: (x) => /^p\d+$/.test(x),
      drillClass: (x) => drillClasses().some((c) => c.key === x),
      drillPeriod: (x) => x in DRILL_WIN,
    };
    document.addEventListener("click", (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest("a[data-drill]") : null;
      if (!a) return;
      const [tab, id] = (a.getAttribute("data-drill") || "").split(":");
      if (!TABS.includes(tab)) return;
      e.preventDefault();
      hide();
      (a.getAttribute("data-set") || "").split("&").forEach((pair) => {
        const [k, x] = pair.split("=");
        if (k && VALID[k] && VALID[k](x)) state[k] = x;
      });
      if (tab !== state.tab) showTab(tab);
      else renderAll();
      requestAnimationFrame(() => {
        const el = id ? $(id) : null;
        if (!el || el.closest("[hidden]")) {
          $(`tab-${tab}`).focus();
          return;
        }
        el.scrollIntoView({ block: "start" });
        if (!el.hasAttribute("tabindex") && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) el.setAttribute("tabindex", "-1");
        el.focus({ preventScroll: true });
        if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        el.classList.remove("flash");
        void el.offsetWidth;
        el.classList.add("flash");
        el.addEventListener("animationend", () => el.classList.remove("flash"), { once: true });
      });
    });
  }

  /* The tabs. The address carries the tab (none for the first), so a link or a reload opens the same tab. */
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
    document.body.dataset.tab = tab;
    if (!init && tab !== was) renderAll();
    const want = tab === TABS[0] ? "" : `#${tab}`;
    if (location.hash !== want) {
      try {
        history.replaceState(null, "", want || location.pathname + location.search);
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
    // Links from one tab to another, and the browser's back and forward buttons, change the address.
    window.addEventListener("hashchange", () => {
      const h = location.hash.slice(1);
      const tab = h === "" ? TABS[0] : TABS.includes(h) ? h : null;
      if (!tab || tab === state.tab) return;
      showTab(tab);
      const a = document.activeElement;
      if (!a || a === document.body || a.closest("[hidden]")) $(`tab-${tab}`).focus();
      else $("tabs").scrollIntoView({ block: "nearest" });
    });
    $("tabs").hidden = false;
  }

  /* Print headings: what each section shows, for the printed page. */
  function renderWhen() {
    const m = C.longMonth(months[state.i]);
    const base = ` · ${m}, franking ${franked() ? "included" : "excluded"}`;
    ["statement-when", "year-when", "clients-when"].forEach((id) => put(id, C.esc(base)));
    put("attribution-when", C.esc(`${base} · ${C.PERIODS[state.attrPeriod].label}`));
    put("classes-when", C.esc(`${base} · ${C.PERIODS[state.classPeriod].label}`));
    if ($("class-drill-when")) put("class-drill-when", C.esc(` · ${(MGR_MODEL && (MGR_MODEL.byKey.get(state.drillClass) || {}).name) || ""} · ${MGR_WIN[DRILL_WIN[state.drillPeriod]]}`));
    put("ss-when", C.esc(` · ${m}`));
    const risk = ` · ${C.longMonth(months[riskEnd()])}, ${WIN_WORD[state.win]}, franking ${franked() ? "included" : "excluded"}`;
    ["risk-brief-when", "risk-sources-when", "risk-classes-when", "risk-corr-when", "risk-dd-when", "risk-score-when"].forEach((id) => put(id, C.esc(risk)));
    const ins = ` · ${C.longMonth(months[state.i])}`;
    ["insights-brief-when", "decisions-when", "insights-findings-when", "insights-score-when"].forEach((id) => $(id) && put(id, C.esc(ins)));
    const e = officialAt(state.i);
    const fees = ` · ${C.longMonth(months[e])}, ${FEE_WIN[state.feeWin].toLowerCase()}`;
    ["fees-brief-when", "fees-classes-when", "fees-bridge-when"].forEach((id) => $(id) && put(id, C.esc(fees)));
    const port = ` · ${C.longMonth(months[e])}, ${state.lens === "irmp" ? "long-term assumptions" : "our record"}`;
    ["port-brief-when", "port-moves-when", "port-budget-when"].forEach((id) => $(id) && put(id, C.esc(port)));
    if (OFFERED.managers) {
      const mf = mgrFrame();
      const scope = state.mgrScope ? `, ${MGR_MODEL.byKey.get(state.mgrScope).name}` : "";
      const mgr = ` · ${C.longMonth(months[mf.w ? mf.w.i1 : e])}, ${MGR_WIN[state.mgrWin].toLowerCase()}${scope}`;
      MGR_SECTIONS.forEach((s) => $(`mgr-${s}-when`) && put(`mgr-${s}-when`, C.esc(mgr)));
      // The manager page shows every window, so its printed heading names the manager instead of the window.
      const pk = $("mgr-drill-when") ? mgrPicked() : null;
      if (pk) put("mgr-drill-when", C.esc(` · ${pk.row.name}, ${C.longMonth(months[pk.all.w ? pk.all.w.i1 : pk.all.e])}`));
    }
    if ($("ov-when")) put("ov-when", C.esc(base));
    if ($("ov-attr-when")) {
      const lead = { fytd: "FY to ", "1y": "year to " }[state.ovPeriod] || "";
      put("ov-attr-when", C.esc(` · ${lead}${C.monthLabel(months[state.i])}`));
    }
    // The printed title carries the month, and says when it is still provisional.
    const p = provOf(state.i);
    put("print-title", `&nbsp;against benchmark · ${C.esc(m + (p ? ` (provisional; official to ${C.longMonth(months[officialAt(state.i)])})` : ""))}`);
  }

  function watchWidth() {
    let frame = 0;
    const redraw = () => {
      if (printing || $("content").clientWidth === lastWidth) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(renderCharts);
    };
    if ("ResizeObserver" in window) new ResizeObserver(redraw).observe($("content"));
    else window.addEventListener("resize", redraw);
  }

  // Folded lists print in full; each is put back as it was afterwards. The Overview prints on one A4 landscape page
  // at a set zoom, so its drawings are redrawn at the widths they print at, keeping their labels' size on paper.
  const OV_PRINT_ZOOM = 0.72;
  const OV_PRINT_WIDTH = Math.round(((297 - 2 * 12) / 25.4) * 96 / OV_PRINT_ZOOM);
  let printing = false;
  function printFolds() {
    window.addEventListener("beforeprint", () => {
      document.querySelectorAll("details.fold:not([open])").forEach((d) => {
        d.dataset.wasShut = "1";
        d.open = true;
      });
      if (state.tab !== "overview") return;
      printing = true;
      // The narrow-window layouts give way while the page is measured at the width it prints at.
      document.documentElement.classList.add("ov-measure");
      document.body.style.width = `${OV_PRINT_WIDTH}px`;
      renderCharts();
      document.body.style.width = "";
    });
    window.addEventListener("afterprint", () => {
      document.querySelectorAll("details.fold[data-was-shut]").forEach((d) => {
        d.open = false;
        delete d.dataset.wasShut;
      });
      if (!printing) return;
      printing = false;
      document.documentElement.classList.remove("ov-measure");
      renderCharts();
    });
  }

  asatLine();
  if (OFFERED.overview) $("ov-controls").hidden = false;
  else if ($("ov-controls")) $("ov-controls").remove();
  buildMonthSelect();
  bindControls();
  bindTabs();
  if (OFFERED.overview) bindOverview();
  showTab(state.tab, true);
  $("content").hidden = false;
  $("actions").hidden = false;
  renderMethod();
  renderAll();
  watchWidth();
  printFolds();
})();
