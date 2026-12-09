/*
 * Vault returns dashboard. Renders window.VAULT_DATA (written by refresh_vault_data.py) with the
 * calculations in vault_calc.js. Plain browser JavaScript with no libraries; works from file:// too.
 */
(function () {
  "use strict";

  const DATA = window.VAULT_DATA;
  const C = window.VaultCalc;
  const $ = (id) => document.getElementById(id);

  if (!C || !DATA || !Array.isArray(DATA.months) || !DATA.months.length || !Array.isArray(DATA.clients) || !DATA.forecast) {
    $("empty").hidden = false;
    $("asat-line").textContent = "No Vault data has been loaded on this computer yet.";
    return;
  }

  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  const MINUS = "\u2212";
  const NA = '<span class="muted">n/a</span>';
  const PMARK = '<sup class="mark">p</sup><span class="visually-hidden"> (provisional)</span>';
  const FMARK = '<sup class="mark">f</sup><span class="visually-hidden"> (including franking credits)</span>';
  const isNum = C.isNum;
  const forecast = DATA.forecast;
  const latestIndex = DATA.months.length - 1;
  const latestMonth = DATA.months[latestIndex];
  // The ESS funds also have returns including franking credits, which is how the performance team reports them.
  const frankingCodes = DATA.clients.filter((c) => Array.isArray(c.actualFranking)).map((c) => c.code);

  /* ---------- Formatting ---------- */

  const formats = {};
  const nf = (dp) => formats[dp] || (formats[dp] = new Intl.NumberFormat("en-AU", {
    minimumFractionDigits: dp, maximumFractionDigits: dp,
  }));

  function fmt(v, dp = 2) {
    if (!isNum(v)) return "n/a";
    const r = Number(v.toFixed(dp));
    return (r < 0 ? MINUS : "") + nf(dp).format(Math.abs(r));
  }
  const num = (v, dp = 2) => (isNum(v) ? fmt(v, dp) : NA);
  const signed = (v, dp = 2) => (isNum(v) && Number(v.toFixed(dp)) > 0 ? "+" : "") + fmt(v, dp);
  const small = (v) => signed(v, isNum(v) && Math.abs(v) < 0.01 ? 4 : 2);
  const plain = (v) => (isNum(v) ? String(Number(v.toFixed(4))) : "");
  const inputText = (v) => (isNum(v) ? String(Number(v.toFixed(3))) : "");
  const words = (n) => NUMBER_WORDS[n] || String(n);

  const monthName = (iso) => MONTHS[Number(iso.slice(5, 7)) - 1];
  const monthLabel = (iso) => (iso ? `${monthName(iso)} ${iso.slice(0, 4)}` : "n/a");
  const dateLabel = (iso) => (iso ? `${Number(iso.slice(8, 10))} ${monthLabel(iso)}` : "n/a");
  function timeLabel(iso) {
    const h = Number(iso.slice(11, 13));
    return `${h % 12 || 12}:${iso.slice(14, 16)} ${h < 12 ? "am" : "pm"}`;
  }
  function periodLabel(from, to) {
    if (!from) return "n/a";
    if (!to || from === to) return monthLabel(from);
    if (from.slice(0, 4) === to.slice(0, 4)) return `${monthName(from)} – ${monthLabel(to)}`;
    return `${monthLabel(from)} – ${monthLabel(to)}`;
  }
  function dayRange(from, to) {
    if (!from) return "n/a";
    if (!to || from === to) return dateLabel(from);
    if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8, 10))}–${dateLabel(to)}`;
    return `${dateLabel(from)} – ${dateLabel(to)}`;
  }
  const humaniseDates = (text) => String(text).replace(/\b\d{4}-\d{2}-\d{2}\b/g, (iso) => dateLabel(iso));
  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

  function joinWords(items) {
    if (items.length < 2) return items.join("");
    return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
  }
  const clientList = (codes) => (codes.length === DATA.clients.length
    ? `All ${words(codes.length)} clients` : joinWords(codes));

  function excessHtml(v, withWord) {
    if (!isNum(v)) return NA;
    const r = Number(v.toFixed(2));
    const cls = r > 0 ? "ahead" : r < 0 ? "behind" : "";
    const word = withWord ? (r > 0 ? "ahead" : r < 0 ? "behind" : "level") : "";
    return `<span class="excess ${cls}">${signed(v)}${word ? `\u00A0<span class="word">${word}</span>` : ""}</span>`;
  }

  /* ---------- State ---------- */

  const fresh = () => C.applyLinks(C.defaultAssumptions(forecast), forecast.margins);
  const defaults = fresh();
  const presets = forecast.presets || [];
  const presetFor = (cpi) => presets.findIndex((p) => Math.abs(p.cpi - cpi) < 1e-9);

  const state = {
    assumptions: fresh(),
    preset: presetFor(defaults.longTerm.cpi),
    franking: frankingCodes.length > 0,
    model: null,
    monthIndex: latestIndex,
    range: "10",
    hover: null,
  };
  const rebuild = () => { state.model = C.buildModel(DATA, state.assumptions, { franking: state.franking }); };
  rebuild();
  const narrow = window.matchMedia ? window.matchMedia("(max-width: 720px)") : null;

  // Returns excluding franking credits reach back furthest, so they set the first month offered either way.
  const fullHistory = C.buildModel(DATA, state.assumptions);
  function firstIndex(test) {
    for (let j = 0; j <= latestIndex; j++) if (fullHistory.clients.some((c) => test(c, j))) return j;
    return latestIndex;
  }
  function firstNumber(values, from, to) {
    for (let j = from; j <= to; j++) if (isNum(values[j])) return j;
    return null;
  }
  const firstStanding = firstIndex((c, j) => isNum(c.rollingActual[j]) && isNum(c.rollingObjective[j]));
  const firstChart = firstIndex((c, j) => isNum(c.rollingActual[j]) || isNum(c.rollingObjective[j]));

  /* ---------- Header ---------- */

  function renderHeader() {
    const asAt = DATA.vaultAsAt || {};
    const parts = [`Official monthly figures from the BNY Data Vault to ${monthLabel(latestMonth)}, as at ${dayRange(asAt.from, asAt.to)}.`];
    parts.push(forecast.bloombergPulledAt
      ? `Inflation forecasts from Bloomberg, ${dateLabel(forecast.bloombergPulledAt)}.`
      : "Inflation forecasts use the team's saved assumptions, as Bloomberg was not used in this refresh.");
    parts.push(`Refreshed ${dateLabel(DATA.generatedAt)} at ${timeLabel(DATA.generatedAt)}.`);
    const warnings = DATA.warnings || [];
    if (warnings.length) parts.push(`The refresh reported ${words(warnings.length)} warning${warnings.length === 1 ? "" : "s"}; see the data check.`);
    $("asat-line").textContent = parts.join(" ");
    $("footer").textContent = "Official VFMC client figures and Bloomberg-derived values, for internal use only. "
      + `The data was refreshed on ${dateLabel(DATA.generatedAt)}; it is kept on this computer and is not part of the repository.`;
    $("actions").hidden = false;
    $("content").hidden = false;
  }

  /* ---------- Where each client stands ---------- */

  function objectiveTextAt(c, month) {
    if (c.inception && month < c.inception) return `Not yet invested (from ${monthLabel(c.inception)})`;
    const h = (c.objectiveInfo.history || []).find((e) => e.from <= month && month <= e.to);
    return h ? h.text : "n/a";
  }

  // The objective's wording already gives the horizon, so only a different window needs saying (VIF before 10 years).
  function windowNote(c, w) {
    const horizon = (c.objectiveInfo.horizonYears || 10) * 12;
    if (!w || w === horizon) return "";
    if (c.inception && w < horizon) return `Measured over ${w} months, since inception`;
    return `Measured over ${w % 12 ? `${w} months` : `${w / 12} years`}`;
  }

  // The latest month shows the official SIMCO figures. SIMCO's returns exclude franking credits, so with them
  // included a fund's return is the Vault's own rolling return including franking (Net of fees 4) instead.
  function officialAt(mc, j) {
    const o = mc.source.official;
    const month = DATA.months[j];
    if (j !== latestIndex || !o || o.date !== month || !isNum(o.returnPa) || !isNum(o.objectivePa)) return null;
    if (!mc.franking) return { returnPa: o.returnPa, objectivePa: o.objectivePa };
    const f = mc.source.franking && mc.source.franking.official;
    return { returnPa: f && f.date === month && isNum(f.returnPa) ? f.returnPa : mc.rollingActual[j], objectivePa: o.objectivePa };
  }

  function recomputeGap() {
    let gap = null;
    const add = (a, b) => { if (isNum(a) && isNum(b)) gap = Math.max(gap || 0, Math.abs(a - b)); };
    for (const mc of state.model.clients) {
      const c = mc.source, f = c.franking || {};
      if (c.official && c.computed) {
        if (!mc.franking) add(c.official.returnPa, c.computed.returnPa);
        add(c.official.objectivePa, c.computed.objectivePa);
      }
      if (mc.franking && f.official && f.computed) add(f.official.returnPa, f.computed.returnPa);
    }
    return gap;
  }

  // Explains the f mark, and why a fund has no return including franking credits for an early month.
  function frankingNote(rows, j) {
    const month = DATA.months[j];
    let note = '<sup class="mark">f</sup> Includes franking credits, as in the performance team\'s reporting (the Vault\'s Net of fees 4 returns).';
    if (rows.some((r) => r.official)) {
      note += ` SIMCO's official returns exclude franking credits, so for ${monthLabel(month)} these are the Vault's own rolling returns including them.`;
    }
    const missing = rows.filter((r) => !isNum(r.actual));
    for (const r of missing) {
      const first = firstNumber(r.mc.rollingActual, 0, latestIndex);
      const from = r.c.franking && r.c.franking.fromMonth;
      note += first !== null && j < first
        ? ` ${esc(r.c.code)}'s return including franking credits starts in ${monthLabel(DATA.months[first])}${from ? `, as the Vault's monthly figures including them start in ${monthLabel(from)}` : ""}.`
        : ` The Vault has no ${esc(r.c.code)} return including franking credits for ${monthLabel(month)}.`;
    }
    if (missing.length) {
      note += `<span class="screen-only"> Choose Excluded to see ${missing.length === 1 ? "its return" : "their returns"} without them.</span>`;
    }
    return note;
  }

  function provisionalNote(month) {
    const notes = [];
    const flagged = DATA.clients.filter((c) => c.provisional && c.provisional.month === month);
    const sized = flagged.filter((c) => c.provisional.status === "provisional" && c.provisional.quantified);
    if (sized.length) {
      const implied = sized.map((c) => c.provisional.impliedInflation);
      const lo = Math.min(...implied), hi = Math.max(...implied);
      const range = fmt(lo) === fmt(hi) ? `${fmt(lo)}%` : `${fmt(lo)}% to ${fmt(hi)}%`;
      const effects = sized.map((c) => c.provisional.effectPa);
      const direction = effects.every((e) => e < 0) ? "lower" : effects.every((e) => e > 0) ? "higher" : null;
      const sizes = joinWords(sized.map((c) => `${direction ? fmt(Math.abs(c.provisional.effectPa)) : signed(c.provisional.effectPa)} (${esc(c.code)})`));
      const effect = direction
        ? `their rolling objectives would be ${direction} by about ${sizes} percentage points a year, and their excess ${direction === "lower" ? "higher" : "lower"} by the same amounts`
        : `their rolling objectives would change by ${sizes} percentage points a year, and their excess by the same amounts the other way`;
      notes.push(`For ${joinWords(sized.map((c) => esc(c.code)))}, the Vault's ${monthLabel(month)} objective assumes CPI rose ${range} in the month; `
        + `the ABS has since published ${fmt(sized[0].provisional.publishedInflation)}%. On the published figure, ${effect}.`);
    }
    for (const c of flagged) {
      if (sized.includes(c)) continue;
      // The Melbourne CPI note starts with its verb ("Uses Melbourne CPI…"), so the client code reads as its subject.
      const note = esc(c.provisional.note || "");
      notes.push(/^Uses\b/.test(note) ? `${esc(c.code)} u${note.slice(1)}` : `${esc(c.code)}: ${note}`);
    }
    return notes.join(" ");
  }

  function renderMonthSelect() {
    const select = $("month-select");
    let html = "", year = null;
    for (let j = latestIndex; j >= firstStanding; j--) {
      const m = DATA.months[j];
      if (m.slice(0, 4) !== year) {
        if (year) html += "</optgroup>";
        year = m.slice(0, 4);
        html += `<optgroup label="${year}">`;
      }
      html += `<option value="${j}">${monthLabel(m)}${j === latestIndex ? " (latest)" : ""}</option>`;
    }
    select.innerHTML = `${html}</optgroup>`;
    select.value = String(state.monthIndex);
    select.addEventListener("change", () => {
      state.monthIndex = Number(select.value);
      renderStandings();
    });
  }

  function renderStandings() {
    const j = state.monthIndex;
    const month = DATA.months[j];
    const latest = j === latestIndex;
    const s = C.standingsAt(state.model, j);
    const rows = s.rows.map((r, k) => {
      const mc = state.model.clients[k];
      const c = mc.source;
      const official = officialAt(mc, j);
      const actual = official ? official.returnPa : r.actual;
      const objective = official ? official.objectivePa : r.objective;
      const provisional = latest && !!c.provisional && c.provisional.status === "provisional" && c.provisional.month === month;
      return {
        c, mc, fum: r.fum, window: r.window, actual, objective, provisional, official: !!official, franking: mc.franking,
        excess: isNum(actual) && isNum(objective) ? actual - objective : null,
      };
    });
    const used = rows.filter((r) => isNum(r.excess) && isNum(r.fum) && r.fum > 0);
    const weightedBy = (key) => C.weighted(used.map((r) => ({ weight: r.fum, value: r[key] })));
    const total = { fum: used.reduce((a, r) => a + r.fum, 0), actual: weightedBy("actual"), objective: weightedBy("objective") };
    total.excess = isNum(total.actual) && isNum(total.objective) ? total.actual - total.objective : null;

    // On narrow screens the objective's wording and FUM sit under the client code, so the figures fit without scrolling.
    const compact = !!(narrow && narrow.matches);
    const sub = (text) => `<span class="sub">${esc(text)}</span>`;
    const fumLine = (v) => (isNum(v) ? sub(`FUM $${fmt(v, 0)}m`) : "");
    const objectiveLines = (r) => [objectiveTextAt(r.c, month), windowNote(r.c, r.window)].filter(Boolean);
    const figures = (r) => `<td>${num(r.actual)}${r.franking ? FMARK : ""}</td>
      <td>${num(r.objective)}${r.provisional ? PMARK : ""}</td>
      <td>${excessHtml(r.excess, true)}</td>`;
    const body = rows.map((r) => {
      const [wording, ...more] = objectiveLines(r);
      return compact
        ? `<tr><th scope="row" class="stack">${esc(r.c.code)}${sub(wording)}${more.map(sub).join("")}${fumLine(r.fum)}</th>${figures(r)}</tr>`
        : `<tr><th scope="row">${esc(r.c.code)}</th><td class="text wrap objective-text">${esc(wording)}${more.map(sub).join("")}</td>`
          + `<td>${num(r.fum, 0)}</td>${figures(r)}</tr>`;
    }).join("");
    const partial = used.length < rows.length ? sub(`${used.length} of ${rows.length} clients`) : "";
    const totalFigures = `<td>${num(total.actual)}${used.some((r) => r.franking) ? FMARK : ""}</td>
      <td>${num(total.objective)}${used.some((r) => r.provisional) ? PMARK : ""}</td>
      <td>${excessHtml(total.excess, true)}</td>`;
    const foot = compact
      ? `<tr><th scope="row" class="text stack">All clients, FUM-weighted${partial}${fumLine(total.fum)}</th>${totalFigures}</tr>`
      : `<tr><th scope="row" colspan="2" class="text">All clients, FUM-weighted${partial}</th><td>${num(total.fum, 0)}</td>${totalFigures}</tr>`;
    const head = compact
      ? '<th scope="col" class="text">Client</th>'
      : '<th scope="col" class="text">Client</th><th scope="col" class="text">Objective in force</th><th scope="col">FUM<span class="sub">$m</span></th>';
    $("standings-table").innerHTML = `
      <caption class="visually-hidden">Rolling return against objective at ${monthLabel(month)}</caption>
      <thead><tr>${head}
        <th scope="col">Return<span class="sub">% a year</span></th>
        <th scope="col">Objective<span class="sub">% a year</span></th>
        <th scope="col">Excess<span class="sub">percentage points a year</span></th>
      </tr></thead>
      <tbody>${body}</tbody>
      <tfoot>${foot}</tfoot>`;
    $("standings-when").textContent = ` at ${dateLabel(month)}`;

    const notes = [];
    if (latest) {
      const gap = recomputeGap();
      let official = `${monthLabel(month)} shows the official SIMCO figures from the Vault.`;
      if (isNum(gap)) {
        official += gap <= 0.01
          ? ` Recalculating them from the Vault's monthly returns and objectives gives the same results to within ${gap <= 0.001 ? "0.001" : fmt(Math.ceil(gap * 1000) / 1000, 3)} percentage points.`
          : ` Recalculating them from the Vault's monthly figures differs by up to ${fmt(gap, 3)} percentage points; the Excel check file has the detail.`;
      }
      notes.push(official);
      const p = provisionalNote(month);
      if (p) notes.push(`${rows.some((r) => r.provisional) ? '<sup class="mark">p</sup> Provisional. ' : ""}${p}`);
    } else {
      notes.push(`Figures for ${monthLabel(month)} are calculated from the Vault's monthly returns and objectives, using the objective in force at the time. FUM is at ${monthLabel(month)}.`);
    }
    const franked = rows.filter((r) => r.franking);
    if (franked.length) notes.push(frankingNote(franked, j));
    notes.push(frankingCodes.length && !state.franking
      ? "Returns are net of fees and exclude franking credits. Excess is return minus objective."
      : "Returns are net of fees. Excess is return minus objective.");
    $("standings-notes").innerHTML = notes.map((n) => `<p>${n}</p>`).join("");
  }

  /* ---------- Comparison with the existing dashboard's data ---------- */

  const FINDING_LABELS = {
    sign: "Sign reversed in the existing file",
    typo: "Typing slip in the existing file",
    preliminary: "Early figure since finalised",
    placeholder: "Stand-in objective since finalised",
    wage: "Wage index since updated",
    vaultRepeat: "Vault repeats the previous month",
    restated: "Later restatement",
    longrun: "Different inflation series",
  };

  function renderCheck() {
    const rec = DATA.reconciliation;
    const warnings = DATA.warnings || [];
    const warningHtml = warnings.length
      ? `<div class="warnings"><h3>The refresh reported ${words(warnings.length)} warning${warnings.length === 1 ? "" : "s"}</h3><ul>${warnings.map((w) => `<li>${esc(typeof w === "string" ? w : JSON.stringify(w))}</li>`).join("")}</ul></div>`
      : "";
    if (!rec || !rec.clients) {
      $("check-lede").textContent = "This refresh did not compare the Vault with the existing dashboard's data file.";
      $("check-table").hidden = true;
      $("findings").innerHTML = warningHtml;
      return;
    }

    let compared = 0, matched = 0, added = null;
    for (const code of Object.keys(rec.clients)) {
      for (const series of ["actual", "objective"]) {
        const x = rec.clients[code][series];
        if (!x) continue;
        compared += x.compared;
        matched += x.matched;
        if (!added && x.newInVault && x.newInVault.count) added = x.newInVault;
      }
    }
    const findings = (rec.findings || []).slice().sort((p, q) => Math.abs((q.effect || {}).pa || 0) - Math.abs((p.effect || {}).pa || 0));
    const file = String(rec.baseline || "the existing data file").replace(/\s*\(.*\)\s*$/, "");
    const differ = compared - matched;
    let lede = `The existing dashboard's data file (${file}) runs from ${monthLabel(rec.baselineFrom)} to ${monthLabel(rec.baselineTo)}. `
      + `Of the ${fmt(compared, 0)} monthly returns and objectives that both sources hold, ${fmt(matched, 0)} agree to within ${rec.tolerance} percentage points.`;
    if (frankingCodes.length) lede += " Both sources' returns exclude franking credits, so that is the basis compared here.";
    if (differ) {
      lede += ` The ${fmt(differ, 0)} that differ fall into ${words(findings.length)} group${findings.length === 1 ? "" : "s"}, listed below by how much they move a rolling figure.`
        + " Where the two disagree, this dashboard uses the Vault, which is the official source.";
    }
    const hasNew = (s) => !!(s && s.newInVault && s.newInVault.count);
    const addedFor = DATA.clients.filter((c) => rec.clients[c.code] && (hasNew(rec.clients[c.code].actual) || hasNew(rec.clients[c.code].objective)));
    if (added) {
      lede += ` The Vault also adds ${periodLabel(added.from, added.to)} for `
        + `${addedFor.length === DATA.clients.length ? "every client" : joinWords(addedFor.map((c) => c.code))}.`;
    }
    lede += " The Excel check file lists every month.";
    $("check-lede").textContent = lede;

    const none = '<span class="muted">none</span>';
    const matchText = (s) => (s && s.compared ? `${fmt(s.matched, 0)} of ${fmt(s.compared, 0)}` : none);
    const rolling = (s) => (s && s.atBaselineEnd
      ? `${fmt(s.atBaselineEnd.existingPa)} → ${fmt(s.atBaselineEnd.vaultPa)}` : NA);
    const body = DATA.clients.map((c) => {
      const x = rec.clients[c.code];
      if (!x) return `<tr><th scope="row">${esc(c.code)}</th><td colspan="6" class="text muted">Not in the existing file</td></tr>`;
      const a = x.actual || {}, o = x.objective || {};
      const only = [["returns", a.notVerifiable], ["objectives", o.notVerifiable]]
        .filter(([, n]) => n && n.count)
        .map(([what, n]) => `${fmt(n.count, 0)} ${what}, ${periodLabel(n.from, n.to)}`);
      const extra = (hasNew(a) ? a.newInVault : o.newInVault) || {};
      return `<tr>
        <th scope="row">${esc(c.code)}</th>
        <td>${matchText(a)}</td>
        <td>${matchText(o)}</td>
        <td class="text">${only.length ? esc(only.join("; ")) : none}</td>
        <td class="text">${extra.count ? `${esc(periodLabel(extra.from, extra.to))} (${extra.count})` : none}</td>
        <td>${rolling(a)}</td>
        <td>${rolling(o)}</td>
      </tr>`;
    }).join("");
    const end = monthLabel(rec.baselineTo);
    $("check-table").innerHTML = `
      <caption class="visually-hidden">Monthly figures compared by client</caption>
      <thead><tr>
        <th scope="col" class="text">Client</th>
        <th scope="col">Returns that match<span class="sub">of those in both</span></th>
        <th scope="col">Objectives that match<span class="sub">of those in both</span></th>
        <th scope="col" class="text">Only in the existing file</th>
        <th scope="col" class="text">New in the Vault<span class="sub">months</span></th>
        <th scope="col">Rolling return, ${end}<span class="sub">existing → Vault, % a year</span></th>
        <th scope="col">Rolling objective, ${end}<span class="sub">existing → Vault, % a year</span></th>
      </tr></thead>
      <tbody>${body}</tbody>`;

    $("findings").innerHTML = warningHtml + findings.map((f) => {
      const items = f.items || [];
      const facts = [
        f.series === "objective" ? "Monthly objectives" : "Monthly returns",
        clientList(f.clients || []),
        periodLabel(f.from, f.to),
        `${fmt(f.count, 0)} figure${f.count === 1 ? "" : "s"}`,
      ].join(" · ");
      const note = esc(f.note || "").replace("Worth checking with the performance team.", "<strong>Worth checking with the performance team.</strong>");
      const effect = f.effect && isNum(f.effect.pa)
        ? `<p class="effect">Largest change to a rolling figure up to ${end}: ${small(f.effect.pa)} percentage points a year (${esc(f.effect.client)}, ${monthLabel(f.effect.month)}).</p>`
        : "";
      const rows = items.map((it) => `<tr>
        <th scope="row">${esc(it.client)}</th>
        <td class="text">${monthLabel(it.month)}</td>
        <td>${num(it.existing, 4)}</td>
        <td>${num(it.vault, 4)}</td>
        <td>${signed(it.diff, 4)}</td>
      </tr>`).join("");
      const table = items.length ? `<details>
          <summary>Show ${items.length === 1 ? "the figure" : `all ${fmt(items.length, 0)} figures`}</summary>
          <div class="table-wrap"><table class="data">
            <thead><tr>
              <th scope="col" class="text">Client</th>
              <th scope="col" class="text">Month</th>
              <th scope="col">Existing file<span class="sub">% in month</span></th>
              <th scope="col">Vault<span class="sub">% in month</span></th>
              <th scope="col">Difference</th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table></div>
        </details>` : "";
      return `<article class="finding">
        <div><h3>${esc(FINDING_LABELS[f.kind] || f.kind)}</h3><p class="facts">${esc(facts)}</p></div>
        <div class="body"><p>${note}</p>${effect}${table}</div>
      </article>`;
    }).join("");
  }

  /* ---------- Rolling return against objective (small multiples) ---------- */

  const M = { l: 34, r: 10, t: 18, b: 24 };
  const charts = [];
  let chartsWidth = 0;

  // The scale hugs the data with a little padding, rather than rounding out to whole steps, so the lines fill the height.
  function niceScale(lo, hi) {
    if (!isNum(lo) || !isNum(hi)) { lo = 0; hi = 10; }
    if (hi - lo < 1) { const mid = (lo + hi) / 2; lo = mid - 0.5; hi = mid + 0.5; }
    const pad = Math.max(0.15, 0.04 * (hi - lo));
    const min = lo - pad, max = hi + pad;
    const step = [0.5, 1, 2, 5, 10, 20, 50].find((s) => Math.floor(max / s) - Math.ceil(min / s) + 1 <= 6) || 100;
    const ticks = [];
    for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) ticks.push(Number(v.toFixed(6)));
    return { min, max, step, ticks };
  }

  // One x-range and one y-scale for every chart, so the clients compare directly.
  function chartView() {
    const model = state.model;
    const i1 = model.months.length - 1;
    const i0 = state.range === "all" ? firstChart : Math.max(firstChart, model.latestIndex - Number(state.range) * 12 + 1);
    let lo = Infinity, hi = -Infinity;
    for (const c of model.clients) {
      for (let j = i0; j <= i1; j++) {
        for (const v of [c.rollingActual[j], c.rollingObjective[j]]) {
          if (isNum(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
        }
      }
    }
    return { i0, i1, scale: lo <= hi ? niceScale(lo, hi) : niceScale(null, null) };
  }

  function linePath(values, from, to, px, py) {
    let d = "", pen = false;
    for (let j = from; j <= to; j++) {
      if (!isNum(values[j])) { pen = false; continue; }
      d += `${pen ? "L" : "M"}${px(j).toFixed(1)} ${py(values[j]).toFixed(1)}`;
      pen = true;
    }
    return d;
  }

  // Shading between the two lines, split where they cross so each piece is all ahead or all behind.
  function bandPaths(a, o, from, to, px, py) {
    const out = [];
    let top = [], bottom = [], sign = 0, prev = null;
    const flush = () => {
      if (sign && top.length > 1) {
        const pts = top.concat(bottom.reverse()).map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`);
        out.push(`<path class="${sign > 0 ? "band-ahead" : "band-behind"}" d="M${pts.join("L")}Z"/>`);
      }
      top = []; bottom = []; sign = 0;
    };
    for (let j = from; j <= to; j++) {
      if (!isNum(a[j]) || !isNum(o[j])) { flush(); prev = null; continue; }
      const d = a[j] - o[j];
      const s = Math.sign(d);
      if (prev && sign && s && s !== sign) {
        const t = prev.d / (prev.d - d);
        const p = [px(prev.j) + t * (px(j) - px(prev.j)), py(prev.a + t * (a[j] - prev.a))];
        top.push(p); bottom.push(p);
        flush();
        top.push(p); bottom.push(p);
      }
      if (!sign) sign = s;
      top.push([px(j), py(a[j])]);
      bottom.push([px(j), py(o[j])]);
      prev = { j, d, a: a[j] };
    }
    flush();
    return out.join("");
  }

  // Year labels at year boundaries, spaced so they never crowd.
  function yearTicks(view, W) {
    const months = state.model.months;
    const perYear = ((W - M.l - M.r) * 12) / Math.max(12, view.i1 - view.i0);
    const step = [1, 2, 5, 10, 20].find((s) => s * perYear >= 40) || 50;
    const out = [];
    for (let j = view.i0; j <= view.i1; j++) {
      if (months[j].slice(5, 7) !== "12") continue;
      const year = Number(months[j].slice(0, 4)) + 1;
      if (year % step === 0) out.push({ j, year });
    }
    return out;
  }

  function labelSpot(a, o, from, to, px, py, H) {
    const wR = 38, wO = 52;
    let best = null;
    for (let j = from; j <= to; j++) {
      if (!isNum(a[j]) || !isNum(o[j]) || px(to) < px(j) + wO) continue;
      const up = a[j] >= o[j];
      let aTop = Infinity, aBot = -Infinity, oTop = Infinity, oBot = -Infinity, ok = true;
      for (let m = j; m <= to && px(m) <= px(j) + wO; m++) {
        if (!isNum(a[m]) || !isNum(o[m]) || (a[m] >= o[m]) !== up) { ok = false; break; }
        if (px(m) <= px(j) + wR) { aTop = Math.min(aTop, py(a[m])); aBot = Math.max(aBot, py(a[m])); }
        oTop = Math.min(oTop, py(o[m]));
        oBot = Math.max(oBot, py(o[m]));
      }
      if (!ok) continue;
      const yR = up ? aTop - 5 : aBot + 13;
      const yO = up ? oBot + 13 : oTop - 5;
      if (Math.min(yR, yO) - 9 < M.t || Math.max(yR, yO) > H - M.b - 2) continue;
      const cost = Math.abs(yR - py(a[j])) + Math.abs(yO - py(o[j])) + (j - from) * 0.02;
      if (!best || cost < best.cost) best = { j, yR, yO, cost };
    }
    return best;
  }

  // Band words are measured in the chart's own font, so the fit holds whichever font the system supplies.
  const wordHalf = new Map();
  function bandWordHalf(word) {
    if (!wordHalf.has(word)) {
      let w = word.length * 6.6;
      const ctx = document.createElement("canvas").getContext("2d");
      if (ctx) {
        ctx.font = `600 11px ${getComputedStyle(document.body).fontFamily}`;
        w = ctx.measureText(word).width;
      }
      wordHalf.set(word, w / 2 + 1);
    }
    return wordHalf.get(word);
  }

  // The deepest stretch of shading wide enough for its word, so the band can be named where it is.
  function bandSpot(a, o, from, to, px, py, sign, half) {
    const reach = Math.ceil((half + 1) / Math.max(0.01, px(from + 1) - px(from)));
    let best = null;
    for (let j = from; j <= to; j++) {
      if (px(j) - half < px(from) || px(j) + half > px(to) - 3) continue;
      let top = -Infinity, bottom = Infinity, ok = true;
      for (let m = Math.max(from, j - reach); m <= Math.min(to, j + reach); m++) {
        if (!isNum(a[m]) || !isNum(o[m]) || Math.sign(a[m] - o[m]) !== sign) { ok = false; break; }
        top = Math.max(top, Math.min(py(a[m]), py(o[m])));
        bottom = Math.min(bottom, Math.max(py(a[m]), py(o[m])));
      }
      if (ok && bottom - top >= 13 && (!best || bottom - top > best.depth)) {
        best = { x: px(j), y: (top + bottom) / 2 + 4, depth: bottom - top };
      }
    }
    return best;
  }

  function renderChart(ch, view, pending) {
    const model = state.model;
    const c = model.clients[ch.k];
    const L = model.latestIndex;
    const { i0, i1, scale } = view;
    const W = Math.max(240, Math.round(ch.plot.clientWidth) || 320);
    const H = Math.round(Math.min(250, Math.max(170, W * 0.55)));
    const px = (j) => M.l + ((j - i0) / Math.max(1, i1 - i0)) * (W - M.l - M.r);
    const py = (v) => M.t + ((scale.max - v) / (scale.max - scale.min)) * (H - M.t - M.b);
    ch.geom = { W, H, i0, i1, px, py };
    const a = c.rollingActual, o = c.rollingObjective;
    const f1 = (v) => v.toFixed(1);

    let lo = Infinity, hi = -Infinity, first = null;
    for (let j = i0; j <= i1; j++) {
      for (const v of [a[j], o[j]]) {
        if (!isNum(v)) continue;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
        if (first === null) first = j;
      }
    }

    const base = H - M.b + 5;
    const parts = [];
    for (const t of scale.ticks) {
      parts.push(`<text x="${M.l - 9}" y="${f1(py(t))}" dy="0.32em" text-anchor="end">${fmt(t, scale.step < 1 ? 1 : 0)}</text>`);
    }
    if (first !== null) parts.push(`<line class="axis" x1="${M.l - 4}" x2="${M.l - 4}" y1="${f1(py(hi))}" y2="${f1(py(lo))}"/>`);
    parts.push(`<line class="axis" x1="${M.l}" x2="${W - M.r}" y1="${base}" y2="${base}"/>`);
    for (const t of yearTicks(view, W)) {
      const x = f1(px(t.j));
      parts.push(`<line class="tick" x1="${x}" x2="${x}" y1="${base}" y2="${base + 4}"/><text x="${x}" y="${base + 16}" text-anchor="middle">${t.year}</text>`);
    }
    if (scale.min < 0 && scale.max > 0) parts.push(`<line class="zero" x1="${M.l}" x2="${W - M.r}" y1="${f1(py(0))}" y2="${f1(py(0))}"/>`);
    const now = f1(px(L));
    parts.push(`<line class="now-rule" x1="${now}" x2="${now}" y1="${M.t - 12}" y2="${H - M.b}"/>`);
    if (ch.k === 0) parts.push(`<text class="now-label" x="${f1(px(L) + 4)}" y="${M.t - 5}">forecast</text>`);

    if (first !== null) parts.push(bandPaths(a, o, Math.max(i0, first), L, px, py));
    parts.push(`<path class="line-objective" d="${linePath(o, i0, L, px, py)}"/>`);
    parts.push(`<path class="line-objective forecast" d="${linePath(o, L, i1, px, py)}"/>`);
    parts.push(`<path class="line-return" d="${linePath(a, i0, L, px, py)}"/>`);
    parts.push(`<path class="line-return forecast" d="${linePath(a, L, i1, px, py)}"/>`);

    // The lines and the shading are each named once, on the first chart with room; the legend keys only what is left.
    if (first !== null) {
      const from = Math.max(i0, first);
      if (pending.has("lines")) {
        const spot = labelSpot(a, o, from, L, px, py, H);
        if (spot) {
          const x = f1(px(spot.j));
          parts.push(`<text class="label-return" x="${x}" y="${f1(spot.yR)}">return</text>`);
          parts.push(`<text class="label-objective" x="${x}" y="${f1(spot.yO)}">objective</text>`);
          pending.delete("lines");
        }
      }
      for (const [key, sign] of [["ahead", 1], ["behind", -1]]) {
        if (!pending.has(key)) continue;
        const spot = bandSpot(a, o, from, L, px, py, sign, bandWordHalf(key));
        if (!spot) continue;
        parts.push(`<text class="label-${key}" x="${f1(spot.x)}" y="${f1(spot.y)}" text-anchor="middle">${key}</text>`);
        pending.delete(key);
      }
    }

    parts.push(`<g class="cross" style="display:none"><line class="crosshair" x1="0" x2="0" y1="${M.t - 4}" y2="${H - M.b}"/>`
      + '<circle class="dot-objective" r="3.2"/><circle class="dot-return" r="3"/></g>');
    ch.plot.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true" focusable="false">${parts.join("")}</svg>`;
    const g = ch.plot.querySelector(".cross");
    ch.cross = { g, line: g.querySelector("line"), dotA: g.querySelector(".dot-return"), dotO: g.querySelector(".dot-objective") };
    const fStart = c.franking ? firstNumber(a, 0, L) : null;
    const basis = c.franking
      ? `return includes franking credits${fStart !== null && fStart > i0 ? `, available from ${monthLabel(model.months[fStart])}` : ""}` : "";
    ch.basis.textContent = basis;
    ch.basis.hidden = !basis;
    ch.desc.textContent = `${c.code}: rolling return${c.franking ? " including franking credits" : ""} and objective from ${monthLabel(model.months[i0])} to ${monthLabel(model.months[i1])}. `
      + `Months after ${monthLabel(model.months[L])} are forecasts. ${liveText(ch.k, L)}`;
  }

  function pointAt(k, j) {
    const model = state.model;
    const c = model.clients[k];
    const off = officialAt(c, j);
    const a = off ? off.returnPa : c.rollingActual[j];
    const o = off ? off.objectivePa : c.rollingObjective[j];
    const when = j === model.latestIndex ? "latest" : j > model.latestIndex ? "forecast" : "";
    const pv = c.source.provisional;
    const prov = j === model.latestIndex && !!pv && pv.status === "provisional" && pv.month === model.months[j];
    return { month: model.months[j], when, a, o, prov, ex: isNum(a) && isNum(o) ? a - o : null };
  }

  function readoutHtml(k, j) {
    const p = pointAt(k, j);
    const head = `<b>${monthLabel(p.month)}</b>${p.when ? ` ${p.when}` : ""}`;
    if (!isNum(p.a) && !isNum(p.o)) return `${head} · no rolling figure yet`;
    return `${head} · return ${fmt(p.a)} · objective ${fmt(p.o)}${p.prov && isNum(p.o) ? PMARK : ""}`
      + `${isNum(p.ex) ? ` · ${excessHtml(p.ex, true)}` : ""}`;
  }

  function liveText(k, j) {
    const p = pointAt(k, j);
    const when = `${state.model.clients[k].code}, ${monthLabel(p.month)}${p.when === "forecast" ? " (forecast)" : ""}`;
    if (!isNum(p.a) && !isNum(p.o)) return `${when}: no rolling figure yet.`;
    let s = `${when}: return ${isNum(p.a) ? `${fmt(p.a)}% a year` : "not available"}, `
      + `objective ${isNum(p.o) ? `${fmt(p.o)}%${p.prov ? " (provisional)" : ""}` : "not available"}`;
    if (isNum(p.ex)) {
      const r = Number(p.ex.toFixed(2));
      s += r ? `, ${fmt(Math.abs(p.ex))} percentage points ${r > 0 ? "ahead" : "behind"}` : ", level with objective";
    }
    return `${s}.`;
  }

  function updateCrosshairs() {
    const j = state.hover;
    for (const ch of charts) {
      if (!ch.geom || !ch.cross) continue;
      const inRange = j !== null && j >= ch.geom.i0 && j <= ch.geom.i1;
      ch.readout.innerHTML = readoutHtml(ch.k, inRange ? j : state.model.latestIndex);
      const { g, line, dotA, dotO } = ch.cross;
      if (!inRange) { g.style.display = "none"; continue; }
      const c = state.model.clients[ch.k];
      const x = ch.geom.px(j).toFixed(1);
      line.setAttribute("x1", x);
      line.setAttribute("x2", x);
      for (const [dot, v] of [[dotA, c.rollingActual[j]], [dotO, c.rollingObjective[j]]]) {
        dot.style.display = isNum(v) ? "" : "none";
        if (isNum(v)) {
          dot.setAttribute("cx", x);
          dot.setAttribute("cy", ch.geom.py(v).toFixed(1));
        }
      }
      g.style.display = "";
    }
  }

  function setHover(j) {
    if (j === state.hover) return;
    state.hover = j;
    updateCrosshairs();
  }

  function indexAt(ch, e) {
    const g = ch.geom;
    const svg = ch.plot.querySelector("svg");
    if (!g || !svg) return null;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / (r.width || 1)) * g.W;
    const t = (x - M.l) / (g.W - M.l - M.r);
    return Math.max(g.i0, Math.min(g.i1, Math.round(g.i0 + t * (g.i1 - g.i0))));
  }

  function onChartKey(ch, e) {
    const g = ch.geom;
    if (!g) return;
    let j = state.hover === null ? state.model.latestIndex : state.hover;
    const step = e.shiftKey ? 12 : 1;
    if (e.key === "ArrowLeft") j -= step;
    else if (e.key === "ArrowRight") j += step;
    else if (e.key === "Home") j = g.i0;
    else if (e.key === "End") j = g.i1;
    else if (e.key === "Escape") j = null;
    else return;
    e.preventDefault();
    if (j !== null) j = Math.max(g.i0, Math.min(g.i1, j));
    setHover(j);
    $("chart-live").textContent = liveText(ch.k, j === null ? state.model.latestIndex : j);
  }

  const sample = (cls) => `<svg width="24" height="10" aria-hidden="true" focusable="false"><line class="${cls}" x1="1" y1="5" x2="23" y2="5"/></svg>`;
  const swatch = (cls) => `<svg width="14" height="10" aria-hidden="true" focusable="false"><rect class="${cls}" width="14" height="10"/></svg>`;
  const anyProvisional = DATA.clients.some((c) => c.provisional && c.provisional.status === "provisional" && c.provisional.month === latestMonth);
  let legendHtml = "";
  const frankingClause = () => (!frankingCodes.length ? ""
    : state.franking ? ` (${joinWords(frankingCodes)} including franking credits)` : ", excluding franking credits");

  function renderLegend(missing) {
    const keys = [];
    if (missing.has("lines")) keys.push([sample("line-return"), "rolling return"], [sample("line-objective"), "rolling objective"]);
    if (missing.has("ahead")) keys.push([swatch("band-ahead"), "ahead of objective"]);
    if (missing.has("behind")) keys.push([swatch("band-behind"), "behind objective"]);
    const html = keys.map(([s, t]) => `<span class="key">${s}${t}</span>`).join("")
      + `<span class="legend-note">Rolling return and objective in % a year, net of fees${frankingClause()}, on one scale for all ${words(charts.length)} clients. `
      + "After the latest month the lines are forecasts, which move as past months drop out of each rolling window."
      + `${anyProvisional ? ' Objectives marked <sup class="mark">p</sup> are provisional, as explained under the first table.' : ""}`
      + ' <span class="screen-only">Point at a chart, or select it and use the arrow keys, to read any month.</span></span>';
    if (html === legendHtml) return;
    legendHtml = html;
    $("chart-legend").innerHTML = html;
  }

  function renderCharts() {
    const view = chartView();
    chartsWidth = $("multiples").clientWidth;
    const pending = new Set(["lines", "ahead", "behind"]);
    for (const ch of charts) renderChart(ch, view, pending);
    renderLegend(pending);
    updateCrosshairs();
  }

  function setupCharts() {
    const host = $("multiples");
    host.innerHTML = state.model.clients.map((c, k) => {
      const info = c.source.objectiveInfo;
      const since = c.source.inception
        ? `<span class="objective">measured since inception (${monthLabel(c.source.inception)}) until it reaches ${info.horizonYears} years</span>` : "";
      return `<figure class="chart" tabindex="0" data-k="${k}" aria-labelledby="chart-title-${k}" aria-describedby="chart-desc-${k} chart-help">
        <figcaption class="chart-head"><h3 id="chart-title-${k}">${esc(c.code)}</h3><span class="objective">${esc(info.text)}</span>${since}<span class="objective basis" hidden></span></figcaption>
        <p class="readout" aria-hidden="true"></p>
        <div class="plot"></div>
        <p class="visually-hidden" id="chart-desc-${k}"></p>
      </figure>`;
    }).join("");
    host.insertAdjacentHTML("afterend", '<p class="visually-hidden" id="chart-help">Use the left and right arrow keys to move through the months, '
      + "with Shift to move a year at a time. Home and End go to the first and last month; Escape returns to the latest month.</p>"
      + '<p class="visually-hidden" id="chart-live" aria-live="polite"></p>');

    for (const fig of host.querySelectorAll(".chart")) {
      const ch = {
        k: Number(fig.dataset.k), fig, plot: fig.querySelector(".plot"), readout: fig.querySelector(".readout"),
        desc: fig.querySelector("p.visually-hidden"), basis: fig.querySelector(".basis"), geom: null, cross: null,
      };
      charts.push(ch);
      ch.plot.addEventListener("pointermove", (e) => setHover(indexAt(ch, e)));
      ch.plot.addEventListener("pointerdown", (e) => setHover(indexAt(ch, e)));
      ch.plot.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch") setHover(null); });
      fig.addEventListener("keydown", (e) => onChartKey(ch, e));
    }

    const rangeButtons = Array.from(document.querySelectorAll("#history [data-range]"));
    for (const b of rangeButtons) {
      b.addEventListener("click", () => {
        state.range = b.dataset.range;
        for (const x of rangeButtons) x.setAttribute("aria-pressed", String(x === b));
        renderCharts();
      });
    }

    if (window.ResizeObserver) {
      let frame = 0;
      new ResizeObserver(() => {
        if (host.clientWidth === chartsWidth) return;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(renderCharts);
      }).observe(host);
    } else {
      window.addEventListener("resize", renderCharts);
    }
  }

  /* ---------- Forecast assumptions ---------- */

  const INPUT_KEYS = [["cpi", "CPI"], ["wpi", "WPI"], ["awe", "AWE"], ["actual", "Portfolio return"]];
  const defaultPreset = presetFor(defaults.longTerm.cpi);
  const lastQuarter = forecast.quarters[forecast.quarters.length - 1];
  const longTermFrom = lastQuarter ? C.addMonths(lastQuarter.end, 1) : C.addMonths(latestMonth, 1);
  let recomputeTimer = 0;

  const rowTarget = (scope, k) => (scope === "lt" ? state.assumptions.longTerm : state.assumptions.quarters[k]);
  const rowDefault = (scope, k) => (scope === "lt" ? defaults.longTerm : defaults.quarters[k]);

  function cpiSource(scope, k) {
    const value = rowTarget(scope, k).cpi;
    const def = rowDefault(scope, k).cpi;
    const base = scope === "lt" ? (forecast.longTermCpiSource || "") : humaniseDates(forecast.quarters[k].cpiSource || "");
    if (scope === "lt" && state.preset >= 0 && state.preset !== defaultPreset) return presets[state.preset].label;
    if (Math.abs(value - def) < 1e-9) return base;
    return `Your figure. Default ${inputText(def)}: ${base}`;
  }

  function monthsText(months) {
    if (!months || !months.length) return "";
    const a = monthName(months[0]), b = monthName(months[months.length - 1]);
    return a === b ? a : `${a}–${b}`;
  }

  function inputHtml(scope, k, key, label, value, disabled) {
    return `<input type="number" step="any" inputmode="decimal" data-scope="${scope}" data-k="${k}" data-key="${key}" `
      + `value="${inputText(value)}" aria-label="${esc(label)}"${disabled ? " disabled" : ""}>`;
  }

  function renderAssumptionsTable() {
    const a = state.assumptions;
    const row = (scope, k, values, head, when, unit) => {
      const cells = INPUT_KEYS.map(([key, name]) => `<td>${inputHtml(scope, k, key, `${name}, ${when}, ${unit}`, values[key],
        a.linked && (key === "wpi" || key === "awe"))}</td>`).join("");
      return `<tr${scope === "lt" ? ' class="long-term"' : ""}>${head}${cells}<td class="source" id="source-${scope}-${k}">${esc(cpiSource(scope, k))}</td></tr>`;
    };
    const quarters = a.quarters.map((q, k) => row("q", k, q,
      `<th scope="row">${esc(q.label)}</th><td class="text">${monthsText(q.months)}</td>`, q.label, "% in the quarter")).join("");
    const longTerm = row("lt", 0, a.longTerm,
      `<th scope="row">Long term<span class="sub">% a year</span></th><td class="text">${monthLabel(longTermFrom)} on</td>`, "long term", "% a year");
    $("assumptions-table").innerHTML = `
      <caption class="visually-hidden">Forecast assumptions for each quarter, then for the long term</caption>
      <thead><tr>
        <th scope="col" class="text">Quarter</th>
        <th scope="col" class="text">Months</th>
        <th scope="col">CPI<span class="sub">% in quarter</span></th>
        <th scope="col">WPI<span class="sub">% in quarter</span></th>
        <th scope="col">AWE<span class="sub">% in quarter</span></th>
        <th scope="col">Portfolio return<span class="sub">% in quarter, all clients</span></th>
        <th scope="col" class="text">Where the CPI figure comes from</th>
      </tr></thead>
      <tbody>${quarters}${longTerm}</tbody>`;
  }

  function markPreset() {
    for (const b of $("presets").querySelectorAll("[data-preset]")) {
      b.setAttribute("aria-pressed", String(Number(b.dataset.preset) === state.preset));
    }
  }

  function syncLinked() {
    for (const input of $("assumptions-table").querySelectorAll('input[data-key="wpi"], input[data-key="awe"]')) {
      input.value = inputText(rowTarget(input.dataset.scope, Number(input.dataset.k))[input.dataset.key]);
      input.removeAttribute("aria-invalid");
    }
  }

  function readInput(input) {
    const raw = input.value.trim();
    if (raw === "") return { empty: true };
    const v = Number(raw);
    return { v, ok: Number.isFinite(v) && v >= -10 && v <= 25 };
  }

  function assumptionsChanged(immediate) {
    clearTimeout(recomputeTimer);
    const run = () => {
      rebuild();
      renderCharts();
      renderForecastTables();
    };
    if (immediate) run();
    else recomputeTimer = setTimeout(run, 150);
  }

  function onAssumptionInput(e) {
    const input = e.target;
    if (!input.matches || !input.matches("input[data-key]")) return;
    const r = readInput(input);
    if (r.empty) return;
    if (!r.ok) {
      input.setAttribute("aria-invalid", "true");
      return;
    }
    input.removeAttribute("aria-invalid");
    const { scope, key } = input.dataset;
    const k = Number(input.dataset.k);
    const target = rowTarget(scope, k);
    if (target[key] === r.v) return;
    target[key] = r.v;
    if (key === "cpi") {
      if (scope === "lt") {
        const current = presets[state.preset];
        if (!current || Math.abs(current.cpi - r.v) > 1e-9) state.preset = presetFor(r.v);
        markPreset();
      }
      if (state.assumptions.linked) {
        C.applyLinks(state.assumptions, forecast.margins);
        syncLinked();
      }
      $(`source-${scope}-${k}`).textContent = cpiSource(scope, k);
    }
    assumptionsChanged(false);
  }

  // On leaving a box, put back the last accepted figure if the entry was blank or out of range.
  function onAssumptionCommit(e) {
    const input = e.target;
    if (!input.matches || !input.matches("input[data-key]")) return;
    const r = readInput(input);
    if (r.empty || !r.ok) {
      input.value = inputText(rowTarget(input.dataset.scope, Number(input.dataset.k))[input.dataset.key]);
      input.removeAttribute("aria-invalid");
    }
  }

  function setupAssumptions() {
    const n = forecast.quarters.length;
    const fromBloomberg = forecast.quarters.filter((q) => /^Bloomberg/.test(q.cpiSource || "")).length;
    let lede = `Forecasts run ${words(forecast.years)} years from ${monthLabel(forecast.firstMonth || C.addMonths(latestMonth, 1))}. `;
    lede += fromBloomberg
      ? `CPI for the next ${words(n)} quarters comes from Bloomberg's consensus forecasts${fromBloomberg < n ? " where available" : ""}; from ${monthLabel(longTermFrom)} the long-term rates apply. `
      : "Bloomberg was not used in this refresh, so every quarter uses the long-term rate from the team's saved assumptions. ";
    $("assumptions-lede").textContent = lede;
    $("assumptions-lede").insertAdjacentHTML("beforeend",
      '<span class="screen-only">Change any figure and the charts and tables below update straight away. Changes are not saved.</span>');

    const m = forecast.margins;
    const ctx = forecast.context || {};
    const bits = [];
    if (fromBloomberg) {
      bits.push("Each quarter's CPI index is the published index a year earlier grown by Bloomberg's consensus year-on-year forecast for that quarter; the figure shown is its change from the quarter before.");
    }
    if (/^Bloomberg/.test(forecast.longTermCpiSource || "")) {
      bits.push("The long-term CPI default is Bloomberg's consensus for a whole calendar year, a separate forecast from the quarterly ones above, so the two need not agree exactly.");
    }
    bits.push(`With \u201cSet WPI and AWE from CPI\u201d ticked, WPI is CPI plus ${plain(m.wpiQ)} percentage points a quarter (${plain(m.wpiLT)} a year in the long term) `
      + `and AWE is CPI plus ${plain(m.aweQ)} a quarter (${plain(m.aweLT)} a year).`);
    bits.push(`These margins and the portfolio return of ${plain(defaults.quarters[0].actual)}% a quarter (${plain(defaults.longTerm.actual)}% a year in the long term) are the team's May 2026 assumptions.`);
    const groups = ["CPI", "WPI", "AWE"]
      .map((ix) => [ix, DATA.clients.filter((c) => c.objectiveInfo.index === ix).map((c) => c.code)])
      .filter(([, codes]) => codes.length)
      .map(([ix, codes]) => `${ix} for ${joinWords(codes)}`);
    if (groups.length) bits.push(`Objectives follow ${groups.length > 1 ? `${groups.slice(0, -1).join("; ")}; and ${groups[groups.length - 1]}` : groups[0]}.`);
    const melbourne = DATA.clients.filter((c) => /melb/i.test(c.objectiveInfo.text || "")).map((c) => c.code);
    if (melbourne.length) bits.push(`${joinWords(melbourne)} ${melbourne.length === 1 ? "uses" : "use"} Melbourne CPI, which the forecast replaces with national CPI.`);
    const refs = [];
    if (ctx.breakeven10y && isNum(ctx.breakeven10y.value)) refs.push(`10-year breakeven inflation was ${plain(ctx.breakeven10y.value)}% on ${dateLabel(ctx.breakeven10y.date)}`);
    if (ctx.latestWpiGrowth && isNum(ctx.latestWpiGrowth.value)) refs.push(`the wage price index rose ${plain(ctx.latestWpiGrowth.value)}% in the year to ${monthLabel(ctx.latestWpiGrowth.date)}`);
    const next = ctx.nextCpiRelease || {};
    const releases = [next.monthly && `the next monthly CPI on ${dateLabel(next.monthly)}`, next.quarterly && `the next quarterly CPI on ${dateLabel(next.quarterly)}`].filter(Boolean);
    if (releases.length) refs.push(`the ABS publishes ${joinWords(releases)}`);
    if (refs.length) bits.push(`For reference, ${joinWords(refs)}.`);
    if (forecast.bloombergPulledAt) {
      bits.push(`Bloomberg figures were taken on ${dateLabel(forecast.bloombergPulledAt)} at ${timeLabel(forecast.bloombergPulledAt)} and are for internal use only.`);
    }
    $("assumptions-context").textContent = bits.join(" ");

    $("presets").innerHTML = presets.map((p, i) => {
      const label = esc(`${p.label} · ${plain(p.cpi)}%`);
      return `<button type="button" class="button" data-preset="${i}" data-text="${label}" aria-pressed="${i === state.preset}">${label}</button>`;
    }).join("");
    renderAssumptionsTable();

    const linked = $("linked");
    linked.checked = state.assumptions.linked;
    const table = $("assumptions-table");
    table.addEventListener("input", onAssumptionInput);
    table.addEventListener("change", onAssumptionCommit);
    $("presets").addEventListener("click", (e) => {
      const b = e.target.closest("[data-preset]");
      if (!b) return;
      state.preset = Number(b.dataset.preset);
      state.assumptions.longTerm.cpi = presets[state.preset].cpi;
      C.applyLinks(state.assumptions, forecast.margins);
      markPreset();
      renderAssumptionsTable();
      assumptionsChanged(true);
    });
    linked.addEventListener("change", () => {
      state.assumptions.linked = linked.checked;
      C.applyLinks(state.assumptions, forecast.margins);
      renderAssumptionsTable();
      assumptionsChanged(true);
    });
    $("reset-assumptions").addEventListener("click", () => {
      state.assumptions = fresh();
      state.preset = defaultPreset;
      linked.checked = state.assumptions.linked;
      markPreset();
      renderAssumptionsTable();
      assumptionsChanged(true);
    });
  }

  /* ---------- Forecast excess and return needed ---------- */

  const DOT = '<span class="dot" aria-hidden="true">\u25CF</span><span class="visually-hidden"> (falls short)</span>';
  const fallsShort = (v) => isNum(v) && Number(v.toFixed(2)) < 0;

  function renderForecastTables() {
    const model = state.model;
    const L = model.latestIndex;
    const results = C.juneTargets(model).map((t) => C.forecastAt(model, t));
    const head = (sub) => `<thead><tr><th scope="col" class="text">Client</th>${results.map((r) => `<th scope="col">${monthLabel(r.month)}`
      + `${sub ? `<span class="sub">${sub(r)}</span>` : ""}</th>`).join("")}</tr></thead>`;

    const excessRows = model.clients.map((c, k) => `<tr><th scope="row">${esc(c.code)}</th>`
      + `${results.map((r) => `<td>${excessHtml(r.rows[k].excess, false)}</td>`).join("")}</tr>`).join("");
    $("excess-table").innerHTML = `<caption class="visually-hidden">Forecast excess return at each 30 June, in percentage points a year</caption>${head()}
      <tbody>${excessRows}</tbody>
      <tfoot><tr><th scope="row">All clients, FUM-weighted</th>${results.map((r) => `<td>${excessHtml(r.totalExcess, false)}</td>`).join("")}</tr></tfoot>`;

    const basis = (r) => {
      const n = r.target - L;
      return n <= 12 ? `total over ${n} month${n === 1 ? "" : "s"}` : "% a year";
    };
    const cell = (req, excess) => `<td>${req ? num(req.value) : NA}${fallsShort(excess) ? DOT : ""}</td>`;
    const requiredRows = model.clients.map((c, k) => `<tr><th scope="row">${esc(c.code)}</th>`
      + `${results.map((r) => cell(r.rows[k].required, r.rows[k].excess)).join("")}</tr>`).join("");
    $("required-table").innerHTML = `<caption class="visually-hidden">Return needed to meet the objective at each 30 June</caption>${head(basis)}
      <tbody>${requiredRows}</tbody>
      <tfoot>
        <tr><th scope="row">All clients, FUM-weighted</th>${results.map((r) => cell(r.totalRequired, r.totalExcess)).join("")}</tr>
        <tr class="reference"><th scope="row">Assumed portfolio return</th>${results.map((r) => `<td>${r.assumed ? num(r.assumed.value) : NA}</td>`).join("")}</tr>
      </tfoot>`;
  }

  function setupForecastText() {
    const L = state.model.latestIndex;
    const targets = C.juneTargets(state.model);
    const latest = monthLabel(latestMonth);
    const excessLede = document.querySelector("#excess .lede");
    excessLede.insertAdjacentText("beforeend", ` The all-clients row weights each client by its FUM at ${latest}.`);
    excessLede.insertAdjacentHTML("beforeend", '<span id="excess-basis"></span>');
    let lede = `The return each client would need to earn in every month from ${monthLabel(C.addMonths(latestMonth, 1))} for its rolling return to equal `
      + `its rolling objective at each 30 June, given its actual returns to ${latest} and the inflation assumptions above.`;
    const soon = targets.length ? targets[0] - L : null;
    if (soon !== null && soon <= 12) {
      lede += ` ${monthLabel(state.model.months[targets[0]])} is ${soon} month${soon === 1 ? "" : "s"} away, so that column is the total over those months; later columns are % a year.`;
    }
    $("required-lede").innerHTML = `${esc(lede)} <span class="key"><span class="dot" aria-hidden="true">\u25CF</span>Falls short of the objective at that date on the assumed returns.</span>`;
    $("required-notes").textContent = "A negative figure means the client could lose that much and still meet its objective. "
      + "The all-clients figure is the single return that, earned by every client, would bring the FUM-weighted rolling return up to the FUM-weighted rolling objective. "
      + `FUM is held at ${latest} levels.`;
    $("required-notes").insertAdjacentHTML("beforeend", '<span id="required-basis"></span>');
  }

  // The franking switch changes the ESS funds' past returns, so the forecast text says which basis it is on.
  function renderBasis() {
    if (!frankingCodes.length) return;
    const codes = joinWords(frankingCodes);
    $("excess-basis").textContent = state.franking
      ? ` For ${codes}, past returns include franking credits; the assumed future return adds none.`
      : " Past returns exclude franking credits.";
    $("required-basis").textContent = state.franking
      ? ` For ${codes}, the return needed includes franking credits, as their past returns do.`
      : "";
  }

  function setupFranking() {
    if (!frankingCodes.length) return;
    const control = $("franking-control");
    const buttons = Array.from(control.querySelectorAll("[data-franking]"));
    const mark = () => buttons.forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.franking === "on") === state.franking)));
    mark();
    control.hidden = false;
    control.addEventListener("click", (e) => {
      const b = e.target.closest("[data-franking]");
      if (!b || (b.dataset.franking === "on") === state.franking) return;
      state.franking = b.dataset.franking === "on";
      mark();
      rebuild();
      renderStandings();
      renderCharts();
      renderForecastTables();
      renderBasis();
    });
  }

  /* ---------- Method and sources ---------- */

  function renderMethod() {
    const next = monthLabel(C.addMonths(latestMonth, 1));
    const code = (t) => `<code>${esc(t)}</code>`;
    const horizons = new Map();
    for (const c of DATA.clients) {
      if (c.inception) continue;
      const y = c.objectiveInfo.horizonYears;
      horizons.set(y, (horizons.get(y) || []).concat(esc(c.code)));
    }
    const horizonText = joinWords(Array.from(horizons).sort((p, q) => p[0] - q[0]).map(([y, codes]) => `${y} years for ${joinWords(codes)}`));
    const young = DATA.clients.filter((c) => c.inception);
    const youngText = young.map((c) => ` ${esc(c.code)}, which started in ${monthLabel(c.inception)}, is measured since inception from its 12th month until it reaches ${c.objectiveInfo.horizonYears} years.`).join("");

    let differing = 0, newFrom = null, newTo = null;
    const rec = DATA.reconciliation;
    for (const x of Object.values((rec && rec.clients) || {})) {
      for (const s of [x.actual, x.objective]) {
        if (!s) continue;
        differing += s.compared - s.matched;
        if (s.newInVault && s.newInVault.count) {
          if (!newFrom || s.newInVault.from < newFrom) newFrom = s.newInVault.from;
          if (!newTo || s.newInVault.to > newTo) newTo = s.newInVault.to;
        }
      }
    }
    const differences = [
      `Monthly figures are the Vault's official ones.${differing ? ` Where the existing data file differs (${fmt(differing, 0)} figures; see the data check), the Vault's figure is used.` : ""}`
        + `${newFrom && rec ? ` The existing file ends in ${monthLabel(rec.baselineTo)}; ${periodLabel(newFrom, newTo)} ${newFrom === newTo ? "comes" : "come"} from the Vault.` : ""}`,
      "FUM comes from the Vault for every month, so past all-clients figures use the FUM at the time.",
      "Forecast inputs follow calendar quarters, rather than successive three-month blocks from the first forecast month.",
    ].concat(young.map((c) => `${esc(c.code)} is measured since inception until it reaches its ${c.objectiveInfo.horizonYears}-year horizon, then over rolling `
      + `${c.objectiveInfo.horizonYears} years; the existing dashboard keeps measuring since inception.`));
    const frankedCodes = joinWords(frankingCodes.map(esc));
    if (frankingCodes.length) {
      differences.push(`${frankedCodes} returns include franking credits by default, as in the performance team's reporting; the existing dashboard leaves them out.`);
    }
    differences.push(forecast.bloombergPulledAt
      ? "Default inflation comes from Bloomberg's consensus forecasts, and every assumption can be changed on the page."
      : "Every forecast assumption can be changed on the page.");

    let frankingText = "";
    if (frankingCodes.length) {
      frankingText = `For ${frankedCodes}, the Vault also has monthly returns including franking credits (Net of fees 4), which is how the performance team reports these funds. `
        + "The page uses them by default, and the switch above the first table turns them off. "
        + "SIMCO's official returns exclude franking credits, so for the latest month the page shows the Vault's own rolling returns including them.";
      const derived = DATA.clients.filter((c) => c.franking && (c.franking.derivedMonths || []).length);
      for (const c of derived) {
        const d = c.franking.derivedMonths.slice().sort();
        frankingText += ` The Vault is missing ${words(d.length)} of ${esc(c.code)}'s monthly returns including franking credits, between ${monthLabel(d[0])} and ${monthLabel(d[d.length - 1])}.`;
      }
      if (derived.length) {
        frankingText += " Each is worked out from the Vault's own rolling returns that span it, and used only where they give an exact answer; the Excel check file marks them.";
      }
    }

    const sourceNames = {
      returns: "Monthly returns", returnsFranking: "Monthly returns including franking credits", objectives: "Monthly objectives",
      official: "Official rolling figures", fum: "FUM", inflation: "Inflation",
    };
    const sources = DATA.sources || {};
    const blocks = [
      ["Where the figures come from", [
        "Monthly returns net of fees, monthly objectives and FUM come from the BNY Data Vault through the VFMC data layer. For the latest month, the page shows the official SIMCO rolling figures from the Vault.",
        frankingText,
        forecast.bloombergPulledAt
          ? "Default inflation forecasts come from Bloomberg: consensus CPI forecasts, published CPI and wage data, and 10-year breakeven inflation."
          : "This refresh did not use Bloomberg, so the forecasts start from the team's saved assumptions.",
      ].filter(Boolean)],
      ["Rolling figures", [
        `Rolling return and objective compound the monthly figures and annualise them over each client's horizon: ${horizonText}.${youngText}`,
        "Each month's objective is the one the Vault records for that month, so a change of objective feeds into the rolling objective gradually. The all-clients figures weight each client by its FUM at the time.",
      ]],
      ["Forecasts", [
        `From ${next}, every client earns the assumed portfolio return each month, and its monthly objective is its current margin plus the assumed growth in its index. Quarterly figures are spread evenly over the months of each calendar quarter.`
          + `${frankingCodes.length ? " The assumed portfolio return makes no allowance for franking credits." : ""}`,
        `Forecast excess is the rolling return minus the rolling objective at each 30 June. The return needed is the constant monthly return from ${next} that makes the two equal at that date; it is a total when the date is 12 months away or less, and % a year after that.`,
      ]],
      ["Differences from the existing dashboard", [], differences],
      ["Keeping it current", [
        `When the Vault has the new month's official figures, select Update data on the dashboard's Overview tab: it refreshes this tab too. To also refresh the inflation inputs from a Bloomberg Terminal, open PowerShell in the ${code("fcim_dashboard\\client_forecast")} folder, run ${code("python refresh_vault_data.py --bloomberg")} and reload this page. Without ${code("--bloomberg")}, the Bloomberg figures last saved on this computer are reused (their date is shown at the top of the page), or the team's saved assumptions if there are none.`,
        "The data files stay on this computer. They are kept out of the repository so that official figures are never published with the code.",
      ]],
      ["Sources", [], Object.keys(sources).map((key) => `${esc(sourceNames[key] || key)}: ${esc(sources[key])}`)],
    ];
    $("method-body").innerHTML = blocks.map(([title, paras, list]) => `<div><h3>${title}</h3>${paras.map((p) => `<p>${p}</p>`).join("")}`
      + `${list && list.length ? `<ul>${list.map((li) => `<li>${li}</li>`).join("")}</ul>` : ""}</div>`).join("");
  }

  /* ---------- Downloads ---------- */

  function downloadCsv() {
    const cell = (v) => (isNum(v) ? String(v) : "");
    const withFranking = frankingCodes.length > 0;
    const head = ["Month", "Client", "Return (% in month)"]
      .concat(withFranking ? ["Return including franking credits (% in month)", "Franking figure worked out"] : [])
      .concat(["Objective (% in month)", "FUM ($m)"]);
    const workedOut = new Map(DATA.clients.map((c) => [c.code, new Set((c.franking && c.franking.derivedMonths) || [])]));
    const lines = [head.join(",")];
    DATA.months.forEach((m, j) => {
      for (const c of DATA.clients) {
        const a = c.actual[j], o = c.objective[j], f = c.fum[j];
        const af = c.actualFranking ? c.actualFranking[j] : null;
        if (!(isNum(a) || isNum(o) || isNum(f) || isNum(af))) continue;
        const franking = withFranking ? [cell(af), isNum(af) && workedOut.get(c.code).has(m) ? "yes" : ""] : [];
        lines.push([m, c.code, cell(a)].concat(franking, [cell(o), cell(f)]).join(","));
      }
    });
    const url = URL.createObjectURL(new Blob([`${lines.join("\r\n")}\r\n`], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `vault_monthly_${latestMonth}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ---------- Start ---------- */

  renderHeader();
  renderMonthSelect();
  setupFranking();
  renderStandings();
  if (narrow && narrow.addEventListener) narrow.addEventListener("change", renderStandings);
  renderCheck();
  setupCharts();
  renderCharts();
  setupAssumptions();
  setupForecastText();
  renderBasis();
  renderForecastTables();
  renderMethod();
  $("print-button").addEventListener("click", () => window.print());
  $("csv-button").addEventListener("click", downloadCsv);
})();
