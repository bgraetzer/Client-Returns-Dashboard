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
  const LIM = window.FcimLimits;
  const XA = window.FcimExante;

  const refreshButton = $("refresh-button");
  const refreshStatus = $("refresh-status");
  const refreshNotice = "fcim-refresh-notice";
  function showRefresh(status, message) {
    refreshStatus.dataset.state = status;
    refreshStatus.textContent = message;
    refreshButton.disabled = status === "running";
    refreshButton.textContent = status === "running" ? "Updating..." : "Update data";
  }
  async function checkRefresh() {
    try {
      const response = await fetch("/api/refresh", { cache: "no-store" });
      if (!response.ok) throw new Error("Status unavailable");
      const result = await response.json();
      if (result.status === "running") {
        showRefresh(result.status, result.message);
        window.setTimeout(checkRefresh, 2000);
      } else if (result.status === "success" || result.status === "partial") {
        sessionStorage.setItem(refreshNotice, JSON.stringify(result));
        window.location.reload();
      } else if (result.status === "error") {
        showRefresh(result.status, result.message);
      }
    } catch (error) {
      showRefresh("error", "Cannot reach the dashboard server. Check that it is running, then try again.");
    }
  }
  async function startRefresh() {
    showRefresh("running", "Starting the update...");
    try {
      const response = await fetch("/api/refresh", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
      });
      if (!response.ok && response.status !== 409) throw new Error("Refresh unavailable");
      await checkRefresh();
    } catch (error) {
      showRefresh("error", "Could not start the update: this page isn't served by the dashboard's server. Open it with open_dashboard.cmd in the fcim_dashboard folder.");
    }
  }
  // A page opened as a file can't run the update itself: it moves to the dashboard's server, if one is running on
  // this computer, and starts the update there.
  async function servedUrl() {
    for (let port = 8082; port <= 8090; port++) {
      const stop = new AbortController();
      const timer = window.setTimeout(() => stop.abort(), 800);
      try {
        await fetch(`http://127.0.0.1:${port}/api/info`, { mode: "no-cors", cache: "no-store", signal: stop.signal });
        return `http://127.0.0.1:${port}/index.html`;
      } catch (error) {
        // nothing on this port
      } finally {
        window.clearTimeout(timer);
      }
    }
    return null;
  }
  refreshButton.addEventListener("click", async () => {
    if (location.protocol === "file:") {
      showRefresh("running", "Finding the dashboard's server...");
      const url = await servedUrl();
      if (url) location.href = `${url}?update=1${location.hash}`;
      else showRefresh("error", "The dashboard's server isn't running. Double-click open_dashboard.cmd in the fcim_dashboard folder, then select Update data on the page it opens.");
      return;
    }
    startRefresh();
  });
  const savedNotice = sessionStorage.getItem(refreshNotice);
  const askedToUpdate = new URLSearchParams(location.search).get("update") === "1";
  if (askedToUpdate) history.replaceState(null, "", location.pathname + location.hash);
  if (askedToUpdate && (location.protocol === "http:" || location.protocol === "https:")) {
    startRefresh();
  } else if (savedNotice) {
    sessionStorage.removeItem(refreshNotice);
    const notice = JSON.parse(savedNotice);
    showRefresh(notice.status, notice.message);
  } else if (location.protocol === "http:" || location.protocol === "https:") {
    fetch("/api/refresh", { cache: "no-store" }).then((response) => {
      if (response.ok) return response.json();
      throw new Error("Status unavailable");
    }).then((result) => {
      if (result.status === "running") checkRefresh();
    }).catch(() => {
      showRefresh("error", "Update data requires the dashboard's local server. Restart it and try again.");
    });
  }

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
  // The month the page opens on: the newest month (after an update, the newest of all) that has a whole-fund return, so
  // it opens on figures; a newer month whose fund totals are not in the daily figures yet stays in the month list.
  const FOCUS = (() => {
    const base = DATA.bases["509"] || DATA.bases[Object.keys(DATA.bases)[0]];
    let i = savedNotice ? L : IDX.has(DATA.focusMonth) ? IDX.get(DATA.focusMonth) : L;
    while (i > 0 && base && base.total && Array.isArray(base.total.r) && !C.isNum(base.total.r[i])) i--;
    return i;
  })();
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

  // The manager limits, worked out once from the refresh's exposures; null when there are none or they cannot be read.
  const LIM_MODEL = (() => {
    if (!LIM || !DATA.limits) return null;
    try {
      return LIM.prep(DATA.limits);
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
    exante: !!(XA && DATA.exante && Array.isArray(DATA.exante.snaps) && DATA.exante.snaps.length),
    fees: !!(FEES && DATA.fees && DATA.fees.total && DATA.bases[FEES.KEY]),
    managers: !!MGR_MODEL,
    "mcrf-ac": !!LIM_MODEL,
    "mcrf-wop": !!LIM_MODEL,
    "mcrf-int": !!(LIM_MODEL && LIM_MODEL.teams.length),
    portfolio: !!PORT,
    "client-forecast": true,
  };
  Object.keys(OFFERED).forEach((t) => {
    if (OFFERED[t]) return;
    ["tab-", "panel-"].forEach((p) => {
      const el = document.getElementById(p + t);
      if (el) el.remove();
    });
  });
  const TABS = ["overview", "insights", "returns", "risk", "exante", "fees", "managers", "mcrf-ac", "mcrf-wop", "mcrf-int", "portfolio", "client-forecast"].filter((t) => OFFERED[t]);
  // Links made before the framework's tabs were split still open the right one.
  const TAB_ALIAS = { limits: "mcrf-wop", teams: "mcrf-int", "risk-ex-post": "risk", "risk-ex-ante": "exante" };
  const tabOf = (h) => (TABS.includes(h) ? h : TABS.includes(TAB_ALIAS[h]) ? TAB_ALIAS[h] : null);
  function hashTab() {
    return tabOf(location.hash.slice(1)) || TABS[0];
  }
  const MONTH_SELECTS = ["ov-month-select", "insights-month-select", "month-select", "risk-month-select", "fees-month-select", "mgr-month-select", "ac-month-select", "lim-month-select", "team-month-select", "port-month-select"];
  const STATEMENTS = ["ov-statement", "insights-statement", "statement-text", "risk-statement", "xa-statement", "fees-statement", "mgr-statement", "ac-statement", "lim-statement", "team-statement", "port-statement"];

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
    // The asset classes whose implementation and timing is opened into its parts.
    mgrImpl: new Set(),
    mgrPick: null,
    mgrStory: "cum",
    // The limit tabs: what direct exposure counts (cash left out unless asked for), the asset class looked at, the
    // group up close, whether every group is listed, the what-if scores, the assessments opened, whether earlier
    // assessments are listed, and the teams opened into their strategies.
    limCount: "nocash",
    limCls: null,
    limPick: null,
    limAll: false,
    limWhatIf: {},
    limAssessOpen: new Set(),
    limOld: false,
    // A figure in the whole-of-portfolio table opened to what it is made of ({ gi, which }), the tables of positions
    // showing every row rather than the largest, and the asset class or type each shows alone (by table).
    limX: null,
    limXAll: new Set(),
    limXF: new Map(),
    // A manager's share of its class opened, in the asset-class table, to its funds and mandates (its slot).
    limAcX: null,
    teamOpen: new Set(),
    // The managers (by group) and the teams the framework's tabs show: null for all, else the set chosen.
    limPicked: null,
    teamPicked: null,
    // The Risk ex-ante tab: the date shown (null follows the page's month) and the one compared with (null for the
    // month-end before, "none" for none), the tracking error look-back, the charts' range and measures, the lens and
    // the row it is drilled to, its measure and stress scenario, the search, whether every row shows, the value at
    // risk the kinds of risk split, the teams opened, and the figures last drawn.
    xaDate: null,
    xaCmp: null,
    xaLb: "5Y",
    xaRange: "3",
    xaAbs: "vol",
    xaBridge: "vol",
    xaLens: "cls",
    xaAt: null,
    xaMeasure: "vol",
    xaStress: "gfc",
    xaFind: "",
    xaAll: false,
    xaTypes: "99",
    xaTeamOpen: new Set(),
    xaFrame: null,
    xaBridgeSort: null,
    xaStAll: false,
    xaKr: null,
    xaFxPick: null,
    xaSecFrom: null,
    xaFromActive: null,
    xaShown: null,
    xaMissing: null,
    xaFromI: null,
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
  // A legend's key; the space after it lets a line of keys wrap between them.
  const key = (svg, text) => `<span class="key">${svg}${text}</span> `;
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
      if (IDX.has(p.month)) bits.push(`provisional ${C.longMonth(p.month)} from State Street's daily figures to ${provSpan(p)}` +
        (p.incomplete ? "; fund aggregates unavailable" : ""));
    });
    if (DATA.asat) bits.push(`Vault as at ${C.dateLabel(DATA.asat)}${DATA.updated ? ` (updated ${stamp(DATA.updated)})` : ""}`);
    if (DATA.pulledAt) bits.push(`pulled ${stamp(DATA.pulledAt)}`);
    else if (DATA.generatedAt) bits.push(`built ${stamp(DATA.generatedAt)} from saved Vault extracts`);
    $("asat-line").textContent = bits.join(" · ");
    $("asat-line").title = bits.join(" · ");
  }

  // A table as a CSV file, with a byte-order mark so Excel reads it as UTF-8.
  function saveCsv(rows, name) {
    const url = URL.createObjectURL(new Blob(["\ufeff" + C.toCsv(rows)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function downloadCsv() {
    saveCsv(C.monthlyRows(DATA, state.key), `fcim-vif-monthly-${franked() ? "with" : "without"}-franking-to-${months[L]}${isProv(L) ? "-provisional" : ""}.csv`);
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
      out += `<option value="${i}">${C.longMonth(months[i])}${p ? (p.incomplete ? " · provisional, incomplete" : p.complete ? " · provisional" : " · part month") : ""}</option>`;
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
    if (state.xaDate && state.xaDate.slice(0, 7) !== months[next]) state.xaDate = null;
    state.xaMissing = null;
    state.xaFromI = null;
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
    if ($("panel-mcrf-wop")) bindLimits();
    if ($("panel-mcrf-int")) bindTeams();
    if ($("panel-exante")) bindExante();
    bindTableTools();
    $("print-button").addEventListener("click", () => window.print());
    $("csv-button").addEventListener("click", downloadCsv);
  }

  function renderAll() {
    asatLine();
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
    } else if (state.tab === "exante") {
      renderExante();
    } else if (state.tab === "fees") {
      renderFees();
    } else if (state.tab === "managers") {
      renderManagers();
    } else if (state.tab === "mcrf-ac") {
      renderAcLimits();
    } else if (state.tab === "mcrf-wop") {
      renderLimits();
    } else if (state.tab === "mcrf-int") {
      renderTeams();
    } else if (state.tab === "portfolio") {
      renderPortfolio();
    } else if (state.tab === "client-forecast") {
      renderClientForecast();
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
    foldText();
  }

  /* ---------- Client Returns Forecast ---------- */
  // The client returns dashboard (client_forecast/) in a frame of its own, so its page, styles and data stay its own.
  // It loads the first time the tab opens, and the frame grows to fit the page inside it.
  function renderClientForecast() {
    const frame = $("cf-frame");
    if (!frame || frame.dataset.loaded) return;
    frame.dataset.loaded = "1";
    frame.addEventListener("load", () => {
      let doc;
      try {
        doc = frame.contentDocument;
      } catch (e) {
        return;
      }
      if (!doc || !doc.documentElement) return;
      const fit = () => {
        frame.style.height = `${doc.documentElement.scrollHeight + frame.offsetHeight - frame.clientHeight}px`;
      };
      fit();
      if ("ResizeObserver" in window) new ResizeObserver(fit).observe(doc.body);
    });
    frame.src = "client_forecast/index.html";
  }

  /* ---------- Less text: the numbers lead ---------- */
  // A brief shows its first two paragraphs (or its data-show); a lede of four lines or more shows two; a section's
  // notes wait behind a link. Each opens with a small link and stays open while the page is used. The Overview keeps its one-page layout.
  const unfold = new Set();
  const FOLDABLE = ".statement, .lede, .notes";
  function foldKey(el, kind) {
    if (el.id) return `${kind}:${el.id}`;
    const home = el.closest("section[id]") || el.closest(".panel");
    const all = home ? [...home.querySelectorAll(`.${kind}`)] : [];
    return `${kind}:${home ? home.id : ""}:${all.indexOf(el)}`;
  }
  function foldLink(key, cls, open, label) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `link-button ${cls}`;
    b.dataset.fold = key;
    b.setAttribute("aria-expanded", String(open));
    b.textContent = open ? "Less" : label;
    return b;
  }
  function placeLink(el, where, key, cls, open, label) {
    const near = where === "after" ? el.nextElementSibling : el.previousElementSibling;
    if (near && near.classList.contains(cls) && near.dataset.fold === key) {
      near.setAttribute("aria-expanded", String(open));
      near.textContent = open ? "Less" : label;
      return;
    }
    el[where](foldLink(key, cls, open, label));
  }
  function dropLink(el, where, cls) {
    const near = where === "after" ? el.nextElementSibling : el.previousElementSibling;
    if (near && near.classList.contains(cls)) near.remove();
  }
  let foldWatch = null;
  function foldText() {
    const panel = $(`panel-${state.tab}`);
    if (!panel || state.tab === "overview" || panel.hidden) return;
    panel.querySelectorAll(".statement").forEach((st) => {
      const ps = [...st.children].filter((c) => c.tagName === "P" && !c.classList.contains("stmt-note"));
      const key = foldKey(st, "statement");
      const open = unfold.has(key);
      const show = Number(st.dataset.show) || 2;
      ps.forEach((p, k) => p.classList.toggle("fold-x", k >= show && !open));
      const link = st.querySelector(":scope > .fold-toggle");
      if (ps.length > show) {
        if (link) {
          link.setAttribute("aria-expanded", String(open));
          link.textContent = open ? "Less" : "More";
        } else st.append(foldLink(key, "fold-toggle", open, "More"));
      } else if (link) link.remove();
    });
    panel.querySelectorAll(".lede").forEach((el) => {
      if (!el.textContent.trim() || el.closest("[hidden]")) {
        el.classList.remove("clamp-2");
        dropLink(el, "after", "fold-toggle");
        return;
      }
      // A lede inside a closed drill is already out of the way, and can't be measured.
      if (el.closest("details:not([open])")) return;
      const key = foldKey(el, "lede");
      const open = unfold.has(key);
      el.classList.add("clamp-2");
      // Folding three lines to two and a link saves nothing: only a lede of four lines or more folds.
      const long = el.scrollHeight > el.clientHeight * 1.6 + 2;
      el.classList.toggle("clamp-2", long && !open);
      if (long) placeLink(el, "after", key, "fold-toggle", open, "More");
      else dropLink(el, "after", "fold-toggle");
    });
    panel.querySelectorAll(".notes").forEach((el) => {
      const words = el.textContent.trim().split(/\s+/).filter(Boolean).length;
      const key = foldKey(el, "notes");
      const open = unfold.has(key);
      el.classList.toggle("fold-x", words >= 25 && !open);
      if (words >= 25) placeLink(el, "before", key, "notes-toggle", open, "Notes");
      else dropLink(el, "before", "notes-toggle");
    });
    if (foldWatch) foldWatch.takeRecords();
  }
  // Parts of a tab redraw on their own (a drill, a date's files arriving), so the folds follow whatever is rewritten.
  function watchFolds() {
    if (!("MutationObserver" in window) || foldWatch) return;
    let queued = false;
    const touches = (n) => n.nodeType === 1 && (n.matches(FOLDABLE) || n.querySelector(FOLDABLE) || n.closest(FOLDABLE));
    foldWatch = new MutationObserver((records) => {
      if (queued || !records.some((r) => touches(r.target) || [...r.addedNodes].some(touches))) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        foldText();
      });
    });
    foldWatch.observe($("content"), { childList: true, subtree: true });
    document.addEventListener("click", (e) => {
      const b = e.target.closest && e.target.closest(".fold-toggle, .notes-toggle");
      if (!b) return;
      const key = b.dataset.fold;
      if (unfold.has(key)) unfold.delete(key);
      else unfold.add(key);
      foldText();
    });
    let resizeTimer = 0;
    window.addEventListener("resize", () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(foldText, 150);
    });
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
    } else if (state.tab === "exante") {
      drawExante();
    } else if (state.tab === "fees") {
      fillFeeBridge();
      renderFeeLegends();
    } else if (state.tab === "managers") {
      fillManagerBars();
      renderManagerLegends();
    } else if (state.tab === "mcrf-ac") {
      if (perfNow.ac && $("lim-classes") && !$("lim-classes").hidden) drawContrib("lim-class-perf-plot", perfNow.ac.f, perfNow.ac.items, "The largest managers in the class");
    } else if (state.tab === "mcrf-wop") {
      drawLimitCharts();
    } else if (state.tab === "mcrf-int") {
      drawTeamChart();
    } else if (state.tab === "portfolio") {
      renderPortLegend();
    } else if (state.tab === "returns") {
      fillWaterfall();
      fillClassBars();
      renderLegends();
    } else if (state.tab === "overview") {
      fillOverview();
    }
    if (SORT_PANELS.includes(`panel-${state.tab}`)) tableTools($(`panel-${state.tab}`));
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
    // One short paragraph: where the month's figures come from, and how close the method has come.
    const first = p.complete
      ? `${m}, from State Street's daily figures to ${C.dateLabel(p.asof)}, until the official figures reach the Vault.`
      : `${m} is not over: State Street's daily figures to ${C.dateLabel(p.asof)}, ${p.days} business ${p.days === 1 ? "day" : "days"} in; 1 and 3 year figures wait for the full month.`;
    const late = (p.excluded || []).map((x) => C.dateLabel(x.day));
    const held = late.length
      ? ` ${late.join(" and ")} ${late.length === 1 ? "is" : "are"} left out: State Street's first figures for a day are often corrected the business day after, so the month runs to the latest good day.`
      : "";
    const bt = DATA.backtest || {};
    const acc = bt.accuracy || {};
    const tried =
      (bt.months || []).length && C.isNum(acc["total.r"]) && C.isNum(acc["total.a"])
        ? ` ${C.esc(`Back-tested on ${monthRun(bt.months)}: within ${C.fmt(acc["total.r"])}pp of the total's official return and ${C.fmt(acc["total.a"])}pp of its net alpha; asset classes and clients rougher.`)} <a href="#method">Method</a>`
        : "";
    el.innerHTML = `<p><span class="prov-label">${hatchBox("bar-return")}Provisional</span>${C.esc(first + held)}${tried}${
      id === "provisional-note" && p.assumptions ? ' <a href="#estimate">Assumptions</a>' : ""}</p>`;
  }

  // Under a provisional month: the estimate step by step from State Street's draft figures, and each assumption
  // it rests on, with its size.
  const FROM_WORDS = {
    daily: "State Street's daily benchmark",
    classes: "its asset classes' benchmarks, weighted by SAA",
    fcim: "its own daily benchmark, moved by as much as FCIM's",
    "month-end": "its average over recent official months",
    none: "FCIM's, VIF's and cash's, weighted by their share of the money",
  };
  function renderEstimate() {
    const p = provOf(state.i);
    const a = p && p.assumptions;
    $("estimate").hidden = !a;
    if (!a) return;
    const m = C.longMonth(p.month);
    const t = basis().total;
    const i = state.i;
    const funds = a.funds || {};
    const own = funds[state.key] || [];
    const rows = [...own, ...(funds["505"] || []).filter((f) => !own.some((o) => o.entity === f.entity))];
    const label = new Map(rows.map((f) => [f.entity, f.name]));
    const named = (e) => C.esc(label.get(e) || e);
    put("estimate-heading", `How the estimate for ${C.esc(m)} is made`);
    put(
      "estimate-lede",
      C.esc(`State Street's daily figures are drafts and gross of fees. Each figure below starts from State Street's month-to-date gross return, adds the usual fee and franking step, and is set against a benchmark built as the official one is. ${franked() ? "ESS franking credits included" : "ESS franking credits excluded"}.`)
    );
    const body = rows.map((f) => {
      const total = f.name === "Total";
      const r = total ? C.at(t.r, i) : f.r;
      const b = total ? C.at(t.b, i) : f.b;
      let from = FROM_WORDS[f.from] || "";
      if ((f.from === "classes" || f.from === "fcim") && C.isNum(f.dailyB)) from += ` (State Street's own: ${C.fmt(f.dailyB)}%)`;
      return `<tr><th class="text" scope="row">${C.esc(f.name || f.entity)}</th>${num(f.gross)}` +
        `<td title="${C.signed(f.fee, 4)}">${C.signed(f.fee, 3)}</td>${num(r)}${num(b)}${alphaCell(C.diff(r, b))}` +
        `<td class="text">${C.esc(from)}</td></tr>`;
    });
    put(
      "estimate-table",
      `<caption class="visually-hidden">Estimate for ${C.esc(m)}, from State Street's draft figures</caption>` +
        '<thead><tr><th class="text" scope="col">Holding</th><th scope="col">Draft gross return %</th>' +
        '<th scope="col">Fees and franking pp</th><th scope="col">Estimated return %</th><th scope="col">Benchmark %</th>' +
        '<th scope="col">Net alpha pp</th><th class="text" scope="col">Benchmark from</th></tr></thead>' +
        `<tbody>${body.join("")}</tbody>`
    );

    const from = C.longMonth(a.from);
    const pct = (v) => `${C.signed(v)}%`;
    const list = [];
    list.push(`<strong>Draft figures.</strong> State Street's daily figures (preliminary) to ${C.esc(C.dateLabel(p.asof))}: ${p.days} business ${p.days === 1 ? "day" : "days"}${
      p.complete ? ", the whole month" : `, ${Math.round(p.share * 100)}% of the month`}. The Vault does not have the official figures for ${C.esc(m)} yet.`);
    (p.excluded || []).forEach((x) => list.push(`<strong>${C.esc(C.dateLabel(x.day))} left out.</strong> ${C.esc(x.reason)}; the month runs to the latest good day.`));
    const days = (o) => Object.entries(o || {}).map(([e, d]) => `${named(e)} (${d.length} ${d.length === 1 ? "day" : "days"})`).join(", ");
    if (Object.keys(p.rebuilt || {}).length)
      list.push(`<strong>Worked out from their parts.</strong> State Street had not computed ${days(p.rebuilt)}, so those days are their holdings' returns weighted by value.`);
    if (Object.keys(p.mended || {}).length)
      list.push(`<strong>Replaced from their parts.</strong> State Street computed ${days(p.mended)} before the holdings they are made of were final.`);
    const fees = rows.map((f) => f.fee).filter(C.isNum);
    if (fees.length)
      list.push(`<strong>Fees and franking.</strong> Each holding's draft gross return has added to it its average gap between its official return on this basis and its official gross return over the last ${a.gapMonths} official months to ${C.esc(from)}${
        p.complete ? "" : ", scaled by the share of the month gone"}: ${C.signed(Math.min(...fees), 3)} to ${C.signed(Math.max(...fees), 3)}pp here.`);
    const fcim = rows.find((f) => f.from === "classes" && C.isNum(f.dailyB));
    list.push(`<strong>Benchmarks.</strong> FCIM's and VIF's are their asset classes' benchmarks weighted by SAA at ${C.esc(from)}, which is how the official ones are made${
      fcim ? `; State Street's own daily figure for ${C.esc(fcim.name)} (${pct(fcim.dailyB)}) is not used, as against ${pct(fcim.b)}` : ""}. Each client's is its own daily benchmark moved by as much as FCIM's. The total's is FCIM's, VIF's and cash's, weighted by their share of the money.`);
    const me = a.monthEndBench || [];
    list.push(me.length
      ? `<strong>Benchmarks set only at month end</strong>, estimated at their average over the last ${a.benchMonths} official months${p.complete ? "" : ", scaled by the share of the month gone"}: ${me.map((x) => `${C.esc(x.name)} ${pct(x.b)}`).join("; ")}.`
      : "<strong>Benchmarks set only at month end:</strong> none this month.");
    const skip = new Set(rows.filter((f) => f.from === "classes" || f.from === "none").map((f) => f.entity));
    const filled = (a.benchFilled || []).filter((x) => !skip.has(x.entity));
    if (filled.length) {
      const top = filled.slice(0, 8).map((x) => `${C.esc(x.name)} ${x.days}`).join(", ");
      list.push(`<strong>Days with no daily benchmark yet</strong> count at the holding's own return, so add no alpha that day: ${filled.length} ${filled.length === 1 ? "holding" : "holdings"}, most days first: ${top}${filled.length > 8 ? ", …" : "."}`);
    }
    list.push(`<strong>Carried forward.</strong> SAA, the asset class structure and which holdings make up each fund are as at ${C.esc(from)}, the latest official month; opening and closing values are State Street's first and last daily figures.`);
    const gone = a.noDaily || [];
    list.push(gone.length
      ? `<strong>No daily figures yet</strong> for ${gone.length} ${gone.length === 1 ? "holding" : "holdings"}, so ${gone.length === 1 ? "it is" : "they are"} left out of the breakdowns: ${gone.slice(0, 8).map((x) => `${C.esc(x.name)}${C.isNum(x.value) ? ` (${C.money(x.value)} at ${C.esc(from)})` : ""}`).join(", ")}${gone.length > 8 ? ", …" : "."}`
      : "<strong>Every holding has daily figures</strong>, so none is left out.");
    const bt = DATA.backtest || {};
    const acc = bt.accuracy || {};
    const miss = (k) => (C.isNum(acc[k]) ? `${C.fmt(acc[k])}pp` : NA);
    if ((bt.months || []).length)
      list.push(`<strong>How close it gets.</strong> Run on ${C.esc(monthRun(bt.months))} from their own daily figures, the largest miss against the official figures was, for the total, ${miss("total.r")} on the return, ${miss("total.b")} on the benchmark and ${miss("total.a")} on net alpha; FCIM ${miss("FCIM.a")} and VIF ${miss("VIF.a")} on net alpha; the clients ${miss("clients.a")}; the asset classes ${miss("classes.r")} on the return and ${miss("classes.b")} on the benchmark.`);
    list.push("<strong>Replaced by itself.</strong> The official figures take over at the first refresh after they reach the Vault.");
    put("estimate-list", list.map((x) => `<li>${x}</li>`).join(""));
  }

  function renderStatement() {
    const t = basis().total;
    const i = state.i;
    const st = C.statement(DATA, state.key, i);
    put("statement-text", st.html.map((h) => `<p>${h}</p>`).join(""));
    renderProvisional();
    renderEstimate();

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
        const toMgr = g === "selection" && OFFERED.managers && MGR_MODEL && MGR_MODEL.byKey.has(row.key);
        const label = toMgr
          ? drillLink("managers:mgr-brief", C.esc(row.label), { set: `mgrScope=${row.key}`, cls: "link-button", tip: `${row.label} on the Managers tab`, tip2: "Its managers and VFMC's own strategies, and what each added." })
          : C.esc(row.label);
        body +=
          `<tr${start ? ' class="family-start"' : ""}><th class="text" scope="row">${swatchSpan(fam)}${label}</th>` +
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
    const incomplete = !!(provOf(i) && provOf(i).incomplete);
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

    (incomplete ? [] : A.classes).forEach((cl, n) => {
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

    if (incomplete) {
      (b.incompleteClasses || []).forEach((cl, n) => {
        if (!cl.available[i]) return;
        const r = C.at(cl[P.r], i);
        const bm = C.at(cl[P.b], i);
        const ex = C.diff(r, bm);
        const rc = codeAt(cl.src, P.r, i);
        const bc = codeAt(cl.src, P.b, i);
        [rc, bc].forEach((c) => MARK_SHORT[c] && used.add(c));
        families.add(cl.family);
        excesses.push(ex);
        classRows[`individual${n}`] = { tilt: null, ex, family: cl.family, kind };
        rows.push(
          `<tr><th class="text" scope="row">${swatchSpan(cl.family)}${C.esc(cl.name)} · ${C.esc(cl.group)}</th>` +
          `<td>${NA}</td><td>${NA}</td><td class="bar-cell mini"></td>` +
          `${num(r, 2, rc)}${num(bm, 2, bc)}${alphaCell(ex, kind)}` +
          `<td class="bar-cell mini" data-ex="individual${n}"></td>` +
          `${showSel ? `<td>${NA}</td><td>${NA}</td>` : ""}${showC ? `<td>${NA}</td>` : ""}</tr>`
        );
      });
    }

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
        `<th class="text" scope="row">${C.headlineName(DATA, months[i])}</th>${num(incomplete ? null : sums.w, 1)}${num(incomplete ? null : sums.saa, 1)}<td></td>` +
        `${num(tr, 2, rc)}${num(tb, 2, bc)}${alphaCell(tex, kind)}<td class="bar-cell mini" data-ex="total"></td>` +
        `${showSel ? alphaCell(at ? at.selection : null, kind) + alphaCell(at ? at.allocation : null, kind) : ""}` +
        `${showC ? (incomplete ? `<td>${NA}</td>` : plainSigned(sums.c)) : ""}</tr>` +
        '<tr class="axis-row"><th scope="row"><span class="visually-hidden">Scales, percentage points</span></th><td></td><td></td>' +
        '<td class="bar-cell mini" data-axis="tilt"></td><td></td><td></td><td></td><td class="bar-cell mini" data-axis="ex"></td>' +
        `${showSel ? "<td></td><td></td>" : ""}${showC ? "<td></td>" : ""}</tr></tfoot>`
    );

    const m = C.longMonth(months[i]);
    put(
      "classes-lede",
      C.esc(
        incomplete
          ? `Individual FCIM and VIF holdings to ${C.dateLabel(provOf(i).asof)}. Fund weights, contributions and combined asset-class figures are unavailable.`
          : p === "month"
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
        (incomplete
          ? `<p>Rows are individual holdings, not fund-weighted combined classes. Missing holdings and figures are shown as n/a.${linked}</p>`
          : `<p>Asset class figures cover FCIM from ${C.longMonth(DATA.attributionFrom)} and VIF from ${C.longMonth(DATA.vifClassesFrom)}, each weighted by its share of the total.${linked} A class holding less than $1m shows no return or benchmark (n/a).</p>`) +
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
    if (warn && !renderChecks.opened) {
      renderChecks.opened = true;
      $("checks-fold").open = true;
    }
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

  /* ---------- Risk ex-ante ---------- */
  // Forecast risk, as fcim_exante.py writes it: MSCI RiskManager's figures from the Data Vault (the primary portfolio,
  // its reference portfolios and the what-ifs) and active risk from the Tracking Error dashboard. Its time series and each
  // date's detail load from data/exante the first time the tab needs them, so the rest of the page loads as before; each
  // date's full list of positions loads behind it, for looking through to every security.
  const XS = XA && DATA.exante && Array.isArray(DATA.exante.snaps) && DATA.exante.snaps.length ? DATA.exante : null;
  const XA_SNAPS = XS ? XS.snaps : [];
  const XA_DATES = XA_SNAPS.map((s) => s.date);
  const XA_META = new Map(XA_SNAPS.map((s) => [s.date, s]));
  const XA_ENT = (XS && XS.entities) || {};
  const xaFiles = new Map();
  function xaLoad(name) {
    if (xaFiles.has(name)) return;
    xaFiles.set(name, "loading");
    const s = document.createElement("script");
    s.src = `data/exante/${name}.js`;
    s.onload = () => {
      xaFiles.set(name, "ready");
      if (state.tab === "exante") renderAll();
    };
    s.onerror = () => {
      xaFiles.set(name, "missing");
      if (state.tab === "exante") renderAll();
    };
    document.head.appendChild(s);
  }
  function xaSeries() {
    if (window.FCIM_EXANTE_SERIES) return window.FCIM_EXANTE_SERIES;
    xaLoad("series");
    return null;
  }
  function xaSnap(d) {
    if (!d) return null;
    const got = window.FCIM_EXANTE && window.FCIM_EXANTE[d];
    if (got) return got;
    xaLoad(d);
    return null;
  }
  // Every position on a date, unpacked; null until its file has loaded (asking for it starts the load).
  function xaPos(d) {
    if (!d) return null;
    const got = window.FCIM_EXANTE_POS && window.FCIM_EXANTE_POS[d];
    if (got) return xaBucketed(XA.posRows(got));
    xaLoad(`${d}.pos`);
    return null;
  }
  // Sector and country describe listed securities, so the rest go in two buckets the lenses show as one row each: the
  // derivatives, and the unlisted assets (the IRMP's illiquid and semi-liquid classes), cash and overlays.
  const XA_CASHLIKE = new Set(["Bank account", "Cash bucket", "Call money", "Deposit", "Securities lending", "Index security"]);
  const XA_BUCKET = { deriv: "Futures, swaps, forwards and options", other: "Unlisted assets, cash, repos and overlays" };
  let xaUnlistedSet = null;
  function xaUnlisted() {
    if (xaUnlistedSet) return xaUnlistedSet;
    const pol = DATA.policy || {};
    const classes = (basis().attribution || {}).classes || [];
    const nameOf = (k) => ((classes.find((c) => c.key === k) || {}).name || "").toLowerCase();
    const set = new Set([...(pol.illiquid || []), ...(pol.semiLiquid || [])].map(nameOf).filter(Boolean));
    xaUnlistedSet = set.size ? set : new Set(["property", "infrastructure", "private credit", "private equity", "hedge funds"]);
    return xaUnlistedSet;
  }
  function xaBucketed(rows) {
    if (rows.bucketed) return rows;
    const unl = xaUnlisted();
    rows.forEach((r) => {
      const m = r.meta || {};
      if (XA.isDerivative(r) || m.sector === "Derivatives") r.bucket = XA_BUCKET.deriv;
      else if (unl.has(String(r.cls).toLowerCase()) || /overlay|^cash$/i.test(r.cls || "") || XA_CASHLIKE.has(m.type) || m.sector === "Cash") r.bucket = XA_BUCKET.other;
    });
    rows.bucketed = true;
    return rows;
  }
  const xaPosMissing = (d) => xaFiles.get(`${d}.pos`) === "missing";
  // The date the tab shows: the one chosen on it, else the latest with detail in the page's month.
  const xaDate = () => (state.xaDate && XA_DATES.includes(state.xaDate) ? state.xaDate : XA.dateFor(XA_SNAPS, months[state.i]));
  function xaCmp() {
    if (state.xaCmp === "none") return null;
    const d = xaDate();
    return state.xaCmp && state.xaCmp < d && XA_DATES.includes(state.xaCmp) ? state.xaCmp : XA.compareFor(XA_SNAPS, d);
  }

  /* Names, figures and words */
  const xaName = (s) => {
    try {
      return nameCase(s);
    } catch (e) {
      return s;
    }
  };
  // A name RiskManager writes in capitals reads as the MCRF tabs write issuers; one already in mixed case stays. A short
  // code in brackets, such as a trust's "(X1)", is left out.
  const xaCode = (s) => String(s || "").replace(/\s*\([A-Z]\d{1,2}\)/g, "");
  // An exchange-traded option or future as RiskManager names it ("S&P500 EMINI OPTN Dec26P 7450 7450"), in words.
  const XA_MON = { Jan: "January", Feb: "February", Mar: "March", Apr: "April", May: "May", Jun: "June", Jul: "July", Aug: "August", Sep: "September", Oct: "October", Nov: "November", Dec: "December" };
  // An option or future's underlying in words: "S&P 500", "Gold 100 oz".
  function xaUnd(u) {
    const s = String(u || "").replace(/S&P\s?500/i, "S&P 500").replace(/\s+(E-?MINI)\b/gi, "").replace(/\s+(FUT|FUTR|FUTURES)$/i, "").trim();
    // Plain words in RiskManager's capitals read as words; the rest (SOFR, MSCI, US) are acronyms and keep theirs.
    const W = { GOLD: "Gold", SILVER: "Silver", MONTH: "month", NOTE: "note", BOND: "bond", BILL: "bill", DAY: "day", YEAR: "year", OZ: "oz", AUST: "Australian", ULTRA: "Ultra", LONG: "Long", BANK: "bank", NEW: "New", ZEAL: "Zealand", CRUDE: "Crude", OIL: "oil", EURO: "Euro", INDX: "index", IDX: "index", FUTURE: "future" };
    return s.replace(/\b[A-Z]{2,}\b/g, (w) => W[w] || w);
  }
  function xaInstr(n) {
    const s = String(n || "").replace(/\s+/g, " ").trim();
    const und = xaUnd;
    let m = /^(.+?)\s+OPTN\s+([A-Z][a-z]{2})(\d{2})([PC])\s+([\d.]+)(?:\s+[\d.]+)?$/.exec(s);
    if (m && XA_MON[m[2]]) return `${und(m[1])} ${m[4] === "P" ? "put" : "call"}, ${XA_MON[m[2]]} 20${m[3]}, strike ${Number(m[5]).toLocaleString("en-AU")}`;
    if (/^FWD\d{6,}$/.test(s)) return `Currency forward ${s}`;
    m = /^(.+?)\s+(?:FUT|FUTR|FUTURES)\s+([A-Z][a-z]{2})(\d{2})$/.exec(s);
    if (m && XA_MON[m[2]]) return `${und(m[1])} future, ${XA_MON[m[2]]} 20${m[3]}`;
    return s;
  }
  // A name RiskManager abbreviates, shown as the Vault gives it where data/exante_config.json says so.
  const XA_ALIAS = (XS && XS.names) || {};
  const xaTitle = (s) => {
    const own = XA_ALIAS[String(s || "").trim()];
    if (own) return own;
    const t = xaInstr(xaCode(s));
    const cased = t && /[A-Z]{4}/.test(t) && t === t.toUpperCase() && t.trim().split(/\s+/).length >= 3 ? xaName(t) : t;
    return cased.replace(/\bFD\b/g, "Fund").replace(/\bCRK\b/g, "Creek");
  };
  const xaCount = (n, one, many = `${one}s`) => `${(n || 0).toLocaleString("en-AU")} ${n === 1 ? one : many}`;
  const xaDay = (d) => (d ? `${Number(d.slice(8, 10))} ${C.monthLabel(d.slice(0, 7))}` : "n/a");
  const xaShortDay = (d) => (d ? `${Number(d.slice(8, 10))} ${C.monthName(d.slice(0, 7))}` : "n/a");
  const xaPct = (amt, pv) => (C.isNum(amt) && C.isNum(pv) && pv ? (amt / pv) * 100 : null);
  // Amounts between $100m and $1bn in whole millions ("$880m"), beside "$1.3bn".
  const xaMoney = (v) => (!C.isNum(v) ? "n/a" : Math.abs(v) >= 1e8 && Math.abs(v) < 9.995e8 ? `${v < 0 ? "\u2212" : ""}$${Math.round(Math.abs(v) / 1e6)}m` : C.money(v));
  const XA_PLAIN = {
    [XA_ENT.saaActual]: "SAA weights with our holdings",
    [XA_ENT.saaBench]: "the SAA benchmark",
    [XA_ENT.saaTilt]: "SAA plus the AAA targets",
    [XA_ENT.raw]: "the portfolio before unlisted modelling",
    [XA_ENT.actual]: "the portfolio",
  };
  // The build's notes write dates as 2026-12-02 and portfolios by RiskManager's codes; the page writes both in words.
  const xaWords = (t) =>
    String(t || "")
      .replace(/\d{4}-\d{2}-\d{2}/g, (d) => xaDay(d))
      .replace(/\b(\d+)Y look-back/g, "$1-year look-back")
      .replace(/\b(RM[A-Z0-9+-]+)\b/g, (c) => (XA_PLAIN[c] ? `${XA_PLAIN[c]} (${c})` : c));
  const XA_HZ = "The horizon is read from the figure's size; RiskManager's owners to confirm.";
  const XA_MEAS = {
    vol: { name: "Volatility", word: "forecast volatility", label: "Volatility, % a year", tip: "The forecast standard deviation of the fund's return over a year, from RiskManager's monthly model." },
    v95l: { name: "VaR 95%", word: "value at risk at 95% over a month", label: "VaR 95%, 1 month, %", tip: `The loss exceeded in 1 month in 20, judged on 20 years of history. ${XA_HZ}` },
    v99: { name: "VaR 99%", word: "value at risk at 99% over a month", label: "VaR 99%, 1 month, %", tip: `The loss exceeded in 1 month in 100, judged on 20 years of history. ${XA_HZ}` },
    v95: { name: "VaR 95%, 1 day", word: "value at risk at 95% over a day", label: "VaR 95%, 1 day, %", tip: `Recent markets: the loss exceeded on 1 day in 20, judged on the past year of history. ${XA_HZ}` },
    gfc: { name: "GFC", word: "result in a repeat of the global financial crisis", label: "GFC repeated, %", tip: "The gain or loss if the global financial crisis were repeated on today's positions." },
    beta: { name: "Equity beta", word: "equity beta", label: "Equity beta", tip: "How much the fund moves with world equity markets, position by position." },
    dur: { name: "Duration", word: "duration", label: "Duration, years", tip: "The loss for a 1 basis point parallel rise in interest rates, over the fund's value, in years." },
  };
  const XA_ST = {
    gfc: "Global financial crisis", covid: "Covid crash", dotcom: "Dot-com bust", crash87: "1987 crash",
    bond94: "1994 bond crash", asia: "Asian financial crisis", russia: "Russian crisis", rec90: "Early 1990s recession",
    rec80: "Early 1980s recession", usdoil: "USD devaluation and oil shock", eqdn: "Equities fall 10%",
    equp: "Equities rise 10%", rup: "Rates rise 1pp", rdn: "Rates fall 1pp", cup: "Credit spreads widen 1pp",
    cdn: "Credit spreads narrow 1pp", iup: "Inflation rises 1pp", idn: "Inflation falls 1pp", audup: "Australian dollar rises 10%",
    auddn: "Australian dollar falls 10%", ca1: "Cycle-aware scenario 1", ca2: "Cycle-aware scenario 2", ca3: "Cycle-aware scenario 3",
  };
  const XA_KIND = { hist: "Past crises", shock: "Market shocks", cycle: "RiskManager's cycle-aware scenarios" };
  // A scenario's name inside a sentence: lower case, but for the names of peoples, places and currencies.
  const xaStWord = (k) => {
    const n = XA_ST[k] || k;
    return /^(Australian|Asian|Russian|Covid|USD)\b/.test(n) ? n : n.charAt(0).toLowerCase() + n.slice(1);
  };
  const XA_TY = {
    equity: "Equity", fx: "Currency", rates: "Interest rates", credit: "Credit", inflation: "Inflation",
    property: "Property", vega: "Option volatility", commodity: "Commodities", idio: "Idiosyncratic",
  };
  // A kind of risk inside a sentence: "interest rate risk", "commodity risk".
  const xaTyRisk = (k) => `${(XA_TY[k] || k).toLowerCase().replace(/^interest rates$/, "interest rate").replace(/^commodities$/, "commodity")} risk`;
  // The plain names of the reference portfolios, with RiskManager's names in their tips.
  const XA_REFN = { ta: "SAA weights, our holdings", tb: "SAA benchmark" };
  // The same, short enough for the key figures' narrow columns.
  const XA_REFS = { ta: "SAA, our holdings", tb: "SAA benchmark" };
  const xaRefTip = (k) =>
    ({
      ta: `The SAA's weights with our actual positions in each asset class (RiskManager's SAA TA, ${XA_ENT.saaActual}). The portfolio less it is the risk of not being at SAA weight.`,
      tb: `The benchmarks at the SAA's weights (RiskManager's SAA TB, ${XA_ENT.saaBench}). Unlisted classes' benchmarks are inflation or cash plus a margin, far steadier than the assets as RiskManager models them.`,
      te: "The Tracking Error dashboard's model of the SAA benchmark, which runs unlisted benchmarks like the assets themselves; its tracking error is against this, not against the SAA benchmark above.",
    })[k];
  const XA_STEP = {
    tb: "SAA benchmark", hold: "Our holdings, not the benchmarks", tilt: "AAA target tilts", drift: "Drift and the rest",
    alloc: "Not at SAA weights", actual: "Portfolio",
  };
  const xaStepTip = (k) =>
    ({
      tb: xaRefTip("tb"),
      hold: `The SAA's weights with our actual positions (SAA TA, ${XA_ENT.saaActual}) less the benchmarks at the same weights: what holding our managers and assets, as RiskManager models them, does to risk.`,
      tilt: `SAA plus the AAA targets with our positions (SAA+DAA TA, ${XA_ENT.saaTilt}) less SAA TA: what the asset allocation's targets do.`,
      drift: "The portfolio less SAA plus the AAA targets: drift from the targets, cash, overlays and timing.",
      alloc: "The portfolio less the SAA's weights with our positions: the risk of not being at SAA weight.",
      actual: `The primary portfolio (${XA_ENT.actual}), as RiskManager runs it.`,
    })[k];
  const XA_LENS = { cls: "asset class", client: "client", str: "strategy", mgr: "manager or trust", sec: "security", sector: "sector", country: "country", ccy: "currency of the security" };
  const XA_ALL = {
    cls: "All asset classes", client: "All clients", str: "All strategies", mgr: "All managers and trusts", sec: "All securities",
    sector: "All sectors", country: "All countries", ccy: "All currencies",
  };
  const XA_LB = { "1Y": "1-year", "5Y": "5-year", "10Y": "10-year", "20Y": "20-year" };
  const xaFig = (t, key) => {
    if (!t || !C.isNum(t.pv) || !t.pv) return null;
    if (key === "beta") return C.isNum(t.bpv) ? t.bpv / t.pv : C.isNum(t.beta) ? t.beta : null;
    if (key === "dur") return C.isNum(t.dv01) ? (-t.dv01 * 1e4) / t.pv : null;
    if (key === "gfc") return xaPct(t.st && t.st.gfc, t.pv);
    if (key.startsWith("st:")) return xaPct(t.st && t.st[key.slice(3)], t.pv);
    return xaPct(t[key], t.pv);
  };
  const xaShow = (key, v, dp) => {
    if (!C.isNum(v)) return "n/a";
    if (key === "beta") return C.fmt(v, dp == null ? 2 : dp);
    if (key === "dur") return `${C.fmt(v, dp == null ? 2 : dp)} years`;
    return `${C.fmt(v, dp == null ? 2 : dp)}%`;
  };
  const xaSigned = (key, v, dp) => {
    if (!C.isNum(v)) return "n/a";
    const unit = key === "beta" ? "" : key === "dur" ? " years" : "pp";
    return `${C.signed(v, dp == null ? 2 : dp)}${unit}`;
  };
  // The reference portfolios' totals on the date they were run, from the series, where a date's file lacks them.
  function xaRefAt(ser, ent, d) {
    const k = ser && ser.refDates ? ser.refDates.indexOf(d) : -1;
    const r = k >= 0 ? ser.refs[ent] : null;
    if (!r) return null;
    const at = (a) => (a ? a[k] : null);
    return { pv: at(r.pv), vol: at(r.vol), v95: at(r.v95), v95l: at(r.v95l), v99: at(r.v99), dv01: at(r.dv01), beta: at(r.beta), st: { gfc: at(r.gfc) } };
  }
  // The portfolio and its reference portfolios on one date: the date's own, else RiskManager's latest complete run
  // before it, with the portfolio taken on that date too, so no comparison mixes two dates.
  function xaRefs(s, ser) {
    const ref = (e) => (s.refs && s.refs[e] ? s.refs[e].total : null);
    const actual = !s.refDate ? null : s.refDate === s.date ? s.total : s.atRef ? s.atRef.total : xaRefAt(ser, XA_ENT.actual, s.refDate);
    return { actual, ta: ref(XA_ENT.saaActual), tb: ref(XA_ENT.saaBench), tilt: ref(XA_ENT.saaTilt), raw: ref(XA_ENT.raw), date: s.refDate, own: s.refDate === s.date };
  }
  const xaTe = (s, lb = state.xaLb) => (s && s.te ? XA.teView(s.te, lb) : null);

  /* The series as figures of the fund, once each: volatility and VaR in %, beta, duration in years, the GFC in %. */
  const xaArrs = typeof WeakMap === "function" ? new WeakMap() : new Map();
  function xaDaily(ser) {
    if (xaArrs.has(ser)) return xaArrs.get(ser);
    const T = ser.total || {};
    const pv = T.pv || [];
    const pc = (a) => (a || []).map((v, j) => xaPct(v, pv[j]));
    const out = {
      vol: pc(T.vol), v99: pc(T.v99), v95l: pc(T.v95l), v95: pc(T.v95), gfc: pc(T.gfc), beta: (T.beta || []).slice(),
      dur: (T.dv01 || []).map((v, j) => (C.isNum(v) && pv[j] ? (-v * 1e4) / pv[j] : null)),
    };
    xaArrs.set(ser, out);
    return out;
  }
  // A series on its own dates, laid on the daily dates: each figure at its date and nothing between.
  function xaOnto(days, dates, vals) {
    const at = new Map(days.map((d, j) => [d, j]));
    const out = new Array(days.length).fill(null);
    (dates || []).forEach((d, k) => {
      const j = at.get(d);
      if (j !== undefined && vals && C.isNum(vals[k])) out[j] = vals[k];
    });
    return out;
  }
  // The gaps between figures joined by straight lines, for drawing; nothing before the first or after the last.
  function xaJoin(v) {
    const out = v.slice();
    let last = -1;
    for (let j = 0; j < v.length; j++) {
      if (!C.isNum(v[j])) continue;
      if (last >= 0 && j - last > 1) for (let k = last + 1; k < j; k++) out[k] = v[last] + ((v[j] - v[last]) * (k - last)) / (j - last);
      last = j;
    }
    return out;
  }
  // Each day reads the latest figure on or before it (a weekly or monthly series read on daily dates).
  function xaCarry(v) {
    const out = [];
    let last = null;
    v.forEach((x) => {
      if (C.isNum(x)) last = x;
      out.push(last);
    });
    return out;
  }
  // The Risk ex-post tab's rolling figure for each whole month, on the month's last RiskManager day.
  function xaRealOnto(days, arr) {
    const lastOf = new Map();
    days.forEach((d, j) => lastOf.set(d.slice(0, 7), j));
    const out = new Array(days.length).fill(null);
    months.forEach((m, k) => {
      const j = lastOf.get(m);
      if (j !== undefined && k <= LW && C.isNum(C.at(arr, k))) out[j] = arr[k];
    });
    return out;
  }
  // Whether a date is its month's last RiskManager day, with the month over.
  function xaMonthEnd(ser, d) {
    const ds = (ser && ser.dates) || XA_DATES;
    const k = ds.indexOf(d);
    return k >= 0 && k < ds.length - 1 && ds[k + 1].slice(0, 7) !== d.slice(0, 7);
  }

  /* Charts over time: each a set of lines on its own dates; pointing reads a date, choosing picks the nearest date
     with detail. */
  const xaCh = {};
  function xaTicks(dates, W) {
    const n = dates.length;
    if (n < 2) return [];
    const years = Number(dates[n - 1].slice(0, 4)) - Number(dates[0].slice(0, 4));
    const out = [];
    for (let j = 1; j < n; j++) {
      const a = dates[j - 1];
      const b = dates[j];
      if (a.slice(0, 4) !== b.slice(0, 4)) out.push({ j, text: b.slice(0, 4) });
      else if (years <= 2 && a.slice(5, 7) !== b.slice(5, 7) && ["04", "07", "10"].includes(b.slice(5, 7))) out.push({ j, text: C.monthName(b.slice(0, 7)) });
    }
    const room = (W - 70) / Math.max(1, out.length);
    return room < 30 ? out.filter((t) => /^\d{4}$/.test(t.text)) : out;
  }
  // Lines on one scale. A series may carry `r`, the figure each day reads (the latest weekly figure, say), beside `v`,
  // what is drawn. `shade` greys the days before detail starts; `marks` flags days worth explaining.
  function xaLines(id, { dates, series, fmtv, chosen, empty, floor = null, shade = -1, marks = [] }) {
    const plot = $(`${id}-plot`);
    if (!plot) return;
    const vals = [];
    series.forEach((s) => (s.v || []).forEach((v) => C.isNum(v) && vals.push(v)));
    if (!dates || dates.length < 2 || !vals.length) {
      plot.innerHTML = `<p class="xa-empty">${C.esc(empty || "No figures for these dates.")}</p>`;
      put(`${id}-readout`, "");
      xaCh[id] = null;
      return;
    }
    const W = Math.max(240, Math.round(plot.clientWidth) || 320);
    const H = chartHeight(W);
    let lo = Math.min(...vals);
    let hi = Math.max(...vals);
    const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.1 || 0.1;
    lo = C.isNum(floor) && lo >= floor ? Math.max(floor, lo - pad) : lo - pad;
    hi += pad;
    const scale = C.niceScale(lo, hi, 4);
    const out = G.lines({ series, i0: 0, i1: dates.length - 1, W, H, scale, ticks: xaTicks(dates, W - 60), half });
    const g = out.geom;
    const under = [];
    if (shade > 0)
      under.push(`<rect class="xa-nodetail" x="${g.px(0).toFixed(1)}" y="${g.m.t - 4}" width="${Math.max(0, g.px(Math.min(shade, dates.length - 1)) - g.px(0)).toFixed(1)}" height="${(H - g.m.b - g.m.t + 4).toFixed(1)}"/>`);
    let svg = out.svg.replace(/^(<svg[^>]*>)/, `$1${under.join("")}`);
    const over = [];
    const jc = chosen ? XA.nearest(dates, chosen) : -1;
    if (jc >= 0 && Math.abs(Date.parse(dates[jc]) - Date.parse(chosen)) < 8 * 864e5) {
      const x = g.px(jc).toFixed(1);
      over.push(`<line class="xa-chosen" x1="${x}" x2="${x}" y1="${g.m.t - 6}" y2="${H - g.m.b}"/>`);
    }
    marks.forEach((mk) => {
      const x = g.px(mk.j);
      over.push(`<path class="xa-mark" d="M${(x - 4).toFixed(1)} ${g.m.t - 13}h8l-4 6z"><title>${C.esc(mk.text)}</title></path>`);
    });
    svg = svg.replace(/<\/svg>$/, `${over.join("")}</svg>`);
    plot.innerHTML = svg;
    xaCh[id] = { dates, series, geom: g, fmtv, chosen: jc, hover: null, marks };
    xaPaint(id);
  }
  function xaPaint(id) {
    const ch = xaCh[id];
    if (!ch) return;
    const j = ch.hover != null ? ch.hover : ch.chosen >= 0 ? ch.chosen : ch.dates.length - 1;
    const bits = ch.series
      .filter((s) => s.name)
      .map((s) => {
        const v = s.r ? s.r[j] : s.v[j];
        // A figure carried from an earlier run says which.
        let from = "";
        if (s.raw && !C.isNum(s.raw[j]) && C.isNum(v)) {
          let k = j;
          while (k > 0 && !C.isNum(s.raw[k])) k--;
          if (C.isNum(s.raw[k])) from = ` (${xaShortDay(ch.dates[k])})`;
        }
        return `${C.esc(s.name)} ${C.isNum(v) ? C.esc(`${ch.fmtv(v)}${from}`) : "n/a"}`;
      });
    const mk = (ch.marks || []).find((x) => x.j === j);
    put(`${id}-readout`, [`<b>${C.esc(xaDay(ch.dates[j]))}</b>`, ...bits, mk ? `<span class="xa-mark-note">${C.esc(mk.short)}</span>` : ""].filter(Boolean).join(" · "));
    const cross = $(`${id}-plot`).querySelector(".cross");
    if (!cross) return;
    if (ch.hover == null) {
      cross.style.display = "none";
      return;
    }
    const x = ch.geom.px(j);
    const line = cross.querySelector(".crosshair");
    if (line) {
      line.setAttribute("x1", String(x));
      line.setAttribute("x2", String(x));
    }
    cross.querySelectorAll("circle[data-k]").forEach((c) => dot(c, x, C.at(ch.series[Number(c.dataset.k)].v, j), ch.geom));
    cross.style.display = "";
  }
  function xaIndexAt(ch, plot, e) {
    const svg = plot.querySelector("svg");
    if (!ch || !svg) return null;
    const g = ch.geom;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / (r.width || 1)) * g.W;
    const j = Math.round(((x - g.m.l) / Math.max(1, g.W - g.m.l - g.m.r)) * (ch.dates.length - 1));
    return Math.max(0, Math.min(ch.dates.length - 1, j));
  }
  // Choosing a date: the page's month follows it, so every tab stays on one month.
  function xaChoose(d) {
    if (!d || !XA_DATES.includes(d)) return;
    const changed = d !== xaDate();
    state.xaDate = d;
    state.xaMissing = null;
    state.xaFromI = state.i;
    const m = d.slice(0, 7);
    if (IDX.has(m) && IDX.get(m) !== state.i) {
      state.i = IDX.get(m);
      MONTH_SELECTS.forEach((id) => $(id) && ($(id).value = String(state.i)));
    }
    renderAll();
    if (changed) settle();
  }
  // Days before detail starts can be read on a chart but not chosen; a click there says so.
  function xaPick(ch, j) {
    const d = ch.dates[j];
    const first = XA_DATES[0];
    if (d < first && (Date.parse(first) - Date.parse(d)) / 864e5 > 20) {
      $("chart-live").textContent = `Detail starts on ${xaDay(first)}; ${xaDay(d)} can be read on the chart but not opened.`;
      put(`${Object.keys(xaCh).find((k) => xaCh[k] === ch)}-readout`, `<b>${C.esc(xaDay(d))}</b> · ${C.esc(`detail starts on ${xaDay(first)}`)}`);
      return;
    }
    xaChoose(XA_DATES[XA.nearest(XA_DATES, d)]);
  }

  function renderExante() {
    if (!XS) return;
    const d = xaDate();
    xaSelects(d);
    press($("xa-lb"), "data-lb", state.xaLb);
    press($("xa-range"), "data-xrange", state.xaRange);
    press($("xa-abs-measure"), "data-xm", state.xaAbs);
    press($("xa-bridge-measure"), "data-xb", state.xaBridge);
    press($("xa-lens"), "data-xlens", state.xaLens);
    press($("xa-measure"), "data-xmeas", state.xaMeasure.startsWith("st:") ? "st" : state.xaMeasure);
    press($("xa-types-var"), "data-xt", state.xaTypes);
    const s = xaSnap(d);
    const ser = xaSeries();
    const panel = $("panel-exante");
    const missing = [d, "series"].filter((n) => xaFiles.get(n) === "missing");
    if (!s || !ser) {
      // A date whose file is missing puts the picker back on the date shown before, with a note.
      if (missing.includes(d) && state.xaShown && state.xaShown !== d && window.FCIM_EXANTE && window.FCIM_EXANTE[state.xaShown] && ser) {
        state.xaMissing = d;
        state.xaDate = state.xaShown;
        // The page's month goes back too when choosing the date had moved it.
        if (state.xaFromI != null && state.xaFromI !== state.i) {
          state.i = state.xaFromI;
          MONTH_SELECTS.forEach((id) => $(id) && ($(id).value = String(state.i)));
        }
        state.xaFromI = null;
        renderAll();
        return;
      }
      state.xaFrame = null;
      panel.classList.toggle("xa-loading", !missing.length);
      panel.setAttribute("aria-busy", String(!missing.length));
      $("xa-note").hidden = false;
      put("xa-note", missing.length
        ? `<p><b>Not found.</b> ${C.esc(`The figures for ${missing.includes("series") ? "the time series" : xaDay(d)} are not in data/exante. Run the refresh again, or choose another date.`)}</p>`
        : `<p>${C.esc(`Loading RiskManager's figures for ${xaDay(d)}…`)}</p>`);
      return;
    }
    panel.classList.remove("xa-loading");
    panel.removeAttribute("aria-busy");
    state.xaShown = d;
    state.xaFromI = null;
    const c = xaCmp();
    const sc = c ? xaSnap(c) : null;
    // Every position loads behind the date, so looking through to a security is quick when it is wanted.
    const pos = xaPos(d);
    const f = { d, s, ser, c, sc, pos, refs: xaRefs(s, ser), te: xaTe(s), tec: xaTe(sc) };
    f.real = xaRealised(f);
    f.fx = xaFx(f);
    f.limit = xaLimit(d);
    state.xaFrame = f;
    xaNotes(f);
    xaBrief(f);
    xaBridge(f);
    xaActive(f);
    xaTeams(f);
    xaWhere(f);
    xaTypes(f);
    xaStress(f);
    xaRates(f);
    xaTies(f);
  }

  // What the reader should know about the date before reading on: a month that differs from the page's, later figures,
  // and anything RiskManager or the Tracking Error dashboard left missing or wrong.
  function xaNotes(f) {
    const { d, s } = f;
    const out = [];
    if (state.xaMissing) out.push(["Not found", `The figures for ${xaDay(state.xaMissing)} are not in data/exante; run the refresh again. This is ${xaDay(d)}, the date shown before.`]);
    const pm = months[state.i];
    if (!state.xaMissing && d.slice(0, 7) !== pm) {
      const why = d.slice(0, 7) < pm
        ? `RiskManager's latest date with detail at or before it is ${xaDay(d)}`
        : !state.xaDate && d === XA_DATES[0]
          ? `RiskManager's detail starts later, on ${xaDay(d)}`
          : `this is ${xaDay(d)}, chosen under Date`;
      out.push(["As at", `The page's month is ${C.longMonth(pm)}; ${why}.`]);
    }
    const latest = XA_DATES[XA_DATES.length - 1];
    if (!state.xaDate && d < latest && latest.slice(0, 7) > months[state.i]) out.push(["Later figures", `RiskManager has figures to ${xaDay(latest)}, after the page's month; choose it under Date.`]);
    if (d === latest && !(s.checks || []).some((c) => /^The latest/.test(c.what)))
      out.push(["Provisional", `${xaDay(d)} is RiskManager's latest run; treat it as provisional until the next run confirms it.`]);
    const label = (c) => (/^Reference/.test(c.what) ? "Reference portfolios" : /^Tracking/.test(c.what) ? "Active risk" : /^The latest/.test(c.what) ? "Provisional" : "Check");
    (s.checks || []).filter((c) => c.status === "warn" && c.note && !/^Correlations/.test(c.what)).forEach((c) => out.push([label(c), xaWords(c.note)]));
    if ((s.checks || []).some((c) => c.status === "fixed" && /total row/.test(c.what)))
      out.push(["Rebuilt", `RiskManager's total row on ${xaDay(d)} disagrees with its own asset classes (a duration near zero, and scenario results shifted one place along). This page uses the asset classes' sums, which tie to the positions; Ties and sources lists what changed.`]);
    $("xa-note").hidden = !out.length;
    put("xa-note", out.map(([b, t]) => `<p><b>${C.esc(b)}</b> ${C.esc(t)}</p>`).join(""));
  }

  function xaSelects(d) {
    const sel = $("xa-date-select");
    const key = `${XA_DATES.join(",")}`;
    if (sel.dataset.built !== key) {
      let out = "";
      let mo = null;
      for (let k = XA_SNAPS.length - 1; k >= 0; k--) {
        const x = XA_SNAPS[k];
        if (x.date.slice(0, 7) !== mo) {
          if (mo) out += "</optgroup>";
          mo = x.date.slice(0, 7);
          out += `<optgroup label="${C.esc(C.longMonth(mo))}">`;
        }
        const end = k === XA_SNAPS.length - 1 || XA_SNAPS[k + 1].date.slice(0, 7) !== mo;
        const fl = x.flags || [];
        const bits = [k === XA_SNAPS.length - 1 ? "latest, provisional" : end ? "month-end" : ""];
        if (fl.includes("refs") && x.refDate) bits.push(`SAA from ${xaShortDay(x.refDate)}`);
        if (fl.includes("norefs")) bits.push("no SAA");
        if (fl.includes("te") && x.teDate) bits.push(`TE from ${xaShortDay(x.teDate)}`);
        const tag = bits.filter(Boolean).join(", ");
        out += `<option value="${x.date}">${C.esc(xaDay(x.date) + (tag ? ` · ${tag}` : ""))}</option>`;
      }
      sel.innerHTML = `${out}</optgroup>`;
      sel.dataset.built = key;
    }
    sel.value = d;
    const cs = $("xa-cmp-select");
    const ck = `${d}|${state.xaCmp || ""}`;
    if (cs.dataset.built !== ck) {
      const def = XA.compareFor(XA_SNAPS, d);
      let out = `<option value="">${C.esc(def ? `Month-end before: ${xaDay(def)}` : "Nothing earlier")}</option><option value="none">No comparison</option>`;
      XA_DATES.filter((x) => x < d).reverse().forEach((x) => (out += `<option value="${x}">${C.esc(xaDay(x))}</option>`));
      cs.innerHTML = out;
      cs.dataset.built = ck;
    }
    cs.value = state.xaCmp && (state.xaCmp === "none" || state.xaCmp < d) ? state.xaCmp : "";
  }

  /* What the other tabs and RiskManager's what-ifs add */
  // The realised figures to the latest whole month at or before the date, as the Risk ex-post tab works them out.
  function xaRealised(f) {
    const m = f.d.slice(0, 7);
    if (!IDX.has(m)) return null;
    let e = IDX.get(m);
    if (!xaMonthEnd(f.ser, f.d)) e -= 1;
    e = Math.min(e, LW);
    if (e < 0) return null;
    const t = basis().total;
    const fig = (k) => figuresOver(t.r, t.b, R.windowOf(k, e, 0));
    return { e, month: months[e], y1: fig("1y"), y3: fig("3y") };
  }
  // The IRMP's alpha target and the MCRF's team limit, where they are set up.
  const xaTarget = () => (DATA.policy && C.isNum(DATA.policy.alphaTarget) ? DATA.policy.alphaTarget : null);
  function xaLimit(d) {
    const M = LIM_MODEL;
    if (!M || !M.months || !M.months.length) return null;
    const k = LIM.monthOf(M, d.slice(0, 7));
    if (k < 0) return null;
    const p = (M.params || {}).teams || {};
    return { fum: M.total[k], month: M.months[k], k, limit: M.configured && C.isNum(p.limit) ? p.limit : null, amber: M.amber, configured: !!M.configured };
  }
  // RiskManager's currency what-ifs (the same positions with the hedge set at 0% to 80% foreign currency), run at
  // month-ends. Each what-if, the portfolio as held and the SAA benchmark sit at their foreign-currency exposure, measured
  // from what a 10% rise in the Australian dollar costs each (a foreign asset loses 1 - 1/1.1 of its value), so they share
  // one scale; a curve through the what-ifs finds the least volatility, and its square term the currency's own
  // volatility. Without that shock, the what-ifs' own settings are the scale and the exposure as held is read off the curve.
  const XA_AUD = 100 * (1 - 1 / 1.1);
  const xaWhole = (aud) => (C.isNum(aud) ? (-aud / XA_AUD) * 100 : null);
  function xaFx(f) {
    const { s, ser, refs } = f;
    const raw = Object.entries(s.refs || {})
      .map(([k, w]) => ({ k, w, m: /FX\s*(\d+)%/i.exec(`${w.name || ""} ${w.long || ""}`) || /^RMWFX(\d+)$/.exec(k) }))
      .filter((x) => x.m && C.isNum(xaFig(x.w.total, "vol")))
      .map((x) => ({ set: Number(x.m[1]), vol: xaFig(x.w.total, "vol"), v99: xaFig(x.w.total, "v99"), gfc: xaFig(x.w.total, "gfc"),
        aud: xaFig(x.w.total, "st:audup"), audDn: xaFig(x.w.total, "st:auddn"), pv: x.w.total.pv, date: x.w.date, ent: x.k }));
    if (raw.length < 3) return null;
    const scaled = raw.every((p) => C.isNum(p.aud));
    const pts = raw.map((p) => ({ ...p, x: scaled ? xaWhole(p.aud) : p.set }));
    const wd = pts[0].date;
    const D = xaDaily(ser);
    const j = (ser.dates || []).indexOf(wd);
    const W = ser.weekly || {};
    const jw = (ser.refDates || []).indexOf(wd);
    const wk = (k) => (jw >= 0 && W.st && W.st[k] ? xaPct(W.st[k][jw], (W.pv || [])[jw]) : null);
    const held = wd === s.date
      ? { vol: xaFig(s.total, "vol"), v99: xaFig(s.total, "v99"), gfc: xaFig(s.total, "gfc"), aud: xaFig(s.total, "st:audup"), audDn: xaFig(s.total, "st:auddn"), pv: s.total.pv }
      : j >= 0 ? { vol: D.vol[j], v99: D.v99[j], gfc: D.gfc[j], aud: wk("audup"), audDn: wk("auddn"), pv: (ser.total.pv || [])[j] } : null;
    if (!held || !C.isNum(held.vol)) return null;
    const fxT = (s.total.t99 || {}).fx;
    const L = XA.fxLadder(pts, held.vol, !(C.isNum(fxT) && fxT > 0));
    if (!L) return null;
    const measured = scaled && C.isNum(held.aud);
    const x = measured ? xaWhole(held.aud) : L.held ? L.held.x : null;
    const tbX = scaled ? xaWhole(xaFig(refs.tb, "st:audup")) : null;
    const xs = pts.map((p) => p.x);
    const lo = Math.min(...xs);
    const hi = Math.max(...xs);
    // On the chart a figure sits on the curve only inside the what-ifs' range; a measured level stands on its own.
    const onCurve = (v) => C.isNum(v) && v >= lo - 2 && v <= hi + 2;
    const near = L.min ? pts.slice().sort((a, b) => Math.abs(a.x - L.min.x) - Math.abs(b.x - L.min.x))[0] : null;
    return {
      L, pts, date: wd, held, best: near, x, xIn: C.isNum(x) && (measured || onCurve(x)), onCurve: onCurve(x), measured, scaled,
      tbX, tbIn: C.isNum(tbX), tbOnCurve: onCurve(tbX), fxVol: L.fxVol,
    };
  }
  // A position's line in the "Since" sentence: futures and options by their underlying, total return swaps by their index
  // and currency forwards by currency, so that a roll nets to one line; anything else stands alone.
  function xaRollKey(r) {
    const ty = r.meta && r.meta.type;
    const n = String(r.n || "").replace(/\s+/g, " ").trim();
    if (ty === "Future") return `Future|${n.replace(/\s*[A-Z][a-z]{2}\s?(?:\d{4}|\d{2})$/, "").trim()}`;
    if (ty === "Option") {
      const m = /^(.+?)\s+OPTN\s+[A-Z][a-z]{2}\d{2}([PC])\b/.exec(n);
      if (m) return `Option|${m[1]}|${m[2]}`;
    }
    if (ty === "Total return swap") return `Total return swap|${n.replace(/\s+notional reset$/i, "").replace(/\s+\d{1,2}\/\d{1,2}\/\d{2,4}$/, "").replace(/[^a-z0-9]/gi, "").toLowerCase()}`;
    if (ty === "FX forward") return `FX forward|${(r.meta && r.meta.ccy) || ""}`;
    return `id|${r.id}`;
  }
  // The expiry an option or future's name carries, in words: "December 2026".
  function xaExpiry(n) {
    const m = /OPTN\s+([A-Z][a-z]{2})(\d{2})[PC]/.exec(n) || /(?:\s|\))([A-Z][a-z]{2})\s?(\d{4}|\d{2})$/.exec(String(n || "").trim());
    return m && XA_MON[m[1]] ? `${XA_MON[m[1]]} ${m[2].length === 4 ? m[2] : `20${m[2]}`}` : "";
  }
  // A netted line's name: one position by its own name; a group by what it holds, with the roll where there was one.
  function xaRollName(g) {
    const names = [...new Set([...g.thenN, ...g.nowN])];
    if (names.length === 1 || g.key.startsWith("id|")) return { label: xaTitle(names[0]), many: false };
    const [kind, a, pc] = g.key.split("|");
    const und = xaUnd(a);
    const swapName = () => String(names[0] || "").replace(/\s+notional reset$/i, "").replace(/\s+\d{1,2}\/\d{1,2}\/\d{2,4}$/, "").replace(/^Long\s+/i, "");
    const label =
      kind === "Future" ? `${und} futures` : kind === "Option" ? `${und} ${pc === "P" ? "puts" : "calls"}` : kind === "Total return swap" ? `${swapName()} total return swaps` : `${a || "Other"} currency forwards`;
    const was = [...new Set(g.thenN.map(xaExpiry).filter(Boolean))];
    const is = [...new Set(g.nowN.map(xaExpiry).filter(Boolean))];
    const roll = was.length === 1 && is.length === 1 && was[0] !== is[0] ? `rolled from ${was[0]} to ${is[0]}` : "";
    return { label, roll, many: true };
  }
  // A holding's kind, for a class's move split by what it holds.
  function xaKindOf(r) {
    const ty = (r.meta && r.meta.type) || "";
    if (XA.isDerivative(r)) return ({ Future: "futures", Option: "options", "FX forward": "currency forwards", "Total return swap": "total return swaps", IRF: "short-rate futures", CDS: "credit default swaps", Swaption: "swaptions" })[ty] || "swaps";
    if (XA_CASH.has(ty) || ty === XA_REPO) return "cash and repo";
    return ({ Equity: "shares", Bond: "bonds", "Index bond": "inflation-linked bonds", ABS: "asset-backed securities", "Fund certificate": "funds" })[ty] || "other holdings";
  }
  // A month's last day, short: "31 Oct".
  const xaMonthDay = (m) => monthEnd(m).replace(/^(\d+) (\w{3})\w* \d{4}$/, "$1 $2");
  const xaExpo = (fx) => (fx && fx.xIn ? `${C.fmt(fx.x, 1)}%` : "outside the what-ifs' range");
  // A class's name inside a sentence: lower case, but proper adjectives keep their capitals.
  const xaInLine = (n) => String(n || "").split(" ").map((w) => (/^(Australian|US|AAA|Emerging|Asian|New|Zealand)$/.test(w) ? w : w.toLowerCase())).join(" ");
  // A class name's verb: "Hedge Funds lose", "Infrastructure loses".
  const xaVerb = (n, one, many) => (/s$/i.test(String(n || "").trim()) ? many : one);
  // A class name's possessive: "Private Credit's", "Other Strategies'".
  const xaPoss = (n) => (/s$/i.test(String(n || "").trim()) ? `${n}'` : `${n}'s`);

  /* What changed, and how RiskManager models the unlisted classes */
  const XA_SINCE = [
    { k: "vol", word: "volatility", thr: 0.1, amt: (n) => (C.isNum(n.isd) ? n.isd * XA.SQ12 : null) },
    { k: "v99", word: "VaR 99%", thr: 0.2, amt: (n) => n.i99 },
    { k: "gfc", word: "the GFC repeat", thr: 0.5, amt: (n) => (n.st ? n.st.gfc : null), loss: true },
  ];
  const XA_EXTREME = { vol: "Volatility", v99: "VaR 99%", beta: "Equity beta", dur: "Duration", gfc: "The GFC loss" };
  // Since the comparison date: each headline measure's move; the asset class behind the largest move against its usual
  // size, and the position behind that where one carries most of it; and any measure at its high or low for the year.
  function xaSince(f) {
    const { s, sc, c, ser, d } = f;
    if (!sc || !c) return "";
    const t = s.total;
    const tc = sc.total;
    const moves = XA_SINCE.map((m) => ({ m, d: C.diff(xaFig(t, m.k), xaFig(tc, m.k)) })).filter((x) => C.isNum(x.d));
    if (!moves.length) return "";
    const word = (x) => (x.m.loss ? `${x.m.word} ${C.fmt(Math.abs(x.d), 2)}pp ${x.d < 0 ? "worse" : "better"}` : `${x.m.word} ${C.signed(x.d, 2)}pp`);
    let html = `<b>${C.esc(`Since ${xaDay(c)}.`)}</b> ${C.esc(cap(moves.map(word).join(", ")))}.`;
    const big = moves.slice().sort((a, b) => Math.abs(b.d) / b.m.thr - Math.abs(a.d) / a.m.thr)[0];
    if (big && Math.abs(big.d) >= big.m.thr) {
      const nowC = new Map((s.tree || []).filter((n) => n.kind === "cls").map((n) => [n.n, n]));
      const thenC = new Map((sc.tree || []).filter((n) => n.kind === "cls").map((n) => [n.n, n]));
      const pp = (n, tot) => (n ? xaPct(big.m.amt(n), tot.pv) || 0 : 0);
      const ch = [...new Set([...nowC.keys(), ...thenC.keys()])].map((n) => ({ n, d: pp(nowC.get(n), t) - pp(thenC.get(n), tc) })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
      const top = ch[0];
      if (top && Math.abs(top.d) >= 0.3 * Math.abs(big.d)) {
        html += ` ${C.esc(`The largest change in ${big.m.word} is ${top.n}, ${C.signed(top.d, 2)}pp of the fund`)}`;
        const P = f.pos;
        const Pc = xaPos(c);
        if (P && Pc) {
          const bySec = (rows, tot) => {
            const out = new Map();
            rows.forEach((r) => {
              if (r.cls !== top.n) return;
              const v = big.m.k === "vol" ? (C.isNum(r.isd) ? r.isd * XA.SQ12 : null) : big.m.k === "v99" ? r.i99 : r.st ? r.st.gfc : null;
              if (!C.isNum(v)) return;
              const key = xaRollKey(r);
              const o = out.get(r.id) || { n: r.n, v: 0, key };
              o.v += v;
              out.set(r.id, o);
            });
            out.forEach((o) => (o.p = xaPct(o.v, tot.pv)));
            return out;
          };
          const a = bySec(P, t);
          const b = bySec(Pc, tc);
          // Rolling positions are netted first, so a futures, swap or forward roll reads as one line.
          const groups = new Map();
          const add = (m, side) =>
            m.forEach((o) => {
              const g = groups.get(o.key) || { key: o.key, now: 0, then: 0, nowN: [], thenN: [] };
              g[side] += o.p;
              g[`${side}N`].push(o.n);
              groups.set(o.key, g);
            });
          add(a, "now");
          add(b, "then");
          const movers = [...groups.values()]
            .map((g) => ({ ...xaRollName(g), now: g.now, then: g.then, gone: !g.nowN.length, fresh: !g.thenN.length, d: g.now - g.then }))
            .sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
          // The position named moves the way its class did; a larger one the other way is named as an offset.
          const big2 = (x) => x && Math.abs(x.d) >= 0.3 * Math.abs(top.d);
          const lead = movers.find((x) => Math.sign(x.d) === Math.sign(top.d));
          const off = movers.find((x) => Math.sign(x.d) === -Math.sign(top.d));
          const said = (x) =>
            x.gone
              ? `${x.label}, ${C.signed(x.then, 2)}pp of the fund on ${xaDay(c)}, ${x.many ? "are" : "is"} no longer among RiskManager's positions`
              : x.fresh
                ? `${x.label}, new since then, ${x.many ? "give" : "gives"} ${C.signed(x.now, 2)}pp`
                : `${x.label}${x.roll ? `, ${x.roll},` : ""} went from ${C.signed(x.then, 2)}pp to ${C.signed(x.now, 2)}pp`;
          const offWords = (x) =>
            x.gone
              ? `${x.label} no longer being held (${C.signed(x.then, 2)}pp on ${xaDay(c)})`
              : x.fresh
                ? `${x.label}, new since then (${C.signed(x.now, 2)}pp)`
                : `${x.label}${x.roll ? ` (${x.roll})` : ""}, which went from ${C.signed(x.then, 2)}pp to ${C.signed(x.now, 2)}pp`;
          const lw = big2(lead) && Math.abs(lead.d) >= 0.5 * Math.abs(top.d) ? said(lead) : "";
          // An offset is "partly" one only when it is smaller than what it offsets.
          const ow = big2(off) && (!lw || Math.abs(off.d) >= 0.5 * Math.abs(lead.d)) ? offWords(off) : "";
          const partly = ow && lw && Math.abs(off.d) < Math.abs(lead.d);
          if (lw) html += C.esc(`: ${lw}${ow ? (partly ? `; partly offset by ${ow}` : `; against it, ${ow}`) : ""}`);
          else {
            // No one line carries the move: the class's holdings by kind instead.
            const kinds = new Map();
            const put2 = (rows, tot, sign) =>
              rows.forEach((r) => {
                if (r.cls !== top.n) return;
                const v = big.m.k === "vol" ? (C.isNum(r.isd) ? r.isd * XA.SQ12 : null) : big.m.k === "v99" ? r.i99 : r.st ? r.st.gfc : null;
                if (!C.isNum(v)) return;
                const k = xaUnlisted().has(String(r.cls).toLowerCase()) && !XA.isDerivative(r) ? xaTitle(r.str || "its assets") : xaKindOf(r);
                kinds.set(k, (kinds.get(k) || 0) + sign * (xaPct(v, tot.pv) || 0));
              });
            put2(P, t, 1);
            put2(Pc, tc, -1);
            const parts = [...kinds.entries()].filter(([, v]) => Math.abs(v) >= 0.02).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 3);
            const rest = top.d - parts.reduce((s2, [, v]) => s2 + v, 0);
            if (parts.length) html += C.esc(`, across its holdings: ${parts.map(([k, v]) => `${k} ${C.signed(v, 2)}pp`).join(", ")}${Math.abs(rest) >= 0.02 ? `, the rest ${C.signed(rest, 2)}pp` : ""}`);
          }
        }
        html += ".";
      }
    }
    const rm = xaRemodel(f);
    if (rm) {
      const res = (v) => (v <= 0 ? `losing ${C.fmt(-v, 1)}%` : `gaining ${C.fmt(v, 1)}%`);
      const pct = (v) => `${C.signed(v, 1)}%`;
      html += ` ${C.esc(
        `${xaUnlisted().has(String(rm.n).toLowerCase()) ? `RiskManager re-modelled ${xaPoss(rm.n)} assets` : `A RiskManager model update moved ${xaPoss(rm.n)} assets`} on much the same holdings: in a repeat of the GFC they are now ${res(rm.now)} rather than ${res(rm.then).replace(/^(losing|gaining) /, (m) => (res(rm.now).startsWith(m.trim()) ? "" : m))}, ${C.signed(rm.d, 2)}pp of the fund` +
          (Math.abs(rm.re - rm.d) >= 0.05 ? ` (${C.signed(rm.re, 2)}pp from the same holdings' results)` : "") +
          (rm.carry.length ? `, mostly ${rm.carry.map((q) => `${xaTitle(q.n)} (${pct(q.then)} to ${pct(q.now)})`).join(" and ")}` : "") +
          "."
      )}`;
    }
    const lim = f.limit && C.isNum(f.limit.limit) ? f.limit : null;
    if (lim && sc.te) {
      const then = new Map(XA.teams(sc.te, "5Y").map((r) => [r.n, r]));
      const moved = XA.teams(s.te, "5Y")
        .map((r) => ({ r, u: XA.teamUse(r, lim.fum, lim.limit), b: then.get(r.n) ? XA.teamUse(then.get(r.n), lim.fum, lim.limit) : null }))
        .filter((x) => x.u && x.b && Math.abs(x.u.use - x.b.use) >= 5)
        .sort((x, y) => Math.abs(y.u.use - y.b.use) - Math.abs(x.u.use - x.b.use))[0];
      if (moved) {
        const m = xaMcrfTeam(moved.r, lim);
        html += ` ${C.esc(`${m ? m.name : moved.r.n}'s use of its MCRF team limit went from ${useOf(moved.b.use)} to ${useOf(moved.u.use)} on forecast tracking error (5-year look-back).`)}`;
      }
    }
    const D = xaDaily(ser);
    const ext = Object.keys(XA_EXTREME)
      .map((k) => ({ k, r: XA.range(ser.dates, D[k] || [], d, 1) }))
      .filter((x) => x.r && x.r.n > 100 && (x.r.now >= x.r.hi || x.r.now <= x.r.lo));
    ext.forEach((x) => {
      const high = x.r.now >= x.r.hi;
      const what = x.k === "gfc" ? (high ? "the smallest" : "the worst") : high ? "the highest" : "the lowest";
      html += ` ${C.esc(`${XA_EXTREME[x.k]}, ${x.k === "gfc" ? `${C.fmt(-x.r.now, 1)}%` : x.k === "beta" || x.k === "dur" ? C.fmt(x.r.now, 2) : `${C.fmt(x.r.now, 2)}%`}, is ${what} of the past year.`)}`;
    });
    return html;
  }
  // The class whose result in a repeat of the GFC moved most on much the same holdings, so that RiskManager's modelling,
  // not our positions, moved it: a move of 0.25pp of the fund or more, its assets' value within 5% of the other date's,
  // and at least 60% of the move from the same holdings' results changing.
  function xaRemodel(f) {
    const { s, sc, c } = f;
    const P = f.pos;
    const Pc = c ? xaPos(c) : null;
    if (!P || !Pc || !sc) return null;
    const g = (r) => (r.st && C.isNum(r.st.gfc) ? r.st.gfc : null);
    const by = (rows) => {
      const m = new Map();
      rows.forEach((r) => {
        if (XA.isDerivative(r) || !C.isNum(g(r))) return;
        const o = m.get(r.cls) || { pv: 0, g: 0, ids: new Map() };
        o.pv += r.pv || 0;
        o.g += g(r);
        const q = o.ids.get(r.id) || { pv: 0, g: 0, n: r.n };
        q.pv += r.pv || 0;
        q.g += g(r);
        o.ids.set(r.id, q);
        m.set(r.cls, o);
      });
      return m;
    };
    const a = by(P);
    const b = by(Pc);
    const out = [];
    a.forEach((o, n) => {
      const w = b.get(n);
      if (!w || !(o.pv > 0) || !(w.pv > 0) || Math.abs(o.pv / w.pv - 1) > 0.05) return;
      const d = xaPct(o.g, s.total.pv) - xaPct(w.g, sc.total.pv);
      let re = 0;
      const parts = [];
      o.ids.forEach((q, id) => {
        const v = w.ids.get(id);
        if (!(v && q.pv > 0 && v.pv > 0)) return;
        const x = (q.g / q.pv - v.g / v.pv) * q.pv;
        re += x;
        parts.push({ n: q.n, x, now: (q.g / q.pv) * 100, then: (v.g / v.pv) * 100 });
      });
      const reP = xaPct(re, s.total.pv);
      // The one or two positions that carry most of it, where they do.
      parts.sort((a2, b2) => Math.sign(re) * (b2.x - a2.x));
      const lead = [];
      let run = 0;
      for (const q of parts.slice(0, 2)) {
        if (Math.sign(q.x) !== Math.sign(re)) break;
        lead.push(q);
        run += q.x;
        if (Math.abs(run) >= 0.6 * Math.abs(re)) break;
      }
      const carry = Math.abs(run) >= 0.6 * Math.abs(re) ? lead : [];
      if (Math.abs(d) >= 0.25 && Math.sign(reP) === Math.sign(d) && Math.abs(reP) >= 0.6 * Math.abs(d)) out.push({ n, d, re: reP, now: (o.g / o.pv) * 100, then: (w.g / w.pv) * 100, carry });
    });
    return out.sort((x, y) => Math.abs(y.d) - Math.abs(x.d))[0] || null;
  }
  // How RiskManager models the unlisted classes in a repeat of the GFC: each class's result, the part on its
  // derivatives, whether only rates and inflation move it, and whether one position stands for it.
  function xaModel(f) {
    const { s, pos } = f;
    const t = s.total;
    const gT = t.st && t.st.gfc;
    const unl = xaUnlisted();
    return (s.tree || [])
      .filter((n) => n.kind === "cls" && unl.has(String(n.n).toLowerCase()) && C.isNum(n.pv) && n.pv > 0 && n.st && C.isNum(n.st.gfc))
      .map((n) => {
        const ty = n.t99 || {};
        const kinds = Object.keys(ty).filter((k) => C.isNum(ty[k]) && Math.abs(ty[k]) > 1e-4 * n.pv);
        const out = { n: n.n, pv: n.pv, g: n.st.gfc, gp: xaPct(n.st.gfc, n.pv), share: C.isNum(gT) && gT ? n.st.gfc / gT : null, kinds,
          ratesOnly: kinds.length > 0 && kinds.every((k) => ["rates", "inflation", "fx"].includes(k)), ownVol: n.sa && C.isNum(n.sa.vol) ? (n.sa.vol / n.pv) * 100 : null, deriv: null, one: null };
        if (pos) {
          const rows = pos.filter((r) => r.cls === n.n);
          const g = (r) => (r.st && C.isNum(r.st.gfc) ? r.st.gfc : 0);
          out.deriv = rows.filter((r) => XA.isDerivative(r)).reduce((a, r) => a + g(r), 0);
          const big = XA.posBySec(rows).sort((a, b) => (b.pv || 0) - (a.pv || 0))[0];
          if (big && big.pv >= 0.9 * n.pv) out.one = xaTitle(big.n);
          // Its currency forwards' loss is cash to pay; the rise in foreign currencies they imply turns its foreign-currency
          // assets' result in Australian dollars into their fall in their own currencies.
          const fw = rows.filter((r) => r.meta && r.meta.type === "FX forward");
          const fwNe = fw.reduce((a, r) => a + (r.nexp || 0), 0);
          const fwG = fw.reduce((a, r) => a + g(r), 0);
          const fa = rows.filter((r) => !XA.isDerivative(r) && r.meta && r.meta.ccy && r.meta.ccy !== "AUD");
          const faPv = fa.reduce((a, r) => a + (r.pv || 0), 0);
          const faG = fa.reduce((a, r) => a + g(r), 0);
          const move = fwNe ? fwG / fwNe : null;
          if (C.isNum(move) && move > 0.05 && move < 1.5 && faPv > 0.25 * n.pv && Math.abs(fwG) >= 0.2 * Math.abs(n.st.gfc)) {
            // The assets' gain on the currency is their value after the fall in their own currencies times its rise; the
            // hedges, sized to the assets before the fall, lose more than that.
            const gain = ((faPv + faG) / (1 + move)) * move;
            out.hedge = { loss: fwG, move: move * 100, aud: (faG / faPv) * 100, local: (1 - (faPv + faG) / (faPv * (1 + move))) * 100, pv: faPv, over: -fwG - gain };
          }
        }
        return out;
      });
  }
  // The model notes in words: a short form for the brief, a long one for the stress tests and Ties.
  function xaModelWords(f, long) {
    const ms = xaModel(f);
    const bits = [];
    ms.filter((m) => m.hedge).forEach((m) => {
      const h = m.hedge;
      const credit = /credit/i.test(m.n) ? ", well beyond what US high yield and leveraged loans lost in 2008 (about 30%)" : "";
      bits.push(long
        ? `${m.n} ${xaVerb(m.n, "loses", "lose")} ${C.fmt(-m.gp, 1)}% of ${xaVerb(m.n, "its", "their")} value (${xaMoney(-m.g)}${C.isNum(m.share) ? `, ${C.fmt(m.share * 100, 0)}% of the fund's loss` : ""}): ${xaVerb(m.n, "its", "their")} foreign-currency assets lose ${C.fmt(-h.aud, 1)}% in Australian dollars, which is ${C.fmt(h.local, 0)}% in their own currencies${credit}, while ${xaVerb(m.n, "its", "their")} currency forwards lose ${xaMoney(-h.loss)} as foreign currencies rise ${C.fmt(h.move, 0)}% against the Australian dollar, cash the fund would pay${h.over > 0 ? `, ${xaMoney(h.over)} more than the assets gain on the currency, as the hedges don't shrink when the assets fall` : ""}`
        : `${xaPoss(m.n)} foreign-currency assets fall ${C.fmt(h.local, 0)}% in their own currencies, and ${xaVerb(m.n, "its", "their")} currency forwards cost ${xaMoney(-h.loss)} in cash`);
    });
    // A class's derivatives carrying much of its loss, where the class matters to the fund's (2% of it or more).
    ms.filter((m) => !m.hedge && C.isNum(m.deriv) && m.deriv < 0 && Math.abs(m.deriv) >= 0.3 * Math.abs(m.g) && m.g < 0 && C.isNum(m.share) && m.share >= 0.02).forEach((m) => {
      const most = -m.deriv <= -m.g;
      bits.push(
        long
          ? `${m.n} ${xaVerb(m.n, "loses", "lose")} ${C.fmt(-m.gp, 1)}% of ${xaVerb(m.n, "its", "their")} value (${xaMoney(-m.g)}${C.isNum(m.share) ? `, ${C.fmt(m.share * 100, 0)}% of the fund's loss` : ""}), ${most ? `${xaMoney(-m.deriv)} of it on ${xaVerb(m.n, "its", "their")} derivatives` : `with ${xaVerb(m.n, "its", "their")} derivatives losing ${xaMoney(-m.deriv)}, partly offset by ${xaVerb(m.n, "its", "their")} assets`}`
          : most
            ? `${xaPoss(m.n)} derivatives carry ${xaMoney(-m.deriv)} of ${xaVerb(m.n, "its", "their")} ${xaMoney(-m.g)} loss`
            : `${xaPoss(m.n)} derivatives lose ${xaMoney(-m.deriv)}, more than ${xaVerb(m.n, "its", "their")} ${xaMoney(-m.g)} loss in all`
      );
    });
    const moves = (m) => (m.g >= 0 ? `${xaVerb(m.n, "gains", "gain")} ${C.fmt(m.gp, 1)}%` : `${xaVerb(m.n, "loses", "lose")} ${C.fmt(-m.gp, 1)}%`);
    ms.filter((m) => m.ratesOnly).forEach((m) =>
      bits.push(long ? `${m.n} ${moves(m)}, as RiskManager moves ${xaVerb(m.n, "it", "them")} only with interest rates and inflation, with no equity or credit risk` : `${m.n} ${xaVerb(m.n, "moves", "move")} only with interest rates and inflation`)
    );
    ms.filter((m) => m.one && !m.ratesOnly).forEach((m) =>
      bits.push(long ? `${m.n} ${moves(m)}, modelled as one position (${m.one})${C.isNum(m.ownVol) ? ` with ${C.fmt(m.ownVol, 1)}% volatility held alone` : ""}` : `one position, ${m.one}, stands for all of ${m.n}`)
    );
    if (!bits.length) return "";
    return long
      ? `How RiskManager models the unlisted classes in a repeat of the GFC: ${bits.join("; ")}. Confirm these with RiskManager's owner before relying on the fund's GFC figure.`
      : `RiskManager models some unlisted classes simply: ${bits.join("; ")} (Stress tests).`;
  }

  /* Forecast risk in brief */
  const xaRound = (v) => (C.isNum(v) ? String(Math.round(v)) : "n/a");
  function xaBrief(f) {
    const { s, refs, te, d } = f;
    const t = s.total;
    const vol = xaFig(t, "vol");
    const paras = [];
    paras.push(
      `On ${C.esc(xaDay(d))}, RiskManager forecasts the portfolio's volatility at ${figSpan(xaShow("vol", vol))} a year: in a typical year (one standard deviation) its value could move by about ${figSpan(xaMoney(t.vol))} either way, on ${figSpan(xaMoney(t.pv))}.`
    );
    const since = xaSince(f);
    if (since) paras.push(since);
    // Against the SAA, all on one date: the date's own reference portfolios, else RiskManager's latest complete run.
    const r2 = (v) => (C.isNum(v) ? Math.round(v * 100) / 100 : null);
    const va = r2(xaFig(refs.actual, "vol"));
    const ta = r2(xaFig(refs.ta, "vol"));
    const tb = r2(xaFig(refs.tb, "vol"));
    if ([va, ta, tb].every(C.isNum)) {
      const cb = xaClassBridge(f, "vol");
      const hold = ta - tb;
      const alloc = va - ta;
      const lead = refs.own
        ? "The portfolio's volatility is"
        : `On ${C.esc(xaDay(refs.date))}, RiskManager's latest complete run of the reference portfolios, the portfolio's volatility was ${figSpan(xaShow("vol", va))},`;
      const near = Math.abs(alloc) < 0.1 ? `in line with the SAA weights with our holdings (${figSpan(xaShow("vol", ta))})` : `${figSpan(`${C.fmt(Math.abs(alloc), 2)}pp`)} ${alloc > 0 ? "above" : "below"} the SAA weights with our holdings (${figSpan(xaShow("vol", ta))})`;
      let why = "";
      if (cb) {
        const rows = cb.rows.filter((r) => C.isNum(r.hold) && Math.abs(r.hold) >= 0.005).sort((a, b) => Math.abs(b.hold) - Math.abs(a.hold));
        const steady = cb.rows.filter((r) => C.isNum(r.ownb) && r.ownb < 4 && r.hold > 0).reduce((a, r) => a + r.hold, 0);
        const share = hold > 0 ? steady / hold : 0;
        const top = rows.slice(0, 3).map((r) => `${C.esc(r.n)} (${figSpan(`${C.signed(r.hold, 2)}pp`)})`);
        const named = top.length ? (Math.abs(rows[0].hold) >= 0.6 * Math.abs(hold) ? `, most of it ${top[0]}` : `, the largest parts ${top.length > 1 ? `${top.slice(0, -1).join(", ")} and ${top[top.length - 1]}` : top[0]}`) : "";
        why =
          `holding our assets rather than the benchmarks accounts for ${figSpan(`${C.signed(hold, 2)}pp`)}${named}` +
          (share >= 0.7 ? `: ${share >= 0.9 ? "almost all of it" : "most of it"} unlisted assets, modelled on their holdings against benchmarks of inflation or cash plus a margin, rather than our positioning` : "") +
          `. Not being at SAA weights ${Math.abs(alloc) < 0.005 ? "adds nothing" : `${alloc > 0 ? "adds" : "takes away"} ${figSpan(`${C.fmt(Math.abs(alloc), 2)}pp`)}`}.`;
      }
      paras.push(`${lead} ${near}. Of the ${figSpan(`${C.fmt(va - tb, 2)}pp`)} gap to the SAA benchmark's ${figSpan(xaShow("vol", tb))}, ${why}`);
    } else if (!refs.date) paras.push(C.esc("RiskManager has no complete run of the SAA reference portfolios at or before this date, so there is no comparison with the SAA."));
    if (te) {
      const sel = te.selection ? te.selection.t : null;
      const alloc = C.isNum(sel) ? te.t - sel : null;
      let p = `Against the Tracking Error dashboard's own model of the SAA benchmark, forecast tracking error is ${figSpan(xaShow("vol", te.t))} a year (${C.esc(XA_LB[te.lb])} look-back${s.teDate !== d ? `, ${C.esc(xaDay(s.teDate))}` : ""})`;
      if (C.isNum(sel))
        p += `; against benchmarks at our actual weights it is ${figSpan(xaShow("vol", sel))}, so ${Math.abs(alloc) < 0.05 ? "the asset allocation uses almost none of it" : `the asset allocation ${alloc > 0 ? "adds" : "takes away"} ${figSpan(`${C.fmt(Math.abs(alloc), 2)}pp`)}`}`;
      p += ".";
      const tg = xaTarget();
      if (C.isNum(tg) && te.t > 0) {
        const r3 = f.real && f.real.y3;
        const real = r3 && C.isNum(r3.te) && r3.te > 0 ? r3.te : null;
        p += ` The IRMP's alpha target of ${figSpan(`${C.signed(tg, 2)}pp`)} a year is against the official benchmark. Meeting it needs an information ratio of ` +
          (real ? `${figSpan(C.fmt(tg / real, 2))} at the realised 3-year tracking error against that benchmark (${figSpan(`${C.fmt(real, 2)}%`)}), or ` : "") +
          `${figSpan(C.fmt(tg / te.t, 2))} at this forecast against the dashboard's model of it` +
          (r3 && C.isNum(r3.ir) ? `; over the 3 years to ${C.esc(C.longMonth(f.real.month))} it was ${figSpan(C.fmt(r3.ir, 2))} (Risk ex-post).` : ".");
      }
      paras.push(p);
    }
    const v95l = xaFig(t, "v95l");
    const v99 = xaFig(t, "v99");
    const gfc = xaFig(t, "gfc");
    if (C.isNum(v99)) {
      let p = C.isNum(v95l)
        ? `In a month as bad as the worst 1 in 20 of the past 20 years the fund would lose about ${figSpan(xaShow("v95l", v95l))} (${figSpan(xaMoney(t.v95l))}); in the worst 1 in 100, ${figSpan(xaShow("v99", v99))} (${figSpan(xaMoney(t.v99))}).`
        : `In a month as bad as the worst 1 in 100 of the past 20 years the fund would lose about ${figSpan(xaShow("v99", v99))} (${figSpan(xaMoney(t.v99))}).`;
      if (C.isNum(gfc)) {
        p += ` A repeat of the global financial crisis would ${gfc < 0 ? "cost" : "add"} ${figSpan(xaShow("gfc", Math.abs(gfc), 1))} (${figSpan(xaMoney(Math.abs(t.st.gfc)))})`;
        const ga = xaFig(refs.actual, "gfc");
        const gta = xaFig(refs.ta, "gfc");
        const gtb = xaFig(refs.tb, "gfc");
        if ([ga, gta, gtb].every(C.isNum)) {
          const words = `${figSpan(xaShow("gfc", Math.abs(gta), 1))} at SAA weights with our holdings and ${figSpan(xaShow("gfc", Math.abs(gtb), 1))} for the SAA benchmark: the gap is our holdings as modelled, not our weights`;
          p += refs.own ? `, against ${words}.` : `. On ${C.esc(xaDay(refs.date))} it would have cost ${figSpan(xaShow("gfc", Math.abs(ga), 1))}, against ${words}.`;
        } else p += ".";
        const mw = xaModelWords(f, false);
        if (mw) p += ` ${C.esc(mw)}`;
      }
      paras.push(p);
    }
    put("xa-statement", paras.map((h) => `<p>${h}</p>`).join(""));
    xaAttention(f);
    xaKeyTable(f);
    const bits = [`RiskManager ${XA_ENT.actual}, ${xaDay(s.date)}`, `${(s.positions || 0).toLocaleString("en-AU")} positions`];
    if (refs.date) bits.push(`reference portfolios ${xaDay(refs.date)}`);
    if (te) bits.push(`Tracking Error dashboard ${xaDay(s.teDate)}`);
    put("xa-basis-line", C.esc(bits.join(" · ")));
    const r = f.real;
    put(
      "xa-realised",
      r && r.y3
        ? `<span title="${C.esc(`On the official monthly returns, 3 years to ${C.longMonth(r.month)}. Forecast volatility runs above realised partly because unlisted assets are valued infrequently and smoothly.`)}">${C.esc(`Realised 3 years: volatility ${C.fmt(r.y3.volR, 2)}% · tracking error ${C.fmt(r.y3.te, 2)}% · IR ${C.fmt(r.y3.ir, 2)}`)}</span> <button type="button" class="link-button" data-xtab="risk">Risk ex-post</button>`
        : ""
    );
    const tbv = xaFig(refs.tb, "vol");
    const cma = xaCmaVol(xaWhole(xaFig(refs.tb, "st:audup")));
    const eqWords = cma && cma.eq.length
      ? ` mainly because the long-run assumptions put ${cma.eq.map((e) => `${e.n} at ${C.fmt(e.cma, 1)}%`).join(" and ")} a year, hedged, where RiskManager's history gives ${cma.eq.map((e) => (C.isNum(e.rm) ? `${C.fmt(e.rm, 1)}%` : "n/a")).join(" and ")}, with each class's own currency, which offsets part of an international class's risk`
      : " because the assumptions are long-run";
    const cmaWords = cma
      ? `As a check, the IRMP's capital market assumptions give the SAA's weights a volatility of ${C.fmt(cma.vol, 1)}% a year` +
        (C.isNum(cma.x) ? ` with ${C.fmt(cma.x, 1)}% in foreign currency, the SAA benchmark's exposure as RiskManager measures it (${C.fmt(cma.hedged, 1)}% fully hedged)` : " (fully hedged: the assumptions as set up have no currency row)") +
        `${C.isNum(cma.cover) && cma.cover < 99.5 ? `, over the ${C.fmt(cma.cover, 0)}% of the SAA they cover` : ""}. That is above RiskManager's figures${eqWords}.`
      : "";
    // Two sentences on the page; the detail behind them in a tip.
    put(
      "xa-recon",
      te && C.isNum(te.p) && C.isNum(te.b) && C.isNum(tbv)
        ? `<details class="xa-recon-d"><summary>Two SAA benchmarks</summary><p>${C.esc(
            `Tracking error is against the Tracking Error dashboard's SAA benchmark, which treats the unlisted classes like their assets (volatility ${C.fmt(te.b, 2)}%). The SAA benchmark in the table is RiskManager's, with inflation- and cash-plus benchmarks for them (${C.fmt(tbv, 2)}%${refs.own ? "" : `, ${xaShortDay(refs.date)}`}), so it sits much further from the portfolio.`
          )} ` +
          tipped(
            "More",
            `The dashboard's own volatility for the portfolio is ${C.fmt(te.p, 2)}% on a ${XA_LB[te.lb]} look-back; RiskManager's is ${C.fmt(xaFig(s.total, "vol"), 2)}%. The IRMP's alpha target and the realised tracking error are against the official benchmark returns.`,
            cmaWords
          ) +
          "</p></details>"
        : ""
    );
    const notes = [
      "<p><b>Volatility</b> is RiskManager's forecast of how widely the fund's return could vary over a year, from its monthly model; its parts by asset class, client, manager and security add up to it. " +
        `<b>Value at risk</b> is the loss not expected to be exceeded at that confidence, from historical simulation over the history named. ${C.esc(XA_HZ)} The brief uses the one-month figures; the one-day figure on a year of history shows recent markets. ` +
        "<b>Tracking error</b> is the forecast spread of the fund's return against the Tracking Error dashboard's model of the SAA benchmark, from the same RiskManager positions, on the look-back chosen under Active risk.</p>",
      `<p><b>${C.esc(XA_REFN.tb)}</b> is the benchmarks at the SAA's weights (RiskManager's SAA TB); <b>${C.esc(XA_REFN.ta)}</b> is the SAA's weights with our actual positions in each asset class (SAA TA). The portfolio less SAA TA is the risk of not being at SAA weight, and SAA TA less SAA TB the risk of holding our assets rather than the benchmarks. RiskManager runs them on Wednesdays and at month-ends${refs.date && !refs.own ? `; for ${C.esc(xaDay(s.date))} they are from ${C.esc(xaDay(refs.date))}, its latest complete run, and the portfolio is compared with them on that date` : ""}.</p>`,
    ];
    put("xa-brief-notes", notes.join(""));
  }

  // The SAA's volatility on the IRMP's capital market assumptions, over the classes they cover: a check on RiskManager's.
  // With `fxPct`, the SAA benchmark's foreign-currency exposure (% of the fund) is added on the assumptions' currency
  // asset, where they have one; the equity classes' assumed volatilities come back beside RiskManager's own.
  function xaCmaVol(fxPct) {
    const p = DATA.policy || {};
    const c = p.cma;
    const w = p.saa && p.saa.current;
    if (!c || !Array.isArray(c.keys) || !Array.isArray(c.vol) || !Array.isArray(c.corr) || !w) return null;
    const keys = c.keys.filter((k, j) => C.isNum(w[k]) && w[k] > 0 && C.isNum(c.vol[j]));
    if (keys.length < 3) return null;
    const all = Object.values(w).filter(C.isNum).reduce((a, x) => a + x, 0);
    const unit = all > 1.5 ? 100 : 1;
    const idx = keys.map((k) => c.keys.indexOf(k));
    const rho = (a, b) => (a === b ? 1 : c.corr[a] && C.isNum(c.corr[a][b]) ? c.corr[a][b] : c.corr[b] && C.isNum(c.corr[b][a]) ? c.corr[b][a] : 0);
    let v = 0;
    idx.forEach((a, ia) => idx.forEach((b, ib) => (v += (w[keys[ia]] / unit) * (w[keys[ib]] / unit) * c.vol[a] * c.vol[b] * rho(a, b))));
    const hedged = Math.sqrt(v);
    let vx = null;
    const F = c.fx;
    if (F && C.isNum(F.vol) && Array.isArray(F.corr) && C.isNum(fxPct)) {
      const x = fxPct / 100;
      vx = v + x * x * F.vol * F.vol;
      idx.forEach((a, ia) => (vx += 2 * x * (w[keys[ia]] / unit) * c.vol[a] * F.vol * (C.isNum(F.corr[a]) ? F.corr[a] : 0)));
    }
    const cover = keys.reduce((a, k) => a + w[k], 0);
    const classes = (basis().attribution || {}).classes || [];
    const tree = (state.xaFrame && state.xaFrame.s && state.xaFrame.s.tree) || [];
    const eq = ["AE", "IE"].filter((k) => c.keys.includes(k)).map((k) => {
      const n = (classes.find((x) => x.key === k) || {}).name || k;
      const node = tree.find((x) => x.kind === "cls" && String(x.n).toLowerCase() === String(n).toLowerCase());
      return { k, n: xaInLine(n), cma: c.vol[c.keys.indexOf(k)], rm: node && node.sa && C.isNum(node.sa.vol) && node.pv ? (node.sa.vol / node.pv) * 100 : null };
    });
    return { vol: C.isNum(vx) && vx > 0 ? Math.sqrt(vx) : hedged, hedged, x: C.isNum(vx) ? fxPct : null, cover: all ? (cover / all) * 100 : null, month: p.saa.month, eq };
  }
  // A tail hedge lapsed since the other date: an option worth 0.5% of the fund or more in a GFC repeat then, gone now.
  function xaLapse(f) {
    const { s, sc, c, pos } = f;
    if (!sc || !c || !pos) return null;
    const then = xaPos(c);
    if (!then) return null;
    const opts = (rows) => {
      const m = new Map();
      rows.forEach((r) => {
        if (!(r.meta && r.meta.type === "Option" && r.st && C.isNum(r.st.gfc))) return;
        const o = m.get(r.id) || { n: r.n, g: 0 };
        o.g += r.st.gfc;
        m.set(r.id, o);
      });
      return m;
    };
    const a = opts(pos);
    const b = opts(then);
    const gone = [...b.entries()].filter(([id, o]) => xaPct(o.g, sc.total.pv) >= 0.5 && !(a.has(id) && a.get(id).g >= 0.1 * o.g)).sort((x, y) => y[1].g - x[1].g)[0];
    if (!gone) return null;
    const fresh = [...a.entries()].filter(([id, o]) => !b.has(id) && xaPct(o.g, s.total.pv) >= 0.5).sort((x, y) => y[1].g - x[1].g)[0];
    // Not replaced on this date: whether the latest date shows a new option of that size, so a month-end pack doesn't
    // carry a lapse that has since closed.
    let later = null;
    const last = XA_DATES[XA_DATES.length - 1];
    if (!fresh && last > s.date) {
      const lp = xaPos(last);
      const ls = xaSnap(last);
      if (lp && ls) {
        const nw = [...opts(lp).entries()].filter(([id, o]) => !a.has(id) && !b.has(id) && xaPct(o.g, ls.total.pv) >= 0.5).sort((x, y) => y[1].g - x[1].g)[0];
        if (nw) later = { d: last, n: xaTitle(nw[1].n), p: xaPct(nw[1].g, ls.total.pv) };
      }
    }
    return { n: xaTitle(gone[1].n), then: xaPct(gone[1].g, sc.total.pv), fresh: fresh ? { n: xaTitle(fresh[1].n), now: xaPct(fresh[1].g, s.total.pv) } : null, later };
  }
  // The few things a committee would act on, each from the figures, with a way to the section behind it. What is the
  // SAA's own design or RiskManager's modelling, rather than our positioning, is left out.
  function xaAttention(f) {
    const { s, c, fx, te, limit, refs } = f;
    const t = s.total;
    const items = [];
    if (fx && fx.L.min && fx.held.vol - fx.L.min.vol >= 0.1 && fx.best) {
      // The what-if nearest the least volatility stands for it only within a few points of it; otherwise the move is
      // weighed at the least-volatility point on the curve, and the nearest what-if is given for what it is.
      const near = Math.abs(fx.best.x - fx.L.min.x) <= 5;
      const b = near ? fx.best : { x: fx.L.min.x, vol: fx.L.min.vol, aud: fx.scaled ? -(fx.L.min.x * XA_AUD) / 100 : null };
      const dv = near && C.isNum(b.v99) && C.isNum(fx.held.v99) ? fx.held.v99 - b.v99 : null;
      // Exposures are the fund's in all, measured from what a 10% rise in the Australian dollar costs each.
      const gap = fx.scaled && fx.tbIn ? b.x - fx.tbX : null;
      const teFx = C.isNum(gap) && C.isNum(fx.fxVol) ? (fx.fxVol * Math.abs(gap)) / 100 : null;
      const teAll = C.isNum(teFx) && te && C.isNum(te.t) ? Math.sqrt(te.t * te.t + teFx * teFx) : null;
      const more = C.isNum(b.aud) && C.isNum(fx.held.aud) ? fx.held.aud - b.aud : null;
      const moreMoney = C.isNum(more) && C.isNum(fx.held.pv) ? (more / 100) * fx.held.pv : null;
      let html =
        `On RiskManager's what-ifs${fx.date !== s.date ? ` of ${C.esc(xaDay(fx.date))}` : ""}, ` +
        (fx.measured
          ? `the fund holds ${figSpan(`${C.fmt(fx.x, 1)}%`)} of its value in foreign currency${fx.tbIn ? ` and the SAA benchmark ${figSpan(`${C.fmt(fx.tbX, 1)}%`)}` : ""}, measured from what a 10% rise in the Australian dollar costs each. `
          : fx.xIn
            ? `the exposure as held reads about ${figSpan(xaExpo(fx))} off the volatility curve. `
            : "the exposure as held is outside the what-ifs' range. ") +
        `Volatility would be lowest, ${figSpan(xaShow("vol", fx.L.min.vol))}, near ${figSpan(`${xaRound(fx.L.min.x)}%`)}` +
        (near
          ? C.isNum(dv) && C.isNum(b.gfc) && C.isNum(fx.held.gfc) ? `: at RiskManager's ${b.set}% what-if${fx.scaled ? ` (${C.fmt(b.x, 0)}% of the fund)` : ""}, value at risk at 99% ${figSpan(`${C.fmt(Math.abs(dv), 1)}pp`)} ${dv >= 0 ? "lower" : "higher"} and a repeat of the GFC costing ${figSpan(`${C.fmt(-b.gfc, 1)}%`)} rather than ${figSpan(`${C.fmt(-fx.held.gfc, 1)}%`)}` : ""
          : `, where RiskManager ran no what-if: its nearest, the ${fx.best.set}% what-if${fx.scaled ? ` (${C.fmt(fx.best.x, 0)}% of the fund)` : ""}, has ${figSpan(xaShow("vol", fx.best.vol))} against the fund's ${figSpan(xaShow("vol", fx.held.vol))}`) +
        ".";
      const against = [
        C.isNum(gap) && Math.abs(gap) >= 1
          ? `${near ? "" : `at about ${C.fmt(b.x, 0)}%, `}${figSpan(`${C.fmt(Math.abs(gap), 0)}pp`)} ${gap > 0 ? "more" : "less"} foreign currency than the SAA benchmark, about ${figSpan(`${C.fmt(teFx, 1)}pp`)} of tracking error on its own at the what-ifs' ${C.fmt(fx.fxVol, 1)}% currency volatility${C.isNum(teAll) ? `, taking the fund's from ${figSpan(`${C.fmt(te.t, 2)}%`)} to about ${figSpan(`${C.fmt(teAll, 1)}%`)} if it moves apart from the rest` : ""}`
          : "",
        C.isNum(more) && more > 0.05 ? `a 10% rise in the Australian dollar costing ${near ? "" : "about "}${figSpan(`${C.fmt(-b.aud, 1)}%`)} rather than ${figSpan(`${C.fmt(-fx.held.aud, 1)}%`)}${C.isNum(moreMoney) ? `, ${figSpan(xaMoney(moreMoney))} more` : ""}` : "",
      ].filter(Boolean);
      if (against.length) html += ` Against that: ${against.join("; and ")}.`;
      const key = (fx.measured ? `${figSpan(`${C.fmt(fx.x, 1)}%`)} foreign currency${fx.tbIn ? `, SAA ${figSpan(`${C.fmt(fx.tbX, 1)}%`)}` : ""}; ` : "") + `least risk near ${figSpan(`${xaRound(fx.L.min.x)}%`)}`;
      items.push({ head: "Currency exposure", sec: "xa-stress", link: "The what-ifs", html, key });
    } else if (!fx) {
      const xh = xaWhole(xaFig(t, "st:audup"));
      const xb = xaWhole(xaFig(refs.tb, "st:audup"));
      items.push({
        head: "Currency exposure", sec: "xa-stress", link: "The what-ifs",
        key: C.isNum(xh) ? `${figSpan(`${C.fmt(xh, 1)}%`)} foreign currency${C.isNum(xb) ? `, SAA ${figSpan(`${C.fmt(xb, 1)}%`)}` : ""}` : "no what-ifs this month",
        html: (C.isNum(xh) ? `The fund holds ${figSpan(`${C.fmt(xh, 1)}%`)} of its value in foreign currency${C.isNum(xb) ? ` against ${figSpan(`${C.fmt(xb, 1)}%`)} for the SAA benchmark${refs.own ? "" : ` (${C.esc(xaShortDay(refs.date))})`}` : ""}, measured from what a 10% rise in the Australian dollar costs each, but ` : "") +
          C.esc(`RiskManager's currency what-ifs have no figures for this date's month-end, so the trade-off of moving the hedge can't be weighed here.`),
      });
    }
    const L = xaLiqFacts(f);
    if (L && L.need < 0) {
      const top = L.types[0];
      const short = (v) => (v < 1 ? "behind" : "");
      const x = (v) => figSpan(xaTimes(v).replace(" times", "×"), short(v));
      items.push({
        head: "Liquidity and hedging", sec: "xa-stress", link: "Stress tests",
        key: `GFC cash call ${figSpan(xaMoney(-L.need))}; cover ${x(L.coverOwn)}${L.free > 0 ? `, ${x(L.coverTwo)} with bonds` : ""}`,
        html: `In a repeat of the GFC the fund's derivatives would need about ${figSpan(xaMoney(-L.need))} of cash (${figSpan(`${C.fmt(-L.needPct, 1)}%`)} of the fund)${top ? `, ${figSpan(xaMoney(-top[1]))} of it for ${C.esc(XA_DTYPE[top[0]] || String(top[0]).toLowerCase())}` : ""}, against ${figSpan(xaMoney(L.own))} of the fund's own cash at call: ${figSpan(xaTimes(L.coverOwn))} cover` +
          (L.free > 0 ? `, or about ${figSpan(xaTimes(L.coverTwo))} with ${figSpan(xaMoney(L.free))} of government bonds not out on repo, which rise about ${C.fmt(L.govGain, 0)}% in this repeat` : "") +
          ((L.free > 0 ? L.coverTwo : L.coverOwn) < 1 ? `; the rest would come from selling other liquid assets, or from the repo staying open` : "") +
          `.` +
          (L.repo || L.term ? ` Counting ${[L.repo ? `${figSpan(xaMoney(L.repo))} of repo (${C.esc(xaDue(L))})` : "", L.term ? `${figSpan(xaMoney(L.term))} of term deposits` : ""].filter(Boolean).join(" and ")} as cash ${L.free > 0 ? "too" : ""}, cover is ${figSpan(xaTimes(L.free > 0 ? L.coverAll : L.cover))}, if the repo keeps rolling.`.replace(" as cash ,", " as cash,") : "") +
          ` With that met from liquid assets, unlisted assets would rise from ${figSpan(`${C.fmt(L.now, 1)}%`)} to ${figSpan(`${C.fmt(L.after, 1)}%`)} of the fund, or ${figSpan(`${C.fmt(L.lag, 1)}%`)} if their valuations lag.` +
          xaModel(f)
            .filter((m) => m.hedge && C.isNum(m.hedge.over) && xaPct(m.hedge.over, t.pv) >= 0.5)
            .map((m) => ` ${C.esc(`${xaPoss(m.n)} currency forwards would cost`)} ${figSpan(xaMoney(m.hedge.over))} ${C.esc(`more than ${xaVerb(m.n, "its", "their")} assets gain on the currency, as the hedges don't shrink when the assets fall: a question for the hedge ratio on unlisted assets.`)}`)
            .join(""),
      });
    }
    const lapse = xaLapse(f);
    if (lapse)
      items.push({
        head: "Tail hedge", sec: "xa-stress", link: "Stress tests",
        key: `${figSpan(`${C.signed(lapse.then, 2)}pp`)} GFC hedge gone${lapse.fresh ? "; replaced" : lapse.later ? `; replaced by ${C.esc(xaShortDay(lapse.later.d))}` : ", not replaced"}`,
        html: C.esc(`${lapse.n}, worth ${C.signed(lapse.then, 2)}pp of the fund in a repeat of the GFC on ${xaDay(c)}, is no longer among RiskManager's positions on ${xaDay(s.date)}`) +
          (lapse.fresh
            ? C.esc(`; ${lapse.fresh.n} gives ${C.signed(lapse.fresh.now, 2)}pp now.`)
            : C.esc(`, and no option of that size had replaced it then.`) + (lapse.later ? ` <b>${C.esc(`Replaced by ${xaDay(lapse.later.d)}:`)}</b> ${C.esc(`${lapse.later.n}, ${C.signed(lapse.later.p, 2)}pp.`)}` : "")),
      });
    const bits = [];
    const keys = [];
    if (limit && C.isNum(limit.limit)) {
      const used = XA.teams(s.te, "5Y").map((r) => ({ r, u: XA.teamUse(r, limit.fum, limit.limit) })).filter((x) => x.u).sort((a, b) => b.u.use - a.u.use);
      if (used.length) {
        const top = used[0];
        const m = xaMcrfTeam(top.r, limit);
        keys.push(`${C.esc(m ? m.name : top.r.n)} ${figSpan(useOf(top.u.use), C.isNum(limit.amber) && top.u.use >= limit.amber ? "behind" : "")} of limit`);
        bits.push(`${C.esc(m ? m.name : top.r.n)} uses ${figSpan(useOf(top.u.use))} of its MCRF team limit on forecast risk (5-year look-back, as MCRF Internal measures it)${C.isNum(limit.amber) && top.u.use >= limit.amber ? `, past the ${C.fmt(limit.amber, 0)}% amber line` : ""}${m && C.isNum(m.util) ? `, against ${figSpan(useOf(m.util))} realised at ${C.esc(monthEnd(limit.month))}` : ""}${used.length > 1 ? `; the other teams ${figSpan(useOf(used[1].u.use))} or less` : ""}.`);
      }
    }
    const tg = xaTarget();
    if (te && C.isNum(tg) && te.t > 0) {
      const r3 = f.real && f.real.y3;
      const real = r3 && C.isNum(r3.te) && r3.te > 0 ? r3.te : null;
      keys.push(`IR needed ${figSpan(C.fmt(tg / te.t, 2))}${r3 && C.isNum(r3.ir) ? `, 3y ${figSpan(C.fmt(r3.ir, 2))}` : ""}`);
      bits.push(
        `Reaching the IRMP's ${figSpan(`${C.signed(tg, 2)}pp`)} target needs an information ratio of ` +
          (real ? `${figSpan(C.fmt(tg / real, 2))} at the realised 3-year tracking error (${figSpan(`${C.fmt(real, 2)}%`)}, against the official benchmark), or ` : "") +
          `${figSpan(C.fmt(tg / te.t, 2))} at the ${figSpan(xaShow("vol", te.t))} forecast (against the dashboard's model of it)` +
          (r3 && C.isNum(r3.ir) ? `; over 3 years it was ${figSpan(C.fmt(r3.ir, 2))}.` : ".")
      );
    }
    if (bits.length) items.push({ head: "Active risk", sec: "xa-te", link: "Active risk", html: bits.join(" "), key: keys.join("; ") });
    // Positioning against SAA weights with our holdings, only where ours differs: what is the SAA's own design or
    // RiskManager's modelling calls for no decision.
    const cb = xaClassBridge(f, "vol");
    if (cb) {
      const sum = (k, eqOnly) => cb.rows.filter((r) => !eqOnly || /equit/i.test(r.n)).reduce((a, r) => a + (C.isNum(r[k]) ? r[k] : 0), 0);
      const pE = sum("a") ? (sum("a", true) / sum("a")) * 100 : null;
      const taE = sum("ta") ? (sum("ta", true) / sum("ta")) * 100 : null;
      if (C.isNum(pE) && C.isNum(taE) && pE - taE >= 5)
        items.push({ head: "Equity concentration", sec: "xa-types", link: "What kind of risk", key: `${figSpan(`${C.fmt(pE, 0)}%`)} of volatility, at SAA weights ${figSpan(`${C.fmt(taE, 0)}%`)}`, html: `Equities carry ${figSpan(`${C.fmt(pE, 0)}%`)} of forecast volatility against ${figSpan(`${C.fmt(taE, 0)}%`)} at SAA weights with our holdings: our weights add ${figSpan(`${C.fmt(pE - taE, 0)}pp`)}.` });
    }
    const da = xaFig(refs.actual, "dur");
    const dta = xaFig(refs.ta, "dur");
    const db = xaFig(refs.tb, "dur");
    if (C.isNum(da) && C.isNum(dta) && Math.abs(da - dta) >= 0.25)
      items.push({
        head: "Interest rates", sec: "xa-rates", link: "Rates",
        key: `duration ${figSpan(xaShow("dur", da))}, at SAA weights ${figSpan(xaShow("dur", dta))}`,
        html: `${refs.own ? "Duration is" : `On ${C.esc(xaDay(refs.date))}, RiskManager's latest complete run of the reference portfolios, duration was`} ${figSpan(xaShow("dur", da))} against ${figSpan(xaShow("dur", dta))} at SAA weights with our holdings${C.isNum(db) ? ` (${figSpan(xaShow("dur", db))} for the SAA benchmark)` : ""}: our weights ${da > dta ? "add" : "take off"} ${figSpan(`${C.fmt(Math.abs(da - dta), 2)} years`)}.`,
      });
    put(
      "xa-attention",
      items.length
        ? `<h3 class="xa-att-head">Key risks</h3><ul class="xa-att">${items
            .slice(0, 5)
            .map(
              (x) =>
                `<li><details class="xa-att-row"><summary><span class="xa-att-name">${C.esc(x.head)}</span><span class="xa-att-key">${x.key || ""}</span></summary>` +
                `<p>${x.html} <button type="button" class="link-button xa-att-link" data-xsec="${x.sec}">${C.esc(x.link)}</button></p></details></li>`
            )
            .join("")}</ul>`
        : ""
    );
  }

  // A figure's past year: a line from its low to its high with this date's dot; the figures are in its tip.
  function xaRangeCell(r, dp, d, loss = false) {
    if (!r) return '<td class="xa-rng muted">–</td>';
    const W = 52;
    const x = (v) => 3 + ((v - r.lo) / (r.hi - r.lo || 1)) * (W - 6);
    const svg = `<svg width="${W}" height="10" aria-hidden="true" focusable="false"><line class="xa-rng-line" x1="3" x2="${W - 3}" y1="5" y2="5"/><circle class="xa-rng-dot" cx="${x(r.now).toFixed(1)}" cy="5" r="2.6"/></svg>`;
    const tip = loss
      ? `Over the year to ${xaDay(d)}: the loss ran from ${C.fmt(-r.hi, dp)} to ${C.fmt(-r.lo, dp)}. This date's loss is worse than ${C.fmt(100 - r.pct, 0)}% of the year's days.`
      : `Over the year to ${xaDay(d)}: low ${C.fmt(r.lo, dp)}, high ${C.fmt(r.hi, dp)}. This date's figure is above ${C.fmt(r.pct, 0)}% of the year's days.`;
    return `<td class="xa-rng" data-csv="${C.esc(`${C.fmt(r.lo, dp)} to ${C.fmt(r.hi, dp)}`)}"><span class="tipped" tabindex="0" data-tip="${C.esc(tip)}">${svg}<span class="visually-hidden">${C.esc(`${C.fmt(r.lo, dp)} to ${C.fmt(r.hi, dp)}`)}</span></span></td>`;
  }
  // The key figures: the portfolio beside the two reference portfolios, its change and its past year.
  function xaKeyTable(f) {
    const { s, refs, te, tec, sc, c, ser, d } = f;
    const t = s.total;
    const tc = sc ? sc.total : null;
    const D = xaDaily(ser);
    const refHead = (k) =>
      `<th scope="col"><span class="tipped" tabindex="0" data-tip="${C.esc(xaRefTip(k))}">${C.esc(XA_REFS[k])}</span>${refs.date && !refs.own ? `<span class="sub">${C.esc(`as at ${xaShortDay(refs.date)}`)}</span>` : ""}</th>`;
    const row = (key, dp = 2) => {
      const M = XA_MEAS[key];
      const a = xaFig(t, key);
      const ch = tc ? C.diff(a, xaFig(tc, key)) : null;
      return `<tr><th class="text" scope="row"><span class="tipped" tabindex="0" data-tip="${C.esc(M.tip)}">${C.esc(M.label)}</span></th>` +
        `${num(a, dp)}${num(xaFig(refs.ta, key), dp)}${num(xaFig(refs.tb, key), dp)}${!c ? "" : C.isNum(ch) ? `<td>${C.esc(C.signed(ch, dp))}</td>` : `<td>${NA}</td>`}` +
        `${xaRangeCell(XA.range(ser.dates, D[key] || [], d, 1), dp, d, key === "gfc")}</tr>`;
    };
    const teSer = ser.te && ser.te.total ? ser.te : null;
    const teRow = (label, tip, v, vc, arr) =>
      `<tr><th class="text" scope="row"><span class="tipped" tabindex="0" data-tip="${C.esc(tip)}">${C.esc(label)}</span></th>${num(v)}<td class="muted">–</td><td class="muted">–</td>` +
      `${!c ? "" : C.isNum(v) && C.isNum(vc) ? `<td>${C.esc(C.signed(v - vc, 2))}</td>` : `<td>${NA}</td>`}${xaRangeCell(arr && s.teDate ? XA.range(ser.teDates || [], arr, s.teDate, 1) : null, 2, s.teDate || d)}</tr>`;
    put(
      "xa-key-table",
      `<caption class="visually-hidden">Forecast risk: the portfolio, SAA weights with our holdings, and the ${C.esc(XA_REFN.tb)}</caption>` +
        `<thead><tr><th class="text" scope="col">Measure</th><th scope="col">Portfolio</th>${refHead("ta")}${refHead("tb")}${c ? `<th scope="col">Change<span class="sub">since ${C.esc(xaShortDay(c))}</span></th>` : ""}<th scope="col" class="xa-rng-head">Past year<span class="sub">range</span></th></tr></thead><tbody>` +
        ["vol", "v95l", "v99", "v95"].map((k) => row(k)).join("") + row("beta", 2) + row("dur", 2) + row("gfc", 1) +
        (te ? teRow(`Tracking error, ${XA_LB[te.lb]}, %`, `Forecast tracking error against the Tracking Error dashboard's model of the SAA benchmark. ${xaRefTip("te")}`, te.t, tec && tec.t, teSer ? teSer.total[`t${te.lb}`] : null) : "") +
        (te && te.selection ? teRow("At actual weights, %", "Tracking error against the benchmarks held at the fund's actual weights: what the managers and positions add, without the asset mix's tilts.", te.selection.t, tec && tec.selection && tec.selection.t, teSer && teSer.selection ? teSer.selection[`t${te.lb}`] : null) : "") +
        "</tbody>"
    );
  }

  // The charts over time, drawn once their plots have a width. Both brief charts run on RiskManager's daily dates over
  // the same window, to the latest date, so they line up; the reference portfolios' weekly figures are joined across.
  function xaDrawTs() {
    const f = state.xaFrame;
    if (!f) return;
    const { ser, d } = f;
    const days = ser.dates || [];
    const years = state.xaRange === "all" ? null : Number(state.xaRange);
    const sp = XA.viewSpan(days, years, d);
    if (!sp) return;
    const cut = (a) => (a || []).slice(sp[0], sp[1] + 1);
    const dates = cut(days);
    let shade = -1;
    dates.forEach((x, j) => {
      if (x < XA_DATES[0]) shade = j;
    });
    const D = xaDaily(ser);
    const m = state.xaAbs;
    const ref = (ent) => {
      const r = ser.refs[ent];
      if (!r || !r[m]) return null;
      return xaOnto(days, ser.refDates, r[m].map((x, k) => xaPct(x, r.pv[k])));
    };
    const line = (v, o) => (v ? { v: xaJoin(cut(v)), r: xaCarry(cut(v)), raw: cut(v), ...o } : null);
    const events = (XS.events || []).filter((e) => e && e.date && dates.includes(e.date));
    const markOf = (vals, thr, word) => {
      const out = XA.jumps(dates, vals, thr).map((x) => ({ j: x.j, short: `${C.signed(x.delta, 2)}${word} since ${xaShortDay(x.from)}`, text: `${xaDay(x.d)}: ${C.signed(x.delta, 2)}${word} since ${xaDay(x.from)}. Not explained in the data: a change in the portfolio, in markets or in RiskManager's model.` }));
      events.forEach((e) => {
        const j = dates.indexOf(e.date);
        const was = out.find((x) => x.j === j);
        if (was) was.text = `${xaDay(e.date)}: ${e.text}`;
        else out.push({ j, short: e.text, text: `${xaDay(e.date)}: ${e.text}` });
      });
      return out;
    };
    const ro = rollOf();
    const real = m === "vol" ? xaRealOnto(days, ro && ro.vol3) : null;
    $("xa-abs-title").textContent = { vol: "Forecast volatility, % a year", v99: "Value at risk, 99% over a month, %", v95l: "Value at risk, 95% over a month, %" }[m] || "Forecast volatility, % a year";
    xaLines("xa-abs", {
      dates,
      chosen: d,
      floor: 0,
      shade,
      marks: markOf(cut(D[m]), { vol: 0.3, v99: 0.5, v95l: 0.3 }[m] || 0.3, "pp"),
      fmtv: (v) => `${C.fmt(v, 2)}%`,
      series: [
        line(ref(XA_ENT.saaBench), { cls: "line-benchmark", dot: "dot-benchmark", label: "SAA benchmark", name: "SAA benchmark" }),
        line(ref(XA_ENT.raw), { cls: "xa-line-raw", dot: "dot-thin", name: "Before unlisted modelling" }),
        real ? line(real, { cls: "line-free", dot: "dot-thin", name: "Realised, 3 years" }) : null,
        line(ref(XA_ENT.saaActual), { cls: "line-dash", dot: "dot-dash", name: "SAA, our holdings" }),
        { v: cut(D[m]), cls: "line-return", dot: "dot-return", label: "Portfolio", labelCls: "label-return", name: "Portfolio" },
      ].filter(Boolean),
    });
    put(
      "xa-abs-legend",
      key(sample("line-return"), `Portfolio (${C.esc(XA_ENT.actual)}), each day`) + key(sample("line-dash"), C.esc(XA_REFN.ta)) + key(sample("line-benchmark"), C.esc(XA_REFN.tb)) +
        key(sample("xa-line-raw"), "Before unlisted modelling") + (real ? key(sample("line-free"), "Realised, 3 years (Risk ex-post)") : "") +
        (shade > 0 ? key(ICON('<rect class="xa-nodetail" width="14" height="10"/>'), "No detail to open") : "") +
        key(ICON('<path class="xa-mark" d="M3 2h8l-4 6z"/>'), "A large move in a day") +
        '<span class="legend-note">The reference portfolios are run on Wednesdays and at month-ends and joined between.</span>'
    );
    const te = ser.te;
    const lb = state.xaLb;
    if (te && te.total) {
      const on = (arr) => (arr ? xaOnto(days, ser.teDates, arr) : null);
      const tline = (arr, o) => (arr ? { v: xaJoin(cut(arr)), r: xaCarry(cut(arr)), raw: cut(arr), ...o } : null);
      const realTe = xaRealOnto(days, ro && ro.te3);
      $("xa-te-title").textContent = `Forecast tracking error, % a year (${XA_LB[lb]} look-back)`;
      const tot = on(te.total[`t${lb}`]);
      xaLines("xa-te", {
        dates,
        chosen: f.s.teDate || d,
        floor: 0,
        shade,
        marks: markOf(cut(tot), 0.15, "pp"),
        fmtv: (v) => `${C.fmt(v, 2)}%`,
        series: [
          lb !== "1Y" ? tline(on(te.total.t1Y), { cls: "line-thin", dot: "dot-thin", name: "Against SAA, 1 year" }) : null,
          tline(realTe, { cls: "line-free", dot: "dot-thin", name: "Realised, 3 years" }),
          te.selection ? tline(on(te.selection[`t${lb}`]), { cls: "line-dash", dot: "dot-dash", name: "At actual weights" }) : null,
          tline(tot, { cls: "line-return", dot: "dot-return", label: "Against SAA", labelCls: "label-return", name: "Against SAA" }),
        ].filter(Boolean),
        empty: "The Tracking Error dashboard has no figures for these dates.",
      });
      put(
        "xa-tets-legend",
        key(sample("line-return"), `Against the dashboard's SAA benchmark, ${XA_LB[lb]}`) + (te.selection ? key(sample("line-dash"), `Against benchmarks at actual weights, ${XA_LB[lb]}`) : "") +
          (lb !== "1Y" ? key(sample("line-thin"), "Against SAA, 1-year") : "") + key(sample("line-free"), "Realised, 3 years (Risk ex-post)") +
          '<span class="legend-note screen-only">Point to read a date; click to choose the nearest date with detail.</span>'
      );
    } else {
      xaLines("xa-te", { dates: [], series: [], empty: "The Tracking Error dashboard has not been read: set it up in data/exante_config.json and refresh." });
      put("xa-tets-legend", "");
    }
    xaDrawMix(f, years);
  }
  // The kinds of risk over time, as shares of the fund's value at risk on the reference portfolios' dates: equity and
  // currency always, and the next largest.
  function xaDrawMix(f, years) {
    const { ser, d, s } = f;
    const tk = `t${state.xaTypes}`;
    const wk = ser.weekly || {};
    const tot = state.xaTypes === "99" ? wk.v99 : wk.v95;
    const ds = ser.refDates || [];
    const sp = XA.viewSpan(ds, years, d);
    if (!sp) return;
    const cut = (a) => (a || []).slice(sp[0], sp[1] + 1);
    const t = s.total[tk] || {};
    const has = (k) => wk[tk] && wk[tk][k];
    const next = Object.keys(XA_TY).filter((k) => k !== "equity" && k !== "fx" && C.isNum(t[k]) && has(k)).sort((a, b) => Math.abs(t[b]) - Math.abs(t[a]))[0];
    const keys = ["equity", "fx", next].filter((k) => k && has(k));
    const cls = { equity: ["line-return", "dot-return"], fx: ["line-dash", "dot-dash"] };
    xaLines("xa-mix", {
      dates: cut(ds),
      chosen: d,
      fmtv: (v) => `${C.fmt(v, 0)}%`,
      series: keys.map((k) => ({
        v: cut(wk[tk][k]).map((v, j) => xaPct(v, cut(tot)[j])),
        cls: (cls[k] || ["line-thin", "dot-thin"])[0], dot: (cls[k] || ["line-thin", "dot-thin"])[1], label: XA_TY[k], name: XA_TY[k], labelCls: k === "equity" ? "label-return" : "",
      })),
    });
    put(
      "xa-types-legend",
      keys.map((k) => key(sample((cls[k] || ["line-thin"])[0]), XA_TY[k])).join("") +
        `<span class="legend-note">Each kind's share of the fund's value at risk at ${state.xaTypes}%, on the dates the reference portfolios are run; below zero, it offsets the rest.</span>`
    );
  }

  /* Why our risk differs from the SAA benchmark */
  // Asset class by asset class on the reference portfolios' date: each portfolio's contribution to the measure, as a
  // figure of its own fund. The primary portfolio's classes are taken on the same date.
  function xaClassBridge(f, key) {
    const { s, refs } = f;
    const ta = s.refs && s.refs[XA_ENT.saaActual];
    const tb = s.refs && s.refs[XA_ENT.saaBench];
    if (!ta || !tb || !ta.cls || !tb.cls) return null;
    const amt = {
      vol: (r) => (C.isNum(r.isd) ? r.isd * XA.SQ12 : null), v99: (r) => r.i99, v95l: (r) => r.i95l, v95: (r) => r.i95,
      gfc: (r) => (r.st ? r.st.gfc : r.gfc), beta: (r) => r.bpv, dur: (r) => (C.isNum(r.dv01) ? -r.dv01 * 1e4 : null),
    }[key];
    const actual = refs.own ? (s.tree || []).filter((n) => n.kind === "cls").map((n) => ({ ...n })) : s.atRef && s.atRef.cls ? s.atRef.cls.map((r) => ({ ...r })) : null;
    if (!actual) return null;
    const apv = refs.actual && refs.actual.pv;
    const scale = (pv) => (r) => {
      const a = amt(r);
      if (!C.isNum(a) || !C.isNum(pv) || !pv) return null;
      return key === "beta" || key === "dur" ? a / pv : (a / pv) * 100;
    };
    const out = XA.classBridge(
      actual.map((r) => ({ ...r, _v: scale(apv)(r) })),
      ta.cls.map((r) => ({ ...r, _v: scale(ta.total.pv)(r) })),
      tb.cls.map((r) => ({ ...r, _v: scale(tb.total.pv)(r) })),
      (r) => r._v
    );
    const w = (list, pv, n) => {
      const r = list.find((x) => x.n === n);
      return r && C.isNum(r.pv) && pv ? (r.pv / pv) * 100 : null;
    };
    const own = (list, n) => {
      const r = list.find((x) => x.n === n);
      return r && r.sa && C.isNum(r.sa.vol) && r.pv ? (r.sa.vol / r.pv) * 100 : null;
    };
    out.rows.forEach((r) => {
      r.w = w(actual, apv, r.n);
      r.wta = w(ta.cls, ta.total.pv, r.n);
      r.own = own(actual, r.n);
      r.ownb = own(tb.cls, r.n);
    });
    out.rows.sort((a, b) => Math.abs(b.hold) + Math.abs(b.alloc) - (Math.abs(a.hold) + Math.abs(a.alloc)));
    return out;
  }
  let xaStepRows = [];
  let xaStepScale = null;
  function xaBridge(f) {
    const { refs, s } = f;
    const key = state.xaBridge;
    const v = (t) => xaFig(t, key);
    const steps = XA.bridge({ tb: v(refs.tb), ta: v(refs.ta), tilt: v(refs.tilt), actual: v(refs.actual) });
    const M = XA_MEAS[key];
    const gfc = key === "gfc";
    const why = s.refNote && s.refNote.pulled
      ? `RiskManager's run of ${xaDay(s.refNote.pulled)} has no figures for ${(s.refNote.missing || []).map((c) => XA_PLAIN[c] || c).join(" or ") || "some of its reference portfolios"}, so the bridge is as at ${xaDay(refs.date)}, its latest complete run, with the portfolio on that date. `
      : !refs.own && refs.date ? `RiskManager runs the reference portfolios on Wednesdays and at month-ends, so the bridge is as at ${xaDay(refs.date)}, with the portfolio on that date. ` : "";
    if (!steps) {
      put("xa-bridge-lede", C.esc(refs.date ? `${why}RiskManager's reference portfolios have no ${M.word} on ${xaDay(refs.date)}.` : `RiskManager has no complete run of the reference portfolios at or before ${xaDay(s.date)}.`));
      ["xa-steps-table", "xa-bridge-table", "xa-bridge-notes"].forEach((id) => put(id, ""));
      xaStepRows = [];
      return;
    }
    const tb = steps[0].value;
    const act = steps[steps.length - 1].value;
    const dp = key === "beta" ? 3 : 2;
    put(
      "xa-bridge-lede",
      C.esc(why) +
        `${C.esc(`On ${xaDay(refs.date)} the portfolio's ${M.word} is`)} ${figSpan(xaShow(key, gfc ? -act : act, dp))} ${C.esc("against")} ${figSpan(xaShow(key, gfc ? -tb : tb, dp))} ${C.esc("for the SAA benchmark.")} ` +
        C.esc("Each step is a portfolio RiskManager runs; choose one to sort the asset classes by it. ") +
        (gfc ? C.esc("A loss is shown as a negative figure. ") : "")
    );
    xaStepRows = steps;
    const all = steps.flatMap((x) => [x.from, x.to]);
    const raw = v(refs.raw);
    if (C.isNum(raw)) all.push(raw);
    xaStepScale = C.niceScale(Math.min(0, ...all), Math.max(0, ...all), 4);
    const sortKey = { hold: "hold", alloc: "alloc", drift: "alloc", tilt: "alloc", tb: "tb", actual: "a" };
    const body = steps
      .map((x, k) => {
        const total = C.isNum(x.value);
        const on = state.xaBridgeSort === x.key;
        return `<tr${total ? ' class="xa-step-sum"' : ""}><th class="text" scope="row"><button type="button" class="link-button xa-step-btn" data-xstep-sort="${x.key}" aria-pressed="${on}" title="${C.esc(xaStepTip(x.key))}">${C.esc(XA_STEP[x.key])}</button></th>` +
          `<td>${C.esc(total ? xaShow(key, x.value, dp) : xaSigned(key, x.delta, dp))}</td><td class="bar-cell" data-xstep="${k}"></td></tr>`;
      })
      .join("");
    const rawRow = C.isNum(raw)
      ? `<tr class="xa-step-ref"><th class="text" scope="row"><span class="tipped" tabindex="0" data-tip="${C.esc(`The primary portfolio's positions before unlisted assets moved to best-practice modelling (RiskManager's raw portfolio, ${XA_ENT.raw}).`)}">Before unlisted assets' modelling</span><span class="sub">for reference</span></th>` +
        `<td>${C.esc(xaShow(key, raw, dp))}</td><td class="bar-cell" data-xstep="raw"></td></tr>`
      : "";
    put(
      "xa-steps-table",
      `<caption class="visually-hidden">From the SAA benchmark to the portfolio: ${C.esc(M.word)}</caption>` +
        `<thead><tr><th class="text" scope="col">Step</th><th scope="col">${C.esc(M.name)}${key === "beta" ? "" : key === "dur" ? " years" : " %"}</th><th class="bar-cell" scope="col"><span class="visually-hidden">Bar</span></th></tr></thead>` +
        `<tbody>${body}${rawRow}</tbody><tfoot><tr class="axis-row"><th scope="row"><span class="visually-hidden">Scale</span></th><td></td><td class="bar-cell" data-xstep-axis="1"></td></tr></tfoot>`
    );
    xaStepRows.raw = raw;
    const cb = xaClassBridge(f, key);
    if (!cb) {
      put("xa-bridge-table", "");
    } else {
      const u = key === "beta" ? "" : key === "dur" ? " years" : " pp";
      const cell = (x, d2 = dp) => (C.isNum(x) ? `<td>${C.esc(C.fmt(x, d2))}</td>` : `<td class="muted">–</td>`);
      const sgn = (x, d2 = dp) => (C.isNum(x) && Math.abs(x) >= Math.pow(10, -d2) / 2 ? `<td>${C.esc(C.signed(x, d2))}</td>` : `<td class="muted">0</td>`);
      const by = sortKey[state.xaBridgeSort];
      const rows = cb.rows
        .filter((r) => [r.a, r.ta, r.tb].some((x) => C.isNum(x) && Math.abs(x) > 1e-4) || (C.isNum(r.w) && Math.abs(r.w) >= 0.05))
        .sort((a, b) => (by ? Math.abs(b[by] || 0) - Math.abs(a[by] || 0) : 0));
      // The column the chosen step sorts by is marked, in its heading and its cells.
      const hot = (k) => (by === k ? ' data-hot="1"' : "");
      const hl = (html, k) => (by === k ? html.replace(/^<td/, '<td data-hot="1"') : html);
      const body2 = rows
        .map((r) => `<tr><th class="text" scope="row"><button type="button" class="link-button" data-xgo="cls" data-xat="c:${C.esc(r.n)}" title="${C.esc(`See where ${r.n}'s risk comes from`)}">${C.esc(r.n)}</button></th>` +
          `${cell(r.w, 1)}${cell(r.wta, 1)}${hl(cell(r.a), "a")}${hl(cell(r.ta), "ta")}${hl(cell(r.tb), "tb")}${hl(sgn(r.alloc), "alloc")}${hl(sgn(r.hold), "hold")}${cell(r.own, 1)}${cell(r.ownb, 1)}</tr>`)
        .join("");
      const T = cb.total;
      const th = (text, tip, k) => `<th scope="col"${hot(k)}>${tip ? `<span class="tipped" tabindex="0" data-tip="${C.esc(tip)}">${text}</span>` : text}</th>`;
      put(
        "xa-bridge-table",
        `<caption class="visually-hidden">Each asset class's part in the bridge from the SAA benchmark: ${C.esc(M.word)}, as at ${C.esc(xaDay(refs.date))}</caption>` +
          '<thead><tr><th class="text" scope="col">Asset class</th><th scope="col">Weight %<span class="sub">portfolio</span></th><th scope="col"><span class="tipped" tabindex="0" data-tip="The SAA&apos;s weights as RiskManager&apos;s SAA portfolios hold them on their run date. The Tracking Error dashboard&apos;s benchmark, under Active risk, holds slightly different weights.">Weight %</span><span class="sub">SAA, RiskManager</span></th>' +
          th(`Portfolio${u}`, "", "a") + th(`${C.esc(XA_REFN.ta)}${u}`, xaRefTip("ta"), "ta") + th(`${C.esc(XA_REFN.tb)}${u}`, xaRefTip("tb"), "tb") +
          th(`Not at SAA weights${u}`, xaStepTip("alloc"), "alloc") + th(`Our holdings, not benchmarks${u}`, xaStepTip("hold"), "hold") +
          '<th scope="col">Own volatility %<span class="sub">portfolio</span></th><th scope="col">Own volatility %<span class="sub">benchmark</span></th></tr></thead>' +
          `<tbody>${body2}</tbody><tfoot><tr class="total"><th class="text" scope="row">Total</th>${cell(100, 1)}${cell(100, 1)}${cell(T.a)}${cell(T.ta)}${cell(T.tb)}${sgn(T.alloc)}${sgn(T.hold)}<td></td><td></td></tr></tfoot>`
      );
    }
    const notes = [
      `<p>Each class's figure is its contribution to the fund's ${C.esc(M.word)}, as a figure of the whole fund, so the classes add up to the total in each column. ` +
        "<b>Not at SAA weights</b> is the portfolio less SAA weights with our holdings; <b>our holdings, not benchmarks</b> is that less the SAA benchmark. Between them they make up the gap to the SAA benchmark. " +
        "<b>Own volatility</b> is a class's on its own, as RiskManager models it, beside its benchmark's: an unlisted class modelled on its underlying assets is far more volatile than a benchmark of inflation or cash plus a margin, which is most of why our risk sits above the SAA benchmark's.</p>",
    ];
    if (C.isNum(raw))
      notes.push(`<p><b>Before unlisted assets' modelling</b> is RiskManager's raw portfolio (${C.esc(XA_ENT.raw)}), before unlisted asset classes moved to best-practice modelling: it shows how much of the forecast rests on that modelling.</p>`);
    notes.push(`<p>The Tracking Error dashboard's tracking error, under Active risk below, is against its own model of the SAA benchmark, which runs unlisted benchmarks like the assets. Against that benchmark the modelling gap above largely falls away, which is why tracking error is far smaller than the gap.</p>`);
    put("xa-bridge-notes", notes.join(""));
  }
  function xaFillSteps() {
    const table = $("xa-steps-table");
    if (!table || !xaStepScale) return;
    const cells = table.querySelectorAll("td.bar-cell[data-xstep]");
    if (!cells.length) return;
    const W = cellWidth(cells[0]);
    const sc = xaStepScale;
    const px = (x) => 6 + ((x - sc.min) / (sc.max - sc.min || 1)) * (W - 12);
    cells.forEach((td) => {
      const k = td.dataset.xstep;
      let a;
      let b;
      let cls;
      if (k === "raw") {
        a = 0;
        b = xaStepRows.raw;
        cls = "xa-bar-ref";
      } else {
        const x = xaStepRows[Number(k)];
        if (!x) return;
        a = x.from;
        b = x.to;
        cls = C.isNum(x.value) ? "xa-bar-total" : "xa-bar-step";
      }
      const x0 = px(Math.min(a, b));
      const w = Math.max(1.5, Math.abs(px(b) - px(a)));
      td.innerHTML = `<svg viewBox="0 0 ${W} 20" width="${W}" height="20" aria-hidden="true" focusable="false">` +
        (sc.min < 0 && sc.max > 0 ? `<line class="zero" x1="${px(0).toFixed(1)}" x2="${px(0).toFixed(1)}" y1="2" y2="18"/>` : "") +
        `<rect class="${cls}" x="${x0.toFixed(1)}" y="5" width="${w.toFixed(1)}" height="10"/></svg>`;
    });
    const axis = table.querySelector("td[data-xstep-axis]");
    if (axis) axis.innerHTML = axisSvg(sc, W);
  }

  /* Active risk against the SAA, from the Tracking Error dashboard */
  let xaTeRows = [];
  let xaTeScale = null;
  function xaActive(f) {
    const { s, te, tec, d } = f;
    xaTeRows = [];
    xaTeScale = null;
    const clear = () => ["xa-te-table", "xa-tetype-table", "xa-te-notes", "xa-te-legend", "xa-corr-table", "xa-corr-lede"].forEach((id) => put(id, ""));
    $("xa-corr").hidden = true;
    if (!te) {
      const first = XS.teFirst;
      put(
        "xa-te-lede",
        C.esc(
          !XS.te
            ? "The Tracking Error dashboard has not been read, so active risk is not shown. Set it up in data/exante_config.json and refresh."
            : first && d < first
              ? `The Tracking Error dashboard's tracking error against the SAA starts on ${xaDay(first)}; choose that date or later.`
              : s.te && s.te.total && s.te.total.length
                ? `The Tracking Error dashboard has no ${XA_LB[state.xaLb]} look-back on ${xaDay(s.teDate)}; choose another look-back.`
                : `The Tracking Error dashboard has no figures for the fund at or before ${xaDay(d)}.`
        )
      );
      clear();
      return;
    }
    const was = new Map(tec ? tec.classes.map((c) => [c.n, c]) : []);
    // RiskManager's SAA weights, as the bridge above shows them, for each class's tip beside the dashboard's own.
    const taRef = (s.refs || {})[XA_ENT.saaActual];
    const taPv = taRef && taRef.total && taRef.total.pv;
    const rmW = new Map(((taRef && taRef.cls) || []).map((r) => [r.n, taPv && C.isNum(r.pv) ? (r.pv / taPv) * 100 : null]));
    const wbCell = (c) =>
      C.isNum(c.wb) ? `<td${C.isNum(rmW.get(c.n)) ? ` title="${C.esc(`RiskManager's SAA portfolios: ${C.fmt(rmW.get(c.n), 1)}%`)}"` : ""}>${C.esc(C.fmt(c.wb * 100, 1))}</td>` : `<td>${NA}</td>`;
    let body = "";
    te.classes
      .slice()
      .sort((a, b) => (b.i || 0) - (a.i || 0))
      .forEach((c) => {
        if (!(Math.abs(c.i || 0) > 1e-5 || Math.abs(c.w || 0) > 1e-4)) return;
        const n = xaTeRows.length;
        xaTeRows.push({ scaled: c.scaled || 0, contribution: c.i || 0, cls: "te-other" });
        const ch = was.get(c.n) && C.isNum(was.get(c.n).i) && C.isNum(c.i) ? c.i - was.get(c.n).i : null;
        body +=
          `<tr><th class="text" scope="row"><button type="button" class="link-button" data-xgo="cls" data-xat="c:${C.esc(c.n)}" data-xfrom-active="1" title="${C.esc(`See ${c.n}'s absolute risk under Where the risk comes from`)}">${C.esc(c.n)}</button></th>` +
          `${num(C.isNum(c.w) ? c.w * 100 : null, 1)}${wbCell(c)}${C.isNum(c.active) ? `<td>${C.esc(C.signed(c.active * 100, 1))}</td>` : '<td class="muted">–</td>'}` +
          `${num(c.own)}${num(c.scaled)}${plainSigned(c.i)}${num(C.isNum(c.share) ? c.share * 100 : null, 0)}${C.isNum(c.sel) ? plainSigned(c.sel) : '<td class="muted">–</td>'}` +
          `${C.isNum(ch) ? `<td>${C.esc(C.signed(ch, 2))}</td>` : '<td class="muted">–</td>'}<td class="bar-cell" data-te="${n}"></td></tr>`;
      });
    const n = xaTeRows.length;
    xaTeRows.push({ scaled: te.scaled, contribution: te.t, cls: "te-other", total: true });
    const cs = xaTeRows.map((x) => x.contribution);
    const lo = Math.min(0, ...cs);
    xaTeScale = C.niceScale(lo, Math.max(...xaTeRows.map((x) => x.scaled || 0), ...cs), 4);
    if (xaTeScale && lo < 0 && lo > -xaTeScale.step / 2)
      xaTeScale = { ...xaTeScale, min: Math.min(lo * 1.2, -xaTeScale.max * 0.04), ticks: xaTeScale.ticks.filter((x) => x >= 0) };
    put(
      "xa-te-table",
      `<caption class="visually-hidden">Tracking error against the Tracking Error dashboard's SAA benchmark by asset class, ${C.esc(XA_LB[te.lb])} look-back, % a year</caption>` +
        '<thead><tr><th class="text" scope="col">Asset class<span class="sub">opens its absolute risk</span></th><th scope="col">Weight %</th>' +
        '<th scope="col"><span class="tipped" tabindex="0" data-tip="The SAA weight in the Tracking Error dashboard&apos;s benchmark, which its tracking error is measured against. RiskManager&apos;s SAA portfolios, in the bridge above, can hold slightly different weights: point at a figure for RiskManager&apos;s.">SAA weight %</span><span class="sub">TE dashboard</span></th>' +
        '<th scope="col"><span class="tipped" tabindex="0" data-tip="The portfolio&apos;s weight less the dashboard&apos;s SAA weight.">Active weight pp</span></th>' +
        '<th scope="col">Own TE %<span class="sub">against its benchmark</span></th><th scope="col">Standalone pp<span class="sub">scaled by weight</span></th>' +
        '<th scope="col">Contribution pp<span class="sub">to the total</span></th><th scope="col">Share %</th>' +
        '<th scope="col"><span class="tipped" tabindex="0" data-tip="Its contribution to the tracking error against benchmarks held at the fund&apos;s actual weights: the managers and positions alone.">At actual weights pp</span></th>' +
        `<th scope="col">Change pp<span class="sub">in contribution since ${C.esc(f.c ? xaShortDay(f.c) : "–")}</span></th><th class="bar-cell" scope="col"><span class="visually-hidden">Standalone and contribution</span></th></tr></thead>` +
        `<tbody>${body}</tbody><tfoot><tr class="total"><th class="text" scope="row">The fund</th><td></td><td></td><td></td>${num(te.t)}${num(te.scaled)}${plainSigned(te.t)}${num(100, 0)}` +
        `${te.selection ? num(te.selection.t) : "<td></td>"}${tec && C.isNum(tec.t) ? `<td>${C.esc(C.signed(te.t - tec.t, 2))}</td>` : "<td></td>"}<td class="bar-cell" data-te="${n}"></td></tr>` +
        `<tr class="axis-row"><th scope="row"><span class="visually-hidden">Scale, percentage points</span></th>${"<td></td>".repeat(9)}<td class="bar-cell" data-te-axis="1"></td></tr></tfoot>`
    );
    const fallback = s.te && s.te.fundDate && s.teDate !== d ? ` The dashboard has no figures for the fund on ${xaDay(d)}${s.teTeamDate === d ? ", only for the teams" : ""}, so these are from ${xaDay(s.teDate)}, its latest day with them.` : "";
    const against = te.divAgainst === "selection" && te.selection ? te.selection.t : te.t;
    put(
      "xa-te-lede",
      C.esc(`On ${xaDay(s.teDate)}, the fund's forecast tracking error against the dashboard's SAA benchmark is `) + figSpan(`${C.fmt(te.t, 2)}%`) +
        C.esc(` a year on a ${XA_LB[te.lb]} look-back`) +
        (te.selection ? C.esc("; against benchmarks at our actual weights it is ") + figSpan(`${C.fmt(te.selection.t, 2)}%`) : "") +
        C.esc(". Each asset class's own tracking error against its benchmark, scaled by its weight, adds up to ") + figSpan(`${C.fmt(te.scaled, 2)}pp`) +
        C.esc("; ") + figSpan(`${C.fmt(te.scaled - against, 2)}pp`) + C.esc(` of that cancels out between them${te.divAgainst === "selection" ? " (against the tracking error at actual weights, which leaves the asset mix out, as the classes' own figures do)" : ""}.`) +
        (C.isNum(te.v99) ? C.esc(" Value at risk against the benchmark, at 99% over a month on 20 years of history, is ") + figSpan(`${C.fmt(te.v99, 2)}%`) + C.esc(".") : "") +
        C.esc(fallback)
    );
    put(
      "xa-te-legend",
      key(ICON('<rect class="te-scaled te-other" x="0.75" y="1.75" width="12.5" height="8.5"/>'), "Standalone, scaled by weight") +
        key(ICON('<rect class="te-part te-other" x="0" y="3.5" width="14" height="5"/>'), "Contribution to the total") +
        '<span class="legend-note">Both in percentage points a year, on the scale at the foot. A contribution left of zero offsets the rest.</span>'
    );
    const ty = te.types || {};
    const ty99 = te.ty99 || {};
    const tks = Object.keys(XA_TY).filter((k) => (C.isNum(ty[k]) && Math.abs(ty[k]) >= 0.0005) || (C.isNum(ty99[k]) && Math.abs(ty99[k]) >= 0.0005));
    const sumTe = tks.reduce((a, k) => a + (ty[k] || 0), 0);
    const sumV = tks.reduce((a, k) => a + (ty99[k] || 0), 0);
    put(
      "xa-tetype-table",
      `<caption>By kind of risk</caption><thead><tr><th class="text" scope="col">Kind of risk</th><th scope="col">Tracking error pp</th><th scope="col">Share %</th><th scope="col"><span class="tipped" tabindex="0" data-tip="${C.esc(`Value at risk against the benchmark at 99% over a month, on 20 years of history. ${XA_HZ}`)}">Active VaR 99% pp</span><span class="sub">1 month</span></th></tr></thead>` +
        `<tbody>${tks.map((k) => `<tr><th class="text" scope="row">${C.esc(XA_TY[k])}</th>${plainSigned(ty[k])}${num(C.isNum(ty[k]) && te.t ? (ty[k] / te.t) * 100 : null, 0)}${plainSigned(ty99[k])}</tr>`).join("")}` +
        `<tr class="xa-pin"><th class="text" scope="row"><span class="tipped" tabindex="0" data-tip="What the kinds of risk do not add up to on their own: how they combine.">Interaction</span></th>${plainSigned(te.t - sumTe)}${num(te.t ? ((te.t - sumTe) / te.t) * 100 : null, 0)}${plainSigned(C.isNum(te.v99) ? te.v99 - sumV : null)}</tr></tbody>` +
        `<tfoot><tr class="total"><th class="text" scope="row">The fund</th>${num(te.t)}${num(100, 0)}${num(te.v99)}</tr></tfoot>`
    );
    xaCorr(f);
    put(
      "xa-te-notes",
      "<p><b>Own TE</b> is an asset class's forecast tracking error against its own benchmark; <b>standalone</b> scales it by the class's weight. <b>Contribution</b> is how much of the fund's tracking error the class accounts for once its correlation with the rest is counted, so the contributions add up to the fund's. " +
        "<b>At actual weights</b> runs the fund against its benchmarks held at its actual weights, so it leaves out the asset mix's tilts from SAA. " +
        `The figures are the Tracking Error dashboard's, from RiskManager on the same positions, on the look-back chosen above. Its benchmark is its own model of the SAA, with unlisted benchmarks run like the assets; RiskManager's SAA benchmark in the brief uses inflation- and cash-plus benchmarks instead. A class name opens its absolute risk under Where the risk comes from.</p>` +
        `<p>The IRMP as set up here gives an alpha target${C.isNum(xaTarget()) ? ` of ${C.esc(C.signed(xaTarget(), 2))}pp a year` : ""} but no limit on the fund's tracking error, so there is no fund-level budget to set it against; the internal teams' limits are below.</p>`
    );
  }
  // How the asset classes' active returns move together, as a table, in a drill closed by default.
  function xaCorr(f) {
    const { s, te } = f;
    const cr = s.corr && s.corr.active;
    const box = $("xa-corr");
    if (!cr || !te) {
      box.hidden = true;
      return;
    }
    if (cr.fault) {
      box.hidden = false;
      put("xa-corr-summary", C.esc(`How the asset classes' active returns move together: not shown for ${xaDay(cr.date)}`));
      put("xa-corr-lede", C.esc(`The Tracking Error dashboard's correlations on ${xaDay(cr.date)} can't be used: ${cr.fault}. Ties and sources has the check.`));
      put("xa-corr-table", "");
      return;
    }
    const held = te.classes.filter((c) => Math.abs(c.w || 0) >= 0.001).sort((a, b) => (b.i || 0) - (a.i || 0)).map((c) => c.n);
    const keep = held.map((n) => cr.names.indexOf(n)).filter((k) => k >= 0 && cr.rho[k].some((v, q) => q !== k && C.isNum(v)));
    if (keep.length < 2) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    // The fit is told at the look-back the matrix fits best, as in Ties and sources: the dashboard doesn't say which it is on.
    const flb = cr.best;
    const fit = cr.fit && flb ? cr.fit[flb] : null;
    // A fit is close when its classes' parts are within 0.03pp and its total within 5% of the dashboard's; another look-back
    // fits about as well when it is close too and its parts are within 0.01pp of the best.
    const off = (v) => (v && C.isNum(v.te) && C.isNum(v.dash) && v.dash ? Math.abs(v.te / v.dash - 1) : 0);
    const near = fit ? Object.keys(cr.fit).filter((k) => k !== flb && cr.fit[k] && cr.fit[k].worst - fit.worst <= 0.01 && off(cr.fit[k]) <= 0.05) : [];
    const age = (Date.parse(s.teDate || s.date) - Date.parse(cr.date)) / 864e5;
    const tone = (v) => (!C.isNum(v) ? "" : v >= 0.5 ? "xa-c3" : v >= 0.25 ? "xa-c2" : v >= 0.1 ? "xa-c1" : v <= -0.1 ? "xa-cn" : "");
    put(
      "xa-corr-summary",
      C.esc(`How the asset classes' active returns move together: forecast correlations, ${xaDay(cr.date)}`) + (age > 30 ? ` <span class="xa-stale">${C.esc(`${Math.round(age)} days before the tracking error`)}</span>` : "")
    );
    put(
      "xa-corr-lede",
      C.esc(`Across the diagonal, 1 moves together and 0 not at all; below zero, one offsets the other. The asset classes run in order of their contribution to tracking error. The ${C.fmt(te.scaled - (te.selection ? te.selection.t : te.t), 2)}pp that cancels out between the classes at the ${XA_LB[state.xaLb] || state.xaLb} look-back, above, comes from correlations below 1.`) +
        (cr.renamed ? ` ${C.esc(`In the Tracking Error dashboard, ${cr.renamed} of these ${cr.names.length} columns carry another class's name; each is named here after the row whose 1 sits in it.`)}` : "") +
        (fit
          ? ` ${C.esc(
              `The dashboard doesn't say which look-back its correlations are on. Rebuilt from them, the classes' parts of tracking error at actual weights come within ${C.fmt(fit.worst, 2)}pp of its own at the ${XA_LB[flb] || flb} look-back (${C.fmt(fit.te, 2)}% in all${C.isNum(fit.dash) ? ` against its ${C.fmt(fit.dash, 2)}% on ${xaDay(cr.date)}` : ""})${fit.worst > 0.03 || off(fit) > 0.05 ? ", an approximate fit" : ""}` +
                (near.length ? `; the ${near.map((k) => `${XA_LB[k] || k} look-back`).join(" and ")} ${near.length === 1 ? "fits" : "fit"} about as well` : "") +
                "."
            )}`
          : "") +
        ((cr.flat || []).length ? ` ${C.esc(`${cr.flat.join(" and ")} ${cr.flat.length === 1 ? "has" : "have"} no active risk and ${cr.flat.length === 1 ? "is" : "are"} left out.`)}` : "")
    );
    put(
      "xa-corr-table",
      `<caption class="visually-hidden">Forecast correlations of the asset classes' active returns, ${C.esc(xaDay(cr.date))}</caption><thead><tr><th class="text" scope="col">Asset class</th>${keep.map((k) => `<th scope="col">${C.esc(cr.names[k])}</th>`).join("")}</tr></thead><tbody>` +
        keep.map((p) => `<tr><th class="text" scope="row">${C.esc(cr.names[p])}</th>${keep.map((q) => (p === q ? `<td class="muted">${C.isNum(cr.rho[p][q]) ? C.esc(C.fmt(cr.rho[p][q], 2)) : "–"}</td>` : C.isNum(cr.rho[p][q]) ? `<td class="${tone(cr.rho[p][q])}">${C.esc(C.fmt(cr.rho[p][q], 2))}</td>` : '<td class="muted">–</td>')).join("")}</tr>`).join("") +
        "</tbody>"
    );
  }
  function xaFillTe() {
    const table = $("xa-te-table");
    if (!table || !xaTeScale) return;
    const cells = table.querySelectorAll("td.bar-cell[data-te]");
    if (!cells.length) return;
    const W = cellWidth(cells[0]);
    cells.forEach((td) => {
      const row = xaTeRows[Number(td.dataset.te)];
      td.innerHTML = row ? G.teBar({ ...row, scale: xaTeScale, W }) : "";
    });
    const axis = table.querySelector("td[data-te-axis]");
    if (axis) axis.innerHTML = axisSvg(xaTeScale, W);
  }

  /* Internal teams' active risk, against the MCRF team limit */
  // A team's fund as RiskManager names a manager or trust, where one name holds the other, so it can open there.
  function xaFundManager(s, name) {
    const want = String(name || "").toLowerCase().replace(/^l\d-\s*/, "").replace(/\s+l\d$/, "").trim();
    if (want.length < 6) return null;
    const names = [...XA.index(s).mgrs.keys()];
    return names.find((n) => n.toLowerCase() === want) || names.find((n) => n.toLowerCase().includes(want) || want.includes(n.toLowerCase())) || null;
  }
  // MCRF Internal's name for a team in the Tracking Error dashboard, and the team's realised use of its limit at the MCRF
  // month: matched by name, by a fund carrying the MCRF team's name, or by the MCRF's own member patterns.
  function xaMcrfTeam(r, limit) {
    const M = LIM_MODEL;
    if (!r || !limit || !M || !M.teams || !M.teams.length || !(limit.k >= 0)) return null;
    const lc = (x) => String(x || "").toLowerCase().trim();
    const rows = LIM.teamRows(M, limit.k);
    const pats = (((M.params || {}).teams || {}).members) || {};
    const hit = (re) => re.test(r.n) || (r.funds || []).some((fd) => re.test(fd.n));
    return (
      rows.find((m) => lc(m.name) === lc(r.n)) ||
      rows.find((m) => (r.funds || []).some((fd) => lc(fd.n) === lc(m.name))) ||
      rows.find((m) => (pats[m.name] || []).some((pt) => {
        try {
          return hit(new RegExp(pt, "i"));
        } catch (e) {
          return false;
        }
      })) ||
      null
    );
  }
  function xaTeams(f) {
    const { s, sc, limit } = f;
    const lb = state.xaLb;
    const rows = XA.teams(s.te, lb);
    if (!rows.length) {
      put("xa-teams-lede", C.esc("The Tracking Error dashboard has no internal teams for this date."));
      ["xa-teams-table", "xa-teams-notes"].forEach((id) => put(id, ""));
      return;
    }
    const lim = limit && C.isNum(limit.limit) ? limit : null;
    // Use of the team limit is MCRF Internal's test (5-year tracking error) on the forecast, whatever look-back is shown.
    const five = new Map(XA.teams(s.te, "5Y").map((r) => [r.n, r]));
    const use = new Map(rows.map((r) => [r.n, lim && five.get(r.n) ? XA.teamUse(five.get(r.n), lim.fum, lim.limit) : null]));
    const mcrf = new Map(rows.map((r) => [r.n, xaMcrfTeam(r, limit)]));
    const shown = (r) => (mcrf.get(r.n) ? mcrf.get(r.n).name : r.n);
    const before = new Map(sc ? XA.teams(sc.te, lb).map((r) => [r.n, r]) : []);
    let body = "";
    rows.forEach((r) => {
      const open = state.xaTeamOpen.has(r.n);
      const b = before.get(r.n);
      const u = use.get(r.n);
      const m = mcrf.get(r.n);
      const real = m && C.isNum(m.util) ? m.util : null;
      body +=
        `<tr><th class="text" scope="row"><button type="button" class="link-button xa-chev" aria-expanded="${open}" data-xteam="${C.esc(r.n)}">${C.esc(shown(r))}</button>${m && m.name !== r.n ? `<span class="sub">${C.esc(`Tracking Error dashboard: ${r.n}`)}</span>` : ""}</th>` +
        `${num(C.isNum(r.pv) ? r.pv / 1e6 : null, 0)}${num(u ? u.w : null, 2)}${num(r.t)}${b && C.isNum(b.t) && C.isNum(r.t) ? `<td>${C.esc(C.signed(r.t - b.t, 2))}</td>` : '<td class="muted">–</td>'}` +
        `${num(r.v95)}${num(r.v99)}${num(r.beta)}` +
        (lim
          ? `<td class="bar-cell xa-use">${u ? LIM.utilBar({ util: u.use, amber: lim.amber, W: 110 }) : ""}</td><td class="${u && u.use >= 100 ? "behind" : ""}">${u ? `${u.use >= 100 ? LIM_MARK.over : C.isNum(lim.amber) && u.use >= lim.amber ? LIM_MARK.amber : ""}${C.esc(useOf(u.use))}` : NA}</td>` +
            `<td class="${C.isNum(real) && real >= 100 ? "behind" : ""}">${C.isNum(real) ? C.esc(useOf(real)) : NA}</td>`
          : "") +
        `<td class="bar-cell xa-spark" data-xteamspark="${C.esc(r.n)}"></td></tr>`;
      if (open)
        r.funds
          .slice()
          .sort((a, b2) => (b2.i || 0) - (a.i || 0))
          .forEach((fd) => {
            const mg = xaFundManager(s, fd.n);
            const nm = mg ? `<button type="button" class="link-button" data-xgo="mgr" data-xat="M:${C.esc(mg)}" title="${C.esc(`See ${mg}'s positions under Where the risk comes from`)}">${C.esc(fd.n)}</button>` : C.esc(fd.n);
            const sub = [C.isNum(fd.w) ? `${C.fmt(fd.w * 100, 0)}% of the team` : "", C.isNum(fd.i) ? `adds ${C.fmt(fd.i, 2)}pp, ${C.fmt((fd.share || 0) * 100, 0)}% of the team's` : ""].filter(Boolean).join(" · ");
            body +=
              `<tr class="depth-1"><th class="text" scope="row">${nm}${sub ? `<span class="sub">${C.esc(sub)}</span>` : ""}</th>` +
              `${num(C.isNum(fd.pv) ? fd.pv / 1e6 : null, 0)}<td></td>${num(fd.own)}<td></td><td></td>${num(fd.v99)}${num(fd.beta)}${lim ? "<td></td><td></td><td></td>" : ""}<td></td></tr>`;
          });
    });
    put(
      "xa-teams-table",
      `<caption class="visually-hidden">Internal teams' forecast active risk, ${C.esc(XA_LB[lb])} look-back, and its use of the MCRF team limit</caption>` +
        `<thead><tr><th class="text" scope="col">Team<span class="sub">as MCRF Internal names it</span></th><th scope="col">Value $m</th><th scope="col">Of FUM %${lim ? `<span class="sub">${C.esc(`at ${xaMonthDay(lim.month)}`)}</span>` : ""}</th><th scope="col">Tracking error %<span class="sub">${C.esc(XA_LB[lb])} look-back</span></th>` +
        `<th scope="col">Change pp<span class="sub">since ${C.esc(f.c ? xaShortDay(f.c) : "–")}</span></th>` +
        `<th scope="col"><span class="tipped" tabindex="0" data-tip="${C.esc(`Value at risk against the team's benchmark at 95%. ${XA_HZ}`)}">Active VaR 95% %</span><span class="sub">1 month</span></th>` +
        `<th scope="col"><span class="tipped" tabindex="0" data-tip="${C.esc(`Value at risk against the team's benchmark at 99%, on 20 years of history. ${XA_HZ}`)}">Active VaR 99% %</span><span class="sub">1 month</span></th>` +
        '<th scope="col"><span class="tipped" tabindex="0" data-tip="How much the team&apos;s funds move with world equity markets: absolute, not against the benchmark.">Equity beta</span><span class="sub">absolute</span></th>' +
        (lim
          ? `<th class="bar-cell" scope="col">Use of team limit<span class="sub">forecast, 5-year look-back</span></th><th scope="col">Forecast</th>` +
            `<th scope="col"><span class="tipped" tabindex="0" data-tip="${C.esc(`MCRF Internal's use of the limit on the team's past returns at ${monthEnd(lim.month)}, beside the forecast use.`)}">Realised</span><span class="sub">${C.esc(`MCRF, ${xaMonthDay(lim.month)}`)}</span></th>`
          : "") +
        `<th class="bar-cell" scope="col">Tracking error<span class="sub">over the charts' range</span></th></tr></thead><tbody>${body}</tbody>`
    );
    const big = rows.slice().sort((a, b) => (b.t || 0) - (a.t || 0))[0];
    const most = lim ? rows.map((r) => ({ r, u: use.get(r.n) })).filter((x) => x.u).sort((a, b) => b.u.use - a.u.use)[0] : null;
    const lede = [`${rows.length} internal teams are in the Tracking Error dashboard on ${xaDay(s.teTeamDate || s.teDate)}.`];
    if (most) {
      const t5 = five.get(most.r.n) || most.r;
      const m = mcrf.get(most.r.n);
      lede.push(
        `On forecast risk at the 5-year look-back MCRF Internal uses, ${shown(most.r)} uses the most of its MCRF team limit, ${useOf(most.u.use)}: its ${most.u.binding === "te" ? `tracking error of ${C.fmt(t5.t, 2)}%` : `active VaR of ${C.fmt(t5.v95, 2)}%`} on ${C.fmt(most.u.w, 1)}% of VFMC's FUM` +
          (m && C.isNum(m.util) ? `, against ${useOf(m.util)} realised at ${monthEnd(lim.month)}.` : ".") +
          (big && big.n !== most.r.n ? ` ${shown(big)} runs the most tracking error, ${C.fmt(big.t, 2)}%, but on ${C.fmt(use.get(big.n) ? use.get(big.n).w : 0, 1)}% of FUM uses ${useOf(use.get(big.n) ? use.get(big.n).use : null)}.` : "")
      );
    } else lede.push(`${shown(big)} runs the most active risk, ${C.fmt(big.t, 2)}% a year against its benchmark.`);
    lede.push("Open a team to see its funds' parts.");
    put("xa-teams-lede", C.esc(lede.join(" ")));
    put(
      "xa-teams-notes",
      `<p>Each team's tracking error and value at risk are against its own benchmark, from the Tracking Error dashboard. A fund's contribution is its part of its team's, so the funds add up to the team; a fund RiskManager names as a manager or trust opens there. ` +
        (lim
          ? `<b>Use of team limit</b> takes the larger of the team's tracking error at the 5-year look-back and its active VaR at 95%, each scaled by its share of VFMC's FUM (${C.esc(bn(lim.fum, 1))} at ${C.esc(monthEnd(lim.month))}, the MCRF's latest month), against the MCRF's team limit of ${C.esc(pc(lim.limit, 1))} of FUM, as MCRF Internal does with past returns: this is the same test on RiskManager's forecast, and <b>Realised</b> is MCRF Internal's own figure. Teams carry MCRF Internal's names, matched to the Tracking Error dashboard's by name, fund or the MCRF's member patterns.`
          : "The MCRF's team limit is not set up on this computer, so there is no use of it here; MCRF Internal measures each team's past tracking error against it.") +
        "</p>"
    );
  }
  function xaDrawSparks() {
    const f = state.xaFrame;
    if (!f || !f.ser || !f.ser.te) return;
    const td = f.ser.teDates || [];
    const years = state.xaRange === "all" ? null : Number(state.xaRange);
    const sp = XA.viewSpan(td, years, f.s.teDate || f.d);
    if (!sp) return;
    document.querySelectorAll("#xa-teams-table td[data-xteamspark]").forEach((cell) => {
      const s = f.ser.te[`team:${cell.dataset.xteamspark}`];
      // Days a team has no figure are skipped, so its line does not break.
      const v = s ? (s[`t${state.xaLb}`] || []).slice(sp[0], sp[1] + 1).filter(C.isNum) : [];
      const W = cellWidth(cell);
      cell.innerHTML = v.length > 1 ? G.spark({ series: [{ v, dot: true }], i0: 0, i1: v.length - 1, W, H: 22, zero: false }) : "";
    });
  }

  /* Where the risk comes from: one date through a lens, drilled down a row at a time */
  const XA_MKEY = () => (state.xaMeasure === "st" ? `st:${state.xaStress}` : state.xaMeasure);
  const xaIsType = (mk) => /^t9[59]:/.test(mk);
  const xaMName = (mk) => {
    if (mk.startsWith("st:")) return XA_ST[mk.slice(3)] || "Stress";
    if (xaIsType(mk)) return `VaR ${mk[1]}${mk[2]}%: ${xaTyRisk(mk.slice(4))}`;
    return XA_MEAS[mk] ? XA_MEAS[mk].name : mk;
  };
  // The measure in a sentence: a VaR keeps its capitals, the rest read in lower case.
  const xaMWord = (mk) => (xaIsType(mk) || /^v9/.test(mk) ? xaMName(mk) : xaMName(mk).toLowerCase());
  // What every position carries: volatility, VaR and the GFC. A kind of risk or another scenario is kept only for each
  // manager's and the fund's largest securities.
  const xaPosOk = (mk) => ["vol", "v99", "v95l", "dur", "st:gfc"].includes(mk);
  const xaKind = (mk) => xaTyRisk(String(mk).slice(4)).replace(/ risk$/, "");
  const XA_GRPN = { "Fixed Int": "Fixed income, no sector given", "Awaiting Listing": "Awaiting listing" };
  const XA_NOEXP = "RiskManager gives no fair exposure for it: a short-rate future's is its face value and an option's its value turned round, so it counts at its value.";
  const XA_DTYPE = { "FX forward": "currency forwards", Future: "futures", Option: "options", Swap: "swaps", "Total return swap": "total return swaps", IRF: "short-rate futures", CDS: "credit default swaps", Swaption: "swaptions" };
  // More for the sentence under Where: what a trust hides, a GFC result's split between derivatives and assets, and
  // how few securities carry half of the fund's volatility.
  function xaWhereMore(f, lens, at, parent, mk, pos, find) {
    const { s } = f;
    const t = s.total;
    const out = [];
    if (parent && parent.kind === "mgr" && /trust/i.test(parent.n)) {
      // A trust of listed securities hides its managers; a trust of fund interests lists each fund, under a short code.
      const inside = (pos || []).filter((r) => r.mgr === parent.n);
      const listed = inside.filter((r) => ["Equity", "Bond", "Index bond"].includes(r.meta && r.meta.type)).reduce((a, r) => a + (r.pv || 0), 0);
      const all = inside.reduce((a, r) => a + Math.max(0, r.pv || 0), 0);
      out.push(!inside.length || listed >= 0.5 * all
        ? "RiskManager does not separate the external managers inside this trust; the MCRF tabs look through it."
        : "Each line in this trust is a fund, which RiskManager names by a short code of its own.");
    }
    if (mk === "st:gfc" && pos && !find) {
      const scope = !at ? pos : at.startsWith("M:") ? pos.filter((r) => r.mgr === at.slice(2)) : at.startsWith("c:") ? pos.filter((r) => r.path === at || String(r.path).startsWith(`${at}|`)) : null;
      if (scope && scope.length) {
        const g = (r) => (r.st && C.isNum(r.st.gfc) ? r.st.gfc : 0);
        const all = scope.reduce((a, r) => a + g(r), 0);
        const by = new Map();
        scope.filter((r) => XA.isDerivative(r)).forEach((r) => by.set(XA.derivType(r), (by.get(XA.derivType(r)) || 0) + g(r)));
        const dv = [...by.values()].reduce((a, x) => a + x, 0);
        if (all && Math.abs(dv) >= 0.1 * Math.abs(all)) {
          const top = [...by.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
          const sign = (v) => (v < 0 ? "a loss of" : "a gain of");
          out.push(`Of ${parent ? "its" : "the fund's"} ${xaMoney(Math.abs(all))} ${all < 0 ? "loss" : "gain"}, ${sign(dv)} ${xaMoney(Math.abs(dv))} is on derivatives (mostly ${XA_DTYPE[top[0]] || String(top[0]).toLowerCase()}) and ${sign(all - dv)} ${xaMoney(Math.abs(all - dv))} on the assets.`);
        }
      }
    }
    if (mk === "vol" && !at && !find && pos && ["cls", "sec", "mgr", "str"].includes(lens) && C.isNum(t.isd)) {
      const ranked = XA.posBySec(pos).filter((r) => C.isNum(r.isd)).sort((a, b) => b.isd - a.isd);
      let n50 = null;
      for (let k = 0, run = 0; k < ranked.length; k++) {
        run += ranked[k].isd;
        if (run >= t.isd / 2) {
          n50 = k + 1;
          break;
        }
      }
      if (n50 && ranked[0]) out.push(`${n50.toLocaleString("en-AU")} of the ${(s.secCount || ranked.length).toLocaleString("en-AU")} securities carry half of the fund's forecast volatility; the largest, ${xaTitle(ranked[0].n)}, carries ${C.fmt((ranked[0].isd / t.isd) * 100, 1)}%.`);
    }
    return out.length ? ` ${out.join(" ")}` : "";
  }
  // A security with neither ticker nor ISIN is known by RiskManager's own name for it (a swap's deal code), where that
  // differs from the name shown, so two swaps of the same name can be told apart.
  function xaKeyId(r) {
    const id = String((r && r.id) || "");
    const key = id.slice(id.lastIndexOf("|") + 1);
    const v = key.startsWith("N:") ? key.slice(2).trim() : "";
    return v && v !== "?" && v !== String(r.n || "").trim() && v !== xaTitle(r.n) ? v : "";
  }
  let xaWhereRows = [];
  let xaWhereScale = null;
  function xaPath(s, lens, at, pos) {
    const out = [];
    let id = at;
    let guard = 0;
    while (id && guard++ < 8) {
      const n = XA.nodeOf(s, lens, id, pos);
      if (!n) break;
      out.unshift({ id, n: ["sec", "str", "mgr", "hold"].includes(n.kind) ? xaTitle(n.n) : n.n });
      if (id.startsWith("S:")) {
        id = state.xaSecFrom && state.xaSecFrom !== id ? state.xaSecFrom : null;
        continue;
      }
      id = lens === "mgr" && id.startsWith("M:") ? null : XA.parentOf(n) || null;
      if (lens === "str" && n.kind === "str") break;
      if (lens === "mgr" && n.kind === "mgr") break;
    }
    return out;
  }
  function xaWhere(f) {
    const { s, sc } = f;
    const lens = state.xaLens;
    const mk = XA_MKEY();
    const m = XA.measure(mk);
    const stress = mk.startsWith("st:");
    $("xa-stress-wrap").hidden = !stress;
    const ss = $("xa-stress-select");
    if (!ss.options.length)
      ss.innerHTML = Object.entries(XA_KIND)
        .map(([k, label]) => `<optgroup label="${C.esc(label)}">${(XS.stress || []).filter((x) => x.kind === k).map((x) => `<option value="${x.key}">${C.esc(XA_ST[x.key] || x.key)}</option>`).join("")}</optgroup>`)
        .join("");
    ss.value = state.xaStress;
    const needPos = XA.NEEDS_POS.has(lens) || (state.xaAt && state.xaAt.startsWith("S:"));
    const pos = xaPosOk(mk) || needPos ? f.pos : null;
    const waiting = needPos && !f.pos;
    if (!waiting && state.xaAt && !XA.nodeOf(s, lens, state.xaAt, pos)) state.xaAt = null;
    const at = state.xaAt;
    const parent = waiting ? null : XA.nodeOf(s, lens, at, pos);
    const t = s.total;
    // Crumbs: where the table is drilled to, and the kind of risk it is filtered to, which can be cleared.
    const crumbs = [`<button type="button" class="link-button" data-xat="">${C.esc(XA_ALL[lens])}</button>`].concat(
      xaPath(s, lens, at, pos).map((p, k, all) => (k === all.length - 1 ? `<span aria-current="location">${C.esc(p.n)}</span>` : `<button type="button" class="link-button" data-xat="${C.esc(p.id)}">${C.esc(p.n)}</button>`))
    );
    const chip = xaIsType(mk)
      ? `<span class="xa-chip">${C.esc(xaMName(mk))}<button type="button" class="xa-chip-x" data-xclear="1" aria-label="${C.esc(`Clear the filter to ${xaMName(mk)}`)}">×</button></span>`
      : "";
    put("xa-crumbs", crumbs.join('<span class="xa-sep" aria-hidden="true">›</span>') + chip);
    if (lens === "client" && !at) {
      xaClients(f, mk);
      return;
    }
    if (waiting) {
      xaWhereRows = [];
      xaWhereScale = null;
      put("xa-where-lede", C.esc(xaPosMissing(f.d) ? `Every position for ${xaDay(f.d)} is not in data/exante; run the refresh again.` : `Loading every position for ${xaDay(f.d)}…`));
      put("xa-where-table", "");
      put("xa-where-legend", "");
      return;
    }
    let rows = XA.lensRows(s, lens, at, pos);
    const find = state.xaFind.trim().toLowerCase();
    // A search with every position loaded runs across all the securities, not only the rows on screen.
    if (find && pos && (lens === "sec" || XA.NEEDS_POS.has(lens)) && !at) rows = XA.posBySec(pos);
    if (find) {
      const hay = (r) => [r.n, xaTitle(r.n), r.meta && r.meta.ticker, r.meta && r.meta.isin, r.mgr, r.cls, r.code, r.sub, r.meta && r.meta.sector, xaKeyId(r)].filter(Boolean).join(" ").toLowerCase();
      // Three letters or fewer match a whole word ("OIS" is not inside "Illinois").
      const word = find.length <= 3 ? new RegExp(`(^|[^a-z0-9])${find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`) : null;
      rows = rows.filter((r) => (word ? word.test(hay(r)) : hay(r).includes(find)));
    }
    const amt = (r) => m.amt(r);
    // Rows with neither money nor risk to speak of (an empty overlay, a closed sleeve) are left out.
    if (!find) rows = rows.filter((r) => r.kind === "rest" || Math.abs(XA.share(r, mk, t) || 0) >= 5e-4 || Math.abs(XA.money(r) || 0) >= 1e6);
    rows.sort((a, b) => (a.kind === "rest" || !!a.bucket) - (b.kind === "rest" || !!b.bucket) || Math.abs(amt(b) || 0) - Math.abs(amt(a) || 0));
    const posKinds = new Set(["sec", "hold", "grp"]);
    const secRows = rows.some((r) => posKinds.has(r.kind));
    // The other date's rows, for the change in share: each date's share of its own total. A security missing from the
    // other date's largest few is only "new" if the other date's full list shows it was not held.
    const scPos = sc && (xaPosOk(mk) || needPos) && secRows ? xaPos(sc.date) : null;
    const before = sc ? XA.lensRows(sc, lens, at, scPos) : null;
    const chg = before ? XA.changes(rows, before, (r) => XA.share(r, mk, t), (r) => XA.share(r, mk, sc.total)) : new Map();
    // Duration adds up in years of the fund; the rest in percentage points of its value, each date on its own value.
    const yearsOf = mk === "dur";
    const fundFig = (a) => (yearsOf ? (C.isNum(a) && t.pv ? a / t.pv : null) : xaPct(a, t.pv));
    const fundThen = (a) => (sc ? (yearsOf ? (C.isNum(a) && sc.total.pv ? a / sc.total.pv : null) : xaPct(a, sc.total.pv)) : null);
    const chgC = before ? XA.changes(rows, before, (r) => fundFig(m.amt(r)), (r) => fundThen(m.amt(r))) : new Map();
    // The other date's list is complete for tree rows, and for securities once its every position has loaded.
    const beforeIds = new Set((before || []).map((b) => b.id || b.n));
    const limit = state.xaAll ? rows.length : find ? 50 : 20;
    const real = rows.filter((r) => r.kind !== "rest" && !r.bucket);
    const shown = real.slice(0, limit);
    const hiddenRows = real.slice(limit);
    const restRows = rows.filter((r) => r.kind === "rest" || r.bucket);
    const showExp = rows.some((r) => XA.isDerivative(r));
    const showRatio = rows.some((r) => C.isNum(XA.intensity(r, mk, t)));
    const showOwn = rows.some((r) => C.isNum(XA.own(r, mk, t)));
    xaWhereRows = [];
    const sub = (r) => {
      if (r.kind === "sec") {
        const mm = r.meta || {};
        const clsW = lens === "sec" || XA.NEEDS_POS.has(lens) || find ? (r.cls === "Several" ? "several classes" : r.cls) : null;
        const held = r.nm > 1 ? `${r.nm} managers` : lens === "sec" || XA.NEEDS_POS.has(lens) ? r.mgr : null;
        return [mm.ticker || mm.isin || xaKeyId(r), clsW, held, mm.sector, mm.country, mm.type && mm.type !== "XpressInstrument" ? mm.type : XA.isDerivative(r) ? "Swap" : mm.type].filter(Boolean).join(" · ");
      }
      if (r.kind === "hold") return r.sub && r.sub.split(" · ")[0] === r.sub.split(" · ")[1] ? r.sub.split(" · ")[0] : r.sub;
      if (r.kind === "grp") return xaCount(r.secs, "security", "securities");
      if (lens === "str" && r.kind === "str") return String(r.id).split("|")[0].replace(/^c:/, "");
      if (lens === "mgr" && r.kind === "mgr" && r.classes) return [r.classes.join(", "), r.secs ? xaCount(r.secs, "security", "securities") : ""].filter(Boolean).join(" · ");
      if (r.kind === "mgr") return [/trust/i.test(r.n) ? "VFMC trust" : r.ie === "INTERNAL" ? "Internal" : r.ie === "EXTERNAL" ? "External" : "", r.secs ? xaCount(r.secs, "security", "securities") : ""].filter(Boolean).join(" · ");
      if (r.kind === "client" && r.code && NAMES[r.n]) return NAMES[r.n];
      return "";
    };
    const contrib = (a) => (C.isNum(a) ? `<td title="${C.esc(xaMoney(a))}">${C.esc(stress ? C.signed(fundFig(a), 2) : C.fmt(fundFig(a), 2))}</td>` : `<td>${NA}</td>`);
    const rowHtml = (r, cls = "") => {
      const share = XA.share(r, mk, t);
      const mon = XA.money(r);
      const w = C.isNum(mon) && t.pv ? mon / t.pv : null;
      const ch = chg.get(r.id || r.n);
      const open = r.kind !== "rest" && r.kind !== "sum" && XA.canOpen(s, lens, r, pos);
      const k = xaWhereRows.length;
      xaWhereRows.push({ w, share });
      const label = ["sec", "str", "mgr", "hold"].includes(r.kind) ? xaTitle(r.n) : r.kind === "grp" ? XA_GRPN[r.n] || r.n : r.n;
      const nm = open
        ? `<button type="button" class="link-button xa-open" data-xat="${C.esc(XA.openId(r))}" data-xfrom="${C.esc(at || "")}" title="${C.esc(r.kind === "sec" ? `Who holds ${label}` : `Open ${label}`)}">${C.esc(label)}</button>`
        : `<span>${C.esc(label)}</span>`;
      const sb = sub(r);
      const absent = before && !["rest", "sum"].includes(r.kind) && !beforeIds.has(r.id || r.n);
      const isNew = absent && (!!scPos || !posKinds.has(r.kind));
      const changeCell = C.isNum(ch) ? `<td>${C.esc(C.signed(ch * 100, 1))}</td>` : `<td class="muted">${isNew ? "new" : "–"}</td>`;
      const cc = chgC.get(r.id || r.n);
      const contribCell = C.isNum(cc) ? `<td>${C.esc(C.signed(cc, 2))}</td>` : `<td class="muted">${isNew ? "new" : "–"}</td>`;
      return (
        `<tr${cls ? ` class="${cls}"` : ""}><th class="text" scope="row">${nm}${sb ? `<span class="sub">${C.esc(sb)}</span>` : ""}</th>` +
        `${num(C.isNum(r.pv) ? r.pv / 1e6 : null, 0)}${showExp ? (XA.exposed(r) && C.isNum(r.nexp) ? num(r.nexp / 1e6, 0) : XA.isDerivative(r) ? `<td class="muted" title="${C.esc(XA_NOEXP)}">n/a</td>` : '<td class="muted">–</td>') : ""}${num(C.isNum(w) ? w * 100 : null, 2)}` +
        `${contrib(amt(r))}${contribCell}${num(C.isNum(share) ? share * 100 : null, 1)}${showRatio ? num(XA.intensity(r, mk, t), 1) : ""}${showOwn ? num(XA.own(r, mk, t), 1) : ""}` +
        `${changeCell}<td class="bar-cell" data-xw="${k}"></td></tr>`
      );
    };
    let body = shown.map((r) => rowHtml(r)).join("");
    // The rows not shown, as one, so the table adds up to the level above; then RiskManager's other positions.
    if (hiddenRows.length) {
      const o = { ...XA.sum(hiddenRows), kind: "sum", id: "xa-others", n: `The other ${hiddenRows.length.toLocaleString("en-AU")}` };
      body += rowHtml(o, "xa-pin xa-rest");
    }
    restRows.forEach((r) => (body += rowHtml(r.kind === "rest" ? { ...r, n: r.secs ? `${r.secs.toLocaleString("en-AU")} other securities` : r.n } : r, "xa-pin xa-rest")));
    // Without every position, the Security lens lists the fund's largest few; what they leave is one more row.
    if (lens === "sec" && !at && !pos && !find && real.length) {
      const sumAll = XA.sum(real);
      const o = { kind: "sum", id: "xa-left", n: m.type ? "Securities without a breakdown by kind of risk" : stress && mk !== "st:gfc" ? "Securities without this scenario's result" : "All other securities", pv: (t.pv || 0) - (sumAll.pv || 0), isd: (t.isd || 0) - (sumAll.isd || 0), i99: (t.v99 || 0) - (sumAll.i99 || 0), i95l: (t.v95l || 0) - (sumAll.i95l || 0) };
      if (stress) o.st = { [mk.slice(3)]: ((t.st || {})[mk.slice(3)] || 0) - ((sumAll.st || {})[mk.slice(3)] || 0) };
      if (m.type) {
        const [tk, ty] = mk.split(":");
        o[tk] = { [ty]: ((t[tk] || {})[ty] || 0) - ((sumAll[tk] || {})[ty] || 0) };
      }
      body += rowHtml(o, "xa-pin xa-rest");
    }
    const more = !state.xaAll && hiddenRows.length
      ? `<tr class="lim-more"><td class="text" colspan="12"><button type="button" class="link-button" data-xall="1">Show all ${real.length.toLocaleString("en-AU")}</button></td></tr>`
      : "";
    const tot = m.total(t);
    const pFig = parent ? m.amt(parent) : tot;
    const pm = parent ? XA.money(parent) : t.pv;
    const pw = C.isNum(pm) && t.pv ? pm / t.pv : 1;
    const ps = parent ? XA.share(parent, mk, t) : m.type ? share1(mk, t) : 1;
    const pThen = sc && at ? XA.nodeOf(sc, lens, at, scPos) : null;
    const pFigThen = sc ? (at ? (pThen ? m.amt(pThen) : null) : m.total(sc.total)) : null;
    const pChange = C.isNum(pFig) && C.isNum(pFigThen) ? fundFig(pFig) - fundThen(pFigThen) : null;
    const head = (() => {
      const first = cap(XA_LENS[(rows.find((r) => r.kind !== "rest") || {}).kind === "hold" ? "mgr" : lens] || "Name");
      const kindName = { sec: "Security", hold: "Held by", grp: cap(XA_LENS[lens]), mgr: "Manager or trust", str: "Strategy", cls: "Asset class", client: "Client" }[(rows.find((r) => r.kind !== "rest") || {}).kind] || first;
      return `<th class="text" scope="col">${C.esc(kindName)}</th><th scope="col">Value $m</th>` +
        (showExp ? '<th scope="col"><span class="tipped" tabindex="0" data-tip="RiskManager&apos;s net exposure, for futures, total return swaps (their index leg) and currency forwards, whose value says little about it. Short-rate futures and options read n/a, and a sleeve&apos;s exposure is not added up.">Exposure $m</span></th>' : "") +
        `<th scope="col"><span class="tipped" tabindex="0" data-tip="Its share of the fund's value${showExp ? "; on its exposure for a future, total return swap or currency forward, so those rows need not add up to the row above" : ""}.">Weight %</span><span class="sub">of the fund</span></th>` +
        `<th scope="col"><span class="tipped" tabindex="0" data-tip="${C.esc(stress ? "Its gain or loss in the scenario, in percentage points of the fund's value; the rows add up to the fund's." : `What it adds to the fund's ${xaMWord(mk)}, in ${yearsOf ? "years" : "percentage points of the fund's value"}; the rows add up to the fund's.`)}">${stress ? "Gain or loss pp" : yearsOf ? "Contribution years" : "Contribution pp"}</span><span class="sub">of the fund</span></th>` +
        `<th scope="col"><span class="tipped" tabindex="0" data-tip="${C.esc(`The change in its contribution since the other date, in ${yearsOf ? "years" : "percentage points"} of the fund: what moved the fund's figure.`)}">Change</span><span class="sub">${C.esc(`${yearsOf ? "years" : "pp of the fund"} since ${f.c ? xaShortDay(f.c) : "–"}`)}</span></th>` +
        `<th scope="col">Share %<span class="sub">${C.esc(`of the fund's ${m.type ? `VaR ${mk[1]}${mk[2]}%, through ${xaKind(mk)} risk` : stress ? "result" : xaMWord(mk)}`)}</span></th>` +
        (showRatio ? '<th scope="col"><span class="tipped" tabindex="0" data-tip="Its share of the risk over its share of the money: above 1, it carries more risk than its money. None for a sleeve whose exposure dwarfs its value, or for a kind of risk.">Risk ÷ money</span></th>' : "") +
        (showOwn ? `<th scope="col"><span class="tipped" tabindex="0" data-tip="${C.esc(`Its own ${mk === "vol" ? "volatility" : "figure"} held alone, as a share of its value, as RiskManager gives it for asset classes, strategies and clients.`)}">Own %</span><span class="sub">held alone</span></th>` : "") +
        `<th scope="col"><span class="tipped" tabindex="0" data-tip="The change in its share since the other date, each date's share of its own total, so the changes add up to nothing. New: not held then; a dash: not in the other date's list.">Change pp</span><span class="sub">in share since ${C.esc(f.c ? xaShortDay(f.c) : "–")}</span></th>` +
        '<th class="bar-cell" scope="col"><span class="visually-hidden">Share of the money and of the risk</span></th>';
    })();
    const ncol = 8 + (showExp ? 1 : 0) + (showRatio ? 1 : 0) + (showOwn ? 1 : 0);
    const path = xaPath(s, lens, at, pos).map((p) => p.n);
    put(
      "xa-where-table",
      `<caption class="visually-hidden">${C.esc(`${xaMName(mk)} by ${XA_LENS[lens]}: ${[XA_ALL[lens], ...path].join(" › ")}${find ? `, names with "${state.xaFind.trim()}"` : ""}`)}</caption>` +
        `<thead><tr>${head}</tr></thead>` +
        `<tbody>${body || `<tr class="empty-row"><td class="text muted" colspan="${ncol}">${C.esc(find ? `Nothing here matches "${state.xaFind.trim()}".` : "No positions here.")}</td></tr>`}${more.replace('colspan="12"', `colspan="${ncol}"`)}</tbody>` +
        `<tfoot><tr class="total"><th class="text" scope="row">${C.esc(parent ? (parent.kind === "sec" ? xaTitle(parent.n) : parent.n) : "The fund")}</th>${num(C.isNum(parent ? parent.pv : t.pv) ? (parent ? parent.pv : t.pv) / 1e6 : null, 0)}` +
        `${showExp ? "<td></td>" : ""}${num(pw * 100, 2)}${C.isNum(pFig) ? `<td>${C.esc(stress ? C.signed(fundFig(pFig), 2) : C.fmt(fundFig(pFig), 2))}</td>` : `<td>${NA}</td>`}${C.isNum(pChange) ? `<td>${C.esc(C.signed(pChange, 2))}</td>` : "<td></td>"}${num(C.isNum(ps) ? ps * 100 : null, 1)}` +
        `${showRatio ? num(parent ? XA.intensity(parent, mk, t) : m.type ? null : 1, 1) : ""}${showOwn ? num(parent ? XA.own(parent, mk, t) : ["vol", "v99", "v95l"].includes(mk) ? xaFig(t, mk) : null, 1) : ""}<td></td><td class="bar-cell" data-xw-axis="1"></td></tr></tfoot>`
    );
    const shares = xaWhereRows.flatMap((x) => [x.w, x.share]).filter(C.isNum);
    xaWhereScale = shares.length ? C.niceScale(Math.min(0, ...shares) * 100, Math.max(0.01, ...shares) * 100, 4) : null;
    // The sentence: the row carrying the most, against its money.
    const lead = real[0];
    const fromActive = state.xaFromActive && at === state.xaFromActive;
    if (lead) {
      const ls = XA.share(lead, mk, t);
      const lm = XA.money(lead);
      const lw = C.isNum(lm) && t.pv ? lm / t.pv : null;
      const within = parent ? `Within ${parent.kind === "sec" ? xaTitle(parent.n) : parent.n}, ` : "";
      const same = parent && lead.n === parent.n ? `the ${lead.kind === "str" ? "strategy" : lead.kind === "mgr" ? "manager" : "part"} ` : "";
      const ratio = XA.intensity(lead, mk, t);
      put(
        "xa-where-lede",
        (fromActive ? `<span class="xa-from">${C.esc(`From Active risk: this is ${parent ? parent.n : "the class"}'s absolute risk; its tracking error is under Active risk against the SAA.`)}</span> ` : "") +
          C.esc(`${within}${same}${["sec", "hold", "str", "mgr"].includes(lead.kind) ? xaTitle(lead.n) : lead.n} ${stress ? "takes" : "carries"} `) + figSpan(`${C.fmt((ls || 0) * 100, 1)}%`) +
          C.esc(` of the fund's ${stress ? `${xaMWord(mk)} result` : m.type ? `VaR ${mk[1]}${mk[2]}% through ${xaKind(mk)} risk` : xaMWord(mk)} on `) + figSpan(`${C.fmt((lw || 0) * 100, 2)}%`) +
          C.esc(` of its money${XA.exposed(lead) ? " (its exposure)" : ""}${C.isNum(ratio) ? `, ${C.fmt(ratio, 1)} times its share` : ""}. `) +
          C.esc(find ? "" : XA.canOpen(s, lens, lead, pos) ? (lead.kind === "sec" ? "Choose a security to see who holds it." : "Choose a name to look inside it.") : "") +
          C.esc(xaWhereMore(f, lens, at, parent, mk, pos, find))
      );
    } else put("xa-where-lede", find ? C.esc(`Nothing ${at ? "here" : "in the fund"} matches "${state.xaFind.trim()}". Clear Find, or try part of a name, a ticker or an ISIN.`) : "");
    put(
      "xa-where-legend",
      key(ICON('<rect class="xa-bm" x="0" y="3" width="14" height="4"/>'), "Share of the money") +
        key(ICON('<rect class="xa-br" x="0" y="2" width="14" height="8"/>'), `Share of the ${stress ? "result" : "risk"}`) +
        key(ICON('<rect class="xa-brn" x="0.75" y="2.75" width="12.5" height="6.5"/>'), "Offsets the rest") +
        '<span class="legend-note">Both in % of the fund, on the scale at the foot.</span>'
    );
    const notes = [
      "<p>Each row's contribution is its part of the fund's figure, position by position, so rows add up to the level above and to the fund (a hedge or a diversifier is negative). " +
        "Managers are as RiskManager names them on each position: VFMC's trusts appear as trusts, as RiskManager does not name the external managers within them (the MCRF tabs look through them), and a position it names no manager for, such as a hedge fund or an infrastructure asset, is grouped by its asset class. " +
        `Securities are summed across every client and manager that holds them${f.pos ? `; every one of the ${(s.secCount || 0).toLocaleString("en-AU")} is here, and a security opens to who holds it` : "; every position is loading"}.</p>`,
    ];
    if (showExp) notes.push("<p><b>Exposure</b> is RiskManager's net exposure, for futures, total return swaps (their index leg, which RiskManager nets against the funding leg) and currency forwards, which carry risk on little value: their weight and risk for the money are on it, so a manager's rows need not add up to its weight. Short-rate futures and options read n/a, as RiskManager's figure for them is a face value or a value turned round, and they count at value. A sleeve's exposure is not added up, as hedge notionals would swamp it, and a sleeve whose hedges dwarf its value gets no ratio.</p>");
    if (!xaPosOk(mk)) notes.push(`<p>${C.esc(stress ? "Scenarios other than the global financial crisis" : "Kinds of risk")} are kept for each manager's largest securities and the fund's ${(s.stocks || []).length} largest, so below a manager the rest are one row.</p>`);
    if (XA.NEEDS_POS.has(lens)) notes.push(`<p>Sectors and countries are RiskManager's for each listed security; its derivatives are one row and its unlisted assets, cash, repos and overlays another, as RiskManager gives them neither. A listed security it gives none for is under "Not given". The currency lens groups securities by the currency each is priced in, before hedging, with the same two rows for positions it gives no currency for: it is not the fund's currency exposure, which the currency what-ifs under Stress tests measure.</p>`);
    put("xa-where-notes", notes.join(""));
  }
  // A kind of risk's share of the fund's whole VaR.
  function share1(mk, t) {
    const m = XA.measure(mk);
    const a = m.amt(t);
    const tt = m.total(t);
    return C.isNum(a) && C.isNum(tt) && tt ? a / tt : null;
  }
  // The client lens's first level: each client's own risk against its own SAA portfolios, then its part in the
  // pooled fund. RiskManager runs each client's SAA portfolios with the rest, so the gaps are taken on that date.
  function xaClients(f, mk) {
    const { s, sc, refs, c } = f;
    const t = s.total;
    const m = XA.measure(mk);
    const rows = XA.lensRows(s, "client", null).filter((r) => r.kind === "client" && C.isNum(r.pv) && Math.abs(r.pv) >= 1e6);
    const refSnap = refs.own ? s : refs.date ? xaSnap(refs.date) : null;
    const refCl = new Map(((refSnap && refSnap.clients) || []).filter((r) => r.kind === "client").map((r) => [r.code, r]));
    const ta = new Map((((s.refs || {})[XA_ENT.saaActual] || {}).clients || []).map((r) => [r.code, r]));
    const tb = new Map((((s.refs || {})[XA_ENT.saaBench] || {}).clients || []).map((r) => [r.code, r]));
    const own = (r, k) => (r && r.sa && C.isNum(r.sa[k]) && r.pv ? (r.sa[k] / r.pv) * 100 : null);
    const gfcOwn = (r) => (r && r.st && C.isNum(r.st.gfc) && r.pv ? (r.st.gfc / r.pv) * 100 : null);
    const before = new Map(sc ? (sc.clients || []).filter((r) => r.kind === "client").map((r) => [r.code, r]) : []);
    rows.sort((a, b) => (own(b, "vol") || 0) - (own(a, "vol") || 0));
    xaWhereRows = [];
    const r2 = (v) => Math.round(v * 100) / 100;
    const gap = (a, b) => (C.isNum(a) && C.isNum(b) ? `<td>${C.esc(C.signed(r2(a) - r2(b), 2))}</td>` : '<td class="muted">–</td>');
    let body = "";
    rows.forEach((r) => {
      const then = refCl.get(r.code);
      const v = own(r, "vol");
      const vr = own(then, "vol");
      const share = XA.share(r, mk, t);
      const w = t.pv ? r.pv / t.pv : null;
      xaWhereRows.push({ w, share });
      const k = xaWhereRows.length - 1;
      const b = before.get(r.code);
      body +=
        `<tr><th class="text" scope="row"><button type="button" class="link-button xa-open" data-xat="${C.esc(r.id)}" title="${C.esc(`Open ${r.n}`)}">${C.esc(r.n)}</button>${r.code && NAMES[r.n] ? `<span class="sub">${C.esc(NAMES[r.n])}</span>` : ""}</th>` +
        `${num(r.pv / 1e6, 0)}${num(v)}${refs.own ? "" : num(vr)}${num(own(ta.get(r.code), "vol"))}${gap(vr, own(ta.get(r.code), "vol"))}${num(own(tb.get(r.code), "vol"))}${gap(vr, own(tb.get(r.code), "vol"))}` +
        `${num(own(r, "v99"))}${num(gfcOwn(r), 1)}${b && C.isNum(own(b, "vol")) && C.isNum(v) ? `<td>${C.esc(C.signed(v - own(b, "vol"), 2))}</td>` : '<td class="muted">–</td>'}` +
        `${num(C.isNum(share) ? share * 100 : null, 1)}<td class="bar-cell" data-xw="${k}"></td></tr>`;
    });
    const refsOn = refs.date ? (refs.own ? "" : `as at ${xaShortDay(refs.date)}`) : "";
    put(
      "xa-where-table",
      `<caption class="visually-hidden">Each client's own forecast risk against its own SAA portfolios, and its share of the pooled fund's ${C.esc(xaMWord(mk))}</caption>` +
        '<thead><tr><th class="text" scope="col">Client</th><th scope="col">Value $m</th><th scope="col">Volatility %<span class="sub">its own</span></th>' +
        (refs.own ? "" : `<th scope="col">Volatility %<span class="sub">${C.esc(`its own, ${refsOn}`)}</span></th>`) +
        `<th scope="col"><span class="tipped" tabindex="0" data-tip="${C.esc(`The client's own SAA weights with our holdings (SAA TA). ${refs.own ? "" : `RiskManager's latest complete run is ${xaDay(refs.date)}, so the gaps are the client's own volatility on that date against it.`}`)}">${C.esc(XA_REFN.ta)} %</span>${refsOn ? `<span class="sub">${C.esc(refsOn)}</span>` : ""}</th><th scope="col">Gap pp${refsOn ? `<span class="sub">${C.esc(refsOn)}</span>` : ""}</th>` +
        `<th scope="col"><span class="tipped" tabindex="0" data-tip="${C.esc("The client's own benchmarks at its SAA weights (SAA TB), where RiskManager runs them.")}">${C.esc(XA_REFN.tb)} %</span>${refsOn ? `<span class="sub">${C.esc(refsOn)}</span>` : ""}</th><th scope="col">Gap pp${refsOn ? `<span class="sub">${C.esc(refsOn)}</span>` : ""}</th>` +
        `<th scope="col">VaR 99% %<span class="sub">its own, 1 month</span></th><th scope="col">GFC %<span class="sub">its own</span></th>` +
        `<th scope="col">Change pp<span class="sub">own volatility since ${C.esc(c ? xaShortDay(c) : "–")}</span></th>` +
        `<th scope="col">Share %<span class="sub">${C.esc(`of the fund's ${xaMWord(mk)}`)}</span></th><th class="bar-cell" scope="col"><span class="visually-hidden">Share of the money and of the risk</span></th></tr></thead>` +
        `<tbody>${body}</tbody><tfoot><tr class="total"><th class="text" scope="row">The fund</th>${num(t.pv / 1e6, 0)}${num(xaFig(t, "vol"))}${refs.own ? "" : num(xaFig(refs.actual, "vol"))}${num(xaFig(refs.ta, "vol"))}${gap(xaFig(refs.actual, "vol"), xaFig(refs.ta, "vol"))}` +
        `${num(xaFig(refs.tb, "vol"))}${gap(xaFig(refs.actual, "vol"), xaFig(refs.tb, "vol"))}${num(xaFig(t, "v99"))}${num(xaFig(t, "gfc"), 1)}<td></td>${num(100, 1)}<td class="bar-cell" data-xw-axis="1"></td></tr></tfoot>`
    );
    const shares = xaWhereRows.flatMap((x) => [x.w, x.share]).filter(C.isNum);
    xaWhereScale = shares.length ? C.niceScale(Math.min(0, ...shares) * 100, Math.max(0.01, ...shares) * 100, 4) : null;
    const top = rows[0];
    const below = rows
      .map((r) => {
        const a = own(refCl.get(r.code), "vol");
        const b = own(ta.get(r.code), "vol");
        return { r, g: C.isNum(a) && C.isNum(b) ? r2(a) - r2(b) : null };
      })
      .filter((x) => C.isNum(x.g))
      .sort((a, b) => a.g - b.g)[0];
    put(
      "xa-where-lede",
      top
        ? C.esc(`${top.n} carries the most forecast risk of its own, `) + figSpan(xaShow("vol", own(top, "vol"))) + C.esc(" a year") +
            (below && Math.abs(below.g) >= 0.1 ? C.esc(`; ${below.r.n} sits furthest from its own SAA weights with our holdings, `) + figSpan(`${C.signed(below.g, 2)}pp`) + C.esc(refs.own ? "" : ` on ${xaDay(refs.date)}`) : "") +
            C.esc(". Each client is shown on its own, then by its part in the pooled fund; open one to see its asset classes and strategies.") +
            (refs.date && !refs.own && !refSnap ? C.esc(` The gaps need ${xaDay(refs.date)}'s figures, which are loading.`) : "")
        : ""
    );
    put("xa-where-legend", key(ICON('<rect class="xa-bm" x="0" y="3" width="14" height="4"/>'), "Share of the money") + key(ICON('<rect class="xa-br" x="0" y="2" width="14" height="8"/>'), "Share of the risk") + '<span class="legend-note">Both in % of the fund, on the scale at the foot.</span>');
    put(
      "xa-where-notes",
      `<p>Clients are RiskManager's client investment strategies. <b>Its own</b> figures are the client's portfolio held alone; the <b>gaps</b> are its own volatility less its own SAA portfolios', on the date RiskManager last ran them in full. The share is its part in the pooled fund's ${C.esc(xaMWord(mk))}, close to its share of the money as the clients hold much the same assets. A client opens to its asset classes and strategies, as far as RiskManager's client grouping is pulled; the Manager and Security lenses look through the pooled fund. The Tracking Error dashboard has no figures by client.</p>`
    );
  }
  function xaFillWhere() {
    const table = $("xa-where-table");
    if (!table || !xaWhereScale) return;
    const cells = table.querySelectorAll("td.bar-cell[data-xw]");
    if (!cells.length) return;
    const W = cellWidth(cells[0]);
    const sc = xaWhereScale;
    const px = (x) => 6 + ((x - sc.min) / (sc.max - sc.min || 1)) * (W - 12);
    const z = px(0);
    cells.forEach((td) => {
      const r = xaWhereRows[Number(td.dataset.xw)];
      if (!r) return;
      const bar = (v, y, h, cls) => {
        if (!C.isNum(v)) return "";
        const x = px(Math.max(sc.min, Math.min(sc.max, v * 100)));
        return `<rect class="${cls}" x="${Math.min(x, z).toFixed(1)}" y="${y}" width="${Math.max(1.2, Math.abs(x - z)).toFixed(1)}" height="${h}"/>`;
      };
      td.innerHTML = `<svg viewBox="0 0 ${W} 20" width="${W}" height="20" aria-hidden="true" focusable="false">` +
        bar(r.w, 2, 4, "xa-bm") + bar(r.share, 8, 9, C.isNum(r.share) && r.share < 0 ? "xa-brn" : "xa-br") +
        `<line class="zero" x1="${z.toFixed(1)}" x2="${z.toFixed(1)}" y1="1" y2="19"/></svg>`;
    });
    const axis = table.querySelector("td[data-xw-axis]");
    if (axis) axis.innerHTML = axisSvg(sc, W);
  }

  /* What kind of risk it is: value at risk by kind, asset class by asset class */
  function xaTypes(f) {
    const { s } = f;
    const tk = `t${state.xaTypes}`;
    const vk = state.xaTypes === "99" ? "v99" : "v95";
    const ik = state.xaTypes === "99" ? "i99" : "i95";
    const t = s.total;
    const big = (v) => C.isNum(v) && Math.abs(v) / t.pv > 5e-5;
    const types = Object.keys(XA_TY).filter((k) => (s.tree || []).some((n) => n.kind === "cls" && n[tk] && big(n[tk][k])));
    // Classes with no risk of any kind to speak of (an empty overlay) are left out.
    const cls = (s.tree || []).filter((n) => n.kind === "cls" && (big(n[ik]) || types.some((k) => big((n[tk] || {})[k])))).sort((a, b) => (b[ik] || 0) - (a[ik] || 0));
    const all = cls.flatMap((n) => types.map((k) => Math.abs(xaPct(n[tk] && n[tk][k], t.pv) || 0)));
    const top = Math.max(0.001, ...all);
    const cell = (v, k, id) => {
      if (!C.isNum(v) || Math.abs(v) < 0.005) return '<td class="muted">·</td>';
      const lvl = Math.min(4, Math.ceil((Math.abs(v) / top) * 4));
      const btn = id
        ? `<button type="button" class="xa-cellbtn" data-xtype="${k}" data-xcls="${C.esc(id)}" title="${C.esc(`Where ${xaTyRisk(k)} in ${id.replace(/^c:/, "")} comes from`)}">${C.esc(C.fmt(v, 2))}</button>`
        : C.esc(C.fmt(v, 2));
      return `<td class="${v < 0 ? "xa-hn" : `xa-h${lvl}`}">${btn}</td>`;
    };
    const rowOf = (n, isTotal) => {
      const tt = n[tk] || {};
      const sumT = types.reduce((a, k) => a + (tt[k] || 0), 0);
      const tot = isTotal ? t[vk] : n[ik];
      return `<tr${isTotal ? ' class="total"' : ""}><th class="text" scope="row">${isTotal ? "The fund" : `<button type="button" class="link-button" data-xgo="cls" data-xat="${C.esc(n.id)}">${C.esc(n.n)}</button>`}</th>` +
        types.map((k) => cell(xaPct(tt[k], t.pv), k, isTotal ? null : n.id)).join("") +
        `${num(xaPct(C.isNum(tot) ? tot - sumT : null, t.pv), 2)}${num(xaPct(tot, t.pv), 2)}</tr>`;
    };
    const conf = state.xaTypes === "99" ? "99% over a month, 20 years of history" : "95% over a day, the past year";
    put(
      "xa-types-table",
      `<caption class="visually-hidden">Value at risk at ${C.esc(conf)}, by kind of risk and asset class, % of the fund</caption>` +
        `<thead><tr><th class="text" scope="col">Asset class</th>${types.map((k) => `<th scope="col"><button type="button" class="xa-cellbtn" data-xtype="${k}" title="${C.esc(`The fund's securities carrying the most ${xaTyRisk(k)}`)}">${C.esc(XA_TY[k])}</button></th>`).join("")}` +
        `<th scope="col"><span class="tipped" tabindex="0" data-tip="What the kinds of risk do not add up to on their own: how they combine in the historical scenarios.">Interaction</span></th><th scope="col">Total %</th></tr></thead>` +
        `<tbody>${cls.map((n) => rowOf(n, false)).join("")}</tbody><tfoot>${rowOf(t, true)}</tfoot>`
    );
    const tt = t[tk] || {};
    const order = Object.keys(tt).sort((a, b) => (tt[b] || 0) - (tt[a] || 0));
    const lead = order[0];
    const offset = order.filter((k) => (tt[k] || 0) < 0).sort((a, b) => tt[a] - tt[b])[0];
    put(
      "xa-types-lede",
      lead
        ? C.esc(`${XA_TY[lead]} risk is `) + figSpan(`${C.fmt(((tt[lead] || 0) / (t[vk] || 1)) * 100, 0)}%`) + C.esc(` of the fund's value at risk at ${conf} on ${xaDay(s.date)}`) +
            (offset ? C.esc(`, and ${XA_TY[offset].toLowerCase()} offsets `) + figSpan(`${C.fmt((-(tt[offset] || 0) / (t[vk] || 1)) * 100, 0)}%`) + C.esc(" of it") : "") +
            C.esc(". Each cell is what that kind of risk in that asset class adds to the fund's value at risk, in % of the fund; choose a figure to see where it comes from in that class, or a heading for the fund's securities carrying it.")
        : ""
    );
    const said = { rates: "<b>interest rates</b> is the market's yield curve", credit: "<b>credit</b> each issuer's own spread", property: "<b>property</b> the private real estate model", idio: "<b>idiosyncratic</b> what is particular to a security", vega: "<b>option volatility</b> the options' sensitivity to volatility", inflation: "<b>inflation</b> inflation-linked cash flows", commodity: "<b>commodities</b> commodity prices" };
    const bits = types.filter((k) => said[k]).map((k) => said[k]);
    put(
      "xa-types-notes",
      `<p>RiskManager splits each position's incremental value at risk into the kinds of risk behind it${bits.length ? `: ${bits.join(", ")}` : ""}. The kinds do not add up exactly to the total, as the scenarios combine them; the difference is <b>interaction</b>. ${C.esc(XA_HZ)}</p>`
    );
  }

  /* Stress tests and what-if portfolios */
  let xaStRows = [];
  let xaStScale = null;
  const XA_EQ_SHOCK = new Set(["eqdn", "equp"]);
  function xaStress(f) {
    const { s, sc, refs } = f;
    const t = s.total;
    const ra = refs.actual;
    const hasC = !!sc;
    const largest = (k) => {
      const c = (s.tree || []).filter((n) => n.kind === "cls" && n.st && C.isNum(n.st[k])).sort((a, b) => Math.abs(b.st[k]) - Math.abs(a.st[k]))[0];
      return c ? `${c.n} ${C.signed(xaPct(c.st[k], t.pv), 1)}` : "";
    };
    const all = (XS.stress || []).map((x) => ({ ...x, p: xaFig(t, `st:${x.key}`) })).filter((x) => C.isNum(x.p));
    const worst = all.filter((x) => x.kind !== "cycle").sort((a, b) => a.p - b.p);
    const list = state.xaStAll ? Object.keys(XA_KIND).flatMap((kind) => all.filter((x) => x.kind === kind)) : worst.slice(0, 6);
    xaStRows = [];
    let body = "";
    list.forEach((x, k) => {
      const p = x.p;
      const a = xaFig(refs.ta, `st:${x.key}`);
      const b = xaFig(refs.tb, `st:${x.key}`);
      const pa = xaFig(ra, `st:${x.key}`);
      const was = sc ? xaFig(sc.total, `st:${x.key}`) : null;
      const lc = sc ? xaStChange(s, sc, x.key) : null;
      const n = xaStRows.length;
      xaStRows.push({ p, b });
      const first = state.xaStAll && (k === 0 || list[k - 1].kind !== x.kind);
      const flag = XA_EQ_SHOCK.has(x.key) ? '<sup class="mark" title="Not like for like against the SAA benchmark: see the note">†</sup>' : "";
      body +=
        `<tr${first ? ' class="family-start"' : ""}><th class="text" scope="row"><button type="button" class="link-button" data-xstress="${x.key}" title="${C.esc("See where this result comes from")}">${C.esc(XA_ST[x.key] || x.key)}</button>${flag}${first ? `<span class="sub">${C.esc(XA_KIND[x.kind])}</span>` : ""}</th>` +
        `<td>${C.esc(C.signed(p, 1))}</td><td>${C.esc(C.signed(((t.st || {})[x.key] || 0) / 1e9, 1))}</td>${C.isNum(a) ? `<td>${C.esc(C.signed(a, 1))}</td>` : '<td class="muted">–</td>'}` +
        `${C.isNum(b) ? `<td>${C.esc(C.signed(b, 1))}</td>` : '<td class="muted">–</td>'}${C.isNum(pa) && C.isNum(a) ? `<td>${C.esc(C.signed(pa - a, 1))}</td>` : '<td class="muted">–</td>'}` +
        `${C.isNum(pa) && C.isNum(b) ? `<td>${C.esc(C.signed(pa - b, 1))}</td>` : '<td class="muted">–</td>'}<td class="text">${C.esc(largest(x.key))}</td>` +
        (hasC ? `${C.isNum(was) ? `<td>${C.esc(C.signed(p - was, 1))}</td>` : '<td class="muted">–</td>'}${lc && Math.abs(lc.d) >= 0.05 ? `<td class="text">${C.esc(`${lc.n} ${C.signed(lc.d, 1)}`)}</td>` : '<td class="text muted">–</td>'}` : "") +
        `<td class="bar-cell" data-xst="${n}"></td></tr>`;
    });
    const more = all.length > list.length || state.xaStAll
      ? `<tr class="lim-more"><td class="text" colspan="${hasC ? 11 : 9}"><button type="button" class="link-button" data-xstall="1">${state.xaStAll ? "Show the six worst" : `Show all ${all.length} scenarios`}</button></td></tr>`
      : "";
    const vals = xaStRows.flatMap((x) => [x.p, x.b]).filter(C.isNum);
    xaStScale = vals.length ? C.niceScale(Math.min(0, ...vals), Math.max(0, ...vals), 4) : null;
    const asAt = refs.date && !refs.own ? `<span class="sub">${C.esc(`as at ${xaShortDay(refs.date)}`)}</span>` : "";
    put(
      "xa-stress-table",
      `<caption class="visually-hidden">Stress tests: gain or loss, % of each portfolio</caption>` +
        `<thead><tr><th class="text" scope="col">Scenario</th><th scope="col">Portfolio %</th><th scope="col">Portfolio $bn</th>` +
        `<th scope="col"><span class="tipped" tabindex="0" data-tip="${C.esc(xaRefTip("ta"))}">${C.esc(XA_REFN.ta)} %</span>${asAt}</th><th scope="col"><span class="tipped" tabindex="0" data-tip="${C.esc(xaRefTip("tb"))}">${C.esc(XA_REFN.tb)} %</span>${asAt}</th>` +
        `<th scope="col"><span class="tipped" tabindex="0" data-tip="The portfolio less SAA weights with our holdings, on the same date: our weights alone.">Against ${C.esc(XA_REFN.ta)} pp</span>${asAt}</th>` +
        `<th scope="col"><span class="tipped" tabindex="0" data-tip="The portfolio less the SAA benchmark, on the same date: our weights and our holdings as modelled together.">Against the SAA benchmark pp</span>${asAt}</th>` +
        `<th class="text" scope="col"><span class="tipped" tabindex="0" data-tip="The asset class whose result moves the fund the most in the scenario, in percentage points of the fund.">Largest part</span><span class="sub">pp of the fund</span></th>` +
        (hasC
          ? `<th scope="col">Change pp<span class="sub">since ${C.esc(xaShortDay(f.c))}</span></th>` +
            `<th class="text" scope="col"><span class="tipped" tabindex="0" data-tip="The asset class whose result moved the most since the other date, in percentage points of the fund: what moved the change, where Largest part is what makes the level.">Largest change</span><span class="sub">pp of the fund</span></th>`
          : "") +
        `<th class="bar-cell" scope="col"><span class="visually-hidden">Portfolio and SAA benchmark</span></th></tr></thead>` +
        `<tbody>${body}${more}</tbody><tfoot><tr class="axis-row"><th scope="row"><span class="visually-hidden">Scale, % of the fund</span></th>${"<td></td>".repeat(hasC ? 9 : 7)}<td class="bar-cell" data-xst-axis="1"></td></tr></tfoot>`
    );
    const w0 = worst[0];
    const gain = all.filter((x) => x.kind === "hist" && x.p > 0).sort((a, b) => b.p - a.p)[0];
    const beta = xaFig(t, "beta");
    put(
      "xa-stress-lede",
      w0
        ? C.esc(`Of RiskManager's scenarios, ${w0.kind === "hist" ? "a repeat of the " : ""}`) + `<b>${C.esc(xaStWord(w0.key))}</b>` + C.esc(" would cost the fund the most: ") + figSpan(`${C.fmt(Math.abs(w0.p), 1)}%`) +
            C.esc(`, about ${xaMoney(Math.abs(t.st[w0.key]))}.`) +
            (gain ? C.esc(` A repeat of the ${xaStWord(gain.key)} would add ${C.fmt(gain.p, 1)}%, mostly from ${largest(gain.key).replace(/ [+\u2212-][\d.]+$/, "")}.`) : "") +
            C.esc(" Against SAA weights with our holdings, the gap is our weights alone; against the SAA benchmark it also counts how our holdings are modelled. Choose a scenario to see which asset classes, managers and securities its result comes from.") +
            (xaModelWords(f, true) ? ` <span class="xa-model">${C.esc(xaModelWords(f, true))}</span>` : "")
        : ""
    );
    put("xa-liq", C.esc(xaLiquidity(f)));
    xaLiqTable(f);
    put("xa-stress-legend", key(ICON('<rect class="xa-sp" x="0" y="2" width="14" height="8"/>'), "Portfolio") + key(ICON('<rect class="xa-sb" x="0" y="4" width="14" height="4"/>'), C.esc(XA_REFN.tb)) + '<span class="legend-note">Gain or loss as % of each portfolio\'s value.</span>');
    xaWhatIfs(f);
    const notes = [
      "<p>Each scenario revalues every position as RiskManager models it: past crises replay their market moves on today's positions, and shocks move one market alone. RiskManager's cycle-aware scenarios are its own and not defined in the data, so they are shown only under all scenarios and not ranked; confirm what they assume with RiskManager's owner before relying on them.</p>",
    ];
    if (C.isNum(beta))
      notes.push(`<p><b>† Equities fall or rise 10%</b> is not like for like against the SAA benchmark: RiskManager moves the SAA benchmark's unlisted benchmarks with equities, but not our unlisted holdings. On equity beta alone (${C.esc(C.fmt(beta, 2))} for the portfolio${C.isNum(xaFig(refs.tb, "beta")) ? `, ${C.esc(C.fmt(xaFig(refs.tb, "beta"), 2))} for the SAA benchmark` : ""}), a 10% fall would cost about ${C.esc(C.fmt(beta * 10, 1))}%${C.isNum(xaFig(refs.tb, "beta")) ? ` against ${C.esc(C.fmt(xaFig(refs.tb, "beta") * 10, 1))}%` : ""}.</p>`);
    put("xa-stress-notes", notes.join(""));
  }
  // The asset class whose result in a scenario moved the most since the other date, in pp of the fund.
  function xaStChange(s, sc, key) {
    const now = new Map((s.tree || []).filter((n) => n.kind === "cls").map((n) => [n.n, xaPct((n.st || {})[key], s.total.pv) || 0]));
    const then = new Map((sc.tree || []).filter((n) => n.kind === "cls").map((n) => [n.n, xaPct((n.st || {})[key], sc.total.pv) || 0]));
    return [...new Set([...now.keys(), ...then.keys()])].map((n) => ({ n, d: (now.get(n) || 0) - (then.get(n) || 0) })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0] || null;
  }
  // How much of the fund is slow to sell, and what a crisis asks of its cash: the IRMP's illiquid classes (unlisted) and
  // semi-liquid ones (hedge funds), matched to RiskManager's by name, and the fund's derivatives. In a repeat of the GFC
  // every derivative's result is met from the liquid side, as a hedge settles in cash; the unlisted share is taken as
  // modelled and with unlisted valuations lagging (held at today's value), beside the IRMP's ranges, and the derivatives'
  // cash need is set beside the fund's own cash at call: its call money, bank cash and cash accounts, less what the bond
  // portfolios have borrowed under repo (RiskManager's "Securities lending", straight repos due back within weeks) and
  // term deposits. The gross figure, as if the repo kept rolling, is given beside it.
  const XA_CASH = new Set(["Call money", "Deposit", "Bank account", "Cash bucket"]);
  const XA_REPO = "Securities lending";
  // Government, semi-government and supranational bonds, by their issuers' names: the repo is taken as backed by them, so
  // what they come to beyond it is a second line of cover. Which bonds are pledged is for Fixed Income to confirm.
  const XA_GOVT = /\b(GOVT|GOVERNMENT|TREASURY|TREAS|TSY|ACGB|COMMONWEALTH OF AUSTRALIA|KFW|EUROPEAN INVESTMENT BANK|EIB|IBRD|INTL BK RECON|ASIAN DEV(?:ELOPMENT)? BANK|INTER-AMERICAN DEV|NORDIC INVESTMENT BANK|COUNCIL OF EUROPE|AFRICAN DEVELOPMENT BANK|RENTENBANK|TCV|NSWTC|QTC|WATC|SAFA|TASCORP|NTTC)\b/i;
  const xaGovt = (r) => ["Bond", "Index bond"].includes(r.meta && r.meta.type) && XA_GOVT.test(r.n || "") && !/\b(GROUP|LTD|LIMITED|PTY|INC|PLC)\b/i.test(r.n || "");
  function xaLiqFacts(f) {
    const { s, pos } = f;
    const t = s.total;
    if (!pos || !C.isNum(t.pv) || !t.pv || !t.st || !C.isNum(t.st.gfc)) return null;
    const pol = DATA.policy || {};
    const classes = (basis().attribution || {}).classes || [];
    const nameOf = (k) => ((classes.find((c) => c.key === k) || {}).name || "").toLowerCase();
    const illiq = new Set((pol.illiquid || []).map(nameOf).filter(Boolean));
    const semi = new Set((pol.semiLiquid || []).map(nameOf).filter(Boolean));
    if (!illiq.size) return null;
    const g = (r) => (r.st && C.isNum(r.st.gfc) ? r.st.gfc : 0);
    let uPv = 0;
    let uG = 0;
    let hPv = 0;
    let hG = 0;
    let need = 0;
    let cash = 0;
    let repo = 0;
    let term = 0;
    let trust = 0;
    let gov = 0;
    let govG = 0;
    const due = [];
    const byType = new Map();
    const byCls = new Map();
    for (const r of pos) {
      if (XA.isDerivative(r)) {
        need += g(r);
        byType.set(XA.derivType(r), (byType.get(XA.derivType(r)) || 0) + g(r));
        continue;
      }
      const c = String(r.cls || "").toLowerCase();
      if (illiq.has(c)) {
        uPv += r.pv || 0;
        uG += g(r);
        const o = byCls.get(r.cls) || { pv: 0, g: 0 };
        o.pv += r.pv || 0;
        o.g += g(r);
        byCls.set(r.cls, o);
      } else if (semi.has(c)) {
        hPv += r.pv || 0;
        hG += g(r);
      }
      const ty = r.meta && r.meta.type;
      if (xaGovt(r)) {
        gov += r.pv || 0;
        govG += g(r);
      }
      if (XA_CASH.has(ty)) {
        cash += r.pv || 0;
        if (ty === "Deposit" && !/\bcall\b|overnight|on demand/i.test(r.n)) term += r.pv || 0;
        if (/cash trust/i.test(r.n)) trust += r.pv || 0;
      } else if (ty === XA_REPO) {
        repo -= r.pv || 0;
        const m = /Mty:\s*(\d{2})\/(\d{2})\/(\d{4})/i.exec(r.n);
        if (m) due.push(`${m[3]}-${m[2]}-${m[1]}`);
      }
    }
    due.sort();
    const own = cash - Math.max(0, repo) - Math.max(0, term);
    if (!uPv) return null;
    const after = t.pv + t.st.gfc;
    const R = pol.ranges || {};
    const keys = (pol.illiquid || []).filter((k) => Array.isArray(R[k]) && C.isNum(R[k][1]));
    const worst = [...byCls.entries()].filter(([, o]) => o.pv > 0).map(([n, o]) => ({ n, p: (o.g / o.pv) * 100 })).sort((a, b) => a.p - b.p)[0] || null;
    return {
      now: (uPv / t.pv) * 100, after: ((uPv + uG) / after) * 100, lag: (uPv / (after - uG)) * 100, fallU: (-uG / uPv) * 100,
      fallRest: t.pv - uPv ? (-(t.st.gfc - uG) / (t.pv - uPv)) * 100 : null, worst, need, needPct: (need / t.pv) * 100,
      types: [...byType.entries()].filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1]), byType: [...byType.entries()],
      gains: [...byType.entries()].filter(([, v]) => v > 0 && need < 0 && v >= 0.05 * -need).sort((a, b) => b[1] - a[1]),
      cash, cover: need < 0 ? cash / -need : null, own, coverOwn: need < 0 ? own / -need : null, repo: Math.max(0, repo), term: Math.max(0, term), trust,
      due: due.length ? [due[0], due[due.length - 1]] : null,
      gov, govGain: gov ? (govG / gov) * 100 : null, free: Math.max(0, gov - Math.max(0, repo)),
      coverTwo: need < 0 ? (own + Math.max(0, gov - Math.max(0, repo))) / -need : null,
      coverAll: need < 0 ? (cash + Math.max(0, gov - Math.max(0, repo))) / -need : null,
      semi: hPv ? { now: (hPv / t.pv) * 100, after: ((hPv + hG) / after) * 100 } : null,
      irmpHi: keys.length ? keys.reduce((a, k) => a + R[k][1], 0) : null, cap: C.isNum(pol.illiquidCap) ? pol.illiquidCap : null,
    };
  }
  // Cover in words: two decimals up to 1.5, where the difference between 0.95 and 1.05 matters.
  const xaTimes = (v) => `${C.fmt(v, v < 1.5 ? 2 : 1)} times`;
  // The repo's dates: "due back between 8 and 22 Dec".
  const xaDue = (L) => (L.due ? (L.due[0] === L.due[1] ? `due back on ${xaShortDay(L.due[0])}` : `due back between ${xaShortDay(L.due[0]).replace(/ \w+$/, (m) => (L.due[0].slice(0, 7) === L.due[1].slice(0, 7) ? "" : m))} and ${xaShortDay(L.due[1])}`) : "due back within weeks");
  function xaLiquidity(f) {
    const L = xaLiqFacts(f);
    if (!L) return f.pos ? "" : "Every position is loading for the liquidity view.";
    let txt = `Unlisted assets are ${C.fmt(L.now, 1)}% of the fund. In a repeat of the global financial crisis, with every derivative's result met from liquid assets (a hedge settles in cash), they would be ${C.fmt(L.after, 1)}%: their assets fall ${C.fmt(L.fallU, 1)}%${L.worst ? `, ${L.worst.n} the most (${C.signed(L.worst.p, 1)}%)` : ""}, and the rest of the fund, which meets every derivative's loss, falls ${C.fmt(L.fallRest, 1)}%. If their valuations lag, as they tend to, held at today's value, they would be ${C.fmt(L.lag, 1)}%.`;
    if (C.isNum(L.irmpHi)) txt += ` The IRMP's ranges for these classes add up to at most ${C.fmt(L.irmpHi, 0)}% of the fund, ${C.isNum(L.cap) ? `and it caps them together at ${C.fmt(L.cap, 0)}%.` : "and it sets no cap on them together."}`;
    if (L.semi) txt += ` Hedge funds, redeemable only on notice, are ${C.fmt(L.semi.now, 1)}% now and ${C.fmt(L.semi.after, 1)}% after.`;
    if (L.need < 0) {
      txt += ` The derivatives would need ${xaMoney(-L.need)} of cash in that repeat. The fund's own cash at call would cover it ${xaTimes(L.coverOwn)}${L.free > 0 ? `, and government bonds not out on repo, which rise in this repeat, take that to about ${xaTimes(L.coverTwo)}` : ""}${(L.free > 0 ? L.coverTwo : L.coverOwn) < 1 ? `; the rest would come from selling other liquid assets, or from the repo staying open` : ""}. The table below gives the detail.`;
    }
    const O = xaOutflows(f);
    return `${txt} ${
      O.ok.length
        ? `RiskManager's outflow what-ifs, under What-if portfolios, take ${O.range} out of ${O.base ? `a fixed ${xaMoney(O.base)}` : "a fixed amount"} rather than the fund on the day, so this is the better view of liquidity here.`
        : O.bad.length
          ? "RiskManager's outflow what-ifs on this date can't be right (see What-if portfolios), so this is the nearest view of liquidity here."
          : "RiskManager's what-ifs for outflows from liquid assets have no figures, so this is the nearest view of liquidity here."
    }`;
  }
  // The cash for the derivatives in a repeat of the GFC, as a table: the need, then each pot that could meet it with its cover.
  function xaLiqTable(f) {
    const L = xaLiqFacts(f);
    const el = $("xa-liq-table");
    if (!el) return;
    const wrap = el.closest(".table-wrap");
    if (!L || !(L.need < 0)) {
      if (wrap) wrap.hidden = true;
      put("xa-liq-table", "");
      return;
    }
    if (wrap) wrap.hidden = false;
    const pv = f.s.total.pv;
    const cells = (v, cover) => `${num(C.isNum(v) ? v / 1e9 : null, 1)}${num(xaPct(v, pv), 1)}${C.isNum(cover) ? `<td>${C.esc(`${C.fmt(cover, cover < 1.5 ? 2 : 1)}×`)}</td>` : '<td class="muted">–</td>'}`;
    const row = (label, sub, v, cover, cls = "") => `<tr${cls ? ` class="${cls}"` : ""}><th class="text" scope="row">${C.esc(label)}${sub ? `<span class="sub">${C.esc(sub)}</span>` : ""}</th>${cells(v, cover)}</tr>`;
    // The types that make the need, down to 2% of it; the small ones together.
    const big = L.types.filter(([, v]) => -v >= 0.02 * -L.need);
    const named = new Set([...big, ...L.gains].map(([k]) => k));
    // Everything else, losses and gains together, so the parts add up to the need.
    const small = L.byType.filter(([k]) => !named.has(k)).reduce((a, [, v]) => a - v, 0);
    const types = big.map(([k, v]) => `${XA_DTYPE[k] || String(k).toLowerCase()} ${xaMoney(-v)}`)
      .concat(Math.abs(small) >= 1e6 ? [small > 0 ? `others, net ${xaMoney(small)}` : `others, a net gain of ${xaMoney(-small)}`] : [])
      .concat(L.gains.map(([k, v]) => `less a gain of ${xaMoney(v)} on ${XA_DTYPE[k] || String(k).toLowerCase()}`));
    put(
      "xa-liq-table",
      `<caption class="visually-hidden">Cash for the derivatives in a repeat of the GFC, ${C.esc(xaDay(f.d))}</caption>` +
        '<thead><tr><th class="text" scope="col">In a repeat of the GFC</th><th scope="col">$bn</th><th scope="col">% of the fund</th><th scope="col"><span class="tipped" tabindex="0" data-tip="The cash on the line over the derivatives\' need: 1 meets it exactly.">Cover</span></th></tr></thead><tbody>' +
        row("The derivatives' cash need", cap(types.join(", ")), -L.need, null, "xa-pin") +
        row("Own cash at call", `call money, bank cash and cash accounts${L.trust > 0.25 * L.cash ? ` (${xaMoney(L.trust)} through a cash trust, taken as at call)` : ""}, less the repo and term deposits`, L.own, L.coverOwn) +
        (L.free > 0 ? row("With government bonds not out on repo", `${xaMoney(L.free)} of the ${xaMoney(L.gov)} held, which rise about ${C.fmt(L.govGain, 0)}% in this repeat; which bonds back the repo is for Fixed Income to confirm`, L.own + L.free, L.coverTwo) : "") +
        (L.repo || L.term ? row(L.free > 0 ? "And counting the repo and term deposits as cash" : "All cash, counting the repo and term deposits", [L.repo ? `${xaMoney(L.repo)} borrowed under repo, ${xaDue(L)}, if it keeps rolling` : "", L.term ? `${xaMoney(L.term)} of term deposits` : ""].filter(Boolean).join("; "), L.cash + L.free, L.free > 0 ? L.coverAll : L.cover) : "") +
        "</tbody>"
    );
  }
  // RiskManager's what-ifs that take 10% to 30% out of liquid assets: those with figures, those whose figures can't be
  // right (volatility more than twice the fund's), those with none, and the fixed amount they take it from.
  function xaOutflows(f) {
    const { s, ser } = f;
    const all = Object.entries(s.refs || {})
      .filter(([k, w]) => /^RMWLI/.test(k) || /outflow/i.test(`${w.name || ""} ${w.long || ""}`))
      .map(([k, w]) => ({ k, ...w, pct: Number((/(\d+)/.exec(k.replace(/^RMWLI-?/, "")) || /(\d+)%/.exec(`${w.name || ""} ${w.long || ""}`) || [])[1]) || null }));
    const has = all.filter((w) => C.isNum(xaFig(w.total, "vol")));
    const wd = has.length ? has[0].date : null;
    const j = wd ? (ser.dates || []).indexOf(wd) : -1;
    const fundVol = wd === s.date ? xaFig(s.total, "vol") : j >= 0 ? xaDaily(ser).vol[j] : null;
    const bad = has.filter((w) => C.isNum(fundVol) && xaFig(w.total, "vol") > 2 * fundVol);
    const ok = has.filter((w) => !bad.includes(w));
    const bases = ok.filter((w) => C.isNum(w.pct) && w.pct > 0 && w.pct < 100 && C.isNum(w.total.pv)).map((w) => w.total.pv / (1 - w.pct / 100));
    const base = bases.length && Math.max(...bases) - Math.min(...bases) <= 0.005 * Math.max(...bases) ? bases.reduce((a, x) => a + x, 0) / bases.length : null;
    const pcts = ok.map((w) => w.pct).filter(C.isNum).sort((a, b) => a - b);
    return { all, ok, bad, none: all.filter((w) => !has.includes(w)), base, fundVol, range: pcts.length ? (pcts.length > 1 ? `${pcts[0]}% to ${pcts[pcts.length - 1]}%` : `${pcts[0]}%`) : "", keys: new Set(bad.map((w) => w.k)) };
  }
  // What-if portfolios: the same positions with the asset mix or currency hedge moved, run at month-ends.
  function xaWhatIfs(f) {
    const { s, ser } = f;
    const wi = Object.entries(s.refs || {}).filter(([k]) => k.startsWith("RMW")).map(([k, v]) => ({ k, ...v }));
    const O = xaOutflows(f);
    const ok = wi.filter((w) => C.isNum(xaFig(w.total, "vol")) && !O.keys.has(w.k));
    const none = wi.filter((w) => !C.isNum(xaFig(w.total, "vol")));
    const clean = (w) => cap((w.long || w.name || w.k).replace(/^Actual portfolio \d+ - /i, "").replace(/weigh$/, "weight"));
    if (!ok.length) {
      put("xa-whatif-lede", C.esc(wi.length ? `RiskManager's run of its what-if portfolios for this date's month-end has no figures.` : "RiskManager runs its what-if portfolios at month-ends, and none is on file for this date."));
      put("xa-whatif-table", "");
      return;
    }
    const wd = ok[0].date;
    const D = xaDaily(ser);
    const j = (ser.dates || []).indexOf(wd);
    const base = wd === s.date ? s.total : null;
    const baseFig = (key) => (base ? xaFig(base, key) : j >= 0 && D[key] ? D[key][j] : null);
    const basePv = base ? base.pv : j >= 0 ? (ser.total.pv || [])[j] : null;
    const order = (w) => {
      const fx = /FX\s*(\d+)%/i.exec(`${w.name || ""} ${w.long || ""}`);
      return fx ? `1-${String(fx[1]).padStart(3, "0")}` : /eq/i.test(w.k) ? `2-${w.k}` : `3-${w.k}`;
    };
    const rows = ok.slice().sort((a, b) => order(a).localeCompare(order(b)));
    const d = (key, w) => C.diff(xaFig(w.total, key), baseFig(key));
    const fx = f.fx;
    const W8 = ser.weekly || {};
    const jw = (ser.refDates || []).indexOf(wd);
    const heldSt = (k) => (base ? xaFig(base, `st:${k}`) : jw >= 0 && W8.st && W8.st[k] ? xaPct(W8.st[k][jw], (W8.pv || [])[jw]) : null);
    const held = { aud: heldSt("audup"), audDn: heldSt("auddn") };
    const cls = (w) => [fx && fx.best && fx.best.ent === w.k ? "xa-best" : "", state.xaFxPick === w.k ? "xa-pick" : ""].filter(Boolean).join(" ");
    const tb = f.refs.tb;
    const tbOn = f.refs.date && f.refs.date !== wd ? `, ${xaShortDay(f.refs.date)}` : "";
    put(
      "xa-whatif-table",
      `<caption class="visually-hidden">What-if portfolios, ${C.esc(xaDay(wd))}</caption><thead><tr><th class="text" scope="col">If</th><th scope="col">Value $bn</th><th scope="col">Volatility %</th><th scope="col">Change pp</th><th scope="col">VaR 99% %<span class="sub">1 month</span></th><th scope="col">Change pp</th>` +
        '<th scope="col">GFC repeated %</th><th scope="col">Change pp</th><th scope="col">AUD up 10% %</th><th scope="col">AUD down 10% %</th>' +
        '<th scope="col"><span class="tipped" tabindex="0" data-tip="Its foreign-currency exposure, % of its value: what a 10% rise in the Australian dollar costs it, over the 9.09% a foreign asset loses then.">Foreign currency %</span></th><th scope="col">Equity beta</th><th scope="col">Duration years</th></tr></thead><tbody>' +
        rows.map((w) => `<tr data-xwi="${C.esc(w.k)}"${cls(w) ? ` class="${cls(w)}"` : ""}><th class="text" scope="row">${C.esc(clean(w))}</th>${num(C.isNum(w.total.pv) ? w.total.pv / 1e9 : null, 2)}${num(xaFig(w.total, "vol"))}${plainSigned(d("vol", w))}${num(xaFig(w.total, "v99"))}${plainSigned(d("v99", w))}${num(xaFig(w.total, "gfc"), 1)}${plainSigned(d("gfc", w))}${plainSigned(xaFig(w.total, "st:audup"), 1)}${plainSigned(xaFig(w.total, "st:auddn"), 1)}${num(xaWhole(xaFig(w.total, "st:audup")), 1)}${num(xaFig(w.total, "beta"))}${num(xaFig(w.total, "dur"))}</tr>`).join("") +
        `</tbody><tfoot><tr class="total"><th class="text" scope="row">As held${fx && !fx.measured ? `<span class="sub">${C.esc(`currency exposure ${xaExpo(fx)}${fx.xIn ? ", read off the curve" : ""}`)}</span>` : ""}</th>${num(C.isNum(basePv) ? basePv / 1e9 : null, 2)}${num(baseFig("vol"))}<td></td>${num(baseFig("v99"))}<td></td>${num(baseFig("gfc"), 1)}<td></td>${plainSigned(held.aud, 1)}${plainSigned(held.audDn, 1)}${num(xaWhole(held.aud), 1)}${num(baseFig("beta"))}${num(baseFig("dur"))}</tr>` +
        (tb && C.isNum(tb.pv)
          ? `<tr class="xa-pin"><th class="text" scope="row">${C.esc(XA_REFN.tb)}${tbOn ? `<span class="sub">${C.esc(`as at ${tbOn.replace(/^, /, "")}`)}</span>` : ""}</th>${num(tb.pv / 1e9, 2)}${num(xaFig(tb, "vol"))}<td></td>${num(xaFig(tb, "v99"))}<td></td>${num(xaFig(tb, "gfc"), 1)}<td></td>${plainSigned(xaFig(tb, "st:audup"), 1)}${plainSigned(xaFig(tb, "st:auddn"), 1)}${num(xaWhole(xaFig(tb, "st:audup")), 1)}${num(xaFig(tb, "beta"))}${num(xaFig(tb, "dur"))}</tr>`
          : "") +
        "</tfoot>"
    );
    const outKeys = new Set(O.ok.map((w) => w.k));
    const pvs = [...new Set(rows.filter((w) => !outKeys.has(w.k)).map((w) => (C.isNum(w.total.pv) ? Math.round(w.total.pv / 1e7) : null)).filter((x) => x !== null))];
    // What the what-ifs on file move, in words.
    const moved = [
      rows.some((w) => /^RMWEQ/.test(w.k)) ? "the equity weight" : "",
      fx ? "the currency exposure" : "",
      rows.some((w) => /DUR$/.test(w.k)) ? "bond duration" : "",
      O.ok.length ? "liquid assets after an outflow" : "",
    ].filter(Boolean);
    const lo = fx && fx.scaled ? Math.min(...fx.pts.map((p) => p.x)) : null;
    put(
      "xa-whatif-lede",
      C.esc(`RiskManager's what-if portfolios of ${xaDay(wd)}${wd !== s.date ? `, its latest month-end run before ${xaDay(s.date)}` : ""}: the positions as held with ${moved.length > 1 ? `${moved.slice(0, -1).join(", ")} or ${moved[moved.length - 1]}` : moved[0] || "the mix"} moved, against the portfolio as held on that date.`) +
        (pvs.length > 1 ? C.esc(" RiskManager runs them on slightly different values, so read the changes rather than the levels.") : "") +
        (fx ? C.esc(" A currency change's tracking error is estimated here from the curve; RiskManager would measure it if it ran these what-ifs against the SAA benchmark.") : "") +
        (fx && fx.scaled
          ? C.esc(` The currency what-ifs are named for RiskManager's setting; measured the same way as the fund, they hold ${C.fmt(lo, 1)}% to ${C.fmt(Math.max(...fx.pts.map((p) => p.x)), 1)}% of their value in foreign currency (Foreign currency %)${fx.measured && C.isNum(fx.x) && lo > fx.x + 1 ? `: even its lowest setting (${Math.min(...fx.pts.map((p) => p.set))}%) holds more than the fund as held (${C.fmt(fx.x, 1)}%), so RiskManager set this ladder on another base` : ""}.`)
          : "") +
        (O.ok.length ? C.esc(` The outflow what-ifs take ${O.range} out of ${O.base ? `a fixed ${xaMoney(O.base)}` : "a fixed amount"}, not the fund on the day${C.isNum(basePv) ? ` (${xaMoney(basePv)})` : ""}.`) : "") +
        (O.bad.length ? C.esc(` ${O.bad.map(clean).join(", ")} ${O.bad.length === 1 ? "is" : "are"} left out: ${O.bad.length === 1 ? "its" : "their"} volatility (${O.bad.map((w) => C.fmt(xaFig(w.total, "vol"), 1)).join(", ")}%) is more than twice the fund's ${C.fmt(O.fundVol, 2)}%, which can't be right.`) : "") +
        (none.length ? C.esc(` ${none.map(clean).join(", ")} ${none.length === 1 ? "has" : "have"} no figures in RiskManager's run, so ${none.length === 1 ? "it is" : "they are"} left out.`) : "")
    );
  }
  function xaFillStress() {
    const table = $("xa-stress-table");
    if (!table || !xaStScale) return;
    const cells = table.querySelectorAll("td.bar-cell[data-xst]");
    if (!cells.length) return;
    const W = cellWidth(cells[0]);
    const sc = xaStScale;
    const px = (x) => 6 + ((x - sc.min) / (sc.max - sc.min || 1)) * (W - 12);
    const z = px(0);
    cells.forEach((td) => {
      const r = xaStRows[Number(td.dataset.xst)];
      if (!r) return;
      const bar = (v, y, h, cls) => (C.isNum(v) ? `<rect class="${cls}" x="${Math.min(px(v), z).toFixed(1)}" y="${y}" width="${Math.max(1.2, Math.abs(px(v) - z)).toFixed(1)}" height="${h}"/>` : "");
      td.innerHTML = `<svg viewBox="0 0 ${W} 20" width="${W}" height="20" aria-hidden="true" focusable="false">${bar(r.p, 3, 9, "xa-sp")}${bar(r.b, 13, 4, "xa-sb")}<line class="zero" x1="${z.toFixed(1)}" x2="${z.toFixed(1)}" y1="1" y2="19"/></svg>`;
    });
    const axis = table.querySelector("td[data-xst-axis]");
    if (axis) axis.innerHTML = axisSvg(sc, W);
  }
  // A repeat of the global financial crisis over time, for the portfolio and both SAA portfolios.
  function xaDrawGfc() {
    const f = state.xaFrame;
    if (!f) return;
    const { ser, d } = f;
    const ds = ser.refDates || [];
    const years = state.xaRange === "all" ? null : Number(state.xaRange);
    const sp = XA.viewSpan(ds, years, d);
    if (!sp) return;
    const cut = (a) => (a || []).slice(sp[0], sp[1] + 1);
    const val = (ent) => {
      const r = ser.refs[ent];
      return r ? cut(r.gfc).map((v, k) => xaPct(v, cut(r.pv)[k])) : [];
    };
    xaLines("xa-gfc", {
      dates: cut(ds),
      chosen: f.refs.date || d,
      fmtv: (v) => `${C.fmt(v, 1)}%`,
      series: [
        { v: val(XA_ENT.saaBench), cls: "line-benchmark", dot: "dot-benchmark", label: "SAA benchmark", name: "SAA benchmark" },
        { v: val(XA_ENT.saaActual), cls: "line-dash", dot: "dot-dash", name: "SAA, our holdings" },
        { v: val(XA_ENT.actual), cls: "line-return", dot: "dot-return", label: "Portfolio", labelCls: "label-return", name: "Portfolio" },
      ],
    });
    put(
      "xa-gfc-legend",
      key(sample("line-return"), "Portfolio") + key(sample("line-dash"), C.esc(XA_REFN.ta)) + key(sample("line-benchmark"), C.esc(XA_REFN.tb)) +
        '<span class="legend-note">A loss is below zero. On the dates the reference portfolios are run; click to choose one.</span>'
    );
  }
  // The currency what-ifs as a curve: volatility at each foreign-currency exposure, the fitted curve through them, the
  // least-volatile exposure and the portfolio as held. Choosing a point marks its what-if in the table beneath.
  let xaFxGeom = null;
  function xaDrawFx() {
    const f = state.xaFrame;
    const plot = $("xa-fx-plot");
    if (!f || !plot) return;
    const F = f.fx;
    if (!F || !F.L) {
      plot.innerHTML = '<p class="xa-empty">RiskManager\'s currency what-ifs are not on file for this date.</p>';
      put("xa-fx-readout", "");
      return;
    }
    const W = Math.max(260, Math.round(plot.clientWidth) || 320);
    const H = chartHeight(W);
    const m = { l: 40, r: 14, t: 16, b: 40 };
    const xs = F.pts.map((p) => p.x);
    const xr = xs.concat(F.xIn ? [F.x] : [], F.tbIn ? [F.tbX] : []);
    const xsc = C.niceScale(Math.min(...xr), Math.max(...xr), 5);
    const x0 = xsc.min;
    const x1 = xsc.max;
    const ys = F.pts.map((p) => p.vol).concat([F.held.vol], F.L.min ? [F.L.min.vol] : []);
    const sc = C.niceScale(Math.min(...ys) - 0.15, Math.max(...ys) + 0.1, 4);
    const px = (x) => m.l + ((x - x0) / (x1 - x0 || 1)) * (W - m.l - m.r);
    const py = (v) => m.t + ((sc.max - v) / (sc.max - sc.min || 1)) * (H - m.t - m.b);
    xaFxGeom = { W, pts: F.pts.map((p) => ({ ent: p.ent, x: px(p.x) })) };
    const parts = [];
    sc.ticks.forEach((tk) => parts.push(`<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${py(tk).toFixed(1)}" y2="${py(tk).toFixed(1)}"/><text class="tick" x="${m.l - 8}" y="${py(tk).toFixed(1)}" dy="0.32em" text-anchor="end">${C.fmt(tk, 1)}</text>`));
    xsc.ticks.forEach((x) => parts.push(`<text class="tick" x="${px(x).toFixed(1)}" y="${H - m.b + 15}" text-anchor="middle">${C.fmt(x, 0)}%</text>`));
    // The curve runs across the what-ifs only, not beyond them.
    const c0 = Math.min(...xs);
    const c1 = Math.max(...xs);
    let d = "";
    for (let x = c0; x <= c1 + 1e-9; x += (c1 - c0) / 60) d += `${d ? "L" : "M"}${px(x).toFixed(1)} ${py(F.L.fit(x)).toFixed(1)}`;
    parts.push(`<path class="xa-fit" d="${d}"/>`);
    F.pts.forEach((p) => parts.push(`<circle class="xa-fx-pt${F.best && F.best.ent === p.ent ? " is-best" : ""}" cx="${px(p.x).toFixed(1)}" cy="${py(p.vol).toFixed(1)}" r="3.2"><title>${C.esc(`RiskManager's ${p.set}% what-if${F.scaled ? `, ${C.fmt(p.x, 1)}% of the fund in foreign currency` : ""}: volatility ${C.fmt(p.vol, 2)}%, VaR 99% ${C.fmt(p.v99, 2)}%, GFC ${C.fmt(p.gfc, 1)}%`)}</title></circle>`));
    if (F.tbIn) {
      const bx = px(F.tbX);
      parts.push(`<path class="xa-saa-mark" d="M${bx.toFixed(1)} ${H - m.b + 1}l-4.5 7h9z"><title>${C.esc(`SAA benchmark: ${C.fmt(F.tbX, 1)}% foreign currency`)}</title></path>`);
    }
    if (F.xIn) {
      const hx = px(F.x);
      const hy = py(F.held.vol);
      parts.push(`<line class="xa-chosen" x1="${hx.toFixed(1)}" x2="${hx.toFixed(1)}" y1="${m.t - 4}" y2="${H - m.b}"/><path class="xa-held" d="M${hx.toFixed(1)} ${(hy - 5).toFixed(1)}l5 5l-5 5l-5 -5z"><title>${C.esc(`As held: volatility ${C.fmt(F.held.vol, 2)}%, ${xaExpo(F)} foreign currency${F.measured ? ", measured" : ", read off the curve"}`)}</title></path>`);
      parts.push(`<text class="end-label label-return" x="${(hx + 8).toFixed(1)}" y="${(hy - 8).toFixed(1)}">As held, ${C.esc(xaExpo(F))}</text>`);
    }
    parts.push(`<text class="tick" x="${(m.l + (W - m.r)) / 2}" y="${H - 2}" text-anchor="middle">${F.scaled ? "Foreign currency, % of the fund" : "Foreign-currency exposure, the what-ifs' setting"}</text>`);
    plot.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true" focusable="false">${parts.join("")}</svg>`;
    put(
      "xa-fx-legend",
      key(ICON('<circle class="xa-fx-pt" cx="7" cy="6" r="3.2"/>'), "A what-if, at its exposure") + key(ICON('<circle class="xa-fx-pt is-best" cx="7" cy="6" r="3.2"/>'), "The one nearest the least volatility") +
        key(sample("xa-fit"), "Curve through them") + key(ICON('<path class="xa-held" d="M7 1l5 5l-5 5l-5 -5z"/>'), "As held") +
        (F.tbIn ? key(ICON('<path class="xa-saa-mark" d="M7 3l-4.5 7h9z"/>'), "SAA benchmark's exposure") : "") +
        `<span class="legend-note">${C.esc(`${F.scaled ? "Each what-if, the fund as held and the SAA benchmark sit at their foreign-currency exposure, measured from what a 10% rise in the Australian dollar costs each (9.09% of the exposure)." : "The what-ifs sit at their own settings, and the fund as held is read off the curve, not measured."} Variance is a parabola in the exposure when only the hedge moves, so a curve is fitted through the what-ifs${F.pts.length <= 3 ? " (three points fix it)" : F.L.worst < 0.005 ? "; it passes through every one" : `, within ${C.fmt(F.L.worst, 2)}pp of each`}.${
          F.measured && C.isNum(F.x)
            ? Math.abs(F.L.fit(F.x) - F.held.vol) < 0.005
              ? " It also passes through the fund as held, measured on its own, which checks the curve."
              : ` It passes within ${C.fmt(Math.abs(F.L.fit(F.x) - F.held.vol), 2)}pp of the fund as held, measured on its own, which checks the curve.`
            : ""
        } Choose a point to mark its what-if in the table.`)}</span>`
    );
    const pick = F.pts.find((pt) => pt.ent === state.xaFxPick);
    put(
      "xa-fx-readout",
      C.esc(
        pick
          ? `The ${pick.set}% what-if${F.scaled ? `, ${C.fmt(pick.x, 1)}% of the fund` : ""}: volatility ${C.fmt(pick.vol, 2)}%, VaR 99% ${C.fmt(pick.v99, 2)}%, GFC ${C.fmt(pick.gfc, 1)}%${C.isNum(pick.aud) ? `, AUD up 10% ${C.signed(pick.aud, 1)}%` : ""}; as held ${C.fmt(F.held.vol, 2)}% at ${xaExpo(F)}.`
          : `${xaDay(F.date)}: least volatility ${C.fmt(F.L.min ? F.L.min.vol : null, 2)}% near ${xaRound(F.L.min ? F.L.min.x : null)}%; as held ${C.fmt(F.held.vol, 2)}% at ${xaExpo(F)} foreign currency${C.isNum(F.held.aud) ? ` (AUD up 10% ${C.signed(F.held.aud, 1)}%)` : ""}` +
            (F.tbIn ? `; SAA benchmark ${C.fmt(F.tbX, 1)}%` : "") +
            (C.isNum(F.fxVol) ? `; currency volatility ${C.fmt(F.fxVol, 1)}% a year.` : ".")
      )
    );
  }

  /* Interest rates, credit spreads and inflation */
  function xaRates(f) {
    const { s, refs } = f;
    const t = s.total;
    const dur = xaFig(t, "dur");
    const cvd = C.isNum(t.cv01) ? (-t.cv01 * 1e4) / t.pv : null;
    const rup = xaFig(t, "st:rup");
    const rdn = xaFig(t, "st:rdn");
    const yrs = (n, k) => (C.isNum(n[k]) && t.pv ? (-n[k] * 1e4) / t.pv : null);
    // A class carries rate risk worth a row at 0.005 years of the fund's duration or spread duration, or $50,000 a
    // basis point of inflation; its own duration only where it holds half a per cent of the fund or more.
    const cls = (s.tree || []).filter((n) => n.kind === "cls" && (Math.abs(yrs(n, "dv01") || 0) >= 0.005 || Math.abs(yrs(n, "cv01") || 0) >= 0.005 || Math.abs(n.idv01 || 0) >= 5e4));
    cls.sort((a, b) => (a.dv01 || 0) - (b.dv01 || 0));
    const own = (n) => (C.isNum(n.dv01) && n.pv && Math.abs(n.pv / t.pv) >= 0.005 ? (-n.dv01 * 1e4) / n.pv : null);
    const by = cls.map((n) => ({ n, y: yrs(n, "dv01") })).filter((x) => C.isNum(x.y)).sort((a, b) => b.y - a.y);
    const lede = [];
    const da = xaFig(refs.actual, "dur");
    const db = xaFig(refs.tb, "dur");
    if (C.isNum(da) && C.isNum(db)) lede.push(`${refs.own ? "The fund's duration is" : `On ${xaDay(refs.date)}, the fund's duration was`} ${xaShow("dur", da)} against ${xaShow("dur", db)} for the SAA benchmark.`);
    if (C.isNum(dur) && by.length) {
      const [a, b, ...rest] = by;
      const restY = rest.reduce((x, r) => x + r.y, 0);
      lede.push(
        `${refs.own ? (a.y > 0.5 * dur ? "Most of it is" : "The largest part is") : `On ${xaDay(s.date)} it is ${xaShow("dur", dur)}: ${a.y > 0.5 * dur ? "most of it" : "the largest part"}`} ${a.n.n} as RiskManager models it (${xaShow("dur", a.y)}, its own duration ${xaShow("dur", own(a.n), 1)})` +
          (b ? `, then ${b.n.n} (${xaShow("dur", b.y)})` : "") + (rest.length ? `; the rest ${xaShow("dur", restY)}` : "") + "."
      );
    }
    if (C.isNum(rup) && C.isNum(rdn)) {
      const asym = cls.map((n) => ({ n: n.n, a: (xaPct((n.st || {}).rdn, t.pv) || 0) + (xaPct((n.st || {}).rup, t.pv) || 0) })).sort((x, y) => Math.abs(y.a) - Math.abs(x.a))[0];
      lede.push(
        `A 1 percentage point rise in rates would ${rup < 0 ? "cost" : "add"} ${C.fmt(Math.abs(rup), 1)}% and a 1 point fall would ${rdn < 0 ? "cost" : "add"} ${C.fmt(Math.abs(rdn), 1)}%` +
          (Math.abs(rup + rdn) >= 0.2 && asym ? `: not symmetric, mostly because of ${asym.n}, whose model is not linear in rates.` : ".")
      );
    }
    if (C.isNum(cvd)) {
      const pc2 = (s.tree || []).find((n) => n.kind === "cls" && /private credit/i.test(n.n));
      const pcVar = pc2 && pc2.t99 && C.isNum(pc2.t99.credit) ? xaPct(pc2.t99.credit, t.pv) : null;
      lede.push(`Credit spread duration is ${xaShow("dur", cvd)}, from bonds' spreads${C.isNum(pcVar) && pcVar > 0.1 ? `; ${pc2.n}'s modelled credit risk sits in its value at risk instead (${C.fmt(pcVar, 2)}% of the fund at 99%)` : ""}.`);
    }
    if (C.isNum(t.idv01)) {
      const ti = cls.filter((n) => C.isNum(n.idv01)).sort((a, b) => Math.abs(b.idv01) - Math.abs(a.idv01))[0];
      lede.push(`A 1 basis point rise in inflation would ${t.idv01 >= 0 ? "add" : "cost"} ${xaMoney(Math.abs(t.idv01))}${ti && Math.abs(ti.idv01) >= 0.4 * Math.abs(t.idv01) ? `, ${xaMoney(Math.abs(ti.idv01))} of it from ${ti.n}` : ""}.`);
    }
    put("xa-rates-lede", C.esc(lede.join(" ")));
    const refCls = (r) => new Map(((r && r.cls) || []).map((x) => [x.n, x]));
    const taC = refCls(s.refs && s.refs[XA_ENT.saaActual]);
    const tbC = refCls(s.refs && s.refs[XA_ENT.saaBench]);
    const refY = (map, n, pv) => {
      const r = map.get(n);
      return r && C.isNum(r.dv01) && pv ? (-r.dv01 * 1e4) / pv : null;
    };
    const taPv = refs.ta && refs.ta.pv;
    const tbPv = refs.tb && refs.tb.pv;
    const asAt = refs.date && !refs.own ? `<span class="sub">${C.esc(`as at ${xaShortDay(refs.date)}`)}</span>` : "";
    put(
      "xa-rates-table",
      '<caption class="visually-hidden">Rate, spread and inflation sensitivity by asset class</caption><thead><tr><th class="text" scope="col">Asset class</th>' +
        '<th scope="col">Duration years<span class="sub">of the fund</span></th>' +
        `<th scope="col"><span class="tipped" tabindex="0" data-tip="${C.esc(xaRefTip("ta"))}">${C.esc(XA_REFN.ta)}</span><span class="sub">years</span>${asAt}</th><th scope="col"><span class="tipped" tabindex="0" data-tip="${C.esc(xaRefTip("tb"))}">${C.esc(XA_REFN.tb)}</span><span class="sub">years</span>${asAt}</th>` +
        '<th scope="col">Own duration years</th><th scope="col">Spread duration years<span class="sub">of the fund</span></th>' +
        '<th scope="col">Inflation $m<span class="sub">per basis point</span></th><th scope="col">Rates +1pp %<span class="sub">of the fund</span></th><th scope="col">Rates −1pp %<span class="sub">of the fund</span></th><th scope="col">Spreads +1pp %<span class="sub">of the fund</span></th></tr></thead><tbody>' +
        cls.map((n) => `<tr><th class="text" scope="row"><button type="button" class="link-button" data-xgo="cls" data-xat="${C.esc(n.id)}" data-xmeasure="dur">${C.esc(n.n)}</button></th>${num(yrs(n, "dv01"))}${num(refY(taC, n.n, taPv))}${num(refY(tbC, n.n, tbPv))}${num(own(n))}${num(yrs(n, "cv01"))}` +
          `${num(C.isNum(n.idv01) ? n.idv01 / 1e6 : null, 2)}${plainSigned(xaPct(n.st && n.st.rup, t.pv))}${plainSigned(xaPct(n.st && n.st.rdn, t.pv))}${plainSigned(xaPct(n.st && n.st.cup, t.pv))}</tr>`).join("") +
        `</tbody><tfoot><tr class="total"><th class="text" scope="row">The fund</th>${num(dur)}${num(xaFig(refs.ta, "dur"))}${num(xaFig(refs.tb, "dur"))}<td></td>${num(cvd)}${num(C.isNum(t.idv01) ? t.idv01 / 1e6 : null, 2)}${plainSigned(rup)}${plainSigned(rdn)}${plainSigned(xaFig(t, "st:cup"))}</tr></tfoot>`
    );
    // The key rates, each term a button that opens which asset classes carry it.
    const kr = t.kr || {};
    const terms = (XS.keyRates || []).filter((k) => C.isNum(kr[k]));
    if (state.xaKr && !terms.includes(state.xaKr)) state.xaKr = null;
    put(
      "xa-kr-terms",
      terms.length
        ? `<span class="xa-kr-label" id="xa-kr-label">Open a term</span><span class="segmented" role="group" aria-labelledby="xa-kr-label">${terms.map((k) => `<button type="button" data-xkr="${k}" aria-pressed="${state.xaKr === k}">${C.esc(k)}</button>`).join("")}</span>`
        : ""
    );
    if (state.xaKr) {
      const k = state.xaKr;
      const rows = (s.tree || []).filter((n) => n.kind === "cls" && n.kr && C.isNum(n.kr[k]) && Math.abs(n.kr[k]) >= 1e3).sort((a, b) => Math.abs(b.kr[k]) - Math.abs(a.kr[k]));
      put(
        "xa-kr-table",
        `<caption class="visually-hidden">${C.esc(`Which asset classes carry the ${k} key rate`)}</caption><thead><tr><th class="text" scope="col">Asset class</th><th scope="col">$m per basis point<span class="sub">${C.esc(`at ${k}`)}</span></th><th scope="col">Share %</th></tr></thead><tbody>` +
          rows.map((n) => `<tr><th class="text" scope="row"><button type="button" class="link-button" data-xgo="cls" data-xat="${C.esc(n.id)}" data-xmeasure="dur">${C.esc(n.n)}</button></th>${num(n.kr[k] / 1e6, 3)}${num(kr[k] ? (n.kr[k] / kr[k]) * 100 : null, 0)}</tr>`).join("") +
          `</tbody><tfoot><tr class="total"><th class="text" scope="row">The fund</th>${num(kr[k] / 1e6, 3)}${num(100, 0)}</tr></tfoot>`
      );
      put("xa-kr-lede", C.esc(`At ${k}, a 1 basis point rise in rates would ${kr[k] < 0 ? "cost" : "add"} ${xaMoney(Math.abs(kr[k]))}; the classes below carry it. Choose a class to see its duration by strategy, manager and security.`));
    } else {
      put("xa-kr-table", "");
      put("xa-kr-lede", "");
    }
    put(
      "xa-rates-legend",
      key(ICON('<rect class="xa-sp" x="0" y="1" width="14" height="10"/>'), "Portfolio") + key(ICON('<rect class="xa-sb" x="0" y="3" width="14" height="7"/>'), C.esc(XA_REFN.tb)) +
        '<span class="legend-note">A bar below zero is a loss when rates at that term rise by 1 basis point. Choose a bar or a term to see which asset classes carry it.</span>'
    );
    put(
      "xa-rates-notes",
      "<p><b>Duration</b> is the fund's basis-point value as years: its loss for a 1 basis point parallel rise in rates, over its value. The terms are RiskManager's key rates, each moved alone, so they need not add up to the parallel figure. <b>Spread duration</b> does the same for bonds' credit spreads. " +
        "Unlisted infrastructure carries duration as RiskManager models its cash flows; unlisted property is modelled without it, through its own property risk.</p>"
    );
  }
  function xaDrawRates() {
    const f = state.xaFrame;
    const plot = $("xa-kr-plot");
    if (!f || !plot) return;
    const kr = f.s.total.kr || {};
    const krb = (f.refs.tb && f.refs.tb.kr) || {};
    const keys = (XS.keyRates || []).filter((k) => C.isNum(kr[k]) || C.isNum(krb[k]));
    if (!keys.length) {
      plot.innerHTML = '<p class="xa-empty">No key rate figures on file for this date.</p>';
      return;
    }
    const W = Math.max(280, Math.round(plot.clientWidth) || 320);
    const H = 170;
    const m = { l: 44, r: 10, t: 10, b: 24 };
    const vals = keys.flatMap((k) => [kr[k], krb[k]]).filter(C.isNum).map((v) => v / 1e6);
    const sc = C.niceScale(Math.min(0, ...vals), Math.max(0, ...vals), 4);
    const slot = (W - m.l - m.r) / keys.length;
    const py = (v) => m.t + ((sc.max - v) / (sc.max - sc.min || 1)) * (H - m.t - m.b);
    const parts = sc.ticks.map((tk) => `<text x="${m.l - 8}" y="${py(tk).toFixed(1)}" dy="0.32em" text-anchor="end">${C.fmt(tk, tickDpOf(sc))}</text>`);
    parts.push(`<line class="zero" x1="${m.l}" x2="${W - m.r}" y1="${py(0).toFixed(1)}" y2="${py(0).toFixed(1)}"/>`);
    keys.forEach((k, j) => {
      const x = m.l + j * slot;
      const bw = Math.max(3, Math.min(16, slot * 0.32));
      const on = state.xaKr === k;
      if (on) parts.push(`<rect class="xa-kr-on" x="${(x + 1).toFixed(1)}" y="${m.t}" width="${(slot - 2).toFixed(1)}" height="${H - m.t - m.b}"/>`);
      const bar = (v, dx, cls, who) => (C.isNum(v) ? `<rect class="${cls}" x="${(x + dx).toFixed(1)}" y="${Math.min(py(v / 1e6), py(0)).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, Math.abs(py(v / 1e6) - py(0))).toFixed(1)}"><title>${C.esc(`${k}: ${who} ${xaMoney(v)} per basis point`)}</title></rect>` : "");
      parts.push(`<g class="xa-kr-slot" data-xkr="${k}"><rect class="xa-kr-hit" x="${x.toFixed(1)}" y="0" width="${slot.toFixed(1)}" height="${H}"/>${bar(kr[k], slot / 2 - bw - 1, "xa-sp", "portfolio")}${bar(krb[k], slot / 2 + 1, "xa-sb", `the ${XA_REFN.tb}`)}</g>`);
      parts.push(`<text x="${(x + slot / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle">${C.esc(k)}</text>`);
    });
    plot.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true" focusable="false">${parts.join("")}</svg>`;
  }
  const tickDpOf = (sc) => [0, 1, 2, 3].find((dp) => sc.ticks.every((t) => Math.abs(Number(t.toFixed(dp)) - t) < 1e-9)) ?? 3;

  /* Ties and sources */
  const XA_STATUS = { ok: "Ties", fixed: "Rebuilt", warn: "Check" };
  function xaTies(f) {
    const { s, d, limit } = f;
    const checks = (s.checks || []).slice();
    // RiskManager's value against the official value of FCIM and VIF together at a month-end: the Vault's opening value
    // of the month after, which is the month-end's closing value.
    const k = IDX.has(d.slice(0, 7)) ? IDX.get(d.slice(0, 7)) + 1 : null;
    const official = k !== null && k <= L ? C.at(basis().total.bmv, k) : null;
    if (xaMonthEnd(f.ser, d) && C.isNum(official) && C.isNum(s.total.pv)) {
      const gap = ((s.total.pv - official) / official) * 100;
      checks.push({ date: d, what: "RiskManager's value against the official value of FCIM and VIF", a: s.total.pv, b: official, unit: "$m", gap, status: Math.abs(gap) < 1 ? "ok" : "warn",
        note: `The official figure is the Data Vault's value at the month-end (its opening value for ${C.longMonth(months[k])}${isProv(k) ? ", provisional" : ""}). RiskManager values the positions on its own run, so a gap of a few tenths of a per cent is usual.` });
    }
    const bare = (c) => !C.isNum(c.a) && !C.isNum(c.b);
    const fmtv = (c, v) => (bare(c) ? '<span class="muted">–</span>' : !C.isNum(v) ? NA : /^\$m/.test(c.unit || "$m") ? C.esc(C.fmt(v / 1e6, 0)) : C.esc(C.fmt(v, 2)));
    const unit = (c) => (bare(c) ? "" : ({ "$m": "$m", "$m a year": "$m a year", years: "years", "%": "%" })[c.unit] || "");
    const keys = new RegExp(`\\b(${Object.keys(XA_ST).join("|")})\\b`, "g");
    const named = (t) => xaWords(t).replace(/\(([a-z0-9, ]+)(…)?\)/g, (all, list, more) => (/^[a-z0-9]+(, [a-z0-9]+)*$/.test(list) ? `(${list.replace(keys, (k) => xaStWord(k))}${more || ""})` : all));
    // A plausibility check from the positions: an asset (not a derivative) can't lose more than its value.
    if (f.pos) {
      const over = XA.posBySec(f.pos)
        .filter((r) => !XA.isDerivative(r) && (r.pv || 0) >= 1e6 && r.st && C.isNum(r.st.gfc) && r.st.gfc < -(r.pv || 0))
        .sort((x, y) => x.st.gfc / x.pv - y.st.gfc / y.pv);
      checks.push({
        what: `Positions losing more than their value in a repeat of the GFC: ${over.length ? over.length : "none"}`, date: s.date, a: null, b: null, status: over.length ? "warn" : "ok",
        note: over.length ? `${over.slice(0, 4).map((r) => `${xaTitle(r.n)} ${C.fmt((r.st.gfc / r.pv) * 100, 0)}% on ${xaMoney(r.pv)}`).join("; ")}${over.length > 4 ? `, and ${over.length - 4} more` : ""}: a fund interest can't lose more than its value, so these are for RiskManager's owner.` : "",
      });
    }
    const rows = checks.map((c) =>
      `<tr><th class="text wrap" scope="row">${C.esc(xaWords(c.what))}${c.note ? `<span class="sub">${C.esc(named(c.note))}</span>` : ""}</th><td>${C.esc(xaDay(c.date))}</td>` +
      `<td>${fmtv(c, c.a)}</td><td>${fmtv(c, c.b)}</td><td class="text">${C.esc(unit(c))}</td>` +
      `${C.isNum(c.gap) ? `<td${c.status === "warn" ? ' class="xa-off"' : ""}>${C.esc(`${C.signed(c.gap, 2)}${c.unit === "years" ? " years" : c.unit === "pp" ? "pp" : "%"}`)}</td>` : '<td class="muted">–</td>'}` +
      `<td class="text xa-st xa-st-${c.status || "ok"}">${C.esc(XA_STATUS[c.status || "ok"])}</td></tr>`);
    put(
      "xa-ties-table",
      `<caption class="visually-hidden">How the figures tie</caption><thead><tr><th class="text" scope="col">Check</th><th scope="col">Date</th><th scope="col">Figure</th><th scope="col">Against</th><th class="text" scope="col">Unit</th><th scope="col">Gap</th><th class="text" scope="col">Status</th></tr></thead>` +
        `<tbody>${rows.join("")}</tbody>`
    );
    const n = (st) => checks.filter((c) => (c.status || "ok") === st).length;
    const bits = [];
    const rebuilt = checks.filter((c) => c.status === "fixed" && /total row/.test(c.what)).length;
    if (rebuilt) bits.push(`${rebuilt} ${rebuilt === 1 ? "part" : "parts"} of RiskManager's total row ${rebuilt === 1 ? "was" : "were"} rebuilt from its asset classes`);
    if (checks.some((c) => c.status === "fixed" && /^Correlations/.test(c.what))) bits.push("the Tracking Error dashboard's correlation labels were put right");
    if (n("warn")) bits.push(`${n("warn")} ${n("warn") === 1 ? "check needs" : "checks need"} attention`);
    put(
      "xa-ties-lede",
      C.esc(`On ${xaDay(s.date)}, ${bits.length ? `${bits.length > 1 ? `${bits.slice(0, -1).join(", ")} and ${bits[bits.length - 1]}` : bits[0]}; the rest tie` : "every check ties"}. The positions add up to RiskManager's own totals, the duration agrees with the rate shocks, the asset classes' contributions add up to the Tracking Error dashboard's total, and at a month-end RiskManager's value is set against the official value of FCIM and VIF.`)
    );
    const rep = XS.repaired || [];
    put(
      "xa-ties-notes",
      `<p><b>RiskManager</b>: the Data Vault's RISK_MANAGER_CONTRIBUTION_VDM. The primary portfolio is ${C.esc(XA_ENT.actual)}, every business day from ${C.esc(xaDay(XS.from))}, position by position on the dates in the list above; the reference portfolios ${C.esc([XA_ENT.saaActual, XA_ENT.saaBench, XA_ENT.saaTilt, XA_ENT.raw].join(", "))} on Wednesdays and month-ends; the what-if portfolios at month-ends. ` +
        `<b>Tracking Error dashboard</b>: its Power BI model, read with the same Windows sign-in${XS.teTo ? `, to ${C.esc(xaDay(XS.teTo))}` : ""}. Amounts are in Australian dollars. The refresh keeps the extracts in data/raw/exante and writes the dates to data/exante.</p>` +
        (rep.length ? `<p><b>Rebuilt totals.</b> ${C.esc(`RiskManager's total row disagreed with its own asset classes on ${rep.length} days of the daily history, between ${xaDay(rep[0])} and ${xaDay(rep[rep.length - 1])}: a duration near zero, and scenario results shifted one place along. The asset classes' sums, which tie to the positions, are used throughout; the source fault is for RiskManager's owner.`)}</p>` : "") +
        ((XS.dropped || []).length ? `<p><b>Left out of the charts.</b> ${C.esc(`${XS.dropped.map((x) => `${xaDay(x.date)} (${x.why})`).join("; ")}: RiskManager's figures on these days cannot be right, so the daily history starts after them.`)}</p>` : "") +
        (xaModelWords(f, true) ? `<p><b>Model notes.</b> ${C.esc(xaModelWords(f, true))} ${C.esc("A total return swap's exposure here is its index leg, which RiskManager nets against its funding leg; the Tracking Error dashboard's correlation labels are put right as described above. Both are for their owners.")}</p>` : "") +
        (() => {
          const L = xaLiqFacts(f);
          return L && L.need < 0
            ? `<p><b>Liquidity.</b> ${C.esc(`The cash set against the derivatives' needs in a repeat of the GFC is the fund's own cash at call, ${xaMoney(L.own)} on ${xaDay(f.d)}: the call money, bank cash and cash accounts RiskManager holds across the classes, less ${L.repo ? `${xaMoney(L.repo)} the bond portfolios have borrowed under repo (RiskManager's "Securities lending", straight repos ${xaDue(L)})` : "any repo borrowing"}${L.term ? ` and ${xaMoney(L.term)} of term deposits` : ""}. Cash held through a cash trust is taken as at call; its owner to confirm. The second line is the government, semi-government and supranational bonds, known by their issuers' names (${xaMoney(L.gov)}), less the repo, which is taken as backed by them; Fixed Income to confirm which are pledged.`)}</p>`
            : "";
        })()
    );
  }

  // Bars, charts and sparklines are drawn once their cells have a width.
  function drawExante() {
    if (!XS || !state.xaFrame) return;
    xaDrawTs();
    xaFillSteps();
    xaFillWhere();
    xaFillTe();
    xaDrawSparks();
    xaFillStress();
    xaDrawGfc();
    xaDrawFx();
    xaDrawRates();
  }
  // Opens a row in "Where the risk comes from" and takes the reader there, leaving a way back. A jump that names no
  // measure clears a filter to one kind of risk, so nothing stays filtered out of sight.
  function xaJump(lens, at, from, measure) {
    const where = jumpFrom(from);
    state.xaLens = lens;
    state.xaAt = at || null;
    state.xaAll = false;
    state.xaFind = "";
    state.xaSecFrom = null;
    state.xaFromActive = from && from.dataset && from.dataset.xfromActive ? at : null;
    if ($("xa-find")) $("xa-find").value = "";
    if (measure) {
      if (measure.startsWith("st:")) {
        state.xaMeasure = "st";
        state.xaStress = measure.slice(3);
      } else state.xaMeasure = measure;
    } else if (xaIsType(state.xaMeasure)) state.xaMeasure = "vol";
    renderAll();
    jumpTo(where);
    const el = $("xa-where");
    const still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (el) el.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  }
  // Takes the reader to a section of the tab, leaving a way back.
  function xaGoTo(id, from) {
    const el = $(id);
    if (!el) return;
    const where = jumpFrom(from);
    jumpTo(where);
    const still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
    const h = el.querySelector("h2");
    if (h) {
      h.setAttribute("tabindex", "-1");
      h.focus({ preventScroll: true });
    }
  }
  function bindExante() {
    const panel = $("panel-exante");
    $("xa-date-select").addEventListener("change", (e) => xaChoose(e.target.value));
    $("xa-cmp-select").addEventListener("change", (e) => {
      state.xaCmp = e.target.value || null;
      renderAll();
    });
    segmented($("xa-lb"), "data-lb", (v) => {
      state.xaLb = v;
      renderAll();
      settle();
    });
    segmented($("xa-range"), "data-xrange", (v) => {
      state.xaRange = v;
      renderAll();
    });
    segmented($("xa-abs-measure"), "data-xm", (v) => {
      state.xaAbs = v;
      renderCharts();
    });
    segmented($("xa-bridge-measure"), "data-xb", (v) => {
      state.xaBridge = v;
      renderAll();
    });
    segmented($("xa-lens"), "data-xlens", (v) => {
      state.xaLens = v;
      state.xaAt = null;
      state.xaAll = false;
      state.xaSecFrom = null;
      state.xaFromActive = null;
      renderAll();
    });
    segmented($("xa-measure"), "data-xmeas", (v) => {
      state.xaMeasure = v;
      renderAll();
    });
    segmented($("xa-types-var"), "data-xt", (v) => {
      state.xaTypes = v;
      renderAll();
    });
    $("xa-stress-select").addEventListener("change", (e) => {
      state.xaStress = e.target.value;
      renderAll();
    });
    let typing = 0;
    $("xa-find").addEventListener("input", (e) => {
      clearTimeout(typing);
      typing = setTimeout(() => {
        state.xaFind = e.target.value;
        state.xaAll = false;
        renderAll();
      }, 180);
    });
    panel.addEventListener("click", (e) => {
      const slot = e.target.closest && e.target.closest("g.xa-kr-slot");
      if (slot && panel.contains(slot)) {
        state.xaKr = state.xaKr === slot.dataset.xkr ? null : slot.dataset.xkr;
        renderAll();
        return;
      }
      const b = e.target.closest("button");
      if (!b || !panel.contains(b)) return;
      if (b.dataset.xgo) {
        xaJump(b.dataset.xgo, b.dataset.xat, b, b.dataset.xmeasure);
      } else if (b.dataset.xat !== undefined && b.closest("#xa-where")) {
        const to = b.dataset.xat || null;
        // A security opened from a row remembers where it was opened from, for its crumbs.
        if (to && to.startsWith("S:")) state.xaSecFrom = b.dataset.xfrom !== undefined ? b.dataset.xfrom || null : state.xaSecFrom;
        else state.xaSecFrom = null;
        state.xaAt = to;
        state.xaAll = false;
        state.xaFind = "";
        $("xa-find").value = "";
        renderAll();
        const t = $("xa-crumbs");
        if (t) t.scrollIntoView({ block: "nearest" });
      } else if (b.dataset.xclear) {
        state.xaMeasure = state.xaMeasure.startsWith("t99:") ? "v99" : "vol";
        renderAll();
      } else if (b.dataset.xall) {
        state.xaAll = true;
        renderAll();
      } else if (b.dataset.xstall) {
        state.xaStAll = !state.xaStAll;
        renderAll();
      } else if (b.dataset.xstress) {
        xaJump("cls", null, b, `st:${b.dataset.xstress}`);
      } else if (b.dataset.xtype) {
        if (b.dataset.xcls) xaJump("cls", b.dataset.xcls, b, `t${state.xaTypes}:${b.dataset.xtype}`);
        else xaJump("sec", null, b, `t${state.xaTypes}:${b.dataset.xtype}`);
      } else if (b.dataset.xteam) {
        const n = b.dataset.xteam;
        if (state.xaTeamOpen.has(n)) state.xaTeamOpen.delete(n);
        else state.xaTeamOpen.add(n);
        renderAll();
      } else if (b.dataset.xstepSort) {
        state.xaBridgeSort = state.xaBridgeSort === b.dataset.xstepSort ? null : b.dataset.xstepSort;
        renderAll();
      } else if (b.dataset.xkr) {
        state.xaKr = state.xaKr === b.dataset.xkr ? null : b.dataset.xkr;
        renderAll();
      } else if (b.dataset.xsec) {
        xaGoTo(b.dataset.xsec, b);
      } else if (b.dataset.xtab) {
        showTab(b.dataset.xtab);
        window.scrollTo(0, 0);
      }
    });
    $("xa-fx-plot").addEventListener("click", (e) => {
      const svg = $("xa-fx-plot").querySelector("svg");
      if (!svg || !xaFxGeom) return;
      const r = svg.getBoundingClientRect();
      const x = ((e.clientX - r.left) / (r.width || 1)) * xaFxGeom.W;
      const p = xaFxGeom.pts.slice().sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
      if (!p) return;
      state.xaFxPick = p.ent;
      renderAll();
      const row = document.querySelector(`#xa-whatif-table tr[data-xwi="${p.ent}"]`);
      const still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (row) row.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "center" });
    });
    ["xa-abs", "xa-te", "xa-mix", "xa-gfc"].forEach((id) => {
      const plot = $(`${id}-plot`);
      const fig = $(`${id}-chart`);
      if (!plot || !fig) return;
      plot.addEventListener("pointermove", (e) => {
        const ch = xaCh[id];
        if (!ch) return;
        const j = xaIndexAt(ch, plot, e);
        if (j !== ch.hover) {
          ch.hover = j;
          xaPaint(id);
        }
      });
      plot.addEventListener("pointerleave", () => {
        const ch = xaCh[id];
        if (ch && ch.hover != null) {
          ch.hover = null;
          xaPaint(id);
        }
      });
      plot.addEventListener("click", (e) => {
        const ch = xaCh[id];
        // The day the readout shows is the one opened: a click's whole-pixel position can fall a day or two away from
        // the pointer's on a scaled screen.
        const j = ch && ch.hover != null && e.pointerType !== "touch" ? ch.hover : xaIndexAt(ch, plot, e);
        if (j == null) return;
        xaPick(ch, j);
      });
      fig.addEventListener("keydown", (e) => {
        if (e.altKey || e.ctrlKey || e.metaKey || onControl(e)) return;
        const k = XA_DATES.indexOf(xaDate());
        const to = { ArrowLeft: k - 1, ArrowRight: k + 1, Home: 0, End: XA_DATES.length - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        const d = XA_DATES[Math.max(0, Math.min(XA_DATES.length - 1, to))];
        xaChoose(d);
        $("chart-live").textContent = `${xaDay(d)} chosen`;
      });
    });
  }

  /* ---------- Insights, fees and the asset mix ---------- */

  // The last whole month to i: an official month or a complete provisional one, so every tab follows the chosen
  // month. A month with only some of its days reads the month before until the rest are in.
  function officialAt(i) {
    let e = Math.min(i, L);
    while (e > 0 && provOf(e) && !provOf(e).complete) e--;
    return e;
  }
  // Over a part month, a brief note that this part of the page reads the latest whole month.
  function officialNote(id, e, what) {
    const on = !!provOf(state.i) && e !== state.i;
    $(id).hidden = !on;
    put(
      id,
      on
        ? `<p><span class="prov-label">${hatchBox("bar-return")}Provisional</span>${C.esc(
            `${C.longMonth(months[state.i])} has only part of the month so far, so ${what} ${C.longMonth(months[e])}, the latest whole month${isProv(e) ? " (provisional)" : ""}.`
          )}</p>`
        : ""
    );
  }
  // "October 2026", or "3 December 2026" for a month with only part of its days so far.
  const upTo = (i) => {
    const p = provOf(i);
    return p && !p.complete ? C.dateLabel(p.asof) : C.longMonth(months[i]);
  };
  // "official to Oct 2026" or "provisional to Nov 2026", for a heading that reads month e.
  const toWord = (e) => `${isProv(e) ? "provisional" : "official"} to ${C.monthLabel(months[e])}`;
  const TAB_NAME = { overview: "Overview", insights: "Insights", returns: "Returns", risk: "Risk ex-post", exante: "Risk ex-ante", fees: "Fees", managers: "Managers", portfolio: "Portfolio" };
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
    if (d.split) facts.push(`${C.money(d.split.fees)} of it fees saved, ${C.money(d.split.alpha)} the managers' shortfall before fees`);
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
      (TABS.includes(d.tab) ? `<p class="see">${tabLink(d.tab, `See the evidence on the ${TAB_NAME[d.tab]} tab`)}${mgrSee(d)}</p>` : "") +
      "</div></article>"
    );
  }
  // A decision about the managers in an asset class also leads to them, on the Managers tab narrowed to that class.
  function mgrSee(d) {
    const k = (d.classes || [])[0];
    if (!/^(managers|review)/.test(d.theme || d.key || "") || !k || !MGR_MODEL || !MGR_MODEL.byKey.has(k) || !TABS.includes("managers")) return "";
    const name = MGR_MODEL.byKey.get(k).name;
    return `, and the managers in ${drillLink("managers:mgr-league", C.esc(inLine(name)), { set: `mgrScope=${k}&mgrWin=3y`, cls: "", tip: `The managers in ${name}, over 3 years, on the Managers tab.` })} on the Managers tab`;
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
    const restOn = `${IDX.has(v.official) && isProv(IDX.get(v.official)) ? "the provisional figures" : "the official figures"} to ${em}`;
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
      // The word says which way, so the figure needs no sign. On provisional figures, the official figure follows.
      const added = kp.value.value;
      let off = "";
      const vo = IDX.has(v.official) ? IDX.get(v.official) : null;
      if (vo !== null && isProv(vo)) {
        let eo = vo;
        while (eo > 0 && isProv(eo)) eo--;
        try {
          const ko = (INS.kpis(DATA, state.key, eo) || []).find((x) => x.key === "value");
          if (ko && C.isNum(ko.value))
            off = C.esc(` On official figures to ${C.longMonth(months[eo])}, it ${ko.value < 0 ? "cost" : "added"} `) + figSpan(`${C.money(Math.abs(ko.value))} a year`, ko.tone) + ".";
        } catch (err) {
          console.error(err);
        }
      }
      paras.push(
        C.esc(`After fees, active management ${added < 0 ? "cost" : "added"} `) + figSpan(`${C.money(Math.abs(added))} a year`, kp.value.tone) +
          C.esc(` over the 3 years to ${em}${off ? ", on provisional figures" : ""}`) +
          (kp.fees ? C.esc(", on fees of ") + figSpan(`${kp.fees.text}${unitOf(kp.fees.unit)}`) : "") + "." + off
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
              `it can be done within the IRMP. They rest on ${restOn}.`
          )
        : C.esc(`No decision clears the bar on ${restOn}.`)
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
        "<p><b>Basis.</b> This page follows the franking choice on the Returns and Risk ex-post tabs, except its fee figures (fees, alpha before fees, times covered and fee verdicts). Those are on Net of fees 2, without ESS franking credits, as on the Fees tab, since fees are paid on that basis.</p>"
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
  // The window to the latest whole month, and every class's fee figures over it.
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
        `${C.esc("After fees and the benchmark's fee allowance, net alpha was ")}${figSpan(`${pp(t.net)} a year`, toneOf(t.net, "period"))}${C.esc(`, or ${C.money(t.perYear.net)} a year.`)}` +
        (C.isNum(t.net) && C.isNum(t.perYear.net) && C.fixed(t.net, 2) * t.perYear.net < 0
          ? C.esc(" The dollars weigh each month by what the fund held then, so a small figure in pp can take the other sign in dollars.")
          : "") +
        "</p>" +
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

  // The month the Managers tab's windows end at for the chosen month. Manager figures reach part months too (each
  // holding's own figures to date), so only a month past them reads the last whole month.
  const mgrEnd = () => (MGR_MODEL && state.i <= MGR_MODEL.last ? state.i : officialAt(state.i));
  // The framework tabs' alpha and tracking error run to the same month or, in a part month, to the latest whole month
  // before it, as the Fees and Risk tabs do: a few days are no month's alpha, and tracking error needs whole months.
  const mcrfEnd = () => officialAt(mgrEnd());
  // The window, its table of managers and the month it ends, for the chosen month, window and asset class.
  function mgrFrame(win = state.mgrWin, scope = state.mgrScope) {
    const e = mgrEnd();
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
    const to = upTo(w.i1);
    const p = provOf(w.i1);
    if (w.key === "1m") return p && !p.complete ? `in ${C.longMonth(months[w.i1])}, to ${to}` : `in ${to}`;
    if (w.short) return `from ${C.longMonth(months[w.i0])}, when manager figures start, to ${to}`;
    if (w.key === "fytd") return `over the financial year to ${to}`;
    if (w.key === "3m") return `over the 3 months to ${to}`;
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
          `and implementation and timing ${addedWords(G.structure.value, G.structure.usd, w)}. ` +
          (b.open
            ? `Net alpha for FCIM + VIF is not available until the fund totals for ${C.longMonth(months[w.i1])} are in.`
            : `Net alpha for FCIM + VIF was ${ppFig(b.total, w)}` +
              (C.isNum(rest) ? `; asset allocation and the other steps in the bridge below make up the other ${figSpan(pp(rest) + mgrPer(w))}.` : "."))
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
    const pw = mgrProvWords();
    put("mgr-statement", (pw ? [pw, ...out] : out).map((p) => `<p>${p}</p>`).join(""));
  }

  // Provisional months whose managers' own daily estimates disagree with their asset classes' estimates: implementation
  // and timing carries the gap, so the split by manager, and every window that ends in or after such a month, are to
  // confirm. Null when no provisional month to `e` has a gap of 0.10pp of the fund or more; else the last official month
  // (`eo`), each provisional month's gap (`each`), and the largest (`lead`), with its two largest parts and its class.
  function provGap(e) {
    if (!MGR_MODEL || !isProv(e)) return null;
    const M = MGR_MODEL;
    try {
      let eo = e;
      while (eo > 0 && isProv(eo)) eo--;
      const each = [];
      for (let t = eo + 1; t <= e; t++) {
        const w1 = MGR.windowOf(M, "1m", t);
        const st = w1 ? MGR.bridge(M, w1).groups.structure : null;
        if (!st || !C.isNum(st.value)) continue;
        const top = MGR.byClass(M, w1)
          .filter((c) => c.structure && C.isNum(c.structure.cva) && !c.thin)
          .sort((a, b) => Math.abs(b.structure.cva) - Math.abs(a.structure.cva))[0];
        const parts = (st.parts || [])
          .filter((p) => Math.abs(p.value) >= 0.05)
          .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
          .slice(0, 2);
        each.push({ m: t, value: st.value, parts, top: top && Math.abs(top.structure.cva) >= 1 ? { name: M.byKey.get(top.key).name, cva: top.structure.cva } : null });
      }
      if (!each.some((x) => Math.abs(x.value) >= 0.1)) return null;
      const lead = each.reduce((a, b) => (Math.abs(b.value) > Math.abs(a.value) ? b : a));
      return { e, eo, each, lead: lead.m, value: lead.value, parts: lead.parts, top: lead.top };
    } catch (err) {
      console.error(err);
      return null;
    }
  }
  function mgrProvWords() {
    const g = provGap(mgrEnd());
    if (!g) return "";
    const parts = g.parts.length ? ` (${g.parts.map((p) => `${uncap(p.label)} ${pp(p.value)}`).join(", ")})` : "";
    const lead = `${parts}${g.top ? `, most of it in ${inLine(g.top.name)} (${pp(g.top.cva)} of the class)` : ""}`;
    const first = C.longMonth(months[g.eo + 1]);
    const tail =
      `the managers' daily estimates disagree with their classes' by that much, in every window ending in ${first}${g.each.length > 1 ? " or later" : ""}. ` +
      `Confirm before quoting by manager; ${C.longMonth(months[g.eo])} is the official record.`;
    if (g.each.length === 1)
      return (
        `${LIM_MARK.amber}${C.esc(`In ${C.longMonth(months[g.lead])}, on provisional figures, implementation and timing is `)}${figSpan(`${pp(g.value)} of the fund`, signTone(g.value))}` +
        C.esc(`${lead}: ${tail}`)
      );
    // Several provisional months: each month's gap, the largest with its parts and class.
    return (
      `${LIM_MARK.amber}${C.esc("On provisional figures, implementation and timing is ")}` +
      g.each
        .map((x, j) => `${figSpan(`${pp(x.value)}${j ? "" : " of the fund"}`, Math.abs(x.value) >= 0.005 ? signTone(x.value) : "")}${C.esc(` in ${C.longMonth(months[x.m])}${x.m === g.lead ? lead : ""}`)}`)
        .join(C.esc(" and ")) +
      C.esc(`: ${tail}`)
    );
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
      let parts = null;
      if (!f.scope) {
        const b = MGR.bridge(M, fr.w);
        const G = b.groups;
        const managed = G.external.value + G.internal.value + G.structure.value;
        v = [G.external.value, G.internal.value, G.structure.value, C.isNum(b.total) ? b.total - managed : null, b.total];
        parts = mgrPartWords(G.structure.parts);
      } else {
        const c = MGR.byClass(M, fr.w).find((x) => x.key === f.scope);
        if (c && (c.thin || c.part)) return `${tr}<td colspan="4" class="text muted">${mgrHeld(c)}</td>${alphaCell(c.alpha, mgrTone(fr.w))}</tr>`;
        const ps = ["external", "internal", "structure"].map((x) => (c && c[x] ? c[x].cva : null));
        const managed = ps.filter(C.isNum).reduce((s, x) => s + x, 0);
        v = [...ps, c && C.isNum(c.alpha) ? c.alpha - managed : null, c ? c.alpha : null];
        parts = c ? mgrPartWords(c.structureParts, (p) => p.cva) : null;
      }
      // Implementation and timing says what it is made of on hover.
      const impl = parts && C.isNum(v[2]) ? vaCell(v[2]).replace(/^<td/, `<td tabindex="0"${tipAttr(`Implementation and timing, ${MGR_WIN[k].toLowerCase()}: ${pp(v[2])}.`, `${parts}.`)}`) : vaCell(v[2]);
      return `${tr}${vaCell(v[0])}${vaCell(v[1])}${impl}${vaCell(v[3])}${alphaCell(v[4], mgrTone(fr.w))}</tr>`;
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
        `Net of fees 2 (505), before franking credits, month-ends${isProv(M.last) ? " (provisional estimates after the latest official month)" : ""}. Manager figures run from ${C.monthLabel(months[M.first])} ` +
          `to ${C.monthLabel(months[M.last])}.${cut} Percentage points, a year over windows longer than a year.`
      )
    );
  }

  /* Implementation and timing's parts, as rows set in beneath its own: each with its cells, and a tooltip with its
     figure and what it holds. A part too small to show at two decimals or as $0.1m is left out. */
  function mgrPartRows(parts, cells, tip, cls = "") {
    return (parts || [])
      .filter((p) => (C.isNum(p.value) && Math.abs(p.value) >= 0.005) || (C.isNum(p.usd) && Math.abs(p.usd) >= 5e4))
      .map((p) => `<tr class="depth-1 mgr-part${cls ? ` ${cls}` : ""}"><th class="text" scope="row" tabindex="0"${tipAttr(tip(p), p.tip)}><span class="mgr-name">${C.esc(p.label)}</span></th>${cells(p).join("")}</tr>`)
      .join("");
  }
  // Its parts in a line, for a tooltip: "Futures and overlays +a.aapp, trust costs and timing −b.bbpp".
  const mgrPartWords = (parts, get = (p) => p.value) =>
    (parts || [])
      .filter((p) => C.isNum(get(p)) && Math.abs(get(p)) >= 0.005)
      .map((p, n) => `${n ? uncap(p.label) : p.label} ${pp(get(p))}`)
      .join(", ");

  /* The bridge from the managers to the official alpha: for the whole fund, or within one asset class. */
  function mgrBridge(f) {
    const M = MGR_MODEL;
    const w = f.w;
    const per = mgrPer(w);
    let rows = [];
    let label = "FCIM + VIF net alpha";
    let c = null;
    const name = f.scope ? C.esc(M.byKey.get(f.scope).name) : "";
    const open = !f.scope && !!MGR.bridge(M, w).open;
    if (open) label = "What the managers added";
    $("mgr-bridge-heading").firstChild.nodeValue = open ? "What the managers added" : "From the managers to net alpha";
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
          .forEach((k) =>
            items.push({
              key: k, value: c[k].cva, usd: c[k].usd, label: MGR.BRIDGE_LABEL[k], kind: k,
              ...(k === "structure" ? { parts: (c.structureParts || []).map((p) => ({ ...p, value: p.cva })) } : {}),
            })
          );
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
    const per1 = per.trim();
    const body = rows
      .map((r, k) =>
        r.kind === "total"
          ? ""
          : `<tr><th class="text" scope="row">${C.esc(r.label)}</th>${vaCell(r.value)}${C.isNum(r.usd) ? usdCell(r.usd) : `<td>${NA}</td>`}<td class="bar-cell" data-mb="${k}"></td></tr>` +
            mgrPartRows(r.parts, (p) => [vaCell(p.value), C.isNum(p.usd) ? usdCell(p.usd) : `<td>${NA}</td>`, '<td class="bar-cell"></td>'], (p) =>
              `${p.label}: ${pp(p.value)}${per1 ? ` ${per1}` : ""} of ${f.scope ? "the class" : "the fund"}${C.isNum(p.usd) ? `, ${signedMoney(p.usd, millions)}${per1 ? ` ${per1}` : ""}` : ""}, ${mgrSpan(w)}.`
            )
      )
      .join("");
    const sum = (c && (c.thin || c.part)) || open;
    const foot =
      at >= 0
        ? `<tr class="total"><th class="text" scope="row">${C.esc(label)}</th>${sum ? vaCell(rows[at].value) : alphaCell(rows[at].value, mgrTone(w))}<td></td><td class="bar-cell" data-mb="${at}"></td></tr>` +
          `<tr class="axis-row"><td colspan="3"></td><td class="bar-cell" data-mb-axis="1"></td></tr>`
        : "";
    put(
      "mgr-bridge-table",
      rows.length
        ? `<caption class="visually-hidden">${open ? "What the managers added, by step" : `From the managers to ${C.esc(label)}`}</caption><thead><tr><th class="text" scope="col">Step</th><th scope="col">pp${per}</th>` +
            `<th scope="col">$m${per}</th><th class="bar-cell" scope="col"><span class="visually-hidden">Drawn as a bridge</span></th></tr></thead><tbody>${body}</tbody><tfoot>${foot}</tfoot>`
        : `<tbody><tr><td class="text muted">No class alpha in this window.</td></tr></tbody>`
    );
    let lede;
    if (open)
      lede =
        `What the managers added ${mgrSpan(w)}, in percentage points of the whole fund${per}. The fund totals for ${C.longMonth(months[w.i1])} ` +
        "are not in yet, so the bridge stops at the managers; allocation and the steps to the official net alpha follow once they are.";
    else if (!f.scope)
      lede =
        `How the managers' value added adds up to the ${isProv(w.i1) ? "provisional" : "official"} net alpha ${mgrSpan(w)}, in percentage points of the whole fund${per}. ` +
        "External managers split into what they made against their own benchmarks and what their own benchmarks made against the class " +
        "benchmarks; those in unlisted and other classes, with absolute benchmarks, are measured against the class benchmark alone. " +
        "Each manager step is linked month by month, the way the attribution links; the steps after them come from the attribution itself.";
    else if (sum)
      lede =
        `${name} ${mgrHeldWords(c)} ${mgrSpan(w)}, so its alpha is not split: this is what its managers added within it, ` +
        `in percentage points of the class${per}.`;
    else lede = `How ${name}'s managers add up to its net alpha ${mgrSpan(w)}, in percentage points of the class${per}.`;
    put("mgr-bridge-lede", lede);
    // A window that ends in a provisional month closes on the fund's provisional figures, not official ones.
    const basisWord = isProv(w.i1) ? `the fund's own figure, provisional for ${C.longMonth(months[w.i1])}` : "the official figure";
    put(
      "mgr-bridge-notes",
      C.esc(
        f.scope
          ? (sum
              ? "Over so few months the class's alpha would compare unlike periods, so the managers' figures stand on their own."
              : `The class alpha is ${basisWord}. The rest is the class's own timing, flows and compounding, which no one manager owns.`) +
              (c && c.absolute ? " Its managers are measured against the class benchmark, not one of their own, so they are not judged." : "")
          : "Implementation and timing holds what no manager owns, and its parts are set in beneath it: futures and overlays, which carry part of a " +
              "class's market exposure; currency hedging; transitions, including a manager's first month under $1m and its last month as it is " +
              "wound up; trust costs and timing, which take up the differences when VFMC's own trusts are looked through; and flows and timing, " +
              `what a class returns beyond its holdings. Point at a part for what it holds. ` +
              (open
                ? `The bridge stops at the managers until the fund totals for ${C.longMonth(months[w.i1])} are in.`
                : `The last step closes on ${basisWord}: rounding for a month, compounding over longer windows, and turning the steps into a rate a year over windows longer than a year.`)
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
    const per1 = per.trim();
    const body = cs
      .map((c, k) => {
        const on = f.scope === c.key;
        const parts = (c.structureParts || []).map((p) => ({ ...p, value: p.cva }));
        const canOpen = !(c.thin || c.part) && c.structure && C.isNum(c.structure.cva) && parts.some((p) => C.isNum(p.cva) && Math.abs(p.cva) >= 0.005);
        const open = canOpen && state.mgrImpl.has(c.key);
        let within;
        if (c.thin || c.part) within = `<td colspan="4" class="text muted">${mgrHeld(c)}</td>`;
        else {
          const v = [cva(c.external), cva(c.internal), cva(c.structure)];
          const known = v.filter(C.isNum);
          const rest = C.isNum(c.alpha) ? c.alpha - known.reduce((s, x) => s + x, 0) : null;
          within = [...v, rest]
            .map((x, j) => {
              if (j !== 2 || !canOpen) return vaCell(x);
              const tone = Math.abs(x) >= 0.005 ? signTone(x) : "";
              return (
                `<td${tone ? ` class="${tone}"` : ""}><button type="button" class="lim-xbtn is-tone" data-mimpl="${C.esc(c.key)}" aria-expanded="${open}"` +
                `${tipAttr(`Implementation and timing in ${c.name}: ${pp(x)}${per1 ? ` ${per1}` : ""} of the class.`, `${mgrPartWords(parts)}. Select to list its parts.`)}>${CHEVRON}<span>${C.esc(C.signed(x, 2))}</span></button></td>`
              );
            })
            .join("");
        }
        const sub = open
          ? mgrPartRows(parts, (p) => ['<td></td><td></td><td></td><td></td>', vaCell(p.cva), "<td></td>", vaCell(p.va), usdCell(p.usd), '<td class="bar-cell"></td>'], (p) =>
              `${p.label} in ${c.name}: ${pp(p.cva)}${per1 ? ` ${per1}` : ""} of the class, ${pp(p.va)} of the whole fund, ${mgrSpan(w)}.`,
            "is-sub")
          : "";
        return (
          `<tr class="${[on ? "is-current" : "", open ? "is-open" : ""].filter(Boolean).join(" ")}"><th class="text" scope="row">${swatchSpan(c.family)}` +
          `<button type="button" class="link-button" data-scope="${C.esc(c.key)}" aria-pressed="${on}">${C.esc(c.name)}</button>` +
          `${c.absolute ? '<span class="sub">absolute benchmark</span>' : ""}</th><td>${c.managers}</td>${alphaCell(c.alpha, mgrTone(w))}` +
          `${within}${vaCell(c.all ? c.all.va : null)}${usdCell(c.all ? c.all.usd : null)}<td class="bar-cell" data-mc="${k}"></td></tr>${sub}`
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
        "and the rest, which no manager owns; then what the class's managers added to the whole fund. Select a class to see this tab for it alone, " +
        "or its implementation figure to list its parts."
    );
    put(
      "mgr-classes-notes",
      C.esc(
        "Within a class, value added is against the class benchmark, in percentage points of the class, linked month by month. Class alpha is " +
          `${isProv(w.i1) ? `the fund's own figure, provisional for ${C.longMonth(months[w.i1])}` : "the official figure"}; the rest is the class's own timing, flows and compounding. A class held for only part of the window, or below ` +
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
  // A manager's group under the Manager Concentration Risk Framework at the month: its use of the whole-of-portfolio
  // limit, which opens the group on MCRF Ext WoP.
  function mgrLimFact(row) {
    if (!LIM_MODEL || !LIM_MODEL.configured || row.pkind !== "external") return "";
    const f = limFrame();
    if (f.k < 0) return "";
    const pi = LIM_MODEL.parents.findIndex((p) => p.name === row.name);
    const gi = pi >= 0 ? LIM_MODEL.parents[pi].group : null;
    if (!C.isNum(gi)) return "";
    let r;
    try {
      r = LIM.wopRows(LIM_MODEL, f.k, state.limWhatIf, state.limCount, f.asOf).find((x) => x.gi === gi);
    } catch (err) {
      console.error(err);
      return "";
    }
    if (!r) return "";
    const who = r.name === row.name ? "" : `${r.name}: `;
    return `<button type="button" class="link-button" data-mlim="${gi}">${LIM_MARK[r.status] || ""}${C.esc(`${who}${useOf(limUse(r))} of its limit`)}</button>`;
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
    const lim = mgrLimFact(row);
    put(
      "mgr-drill-facts",
      facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${C.esc(v)}</dd></div>`).join("") + (lim ? `<div><dt>MCRF</dt><dd>${lim}</dd></div>` : "")
    );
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
    const pm = provOf(f.e);
    if (pm && !pm.complete && f.e === state.i) {
      $("mgr-provisional-note").hidden = false;
      put(
        "mgr-provisional-note",
        `<p><span class="prov-label">${hatchBox("bar-return")}Provisional</span>${C.esc(
          `${C.longMonth(months[f.e])} runs to ${C.dateLabel(pm.asof)}, from each holding's own daily figures. Holdings with no daily figures yet, and the overlay, are not itemised; windows longer than a month end on ${C.dateLabel(pm.asof)}.`
        )}</p>`
      );
    }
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
      const t = e.target.closest("button[data-open], button[data-pick], button[data-all], button[data-scope], button[data-mgo], button[data-mlim], button[data-mimpl]");
      if (!t || !panel.contains(t)) return;
      const d = t.dataset;
      if (d.mimpl != null) {
        // A class's implementation and timing, opened into its parts beneath its row, or closed again.
        if (state.mgrImpl.has(d.mimpl)) state.mgrImpl.delete(d.mimpl);
        else state.mgrImpl.add(d.mimpl);
        mgrClasses(mgrFrame());
        fillManagerBars();
        refocus(`button[data-mimpl="${CSS.escape(d.mimpl)}"]`);
      } else if (d.mlim != null) {
        // The manager's group up close on MCRF Ext WoP, with a way back.
        const where = jumpFrom(t);
        state.limPick = Number(d.mlim);
        showTab("mcrf-wop", false, null);
        jumpTo(where);
        $("lim-drill").scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      } else if (d.open != null) {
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

  /* ---------- The Manager Concentration Risk Framework (MCRF): external managers' asset class limits, their groups'
     whole-of-portfolio limits and internal teams' limits, each on its own tab ---------- */

  const LIM_SECTIONS = ["brief", "wop", "perf", "drill", "history", "recon", "data"];
  const AC_SECTIONS = ["ac-brief", "lim-classes", "lim-register"];
  const TEAM_SECTIONS = ["brief", "risk", "perf", "history", "out"];
  const LIM_MARK = {
    over: '<span class="lim-mark ov-mark act" aria-hidden="true"></span>',
    amber: '<span class="lim-mark ov-mark watch" aria-hidden="true"></span>',
  };
  const LIM_WORD = { over: "Over limit", amber: "Assess", ok: "Within", none: "n/a" };
  const LIM_COUNT_WORD = {
    nocash: "",
    all: "Counting cash with the groups' companies: deposits, and the bank bills and certificates of deposit they issue. ",
    funds: "Counting only the money each group's managers run for VFMC. ",
  };
  const bn = (v, dp = 2) => (C.isNum(v) ? `${v < 0 ? C.MINUS : ""}$${C.fmt(Math.abs(v) / 1e9, dp)}bn` : "n/a");
  const mn = (v, dp = 1) => (C.isNum(v) ? `${v < 0 ? C.MINUS : ""}$${C.fmt(Math.abs(v) / 1e6, dp)}m` : "n/a");
  const pc = (v, dp = 2) => (C.isNum(v) ? `${C.fmt(v, dp)}%` : "n/a");
  // Use of a limit in whole per cent, with a decimal just short of the amber share or the limit, so a figure never reads
  // as across a line it has not crossed.
  const useOf = (v) => {
    if (!C.isNum(v)) return "n/a";
    const amber = LIM_MODEL ? LIM_MODEL.amber : null;
    const near = (C.isNum(amber) && v >= amber - 0.5 && v < amber) || (v >= 99.5 && v < 100.5);
    return `${C.fmt(v, near ? 1 : 0)}%`;
  };
  const limList = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
  const NUM_WORD = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
  const countOf = (n, noun, many = `${noun}s`) => `${n < 10 ? NUM_WORD[n] : n} ${n === 1 ? noun : many}`;
  const tipped = (text, a, b = "", tag = "span") => `<${tag} class="tipped" tabindex="0" data-tip="${C.esc(a)}"${b ? ` data-tip2="${C.esc(b)}"` : ""}>${text}</${tag}>`;
  const limFig = (t, cls = "") => `<span class="fig${cls ? ` ${cls}` : ""}">${C.esc(t)}</span>`;
  // The use that decides a row's status: against the adjusted limit where it is scored.
  const limUse = (r) => (r.scoreSrc === "default" ? r.util : r.utilAdj);
  const limLimit = (r) => (r.scoreSrc === "default" ? (r.lim ? r.lim.pre : r.limit) : r.adj);
  // What happens when a limit is exceeded, worded in data/mcrf_config.json, so no committee is named in the code.
  const limGov = (M, key) => {
    const g = ((M.params || {}).governance || {})[key];
    return typeof g === "string" && g.trim() ? g.trim() : "the framework requires approval";
  };
  function monthEnd(m) {
    const y = Number(m.slice(0, 4));
    const mo = Number(m.slice(5, 7));
    return `${new Date(Date.UTC(y, mo, 0)).getUTCDate()} ${C.longMonth(m)}`;
  }
  const CLASS_NAME = () => new Map(LIM_MODEL.classes.map((c) => [c.key, c.name]));
  // A class's name inside a sentence: lower case, but "Australian", "US" and "AAA" keep their capitals.
  const inLine = (name) => (/^(Australian|US|AAA)\b/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1));
  const POS_TYPE = {
    "LISTED EQ": "Listed shares", "UNLIST EQ": "Unlisted shares", "FIXED RATE": "Fixed-rate bonds", "FLOAT RATE": "Floating-rate notes",
    ABS: "Asset-backed securities", ILB: "Inflation-linked bonds", DISCOUNT: "Discount securities", LOANS: "Loans", "EQ WARRANT": "Warrants",
    RIGHT: "Rights", DEPOSITS: "Term deposits", CALL: "Call account", CASHBUCKET: "Cash account", "FX FORWARD": "FX forwards",
    "SWAP OIS": "Overnight index swaps", "SWAP IRATE": "Interest rate swaps", SWAPINFL: "Inflation swaps", "SWAP TRS": "Total return swaps",
    "SWAP CRCCY": "Cross-currency swaps", SWAPTION: "Swaptions", CDS: "Credit default swaps", "EQUITY OPT": "Equity options",
    "FIXINT OPT": "Bond options", "EQUITY FUT": "Equity futures", IRFUT: "Interest rate futures", IRF: "Interest rate futures", "FIXINT FUT": "Bond futures",
  };
  // A counterparty's name from the issuer record, without the settlement code some carry in angle brackets.
  const cleanName = (s) => String(s).replace(/\s*<[^>]*>\s*/g, " ").replace(/\s+/g, " ").trim();

  // The month-end the limits look at: the latest the total VFMC tree reaches on or before the chosen month. Scores are
  // those in force in the chosen month itself (asOf), so an assessment made since the month-end counts.
  function limFrame() {
    const M = LIM_MODEL;
    const k = LIM.monthOf(M, months[state.i]);
    return { M, k, asOf: months[state.i], month: k >= 0 ? M.months[k] : null, date: k >= 0 ? M.dates[k] || "" : "", total: k >= 0 ? M.total[k] : null };
  }
  function limMonthNote(id, f) {
    let text = "";
    if (f.k < 0)
      text = `The total VFMC tree starts in ${C.longMonth(f.M.months[0])}, so there are no exposures for ${C.longMonth(months[state.i])}. Choose ${C.longMonth(f.M.months[0])} or later.`;
    else if (f.month !== months[state.i])
      text = `${C.longMonth(months[state.i])} is not in the total VFMC tree yet, so exposures are at ${monthEnd(f.month)}, the latest month-end it reaches. They move on at the first update after the Vault loads the month.`;
    $(id).hidden = !text;
    put(id, text ? `<p><span class="prov-label">As at</span>${C.esc(text)}</p>` : "");
  }
  function limSetupNote(id, M, teams = false) {
    const bits = [];
    if (!M.configured)
      bits.push(`The framework's limits are not set up on this computer (${C.esc((M.problems || []).slice(0, 2).join("; ") || "data/mcrf_config.json is missing")}), so exposures show without limits. Copy mcrf_config.template.json to data/mcrf_config.json, fill in the framework's figures and update the data.`);
    if (!teams && M.configured && !M.groups.some((g) => g.linked))
      bits.push("No manager groups are set up in data/manager_groups.json, so each manager stands alone and no securities or derivatives with its companies are counted.");
    $(id).hidden = !bits.length;
    put(id, bits.length ? `<p><span class="prov-label">Set-up</span>${bits.join(" ")}</p>` : "");
  }

  // Everything the framework's tabs show for the month, worked out once per render: each group's whole-of-portfolio
  // row, each manager's asset-class rows and the teams. The class and the group looked at start at the most used.
  function limCompute() {
    const f = limFrame();
    if (f.k < 0) return { f, on: false };
    const M = f.M;
    const rows = LIM.wopRows(M, f.k, state.limWhatIf, state.limCount, f.asOf);
    const classes = LIM.limitedClasses(M, f.k);
    const ac = classes.flatMap((c) => LIM.classRows(M, f.k, c.key, state.limWhatIf, f.asOf).map((r) => ({ ...r, cls: c.key, clsName: c.name })));
    if (!classes.some((c) => c.key === state.limCls)) {
      const mine = ac.filter((r) => limShown(r.gi));
      const worst = (mine.length ? mine : ac).slice().sort((a, b) => (limUse(b) ?? -1) - (limUse(a) ?? -1))[0];
      state.limCls = worst ? worst.cls : classes.length ? classes[0].key : null;
    }
    if (!rows.some((r) => r.gi === state.limPick)) {
      const first = rows.slice().sort(byUse).find((r) => limShown(r.gi)) || rows[0];
      state.limPick = first ? first.gi : null;
    }
    return { f, on: true, rows, classes, ac, teams: LIM.teamRows(M, f.k) };
  }
  const noExposures = (id) => put(id, `<p>${C.esc(`There are no exposures for ${C.longMonth(months[state.i])}.`)}</p>`);

  /* Choosing managers: a dropdown on each framework tab lists the manager groups (the teams on MCRF Internal), with a
     search box, Select all and Clear; the tables and charts below the brief show only those chosen. MCRF Ext Asset
     Class and MCRF Ext WoP share one choice. */
  const limShown = (gi) => !state.limPicked || state.limPicked.has(gi);
  const teamShown = (ti) => !state.teamPicked || state.teamPicked.has(ti);
  const PICKERS = { "ac-mpick": ["limPicked", "Managers", "manager"], "lim-mpick": ["limPicked", "Managers", "manager"], "team-mpick": ["teamPicked", "Teams", "team"] };
  // The groups with an exposure or an asset-class limit at the month-end, A to Z, each with its share of FUM.
  function limPickItems(now) {
    const by = new Map();
    now.rows.forEach((r) => by.set(r.gi, { key: r.gi, name: r.name, sub: `${pc(shareOf(now.f, r.fum), 2)} of FUM` }));
    now.ac.forEach((r) => C.isNum(r.gi) && !by.has(r.gi) && by.set(r.gi, { key: r.gi, name: now.f.M.groups[r.gi].name, sub: "" }));
    return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
  function pickSearch(root) {
    const q = root.querySelector(".mpick-search").value.trim().toLowerCase();
    root.querySelectorAll(".mpick-item").forEach((el) => (el.hidden = !!q && !el.dataset.name.includes(q)));
  }
  function drawPicker(id, items) {
    const root = $(id);
    if (!root || !root.firstChild) return;
    const picked = state[PICKERS[id][0]];
    put(
      `${id}-list`,
      items.length
        ? items.map((x) => `<label class="mpick-item" data-name="${C.esc(x.name.toLowerCase())}"><input type="checkbox" value="${x.key}"><span class="mpick-name">${C.esc(x.name)}</span>${x.sub ? `<span class="mpick-sub">${C.esc(x.sub)}</span>` : ""}</label>`).join("")
        : `<p class="mpick-none">${C.esc(`No ${PICKERS[id][2]}s this month.`)}</p>`
    );
    root.querySelectorAll(".mpick-list input").forEach((cb) => (cb.checked = !picked || picked.has(Number(cb.value))));
    const on = items.filter((x) => !picked || picked.has(x.key));
    $(`${id}-now`).textContent = !picked ? `All ${items.length}` : on.length === 1 ? on[0].name : `${on.length} of ${items.length}`;
    root.classList.toggle("is-filtered", !!picked);
    pickSearch(root);
  }
  function bindPicker(id) {
    const root = $(id);
    if (!root) return;
    const [key, label, noun] = PICKERS[id];
    root.innerHTML =
      `<span id="${id}-label">${label}</span>` +
      `<button type="button" class="mpick-btn" aria-haspopup="true" aria-expanded="false" aria-controls="${id}-panel" aria-labelledby="${id}-label ${id}-now"><span id="${id}-now">All</span></button>` +
      `<div class="mpick-panel" id="${id}-panel" role="group" aria-label="Choose ${noun}s" hidden>` +
      `<input type="search" class="mpick-search" placeholder="Search ${noun}s" aria-label="Search ${noun}s" autocomplete="off">` +
      `<div class="mpick-acts"><button type="button" class="link-button" data-mall="1">Select all</button><button type="button" class="link-button" data-mnone="1">Clear</button></div>` +
      `<div class="mpick-list" id="${id}-list"></div></div>`;
    const btn = root.querySelector(".mpick-btn");
    const panel = root.querySelector(".mpick-panel");
    const search = root.querySelector(".mpick-search");
    const open = (on) => {
      panel.hidden = !on;
      btn.setAttribute("aria-expanded", String(on));
      if (on) search.focus();
    };
    btn.addEventListener("click", () => open(panel.hidden));
    document.addEventListener("click", (e) => {
      if (!panel.hidden && !root.contains(e.target)) open(false);
    });
    root.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || panel.hidden) return;
      open(false);
      btn.focus();
    });
    search.addEventListener("input", () => pickSearch(root));
    const keys = (sel) => [...root.querySelectorAll(`.mpick-item${sel} input`)].map((cb) => Number(cb.value));
    // A choice that holds every one listed is all of them, so managers that join later show too.
    // A new choice of managers opens the asset class where one of them is most used.
    const choose = (s) => {
      state[key] = keys("").every((k) => s.has(k)) ? null : s;
      if (key === "limPicked") {
        state.limCls = null;
        if (state[key] && !state[key].has(state.limPick)) state.limPick = null;
      }
      renderAll();
    };
    root.addEventListener("change", (e) => {
      const cb = e.target.closest(".mpick-list input");
      if (!cb) return;
      const s = new Set(state[key] || keys(""));
      if (cb.checked) s.add(Number(cb.value));
      else s.delete(Number(cb.value));
      choose(s);
    });
    // Select all and Clear act on the ones the search shows, or on all of them.
    root.addEventListener("click", (e) => {
      const b = e.target.closest("[data-mall], [data-mnone]");
      if (!b) return;
      const s = new Set(state[key] || keys(""));
      keys(":not([hidden])").forEach((k) => (b.dataset.mall ? s.add(k) : s.delete(k)));
      choose(s);
    });
  }

  /* Sorting the framework's tables: a column's heading sorts its rows by that column, largest first for figures and A
     to Z for words, then the other way, then back to the order they came in. Rows opened beneath a row move with it;
     totals, "Show all" and the like stay at the foot. Sorting is kept as the page redraws. */
  const SORTS = new Map();
  const SORT_PANELS = ["panel-mcrf-ac", "panel-mcrf-wop", "panel-mcrf-int", "panel-exante"];
  const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  // A cell's value to sort by: a figure (dollars in full, per cent and points as they read), a date as a number, else
  // its words; null when it has none.
  function sortValue(cell) {
    if (!cell) return null;
    const c = cell.cloneNode(true);
    c.querySelectorAll("sup, .sub, .visually-hidden, .sort-mark").forEach((x) => x.remove());
    const t = c.textContent.replace(/\s+/g, " ").trim();
    if (!t || /^(n\/a|–|-|—|none|as limit)$/i.test(t)) return null;
    const n = t.replace(/\u2212/g, "-").replace(/,/g, "").match(/^([+-]?)\$?(\d*\.?\d+)(bn|m|%|pp)?$/);
    if (n) return (n[1] === "-" ? -1 : 1) * Number(n[2]) * (n[3] === "bn" ? 1e9 : n[3] === "m" ? 1e6 : 1);
    const d = t.match(/^(?:(\d{1,2}) )?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* (\d{4})/i);
    if (d) return Number(d[3]) * 10000 + MON[d[2].toLowerCase()] * 100 + Number(d[1] || 0);
    return t.toLowerCase();
  }
  // The cell under column col of a row, reading spans; null for a cell that spans it.
  function cellAt(row, col) {
    let at = 0;
    for (const cell of row.cells) {
      const span = cell.colSpan || 1;
      if (col < at + span) return span > 1 ? null : cell;
      at += span;
    }
    return null;
  }
  // Rows that stay at the foot whatever the sort: totals, "show all", and rows that stand for the rest.
  const FOOT_ROW = /\b(lim-more|total|empty-row|xa-pin)\b/;
  function rowBlocks(tb) {
    const blocks = [];
    const foot = [];
    [...tb.rows].forEach((r) => {
      if (FOOT_ROW.test(r.className)) foot.push(r);
      else if (r.classList.contains("depth-1") && blocks.length) blocks[blocks.length - 1].rows.push(r);
      else blocks.push({ head: r, rows: [r], ord: Number(r.dataset.ord) });
    });
    return { blocks, foot };
  }
  const numericCol = (vals) => {
    const got = vals.filter((v) => v !== null);
    return got.length > 0 && got.filter((v) => typeof v === "number").length >= got.length / 2;
  };
  function sortTable(t) {
    const tb = t.tBodies[0];
    const s = SORTS.get(t.id);
    const { blocks, foot } = rowBlocks(tb);
    let order = blocks.slice().sort((a, b) => a.ord - b.ord);
    if (s) {
      const vals = blocks.map((b) => sortValue(cellAt(b.head, s.col)));
      const num = numericCol(vals);
      const key = (v) => (v === null ? null : num ? (typeof v === "number" ? v : null) : String(v));
      order = blocks
        .map((b, i) => ({ b, v: key(vals[i]) }))
        .sort((x, y) => {
          if (x.v === null || y.v === null) return x.v === y.v ? x.b.ord - y.b.ord : x.v === null ? 1 : -1;
          const d = num ? x.v - y.v : x.v.localeCompare(y.v);
          return d ? d * s.dir : x.b.ord - y.b.ord;
        })
        .map((x) => x.b);
    }
    const want = [...order.flatMap((b) => b.rows), ...foot];
    if (want.some((r, i) => tb.rows[i] !== r)) {
      const frag = document.createDocumentFragment();
      want.forEach((r) => frag.appendChild(r));
      tb.appendChild(frag);
    }
  }
  // The framework's main tables can each be saved as a CSV file: every row (a table cut to its largest rows is drawn in
  // full while it is read), in the order and with the filter on screen. Figures are plain numbers, their unit in the
  // heading; a cell that reads as words but stands for a figure ("as base") gives the figure (data-csv); marks, and
  // the line set beneath a figure (such as the use before a score), have columns of their own; the drawn bars are left
  // out. The first line says what the table is, when, and the Count, filter and rows it holds.
  const CSV_TABLES = new Set(["lim-class-table", "lim-class-perf", "lim-register-table", "lim-matrix-table", "lim-wop-table", "lim-perf-table", "lim-drill-perf", "lim-drill-lines", "lim-recon-classes", "team-table", "team-perf-table", "xa-where-table", "xa-bridge-table", "xa-te-table", "xa-stress-table", "xa-teams-table", "xa-types-table", "xa-rates-table", "xa-key-table", "xa-tetype-table", "xa-whatif-table", "xa-ties-table", "xa-corr-table", "xa-kr-table"]);
  const CSV_SKIP = /\b(lim-more|empty-row|lim-x-row|axis-row)\b/;
  const csvRows = (t) => [...t.tBodies].flatMap((tb) => [...tb.rows].filter((r) => !CSV_SKIP.test(r.className)));
  function tableCsv(t) {
    const flag = t.querySelector("tr.lim-more button[data-xall]") ? "xaAll" : "limAll";
    const cut = !state[flag] && !!t.querySelector("tr.lim-more button[data-lall], tr.lim-more button[data-xall]");
    const onScreen = csvRows(t).length;
    if (cut) {
      state[flag] = true;
      renderAll();
    }
    try {
      csvOf($(t.id) || t, onScreen, cut);
    } finally {
      if (cut) {
        state[flag] = false;
        renderAll();
      }
    }
  }
  function csvOf(t, onScreen, cut) {
    const clean = (cell) => {
      if (cell.dataset && cell.dataset.csv !== undefined) return cell.dataset.csv;
      const c = cell.cloneNode(true);
      c.querySelectorAll(".visually-hidden, .sort-mark, svg, .lim-x, sup.mark, .sub, .lim-mark").forEach((x) => x.remove());
      return c.textContent.replace(/\s+/g, " ").trim();
    };
    const marks = (cell) => [...cell.querySelectorAll("sup.mark")].map((x) => x.textContent.trim()).filter(Boolean).join(" ");
    // A link beneath a name that only leads elsewhere ("On the Managers tab") is no part of the table's figures.
    const subs = (cell) => [...cell.querySelectorAll(".sub:not(.csv-skip)")].map((x) => x.textContent.replace(/\s+/g, " ").trim()).filter(Boolean).join("; ");
    // Each column's heading, under the heading of its group where the table has one, and which columns are bars. A
    // line beneath a heading (an assessment's class code) joins it in brackets, so like-named columns stay apart.
    const heads = [];
    const bars = new Set();
    const hr = t.tHead ? [...t.tHead.rows] : [];
    const headOf = (cell) => {
      const s = subs(cell);
      return `${clean(cell)}${s ? ` (${s})` : ""}`;
    };
    const spread = (row, put) => {
      let c = 0;
      [...row.cells].forEach((cell) => {
        for (let k = 0; k < (cell.colSpan || 1); k++) put(c + k, cell, k);
        c += cell.colSpan || 1;
      });
    };
    if (hr.length) {
      spread(hr[hr.length - 1], (c, cell, k) => {
        heads[c] = k ? "" : headOf(cell);
        if (cell.classList.contains("bar-cell")) bars.add(c);
      });
      if (hr.length > 1)
        spread(hr[0], (c, cell) => {
          const g = clean(cell);
          if (g && heads[c] !== undefined) heads[c] = heads[c] ? `${g}: ${heads[c]}` : g;
        });
    }
    const body = [...csvRows(t), ...(t.tFoot ? [...t.tFoot.rows].filter((r) => !CSV_SKIP.test(r.className)) : [])];
    const grid = body.map((tr) => {
      const out = [];
      spread(tr, (c, cell, k) => (out[c] = k ? { v: "", m: "", s: "" } : { v: clean(cell), m: marks(cell), s: subs(cell) }));
      return out;
    });
    const n = Math.max(heads.length, ...grid.map((r) => r.length));
    // A figure as a number and its unit: "1.25%" is 1.25 in %, "−0.50pp" is −0.5 in pp, "1,234.5" is 1234.5. A dash or
    // a dot is no figure, and "nil" (positions none of which count) is nought.
    const NUM = /^([+\u2212-]?)\$?(\d[\d,]*(?:\.\d+)?|\.\d+)\s*(%|pp|bn|m)?$/;
    const parse = (s) => {
      const m = NUM.exec(s);
      return m ? { x: Number(`${m[1] === "+" ? "" : m[1] ? "-" : ""}${m[2].replace(/,/g, "")}`), u: m[3] || "" } : null;
    };
    const cols = [];
    for (let c = 0; c < n; c++) {
      if (bars.has(c)) continue;
      const cells = grid.map((r) => r[c] || { v: "", m: "", s: "" });
      const vals = cells.map((x) => (/^(\u2013|\u2014|\u00b7|n\/a)$/.test(x.v) ? "" : x.v === "nil" ? "0" : x.v));
      const got = vals.filter(Boolean).map(parse);
      const units = new Set(got.filter(Boolean).map((p) => p.u).filter((u, j, all) => u || all.every((v) => !v)));
      const numeric = got.length > 0 && got.every(Boolean) && units.size <= 1;
      const unit = numeric ? [...units][0] || "" : "";
      const head = heads[c] || "";
      const named = unit === "%" ? head.includes("%") : unit === "pp" ? /\bpp\b/.test(head) : unit === "m" ? head.includes("$m") : unit === "bn" ? head.includes("$bn") : true;
      cols.push({ head: unit && !named ? `${head} (${unit === "m" ? "$m" : unit === "bn" ? "$bn" : unit})` : head, vals: vals.map((v) => (numeric && v ? parse(v).x : v)) });
      if (cells.some((x) => x.m)) cols.push({ head: `${head}: mark`, vals: cells.map((x) => x.m) });
      if (cells.some((x) => x.s)) {
        // A line beneath that is a figure with the same words each time ("98% before score") is a column of figures.
        const sv = cells.map((x) => x.s);
        const tail = /^([+\u2212-]?[\d.,]+)\s*(%|pp)\s+(.+)$/;
        const ms = sv.filter(Boolean).map((v) => tail.exec(v));
        const same = ms.length > 0 && ms.every((m) => m && m[2] === ms[0][2] && m[3] === ms[0][3]);
        if (same)
          cols.push({ head: `${head} ${ms[0][3]} (${ms[0][2]})`, vals: sv.map((v) => (v ? parse(`${tail.exec(v)[1]}${tail.exec(v)[2]}`).x : "")) });
        else cols.push({ head: `${head}: beneath`, vals: sv });
      }
    }
    const f = limFrame();
    const xa = !!t.closest("#panel-exante");
    const wop = !!t.closest("#panel-mcrf-wop");
    const picked = t.closest("#panel-mcrf-int") ? state.teamPicked : state.limPicked;
    const perf = /perf/.test(t.id) && perfProv();
    const about = [
      (() => {
        const cap = t.caption ? t.caption.textContent.trim() : t.id;
        const at = xa ? xaDay(xaDate()) : f.k >= 0 ? monthEnd(f.month) : C.longMonth(months[state.i]);
        return cap.includes(at) ? cap : `${cap}, at ${at}`;
      })(),
      wop ? `Count: ${X_COUNT[state.limCount].toLowerCase()}` : "",
      perf ? `alpha and tracking error to ${C.longMonth(months[mcrfEnd()])}, provisional` : "",
      picked ? `the ${picked.size} ${t.closest("#panel-mcrf-int") ? "teams" : "managers"} chosen` : "",
      cut ? `all ${csvRows(t).length} rows; ${onScreen} on screen` : "",
    ].filter(Boolean);
    const count = wop ? `-${X_COUNT[state.limCount].toLowerCase().replace(/\s+/g, "-")}` : "";
    saveCsv(
      [[about.join("; ")], cols.map((x) => x.head), ...grid.map((_, j) => cols.map((x) => x.vals[j]))],
      `${t.id.replace(/-table$/, "")}-${xa ? xaDate() : f.k >= 0 ? f.month : months[state.i]}${count}.csv`
    );
  }

  // Every table in a framework tab: headings that sort, the sort in force, and a line where a choice leaves no rows.
  function tableTools(panel) {
    if (!panel) return;
    const picked = panel.id === "panel-mcrf-int" ? state.teamPicked : panel.id === "panel-exante" ? null : state.limPicked;
    panel.querySelectorAll("table.data[id]").forEach((t) => {
      const head = t.tHead && t.tHead.rows.length ? t.tHead.rows[t.tHead.rows.length - 1] : null;
      const tb = t.tBodies[0];
      // A table emptied for the date (no reference portfolios, say) hides its download link too.
      const wrap0 = t.closest(".table-wrap");
      const link = wrap0 && wrap0.nextElementSibling && wrap0.nextElementSibling.classList.contains("tbl-csv") ? wrap0.nextElementSibling : null;
      if (link) link.hidden = !head || !tb || !tb.rows.length;
      if (!head || !tb) return;
      // A table whose rows run in an order of their own (a bridge's steps, the key figures) is not sorted.
      const sortable = !t.classList.contains("no-sort");
      if (tb.rows.length && tb.rows[0].dataset.ord === undefined) [...tb.rows].forEach((r, i) => (r.dataset.ord = i));
      const s = SORTS.get(t.id);
      let col = 0;
      [...head.cells].forEach((th) => {
        const c = col;
        col += th.colSpan || 1;
        if (!sortable || th.tagName !== "TH" || th.classList.contains("bar-cell") || !th.textContent.trim()) return;
        if (!th.querySelector(".th-sort")) th.innerHTML = `<button type="button" class="th-sort" data-col="${c}">${th.innerHTML}<span class="sort-mark" aria-hidden="true"></span></button>`;
        if (s && s.col === c) th.setAttribute("aria-sort", s.dir > 0 ? "ascending" : "descending");
        else th.removeAttribute("aria-sort");
      });
      // The line is written afresh each time, as the table itself may not have changed.
      const old = tb.querySelector(".empty-row[data-tool]");
      if (old) old.remove();
      if (picked && !tb.querySelector("tr:not(.lim-more)"))
        tb.insertAdjacentHTML(
          "beforeend",
          `<tr class="empty-row" data-tool="1"><td class="text muted" colspan="${col}">${C.esc(
            panel.id === "panel-mcrf-int"
              ? picked.size ? "None of the teams chosen is here." : "No team chosen: choose under Teams above."
              : picked.size ? "None of the managers chosen is here." : "No manager chosen: choose under Managers above."
          )}</td></tr>`
        );
      if (sortable) sortTable(t);
      const wrap = t.closest(".table-wrap");
      if (CSV_TABLES.has(t.id) && wrap && !(wrap.nextElementSibling && wrap.nextElementSibling.classList.contains("tbl-csv")))
        wrap.insertAdjacentHTML("afterend", `<p class="tbl-csv"><button type="button" class="link-button" data-tcsv="${t.id}">Download this table</button></p>`);
    });
  }
  function bindTableTools() {
    SORT_PANELS.forEach((pid) => {
      const p = $(pid);
      if (!p) return;
      p.addEventListener("click", (e) => {
        const c = e.target.closest("button[data-tcsv]");
        if (c && p.contains(c) && $(c.dataset.tcsv)) {
          tableCsv($(c.dataset.tcsv));
          return;
        }
        const b = e.target.closest("button.th-sort");
        if (!b || !p.contains(b)) return;
        const t = b.closest("table");
        const col = Number(b.dataset.col);
        const cur = SORTS.get(t.id);
        if (!cur || cur.col !== col) {
          const first = numericCol(rowBlocks(t.tBodies[0]).blocks.map((x) => sortValue(cellAt(x.head, col)))) ? -1 : 1;
          SORTS.set(t.id, { col, dir: first, first });
        } else if (cur.dir === cur.first) SORTS.set(t.id, { ...cur, dir: -cur.dir });
        else SORTS.delete(t.id);
        renderAll();
        const again = $(t.id) && $(t.id).querySelector(`button.th-sort[data-col="${col}"]`);
        if (again) again.focus();
      });
    });
    Object.keys(PICKERS).forEach(bindPicker);
  }

  // MCRF Ext Asset Class: each external manager's limit within its asset class, its alpha and tracking error, and the
  // qualitative assessments behind its score.
  function renderAcLimits() {
    const now = limCompute();
    const f = now.f;
    limMonthNote("ac-month-note", f);
    limSetupNote("ac-setup-note", f.M);
    AC_SECTIONS.forEach((id) => {
      if (id !== "ac-brief") $(id).hidden = !now.on;
    });
    if (!now.on) {
      noExposures("ac-statement");
      ["ac-status-table", "ac-basis-line"].forEach((id) => put(id, ""));
      return;
    }
    acStatement(now);
    acStatus(now);
    drawPicker("ac-mpick", limPickItems(now));
    put(
      "ac-basis-line",
      C.esc(
        `Exposures at ${monthEnd(f.month)}: each manager's share of its asset class across total VFMC FUM of ${bn(f.total, 1)}, looked through VFMC's trusts. ` +
          `${perfBasis()} Assessments at ${f.M.amber}% of a limit.`
      )
    );
    limClasses(f, now.classes, now.ac);
    limRegister(f, now.ac);
  }

  // MCRF Ext WoP: each external manager group's whole-of-portfolio limit, its alpha and tracking error, one group up
  // close, and how the exposures add up.
  let limNow = null;
  function renderLimits() {
    const now = limCompute();
    const f = now.f;
    press($("lim-count"), "data-lcount", state.limCount);
    limMonthNote("lim-month-note", f);
    limSetupNote("lim-setup-note", f.M);
    LIM_SECTIONS.forEach((s) => {
      if (s !== "brief") $(`lim-${s}`).hidden = !now.on;
    });
    if (!now.on) {
      limNow = null;
      noExposures("lim-statement");
      ["lim-status-table", "lim-basis-line"].forEach((id) => put(id, ""));
      return;
    }
    limNow = now;
    drawPicker("lim-mpick", limPickItems(now));
    limStatement(now);
    limStatus(now);
    limBasis(f);
    limWop(f, now.rows);
    limPerf(f, now.rows);
    limDrill(f, now.rows, now.ac);
    limRecon(f);
    limData(f);
  }

  const limName = (r) => `<span class="lim-name">${C.esc(r.name)}</span>`;
  // Of the limits at or above the assessment share before any score, how many have an assessment on file and how many
  // are past the annual review, as a sentence.
  function dueWords(M, due, what) {
    if (!M.assess || !due.length) return "";
    const has = due.filter((x) => x.has);
    const late = has.filter((x) => x.late);
    const none = due.filter((x) => !x.has);
    const n = (x) => (x < 10 ? NUM_WORD[x] : String(x));
    return (
      `Of the ${n(due.length)} ${what}${due.length === 1 ? "" : "s"} at or above ${M.amber}% before any qualitative score, ` +
      (has.length === due.length && due.length > 1
        ? `${due.length === 2 ? "both" : "all"} have an assessment on file`
        : has.length
          ? `${n(has.length)} ${has.length === 1 ? "has" : "have"} an assessment on file`
          : "none has an assessment on file") +
      (late.length ? `, ${late.length === has.length && has.length > 1 ? (has.length === 2 ? "both" : "all") : n(late.length)} past the annual review` : "") +
      (none.length && has.length ? `; ${limList(none.slice(0, 3).map((x) => `<span class="lim-name">${C.esc(x.who)}</span>`))}${none.length > 3 ? ` and ${none.length - 3} more` : ""} ${none.length === 1 ? "has" : "have"} none` : "") +
      "."
    );
  }
  // The alpha after fees over 3 years of the most used limits, as a sentence: "Over the 3 years to October 2026, after
  // fees, A (x% of its limit) returned +a.aapp a year against its own benchmark, B (y%) +b.bbpp and C (z%) −c.ccpp."
  // On provisional figures it says so, and while they carry a gap to confirm, each figure has its official one beside it
  // (`po`, a function, so only the figures named are worked out).
  function perfWords(items, g = mcrfGap()) {
    const got = items.filter((x) => x.p && x.p.a && x.p.a["3y"] && C.isNum(x.p.a["3y"].alpha) && !x.p.a["3y"].partial).slice(0, 3);
    if (!got.length) return "";
    const off = (x, first) => {
      const o = g && x.po ? x.po() : null;
      return C.esc(offWords(g, o && o.a && o.a["3y"] ? o.a["3y"].alpha : null, first));
    };
    const fig = (x) => limFig(`${C.signed(x.p.a["3y"].alpha, 2)}pp`, signTone(x.p.a["3y"].alpha));
    const bits = got.map((x, j) =>
      j === 0
        ? `${limName(x)} (${limFig(useOf(x.use))} of its limit) returned ${fig(x)} a year against its own benchmark${off(x, true)}`
        : `${limName(x)} (${limFig(useOf(x.use))}) ${fig(x)}${off(x, false)}`
    );
    return `${cap(mgrSpan(got[0].p.a["3y"].w))}, after fees${perfProv() ? ", on provisional figures" : ""}, ${limList(bits)}.`;
  }
  const byUse = (a, b) => (limUse(b) ?? -1) - (limUse(a) ?? -1);

  // Groups another Count would put over a whole-of-portfolio limit, or at or above the share that calls for an
  // assessment, when this one does not: what Count leaves out matters to them. Most used first.
  const COUNT_AS = { all: "With cash counted", nocash: "Without cash", funds: "Counting only what its managers run" };
  const STATUS_RANK = { amber: 1, over: 2 };
  function countFlips(f, rows, over = state.limWhatIf) {
    const now = new Map(rows.map((r) => [r.gi, r]));
    const out = [];
    ["all", "nocash", "funds"]
      .filter((c) => c !== state.limCount)
      .forEach((c) =>
        LIM.wopRows(f.M, f.k, over, c, f.asOf).forEach((x) => {
          const was = now.get(x.gi);
          if ((STATUS_RANK[x.status] || 0) > (STATUS_RANK[was ? was.status : ""] || 0)) out.push({ c, x, was });
        })
      );
    return out.sort((a, b) => (limUse(b.x) ?? 0) - (limUse(a.x) ?? 0));
  }
  function flipWords(f, { c, x, was }) {
    const extra = was ? x.direct - was.direct : 0;
    const where = x.status === "over" ? "over its limit" : `above the ${f.M.amber}% of its limit that calls for an assessment`;
    return (
      `${COUNT_AS[c]}, ${limName(x)} would be ${where}, at ${limFig(useOf(limUse(x)), x.status === "over" ? "behind" : "")}` +
      (c === "all" && extra >= 1e6 ? `, on ${limFig(xAmt(extra))} of cash with its companies` : "") +
      "."
    );
  }

  function limStatement(now) {
    const { f, rows } = now;
    const M = f.M;
    const when = monthEnd(f.month);
    const fum = bn(f.total, 1);
    const ps = [];
    if (!M.configured) {
      const top = rows.slice().sort((a, b) => b.share - a.share).slice(0, 3);
      ps.push(`At ${C.esc(when)}, the largest manager groups across VFMC's ${limFig(fum)} are ${limList(top.map((r) => `${limName(r)}, with ${limFig(pc(r.share))}`))}. Their limits need the framework's figures, which are not set up here.`);
      put("lim-statement", ps.map((p) => `<p>${p}</p>`).join(""));
      return;
    }
    const over = rows.filter((r) => r.status === "over");
    const amber = rows.filter((r) => r.status === "amber");
    const lead = (r) =>
      `${limName(r)}, at ${limFig(pc(r.share))} of VFMC's ${limFig(fum)} against a limit of ${limFig(pc(limLimit(r)))} (${limFig(useOf(limUse(r)), "behind")} of it)` +
      (r.direct >= 0.05 * r.v ? `, counting ${limFig(bn(r.direct))} of securities, cash and derivatives with its companies` : "");
    const near = (r) => `${limName(r)} at ${limFig(useOf(limUse(r)))}`;
    if (over.length) {
      ps.push(`At ${C.esc(when)}, ${countOf(over.length, "manager group")} ${over.length === 1 ? "is" : "are"} over ${over.length === 1 ? "its" : "their"} whole-of-portfolio limit: ${limList(over.map(lead))}.` +
        (amber.length ? ` ${cap(limList(amber.map(near)))} ${amber.length === 1 ? "is" : "are"} above the ${M.amber}% that calls for a qualitative assessment.` : ""));
    } else if (amber.length) {
      ps.push(`At ${C.esc(when)}, no manager group is over its whole-of-portfolio limit, but ${limList(amber.map((r) => `${near(r)} of its limit`))} ${amber.length === 1 ? "is" : "are"} above the ${M.amber}% that calls for a qualitative assessment.`);
    } else if (rows.length) {
      ps.push(`At ${C.esc(when)}, every manager group is below ${M.amber}% of its whole-of-portfolio limit; the closest is ${near(rows[0])} of its limit.`);
    }
    const due = dueWords(M, rows.filter((r) => r.required).map((r) => ({ who: r.name, has: r.assess.length > 0, late: r.overdue })), "whole-of-portfolio limit");
    if (due) ps.push(due);
    const lines = (r) => LIM.groupLines(M, r.gi);
    const g = mcrfGap();
    const perf = perfWords(rows.slice().sort(byUse).map((r) => ({ name: r.name, use: limUse(r), p: perfOf(lines(r), f.k), po: () => perfOff(lines(r), f.k) })), g);
    const contrib = contribWords(f, rows.map((r) => ({ name: r.name, v: r.fum, p: perfOf(lines(r), f.k), po: () => perfOff(lines(r), f.k) })), "the manager groups", g);
    if (g && (perf || contrib)) ps.push(mcrfProvNote(g));
    if (perf) ps.push(perf);
    if (contrib) ps.push(contrib);
    const flips = countFlips(f, rows);
    if (flips.length) ps.push(flips.slice(0, 3).map((x) => flipWords(f, x)).join(" ") + (flips.length > 3 ? ` ${cap(countOf(flips.length - 3, "other group"))} would too.` : ""));
    if (state.limCount !== "nocash") ps.push(C.esc(LIM_COUNT_WORD[state.limCount].trim()));
    put("lim-statement", stmtHtml(ps));
  }

  function acStatement(now) {
    const { f, ac, classes } = now;
    const M = f.M;
    const when = monthEnd(f.month);
    const ps = [];
    const one = (r) => `${limName(r)} in ${C.esc(inLine(r.clsName))}`;
    if (!M.configured) {
      const top = ac.slice().sort((a, b) => b.share - a.share).slice(0, 3);
      ps.push(`At ${C.esc(when)}, the largest shares of an asset class are ${limList(top.map((r) => `${one(r)}, with ${limFig(pc(r.share, 1))}`))}. Their limits need the framework's figures, which are not set up here.`);
      put("ac-statement", ps.map((p) => `<p>${p}</p>`).join(""));
      return;
    }
    const acOver = ac.filter((r) => r.status === "over").sort(byUse);
    const acAmber = ac.filter((r) => r.status === "amber").sort(byUse);
    const acOne = (r) => `${one(r)} (${limFig(useOf(limUse(r)), r.status === "over" ? "behind" : "")})`;
    const nMgr = new Set(ac.map((r) => r.parent)).size;
    const lead = `At ${C.esc(when)}, ${countOf(nMgr, "external manager")} ${nMgr === 1 ? "has limits" : "have limits"} across ${countOf(classes.length, "asset class", "asset classes")}`;
    if (acOver.length || acAmber.length) {
      ps.push(
        `${lead}: ` +
          (acOver.length ? `${limList(acOver.map(acOne))} ${acOver.length === 1 ? "is" : "are"} over ${acOver.length === 1 ? "its limit" : "their limits"}` : "none is over its limit") +
          (acAmber.length
            ? `${acOver.length ? ", and" : ", but"} ${countOf(acAmber.length, "manager")} ${acAmber.length === 1 ? "is" : "are"} above the ${M.amber}% that calls for a qualitative assessment: ${limList(acAmber.slice(0, 4).map(acOne))}${acAmber.length > 4 ? ` and ${acAmber.length - 4} more` : ""}`
            : "") +
          "."
      );
    } else if (ac.length) {
      ps.push(`${lead}, every one below ${M.amber}% of its limit; the closest is ${acOne(ac.slice().sort(byUse)[0])}.`);
    }
    const due = dueWords(M, ac.filter((r) => r.required).map((r) => ({ who: `${r.name} in ${inLine(r.clsName)}`, has: !!r.assess, late: r.overdue })), "asset class limit");
    if (due) ps.push(due);
    const lines = (r) => M.slots[r.si].lines;
    const g = mcrfGap();
    const perf = perfWords(ac.slice().sort(byUse).map((r) => ({ name: `${r.name} in ${inLine(r.clsName)}`, use: limUse(r), p: perfOf(lines(r), f.k, slotScope(M, r)), po: () => perfOff(lines(r), f.k, slotScope(M, r)) })), g);
    const contrib = contribWords(f, ac.map((r) => ({ name: `${r.name} in ${inLine(r.clsName)}`, v: r.v, p: perfOf(lines(r), f.k, slotScope(M, r)), po: () => perfOff(lines(r), f.k, slotScope(M, r)) })), "the external managers", g);
    if (g && (perf || contrib)) ps.push(mcrfProvNote(g));
    if (perf) ps.push(perf);
    if (contrib) ps.push(contrib);
    put("ac-statement", stmtHtml(ps));
  }

  // Over, needing an assessment and within, with the most used: for the framework as a whole on the WoP tab (each line
  // leading to its tab), and class by class on the asset class tab (each class leading to its table).
  const statusCell = (xs, st) => {
    const c = xs.filter((r) => r.status === st).length;
    return `<td${c && st === "over" ? ' class="behind"' : ""}>${c ? `${LIM_MARK[st] || ""}${c}` : '<span class="muted">0</span>'}</td>`;
  };
  function statusLine(label, xs, use, cls = "") {
    const t = xs.slice().sort((a, b) => (use(b) ?? -1) - (use(a) ?? -1))[0];
    const within = xs.filter((r) => r.status !== "over" && r.status !== "amber").length;
    const name = (x) => C.esc(x.short || x.name);
    const who = !t ? ""
      : t.cls ? `<button type="button" class="link-button" data-lcls="${C.esc(t.cls)}">${name(t)}</button>`
      : C.isNum(t.gi) ? `<button type="button" class="link-button" data-lpick="${t.gi}">${name(t)}</button>`
      : name(t);
    return `<tr${cls ? ` class="${cls}"` : ""}><th class="text" scope="row">${label}</th>${statusCell(xs, "over")}${statusCell(xs, "amber")}<td>${within}</td><td class="text">${t ? `${who} <span class="muted">${useOf(use(t))}</span>` : NA}</td></tr>`;
  }
  const STATUS_HEAD = (first) =>
    `<thead><tr><th class="text" scope="col">${first}</th><th scope="col">Over</th><th scope="col">Assess</th><th scope="col">Within</th><th class="text" scope="col">Most used</th></tr></thead>`;
  function limStatus(now) {
    const { f, rows, ac, teams } = now;
    if (!f.M.configured) {
      put("lim-status-table", "");
      return;
    }
    const scored = teams.filter((t) => C.isNum(t.util));
    put(
      "lim-status-table",
      `<caption class="visually-hidden">The framework's limits over, needing a qualitative assessment and within</caption>${STATUS_HEAD("Limit")}<tbody>` +
        statusLine("Whole of portfolio", rows, limUse, "is-current") +
        statusLine(tabLink("mcrf-ac", "Asset class"), ac, limUse) +
        (scored.length ? statusLine(tabLink("mcrf-int", "Internal team"), scored, (t) => t.util) : "") +
        "</tbody>"
    );
  }
  function acStatus(now) {
    const { f, ac, classes } = now;
    if (!f.M.configured) {
      put("ac-status-table", "");
      return;
    }
    put(
      "ac-status-table",
      `<caption class="visually-hidden">Asset class limits over, needing a qualitative assessment and within, class by class</caption>${STATUS_HEAD("Asset class")}<tbody>` +
        classes
          .map((c) => statusLine(`<button type="button" class="link-button" data-lcls="${C.esc(c.key)}">${C.esc(c.name)}</button>`, ac.filter((r) => r.cls === c.key), limUse, c.key === state.limCls ? "is-current" : ""))
          .join("") +
        `</tbody><tfoot>${statusLine("Every class", ac, limUse, "total")}</tfoot>`
    );
  }

  function limBasis(f) {
    const M = f.M;
    const cl = Object.entries(M.clients || {}).map(([nm, v]) => `${nm} ${bn(v[f.k], 1)}`);
    const direct = !f.date
      ? ""
      : state.limCount === "funds"
        ? "Only the money the managers run counts. "
        : state.limCount === "all"
          ? `Securities, cash and derivatives with the groups' companies from VFMC's positions on ${C.dateLabel(f.date)}. `
          : `Securities and derivatives with the groups' companies from VFMC's positions on ${C.dateLabel(f.date)}; cash with them is left out. `;
    put(
      "lim-basis-line",
      C.esc(
        `Exposures at ${monthEnd(f.month)}, in total VFMC FUM of ${bn(f.total, 1)}${cl.length ? ` (${cl.join(", ")})` : ""}, looked through VFMC's trusts to each manager. ` +
          direct +
          `${perfBasis()} Assessments at ${f.M.amber}% of a limit.`
      )
    );
  }

  /* Alpha and tracking error from the Managers tab, beside the limits: over the last 3 months, year and 3 years. */
  // Where they come from and to when, for a basis line.
  const perfBasis = () => {
    const g = mcrfGap();
    return (
      `Alpha and tracking error to ${upTo(mcrfEnd())}${perfProv() ? ", on provisional figures" : ""}, from the Managers tab` +
      (g ? `; the brief gives the official figures to ${C.longMonth(months[g.eo])} beside them.` : ".")
    );
  };
  // While the month the alpha runs to is provisional and its managers' figures carry a gap to confirm (provGap), the
  // gap; null otherwise. The briefs then give the official figures beside the provisional ones, under a note that says
  // why, set in above the alpha sentences in the "As at" note's form, so the limits stay the statement's headline.
  const mcrfGap = () => provGap(mcrfEnd());
  function mcrfProvNote(g) {
    if (!g) return "";
    return (
      `<div class="provisional stmt-note"><p><span class="prov-label">${LIM_MARK.amber}Provisional alpha</span>` +
      C.esc(
        `In ${C.longMonth(months[g.lead])}, the managers' own daily estimates disagree with their asset classes' by ${C.fmt(Math.abs(g.value), 2)}pp of the fund` +
          `${g.top ? `, most of it in ${inLine(g.top.name)}` : ""}. The official figures to ${C.longMonth(months[g.eo])} are in brackets; confirm before quoting. The exposures and limits are official.`
      ) +
      "</p></div>"
    );
  }
  // A statement's paragraphs, with any note among them as it is.
  const stmtHtml = (ps) => ps.map((p) => (p.startsWith("<div") ? p : `<p>${p}</p>`)).join("");
  // The rows' alpha contribution over 3 years at today's sizes, or the same to the last official month (`off`).
  function contribTotal(f, items, off) {
    let t = null;
    items.forEach((x) => {
      const p = off ? (x.po ? x.po() : null) : x.p;
      const a = p && p.a ? p.a["3y"] : null;
      const share = shareOf(f, x.v);
      if (a && C.isNum(a.alpha) && C.isNum(share)) t = (t || 0) + (a.alpha * share) / 100;
    });
    return t;
  }
  // "(official to October 2026: +a.aapp)", or "(official +a.aapp)" after the first, for an alpha figure in a brief.
  const offWords = (g, v, first) => (g && C.isNum(v) ? ` (official${first ? ` to ${C.monthLabel(months[g.eo])}:` : ""} ${C.signed(v, 2)}pp)` : "");
  // A manager's asset-class row takes its other Managers tab lines in the class too, unless it has two limits there (a
  // diversified fund and a co-investment, say), when each keeps to its own lines.
  const slotScope = (M, r) => (M.slots.some((s, si) => si !== r.si && s.parent === r.parent && s.cls === r.cls) ? false : r.cls);
  const PERF_KEYS = ["3m", "1y", "3y"];
  const PERF_WORD = { "3m": "3 months", "1y": "1 year", "3y": "3 years, a year" };
  // The column groups: contributions first, so the return and the risk each manager brings the portfolio sit side by
  // side, then its own alpha and tracking error.
  const PERF_GROUPS = ["Alpha contribution, pp of FUM", "Tracking error scaled by FUM, %", "Alpha after fees, pp", "Tracking error, % a year"];
  // The Managers tab's figures for some exposure lines, over the windows to the month the framework tabs read (mcrfEnd)
  // or `end`; null without it. `scope` is the class their managers' other Managers tab lines must be in to count (null
  // for any, false for none).
  function perfOf(lines, k, scope = null, end = mcrfEnd()) {
    if (!MGR_MODEL || !MGR.active) return null;
    const link = LIM.mgrRecord(LIM_MODEL, MGR_MODEL.lines, lines, k, scope);
    let a = null;
    try {
      a = MGR.active(MGR_MODEL, link.ids, end);
    } catch (err) {
      console.error(err);
    }
    return { ...link, a };
  }
  // The same, to the last official month, while the briefs give the official figures beside the provisional ones.
  const perfOff = (lines, k, scope = null) => {
    const g = mcrfGap();
    return g ? perfOf(lines, k, scope, g.eo) : null;
  };
  // A row's share of total VFMC FUM (per cent): the money it runs for VFMC at the month-end. Alpha times that share is
  // its contribution to the portfolio's alpha, in percentage points of FUM; tracking error times it is what it adds to
  // the portfolio's tracking error on its own, in per cent of FUM.
  const shareOf = (f, v) => (C.isNum(v) && f.total ? (v / f.total) * 100 : null);
  const scaledBy = (v, share) => (C.isNum(v) && C.isNum(share) ? (v * share) / 100 : null);
  const perfSub = () =>
    PERF_KEYS.map((k) => `<th scope="col"${k === "3m" ? ' class="grp"' : ""}><span aria-hidden="true">${k}</span><span class="visually-hidden">${PERF_WORD[k]}</span></th>`).join("");
  // Windows that run into a provisional month are marked so, as the Managers tab's are.
  const perfProv = () => MGR_MODEL && isProv(mcrfEnd());
  const perfHead = (first, extra) =>
    `<thead><tr><td colspan="${2 + extra.length}"></td>${PERF_GROUPS.map((g) => `<th class="group-head grp" colspan="3" scope="colgroup">${g}${perfProv() ? mark("p") : ""}</th>`).join("")}</tr>` +
    `<tr><th class="text" scope="col">${first}</th><th scope="col" title="The money it runs for VFMC, as a share of total VFMC FUM">Managed, of FUM</th>${extra.map((h) => `<th scope="col">${h}</th>`).join("")}${PERF_GROUPS.map(perfSub).join("")}</tr></thead>`;
  const perfCls = (k, tone = "") => {
    const c = [k === "3m" ? "grp" : "", tone].filter(Boolean).join(" ");
    return c ? ` class="${c}"` : "";
  };
  const perfMonths = (x) => (x.partial ? `Over the ${x.n} of its ${x.w.n} months with figures.` : `Over ${x.n} months.`);
  // A row's contributions, alpha and tracking error over each window, each with what it rests on when pointed at.
  function perfCells(who, p, share) {
    if (!p || !p.a || !p.ids.length) return `<td class="text muted grp" colspan="12">${C.esc(p ? "Not on the Managers tab, which covers FCIM and VIF" : "The Managers tab did not load")}</td>`;
    const at = C.isNum(share) ? ` at its ${pc(share, 2)} of FUM` : "";
    const h = (x) => (x.partial ? '<sup class="mark">h</sup>' : "");
    const star = (x) => (C.isNum(x.smooth) ? '<sup class="mark">*</sup>' : "");
    const ir = (x) => (C.isNum(x.ir) ? ` Information ratio ${C.fmt(x.ir, 2)}.` : "");
    const contrib = (k) => {
      const x = p.a[k];
      const v = x ? scaledBy(x.alpha, share) : null;
      if (!C.isNum(v)) return `<td${perfCls(k)}>${NA}</td>`;
      const tip = `${who}: ${C.signed(v, 3)}pp of FUM${x.pa ? " a year" : ""} ${mgrSpan(x.w)}`;
      return `<td${perfCls(k, Math.abs(v) >= 0.0005 ? signTone(v) : "")}>${tipped(C.signed(v, 3), tip, `Its alpha, ${C.signed(x.alpha, 2)}pp${x.pa ? " a year" : ""}${at}. ${perfMonths(x)}`)}${h(x)}</td>`;
    };
    const scaled = (k) => {
      const x = p.a[k];
      const v = x ? scaledBy(x.te, share) : null;
      if (!C.isNum(v)) return `<td${perfCls(k)}>${NA}</td>`;
      const lag = C.isNum(x.smooth) ? ` Allowing for lagged valuations, about ${C.fmt(scaledBy(x.smooth, share), 3)}%.` : "";
      const tip = `${who}: tracking error of ${C.fmt(v, 3)}% of FUM ${mgrSpan(x.w)}`;
      return `<td${perfCls(k)}>${tipped(`${C.fmt(v, 3)}%`, tip, `Its tracking error, ${C.fmt(x.te, 2)}%${at}: what it adds to the portfolio's on its own.${lag}`)}${star(x)}</td>`;
    };
    const alpha = (k) => {
      const x = p.a[k];
      if (!x || !C.isNum(x.alpha)) return `<td${perfCls(k)}>${NA}</td>`;
      const tip = `${who}: ${C.signed(x.alpha, 2)}pp${x.pa ? " a year" : ""} against its own benchmark after fees, ${mgrSpan(x.w)}`;
      return `<td${perfCls(k, toneOf(x.alpha, "period"))}>${tipped(C.signed(x.alpha, 2), tip, `${perfMonths(x)}${ir(x)}`)}${h(x)}</td>`;
    };
    const te = (k) => {
      const x = p.a[k];
      if (!x || !C.isNum(x.te)) return `<td${perfCls(k)}>${NA}</td>`;
      const tip = `${who}: tracking error ${C.fmt(x.te, 2)}% a year ${mgrSpan(x.w)}`;
      const how = C.isNum(x.smooth)
        ? `Lagged valuations understate it; allowing for them, about ${C.fmt(x.smooth, 2)}%.`
        : k === "3m"
          ? "From the three monthly figures alone, so a rough guide."
          : `${perfMonths(x)}${ir(x)}`;
      return `<td${perfCls(k)}>${tipped(`${C.fmt(x.te, 2)}%`, tip, how)}${star(x)}</td>`;
    };
    return PERF_KEYS.map(contrib).join("") + PERF_KEYS.map(scaled).join("") + PERF_KEYS.map(alpha).join("") + PERF_KEYS.map(te).join("");
  }
  const shareCell = (f, who, v) => {
    const s = shareOf(f, v);
    return `<td>${C.isNum(s) ? tipped(pc(s, 2), `${who}: ${pc(s, 2)} of total VFMC FUM`, `${bn(v)} run for VFMC at ${monthEnd(f.month)}, of ${bn(f.total, 1)}.`) : NA}</td>`;
  };
  // One row of an alpha table: its name, its share of FUM, any cells between, then its figures at that share.
  const perfRow = (f, { head, who, v, p, extra = "", cls = "" }) =>
    `<tr${cls ? ` class="${cls}"` : ""}><th class="text" scope="row">${head}</th>${shareCell(f, who, v)}${extra}${perfCells(who, p, shareOf(f, v))}</tr>`;
  // The rows together: their share of FUM; the sum of their alpha contributions; their tracking error scaled by FUM
  // once their risks offset (their figures combined as the Managers tab combines funds, at their share together), with
  // the sum of each one's on hover; and their alpha and tracking error combined. `items` are the rows ({ v, p }) and
  // `all` the figures of all their lines together.
  function perfTotal(f, { label, items, all, blanks = 0 }) {
    const v = items.reduce((t, x) => t + (C.isNum(x.v) ? x.v : 0), 0);
    const share = shareOf(f, v);
    const head = `<tr class="total"><th class="text" scope="row">${C.esc(label)}</th>${shareCell(f, label, v)}${"<td></td>".repeat(blanks)}`;
    if (!all || !all.a || !all.ids.length) return `${head}<td class="grp" colspan="12"></td></tr>`;
    const each = (k, key) => items.map((x) => (x.p && x.p.a && x.p.a[k] ? scaledBy(x.p.a[k][key], shareOf(f, x.v)) : null)).filter(C.isNum);
    const sum = (xs) => xs.reduce((t, x) => t + x, 0);
    const contrib = (k) => {
      const xs = each(k, "alpha");
      if (!xs.length) return `<td${perfCls(k)}>${NA}</td>`;
      const t = sum(xs);
      const tip = `${label}: ${C.signed(t, 3)}pp of FUM${k === "3y" ? " a year" : ""} ${all.a[k] ? mgrSpan(all.a[k].w) : ""}`;
      return `<td${perfCls(k, Math.abs(t) >= 0.0005 ? signTone(t) : "")}>${tipped(C.signed(t, 3), tip, `The sum of each one's contribution${xs.length < items.length ? `; ${xs.length} of the ${items.length} have figures` : ""}.`)}</td>`;
    };
    const scaled = (k) => {
      const x = all.a[k];
      const t = x ? scaledBy(x.te, share) : null;
      if (!C.isNum(t)) return `<td${perfCls(k)}>${NA}</td>`;
      const xs = each(k, "te");
      return `<td${perfCls(k)}>${tipped(`${C.fmt(t, 3)}%`, `${label}: tracking error of ${C.fmt(t, 3)}% of FUM ${mgrSpan(x.w)}, together`, `Their tracking errors partly offset: each one's on its own adds up to ${C.fmt(sum(xs), 3)}%.`)}</td>`;
    };
    const alpha = (k) => {
      const x = all.a[k];
      return x && C.isNum(x.alpha) ? `<td${perfCls(k, toneOf(x.alpha, "period"))}>${tipped(C.signed(x.alpha, 2), `${label}: ${C.signed(x.alpha, 2)}pp${x.pa ? " a year" : ""} against their own benchmarks after fees, ${mgrSpan(x.w)}`, "Their funds and mandates combined by their weights each month.")}</td>` : `<td${perfCls(k)}>${NA}</td>`;
    };
    const te = (k) => {
      const x = all.a[k];
      return x && C.isNum(x.te) ? `<td${perfCls(k)}>${tipped(`${C.fmt(x.te, 2)}%`, `${label}: tracking error ${C.fmt(x.te, 2)}% a year ${mgrSpan(x.w)}, together`, "Their funds and mandates combined by their weights each month.")}</td>` : `<td${perfCls(k)}>${NA}</td>`;
    };
    return `${head}${PERF_KEYS.map(contrib).join("")}${PERF_KEYS.map(scaled).join("")}${PERF_KEYS.map(alpha).join("")}${PERF_KEYS.map(te).join("")}</tr>`;
  }
  // Under a name, how much of the money its returns cover, where that is not all of it.
  const coverSub = (p) => (p && p.ids.length && C.isNum(p.cover) && p.cover < 0.95 ? `<span class="sub">${C.esc(`Returns for ${pc(p.cover * 100, 0)} of it`)}</span>` : "");
  // A limit's use as its status reads it: after its qualitative score where it has one, with the use before on hover.
  const useCell = (r) => {
    const u = useOf(limUse(r));
    const [a, b] =
      r.scoreSrc === "default"
        ? [`${r.name}: ${u} of its limit`, "No qualitative score, so the limit stands as the framework sets it."]
        : [`${r.name}: ${u} of its limit after its score of ${C.fmt(r.score, 1)}`, `${useOf(r.util)} of the limit before the score.`];
    return `<td class="${r.status === "over" ? "behind" : ""}">${LIM_MARK[r.status] || ""}${tipped(u, a, b)}</td>`;
  };
  const perfLegend = () =>
    [
      perfProv() ? `<span class="key"><sup class="mark">p</sup> Provisional: each window runs to ${C.esc(C.longMonth(months[mcrfEnd()]))}, estimated until its official figures are in</span>` : "",
      `<span class="key"><sup class="mark">h</sup> Held for part of the window: over the months it has figures</span>`,
      `<span class="key"><sup class="mark">*</sup> Lagged valuations: point at it for the figure allowing for them</span>`,
      `<span class="key">Point at a figure for what it rests on</span>`,
    ].filter(Boolean).join(" ");
  const perfNotes = (extra) =>
    `<p>${C.esc(
      `Alpha is the return after fees (net of fees 2, before franking credits) against each manager's own benchmark, and tracking error the spread of that difference, a year, as the Managers tab measures them for FCIM and VIF's holdings of the same funds and mandates, to ${upTo(mcrfEnd())}, or to the latest whole month in a part month. Alpha contribution and tracking error scaled by FUM are those figures times the share of total VFMC FUM the row runs at ${monthEnd(limFrame().month)}: what its alpha adds to the portfolio's, and its tracking error as the portfolio feels it on its own, at today's size. They differ from the value added on the Managers tab and the front page, which is against each asset class's benchmark, at the weights held each month, in FCIM and VIF. One year and 3 years match the Managers tab's windows; 3 months is the latest three, its alpha not annualised and its tracking error from three monthly figures, so a rough guide. The information ratio over each window is on hover. ${extra}`
    )}</p>`;
  // The largest rows' return and risk contributions over 3 years ({ name, v, p }), for the chart above each table.
  const perfNow = { wop: null, ac: null, int: null };
  function drawContrib(id, f, items, what) {
    const plot = $(id);
    if (!plot) return;
    const top = (items || []).slice(0, 12);
    if (!top.length || !MGR_MODEL) {
      put(id, "");
      return;
    }
    const W = Math.max(520, Math.round(plot.clientWidth || 820));
    const rows = top.map(({ name, v, p }) => {
      const share = shareOf(f, v);
      const x = p && p.a ? p.a["3y"] : null;
      const c = x ? scaledBy(x.alpha, share) : null;
      const s = x ? scaledBy(x.te, share) : null;
      const part = x && x.partial ? `, over the ${x.n} months it has figures` : "";
      return {
        name: mgrClip(name, 30),
        share: C.isNum(share) ? pc(share, 1) : "",
        c,
        s,
        tipC: C.isNum(c) ? `${name}: ${C.signed(c, 3)}pp of FUM a year over 3 years, its alpha of ${C.signed(x.alpha, 2)}pp at its ${pc(share, 2)} of FUM${part}` : "",
        tipS: C.isNum(s) ? `${name}: tracking error of ${C.fmt(s, 3)}% of FUM over 3 years, its ${C.fmt(x.te, 2)}% at its ${pc(share, 2)} of FUM${part}` : "",
      };
    });
    const words = rows.map((r) => `${r.name}, ${r.share} of FUM, ${C.isNum(r.c) ? `${C.signed(r.c, 2)}pp` : "no figure"} and ${C.isNum(r.s) ? `${C.fmt(r.s, 2)}%` : "no figure"}`);
    put(id, LIM.contribChart({ rows, W, heads: ["Alpha contribution, pp of FUM a year", "Tracking error scaled by FUM, % a year"], label: `${what}, over 3 years, alpha contribution and tracking error scaled by FUM: ${words.join("; ")}.` }));
  }
  // What the rows' alpha over 3 years comes to across the portfolio at today's sizes, and who gives, takes and risks the
  // most, as a sentence: "At today's sizes, the manager groups' alpha over the 3 years to October 2026 comes to +a.aapp
  // of FUM a year: A gives the most, +b.bbpp, and B takes the most away, −c.ccpp; A carries the most tracking error
  // scaled by FUM, d.dd%." Rows held for part of the 3 years count in the whole but are not singled out.
  function contribWords(f, items, who, g = mcrfGap()) {
    const got = items
      .map((x) => ({ ...x, a: x.p && x.p.a ? x.p.a["3y"] : null, share: shareOf(f, x.v) }))
      .filter((x) => x.a && C.isNum(x.a.alpha) && C.isNum(x.share));
    if (!got.length) return "";
    const c = (x) => (x.a.alpha * x.share) / 100;
    const s = (x) => (C.isNum(x.a.te) ? (x.a.te * x.share) / 100 : null);
    const whole = got.filter((x) => !x.a.partial);
    const pick = (xs, by) => (xs.length ? xs.reduce((m, x) => (by(x) > by(m) ? x : m)) : null);
    const best = pick(whole, c);
    const worst = pick(whole, (x) => -c(x));
    const risk = pick(whole.filter((x) => C.isNum(s(x))), s);
    const fig = (v) => limFig(`${C.signed(v, 2)}pp`, Math.abs(v) >= 0.005 ? signTone(v) : "");
    const bits = [];
    if (best && c(best) > 0) bits.push(`${limName(best)} gives the most, ${fig(c(best))}`);
    if (worst && c(worst) < 0) bits.push(`${limName(worst)} takes the most away, ${fig(c(worst))}`);
    const total = got.reduce((t, x) => t + c(x), 0);
    // While the brief gives official figures beside provisional ones, the official total at today's sizes.
    const offTotal = g ? contribTotal(f, items, true) : null;
    return (
      `At today's sizes, ${who}' alpha ${mgrSpan(got[0].a.w)}${perfProv() ? ", on provisional figures," : ""} comes to ${fig(total)} of FUM a year${C.esc(offWords(g, offTotal, true))}` +
      (bits.length ? `: ${bits.join(", and ")}` : "") +
      (risk ? `; ${limName(risk)} ${risk === best ? "also carries" : "carries"} the most tracking error scaled by FUM, ${limFig(pc(s(risk), 2))}` : "") +
      "."
    );
  }

  function limPerf(f, rows) {
    const M = f.M;
    const items = rows
      .filter((r) => limShown(r.gi))
      .sort((a, b) => b.fum - a.fum)
      .map((r) => ({ r, name: r.name, v: r.fum, p: perfOf(LIM.groupLines(M, r.gi), f.k) }));
    perfNow.wop = { f, items };
    const shown = state.limAll || items.length <= 15 || state.limPicked || SORTS.has("lim-perf-table") ? items : items.slice(0, 15);
    put(
      "lim-perf-lede",
      C.esc(
        `What each manager group brings the portfolio, largest first: its alpha contribution and its tracking error scaled by FUM (its alpha and tracking error times its share of total VFMC FUM), then its own alpha after fees and tracking error against its managers' benchmarks, from the Managers tab. A large group adding alpha for moderate risk is concentration that pays; one taking alpha away at high use of its limit is the one to look at first.`
      )
    );
    const which = items.length > 12 ? `12 largest${state.limPicked ? " chosen" : ""} groups` : countOf(items.length, state.limPicked ? "chosen group" : "group");
    put("lim-perf-chart-title", C.esc(`The ${which}: alpha contribution and tracking error scaled by FUM, 3 years`));
    const conf = M.configured;
    const body = shown
      .map(({ r, v, p }) =>
        perfRow(f, {
          head: `<button type="button" class="link-button" data-lpick="${r.gi}">${C.esc(r.name)}</button>${coverSub(p)}`,
          who: r.name,
          v,
          p,
          extra: conf ? useCell(r) : "",
          cls: r.gi === state.limPick ? "is-current" : "",
        })
      )
      .join("");
    const cols = 2 + (conf ? 1 : 0) + 12;
    const more = items.length > 15 ? `<tr class="lim-more"><td colspan="${cols}"><button type="button" class="link-button" data-lall="1" id="lim-perf-more">${state.limAll ? "Show the largest 15" : `Show all ${items.length} groups`}</button></td></tr>` : "";
    const all = perfOf(items.flatMap((x) => LIM.groupLines(M, x.r.gi)), f.k);
    put(
      "lim-perf-table",
      `<caption class="visually-hidden">Manager groups' alpha contribution, tracking error scaled by FUM, alpha after fees and tracking error over 3 months, 1 year and 3 years</caption>${perfHead("Manager group", conf ? ["Use"] : [])}<tbody>${body}${more}</tbody>` +
        (items.length ? `<tfoot>${perfTotal(f, { label: state.limPicked ? `The ${countOf(items.length, "chosen group")}` : `All ${items.length} groups`, items, all, blanks: conf ? 1 : 0 })}</tfoot>` : "")
    );
    put("lim-perf-legend", perfLegend());
    put("lim-perf-notes", perfNotes("A group's figures combine its managers' funds and mandates by their weights each month, those it ran earlier in the window among them. The total's tracking error is the groups' together, which is less than the sum of each one's, as their risks partly offset."));
  }

  // How a group's limit is built: its exposure in each category, at that category's limit.
  function limMix(r) {
    const by = new Map();
    r.parts.forEach((p) => {
      const key = `${p.liquid ? "liquid" : "illiquid"}${p.fof ? ", fund of funds" : ""}`;
      const x = by.get(key) || { v: 0, limit: p.limit };
      x.v += p.v;
      by.set(key, x);
    });
    return [...by.entries()].map(([k, x]) => `${bn(x.v)} ${k} at ${pc(x.limit, 2)}`).join("; ");
  }
  const KIND_SHORT = { fum: "Managed", securities: "Securities", deposits: "Cash and deposits", derivatives: "Derivatives" };
  // A group's exposure in three: what its managers run for VFMC, what VFMC is owed on derivatives with its companies,
  // and what its companies issue that VFMC holds (shares and bonds, and cash with them when Count says With cash).
  const LIM_SPLIT = {
    direct: { name: "Direct manager", lower: "run by its managers for VFMC" },
    deriv: { name: "Via derivatives", lower: "owed to VFMC on derivatives with its companies" },
    issue: { name: "Via issuance", lower: "in shares, bonds and cash its companies issue" },
  };
  const limSplit = (parts) => ({
    direct: parts.get("fum") || 0,
    deriv: parts.get("derivatives") || 0,
    issue: (parts.get("securities") || 0) + (parts.get("deposits") || 0),
  });
  const limSegs = (s) => [
    { v: s.direct, cls: "ub-direct" },
    { v: s.deriv, cls: "ub-deriv" },
    { v: s.issue, cls: "ub-issue" },
  ];
  const limSplitTip = (s, r) =>
    Object.keys(LIM_SPLIT)
      .filter((k) => s[k])
      .map((k) => `${LIM_SPLIT[k].name} ${Math.abs(s[k]) >= 1e8 ? bn(s[k]) : mn(s[k])}, ${useOf((r.util * s[k]) / r.v)} of the limit`)
      .join(" · ");

  // Qualitative scores: where one comes from (a for an asset class team's assessment, s for a score set in the
  // configuration, w for a what-if), what it rests on, and the assessment behind a row.
  const SCORE_MARK = { "what-if": "w", set: "s", assessed: "a" };
  const scoreMark = (r) => SCORE_MARK[r.scoreSrc === "classes" ? r.scoreVia : r.scoreSrc] || "s";
  const monYear = (ym) => C.longMonth(ym).replace(/^(\w{3})\w*/, "$1");
  const assessBasis = (a) =>
    a.less ? `The workbook's total takes ${C.fmt(a.less, 0)} off the average of its ${a.n} criteria (${C.fmt(a.average, 2)}), as its template does.` : `The average of its ${a.n} criteria.`;
  // Why an assessment may not be the right one for its manager and class, or not the latest: short and long forms.
  function assessChecks(a, name) {
    const say = {
      initials: (c) => [`Matched by initials`, `Matched to ${name} because the workbook's name for the manager, “${c.label}”, is its initials.`],
      held: () => [`Class inferred`, `The workbook does not name the asset class; it is taken as the only one ${name} is held in.`],
      text: () => [`Class inferred`, `The workbook does not name the asset class; it is taken from the funds and asset class its commentary speaks of.`],
      others: (c) => [`Also names ${limList(c.names)}`, `The sheet also names ${limList(c.names)} above its columns: it may have been copied from another manager's template.`],
      blank: (c) => [`Total counts an empty column`, `The workbook's total also counts ${limList(c.names)}, which holds no scores.`],
      table: () => [`Scores only`, `Scores alone, from a table across managers, with no commentary.`],
      ref: () => [`For reference`, `Kept for reference only: ${name} has a full assessment with commentary for this asset class, which the tab uses.`],
      plain: () => [`Possibly a draft`, `Its total is the plain average where the other set of scores takes 1 off, as the template does; it is taken as the earlier draft.`],
      twin: (c) => [`Two sets of scores`, `Another set of scores for ${name} in this asset class is in the same sheet (column ${limList(c.cols)}).`],
    };
    const out = (a.checks || []).filter((c) => say[c.k]).map((c) => say[c.k](c));
    if (!a.sources.some((s) => s.present)) out.push([`No longer in a workbook`, `No workbook in the folder holds it now; it is kept on record.`]);
    return out;
  }
  function scoreTip(r, what) {
    if (r.scoreSrc === "what-if") return [`${what}: ${C.fmt(r.score, 1)}, a what-if`, "Nothing here is saved; put the scores back under “One manager group up close”."];
    if (r.scoreSrc === "set") return [`${what}: ${C.fmt(r.score, 1)}, set in data/mcrf_config.json`, "A score set there wins over the asset class teams' assessments."];
    if (r.scoreSrc === "assessed") {
      const a = r.assess;
      return [`${what}: ${C.fmt(a.score, 2)}, assessed ${C.dateLabel(a.date)}`, `${assessBasis(a)} From ${a.sources[0].file}.`];
    }
    const cls = CLASS_NAME();
    const mix = (r.mix || [])
      .slice(0, 5)
      .map((m) => `${LIM_MODEL.parents[m.parent].name} in ${inLine(cls.get(m.cls) || m.cls)} ${C.fmt(m.score, 1)} (${pc(m.w * 100, 0)})`);
    const rest = C.isNum(r.cover) && r.cover < 0.995 ? ` They cover ${pc(r.cover * 100, 0)} of its exposure; the rest takes their average.` : "";
    if ((r.mix || []).length === 1) return [`${what}: ${C.fmt(r.score, 2)}, its one assessment applied to all its exposure`, `${mix[0]}.${rest}`];
    return [`${what}: ${C.fmt(r.score, 2)}, its managers' scores weighted by exposure`, `${mix.join("; ")}${(r.mix || []).length > 5 ? "; and more" : ""}.${rest}`];
  }
  // A score opens the assessments behind it (ids) under the group up close, or, where none is on file, its what-if
  // scores there.
  const scoreCell = (r, what, ids = []) => {
    if (r.scoreSrc === "default")
      return C.isNum(r.gi)
        ? `<button type="button" class="link-button is-muted" data-lpick="${r.gi}" data-lgo="lim-whatif" data-tip="${C.esc(`${what}: none on file, so 5, which leaves the limit as it is`)}" data-tip2="Select to try a score under One manager group up close.">5</button>`
        : '<span class="muted">5</span>';
    const [a, b] = scoreTip(r, what);
    if (!C.isNum(r.gi)) return `${tipped(C.fmt(r.score, 1), a, b)}<sup class="mark">${scoreMark(r)}</sup>`;
    const go = ids.length ? `data-aid="${ids.join(",")}"` : 'data-lgo="lim-whatif"';
    const tip2 = `${b} Select to see ${ids.length ? `the assessment${ids.length > 1 ? "s" : ""}` : "its scores"} in full.`;
    return `<button type="button" class="link-button" data-lpick="${r.gi}" ${go} data-tip="${C.esc(a)}" data-tip2="${C.esc(tip2)}">${C.fmt(r.score, 1)}</button><sup class="mark">${scoreMark(r)}</sup>`;
  };
  // The line under a row's status: its assessment, which opens it in full, or that one is due and none is on file. An
  // overdue review's amber ring sits inside the link, so the two keep to one line.
  function assessSub(f, r, list) {
    const bits = [];
    let link = "";
    const ring = r.overdue ? LIM_MARK.amber : "";
    if (list.length) {
      const last = list.reduce((x, y) => ((y.stamp || y.date) > (x.stamp || x.date) ? y : x));
      const text = `Assessed ${monYear(last.month)}${list.length === 1 && r.scoreSrc === "assessed" ? `, ${C.fmt(last.score, 1)}` : ""}${r.overdue ? "; review overdue" : ""}`;
      if (C.isNum(r.gi)) link = `<button type="button" class="link-button" data-lpick="${r.gi}" data-aid="${list.map((a) => a.id).join(",")}">${ring}${C.esc(text)}</button>`;
      else bits.push(text);
    } else if (r.required && f.M.assess) {
      if (C.isNum(r.gi)) link = `<button type="button" class="link-button" data-lpick="${r.gi}" data-lgo="lim-assess-heading">None on file</button>`;
      else bits.push("None on file");
    }
    if (r.review) bits.push(r.review);
    return link || bits.length ? `<span class="sub">${!link ? ring : ""}${link}${link && bits.length ? " · " : ""}${C.esc(bits.join(" · "))}</span>` : "";
  }
  const scoreKeys = (rows) => {
    const used = new Set(rows.filter((r) => r.scoreSrc !== "default").map(scoreMark));
    return [["a", "Assessed by the asset class team"], ["s", "Score set"], ["w", "What-if"]]
      .filter(([m]) => used.has(m))
      .map(([m, t]) => `<sup class="mark">${m}</sup> ${t}`)
      .join(" &nbsp;");
  };

  /* What a figure is made of. A group's Direct manager, Derivatives and Issuance figures open beneath its row: the
     funds and mandates its managers run, its derivative contracts with the cash held against them, or the securities
     and cash its companies issue that VFMC holds. A row each, with what it is and where it is held, largest first,
     summed by asset class or type above (each sum shows its rows alone), and totals that come back to the figure. The
     same tables sit under the group up close. */
  const X_SHOWN = 12;
  const X_TITLE = { direct: "direct manager exposure", deriv: "exposure via derivatives", issue: "exposure via issuance" };
  const X_FILE = { direct: "managers", deriv: "derivatives", issue: "issuance" };
  const X_COUNT = { nocash: "Without cash", all: "With cash", funds: "Managed only" };
  const X_WHY = {
    managed: ["Managed only", "Count says Managed only, so only what its managers run counts."],
    cash: ["Cash", "Cash with its companies (deposits, bank bills and certificates of deposit) counts only when Count says With cash."],
    net: ["Nets to nothing", "Its companies' holdings in this asset class net to nothing, so none of them counts."],
  };
  const X_CASH = { deposits: "Cash or deposit", collateral: "Collateral", margin: "Futures margin" };
  // What a derivative's value moves with.
  const X_UNDER = {
    "FX FORWARD": "Currency", "SWAP CRCCY": "Currency", "SWAP OIS": "Interest rates", "SWAP IRATE": "Interest rates", IRFUT: "Interest rates",
    IRF: "Interest rates", SWAPTION: "Interest rates", "FIXINT FUT": "Bonds", "FIXINT OPT": "Bonds", SWAPINFL: "Inflation",
    "EQUITY FUT": "Equity index", "EQUITY OPT": "Equity index", CDS: "Credit", "SWAP TRS": "Total return",
  };
  const xDash = '<span class="muted">–</span>';
  const xSum = (xs) => xs.reduce((t, x) => t + x, 0);
  const xM = (v) => (C.isNum(v) ? C.fmt(v / 1e6, 2) : NA);
  const xAmt = (v) => (Math.abs(v) >= 1e9 ? bn(v) : mn(v, Math.abs(v) < 1e6 ? 2 : 1));
  const xKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const xDate = (iso) => (iso ? `${Number(iso.slice(8, 10))} ${C.monthName(iso.slice(0, 7))} ${iso.slice(0, 4)}` : "");
  const xWhen = (f) => (f.date ? C.dateLabel(f.date) : monthEnd(f.month));
  const lowerFirst = (s) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
  // The description, where it says more than the name.
  const xDesc = (x) => (x.ds && !xKey(x.nm).includes(xKey(x.ds)) && !xKey(x.ds).includes(xKey(x.nm)) ? x.ds : "");
  // Names the Data Layer gives in capitals, in title case: corporate suffixes stay in capitals, and words the manager
  // groups' own names spell with inner capitals keep that spelling (taken from the data, so no name is in the code).
  const X_UPPER = new Set(["AG", "SA", "NA", "NV", "BV", "AB", "AS", "ASA", "SE", "SPA", "PLC", "LLC", "LP", "LLP", "UK", "US", "USA", "AU", "NZ", "VFMC", "ASX", "ETF", "FX", "II", "III", "IV", "NCD", "FRN",
    "AUD", "USD", "EUR", "GBP", "JPY", "NZD", "CAD", "CHF", "HKD", "SGD", "CNY", "CNH", "SEK", "NOK", "DKK", "KRW", "INR", "ZAR", "MXN", "BRL", "IDR", "TWD"]);
  const X_SMALL = new Set(["and", "of", "the", "for", "de", "la", "du", "des", "van", "von"]);
  // Short words without vowels are initials (such as "XYZ"), except these abbreviations.
  const X_ABBR = new Set(["ltd", "grp", "mgmt", "hldg", "hldgs"]);
  let xCasing = null;
  function nameCase(s) {
    const t = cleanName(s || "");
    if (!/[A-Z]{2}/.test(t) || /[a-z]/.test(t)) return t;
    // A short name of initials, one or two words of four letters or fewer, stays in capitals.
    const words = t.trim().split(/\s+/);
    if (words.length <= 2 && words.every((w) => w.replace(/[^A-Za-z]/g, "").length <= 4)) return t;
    if (!xCasing) {
      xCasing = new Map();
      [...LIM_MODEL.groups.map((g) => g.name), ...LIM_MODEL.parents.map((p) => p.name)].forEach((n) =>
        String(n)
          .split(/[^A-Za-z0-9]+/)
          .forEach((w) => /[a-z]/.test(w) && /[A-Z].*[A-Z]/.test(w) && xCasing.set(w.toLowerCase(), w))
      );
    }
    return t.toLowerCase().replace(/[a-z0-9']+/g, (w, at) => {
      if (xCasing.has(w)) return xCasing.get(w);
      if (X_UPPER.has(w.toUpperCase()) || /\d/.test(w) || (w.length <= 4 && !/[aeiouy]/.test(w) && !X_ABBR.has(w))) return w.toUpperCase();
      if (at > 0 && X_SMALL.has(w)) return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    });
  }
  const xHeld = (x) => {
    const h = x.h || [];
    if (!h.length) return xDash;
    const n = Math.max(x.nh || 0, h.length);
    if (n === 1) return C.esc(h[0]);
    const list = h.slice(0, 12).join("; ") + (n > 12 ? `; and ${n - 12} more` : "");
    return `${C.esc(h[0])}<span class="sub">${tipped(C.esc(`and ${countOf(n - 1, "other")}`), `Held in ${countOf(n, "portfolio")}${x.n > 1 ? ` as ${x.n} positions` : ""}, most held first`, `${list}.`)}</span>`;
  };
  const xHeldCsv = (x) => [...(x.h || []), ...((x.nh || 0) > (x.h || []).length ? [`and ${x.nh - x.h.length} more`] : [])].join("; ");
  const xCcy = (x) => {
    const cs = String(x.cc || "").split(", ").filter(Boolean);
    if (!cs.length) return xDash;
    return cs.length <= 3 ? C.esc(cs.join(", ")) : tipped(C.esc(`${cs.slice(0, 2).join(", ")} +${cs.length - 2}`), `${cs.length} currencies`, `${cs.join(", ")}.`);
  };
  // An asset class as the dashboard names it (the class the limits use), with the Data Layer's own wording beneath where
  // it differs, and the sub-class where that says more than the class and type do.
  const xTerms = (s) => new Set(String(s || "").toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4).map((w) => w.replace(/s$/, "")));
  // A contract held only in the whole-of-portfolio trades is the overlay's, whatever class the Data Layer gives it.
  const xWoP = (x) => x.k === "derivatives" && (x.h || []).length > 0 && x.h.every((h) => /\bwhole of portfolio\b/i.test(h));
  const xClsName = (x, names) => (xWoP(x) && names.has("OV") ? names.get("OV") : names.get(x.c) || x.cd || x.c || "");
  const xCls = (x, names) => {
    if (!x.c && !x.cd) return xDash;
    const nm = xClsName(x, names);
    const said = xTerms(`${nm} ${POS_TYPE[x.ty] || ""} ${X_CASH[x.k] || ""}${/^FX |CRCCY/.test(x.ty || "") ? " foreign exchange" : ""}`);
    const dl = x.cd && xKey(x.cd) !== xKey(nm) ? `Data Layer: ${x.cd}` : "";
    const sub = [dl, x.sc && ![...xTerms(x.sc)].every((w) => said.has(w)) ? x.sc : ""].filter(Boolean).join(" · ");
    return `${C.esc(nm)}${sub ? `<span class="sub">${C.esc(sub)}</span>` : ""}`;
  };
  // Why a holding is left out under Count, in a word and in full: a discount security its companies issue is cash.
  const xWhy = (x) => {
    if (!x.why) return null;
    if (x.why === "cash" && x.k === "securities")
      return ["Bank bill or NCD", "A discount security its companies issue (a bank bill, certificate of deposit or commercial paper) is cash, which counts only when Count says With cash."];
    return X_WHY[x.why];
  };
  const xType = (x) => {
    const t = POS_TYPE[x.ty] || x.ty || "";
    if (x.k === "collateral" || x.k === "margin") return `${C.esc(X_CASH[x.k])}${t ? `<span class="sub">${C.esc(t)}</span>` : ""}`;
    const sub = x.il ? "Illiquid" : x.k === "securities" && LIM.rowCash(x) ? "Cash" : "";
    return `${C.esc(t || X_CASH[x.k] || "")}${sub ? `<span class="sub">${sub}</span>` : ""}`;
  };
  const xUnder = (x) => {
    let u = X_UNDER[x.ty] || "";
    if (x.ty === "SWAP TRS" && /msci|s&p|asx|index|world|equit/i.test(x.nm || "")) u = "Equity index";
    const cs = String(x.cc || "").split(", ").filter(Boolean);
    return u ? `${u}${cs.length && cs.length <= 3 ? ` · ${cs.join("/")}` : ""}` : "";
  };
  // A contract's name, or, where only the largest items are on file, what a counterparty's total is of.
  const xContract = (x) => (x.agg ? `All ${lowerFirst(POS_TYPE[x.ty] || x.ty || "contracts")}` : x.nm || "");

  // The rows behind a figure: the group's funds and mandates, or its companies' positions.
  function xData(f, r, which) {
    const M = f.M;
    if (which !== "direct") return LIM.exposureItems(M, r.gi, f.k, which, state.limCount);
    const rows = LIM.groupLines(M, r.gi)
      .map((li) => ({ ln: M.lines[li], v: M.lines[li].v[f.k] }))
      .filter((x) => x.v > 0)
      .sort((a, b) => b.v - a.v);
    const cell = xSum(rows.map((x) => x.v));
    return { which, fine: true, rows, cell, total: cell, rest: null };
  }
  // Whether a figure has anything behind it to open.
  function xHas(f, r, which) {
    if (which === "direct") return r.fum > 0;
    const d = f.M.groups[r.gi].direct;
    const n = (a) => Math.abs((a && a[f.k]) || 0);
    if (!d) return false;
    return which === "issue" ? n(d.securities) + n(d.deposits) >= 1 : n(d.mtm) + n(d.collateral) + n(d.margin) + n(d.notional) >= 1;
  }
  // Rows summed by a key (an asset class, or a type), largest first.
  function xSums(rows, key, note = null) {
    const by = new Map();
    rows.forEach((x) => {
      const k = key(x);
      const g = by.get(k) || { key: k, rows: [], v: 0, nt: 0 };
      g.rows.push(x);
      g.v += x.v;
      g.nt += x.nt || 0;
      by.set(k, g);
    });
    return [...by.values()].map((g) => ({ ...g, n: g.rows.length, note: note ? note(g) : "" })).sort((a, b) => Math.abs(b.v) - Math.abs(a.v) || b.nt - a.nt);
  }
  // The sums as a row of buttons, each showing its rows alone, and All.
  function xStrip(id, sums, label, chosen, fig) {
    if (sums.length < 2) return "";
    const b = (k, html, on) => `<button type="button" class="lim-x-chip" data-lxf="${C.esc(k)}" data-lxt="${id}" aria-pressed="${on}">${html}</button>`;
    return (
      `<div class="lim-x-sum" role="group" aria-label="${C.esc(`${label}: select one to show its rows alone`)}"><span class="lim-x-sum-label">${C.esc(label)}</span>` +
      b("", "All", !chosen) +
      sums
        .map((g) =>
          b(g.key, `${C.esc(g.key)} <span class="lim-x-sum-n">(${g.n})</span> <span class="lim-x-sum-v">${C.esc(fig(g))}</span>${g.note ? ` <span class="lim-x-sum-note">${C.esc(g.note)}</span>` : ""}`, chosen === g.key)
        )
        .join("") +
      "</div>"
    );
  }

  // A figure's rows as a table (id names it, so its sort holds), with the sums above it and totals that come back to
  // the figure.
  function xTable(f, r, which, id) {
    const M = f.M;
    const d = xData(f, r, which);
    if (!d || (!d.rows.length && !d.rest)) return null;
    const names = CLASS_NAME();
    const of = (v) => pc((v / f.total) * 100, 3);
    // A row's part of the group's use of its limit, as its status reads it (after any score): the use in proportion to
    // the row's share of the group's exposure, as the bar's colours split it.
    const U = limUse(r);
    const lim = M.configured && C.isNum(U) && r.v > 0;
    const use = (v) => {
      const u = (U * v) / r.v;
      return `${C.fmt(u, Math.abs(u) < 10 ? 1 : 0)}%`;
    };
    const th = (t, cls = "") => `<th${cls ? ` class="${cls}"` : ""} scope="col">${t}</th>`;
    let chosen = state.limXF.get(id) || "";
    const shown = (rows) => (state.limXAll.has(id) || SORTS.has(id) ? rows : rows.slice(0, X_SHOWN));
    const more = (rows, cols) =>
      rows.length > X_SHOWN && !SORTS.has(id)
        ? `<tr class="lim-more"><td class="text" colspan="${cols}"><button type="button" class="link-button" data-lxall="${id}">${state.limXAll.has(id) ? `Show the largest ${X_SHOWN}` : `Show all ${rows.length}`}</button></td></tr>`
        : "";
    const alone = (sums, cols, noun, all) => {
      const g = chosen ? sums.find((x) => x.key === chosen) : null;
      return g
        ? `<tr class="lim-x-shown"><th class="text" scope="row" colspan="${cols}">${C.esc(`Showing ${g.key} alone: ${countOf(g.n, noun)} of ${all}. The totals below are for all of them.`)}</th></tr>`
        : "";
    };
    let head;
    let body;
    let foot;
    let strip = "";
    let tail = "";
    if (which === "issue") {
      const key = (x) => xClsName(x, names);
      const sums = xSums(d.rows, key, (g) =>
        g.rows.every((x) => !x.counted) ? "not counted" : g.rows.some((x) => !x.counted) ? `${xAmt(xSum(g.rows.filter((x) => x.counted).map((x) => x.v)))} counted` : ""
      );
      if (!sums.some((g) => g.key === chosen)) chosen = "";
      strip = xStrip(id, sums, "By asset class", chosen, (g) => xAmt(g.v));
      const rows = chosen ? d.rows.filter((x) => key(x) === chosen) : d.rows;
      const cols = lim ? 12 : 11;
      head = [th("Security", "text"), th("Issuer", "text"), th("Type", "text"), th("Asset class", "text"), th("Held in", "text"), th("Currency", "text"), th("Coupon"), th("Maturity"), th("$m"), th("Of FUM"), lim ? th("Use of limit") : "", th("Counts", "text")].join("");
      body =
        shown(rows)
          .map((x) => {
            const desc = xDesc(x);
            const why = xWhy(x);
            const name =
              x.k === "securities"
                ? `${desc ? tipped(C.esc(x.nm || ""), x.nm || "", desc) : C.esc(x.nm || "")}${x.id ? `<span class="sub">${C.esc(x.id)}</span>` : ""}`
                : `${C.esc(x.nm || "")}${x.ds ? `<span class="sub">${C.esc(nameCase(x.ds))}</span>` : ""}`;
            return (
              `<tr${x.counted ? "" : ' class="is-out"'}><th class="text" scope="row">${name}</th>` +
              `<td class="text who">${x.is ? C.esc(nameCase(x.is)) : xDash}${x.co || x.se ? `<span class="sub">${C.esc([x.co, x.se].filter(Boolean).join(" · "))}</span>` : ""}</td>` +
              `<td class="text kind">${xType(x)}</td><td class="text cls">${xCls(x, names)}</td><td class="text held">${xHeld(x)}</td><td class="text">${xCcy(x)}</td>` +
              `<td>${C.isNum(x.cp) ? `${Number(x.cp.toFixed(3))}%` : xDash}</td><td>${x.mt ? xDate(x.mt) : xDash}</td>` +
              `<td>${xM(x.v)}</td><td>${of(x.v)}</td>${lim ? `<td>${x.counted ? use(x.v) : xDash}</td>` : ""}` +
              `<td class="text">${why ? tipped(C.esc(`No: ${why[0].charAt(0).toLowerCase()}${why[0].slice(1)}`), `Left out: ${why[0].charAt(0).toLowerCase()}${why[0].slice(1)}`, why[1]) : "Yes"}</td></tr>`
            );
          })
          .join("") + more(rows, cols);
      const listed = xSum(d.rows.map((x) => x.v));
      const out = listed + (d.rest ? d.rest.v : 0) - d.cell;
      const first = d.rows.find((x) => x.why);
      const line = (label, v, u = "", cls = "") =>
        `<tr${cls ? ` class="${cls}"` : ""}><th class="text" scope="row" colspan="8">${label}</th><td>${xM(v)}</td><td>${of(v)}</td>${lim ? `<td>${u}</td>` : ""}<td></td></tr>`;
      foot =
        alone(sums, cols, "holding", d.rows.length) +
        (d.rest || Math.abs(out) >= 5000 ? line(C.esc(`${d.rest ? "Listed" : "All"}: ${countOf(d.rows.length, "holding")}`), listed) : "") +
        (d.rest ? line(C.esc(d.rest.n ? `Not listed: ${countOf(d.rest.n, "smaller holding")}` : "Not listed: the rest"), d.rest.v) : "") +
        (Math.abs(out) >= 5000 ? line(tipped(C.esc("Less: left out under Count"), `Left out under Count: ${mn(out)}`, (first ? xWhy(first) : X_WHY.cash)[1]), -out) : "") +
        line(C.esc("Counted: the Issuance figure"), d.cell, d.cell ? use(d.cell) : "", "total");
    } else if (which === "deriv") {
      const contracts = d.rows.filter((x) => x.k === "derivatives");
      const cash = d.rows.filter((x) => x.k !== "derivatives");
      const key = (x) => POS_TYPE[x.ty] || x.ty || "Other";
      const sums = xSums(contracts, key);
      if (!sums.some((g) => g.key === chosen)) chosen = "";
      strip = xStrip(id, sums, "By type", chosen, (g) => `${xAmt(g.nt)} notional, ${xAmt(g.v)} value`);
      const rows = chosen ? contracts.filter((x) => key(x) === chosen) : contracts;
      const cols = 11;
      head = [th("Contract", "text"), th("Counterparty", "text"), th("Type", "text"), th("Underlying", "text"), th("Asset class", "text"), th("Held in", "text"), th("Currency", "text"), th("Maturity"), th("Positions"), th("Notional, $m"), th("Value, $m")].join("");
      const row = (x) =>
        `<tr${x.k === "derivatives" ? "" : ' class="lim-cash"'}><th class="text" scope="row">${C.esc(x.k === "derivatives" ? xContract(x) : x.nm || "")}${x.k !== "derivatives" && x.ds ? `<span class="sub">${C.esc(nameCase(x.ds))}</span>` : ""}</th>` +
        `<td class="text who">${x.is ? C.esc(nameCase(x.is)) : xDash}</td><td class="text kind">${xType(x)}</td><td class="text und">${xUnder(x) ? C.esc(xUnder(x)) : xDash}</td><td class="text cls">${xCls(x, names)}</td>` +
        `<td class="text held">${xHeld(x)}</td><td class="text">${xCcy(x)}</td><td>${x.mt ? xDate(x.mt) : xDash}</td>` +
        `<td>${C.isNum(x.n) ? C.fmt(x.n, 0) : xDash}</td><td>${x.nt ? xM(x.nt) : xDash}</td><td>${xM(x.v)}</td></tr>`;
      body = rows.length ? shown(rows).map(row).join("") + more(rows, cols) : `<tr class="empty-row"><td class="text muted" colspan="${cols}">No contracts listed.</td></tr>`;
      // The cash held against the contracts sits apart, beneath them, and does not sort with them.
      tail = cash.length ? `<tbody class="lim-x-cash"><tr class="lim-x-subhead"><th class="text" scope="colgroup" colspan="${cols}">Cash held against the contracts</th></tr>${cash.map(row).join("")}</tbody>` : "";
      const line = (label, nt, v, cls = "") =>
        `<tr${cls ? ` class="${cls}"` : ""}><th class="text" scope="row" colspan="9">${label}</th><td>${C.isNum(nt) ? xM(nt) : ""}</td><td>${xM(v)}</td></tr>`;
      const why =
        state.limCount === "funds"
          ? "Count says Managed only, so nothing here counts."
          : "VFMC owes as much as it is owed, or more, after collateral and margin, so nothing counts.";
      const share = d.cell > 0 ? `: ${pc((d.cell / f.total) * 100, 3)} of FUM${lim ? `, ${use(d.cell)} of the limit used` : ""}` : "";
      foot =
        alone(sums, cols, "contract", contracts.length) +
        (d.rest ? line(C.esc(d.rest.n ? `Not listed: ${countOf(d.rest.n, "smaller contract")}` : "Not listed: the rest"), d.rest.nt, d.rest.v) : "") +
        line(C.esc(d.fine ? `Marked to market: ${countOf(contracts.length, "contract")}${d.rest ? " and the rest" : ""}` : "Marked to market"), d.notional, d.mtm) +
        (d.collateral ? line(C.esc("Collateral"), null, d.collateral) : "") +
        (d.margin ? line(C.esc("Futures margin"), null, d.margin) : "") +
        line(C.esc(d.owed >= 0 ? "Owed to VFMC after collateral and margin" : "Owed by VFMC after collateral and margin"), null, d.owed, "lim-x-step") +
        (Math.abs(d.owed - d.cell) >= 5000 ? line(tipped(C.esc("Not counted"), "Not counted", why), null, d.cell - d.owed) : "") +
        line(C.esc(`Counted: the Derivatives figure${share}`), null, d.cell, "total");
    } else {
      const cols = lim ? 8 : 7;
      head = [th("Manager", "text"), th("Fund or mandate", "text"), th("Asset class", "text"), th("Limit type", "text"), th("$m"), th("Of FUM"), lim ? th("Use of limit") : "", th("Of the class")].join("");
      body =
        shown(d.rows)
          .map((x) => {
            const ln = x.ln;
            const cv = (M.cls.get(ln.cls) || { v: [] }).v[f.k];
            const type = ln.type ? `${C.esc(LIM.TYPE_NAME[ln.type])}${ln.typeSrc === "inferred" ? '<sup class="mark">i</sup>' : ""}` : '<span class="muted">none</span>';
            return (
              `<tr><th class="text" scope="row">${C.esc(M.parents[ln.parent].name)}</th><td class="text who">${C.esc(ln.name)}</td>` +
              `<td class="text cls">${C.esc(names.get(ln.cls) || ln.cls)}</td><td class="text kind">${type}<span class="sub">${ln.liquid ? "Liquid" : "Illiquid"}</span></td>` +
              `<td>${xM(x.v)}</td><td>${of(x.v)}</td>${lim ? `<td>${use(x.v)}</td>` : ""}<td>${cv ? pc((x.v / cv) * 100, 1) : NA}</td></tr>`
            );
          })
          .join("") + more(d.rows, cols);
      foot = `<tr class="total"><th class="text" scope="row" colspan="4">${C.esc("Counted: the Direct manager figure")}</th><td>${xM(d.cell)}</td><td>${of(d.cell)}</td>${lim ? `<td>${use(d.cell)}</td>` : ""}<td></td></tr>`;
    }
    return {
      d,
      html:
        strip +
        `<div class="table-wrap"><table class="data lim-xt" id="${id}"><caption class="visually-hidden">${C.esc(`${r.name}: ${X_TITLE[which]}, what it is made of`)}</caption>` +
        `<thead><tr>${head}</tr></thead><tbody>${body}</tbody>${tail}<tfoot>${foot}</tfoot></table></div>`,
    };
  }
  // What a figure's rows are, in a sentence.
  function xWords(f, r, which, d) {
    if (which === "direct")
      return `${r.name}'s managers run ${xAmt(d.cell)} for VFMC through ${countOf(d.rows.length, "fund or mandate", "funds and mandates")} at ${monthEnd(f.month)}.`;
    const when = xWhen(f);
    if (which === "issue") {
      const sec = d.rows.filter((x) => x.k === "securities").length;
      const cashRows = d.rows.filter((x) => x.k !== "securities");
      const ccys = new Set(cashRows.map((x) => x.cc).filter(Boolean)).size;
      const cash = cashRows.length ? (!d.fine ? "its cash accounts in total" : ccys ? `cash in ${countOf(ccys, "currency", "currencies")}` : countOf(cashRows.length, "cash holding")) : "";
      const what = [sec ? countOf(sec, "security", "securities") : "", cash].filter(Boolean).join(" and ");
      const out =
        state.limCount === "funds"
          ? "none of it counts, as Count says Managed only"
          : d.cell
            ? Math.abs(d.cell - d.total) < 5000
              ? "all of it counts"
              : `${xAmt(d.cell)} of it counts`
            : "none of it counts";
      return `VFMC holds ${xAmt(d.total)} in ${what}${d.rest ? " and more" : ""} with ${r.name}'s companies at ${when}; ${out}.`;
    }
    const contracts = d.rows.filter((x) => x.k === "derivatives");
    const top = xSums(contracts, (x) => POS_TYPE[x.ty] || x.ty || "Other").sort((a, b) => b.nt - a.nt)[0];
    const big = top && d.notional > 0 && top.nt / d.notional >= 0.5 ? `, ${pc((top.nt / d.notional) * 100, 0)} of it in ${lowerFirst(top.key)}` : "";
    const what = d.fine ? countOf(contracts.length, "derivative contract") : `${countOf(contracts.length, "counterparty total")} by type of contract`;
    const owed =
      d.owed > 0
        ? `VFMC is owed ${xAmt(d.owed)}${d.cell ? ", which counts" : ", which Count leaves out"}`
        : d.owed < 0
          ? `VFMC owes ${xAmt(-d.owed)}, so nothing counts`
          : "nothing is owed either way";
    if (!contracts.length && !d.rest) return `VFMC has no derivative contracts with ${r.name}'s companies at ${when}; after the collateral and margin with them, ${owed}.`;
    return `VFMC has ${what}${d.rest ? " and more" : ""} with ${r.name}'s companies at ${when}: ${xAmt(d.mtm)} marked to market on a notional ${xAmt(d.notional)}${big}. After collateral and margin, ${owed}.`;
  }
  // Where a figure's rows come from, and, for derivatives, how they move the group's limit.
  function xNote(f, r, which, d) {
    if (which === "direct")
      return "Funds and mandates at the month-end, looked through VFMC's trusts. Use of limit splits the group's use (after any score, as its status reads) in proportion to each row's exposure, as the bar's colours do.";
    const src = d.fine
      ? `Every position at ${xWhen(f)} from the Data Layer's IBOR holdings: a security held in several portfolios is one row, Held in naming them, most held first, and cash is one row a currency.`
      : `${xWhen(f)} has only its 12 largest items on file (each a security, or a counterparty's total of one type), with the rest summed; the next update keeps every position for the latest three month-ends.`;
    if (which === "issue") return `${src} The asset class is the Data Layer's. Units in funds the group manages count as money it runs, not here.`;
    let lift = "";
    const dp = (r.parts || []).find((p) => p.kind === "derivatives");
    if (dp && f.M.configured && C.isNum(r.limit) && C.isNum(dp.limit)) {
      const others = (r.parts || []).filter((p) => p.kind !== "derivatives");
      const v = xSum(others.map((p) => p.v));
      const without = v > 0 && others.every((p) => C.isNum(p.limit)) ? xSum(others.map((p) => p.v * p.limit)) / v : null;
      if (C.isNum(without) && Math.abs(without - r.limit) >= 0.005)
        lift = ` What VFMC is owed counts at the limit for liquid, individual exposure, ${pc(dp.limit)} of FUM, so with it the group's limit is ${pc(r.limit)}, against ${pc(without)} without.`;
    }
    return `${src} A contract's value is its mark to market, both legs together, and its asset class the Data Layer's (a swap's, its receiving leg's); its notional is the size of the trade, for scale.${lift}`;
  }
  // A figure's rows, with what they are, a CSV of every row and, beneath a row, a button to close them.
  function xBlock(f, r, which, id, inline) {
    const t = xTable(f, r, which, id);
    if (!t) return `<p class="lim-x-none">${C.esc(`Nothing ${X_TITLE[which].replace(/^exposure /, "")} for ${r.name} at ${xWhen(f)}.`)}</p>`;
    const acts =
      `<div class="lim-x-acts"><button type="button" class="link-button" data-lxcsv="${which}" data-lrow="${r.gi}">Download CSV</button>` +
      (inline ? `<button type="button" class="link-button" data-lx="${which}" data-lrow="${r.gi}" data-lxclose="1">Close</button>` : "") +
      "</div>";
    const title = inline ? `<strong>${C.esc(`${r.name}: ${X_TITLE[which]}.`)}</strong> ` : "";
    return (
      `<div class="lim-x${inline ? " is-inline" : ""}"${inline ? ` id="lim-x-region" role="region" aria-label="${C.esc(`${r.name}: ${X_TITLE[which]}`)}"` : ""}>` +
      `<div class="lim-x-head"><p class="lim-x-title">${title}${C.esc(xWords(f, r, which, t.d))}</p>${acts}</div>${t.html}<p class="lim-x-note">${C.esc(xNote(f, r, which, t.d))}</p></div>`
    );
  }
  // Every row behind a figure as a CSV file: the group, month-end, positions date and Count on each row, all that is
  // known of each position, and the totals that come back to the figure at the foot.
  function xCsv(f, r, which) {
    const d = xData(f, r, which);
    if (!d) return;
    const names = CLASS_NAME();
    const share = (v) => Number(((v / f.total) * 100).toFixed(6));
    const U = limUse(r);
    const useOf2 = (v) => (f.M.configured && C.isNum(U) && r.v > 0 ? Number(((U * v) / r.v).toFixed(4)) : "");
    const ctx = { "Manager group": r.name, "Month-end": f.month, "Positions date": f.date || "", Count: X_COUNT[state.limCount] };
    let head;
    let first;
    let rows = [];
    let foot = [];
    if (which === "issue") {
      first = "Security";
      head = ["Security", "Description", "ISIN or ticker", "Issuer", "Country of risk", "Sector", "Type", "Liquidity", "Cash", "Asset class", "Asset class (Data Layer)", "Sub-class", "Held in", "Portfolios", "Positions", "Currency", "Coupon (%)", "Maturity", "Value ($)", "Of total FUM (%)", "Use of limit (%)", "Counts", "Why not"];
      rows = d.rows.map((x) => ({
        Security: x.nm || "", Description: x.ds || "", "ISIN or ticker": x.id || "", Issuer: nameCase(x.is || ""), "Country of risk": x.co || "", Sector: x.se || "",
        Type: POS_TYPE[x.ty] || x.ty || "", Liquidity: x.il ? "Illiquid" : "Liquid", Cash: LIM.rowCash(x) ? "Yes" : "No", "Asset class": xClsName(x, names), "Asset class (Data Layer)": x.cd || "", "Sub-class": x.sc || "",
        "Held in": xHeldCsv(x), Portfolios: x.nh || "", Positions: x.n || "", Currency: x.cc || "", "Coupon (%)": C.isNum(x.cp) ? x.cp : "", Maturity: x.mt || "",
        "Value ($)": x.v, "Of total FUM (%)": share(x.v), "Use of limit (%)": x.counted ? useOf2(x.v) : "", Counts: x.counted ? "Yes" : "No", "Why not": xWhy(x) ? xWhy(x)[1] : "",
      }));
      const listed = xSum(d.rows.map((x) => x.v));
      const out = listed + (d.rest ? d.rest.v : 0) - d.cell;
      foot = [
        { [first]: "Total listed", "Value ($)": listed },
        ...(d.rest ? [{ [first]: d.rest.n ? `${d.rest.n} smaller holdings, not listed` : "The rest, not listed", "Value ($)": d.rest.v }] : []),
        ...(Math.abs(out) >= 5000 ? [{ [first]: "Less: left out under Count", "Value ($)": -out }] : Math.abs(out) >= 1 ? [{ [first]: "Rounding", "Value ($)": -out }] : []),
        { [first]: "Counted: the Issuance figure", "Value ($)": d.cell, "Of total FUM (%)": share(d.cell), "Use of limit (%)": useOf2(d.cell) },
      ];
    } else if (which === "deriv") {
      first = "Contract";
      head = ["Contract", "Counterparty", "Kind", "Type", "Underlying", "Asset class", "Asset class (Data Layer)", "Sub-class", "Held in", "Portfolios", "Positions", "Currencies", "Maturity", "Notional ($)", "Value ($)", "Of total FUM (%)", "In the counted net"];
      rows = d.rows.map((x) => ({
        Contract: x.k === "derivatives" ? xContract(x) : x.nm || "", Counterparty: nameCase(x.is || ""), Kind: x.k === "derivatives" ? "Contract" : X_CASH[x.k], Type: POS_TYPE[x.ty] || x.ty || "",
        Underlying: xUnder(x), "Asset class": xClsName(x, names), "Asset class (Data Layer)": x.cd || "", "Sub-class": x.sc || "", "Held in": xHeldCsv(x), Portfolios: x.nh || "", Positions: x.n || "", Currencies: x.cc || "",
        Maturity: x.mt || "", "Notional ($)": x.nt || "", "Value ($)": x.v, "Of total FUM (%)": share(x.v), "In the counted net": d.cell > 0 ? "Yes" : "No",
      }));
      foot = [
        ...(d.rest ? [{ [first]: d.rest.n ? `${d.rest.n} smaller contracts, not listed` : "The rest, not listed", "Notional ($)": d.rest.nt || "", "Value ($)": d.rest.v }] : []),
        { [first]: "Marked to market", "Notional ($)": d.notional, "Value ($)": d.mtm },
        { [first]: "Collateral", "Value ($)": d.collateral },
        { [first]: "Futures margin", "Value ($)": d.margin },
        { [first]: "Owed to VFMC after collateral and margin", "Value ($)": d.owed },
        ...(Math.abs(d.owed - d.cell) >= 5000 ? [{ [first]: "Not counted", "Value ($)": d.cell - d.owed }] : Math.abs(d.owed - d.cell) >= 1 ? [{ [first]: "Rounding", "Value ($)": d.cell - d.owed }] : []),
        { [first]: "Counted: the Derivatives figure", "Value ($)": d.cell, "Of total FUM (%)": share(d.cell) },
      ];
    } else {
      first = "Manager";
      head = ["Manager", "Fund or mandate", "Asset class", "Limit type", "Limit type set or inferred", "Liquidity", "Value ($)", "Of total FUM (%)", "Use of limit (%)", "Of the class (%)"];
      rows = d.rows.map((x) => {
        const cv = (f.M.cls.get(x.ln.cls) || { v: [] }).v[f.k];
        return {
          Manager: f.M.parents[x.ln.parent].name, "Fund or mandate": x.ln.name, "Asset class": names.get(x.ln.cls) || x.ln.cls, "Limit type": x.ln.type ? LIM.TYPE_NAME[x.ln.type] : "",
          "Limit type set or inferred": x.ln.typeSrc || "", Liquidity: x.ln.liquid ? "Liquid" : "Illiquid", "Value ($)": x.v, "Of total FUM (%)": share(x.v), "Use of limit (%)": useOf2(x.v),
          "Of the class (%)": cv ? Number(((x.v / cv) * 100).toFixed(4)) : "",
        };
      });
      foot = [{ [first]: "Counted: the Direct manager figure", "Value ($)": d.cell, "Of total FUM (%)": share(d.cell), "Use of limit (%)": useOf2(d.cell) }];
    }
    const cols = [...Object.keys(ctx), ...head];
    const line = (o) => cols.map((c) => (c in ctx ? ctx[c] : c in o ? o[c] : ""));
    const slug = r.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    saveCsv([cols, ...rows.map(line), ...foot.map(line)], `mcrf-${slug}-${X_FILE[which]}-${f.date || f.month}.csv`);
  }

  // A row's use of its limit as its status reads it: after its score, where it is scored, with the use of the base limit
  // beneath (the share an assessment is due from applies to that).
  function useTd(M, r, base) {
    const scored = r.scoreSrc !== "default";
    const u = limUse(r);
    const a = scored ? `${r.name}: ${useOf(u)} of its limit after its score of ${C.fmt(r.score, 1)}` : `${r.name}: ${useOf(u)} of its limit`;
    const b = scored
      ? `${useOf(r.util)} of its base limit of ${base}. A qualitative assessment is due from ${M.amber}% of the base limit; the status reads the use after the score.`
      : `A qualitative assessment is due from ${M.amber}% of the limit.`;
    return `<td class="${r.status === "over" ? "behind" : ""}">${tipped(useOf(u), a, b)}${scored ? `<span class="sub nw">${C.esc(`${useOf(r.util)} before score`)}</span>` : ""}</td>`;
  }

  function limWop(f, every) {
    const M = f.M;
    const rows = every.filter((r) => limShown(r.gi));
    const all = state.limAll || rows.length <= 15 || state.limPicked || SORTS.has("lim-wop-table");
    const shown = all ? rows : rows.slice(0, 15);
    const what =
      state.limCount === "funds"
        ? "what its managers run for VFMC"
        : state.limCount === "all"
          ? "what its managers run for VFMC, the securities and deposits VFMC holds with its companies, and what VFMC is owed on derivatives with them"
          : "what its managers run for VFMC, the shares and bonds VFMC holds in its companies, and what VFMC is owed on derivatives with them; cash with them is left out unless Count says With cash";
    put(
      "lim-wop-lede",
      `Each manager group's exposure across every asset class (${C.esc(what)}) as a share of total VFMC FUM, against a limit weighted by where that exposure sits: liquid or not, an individual manager or a fund of funds. From ${M.amber}% of a limit a qualitative assessment is due; over it, ${C.esc(limGov(M, "wop"))}. Select a group to see it up close.`
    );
    const conf = M.configured;
    // The score columns show once any group is scored: by an assessment, in the configuration or as a what-if.
    const scoredAny = conf && rows.some((r) => r.scoreSrc !== "default");
    const head =
      `<thead><tr><th class="text" scope="col">Manager group</th><th scope="col">Direct manager, $m</th><th scope="col">Derivatives, $m</th><th scope="col">Issuance, $m</th><th scope="col">Total exposure, $m</th><th scope="col">Of FUM</th>` +
      (conf ? `<th scope="col">Base limit</th><th class="bar-cell" scope="col">Use of limit</th><th scope="col">Use</th><th class="text" scope="col">Assessment</th>` : "") +
      (scoredAny ? `<th scope="col">Score</th><th scope="col">Limit after score</th>` : "") +
      `</tr></thead>`;
    const cols = 6 + (conf ? 4 : 0) + (scoredAny ? 2 : 0);
    // Every exposure in $m to one decimal, so a row's parts visibly add up to its total.
    const m1 = (v) => C.fmt(v / 1e6, 1);
    const body = shown
      .map((r) => {
        const g = M.groups[r.gi];
        const parents = g.parents.map((pi) => M.parents[pi].name).filter((nm) => nm !== r.name);
        const sub = parents.length ? parents.join(", ") : "";
        const parts = r.parts.reduce((m, p) => m.set(p.kind, (m.get(p.kind) || 0) + p.v), new Map());
        const expTip = [...parts.entries()].map(([k, v]) => `${KIND_SHORT[k]} ${C.money(v)}`).join(" · ");
        const split = limSplit(parts);
        const open = state.limX && state.limX.gi === r.gi ? state.limX.which : null;
        // Each part of its exposure opens beneath the row to what it is made of; a part with nothing behind it is a dash.
        const part = (v, k) => {
          if (!xHas(f, r, k)) return v ? tipped(m1(v), `${r.name}: ${C.money(v)} ${LIM_SPLIT[k].lower}`) : '<span class="muted">–</span>';
          const issue = k === "issue" ? `: ${[["securities", parts.get("securities")], ["deposits", parts.get("deposits")]].filter(([, x]) => x).map(([q, x]) => `${KIND_SHORT[q]} ${C.money(x)}`).join(" · ")}` : "";
          const a = v ? `${r.name}: ${C.money(v)} ${LIM_SPLIT[k].lower}` : `${r.name}: nothing ${LIM_SPLIT[k].lower} counts`;
          const b = `${v ? `${pc((v / r.v) * 100, 0)} of its exposure${issue}. ` : ""}Select to see what it is made of.`;
          return `<button type="button" class="lim-xbtn${v ? "" : " is-nil"}" data-lx="${k}" data-lrow="${r.gi}" aria-expanded="${open === k}" data-tip="${C.esc(a)}" data-tip2="${C.esc(b)}">${CHEVRON}<span>${v ? m1(v) : "nil"}</span></button>`;
        };
        const st = r.status;
        const cur = [r.gi === state.limPick ? "is-current" : "", open ? "is-open" : ""].filter(Boolean).join(" ");
        return (
          `<tr${cur ? ` class="${cur}"` : ""}><th class="text" scope="row"><button type="button" class="link-button" data-lpick="${r.gi}">${C.esc(r.name)}</button>${sub ? `<span class="sub">${C.esc(sub)}</span>` : ""}</th>` +
          `<td>${part(split.direct, "direct")}</td><td>${part(split.deriv, "deriv")}</td><td>${part(split.issue, "issue")}</td>` +
          `<td>${tipped(m1(r.v), `${r.name}: ${C.money(r.v)} at ${monthEnd(f.month)}`, expTip)}</td><td>${pc(r.share)}</td>` +
          (conf
            ? `<td>${C.isNum(r.limit) ? tipped(pc(r.limit), `Base limit ${pc(r.limit)} of FUM`, limMix(r)) : NA}</td>` +
              `<td class="bar-cell">${tipped(LIM.utilBar({ util: r.util, adjUtil: r.scoreSrc === "default" ? null : r.utilAdj, amber: M.amber, segs: limSegs(split) }), `${r.name}: ${useOf(r.util)} of its base limit`, limSplitTip(split, r))}</td>` +
              useTd(M, r, pc(r.limit)) +
              `<td class="text lim-as-cell">${LIM_MARK[st] || ""}${LIM_WORD[st]}${assessSub(f, r, r.assess)}</td>`
            : "") +
          (scoredAny
            ? `<td>${scoreCell(r, `${r.name}'s score`, r.assess.map((a) => a.id))}</td>` +
              `<td${r.scoreSrc === "default" && C.isNum(r.limit) ? ` data-csv="${pc(r.limit)}"` : ""}>${r.scoreSrc === "default" ? '<span class="muted">as base</span>' : pc(r.adj)}</td>`
            : "") +
          `</tr>` +
          (open ? `<tr class="depth-1 lim-x-row"><td colspan="${cols}">${xBlock(f, r, open, `lim-x-${open}`, true)}</td></tr>` : "")
        );
      })
      .join("");
    const more = rows.length > 15 ? `<tr class="lim-more"><td colspan="${cols}"><button type="button" class="link-button" data-lall="1" id="lim-wop-more">${state.limAll ? "Show the largest 15" : `Show all ${rows.length} groups`}</button></td></tr>` : "";
    put("lim-wop-table", `<caption class="visually-hidden">Manager groups' whole-of-portfolio exposures and limits</caption>${head}<tbody>${body}${more}</tbody>`);
    put(
      "lim-wop-legend",
      conf
        ? Object.keys(LIM_SPLIT).map((k) => `<span class="key"><span class="lim-swatch ub-${k}" aria-hidden="true"></span>${LIM_SPLIT[k].name}</span>`).join(" ") +
            ` <span class="key">${LIM_MARK.over}Over the limit</span> <span class="key">${LIM_MARK.amber}At or above ${M.amber}%: assess</span> <span class="key"><svg width="14" height="10" aria-hidden="true"><line class="ub-amber" x1="7" x2="7" y1="0" y2="10"/></svg>${M.amber}% of the limit</span> <span class="key"><svg width="14" height="10" aria-hidden="true"><line class="ub-limit" x1="7" x2="7" y1="0" y2="10"/></svg>The limit</span>` +
            (scoredAny
              ? ` <span class="key"><svg width="14" height="10" aria-hidden="true"><line class="ub-adj" x1="7" x2="7" y1="0" y2="10"/></svg>The limit a score moves it to</span> <span class="key">${scoreKeys(rows)}</span>`
              : ` <span class="key">No group is scored yet: every limit is the quantitative one. Try a score under “One manager group up close”.</span>`)
        : ""
    );
    const linked = M.groups.filter((g) => g.linked).length;
    put(
      "lim-wop-notes",
      `<p>${C.esc(
        `A group is a manager's owner: managers it owns count together (${linked} groups are set up in data/manager_groups.json), with the shares and bonds of its companies and what VFMC is owed on derivatives with them after collateral and margin. Cash with its companies (deposits, and the bank bills and certificates of deposit they issue) counts only when Count says With cash. Securities held inside external pooled funds are not visible, so are not counted. The securities, cash and derivatives with a group's companies count against the framework's limit for an individual manager at their liquidity (liquid, unless a security is illiquid), so they can lift the group's blended limit as well as its exposure; this awaits confirmation. Use of a limit is the group's share of FUM over its limit; the bar runs to 120% of the limit. A group's score is its managers' assessed scores, weighted by where its exposure sits: one assessment applies to its whole-of-portfolio limit as well as its asset class limit, and exposure no assessment covers takes the average of those that do. The parts of a group's exposure are each rounded to $0.1m, so they can differ from the total by $0.1m.`
      )}</p>`
    );
  }

  // A score out of 10 as a short bar, with the average (5) marked.
  const scoreBar = (s) =>
    `<svg class="sb" viewBox="0 0 50 8" width="50" height="8" aria-hidden="true" focusable="false"><rect class="sb-track" x="0" y="2" width="50" height="4" rx="1"/><rect class="sb-fill" x="0" y="2" width="${(Math.max(0, Math.min(10, s)) * 5).toFixed(1)}" height="4" rx="1"/><line class="sb-mid" x1="25" x2="25" y1="0" y2="8"/></svg>`;
  const frac = (w) => (Math.abs(w - 1 / 3) < 0.01 ? "⅓" : Math.abs(w - 2 / 3) < 0.01 ? "⅔" : Math.abs(w - 0.5) < 0.01 ? "half" : pc(w * 100, 0));

  // A group's qualitative assessments up close: for each of its managers' asset classes, the assessment in force (or,
  // if none is yet, the first made after the month shown), which opens to its criteria, scores and commentary, with
  // the versions before it beneath. What is open stays open as the page redraws.
  function limAssessHtml(f, r, ac) {
    const M = f.M;
    const A = M.assess;
    const g = M.groups[r.gi];
    const name = C.esc(r.name);
    if (!A) return `<p class="lim-as-none">${C.esc("No qualitative assessments are on record. Set assessments.folder in data/mcrf_config.json to the asset class teams' folder and update the data.")}</p>`;
    const clsName = CLASS_NAME();
    const mine = LIM.assessList(M, f.asOf).filter((a) => g.parents.includes(a.p));
    const byKey = new Map();
    mine.forEach((a) => {
      const k = `${a.p}|${a.cls}`;
      if (!byKey.has(k)) byKey.set(k, []);
      byKey.get(k).push(a);
    });
    const held = (p, cls) => (M.byParent.get(p) || []).reduce((s, li) => s + (M.lines[li].cls === cls && M.lines[li].v[f.k] > 0 ? M.lines[li].v[f.k] : 0), 0);
    const keys = [...byKey.keys()].sort((x, y) => {
      const [px, cx] = x.split("|");
      const [py, cy] = y.split("|");
      return held(Number(py), cy) - held(Number(px), cx);
    });
    const body = (a, lim) => {
      const low = a.items.filter((it) => C.isNum(it[1]) && it[1] < 5).map((it) => `${A.criteria[it[0]].name} (${C.fmt(it[1], 1)})`);
      const after = lim ? LIM.adjustClass(lim.pre, a.score, lim.band) : null;
      const effect = !lim
        ? ""
        : Math.abs(a.score - LIM.NEUTRAL) < 1e-9
          ? ` It leaves the asset-class limit at ${pc(lim.pre, 1)} of the class.`
          : ` It ${a.score > LIM.NEUTRAL ? "raises" : "lowers"} the asset-class limit from ${pc(lim.pre, 1)} to ${pc(after, 1)} of the class, within a band of ${lim.band} points either way.`;
      const rule =
        A.score === "average"
          ? a.less
            ? ` The tab uses the average, ${C.fmt(a.average, 2)}, as the framework (section 3.7) sets out.`
            : ""
          : a.less
            ? ` The framework (section 3.7) takes the average; the tab keeps the workbook's total.`
            : "";
      const held1 = a.clsFrom === "held" ? ` The workbook does not name the asset class; it is the only one ${M.parents[a.p].name} is held in.` : "";
      const meta = `${assessBasis(a)}${rule}${effect}${held1}${low.length ? ` Below average (under 5): ${low.join("; ")}.` : ""}`;
      const notes = a.items.some((it) => it[3]);
      const table =
        `<div class="table-wrap"><table class="data lim-crit"><caption class="visually-hidden">${C.esc(`${M.parents[a.p].name}, ${clsName.get(a.cls) || a.cls}: each consideration's score and commentary`)}</caption>` +
        `<thead><tr><th class="text" scope="col">Consideration</th><th scope="col">Score</th><th class="text" scope="col">Assessment</th>${notes ? '<th class="text" scope="col">Note in the workbook</th>' : ""}</tr></thead><tbody>` +
        a.items
          .map(([ci, s, text, note]) => {
            const c = A.criteria[ci] || { name: "", cat: "", why: "" };
            const label = c.why ? tipped(C.esc(c.name), c.name, c.why) : C.esc(c.name);
            return (
              `<tr><th class="text wrap" scope="row">${label}${c.cat ? `<span class="sub">${C.esc(c.cat)}</span>` : ""}</th>` +
              `<td class="lim-crit-score">${C.isNum(s) ? `${s < 5 ? LIM_MARK.amber : ""}${C.fmt(s, s % 1 ? 1 : 0)}${scoreBar(s)}` : '<span class="muted">Not scored</span>'}</td>` +
              `<td class="text wrap">${text ? C.esc(text) : '<span class="muted">No commentary</span>'}</td>` +
              (notes ? `<td class="text wrap lim-crit-note">${C.esc(note)}</td>` : "") +
              "</tr>"
            );
          })
          .join("") +
        `<tr class="total"><th class="text" scope="row">Total</th><td>${C.fmt(a.score, 2)}</td><td class="text">${C.esc(a.less ? `Average ${C.fmt(a.average, 2)}, less ${C.fmt(a.less, 0)}` : `Average of ${a.n} scores`)}</td>${notes ? "<td></td>" : ""}</tr></tbody></table></div>`;
      const s0 = a.sources[0];
      const gone = !a.sources.some((s) => s.present);
      const src =
        `From ${s0.file}, sheet ${s0.sheet}, column ${s0.col}${s0.asAt ? `, with figures as at ${C.dateLabel(s0.asAt)}` : ""}.` +
        (a.sources.length > 1 ? ` The same scores and commentary are also in ${limList(a.sources.slice(1).map((s) => `${s.file} (${s.sheet})`))}.` : "") +
        (gone ? " No workbook in the folder holds it now; it is kept on record." : "");
      const checks = assessChecks(a, M.parents[a.p].name);
      const check = checks.length
        ? `<p class="lim-as-check">${LIM_MARK.amber}<strong>May not be the correct or latest assessment.</strong> ${C.esc(checks.map((c) => c[1]).join(" "))}</p>`
        : "";
      return `${check}<p class="lim-as-meta">${C.esc(meta)}</p>${table}<p class="lim-as-src">${C.esc(src)}</p>`;
    };
    const summary = (a, lead) => {
      const due =
        a.state === "later"
          ? `Made after ${monthEnd(f.month)}: in force from ${C.longMonth(a.month)}`
          : a.state === "earlier"
            ? "Since replaced"
            : a.state === "ref"
              ? "Scores for reference"
              : a.overdue
              ? `Annual review overdue since ${C.longMonth(a.due)}`
              : `Annual review by ${C.longMonth(a.due)}`;
      return (
        `<summary>${lead ? `<span class="lim-as-what"><span class="lim-as-cls">${C.esc(clsName.get(a.cls) || a.cls)}</span><span class="lim-as-who">${C.esc(M.parents[a.p].name)}</span></span>` : ""}` +
        `<span class="lim-as-score"><span class="fig">${C.fmt(a.score, 1)}</span> of 10</span>` +
        `<span class="lim-as-when">Assessed ${C.esc(C.dateLabel(a.date))}</span>` +
        `<span class="lim-as-due">${a.overdue ? LIM_MARK.amber : ""}${C.esc(due)}</span></summary>`
      );
    };
    const blocks = keys.map((k) => {
      const xs = byKey.get(k);
      const head = xs.find((a) => a.state === "inForce") || xs.filter((a) => a.state === "later").slice(-1)[0] || xs[0];
      const rest = xs.filter((a) => a !== head);
      const row = ac.find((x) => x.parent === head.p && x.cls === head.cls);
      const lim = row && row.lim && C.isNum(row.lim.pre) ? row.lim : null;
      const open = (a) => (state.limAssessOpen.has(a.id) ? " open" : "");
      return (
        `<details class="lim-as${head.state === "later" ? " is-later" : ""}" data-aid="${head.id}"${open(head)}>${summary(head, true)}${body(head, lim)}` +
        (rest.length
          ? `<div class="lim-as-old"><p class="lim-as-oldhead">${rest.length === 1 ? "Another version" : `${countOf(rest.length, "other version")}`} on record</p>` +
            rest.map((b) => `<details class="lim-as lim-as-prev" data-aid="${b.id}"${open(b)}>${summary(b, false)}${body(b, lim)}</details>`).join("") +
            "</div>"
          : "") +
        "</details>"
      );
    });
    const docs = (A.documents || []).filter((d) => d.p.some((pi) => g.parents.includes(pi)));
    const docLine = docs.length ? `<p class="lim-as-src">${C.esc(`Also on file: ${limList(docs.map((d) => `${d.file} (${C.longMonth(d.date.slice(0, 7))})`))}.`)}</p>` : "";
    if (!blocks.length) {
      // Whether one is due: for its whole-of-portfolio limit, or for any asset class limit it uses at or above the share.
      const dueAc = ac.filter((x) => x.gi === r.gi && x.required && !x.assess);
      const why = [
        r.required ? `its whole-of-portfolio use is at or above ${M.amber}% of its quantitative limit` : "",
        ...dueAc.map((x) => `it uses ${useOf(x.util)} of its ${inLine(clsName.get(x.cls) || x.cls)} limit`),
      ].filter(Boolean);
      return `<p class="lim-as-none">${C.esc(`No qualitative assessment of ${r.name} is on file${why.length ? `; one is due, as ${why.length > 1 ? `${why.slice(0, -1).join(", ")} and ${why[why.length - 1]}` : why[0]}` : ""}.`)}</p>${docLine}`;
    }
    let lead = "";
    if (r.scoreSrc === "classes" && r.scoreVia === "assessed") {
      const comb = (A.combined || []).filter((c) => c.g === r.gi && c.date.slice(0, 7) <= f.asOf).sort((x, y) => y.date.localeCompare(x.date))[0];
      const one = (r.mix || []).length === 1 ? r.mix[0] : null;
      lead = one
        ? `Its whole-of-portfolio score is the same, ${C.fmt(r.score, 2)}: one assessment applies to both its ${C.esc(inLine(clsName.get(one.cls) || one.cls))} limit and its whole-of-portfolio limit, across all its exposure.`
        : `Its whole-of-portfolio score, ${C.fmt(r.score, 2)}, weights each manager's assessed score by where ${name}'s exposure sits at ${C.esc(monthEnd(f.month))}, as section 3.7 sets out; exposure no assessment covers takes their average.` +
          (comb ? ` The workbook of ${C.esc(C.longMonth(comb.date.slice(0, 7)))} combined them as ${comb.parts.map((q) => `${frac(q.w)} ${C.esc(inLine(clsName.get(q.cls) || q.header || ""))}`).join(" and ")}: ${C.fmt(comb.score, 2)}.` : "");
    }
    return `${lead ? `<p class="lim-as-lead">${lead}</p>` : ""}${blocks.join("")}${docLine}`;
  }

  // One group up close: its facts, where its exposure sits, its managers, its companies' securities and derivatives,
  // what-if scores and its record.
  let limSliders = "";
  function limDrill(f, rows, ac) {
    const M = f.M;
    const sel = $("lim-pick-select");
    const opts = rows
      .filter((r) => limShown(r.gi) || r.gi === state.limPick)
      .sort(byUse)
      .map((r) => `<option value="${r.gi}">${C.esc(r.name)}${M.configured ? ` · ${useOf(limUse(r))}` : ""}</option>`)
      .join("");
    if (sel.dataset.k !== `${f.k}|${state.limCount}|${opts.length}`) {
      sel.innerHTML = opts;
      sel.dataset.k = `${f.k}|${state.limCount}|${opts.length}`;
    }
    const r = rows.find((x) => x.gi === state.limPick);
    if (!r) {
      ["lim-drill-facts", "lim-drill-lede", "lim-drill-parts", "lim-drill-assess", "lim-drill-perf", "lim-drill-lines", "lim-drill-issue", "lim-drill-deriv", "lim-drill-notes"].forEach((id) => put(id, ""));
      return;
    }
    sel.value = String(r.gi);
    const g = M.groups[r.gi];
    const fact = (label, value, cls = "") => `<div><dt>${C.esc(label)}</dt><dd${cls ? ` class="${cls}"` : ""}>${value}</dd></div>`;
    const lastAssess = r.assess.length ? r.assess.reduce((x, y) => ((y.stamp || y.date) > (x.stamp || x.date) ? y : x)) : null;
    const scoreFrom = { "what-if": "what-if", set: "set", assessed: "assessed", classes: r.scoreVia === "what-if" ? "what-if" : r.scoreVia === "set" ? "set" : "assessed" }[r.scoreSrc];
    put(
      "lim-drill-facts",
      fact("Exposure", C.esc(xAmt(r.v))) +
        fact("Of total FUM", C.esc(pc(r.share))) +
        (M.configured
          ? fact("Base limit", C.esc(`${pc(r.limit)} (${useOf(r.util)} used)`)) +
            fact("Score", C.esc(r.scoreSrc === "default" ? "5 of 10, none on file" : `${C.fmt(r.score, 1)} of 10, ${scoreFrom}`)) +
            fact("Limit after score", C.esc(r.scoreSrc === "default" ? "As base" : pc(r.adj))) +
            fact("Use", `${LIM_MARK[r.status] || ""}${C.esc(useOf(limUse(r)))}`, r.status === "over" ? "behind" : "")
          : "") +
        fact(
          "Assessment",
          `${r.overdue ? LIM_MARK.amber : ""}${C.esc(
            lastAssess ? `${monYear(lastAssess.month)}${r.overdue ? ", review overdue" : ""}` : r.review || (r.required ? "Due, none on file" : "Not needed")
          )}`
        )
    );
    const managers = g.parents.map((pi) => M.parents[pi].name);
    put(
      "lim-drill-lede",
      C.esc(
        `${r.name} runs ${xAmt(r.fum)} for VFMC through ${limList(managers)}` +
          (r.direct > 0 ? `, and VFMC holds ${xAmt(r.direct)} more with its companies` : "") +
          ". " +
          (g.note || (g.linked ? "" : "It is not set up as a group, so it stands alone, and no securities or derivatives with it are counted."))
      )
    );
    const clsName = CLASS_NAME();
    const W = (M.params || {}).wop || {};
    const GO = { fum: "lim-lines-heading", securities: "lim-issue-heading", deposits: "lim-issue-heading", derivatives: "lim-deriv-heading" };
    put(
      "lim-drill-parts",
      `<thead><tr><th class="text" scope="col">Exposure</th><th class="text" scope="col">Asset class</th><th class="text" scope="col">Category</th><th scope="col">$m</th><th scope="col">Of FUM</th>${M.configured ? '<th scope="col">Limit applied</th>' : ""}</tr></thead><tbody>` +
        r.parts
          .map(
            (p) =>
              `<tr${p.kind === "fum" ? "" : ' class="lim-direct"'}><th class="text" scope="row"><button type="button" class="link-button" data-lgo="${GO[p.kind]}">${C.esc(KIND_SHORT[p.kind])}</button></th><td class="text">${C.esc(clsName.get(p.cls) || p.cls)}</td><td class="text">${C.esc(`${p.liquid ? "Liquid" : "Illiquid"}, ${p.fof ? "fund of funds" : "individual"}`)}</td><td>${C.fmt(p.v / 1e6, 1)}</td><td>${pc(p.share)}</td>${M.configured ? `<td>${pc(p.limit)}</td>` : ""}</tr>`
          )
          .join("") +
        `<tr class="total"><th class="text" scope="row">Total</th><td></td><td></td><td>${C.fmt(r.v / 1e6, 1)}</td><td>${pc(r.share)}</td>${M.configured ? `<td>${pc(r.limit)}</td>` : ""}</tr></tbody>`
    );
    // What-if scores: the group's whole-of-portfolio score, and each of its managers' scores in the classes they are
    // limited in, starting at the scores in force. The sliders are drawn once per group and month, so dragging one does
    // not redraw it.
    const mine = ac.filter((x) => g.parents.includes(x.parent));
    const key = `${r.gi}|${f.k}|${f.asOf}|${M.configured}`;
    if (limSliders !== key) {
      limSliders = key;
      // The sliders may have moved since they were drawn, so they are always written afresh.
      written.delete("lim-whatif-body");
      const slider = (label, k2, sc) =>
        `<label class="lim-slider"><span class="lim-slider-name">${C.esc(label)}</span><input type="range" min="0" max="10" step="0.1" value="${sc}" data-lscore="${C.esc(k2)}" aria-valuetext="${C.esc(`${C.fmt(sc, 1)} of 10`)}"><output>${C.fmt(sc, 1)}</output></label>`;
      const r1 = (v) => Math.round(v * 10) / 10;
      put(
        "lim-whatif-body",
        M.configured
          ? slider(`Whole of portfolio (band ±${W.band}% of the limit)${r.scoreSrc === "classes" ? ", from its managers' scores" : ""}`, `${r.name}|wop`, r1(r.score)) +
              mine
                .map((x) =>
                  slider(`${x.name}, ${inLine(x.clsName)} (±${x.lim ? x.lim.band : "n/a"} points)${x.scoreSrc === "assessed" ? ", as assessed" : ""}`, `${x.name}|${x.cls}`, r1(x.score))
                )
                .join("") +
              `<p class="lim-whatif-foot"><button type="button" class="link-button" data-lreset="1">Put every score back</button></p>`
          : `<p class="muted">${C.esc("Scores move limits, which need the framework's figures.")}</p>`
      );
    }
    put("lim-drill-assess", limAssessHtml(f, r, ac));
    // Its alpha and tracking error: each of its managers in each asset class it runs money in now, then the group.
    const pieces = [];
    g.parents.forEach((pi) => {
      const byCls = new Map();
      (M.byParent.get(pi) || []).forEach((li) => {
        const ln = M.lines[li];
        if (ln.kind !== "fund" && ln.kind !== "mandate") return;
        const x = byCls.get(ln.cls) || { lines: [], v: 0 };
        x.lines.push(li);
        x.v += Math.max(0, ln.v[f.k] || 0);
        byCls.set(ln.cls, x);
      });
      byCls.forEach((x, cls) => x.v > 0 && pieces.push({ name: M.parents[pi].name, pi, cls, ...x }));
    });
    pieces.sort((a, b) => b.v - a.v);
    const gp = perfOf(LIM.groupLines(M, r.gi), f.k);
    put(
      "lim-drill-perf",
      `<caption class="visually-hidden">${C.esc(`${r.name}: alpha contribution, tracking error scaled by FUM, alpha after fees and tracking error, manager by manager and asset class by asset class`)}</caption>${perfHead("Manager and asset class", [])}<tbody>` +
        pieces
          .map((x) => {
            const cn = clsName.get(x.cls) || x.cls;
            const p = perfOf(x.lines, f.k, x.cls);
            const head = `${mgrLinkBtn(M, x.pi, x.name)}<span class="sub">${C.esc(cn)}${p && p.ids.length && p.cover < 0.95 ? C.esc(` · returns for ${pc(p.cover * 100, 0)} of it`) : ""}</span>`;
            return perfRow(f, { head, who: `${x.name} in ${inLine(cn)}`, v: x.v, p });
          })
          .join("") +
        "</tbody>" +
        (pieces.length > 1 ? `<tfoot>${perfRow(f, { head: `${C.esc(r.name)}${coverSub(gp)}`, who: r.name, v: r.fum, p: gp, cls: "total" })}</tfoot>` : "")
    );
    put(
      "lim-drill-lines",
      `<thead><tr><th class="text" scope="col">Manager</th><th class="text" scope="col">Fund or mandate</th><th class="text" scope="col">Asset class</th><th class="text" scope="col">Limit type</th><th scope="col">$m</th><th scope="col">Of the class</th></tr></thead><tbody>` +
        g.parents
          .flatMap((pi) =>
            (M.byParent.get(pi) || [])
              .map((li) => ({ li, ln: M.lines[li], v: M.lines[li].v[f.k] }))
              .filter((x) => x.v > 0 && (x.ln.kind === "fund" || x.ln.kind === "mandate"))
              .sort((a, b) => b.v - a.v)
              .map((x) => {
                const cv = (M.cls.get(x.ln.cls) || { v: [] }).v[f.k];
                return `<tr><th class="text" scope="row">${mgrLinkBtn(M, pi)}</th><td class="text">${C.esc(x.ln.name)}</td><td class="text">${C.esc(clsName.get(x.ln.cls) || x.ln.cls)}</td><td class="text">${x.ln.type ? C.esc(LIM.TYPE_NAME[x.ln.type]) + (x.ln.typeSrc === "inferred" ? '<sup class="mark">i</sup>' : "") : '<span class="muted">none</span>'}</td><td>${C.fmt(x.v / 1e6, 1)}</td><td>${cv ? pc((x.v / cv) * 100, 1) : NA}</td></tr>`;
              })
          )
          .join("") +
        "</tbody>"
    );
    const d = g.direct;
    const linkedNone = C.esc(
      g.linked
        ? `VFMC holds no securities, cash or derivatives with ${r.name}'s companies at ${xWhen(f)}.`
        : `${r.name} is not set up as a group, so its companies' securities and derivatives are not looked for.`
    );
    put("lim-drill-issue", d && xHas(f, r, "issue") ? xBlock(f, r, "issue", "lim-dx-issue", false) : `<p class="lim-x-none">${linkedNone}</p>`);
    put("lim-drill-deriv", d && xHas(f, r, "deriv") ? xBlock(f, r, "deriv", "lim-dx-deriv", false) : `<p class="lim-x-none">${linkedNone}</p>`);
    put(
      "lim-drill-notes",
      M.configured ? '<p><sup class="mark">i</sup> Limit type inferred from DIM_ENTITY\'s investment style and the fund\'s name; set it in data/mcrf_config.json.</p>' : ""
    );
  }

  // The Managers tab's key for a framework parent manager: the parent of any Managers tab line its exposure lines lead to.
  function mgrKeyOf(M, pi) {
    if (!MGR_MODEL) return null;
    for (const li of M.byParent.get(pi) || []) {
      const to = M.lines[li].mgr;
      for (const id of Array.isArray(to) ? to : C.isNum(to) ? [to] : []) {
        const l = MGR_MODEL.lines[id];
        if (l && C.isNum(l.parent)) return `p${l.parent}`;
      }
    }
    return null;
  }
  // A manager's name that opens its page on the Managers tab, where it has one.
  const mgrLinkBtn = (M, pi, text = M.parents[pi].name) => {
    const k = mgrKeyOf(M, pi);
    return k ? `<button type="button" class="link-button" data-lmgr="${C.esc(k)}" title="${C.esc(`${M.parents[pi].name} on the Managers tab`)}">${C.esc(text)}</button>` : C.esc(text);
  };

  // A manager's funds and mandates in an asset class, beneath its row in the asset-class table.
  // A manager's funds and mandates in a class, opened beneath its row on MCRF Ext Asset Class: each with its share of
  // the class and of FUM, and its part of the manager's use of the limit (the use in proportion to its money).
  let acFundsNow = null;
  function acFundsRows(f, r) {
    const M = f.M;
    return M.slots[r.si].lines
      .map((li) => ({ ln: M.lines[li], v: M.lines[li].v[f.k] }))
      .filter((x) => x.v > 0)
      .sort((a, b) => b.v - a.v);
  }
  function acFunds(f, r, cname) {
    const M = f.M;
    const cv = (M.cls.get(r.cls) || { v: [] }).v[f.k];
    const lines = acFundsRows(f, r);
    acFundsNow = { f, r, cname };
    if (!lines.length) return `<p class="lim-x-none">${C.esc(`${r.name} runs nothing in ${inLine(cname)} at ${monthEnd(f.month)}.`)}</p>`;
    const total = xSum(lines.map((x) => x.v));
    const U = M.configured ? limUse(r) : null;
    const lim = C.isNum(U) && r.v > 0;
    const use = (v) => (lim ? useOf((U * v) / r.v) : "");
    const row = (x) =>
      `<tr><th class="text" scope="row">${C.esc(x.ln.name)}</th><td class="text kind">${x.ln.type ? `${C.esc(LIM.TYPE_NAME[x.ln.type])}${x.ln.typeSrc === "inferred" ? '<sup class="mark">i</sup>' : ""}` : '<span class="muted">none</span>'}<span class="sub">${x.ln.liquid ? "Liquid" : "Illiquid"}</span></td>` +
      `<td>${C.fmt(x.v / 1e6, 1)}</td><td>${cv ? pc((x.v / cv) * 100, 2) : NA}</td><td>${pc((x.v / f.total) * 100, 3)}</td>${lim ? `<td>${use(x.v)}</td>` : ""}</tr>`;
    return (
      `<div class="lim-x is-inline" id="lim-acx-region" role="region" aria-label="${C.esc(`${r.name} in ${inLine(cname)}: its funds and mandates`)}">` +
      `<div class="lim-x-head"><p class="lim-x-title"><strong>${C.esc(`${r.name} in ${inLine(cname)}.`)}</strong> ${C.esc(`It runs ${xAmt(total)} for VFMC through ${countOf(lines.length, "fund or mandate", "funds and mandates")} at ${monthEnd(f.month)}, ${pc(r.share, 1)} of the class${lim ? `, using ${useOf(U)} of its limit` : ""}.`)}</p>` +
      `<div class="lim-x-acts"><button type="button" class="link-button" data-acxcsv="${r.si}">Download CSV</button><button type="button" class="link-button" data-lacx="${r.si}" data-lxclose="1">Close</button></div></div>` +
      `<div class="table-wrap"><table class="data lim-xt" id="lim-acx-table"><caption class="visually-hidden">${C.esc(`${r.name} in ${inLine(cname)}: its funds and mandates`)}</caption>` +
      `<thead><tr><th class="text" scope="col">Fund or mandate</th><th class="text" scope="col">Limit type</th><th scope="col">$m</th><th scope="col">Of the class</th><th scope="col">Of FUM</th>${lim ? '<th scope="col">Use of limit</th>' : ""}</tr></thead>` +
      `<tbody>${lines.map(row).join("")}</tbody>` +
      `<tfoot><tr class="total"><th class="text" scope="row" colspan="2">${C.esc("Its share of the class")}</th><td>${C.fmt(total / 1e6, 1)}</td><td>${cv ? pc((total / cv) * 100, 2) : NA}</td><td>${pc((total / f.total) * 100, 3)}</td>${lim ? `<td>${use(total)}</td>` : ""}</tr></tfoot></table></div></div>`
    );
  }
  function acFundsCsv({ f, r, cname }) {
    const M = f.M;
    const cv = (M.cls.get(r.cls) || { v: [] }).v[f.k];
    const U = M.configured ? limUse(r) : null;
    const lines = acFundsRows(f, r);
    const pct = (v, base, dp = 6) => (base ? Number(((v / base) * 100).toFixed(dp)) : "");
    const use = (v) => (C.isNum(U) && r.v > 0 ? Number(((U * v) / r.v).toFixed(4)) : "");
    const head = ["Manager", "Asset class", "Month-end", "Fund or mandate", "Limit type", "Limit type set or inferred", "Liquidity", "Value ($)", "Of the class (%)", "Of total FUM (%)", "Use of limit (%)"];
    const ctx = [r.name, cname, f.month];
    const total = xSum(lines.map((x) => x.v));
    const rows = lines.map((x) => [...ctx, x.ln.name, x.ln.type ? LIM.TYPE_NAME[x.ln.type] : "", x.ln.typeSrc || "", x.ln.liquid ? "Liquid" : "Illiquid", x.v, pct(x.v, cv, 4), pct(x.v, f.total), use(x.v)]);
    rows.push([...ctx, "Its share of the class", "", "", "", total, pct(total, cv, 4), pct(total, f.total), use(total)]);
    const slug = `${r.name}-${r.cls}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    saveCsv([head, ...rows], `mcrf-${slug}-funds-${f.month}.csv`);
  }

  function limClasses(f, classes, ac) {
    const M = f.M;
    const cur = state.limCls;
    put(
      "lim-classes-lede",
      C.esc(
        `Each manager's exposure within an asset class, as a share of the class, against a limit set by the class and the kind of exposure: passive or active, diversified, sector or co-investment, a fund of funds or an individual manager. Active equity managers' limits fall as their tracking error rises, and individual hedge fund and private credit managers' as their value at risk rises, between a floor and a cap. From ${M.amber}% of a limit a qualitative assessment is due; over it, ${limGov(M, "class")}.`
      )
    );
    put(
      "lim-class-pick",
      classes
        .map((c) => {
          const rows = ac.filter((r) => r.cls === c.key);
          const marks = (rows.some((r) => r.status === "over") ? LIM_MARK.over : "") + (rows.some((r) => r.status === "amber") ? LIM_MARK.amber : "");
          return `<button type="button" class="link-button" data-lcls="${C.esc(c.key)}" aria-pressed="${c.key === cur}">${C.esc(c.name)}</button>${marks ? `<span class="lim-pick-marks">${marks}</span>` : ""}`;
        })
        .join('<span class="lim-sep" aria-hidden="true">·</span>')
    );
    const rows = ac.filter((r) => r.cls === cur && limShown(r.gi));
    const cname = (classes.find((c) => c.key === cur) || {}).name || "";
    const conf = M.configured;
    const inputCell = (r) => {
      if (!r.input) return '<td><span class="muted">n/a</span></td>';
      const what = r.input === "te" ? "Tracking error" : "Value at risk, 99%, monthly";
      if (!C.isNum(r.x)) return `<td>${tipped('<span class="muted">none</span>', `${what}: not enough history (${r.n || 0} months)`, "The limit stands at its cap until a forward estimate is supplied.")}</td>`;
      const how = r.input === "te" ? `Its return against its own benchmark over the last ${r.n} months, a proxy for the forward estimate the framework asks for.` : `From its monthly returns over the last ${r.n} months, a proxy for the 20-year figure the framework asks for.`;
      return `<td>${tipped(`${C.fmt(r.x, 2)}%`, `${what} ${C.fmt(r.x, 2)}%${r.input === "te" ? " a year" : ""}`, how)}</td>`;
    };
    const limitCell = (r) => {
      if (!r.lim) return `<td>${NA}</td>`;
      const L2 = r.lim;
      if (L2.rule !== "risk") return `<td>${pc(L2.pre, 1)}</td>`;
      const rule = M.params.classes[r.cls][r.type].risk;
      const tip = L2.missing ? `No ${r.input === "te" ? "tracking error" : "value at risk"}: the cap of ${pc(L2.cap, 1)} stands` : `(${rule.k}% ÷ (${rule.mult === 1 ? "" : `${rule.mult} × `}${C.fmt(r.x, 2)}%)) + ${rule.plus}% = ${pc(L2.raw, 1)}`;
      return `<td>${tipped(`${pc(L2.pre, 1)}${L2.missing ? "*" : ""}`, tip, `Kept between ${pc(L2.floor, 0)} and ${pc(L2.cap, 0)}.`)}</td>`;
    };
    const scoredAny = conf && rows.some((r) => r.scoreSrc !== "default");
    const head =
      `<thead><tr><th class="text" scope="col">Manager</th><th class="text" scope="col">Type</th><th scope="col">Of the class</th>` +
      (conf ? `<th scope="col">Risk input</th><th scope="col">Base limit</th><th class="bar-cell" scope="col">Use of limit</th><th scope="col">Use</th><th class="text" scope="col">Assessment</th>` : "") +
      (scoredAny ? `<th scope="col">Score</th><th scope="col">Limit after score</th>` : "") +
      `</tr></thead>`;
    const acCols = 3 + (conf ? 5 : 0) + (scoredAny ? 2 : 0);
    const body = rows
      .map((r) => {
        const g = C.isNum(r.gi) ? M.groups[r.gi] : null;
        const sub = g && g.name !== r.name ? g.name : "";
        const open = state.limAcX === r.si;
        const shareTip = [`${r.name}: ${bn(r.v)} of ${inLine(cname)}`, `${pc(r.share, 1)} of the class's ${bn((M.cls.get(r.cls) || { v: [] }).v[f.k], 1)}. Select to see its funds and mandates.`];
        return (
          `<tr${open ? ' class="is-open"' : ""}><th class="text" scope="row">${C.isNum(r.gi) ? `<button type="button" class="link-button" data-lpick="${r.gi}">${C.esc(r.name)}</button>` : C.esc(r.name)}${sub ? `<span class="sub">${C.esc(sub)}</span>` : ""}</th>` +
          `<td class="text">${C.esc(r.typeName)}${r.inferred ? '<sup class="mark">i</sup>' : ""}</td>` +
          `<td><button type="button" class="lim-xbtn" data-lacx="${r.si}" aria-expanded="${open}" data-tip="${C.esc(shareTip[0])}" data-tip2="${C.esc(shareTip[1])}">${CHEVRON}<span>${pc(r.share, 1)}</span></button></td>` +
          (conf
            ? inputCell(r) +
              limitCell(r) +
              `<td class="bar-cell">${LIM.utilBar({ util: r.util, adjUtil: r.scoreSrc === "default" ? null : r.utilAdj, amber: M.amber })}</td>` +
              useTd(M, r, r.lim ? pc(r.lim.pre, 1) : "n/a") +
              `<td class="text lim-as-cell">${LIM_MARK[r.status] || ""}${LIM_WORD[r.status]}${assessSub(f, r, r.assess ? [r.assess] : [])}</td>`
            : "") +
          (scoredAny
            ? `<td>${scoreCell(r, `${r.name} in ${inLine(cname)}`, r.assess ? [r.assess.id] : [])}</td>` +
              `<td${r.scoreSrc === "default" && r.lim && C.isNum(r.lim.pre) ? ` data-csv="${pc(r.lim.pre, 1)}"` : ""}>${r.scoreSrc === "default" ? '<span class="muted">as base</span>' : pc(r.adj, 1)}</td>`
            : "") +
          `</tr>` +
          (open ? `<tr class="depth-1 lim-x-row"><td colspan="${acCols}">${acFunds(f, r, cname)}</td></tr>` : "")
        );
      })
      .join("");
    put("lim-class-table", `<caption class="visually-hidden">${C.esc(cname)}: each manager's limit</caption>${head}<tbody>${body}</tbody>`);
    put(
      "lim-class-legend",
      conf ? `<span class="key">${LIM_MARK.over}Over the limit</span> <span class="key">${LIM_MARK.amber}At or above ${M.amber}%: assess</span> <span class="key"><sup class="mark">i</sup> Type inferred</span> <span class="key">* No risk figure: the cap stands</span>${scoredAny ? ` <span class="key">${scoreKeys(rows)}</span>` : ""}` : ""
    );
    // What the same managers bring the portfolio from this class, largest first, and their own alpha and tracking error.
    put(
      "lim-class-perf-lede",
      C.esc(
        `What each ${inLine(cname)} manager above brings the portfolio, largest first: its alpha contribution and tracking error scaled by FUM (its alpha and tracking error times its share of total VFMC FUM), then its own alpha after fees and tracking error against its benchmark, from the Managers tab, to ${upTo(mcrfEnd())}. The risk input above is the tracking error or value at risk its limit is set by, over longer.`
      )
    );
    const items = rows
      .slice()
      .sort((a, b) => b.v - a.v)
      .map((r) => ({ r, name: r.name, v: r.v, p: perfOf(M.slots[r.si].lines, f.k, slotScope(M, r)) }));
    perfNow.ac = { f, items };
    put("lim-class-perf-chart-title", C.esc(`${items.length > 12 ? "The 12 largest" : "The"} ${inLine(cname)} manager${items.length === 1 ? "" : "s"}: alpha contribution and tracking error scaled by FUM, 3 years`));
    const all = perfOf(rows.flatMap((r) => M.slots[r.si].lines), f.k, cur);
    put(
      "lim-class-perf",
      `<caption class="visually-hidden">${C.esc(cname)}: each manager's alpha contribution, tracking error scaled by FUM, alpha after fees and tracking error over 3 months, 1 year and 3 years</caption>${perfHead("Manager", conf ? ["Use"] : [])}<tbody>` +
        items
          .map(({ r, v, p }) =>
            perfRow(f, {
              head: `${C.isNum(r.gi) ? `<button type="button" class="link-button" data-lpick="${r.gi}">${C.esc(r.name)}</button>` : C.esc(r.name)}${coverSub(p)}${mgrKeyOf(M, r.parent) ? `<span class="sub csv-skip">${mgrLinkBtn(M, r.parent, "On the Managers tab")}</span>` : ""}`,
              who: `${r.name} in ${inLine(cname)}`,
              v,
              p,
              extra: conf ? useCell(r) : "",
            })
          )
          .join("") +
        `</tbody>${items.length > 1 ? `<tfoot>${perfTotal(f, { label: `${state.limPicked ? "The" : "All"} ${items.length} ${state.limPicked ? "chosen " : ""}managers`, items, all, blanks: conf ? 1 : 0 })}</tfoot>` : ""}`
    );
    put("lim-class-perf-legend", perfLegend());
    // Every limit at once: managers down, classes across, each cell the use of its limit.
    const byParent = new Map();
    ac.filter((r) => limShown(r.gi)).forEach((r) => {
      const m = byParent.get(r.parent) || { name: r.name, gi: r.gi, cells: new Map(), worst: -1 };
      const prev = m.cells.get(r.cls);
      if (!prev || (limUse(r) ?? -1) > (limUse(prev) ?? -1)) m.cells.set(r.cls, r);
      m.worst = Math.max(m.worst, limUse(r) ?? -1);
      byParent.set(r.parent, m);
    });
    const people = [...byParent.values()].sort((a, b) => b.worst - a.worst).slice(0, 20);
    put("lim-map-lede", C.esc(conf ? `The ${people.length} managers using the most of any asset-class limit, and their use of each. Select a cell to look at its class.` : "Exposure as a share of each class, for the largest managers."));
    put(
      "lim-map-table",
      `<thead><tr><th class="text" scope="col">Manager</th>${classes.map((c) => `<th scope="col" class="${c.key === cur ? "is-current" : ""}">${C.esc(c.name)}</th>`).join("")}</tr></thead><tbody>` +
        people
          .map(
            (p) =>
              `<tr><th class="text" scope="row">${C.esc(p.name)}</th>` +
              classes
                .map((c) => {
                  const r = p.cells.get(c.key);
                  if (!r) return '<td class="lm-none"><span class="muted">–</span></td>';
                  const u = limUse(r);
                  const st = conf ? r.status : "ok";
                  const level = !conf ? "" : u >= 100 ? "over" : u >= M.amber ? "amber" : u >= 50 ? "mid" : "low";
                  const tip = conf ? `${r.name} in ${inLine(r.clsName)}: ${pc(r.share, 1)} of the class against a limit of ${pc(limLimit(r), 1)}, ${useOf(u)} of it` : `${r.name}: ${pc(r.share, 1)} of ${inLine(r.clsName)}`;
                  return `<td class="lm-${level || "low"}${c.key === cur ? " is-current" : ""}"><button type="button" class="lm-cell" data-lcls="${C.esc(c.key)}" data-tip="${C.esc(tip)}">${conf ? useOf(u) : pc(r.share, 0)}${st === "over" ? '<span class="visually-hidden"> over</span>' : ""}</button></td>`;
                })
                .join("") +
              "</tr>"
          )
          .join("") +
        "</tbody>"
    );
    put(
      "lim-classes-notes",
      `<p>${C.esc(
        "Tracking error and value at risk are proxies from each manager's own returns in the Data Layer, since the forward estimates and 20-year figures the framework asks for are not there: tracking error over up to 5 years against the manager's own benchmark, and value at risk at 99% from monthly returns since 2019. A manager with too short a record keeps the cap. Infrastructure and property managers whose funds span sectors count as diversified, as the framework's examples treat them; co-investments are limited apart."
      )}</p>`
    );
  }

  // Every qualitative assessment on record: the one in force for each manager and asset class at the month chosen,
  // those made after it, and, on request, the versions they replaced.
  function limRegister(f, ac) {
    const M = f.M;
    const A = M.assess;
    if (!A) {
      put("lim-register-lede", C.esc("No qualitative assessments are on record. Set assessments.folder in data/mcrf_config.json to the folder that holds the asset class teams' workbooks and update the data."));
      ["lim-register-table", "lim-register-legend", "lim-register-notes"].forEach((id) => put(id, ""));
      return;
    }
    const clsName = CLASS_NAME();
    const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const all = LIM.assessList(M, f.asOf);
    const earlier = all.filter((a) => a.state === "earlier" || a.state === "ref");
    const shown = all.filter((a) => (state.limOld || (a.state !== "earlier" && a.state !== "ref")) && limShown(a.gi));
    const inForce = all.filter((a) => a.state === "inForce");
    const late = inForce.filter((a) => a.overdue);
    put(
      "lim-register-lede",
      C.esc(
        `The asset class teams' qualitative assessments, read from their workbooks${A.read ? ` (last read ${C.dateLabel(A.read.slice(0, 10))})` : ""}: ${inForce.length} in force in ${C.longMonth(f.asOf)}, for ${new Set(inForce.map((a) => a.p)).size} managers${late.length ? `, ${late.length} of them past the annual review` : ""}. Each moves its manager's limit in its asset class from the month it was made, and its group's whole-of-portfolio limit through the exposure-weighted average. Select a manager to read the scores and commentary.`
      )
    );
    const head =
      `<thead><tr><th class="text" scope="col">Manager</th><th class="text" scope="col">Asset class</th><th scope="col">Assessed</th><th scope="col">Score</th><th scope="col">Class limit it sets</th><th class="text" scope="col">Annual review</th><th class="text" scope="col">Check</th></tr></thead>`;
    const body = shown
      .map((a) => {
        const cname = clsName.get(a.cls) || a.cls;
        const row = ac.find((x) => x.parent === a.p && x.cls === a.cls);
        const lim = row && row.lim && C.isNum(row.lim.pre) ? row.lim : null;
        const eff = lim ? `${pc(LIM.adjustClass(lim.pre, a.score, lim.band), 1)}<span class="sub">${C.esc(`from ${pc(lim.pre, 1)}`)}</span>` : NA;
        const due =
          a.state === "later"
            ? `In force from ${C.esc(monYear(a.month))}`
            : a.state === "earlier"
              ? "Since replaced"
              : a.state === "ref"
                ? "For reference"
                : a.overdue
                ? `${LIM_MARK.amber}Overdue since ${C.esc(monYear(a.due))}`
                : `By ${C.esc(monYear(a.due))}`;
        const s0 = a.sources[0];
        const who = C.isNum(a.gi) ? `<button type="button" class="link-button" data-lpick="${a.gi}" data-aid="${a.id}">${C.esc(a.name)}</button>` : C.esc(a.name);
        const srcTip = `${s0.file}, sheet ${s0.sheet}, column ${s0.col}` + (a.sources.length > 1 ? `; also in ${limList(a.sources.slice(1).map((x) => `${x.file} (${x.sheet})`))}` : "") + ".";
        const checks = assessChecks(a, a.name);
        const check = checks.length
          ? tipped(`${a.state === "inForce" ? LIM_MARK.amber : ""}${C.esc(checks.map((c) => c[0]).join("; "))}`, "May not be the correct or latest assessment", `${checks.map((c) => c[1]).join(" ")} From ${srcTip}`)
          : tipped('<span class="muted">None</span>', "From the workbook", srcTip);
        return (
          `<tr${a.state === "earlier" || a.state === "ref" ? ' class="lim-old"' : ""}><th class="text" scope="row">${who}${a.label && norm(a.label) !== norm(a.name) ? `<span class="sub">${C.esc(a.label)}</span>` : ""}</th>` +
          `<td class="text">${C.esc(cname)}</td><td>${C.esc(monYear(a.month))}</td>` +
          `<td>${tipped(C.fmt(a.score, 1), `${a.name} in ${inLine(cname)}: ${C.fmt(a.score, 2)}, assessed ${C.dateLabel(a.date)}`, assessBasis(a))}${a.less ? `<span class="sub">${C.esc(`average ${C.fmt(a.average, 1)}`)}</span>` : ""}</td>` +
          `<td>${eff}</td><td class="text">${due}</td>` +
          `<td class="text wrap lim-reg-src">${check}</td></tr>`
        );
      })
      .join("");
    const more = earlier.length
      ? `<tr class="lim-more"><td colspan="7"><button type="button" class="link-button" data-lold="1" id="lim-old-more">${state.limOld ? "Hide the versions since replaced or kept for reference" : `Show the ${countOf(earlier.length, "version")} since replaced or kept for reference`}</button></td></tr>`
      : "";
    put("lim-register-table", `<caption class="visually-hidden">Qualitative assessments on record</caption>${head}<tbody>${body}${more}</tbody>`);
    limMatrix(A, inForce.filter((a) => limShown(a.gi)), clsName);
    put(
      "lim-register-legend",
      `<span class="key">${LIM_MARK.amber}Past the annual review, or in force but may not be the correct or latest assessment (see Check)</span> <span class="key">Score: the workbook's own total; where it takes 1 off the average of the criteria, as the older template does, the average is shown beneath</span>`
    );
    const notes = [
      `Every version found is kept in data/manager_assessments.json, so the scores and commentary stay on record if a workbook is changed or removed. A version is dated by the last change to the earliest workbook it is in, unless assessments.dates in data/mcrf_config.json sets the date; the same scores and commentary in several workbooks count once.`,
    ];
    if ((A.combined || []).length)
      notes.push(`${cap(countOf(A.combined.length, "workbook total"))} that combine two asset classes into one score are shown with their group; the tab weights the classes by the group's exposure at the month instead, as section 3.7 sets out.`);
    if ((A.unmatched || []).length)
      notes.push(
        `Not matched to a manager and asset class on this tab: ${A.unmatched.map((u) => `${u.label || u.file} (${u.file}, ${u.sheet}): ${u.why}`).join("; ")}. Name them in assessments.managers or assessments.classes in data/mcrf_config.json.`
      );
    if ((A.documents || []).length) notes.push(`Other documents in the folder: ${A.documents.map((d) => `${d.file} (${C.longMonth(d.date.slice(0, 7))})`).join("; ")}.`);
    if (A.folder) notes.push(`Folder: ${A.folder}.`);
    put("lim-register-notes", notes.map((t) => `<p>${C.esc(t)}</p>`).join(""));
  }

  // Every in-force assessment side by side, criterion by criterion: the templates differ, so a criterion one lacks says so.
  function limMatrix(A, inForce, clsName) {
    const xs = inForce.slice().sort((x, y) => x.name.localeCompare(y.name) || x.cls.localeCompare(y.cls));
    if (!xs.length) {
      put("lim-matrix-table", "");
      put("lim-matrix-lede", "");
      return;
    }
    const used = A.criteria.map((c, i) => i).filter((i) => xs.some((a) => a.items.some((it) => it[0] === i)));
    const short = (n) => n.replace(/\b(Global|Investment|Investments|Investors|Management|Capital|Group|Advisors|Partners)\b/g, "").replace(/\s+/g, " ").trim();
    const head =
      `<thead><tr><th class="text" scope="col">Consideration</th>` +
      xs
        .map((a) => `<th scope="col">${tipped(`${C.esc(short(a.name))}<span class="sub">${C.esc(a.cls)}</span>`, `${a.name}, ${clsName.get(a.cls) || a.cls}`, `Assessed ${C.dateLabel(a.date)}; ${a.n} criteria. ${assessBasis(a)}`)}</th>`)
        .join("") +
      "</tr></thead>";
    const rows = used
      .map((ci) => {
        const c = A.criteria[ci];
        const cells = xs
          .map((a) => {
            const it = a.items.find((x) => x[0] === ci);
            if (!it) return `<td class="lim-mx-none">${tipped("\u2013", c.name, `Not in the template ${a.name} was assessed on.`)}</td>`;
            const sc = it[1];
            if (!C.isNum(sc)) return `<td class="lim-mx-none">${tipped("\u00b7", c.name, `Not scored. ${it[2] || ""}`)}</td>`;
            const band = sc < 5 ? "lo" : sc >= 8 ? "hi" : "mid";
            return `<td class="lim-mx lim-mx-${band}">${tipped(C.fmt(sc, sc % 1 ? 1 : 0), `${a.name}, ${clsName.get(a.cls) || a.cls}: ${c.name}, ${C.fmt(sc, sc % 1 ? 1 : 0)} of 10`, it[2] || (a.table ? "Scores only: no commentary." : "No commentary."))}</td>`;
          })
          .join("");
        return `<tr><th class="text" scope="row">${c.why ? tipped(C.esc(c.name), c.name, c.why) : C.esc(c.name)}${c.cat ? `<span class="sub">${C.esc(c.cat)}</span>` : ""}</th>${cells}</tr>`;
      })
      .join("");
    const tot = `<tr class="total"><th class="text" scope="row">Total<span class="sub csv-skip">Criteria in the template</span></th>${xs.map((a) => `<td>${C.fmt(a.score, 2)}<span class="sub csv-skip">${a.n}</span></td>`).join("")}</tr>`;
    const sizes = [...new Set(xs.map((a) => a.n))].sort((a, b) => a - b);
    put(
      "lim-matrix-lede",
      C.esc(
        `Each assessment in force, consideration by consideration; hover over a score for the team's commentary. The templates are not all the same: the assessments in force use ${limList(sizes.map(String))} criteria, and a dash marks a consideration a template does not have.`
      )
    );
    put("lim-matrix-table", `<caption class="visually-hidden">Scores of each assessment in force by consideration</caption>${head}<tbody>${rows}${tot}</tbody>`);
  }

  function limRecon(f) {
    const M = f.M;
    const rec = LIM.reconcile(M, f.k);
    const share = (v) => pc((v / rec.total) * 100, 1);
    put(
      "lim-recon-lede",
      C.esc(
        `Every dollar of total VFMC FUM at ${monthEnd(f.month)} is in one place: with an external manager, in one of VFMC's own strategies, or in the structure that holds them (futures and overlays, currency hedging, trusts' costs and timing). They add up to the total VFMC tree, and each asset class to its own node, ${Math.abs(rec.gap) < 1e3 ? "to the dollar" : `within ${mn(rec.gap)}`}.`
      )
    );
    put(
      "lim-recon-kinds",
      `<caption>Who holds total VFMC FUM</caption><thead><tr><th class="text" scope="col">Held by</th><th scope="col">$bn</th><th scope="col">Of FUM</th></tr></thead><tbody>` +
        `<tr><th class="text" scope="row">External managers</th><td>${C.fmt(rec.external / 1e9, 2)}</td><td>${share(rec.external)}</td></tr>` +
        `<tr><th class="text" scope="row">VFMC's own strategies</th><td>${C.fmt(rec.internal / 1e9, 2)}</td><td>${share(rec.internal)}</td></tr>` +
        rec.buckets.map((b) => `<tr class="lim-struct"><th class="text" scope="row">${C.esc(b.name)}</th><td>${C.fmt(b.v / 1e9, 2)}</td><td>${share(b.v)}</td></tr>`).join("") +
        `<tr class="total"><th class="text" scope="row">Total VFMC FUM</th><td>${C.fmt(rec.total / 1e9, 2)}</td><td>100.0%</td></tr></tbody>`
    );
    put(
      "lim-recon-clients",
      `<caption>Whose money it is</caption><thead><tr><th class="text" scope="col">Client</th><th scope="col">$bn</th><th scope="col">Of FUM</th></tr></thead><tbody>` +
        rec.clients.map((c) => `<tr><th class="text" scope="row">${C.esc(c.name)}</th><td>${C.fmt(c.v / 1e9, 2)}</td><td>${share(c.v)}</td></tr>`).join("") +
        `<tr class="total"><th class="text" scope="row">Total</th><td>${C.fmt((rec.total + rec.clientGap) / 1e9, 2)}</td><td>${share(rec.total + rec.clientGap)}</td></tr></tbody>`
    );
    const derived = (M.derived || {})[f.month] || [];
    put(
      "lim-recon-classes",
      `<caption>By asset class, $bn</caption><thead><tr><th class="text" scope="col">Asset class</th><th scope="col">External</th><th scope="col">VFMC</th><th scope="col">Structure</th><th scope="col">Total</th><th scope="col">Tree</th><th scope="col">Difference</th></tr></thead><tbody>` +
        rec.classes
          .filter((c) => Math.abs(c.v || 0) >= 1e6 || Math.abs(c.external + c.internal + c.structure) >= 1e6)
          .map(
            (c) =>
              `<tr><th class="text" scope="row">${C.esc(c.name)}${derived.includes(c.key) ? '<sup class="mark">d</sup>' : ""}</th><td>${C.fmt(c.external / 1e9, 2)}</td><td>${C.fmt(c.internal / 1e9, 2)}</td><td>${C.fmt(c.structure / 1e9, 2)}</td><td>${C.fmt((c.external + c.internal + c.structure) / 1e9, 2)}</td><td>${C.fmt((c.v || 0) / 1e9, 2)}</td><td>${Math.abs(c.gap) < 1e3 ? '<span class="muted">0</span>' : mn(c.gap)}</td></tr>`
          )
          .join("") +
        `<tr class="total"><th class="text" scope="row">Total</th><td>${C.fmt(rec.external / 1e9, 2)}</td><td>${C.fmt(rec.internal / 1e9, 2)}</td><td>${C.fmt(rec.structure / 1e9, 2)}</td><td>${C.fmt((rec.external + rec.internal + rec.structure) / 1e9, 2)}</td><td>${C.fmt(rec.total / 1e9, 2)}</td><td>${Math.abs(rec.gap) < 1e3 ? '<span class="muted">0</span>' : mn(rec.gap)}</td></tr></tbody>`
    );
    put(
      "lim-recon-notes",
      `<p>${C.esc(
        "The total VFMC tree (fund tree 153207) sums FCIM, VIF and the pooled funds holding by holding; VFMC's trusts are looked through to the managers inside, as on the Managers tab, at the values the managers open the next month with. Where a node of the tree is not the sum of what is below it, the gap is in the structure, so every class ties."
      )}${derived.length ? ` <sup class="mark">d</sup> ${C.esc(`The tree has no node for this class in ${C.longMonth(f.month)}, so its value is what the total holds beyond the other classes, and is not itemised.`)}` : ""}</p>`
    );
  }

  function limData(f) {
    const M = f.M;
    const g = LIM.gaps(M, f.k, f.asOf);
    const p = M.params || {};
    const ok = '<span class="lim-state"><span class="lim-mark ov-mark info" aria-hidden="true"></span>In place</span>';
    const proxy = '<span class="lim-state"><span class="lim-mark ov-mark watch" aria-hidden="true"></span>Proxy</span>';
    const miss = '<span class="lim-state"><span class="lim-mark ov-mark act" aria-hidden="true"></span>Missing</span>';
    const part = '<span class="lim-state"><span class="lim-mark ov-mark watch" aria-hidden="true"></span>Partly in place</span>';
    const rows = [
      ["Total VFMC FUM, with the pooled funds", ok, `Fund tree 153204: ${Object.entries(M.clients || {}).map(([n, v]) => `${n} ${bn(v[f.k], 1)}`).join(", ")}.`, "Nothing to do."],
      ["Every manager's exposure, looked through VFMC's trusts", ok, "Fund tree 153207 and the trusts' own trees, tied to the tree in every class.", "Nothing to do."],
      ["Forward tracking error for active equity managers", g.teProxy ? proxy : miss, `Past tracking error against each manager's own benchmark, up to 5 years, for ${g.teProxy} manager${g.teProxy === 1 ? "" : "s"}${g.teMissing ? `; ${g.teMissing} with under a year of returns keep the cap` : ""}.`, "Forward estimates from the equity team's risk model, added to the configuration."],
      ["20-year value at risk for individual hedge fund and private credit managers", g.varProxy ? proxy : miss, `Value at risk at 99% from monthly returns since 2019 for ${g.varProxy} manager${g.varProxy === 1 ? "" : "s"}${g.varMissing ? `; ${g.varMissing} with under two years keep the cap` : ""}. Private credit's appraisal-based returns understate it. MSCI RiskManager holds 20-year value at risk, but by strategy bucket rather than by manager.`, "Manager-level 20-year value at risk from MSCI RiskManager, by mapping its positions to managers."],
      ["Manager type, liquidity and style", proxy, `Inferred for ${g.inferred} funds and mandates from DIM_ENTITY's investment style, property sector and the funds' names; ${g.fof} are funds of funds.`, "Confirm or correct each in data/mcrf_config.json (classify, fof, liquidity)."],
      ["Funds of funds looked through to their managers", miss, "Each fund-of-funds platform counts as one manager; managers VFMC also holds directly are not added to what it holds through the platform.", "Each platform's holdings by underlying manager, from its administrator or Solovis."],
      ["Manager groups and their companies", g.linked ? proxy : miss, `${g.linked} of ${g.groups} groups linked to their companies' securities, deposits and derivatives by name, in data/manager_groups.json${g.suggest ? `; ${g.suggest} more possible link${g.suggest === 1 ? "" : "s"} to check below` : ""}.`, "Review the groups and ownership notes; add any links."],
      ["Derivative counterparty exposure", proxy, "Marked to market from VFMC's IBOR positions, less collateral and plus futures margin held with each group. Netting sets, thresholds and independent amounts are not in the Data Layer.", "Counterparty exposure from the collateral system, by netting set."],
      ["Securities held inside external pooled funds", miss, "A pooled fund's own holdings (shares or bonds of a manager's company) are not visible, so are not counted.", "Look-through holdings for the pooled funds, where managers report them."],
      [
        "Qualitative assessment scores and review dates",
        g.assessed ? (g.assessOverdue ? part : ok) : g.scored ? proxy : miss,
        g.assessed
          ? `${g.assessed} assessment${g.assessed === 1 ? "" : "s"} in force for ${g.assessedManagers} manager${g.assessedManagers === 1 ? "" : "s"}, read from the asset class teams' workbooks${g.assessOverdue ? `, ${g.assessOverdue} past the annual review` : ""}${g.scored ? `; ${g.scored} scores set in data/mcrf_config.json` : ""}. Limits with no score stand at 5.`
          : g.scored
            ? `${g.scored} scores set in data/mcrf_config.json; the rest stand at 5.`
            : "None on file: every limit stands as the quantitative limit.",
        `Assessments for the limits at or above ${M.amber}% that have none, and annual reviews where they are due, saved in the assessments folder.`,
      ],
      ["Internal teams' 20-year active value at risk", g.teamsShort ? proxy : ok, `Each team's history runs back as far as its strategies' returns in the Data Layer (from ${C.longMonth(DATA.managers ? DATA.managers.from : f.month)}); 20 years needs 2006 onwards.`, "Strategy returns before 2019, or the team's active VaR from MSCI RiskManager."],
      ["Internal teams' current positions", proxy, "Today's weights times each strategy's monthly return against its benchmark, rather than the positions themselves.", "Active risk by team from MSCI RiskManager's active portfolios."],
    ];
    put("lim-data-lede", C.esc("The framework asks for figures the Data Layer gives only in part. Where it does not, the tabs use the proxy shown, so the limits are a guide until each gap is filled."));
    put(
      "lim-data-table",
      `<thead><tr><th class="text" scope="col">The framework needs</th><th class="text" scope="col">Status</th><th class="text" scope="col">What the tabs use now</th><th class="text" scope="col">To close the gap</th></tr></thead><tbody>` +
        rows.map(([a, b, c, d]) => `<tr><th class="text wrap" scope="row">${C.esc(a)}</th><td class="text">${b}</td><td class="text wrap">${C.esc(c)}</td><td class="text wrap">${C.esc(d)}</td></tr>`).join("") +
        "</tbody>"
    );
    const sg = (M.suggest || []).slice(0, 8);
    put(
      "lim-data-notes",
      sg.length
        ? `<p>${C.esc("Possible links to check: issuers VFMC holds whose name starts like a manager's that is not set up as a group.")}</p><ul class="lim-suggest">${sg.map((s) => `<li>${C.esc(`${M.parents[s.parent].name}: ${cleanName(s.name)}, ${C.money(s.v)} held`)}</li>`).join("")}</ul>`
        : ""
    );
  }

  // A history chart's figures in words, for screen readers: each line's latest use and its highest.
  function limHistLabel(M, series, what) {
    const parts = series.map((s) => {
      let hi = -1;
      let last = -1;
      s.values.forEach((v, j) => {
        if (!C.isNum(v)) return;
        last = j;
        if (hi < 0 || v > s.values[hi]) hi = j;
      });
      if (last < 0) return `${s.name}: no figures`;
      return `${s.name} ${useOf(s.values[last])} at ${monthEnd(M.months[last])}, highest ${useOf(s.values[hi])} at ${monthEnd(M.months[hi])}`;
    });
    return `${what}. ${parts.join("; ")}.`;
  }
  // The history charts are drawn at the plot's width, after the tables.
  function drawLimitCharts() {
    if (!limNow) return;
    const { f, rows } = limNow;
    const M = f.M;
    if (perfNow.wop) drawContrib("lim-perf-plot", f, perfNow.wop.items, "The largest manager groups");
    if (!M.configured) {
      put("lim-history-lede", C.esc("The use of each limit over time needs the framework's figures."));
      put("lim-history-plot", "");
      put("lim-drill-plot", "");
      return;
    }
    const plot = $("lim-history-plot");
    const W = Math.max(320, Math.round(plot.clientWidth || 640));
    const top = rows.filter((r) => limShown(r.gi)).slice(0, 6);
    const series = top.map((r, j) => ({ name: r.short || r.name, cls: `lh-s${j}`, values: LIM.wopHistory(M, r.gi, state.limWhatIf, state.limCount) }));
    const halfW = (w) => half(w);
    put("lim-history-plot", LIM.historyChart({ months: M.months, series, W, H: 260, amber: M.amber, sel: f.k, half: halfW, label: limHistLabel(M, series, "Use of whole-of-portfolio limits at each month-end") }));
    put(
      "lim-history-lede",
      C.esc(`The ${countOf(top.length, state.limPicked ? "chosen manager group" : "manager group")} using the most of their whole-of-portfolio limits at ${monthEnd(f.month)}, at each month-end since ${C.longMonth(M.months[0])}. Point at a month to read it.`)
    );
    const r = rows.find((x) => x.gi === state.limPick);
    const dp = $("lim-drill-plot");
    if (r) {
      const Wd = Math.max(320, Math.round(dp.clientWidth || 640));
      const one = [{ name: r.short || r.name, cls: "lh-s0", values: LIM.wopHistory(M, r.gi, state.limWhatIf, state.limCount) }];
      put("lim-drill-plot", LIM.historyChart({ months: M.months, series: one, W: Wd, H: 200, amber: M.amber, sel: f.k, half: halfW, label: limHistLabel(M, one, "Use of its whole-of-portfolio limit at each month-end") }));
    } else put("lim-drill-plot", "");
  }

  function bindLimits() {
    const panels = [$("panel-mcrf-ac"), $("panel-mcrf-wop")].filter(Boolean);
    const smooth = () => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");
    segmented($("lim-count"), "data-lcount", (v) => {
      if (state.limCount === v) return;
      state.limCount = v;
      renderAll();
      settle();
    });
    $("lim-pick-select").addEventListener("change", (e) => {
      state.limPick = Number(e.target.value);
      renderAll();
    });
    const onClick = (panel) => (e) => {
      const t = e.target.closest(
        "button[data-lpick], button[data-lcls], button[data-lall], button[data-lreset], button[data-lold], button[data-lx], button[data-lxall], button[data-lxcsv], button[data-lgo], button[data-lxf], button[data-lacx], button[data-lmgr], button[data-acxcsv]"
      );
      if (!t || !panel.contains(t)) return;
      const d = t.dataset;
      if (d.acxcsv != null) {
        if (acFundsNow && acFundsNow.r.si === Number(d.acxcsv)) acFundsCsv(acFundsNow);
        return;
      }
      if (d.lpick != null) {
        // A group, from either tab, opens up close on the WoP tab; a score or an assessment, with its assessments open,
        // or, with none on file, at its what-if scores.
        const where = jumpFrom(t);
        state.limPick = Number(d.lpick);
        const ids = d.aid ? d.aid.split(",") : [];
        ids.forEach((id) => state.limAssessOpen.add(id));
        if (state.tab !== "mcrf-wop") showTab("mcrf-wop", false, null);
        else renderAll();
        jumpTo(where);
        const first = ids.length ? document.querySelector(`#lim-drill-assess details[data-aid="${CSS.escape(ids[0])}"]`) : null;
        (first || (ids.length ? $("lim-assess-heading") : d.lgo ? $(d.lgo) : $("lim-drill"))).scrollIntoView({ block: "start", behavior: smooth() });
        $("lim-pick-select").focus({ preventScroll: true });
      } else if (d.lx != null) {
        // A figure opens beneath its row to what it is made of, and closes again; one at a time.
        const gi = Number(d.lrow);
        const same = !!state.limX && state.limX.gi === gi && state.limX.which === d.lx;
        state.limX = same ? null : { gi, which: d.lx };
        ["lim-x-issue", "lim-x-deriv", "lim-x-direct"].forEach((id) => {
          state.limXF.delete(id);
          state.limXAll.delete(id);
        });
        renderAll();
        const b = $("lim-wop-table").querySelector(`button.lim-xbtn[data-lx="${d.lx}"][data-lrow="${gi}"]`);
        if (b) b.focus({ preventScroll: !d.lxclose });
        const reg = $("lim-x-region");
        if (reg) reg.scrollIntoView({ block: "nearest", behavior: smooth() });
      } else if (d.lxall != null) {
        if (state.limXAll.has(d.lxall)) state.limXAll.delete(d.lxall);
        else state.limXAll.add(d.lxall);
        renderAll();
        const b = panel.querySelector(`button[data-lxall="${CSS.escape(d.lxall)}"]`);
        if (b) b.focus({ preventScroll: true });
      } else if (d.lmgr != null) {
        const where = jumpFrom(t);
        state.mgrPick = d.lmgr;
        showTab("managers", false, null);
        jumpTo(where);
        const el = $("mgr-drill");
        if (el) el.scrollIntoView({ block: "start", behavior: smooth() });
      } else if (d.lacx != null) {
        // A manager's share of its class opens to its funds and mandates beneath its row, and closes again.
        const si = Number(d.lacx);
        const same = state.limAcX === si;
        state.limAcX = same ? null : si;
        renderAll();
        const b = $("lim-class-table").querySelector(`button.lim-xbtn[data-lacx="${si}"]`);
        if (b) b.focus({ preventScroll: !d.lxclose });
        const reg = $("lim-acx-region");
        if (reg) reg.scrollIntoView({ block: "nearest", behavior: smooth() });
      } else if (d.lxf != null) {
        // A sum above a table of positions shows its rows alone; All shows them all again.
        if (d.lxf) state.limXF.set(d.lxt, d.lxf);
        else state.limXF.delete(d.lxt);
        renderAll();
        const b = panel.querySelector(`button[data-lxt="${CSS.escape(d.lxt)}"][data-lxf="${CSS.escape(d.lxf)}"]`);
        if (b) b.focus({ preventScroll: true });
      } else if (d.lxcsv != null) {
        const r = limNow && limNow.rows.find((x) => x.gi === Number(d.lrow));
        if (r) xCsv(limNow.f, r, d.lxcsv);
      } else if (d.lgo != null) {
        const to = $(d.lgo);
        if (!to) return;
        const where = jumpFrom(t);
        to.scrollIntoView({ block: "start", behavior: smooth() });
        jumpTo(where);
      } else if (d.lold != null) {
        state.limOld = !state.limOld;
        renderAll();
        const m = $("lim-old-more");
        if (m) m.focus();
      } else if (d.lcls != null) {
        state.limCls = d.lcls;
        if (!$("panel-mcrf-ac").contains(t)) {
          const where = jumpFrom(t);
          showTab("mcrf-ac", false, null);
          jumpTo(where);
          $("lim-classes").scrollIntoView({ block: "start", behavior: smooth() });
          return;
        }
        renderAll();
        const b = $("lim-class-pick").querySelector(`button[data-lcls="${CSS.escape(d.lcls)}"]`);
        if (t.classList.contains("lm-cell")) $("lim-class-pick").scrollIntoView({ block: "nearest" });
        else if (t.closest("#ac-status-table")) $("lim-classes").scrollIntoView({ block: "start", behavior: smooth() });
        if (b) b.focus({ preventScroll: true });
      } else if (d.lall != null) {
        state.limAll = !state.limAll;
        renderAll();
        const m = $(t.id || "lim-wop-more");
        if (m) m.focus();
      } else if (d.lreset != null) {
        state.limWhatIf = {};
        limSliders = "";
        renderAll();
      }
    };
    panels.forEach((p) => p.addEventListener("click", onClick(p)));
    const panel = $("panel-mcrf-wop");
    // A what-if score redraws everything but the sliders themselves.
    let frame = 0;
    // An assessment opened or closed stays so as the page redraws (toggle does not bubble, so it is caught on the way
    // down).
    panel.addEventListener(
      "toggle",
      (e) => {
        const d = e.target;
        if (!(d instanceof HTMLDetailsElement) || !d.dataset.aid) return;
        if (d.open) state.limAssessOpen.add(d.dataset.aid);
        else state.limAssessOpen.delete(d.dataset.aid);
      },
      true
    );
    // Escape closes a figure opened beneath its row, back at the figure.
    $("panel-mcrf-ac").addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || state.limAcX === null || !(e.target instanceof Element) || !e.target.closest("#lim-acx-region, button[data-lacx]")) return;
      const si = state.limAcX;
      state.limAcX = null;
      renderAll();
      const b = $("lim-class-table").querySelector(`button.lim-xbtn[data-lacx="${si}"]`);
      if (b) b.focus();
    });
    panel.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !state.limX || !(e.target instanceof Element) || !e.target.closest("#lim-x-region, button.lim-xbtn")) return;
      const { gi, which } = state.limX;
      state.limX = null;
      renderAll();
      const b = $("lim-wop-table").querySelector(`button.lim-xbtn[data-lx="${which}"][data-lrow="${gi}"]`);
      if (b) b.focus();
    });
    panel.addEventListener("input", (e) => {
      const t = e.target.closest("input[data-lscore]");
      if (!t) return;
      const v = Number(t.value);
      state.limWhatIf[t.dataset.lscore] = v;
      t.setAttribute("aria-valuetext", `${v} of 10`);
      const out = t.parentElement.querySelector("output");
      if (out) out.textContent = C.fmt(v, 1);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        renderLimits();
        drawLimitCharts();
        tableTools($("panel-mcrf-wop"));
      });
    });
  }

  /* ---------- MCRF Internal: the internal teams' limit ---------- */

  let teamNow = null;
  function teamWhy(ln) {
    const n = ln.name.toLowerCase();
    if (ln.cls === "OV") return "Active asset allocation and whole-of-portfolio trades are governed by their own delegations, so the framework leaves them out.";
    if (/synthetic|passive/.test(n)) return "A market exposure, whose risk the strategic asset allocation and the IRMP cover.";
    if (ln.cls === "CH" || n === "cash") return "Cash held for the portfolio.";
    if (/private equity/.test(n)) return "A legacy private equity programme, run down.";
    return "Not in a team: add it to a team in data/mcrf_config.json if it should count.";
  }
  function renderTeams() {
    const f = limFrame();
    const M = f.M;
    limMonthNote("team-month-note", f);
    limSetupNote("team-setup-note", M, true);
    const on = f.k >= 0;
    TEAM_SECTIONS.forEach((s) => {
      if (s !== "brief") $(`team-${s}`).hidden = !on;
    });
    if (!on) {
      teamNow = null;
      put("team-statement", `<p>${C.esc(`There are no figures for ${C.longMonth(months[state.i])}.`)}</p>`);
      ["team-status-table", "team-basis-line"].forEach((id) => put(id, ""));
      return;
    }
    const teams = LIM.teamRows(M, f.k);
    teamNow = { f, teams };
    drawPicker("team-mpick", teams.map((t) => ({ key: t.ti, name: t.name, sub: C.isNum(t.w) ? `${pc(t.w, 2)} of FUM` : "" })));
    const lim = ((M.params || {}).teams || {}).limit;
    const when = monthEnd(f.month);
    const total = teams.reduce((s, t) => s + (t.w || 0), 0);
    const scored = teams.filter((t) => C.isNum(t.util));
    const ps = [];
    if (scored.length && C.isNum(lim)) {
      const top = scored.slice().sort((a, b) => b.util - a.util)[0];
      const over = scored.filter((t) => t.status === "over");
      const amber = scored.filter((t) => t.status === "amber");
      ps.push(
        over.length
          ? `At ${C.esc(when)}, ${limList(over.map((t) => `<span class="lim-name">${C.esc(t.name)}</span>`))} ${over.length === 1 ? "is" : "are"} over the team limit of ${limFig(pc(lim, 1))} of FUM.`
          : `At ${C.esc(when)}, every internal team is within the limit of ${limFig(pc(lim, 1))} of FUM on both tracking error and active value at risk${amber.length ? `, though ${limList(amber.map((t) => C.esc(t.name)))} ${amber.length === 1 ? "is" : "are"} above ${M.amber}% of it` : ""}.`
      );
      ps.push(
        `${C.esc(top.name)} uses the most: its ${top.binding === "te" ? "5-year tracking error" : "active value at risk"} is ${limFig(pc(top.binding === "te" ? top.te : top.var, 3))} of FUM, ${limFig(useOf(top.util))} of the limit, from ${limFig(pc(top.w, 1))} of FUM at ${limFig(pc(top.binding === "te" ? top.teOwn : top.varOwn, 2))} on its own.`
      );
    }
    ps.push(`The ${countOf(teams.length, "team")} run ${limFig(pc(total, 1))} of VFMC's ${limFig(bn(f.total, 1))}.`);
    const tp = teams.map((t) => ({ t, name: t.name, v: C.isNum(t.w) ? (t.w / 100) * f.total : null, p: perfOf(M.teams[t.ti].lines, f.k, false), po: () => perfOff(M.teams[t.ti].lines, f.k, false) }));
    const t3 = tp.filter((x) => x.p && x.p.a && x.p.a["3y"] && C.isNum(x.p.a["3y"].alpha) && !x.p.a["3y"].partial);
    // The note and the official figures only where the teams' own estimates move: their alpha together at today's
    // sizes differs by 0.05pp of FUM or more from the official figure.
    const g0 = mcrfGap();
    const nowT = g0 ? contribTotal(f, tp, false) : null;
    const offT = g0 ? contribTotal(f, tp, true) : null;
    const g = g0 && C.isNum(nowT) && C.isNum(offT) && Math.abs(nowT - offT) >= 0.05 ? g0 : null;
    if (g && t3.length) ps.push(mcrfProvNote(g));
    if (t3.length) {
      const fig = (x) => limFig(`${C.signed(x.p.a["3y"].alpha, 2)}pp`, signTone(x.p.a["3y"].alpha));
      const te = (x) => (C.isNum(x.p.a["3y"].te) ? ` at ${limFig(pc(x.p.a["3y"].te, 2))} tracking error` : "");
      // A team's official figure follows its own where the note is shown, or where its own figure moved by 0.10pp or
      // more, the first naming the month.
      let named = false;
      const off = (x) => {
        if (!g0) return "";
        const o = x.po();
        const ov = o && o.a && o.a["3y"] ? o.a["3y"].alpha : null;
        if (!C.isNum(ov) || (!g && Math.abs(ov - x.p.a["3y"].alpha) < 0.1)) return "";
        const s = offWords(g0, ov, !named);
        named = true;
        return C.esc(s);
      };
      ps.push(
        `${cap(mgrSpan(t3[0].p.a["3y"].w))}, after fees${perfProv() ? ", on provisional figures" : ""}, ${limList(t3.map((x, j) => `<span class="lim-name">${C.esc(x.t.name)}</span> ${j === 0 ? "returned " : ""}${fig(x)}${j === 0 ? " a year against its benchmark" : ""}${te(x)}${off(x)}`))}.`
      );
    }
    const contrib = contribWords(f, tp, "the teams", g);
    if (contrib) ps.push(contrib);
    put("team-statement", stmtHtml(ps));
    put(
      "team-status-table",
      scored.length
        ? `<caption class="visually-hidden">Each team's use of its limit</caption><thead><tr><th class="text" scope="col">Team</th><th class="bar-cell" scope="col">Use of limit</th><th scope="col">Use</th></tr></thead><tbody>` +
            teams.map((t) => `<tr><th class="text" scope="row">${C.esc(t.name)}</th><td class="bar-cell">${LIM.utilBar({ util: t.util, amber: M.amber })}</td><td class="${t.status === "over" ? "behind" : ""}">${LIM_MARK[t.status] || ""}${useOf(t.util)}</td></tr>`).join("") +
            "</tbody>"
        : ""
    );
    const tcfg = (M.params || {}).teams || {};
    put(
      "team-basis-line",
      C.esc(
        `Weights at ${when}, in total VFMC FUM. Tracking error over ${tcfg.teLookback || 60} months; active value at risk at ${Math.round((tcfg.varLevel || 0.95) * 100)}% over up to ${tcfg.varLookback || 240} months of monthly returns, each in per cent of FUM.`
      )
    );
    put(
      "team-risk-lede",
      C.esc(
        `Each team's tracking error and active value at risk, on its own and scaled by its share of FUM, against the team limit; the larger of the two scaled figures is the use. Over the limit, ${limGov(M, "teams")}. Open a team to see its strategies. Today's weights are applied to each strategy's history of returns against its benchmark, as the framework measures them.`
      )
    );
    const head = `<thead><tr><th class="text" scope="col">Team</th><th scope="col">Of FUM</th><th scope="col">Tracking error</th><th scope="col">Scaled</th><th scope="col">Value at risk</th><th scope="col">Scaled</th><th class="bar-cell" scope="col">Use of limit</th><th scope="col">Use</th></tr></thead>`;
    const body = teams
      .filter((t) => teamShown(t.ti))
      .map((t) => {
        const ti = t.ti;
        const open = state.teamOpen.has(ti);
        const row =
          `<tr><th class="text" scope="row"><span class="mgr-name"><button type="button" class="expander" data-topen="${ti}" aria-expanded="${open}" aria-label="${open ? "Hide" : "Show"} the strategies of ${C.esc(t.name)}">${CHEVRON}</button>${C.esc(t.name)}</span></th>` +
          `<td>${pc(t.w, 2)}</td><td>${tipped(pc(t.teOwn, 2), `${t.name}'s tracking error on its own: ${pc(t.teOwn, 2)} a year`, `Over ${t.n} months.`)}</td><td class="${t.binding === "te" ? "lim-bind" : ""}">${pc(t.te, 3)}</td>` +
          `<td>${tipped(pc(t.varOwn, 2), `${t.name}'s active value at risk on its own: ${pc(t.varOwn, 2)} in a month`, `From ${t.nVar} months.`)}</td><td class="${t.binding === "var" ? "lim-bind" : ""}">${pc(t.var, 3)}</td>` +
          `<td class="bar-cell">${LIM.utilBar({ util: t.util, amber: M.amber })}</td><td class="${t.status === "over" ? "behind" : ""}">${LIM_MARK[t.status] || ""}${useOf(t.util)}</td></tr>`;
        const parts = open
          ? t.parts
              .map((p) => {
                const ln = M.lines[p.line];
                return `<tr class="depth-1"><th class="text" scope="row"><span class="mgr-name">${C.esc(ln.name)}</span></th><td>${pc(p.w, 2)}</td><td></td><td>${C.isNum(p.te) ? pc(p.te, 3) : NA}</td><td></td><td></td><td class="bar-cell"></td><td></td></tr>`;
              })
              .join("") +
            (M.teams[ti].lines.filter((li) => !t.parts.some((p) => p.line === li) && (M.lines[li].v[f.k] || 0) > 0).length
              ? `<tr class="depth-1"><td class="text muted wrap" colspan="8">${C.esc(
                  `With no returns of their own in the Data Layer, taken to move like the rest: ${M.teams[ti].lines
                    .filter((li) => !t.parts.some((p) => p.line === li) && (M.lines[li].v[f.k] || 0) > 0)
                    .map((li) => `${M.lines[li].name} (${pc((M.lines[li].v[f.k] / f.total) * 100, 2)})`)
                    .join(", ")}.`
                )}</td></tr>`
              : "")
          : "";
        return row + parts;
      })
      .join("");
    put("team-table", `<caption class="visually-hidden">Each internal team's active risk against the team limit</caption>${head}<tbody>${body}</tbody>`);
    put(
      "team-legend",
      `<span class="key"><span class="lim-bind">Semibold</span>: the measure that sets the use</span> <span class="key">${LIM_MARK.amber}At or above ${M.amber}%</span> <span class="key">${LIM_MARK.over}Over the limit</span>`
    );
    put(
      "team-risk-notes",
      `<p>${C.esc(
        "Scaled tracking error is the team's share of FUM times its tracking error: what it adds to VFMC's tracking error on its own. In an open team, each strategy's figure is its own scaled tracking error; together they exceed the team's, as the strategies' active returns do not move together. AAA and whole-of-portfolio trades held inside a team's portfolios are counted with it, as the Data Layer does not tell them apart."
      )}</p>`
    );
    // What each team brings the portfolio, largest first, opening into its strategies as above.
    put(
      "team-perf-lede",
      C.esc(
        `What each team brings the portfolio, largest first: its alpha contribution and tracking error scaled by FUM (its strategies' alpha and tracking error times the team's share of total VFMC FUM), then their own alpha after fees and tracking error against their benchmarks, from the Managers tab, to ${upTo(mcrfEnd())}. Open a team to see its strategies.`
      )
    );
    const byW = tp.filter((x) => teamShown(x.t.ti)).sort((a, b) => (b.v || 0) - (a.v || 0));
    perfNow.int = { f, items: byW };
    put("team-perf-chart-title", C.esc(`The ${countOf(byW.length, state.teamPicked ? "chosen team" : "team")}: alpha contribution and tracking error scaled by FUM, 3 years`));
    const useT = (t) => `<td class="${t.status === "over" ? "behind" : ""}">${LIM_MARK[t.status] || ""}${useOf(t.util)}</td>`;
    put(
      "team-perf-table",
      `<caption class="visually-hidden">Each internal team's alpha contribution, tracking error scaled by FUM, alpha after fees and tracking error over 3 months, 1 year and 3 years</caption>${perfHead("Team", ["Use"])}<tbody>` +
        byW
          .map(({ t, v, p }) => {
            const ti = t.ti;
            const open = state.teamOpen.has(ti);
            const head = `<span class="mgr-name"><button type="button" class="expander" data-topen="${ti}" aria-expanded="${open}" aria-label="${open ? "Hide" : "Show"} the strategies of ${C.esc(t.name)}">${CHEVRON}</button>${C.esc(t.name)}</span>${coverSub(p)}`;
            const kids = open
              ? M.teams[ti].lines
                  .filter((li) => (M.lines[li].v[f.k] || 0) > 0)
                  .sort((a, b) => M.lines[b].v[f.k] - M.lines[a].v[f.k])
                  .map((li) =>
                    perfRow(f, { head: `<span class="mgr-name">${C.esc(M.lines[li].name)}</span>`, who: M.lines[li].name, v: M.lines[li].v[f.k], p: perfOf([li], f.k, false), extra: "<td></td>", cls: "depth-1" })
                  )
                  .join("")
              : "";
            return perfRow(f, { head, who: t.name, v, p, extra: useT(t) }) + kids;
          })
          .join("") +
        `</tbody>${byW.length ? `<tfoot>${perfTotal(f, { label: state.teamPicked ? `The ${countOf(byW.length, "chosen team")}` : `All ${countOf(byW.length, "team")}`, items: byW, all: perfOf(byW.flatMap((x) => M.teams[x.t.ti].lines), f.k, false), blanks: 1 })}</tfoot>` : ""}`
    );
    put("team-perf-legend", perfLegend());
    put("team-perf-notes", perfNotes("A team's figures combine its strategies by their weights each month, and strategies with no returns on the Managers tab are taken to move like the rest. Its tracking error scaled by FUM here is over each window; the team limit above takes it over 5 years. The total's tracking error is the teams' together, which is less than the sum of each one's, as their risks partly offset."));
    put(
      "team-history-lede",
      C.esc(`Each team's use of the limit at every month-end since ${C.longMonth(M.months[0])}, with today's mix of strategies at each month's weights.`)
    );
    const out = M.unteamed.map((li) => M.lines[li]).filter((ln) => (ln.v[f.k] || 0) > 0).sort((a, b) => b.v[f.k] - a.v[f.k]);
    put("team-out-lede", C.esc(`VFMC's own strategies that are in no team: ${pc((out.reduce((s, ln) => s + ln.v[f.k], 0) / f.total) * 100, 1)} of FUM, and why each is left out.`));
    const clsName = CLASS_NAME();
    put(
      "team-out-table",
      `<thead><tr><th class="text" scope="col">Strategy</th><th class="text" scope="col">Asset class</th><th scope="col">Of FUM</th><th class="text" scope="col">Why it is not in a team</th></tr></thead><tbody>` +
        out.map((ln) => `<tr><th class="text" scope="row">${C.esc(ln.name)}</th><td class="text">${C.esc(clsName.get(ln.cls) || ln.cls)}</td><td>${pc((ln.v[f.k] / f.total) * 100, 2)}</td><td class="text wrap">${C.esc(teamWhy(ln))}</td></tr>`).join("") +
        "</tbody>"
    );
    put("team-out-notes", `<p>${C.esc("Teams are set by patterns on the strategies' names in data/mcrf_config.json; a strategy moves into a team when a pattern names it.")}</p>`);
  }
  function drawTeamChart() {
    if (!teamNow) return;
    const { f } = teamNow;
    const M = f.M;
    if (perfNow.int) drawContrib("team-perf-plot", f, perfNow.int.items, "The internal teams");
    if (!M.configured) {
      put("team-history-plot", "");
      return;
    }
    const plot = $("team-history-plot");
    const W = Math.max(320, Math.round(plot.clientWidth || 640));
    const series = M.teams.map((t, j) => ({ name: t.name, cls: `lh-s${j}`, values: LIM.teamHistory(M, j) })).filter((_, j) => teamShown(j));
    put("team-history-plot", LIM.historyChart({ months: M.months, series, W, H: 240, amber: M.amber, sel: f.k, half: (w) => half(w), label: limHistLabel(M, series, "Use of the team limit at each month-end") }));
  }
  function bindTeams() {
    const panel = $("panel-mcrf-int");
    panel.addEventListener("click", (e) => {
      const t = e.target.closest("button[data-topen]");
      if (!t || !panel.contains(t)) return;
      const k = Number(t.dataset.topen);
      const inPerf = !!t.closest("#team-perf-table");
      if (state.teamOpen.has(k)) state.teamOpen.delete(k);
      else state.teamOpen.add(k);
      renderAll();
      const b = panel.querySelector(`${inPerf ? "#team-perf-table" : "#team-table"} button[data-topen="${k}"]`);
      if (b) b.focus();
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
      C.esc([`Expected returns from ${LENS_WORD[plan.lens] || plan.lens}`, `on ${sleeve}`, `${isProv(e) ? "provisional" : "official"} figures to ${em}`].join(" · "))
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
  // What the external managers and manager limits tiles draw their lines from.
  let ovTiles = null;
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
    { key: "mgr", label: "External managers, 3 years", drill: "managers:mgr-bridge", set: "mgrWin=3y" },
    { key: "te", label: "Tracking error, 3 years", drill: "risk:risk-roll-chart", set: "win=3y" },
    { key: "fees", label: "Fees paid", drill: "fees:fee-cum-chart", set: "feeWin=3y" },
    { key: "lim", label: "MCRF limits", drill: "mcrf-wop:lim-wop" },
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

  // The front page's view of the newer tabs. MCRF limits: the most used whole-of-portfolio limit, and the limits and
  // teams over or at or above the share that calls for a qualitative assessment, with the assessments past their annual
  // review, as the MCRF tabs show the month (the Count included). Managers: what the external managers added
  // over 3 years, how many beat their own benchmarks, and any whose whole record says they are costing value.
  function ovLimits() {
    if (!LIM_MODEL || !LIM_MODEL.configured) return null;
    const f = limFrame();
    if (f.k < 0) return null;
    const M = f.M;
    let rows, ac, teams;
    try {
      rows = LIM.wopRows(M, f.k, {}, state.limCount, f.asOf);
      ac = LIM.limitedClasses(M, f.k).flatMap((c) => LIM.classRows(M, f.k, c.key, {}, f.asOf).map((r) => ({ ...r, cls: c.key, clsName: c.name })));
      teams = LIM.teamRows(M, f.k).filter((t) => C.isNum(t.util));
    } catch (err) {
      console.error(err);
      return null;
    }
    if (!rows.length) return null;
    const top = rows.slice().sort((a, b) => (limUse(b) ?? -1) - (limUse(a) ?? -1))[0];
    const hot = (r) => r.status === "over" || r.status === "amber";
    const late = LIM.assessList(M, f.asOf).filter((a) => a.state === "inForce" && a.overdue);
    const oldest = late.length ? late.reduce((x, y) => ((y.due || y.month) < (x.due || x.month) ? y : x)) : null;
    const byUse = (a, b) => (b.use ?? -1) - (a.use ?? -1);
    return {
      f, M, rows, ac, teams, top,
      watch: {
        wop: rows.filter(hot).map((r) => ({ name: r.name, use: limUse(r), status: r.status, assessed: r.assess.length > 0, overdue: r.overdue, pick: r.gi })).sort(byUse),
        cls: ac.filter(hot).map((r) => ({ name: r.name, use: limUse(r), status: r.status, assessed: !!r.assess, overdue: r.overdue, pick: r.gi, cls: r.cls, clsName: r.clsName })).sort(byUse),
        teams: teams.filter(hot).map((t) => ({ name: t.name, use: t.util, status: t.status })).sort(byUse),
        flips: countFlips(f, rows, {}).slice(0, 1).map(({ c, x }) => ({ as: COUNT_AS[c], name: x.name, use: limUse(x), status: x.status, pick: x.gi })),
        overdue: {
          n: late.length,
          oldest: oldest ? C.longMonth(oldest.due || oldest.month) : "",
          raise: new Set(ac.filter((r) => r.overdue && r.assess && r.scoreSrc === "assessed" && r.lim && C.isNum(r.adj) && C.isNum(r.lim.pre) && r.adj > r.lim.pre + 1e-9).map((r) => r.assess.id)).size,
        },
        amber: M.amber,
      },
    };
  }
  function ovManagers() {
    if (!MGR_MODEL) return null;
    const fr = mgrFrame("3y", null);
    if (!fr.w || !fr.tab) return null;
    let b, sc, rk;
    try {
      b = MGR.bridge(MGR_MODEL, fr.w);
      sc = MGR.scorecard(MGR_MODEL, fr.tab);
      rk = MGR.rank(fr.tab.rows.filter((r) => r.pkind === "external"), (r) => r.fig.va, 1);
    } catch (err) {
      console.error(err);
      return null;
    }
    const x = b && b.groups && b.groups.external;
    if (!x || !C.isNum(x.value)) return null;
    const costing = fr.tab.rows
      .filter((r) => r.level === "parent" && r.pkind === "external" && r.rec && r.rec.verdict && r.rec.verdict.key === "costing" && C.isNum(r.rec.net) && r.fig.wEnd > 0)
      .sort((p, q) => p.rec.net - q.rec.net)
      .slice(0, 2)
      .map((r) => ({ name: r.short || r.name, net: r.rec.net }));
    // While the month is provisional, the same figure to the last official month.
    let off = null;
    let eo = fr.e;
    while (eo > 0 && isProv(eo)) eo--;
    if (eo !== fr.e) {
      try {
        const wo = MGR.windowOf(MGR_MODEL, "3y", eo);
        const xo = wo ? (MGR.bridge(MGR_MODEL, wo).groups || {}).external : null;
        if (xo && C.isNum(xo.value)) off = { value: xo.value, month: months[eo] };
      } catch (err) {
        console.error(err);
      }
    }
    return { fr, b, x, sc, up: rk.up[0], down: rk.down[0], costing, off };
  }

  function renderOverview() {
    const i = state.i;
    const m = months[i];
    const em0 = C.longMonth(m);
    const prov = provOf(i);
    // `e` is the latest whole month to i, which the asset classes, fees and risk read; `eo` the latest official month.
    // While the month is provisional, the figures that stand out from their records are named on the headline, and the
    // official figures to `eo` stand beside the estimates.
    const e = officialAt(i);
    let eo = Math.min(i, L);
    while (eo > 0 && isProv(eo)) eo--;
    const odd = prov ? OV.outliers(DATA, state.key, i) : [];
    const offRows = prov && eo !== i ? OV.periods(DATA, state.key, eo) : null;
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
    const offFy = offRows && C.fyStart(months[eo]) === C.fyStart(m) ? offRows.find((r) => r.key === "fytd") : null;
    const off3y = offRows ? offRows.find((r) => r.key === "3y") : null;
    const offWhen = `Official to ${C.monthLabel(months[eo])}`;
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
      // While the month is provisional, the same period to the last official month (the financial year only while it is
      // the same one).
      const offRow = offRows && r.key !== "month" && (r.key !== "fytd" || offFy) ? offRows.find((o) => o.key === r.key) : null;
      const tip2 = [
        C.isNum(r.dollars)
          ? `${cap(against(r.dollars))} the benchmark by ${allMillions(Math.abs(r.dollars))}${r.annual ? " a year" : ""} after fees${r.partial ? ", leaving out months without figures" : ""}.`
          : "",
        r.key === "3y" && C.isNum(target) ? `The IRMP's target is ${C.signed(target)}pp a year.` : "",
        prov ? `Provisional: ${C.longMonth(prov.month)} is estimated from daily figures until the official month-end figures are in.` : "",
        offRow && C.isNum(offRow.a) ? `On official figures to ${C.longMonth(months[eo])}: ${pp(offRow.a)}${r.annual ? " a year" : ""}.` : "",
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

    // Five tiles: 3 years against the IRMP target (with the dollars it added), what the external managers added, the
    // risk taken for it, the fees paid, and the most used manager limit. Each names the month it runs to: the return
    // figures run to the month shown, or, in a month without fund totals, the latest month that has them; managers,
    // risk and fees to the latest whole month; the limits to the month-end the total VFMC tree reaches. The 3-year
    // figures take the tone the score table gives them. While the month is provisional, the 3-year tile also gives the
    // official figure to the last month-end.
    let y3 = rows.find((r) => r.key === "3y");
    let k3 = kp["3y"];
    let at3 = i;
    if ((!k3 || !C.isNum(k3.value)) && e !== i) {
      try {
        const ke = (INS.kpis(DATA, state.key, e) || []).find((x) => x.key === "3y");
        if (ke && C.isNum(ke.value)) {
          k3 = ke;
          at3 = e;
          y3 = OV.periods(DATA, state.key, e).find((r) => r.key === "3y");
        }
      } catch (err) {
        console.error(err);
      }
    }
    // The tiles' official lines name the month alone ("Official to Oct"), so each fits on its line at 1920 pixels.
    const offTile = `Official to ${C.monthLabel(months[eo]).replace(/\s+\d{4}$/, "")}`;
    const off3yNote =
      off3y && C.isNum(off3y.a) && at3 === i
        ? `${offTile}: ${pp(off3y.a)}` +
          (C.isNum(target)
            ? C.fixed(off3y.a, 2) < C.fixed(target, 2)
              ? `, ${C.magnitude(target - off3y.a)}pp off target`
              : ", meeting target"
            : "")
        : "";
    // While the month is provisional, the tracking error and fees to the last official month, for their tiles.
    const offK = {};
    if (prov && eo !== e) {
      try {
        (INS.kpis(DATA, state.key, eo) || []).forEach((x) => (offK[x.key] = x));
      } catch (err) {
        console.error(err);
      }
    }
    const coverWords = (x) =>
      !x || !C.isNum(x.gross) || !C.isNum(x.cover) ? "" : x.gross <= 0 ? "not covered" : x.cover >= 1 ? `covered ${C.fmt(x.cover, 1)} times` : `${C.fmt(x.cover * 100, 0)}% covered`;
    const dollars3 = y3 && C.isNum(y3.dollars) ? `${signedMoney(y3.dollars, allMillions)} a year after fees` : "";
    const om = ovManagers();
    const ol = ovLimits();
    // The managers' split in a provisional month whose managers' estimates disagree with their classes': to confirm.
    const gap = om ? provGap(om.fr.e) : null;
    let mgrTile = null;
    if (om) {
      const per = mgrPer(om.fr.w).trim();
      const usd = C.isNum(om.x.usd) ? `${signedMoney(om.x.usd, allMillions)}${per ? ` ${per}` : ""}` : "";
      const beat = om.sc.count ? `${om.sc.beat} of ${om.sc.count} beat their benchmarks` : "";
      mgrTile = {
        text: pp(om.x.value), unit: per, tone: C.TONE[(C.category(om.x.value, "period") || {}).key] || "", at: om.fr.e, prov: isProv(om.fr.e),
        mark: gap ? LIM_MARK.over : "",
        note: [usd, beat].filter(Boolean).join("; "),
        lines: om.off
          ? [[usd, om.sc.count ? `${om.sc.beat} of ${om.sc.count} beat benchmark` : ""].filter(Boolean).join("; "), `${offTile}: ${pp(om.off.value)}${per ? ` ${per}` : ""}`]
          : null,
      };
    }
    let limTile = null;
    if (ol) {
      const u = limUse(ol.top);
      const hot = (xs) => xs.filter((r) => r.status === "over" || r.status === "amber").length;
      const nc = hot(ol.ac);
      const nt = hot(ol.teams);
      const od = ol.watch.overdue.n;
      // Another Count that would move the most used group over its limit, or to the assessment share, said beside it.
      const fl = ol.watch.flips.find((x) => x.pick === ol.top.gi);
      const flWord = fl ? ` (${useOf(fl.use)} ${{ "With cash counted": "with cash", "Without cash": "without cash" }[fl.as] || "managed only"})` : "";
      limTile = {
        text: useOf(u), unit: "of its limit", tone: ol.top.status === "over" ? "behind" : "", at: null,
        mark: LIM_MARK[ol.top.status] || "",
        when: `at ${C.monthLabel(ol.f.month)}${state.limCount === "nocash" ? ", without cash" : state.limCount === "funds" ? ", managed only" : ""}`,
        note:
          `${ol.top.short || ol.top.name}${flWord}; ${nc ? `${nc} class ${nc === 1 ? "limit" : "limits"} at ${ol.M.amber}%+` : `class limits under ${ol.M.amber}%`}` +
          (nt ? `; ${nt} ${nt === 1 ? "team" : "teams"} at ${ol.M.amber}%+` : "") +
          (od ? `; ${od} ${od === 1 ? "review" : "reviews"} overdue` : ol.teams.length && !nt ? "; teams within" : ""),
        set: `limPick=${ol.top.gi}`,
      };
    }
    const tiles = {
      "3y": k3
        ? {
            ...k3, tone: C.TONE[(C.category(k3.value, "period") || {}).key] || "", at: at3, prov: at3 !== i && isProv(at3), note: [dollars3, off3yNote].filter(Boolean).join("; "),
            lines: off3yNote ? [dollars3, off3yNote].filter(Boolean) : null,
          }
        : null,
      mgr: mgrTile,
      te: kp.te
        ? {
            ...kp.te, at: e, note: `Information ratio ${C.fmt(kp.te.ir)}`,
            lines: offK.te && C.isNum(offK.te.value) ? [`Information ratio ${C.fmt(kp.te.ir)}`, `${offTile}: ${C.fmt(offK.te.value)}%, IR ${C.fmt(offK.te.ir)}`] : null,
          }
        : null,
      fees: kp.fees
        ? {
            ...kp.fees, at: e,
            lines: offK.fees && coverWords(offK.fees)
              ? [[`${C.fmt(kp.fees.fee)}pp of the fund`, coverWords(kp.fees)].filter(Boolean).join("; "), `${offTile}: ${coverWords(offK.fees)}`]
              : null,
          }
        : null,
      lim: limTile,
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
    const mgrLine = !om
      ? ""
      : (gap
          ? `Confirm before quoting: in ${C.longMonth(months[gap.lead])}, on provisional figures, implementation and timing is ${pp(gap.value)} of the fund, where the managers' own daily estimates disagree with their classes'. `
          : "") +
        `External managers ${om.x.value < 0 ? "cost" : "added"} ${C.fmt(Math.abs(om.x.value), 2)}pp${mgrPer(om.fr.w)} over the 3 years, VFMC's own strategies ${C.signed(om.b.groups.internal.value)}pp and implementation and timing ${C.signed(om.b.groups.structure.value)}pp` +
        (C.isNum(om.b.total)
          ? `; with asset allocation and other effects of ${C.signed(om.b.total - om.x.value - om.b.groups.internal.value - om.b.groups.structure.value)}pp, the fund's net alpha was ${C.signed(om.b.total)}pp on Net of fees 2 without franking credits, the Managers tab's basis.`
          : ".") +
        (om.off ? ` On official figures to ${C.monthLabel(om.off.month)}, external managers ${om.off.value < 0 ? "cost" : "added"} ${C.fmt(Math.abs(om.off.value), 2)}pp${mgrPer(om.fr.w)}.` : "") +
        (om.up ? ` Most: ${mgrLabel(om.up)}, ${C.signed(om.up.fig.va)}pp.` : "") +
        (om.down && om.down.fig.va < 0 ? ` Least: ${mgrLabel(om.down)}, ${C.signed(om.down.fig.va)}pp.` : "") +
        " The line adds up what they added, in dollars.";
    const LINE = {
      "3y": `The line is net alpha over 3 years, a year, at each month of the last three years${C.isNum(target) ? `; the dashes are the IRMP's target of ${C.signed(target)}pp` : ""}.`,
      mgr: mgrLine,
      te: "The line is tracking error over 3 years at each month of the last three years.",
      fees:
        (bridge ? `${bridge} ` : "") +
        "The lines add up alpha before fees (grey) and net alpha (navy) in dollars; the shading between them is the fees." +
        (state.key !== FEE_KEY ? " Fees are measured with franking credits excluded, the basis they are charged on." : ""),
      lim: ol
        ? `The whole-of-portfolio limit ${ol.top.name} uses most, after any qualitative score; ${ol.top.status === "over" ? "it is over the limit" : ol.top.status === "amber" ? `at ${ol.M.amber}% or more a qualitative assessment is due` : "it is within"}. The line is its use at each month-end, against the limit (red) and ${ol.M.amber}% of it (amber, dashed).`
        : "",
    };
    // The fees tile names its window: 3 years, or every month of fee figures until there are 3 years of them.
    const tileLabel = (d, x) =>
      d.key === "fees" && x.win ? (x.win === "3y" ? "Fees paid, 3 years" : `Fees paid, since ${C.monthLabel(months[x.from])}`) : d.label;
    put(
      "ov-tiles",
      OV_TILES.map((d) => {
        const x = tiles[d.key];
        if (!x) {
          const why =
            d.key === "lim"
              ? !LIM_MODEL
                ? "Needs the MCRF tree: select Update data"
                : !LIM_MODEL.configured
                  ? "Needs the framework's figures"
                  : `Exposures start in ${C.longMonth(LIM_MODEL.months[0])}`
              : d.key === "mgr" && !MGR_MODEL
                ? "Needs the managers' figures"
                : "Not enough months of figures yet";
          return `<div class="ov-tile"><span class="ov-tile-label"><span class="ov-tile-name"><span>${C.esc(d.label)}</span></span></span><span class="ov-tile-note">${C.esc(why)}</span></div>`;
        }
        const label = tileLabel(d, x);
        // A provisional figure says so: the month shown, or the earlier month a tile falls back to.
        const live = C.isNum(x.at) && ((x.at === i && !!prov) || !!x.prov);
        const when = x.when || `to ${C.monthLabel(months[x.at])}${live ? ", provisional" : ""}${d.key === "fees" && state.key !== FEE_KEY ? ", franking excluded" : ""}`;
        const tip = `${label}, ${when}: ${x.text}${unitOf(x.unit)}.${x.note ? ` ${x.note}.` : ""}`;
        // The fees link opens the window the tile shows.
        const set = d.key === "fees" ? `feeWin=${x.win || (feeFrame("3y").w ? "3y" : "all")}` : x.set || d.set || "";
        return drillLink(
          d.drill,
          `<span class="ov-tile-label"><span class="ov-tile-name"><span>${C.esc(label)}</span><span class="ov-asof">${live ? hatchBox("bar-return") : ""}${C.esc(when)}</span></span>` +
            '<span class="ov-tile-go" aria-hidden="true">→</span></span>' +
            `<span class="ov-tile-fig${x.tone ? ` ${x.tone}` : ""}">${x.mark || ""}${C.esc(x.text)}<small>${C.esc(unitOf(x.unit).trim())}</small></span>` +
            `<span class="ov-tile-spark" data-ospark="${d.key}" aria-hidden="true"></span>` +
            (x.lines
              ? `<span class="ov-tile-note is-lines">${x.lines.map((l) => `<span class="ov-tile-line">${C.esc(l)}</span>`).join("")}</span>`
              : `<span class="ov-tile-note">${C.esc(x.note || "")}</span>`),
          { set, cls: "ov-tile", tip, tip2: LINE[d.key] }
        );
      }).join("")
    );
    ovTiles = { om, ol, at3 };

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
      ce !== i ? `Asset classes<span class="ov-asof"> · ${C.esc(toWord(ce))}</span>` : "Asset classes"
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
          `<th rowspan="2" class="text" scope="col" tabindex="0"${tipAttr("Fees: alpha vs fee", "Whether alpha before fees covered the class's fee over 3 years: blue where it did and red where it fell short, each on moderate or strong evidence; otherwise the verdict in ink.")}><span class="tip-mark">Fees</span><span class="sub">alpha vs fee</span></th>` +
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
          ? 'Fees in <span class="ahead">blue</span> or <span class="behind">red</span>: covered, or not, by alpha before fees.'
          : covered
            ? 'Fees in <span class="ahead">blue</span>: covered by alpha before fees.'
            : short
              ? 'Fees in <span class="behind">red</span>: not covered by alpha before fees.'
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
      COUNT_WORD[ovDec.length] + (ce !== i ? `<span class="ov-asof"> · ${C.esc(toWord(ce))}</span>` : "")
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
              ? (d.split
                  ? `Of the ${signedMoney(dm.mid, allMillions)}, ${allMillions(d.split.fees)} is the fee saved by indexing, near certain, and ${allMillions(d.split.alpha)} the managers' expected shortfall before fees, the uncertain part. `
                  : "") + "The chance includes the fee saved; the evidence grade rates the managers' record after fees alone."
              : "",
            hold ? "" : "Model estimate, before transition costs and tax.",
          ].filter(Boolean).join(" ");
          if (hold)
            return (
              `<li${tipAttr(plain(d.action), tip2)}><span class="ov-rank">${k + 1}</span>` +
              `<p class="ov-dec-title">${drillLink("insights:insights-decisions", say(d.title))}<span class="ov-dec-holdwhy">${holdWhy ? `: ${say(holdWhy)}` : ""}</span></p>` +
              "</li>"
            );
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
    put("ov-watch-heading", prov && prov.incomplete
      ? `Watch list<span class="ov-asof"> · ${C.esc(toWord(e))}</span>` : "Watch list");
    const T3 = basis().total;
    // Net alpha, tracking error and information ratio over the 3 years to the last official month, which judge the
    // IRMP's target while the month is provisional.
    const o3 = { value: C.diff(C.at(T3.r3y, eo), C.at(T3.b3y, eo)), month: months[eo], te: null, ir: null };
    if (eo >= 35) {
      const rr = R.run(T3.r, eo - 35, eo);
      const bb = R.run(T3.b, eo - 35, eo);
      const fg = rr && bb ? R.figures(rr, bb) : null;
      if (fg) Object.assign(o3, { te: fg.te, ir: fg.ir });
    }
    let items = OV.watchList({
      rows: ovRows, kpis, checks: DATA.checks || [], provisional: prov, outliers: odd,
      official3y: o3,
      limits: ovTiles && ovTiles.ol ? ovTiles.ol.watch : null,
      managers: ovTiles && ovTiles.om ? ovTiles.om.costing : [],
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
    // On paper the sources line moves to the title bar (#mast-src).
    const sources = [
      "BNY Data Vault",
      "after fees",
      franked() ? "ESS franking credits included" : "ESS franking credits excluded",
      anyRound ? "net alpha worked out before rounding" : "",
      "internal use only",
    ]
      .filter(Boolean)
      .join(" · ");
    put("ov-sources", C.esc(sources));
    put("mast-src", C.esc(sources));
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
      } else if (k === "mgr") {
        // What the external managers added over the 3 years, added up in dollars month by month.
        const om = ovTiles && ovTiles.om;
        if (om) {
          const run = MGR.paths(MGR_MODEL, om.fr.w).external;
          svg = G.spark({ series: [{ v: run, dot: true }], i0: Math.max(0, om.fr.w.i0 - 1), i1: om.fr.w.i1, W, H, band: { v: run } });
        }
      } else if (k === "lim") {
        // The most used limit's use at each month-end, against the limit and the share that calls for a look.
        const ol = ovTiles && ovTiles.ol;
        if (ol) {
          const s = LIM.wopHistory(ol.M, ol.top.gi, {}, state.limCount);
          svg = G.spark({
            series: [{ v: s, dot: true }], i0: 0, i1: ol.f.k, W, H, zero: false,
            refs: [{ v: 100, cls: "spark-limit" }, { v: ol.M.amber, cls: "spark-amber" }],
          });
        }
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
    // The framework's tabs share the tip.
    const roots = [panel, $("ov-controls"), $("panel-mcrf-ac"), $("panel-mcrf-wop"), $("panel-mcrf-int")].filter(Boolean);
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
      limPick: (x) => /^\d+$/.test(x) && !!LIM_MODEL && Number(x) < LIM_MODEL.groups.length,
      limCls: (x) => !!LIM_MODEL && LIM_MODEL.classes.some((c) => c.key === x),
      mgrScope: (x) => !!MGR_MODEL && MGR_MODEL.byKey.has(x),
      mgrPick: (x) => /^p\d+$/.test(x),
      drillClass: (x) => drillClasses().some((c) => c.key === x),
      drillPeriod: (x) => x in DRILL_WIN,
    };
    // A group is picked by its number.
    const AS = { limPick: Number };
    document.addEventListener("click", (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest("a[data-drill]") : null;
      if (!a) return;
      const [tab, id] = (a.getAttribute("data-drill") || "").split(":");
      if (!TABS.includes(tab)) return;
      e.preventDefault();
      hide();
      const where = jumpFrom(a);
      (a.getAttribute("data-set") || "").split("&").forEach((pair) => {
        const [k, x] = pair.split("=");
        if (k && VALID[k] && VALID[k](x)) state[k] = AS[k] ? AS[k](x) : x;
      });
      if (tab !== state.tab) showTab(tab, false, null);
      else renderAll();
      jumpTo(where);
      if (id === "checks") $("checks-fold").open = true;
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

  /* The tabs. The address carries the tab (none for the first), so a link or a reload opens the same tab. Each tab
     chosen, and each jump to a detail, adds a history entry that remembers where the page was, so the browser's Back
     returns there; a jump also leaves a "Back to" link where it lands. */
  const tabLabel = (tab) => ($(`tab-${tab}`) ? $(`tab-${tab}`).textContent.replace(/\s+/g, " ").trim() : tab);
  const tabUrl = (tab) => (tab === TABS[0] ? location.pathname + location.search : `#${tab}`);
  function showBack(where) {
    const b = $("back-link");
    if (!b) return;
    b.hidden = !where;
    b.textContent = where ? `\u2190 Back to ${where}` : "";
  }
  // Where a jump starts: the place is kept in the current entry, and named after its tab and section.
  function jumpFrom(el) {
    const sec = el && el.closest ? el.closest("section") : null;
    const h = sec ? sec.querySelector("h2, h3") : null;
    const head = h ? h.textContent.replace(/\s+/g, " ").replace(/\s*·.*$/, "").trim() : "";
    try {
      history.replaceState({ ...(history.state || {}), tab: state.tab, y: window.scrollY }, "");
    } catch (e) {
      // A host that refuses history entries still jumps; only Back is lost.
    }
    return `${tabLabel(state.tab)}${head ? ` \u00b7 ${head}` : ""}`;
  }
  function jumpTo(where) {
    try {
      history.pushState({ tab: state.tab, from: where }, "", tabUrl(state.tab));
    } catch (e) {
      return;
    }
    showBack(where);
  }
  function showTab(tab, init = false, push = !init) {
    const was = state.tab;
    const y = window.scrollY;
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
    try {
      if (push === null) return;
      if (push && tab !== was) {
        history.replaceState({ ...(history.state || {}), tab: was, y }, "");
        history.pushState({ tab }, "", tabUrl(tab));
        showBack("");
      } else if (location.hash !== want) history.replaceState({ ...(history.state || {}), tab }, "", tabUrl(tab));
    } catch (e) {
      // A host that refuses address changes, such as a preview pane, still gets the tab; only the link is lost.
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
    // Back and forward return to the tab and the place on it that an entry remembers.
    window.addEventListener("popstate", (e) => {
      const st = e.state || {};
      const h = location.hash.slice(1);
      const tab = st.tab || (h === "" ? TABS[0] : tabOf(h));
      if (tab && tab !== state.tab) showTab(tab, false, null);
      if (C.isNum(st.y)) requestAnimationFrame(() => window.scrollTo({ top: st.y }));
      showBack(st.from || "");
    });
    $("back-link").addEventListener("click", () => history.back());
    // The tab bar stays at the top as the page scrolls; jumps land below it, however tall it wraps.
    const mast = document.querySelector(".masthead");
    if (mast && "ResizeObserver" in window) new ResizeObserver(() => document.documentElement.style.setProperty("--mast-h", `${mast.offsetHeight}px`)).observe(mast);
    // An address typed or linked to opens its tab.
    window.addEventListener("hashchange", () => {
      const h = location.hash.slice(1);
      const tab = h === "" ? TABS[0] : tabOf(h);
      if (!tab || tab === state.tab) return;
      showTab(tab, false, false);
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
    if (XS) {
      const xw = ` · ${xaDay(xaDate())}`;
      ["xa-brief-when", "xa-bridge-when", "xa-where-when", "xa-types-when", "xa-te-when", "xa-teams-when", "xa-stress-when", "xa-rates-when"].forEach((id) => $(id) && put(id, C.esc(xw)));
    }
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
    if (OFFERED["mcrf-wop"]) {
      const lf = limFrame();
      const lw = ` · ${lf.k >= 0 ? `at ${monthEnd(lf.month)}` : C.longMonth(months[state.i])}`;
      LIM_SECTIONS.forEach((s) => $(`lim-${s}-when`) && put(`lim-${s}-when`, C.esc(lw)));
      AC_SECTIONS.forEach((s) => $(`${s}-when`) && put(`${s}-when`, C.esc(lw)));
      TEAM_SECTIONS.forEach((s) => $(`team-${s}-when`) && put(`team-${s}-when`, C.esc(lw)));
    }
    if ($("ov-attr-when")) {
      const lead = { fytd: "FY to ", "1y": "year to " }[state.ovPeriod] || "";
      put("ov-attr-when", C.esc(` · ${lead}${C.monthLabel(months[state.i])}`));
    }
    // The printed title carries the month, and says when it is still provisional.
    const p = provOf(state.i);
    put("print-title", `&nbsp;against benchmark · ${C.esc(m + (p ? ` (provisional to ${p.asof})` : ""))}`);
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

  // Folded lists print in full; each is put back as it was afterwards. The Overview prints on one A4 landscape page:
  // at OV_PRINT_ZOOM when the month's wording fits, otherwise at the largest zoom down to OV_PRINT_MIN that does. Its
  // drawings are redrawn at the widths they print at, keeping their labels' size on paper.
  const OV_PAGE_W = ((297 - 2 * 12) / 25.4) * 96;
  const OV_PAGE_H = ((210 - 2 * 12) / 25.4) * 96;
  const OV_PRINT_ZOOM = 0.72;
  const OV_PRINT_MIN = 0.6;
  const OV_PRINT_SPARE = 12;
  let printing = false;
  // While the sheet is measured, the print rules apply on screen and the screen-only rules do not; `on` false puts
  // back what `on` true changed.
  const asPrint = (on, was = new Map()) => {
    if (!on) {
      was.forEach((text, rule) => (rule.media.mediaText = text));
      return was;
    }
    for (const sheet of document.styleSheets) {
      let rules = [];
      try {
        rules = sheet.cssRules;
      } catch (e) {
        continue;
      }
      for (const rule of rules) {
        if (!(rule instanceof CSSMediaRule)) continue;
        const text = rule.media.mediaText;
        const to = /^print$/i.test(text.trim()) ? "all" : /^screen\b/i.test(text.trim()) ? "not all" : null;
        if (to) {
          was.set(rule, text);
          rule.media.mediaText = to;
        }
      }
    }
    return was;
  };
  // Lays the Overview out at the width it prints at for zoom z, draws its figures there, and returns its height on
  // paper, in px at 96 to the inch.
  function sheetHeight(z) {
    document.documentElement.style.setProperty("--ov-print-zoom", String(z));
    document.body.style.width = `${Math.round(OV_PAGE_W / z)}px`;
    renderCharts();
    const was = asPrint(true);
    try {
      return $("panel-overview").getBoundingClientRect().bottom - document.documentElement.getBoundingClientRect().top;
    } finally {
      asPrint(false, was);
    }
  }
  function printFolds() {
    window.addEventListener("beforeprint", () => {
      document.querySelectorAll("details.fold:not([open])").forEach((d) => {
        d.dataset.wasShut = "1";
        d.open = true;
      });
      if (state.tab !== "overview") return;
      printing = true;
      // The narrow-window layouts give way while the page is measured at the width it prints at. A smaller zoom
      // widens the page, so its text wraps less: the zoom falls in proportion to the overflow until the sheet fits,
      // then rises a step at a time while the next step still fits.
      document.documentElement.classList.add("ov-measure");
      const room = OV_PAGE_H - OV_PRINT_SPARE;
      let z = OV_PRINT_ZOOM;
      let fit = 0;
      let over = Infinity;
      try {
        for (let step = 0; step < 6; step++) {
          const h = sheetHeight(z);
          if (h <= room) fit = z;
          else over = z;
          const next = fit ? Math.round(fit * 100 + 1) / 100 : Math.max(OV_PRINT_MIN, Math.floor(((z * room) / h) * 100) / 100);
          if (next >= over || next > OV_PRINT_ZOOM || next === z) break;
          z = next;
        }
        if ((fit || OV_PRINT_MIN) !== z) sheetHeight(fit || OV_PRINT_MIN);
      } catch (err) {
        console.error(err);
      }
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
      document.documentElement.style.removeProperty("--ov-print-zoom");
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
  watchFolds();
})();
