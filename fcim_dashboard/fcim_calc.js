/*
 * Calculations for the FCIM + VIF returns dashboard. Pure functions with no page access, so the same
 * code runs in the browser and under `node --test`. Returns are percentages (1.5 = 1.5%); net alpha
 * and attribution are percentage points. Months are "YYYY-MM" keys.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FcimCalc = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const MINUS = "\u2212";
  const DASH = "\u2013";
  const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September",
    "October", "November", "December"];
  // In line below the first step, ahead or behind below the second, well ahead or well behind from it.
  const STEPS = { month: [0.05, 0.25], period: [0.1, 0.5] };
  const WORDS = {
    "well-behind": ["Well behind", "well behind"], behind: ["Behind", "behind"], "in-line": ["In line", "in line with"],
    ahead: ["Ahead", "ahead of"], "well-ahead": ["Well ahead", "well ahead of"],
  };
  const PERIODS = {
    month: { r: "r", b: "b", a: "a", al: "al", label: "Month" },
    fytd: { r: "rFytd", b: "bFytd", a: "aFytd", al: "alFytd", label: "Financial year to date" },
    "1y": { r: "r1y", b: "b1y", a: "a1y", al: "al1y", label: "1 year" },
    "3y": { r: "r3y", b: "b3y", label: "3 years", annual: true },
  };
  // The colour that goes with each word; in line takes none.
  const TONE = { "well-behind": "behind", behind: "behind", "in-line": "", ahead: "ahead", "well-ahead": "ahead" };
  const isNum = (v) => typeof v === "number" && Number.isFinite(v);
  const fixed = (v, dp) => {
    const r = Number(v.toFixed(dp));
    return r === 0 ? 0 : r;
  };

  /* ---------- Numbers ---------- */

  const formats = {};
  const nf = (dp) => formats[dp] || (formats[dp] = new Intl.NumberFormat("en-AU", {
    minimumFractionDigits: dp, maximumFractionDigits: dp,
  }));

  function fmt(v, dp = 2) {
    if (!isNum(v)) return "n/a";
    const r = fixed(v, dp);
    return (r < 0 ? MINUS : "") + nf(dp).format(Math.abs(r));
  }
  const signed = (v, dp = 2) => (isNum(v) && fixed(v, dp) > 0 ? "+" : "") + fmt(v, dp);
  const magnitude = (v, dp = 2) => (isNum(v) ? nf(dp).format(Math.abs(fixed(v, dp))) : "n/a");
  const plain = (v, dp = 6) => (isNum(v) ? String(fixed(v, dp)) : "");
  const diff = (a, b) => (isNum(a) && isNum(b) ? a - b : null);

  function money(v) {
    if (!isNum(v)) return "n/a";
    const a = Math.abs(v);
    const text = a >= 1e9 ? `$${nf(1).format(a / 1e9)}bn` : a >= 1e6 ? `$${nf(1).format(a / 1e6)}m` : `$${nf(0).format(a)}`;
    return (v < 0 ? MINUS : "") + text;
  }

  /* ---------- Months and financial years ---------- */

  const year = (m) => Number(m.slice(0, 4));
  const monthNo = (m) => Number(m.slice(5, 7));
  function addMonths(m, n) {
    const k = year(m) * 12 + monthNo(m) - 1 + n;
    return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}`;
  }
  const monthLabel = (m) => (m ? `${SHORT[monthNo(m) - 1]} ${m.slice(0, 4)}` : "n/a");
  const longMonth = (m) => (m ? `${LONG[monthNo(m) - 1]} ${m.slice(0, 4)}` : "n/a");
  const monthName = (m) => SHORT[monthNo(m) - 1];
  const lastDay = (m) => new Date(Date.UTC(year(m), monthNo(m), 0)).getUTCDate();
  const fyStart = (m) => `${monthNo(m) >= 7 ? year(m) : year(m) - 1}-07`;
  const fyName = (m) => {
    const y = year(fyStart(m));
    return `${y}${DASH}${String((y + 1) % 100).padStart(2, "0")}`;
  };
  const fyMonths = (m) => Array.from({ length: 12 }, (_, k) => addMonths(fyStart(m), k));

  function span(from, to) {
    if (!from || from === to) return monthLabel(to || from);
    if (from.slice(0, 4) === to.slice(0, 4)) return `${monthName(from)} ${DASH} ${monthLabel(to)}`;
    return `${monthLabel(from)} ${DASH} ${monthLabel(to)}`;
  }

  function dateLabel(iso) {
    if (!iso) return "n/a";
    return `${Number(iso.slice(8, 10))} ${LONG[monthNo(iso) - 1]} ${iso.slice(0, 4)}`;
  }

  /* ---------- Alpha categories ---------- */

  // Judged on the figure as shown (two decimal places), so the word always agrees with the number.
  function category(alpha, kind = "month") {
    if (!isNum(alpha)) return null;
    const v = fixed(alpha, 2);
    const [lo, hi] = STEPS[kind === "month" ? "month" : "period"];
    const a = Math.abs(v);
    const key = a < lo - 1e-9 ? "in-line" : v > 0 ? (a < hi - 1e-9 ? "ahead" : "well-ahead")
      : (a < hi - 1e-9 ? "behind" : "well-behind");
    return { key, word: WORDS[key][0], phrase: WORDS[key][1], sign: key === "in-line" ? 0 : Math.sign(v) };
  }

  /* ---------- Attribution ---------- */

  const at = (arr, i) => (arr && isNum(arr[i]) ? arr[i] : null);

  // Items that add up to the official net alpha for the month, financial year to date or 1 year to month i.
  function attribution(basis, period, i) {
    const p = PERIODS[period];
    const t = basis.total;
    const a = basis.attribution;
    const src = period === "month" ? a.month : a.periods[period];
    const total = diff(at(t[p.r], i), at(t[p.b], i));
    if (!src || at(src.closes, i) === null || total === null) return null;
    const items = [];
    for (const c of a.classes) {
      const v = at(c[p.a], i);
      if (v !== null && Math.abs(v) > 1e-12) {
        items.push({ key: c.key, label: c.name, family: c.family, kind: "selection", value: v });
      }
    }
    const vif = at(src.vif, i);
    if (vif !== null && Math.abs(vif) > 1e-12) {
      items.push({ key: "vif", label: "VIF, before class data", family: "vif", kind: "vif", value: vif });
    }
    items.push({ key: "allocation", label: "Allocation", kind: "allocation", value: at(src.allocation, i) || 0 });
    items.push({ key: "mix", label: "Benchmark mix and timing", kind: "mix", value: at(src.mix, i) || 0 });
    const toOfficial = at(src.toOfficial, i) || 0;
    const shown = Math.abs(toOfficial) >= 0.005;
    const rest = (at(src.rounding, i) || 0) + (at(src.compounding, i) || 0) + (shown ? 0 : toOfficial);
    items.push({ key: "rounding", label: period === "month" ? "Rounding" : "Rounding and compounding", kind: "rounding", value: rest });
    if (shown) items.push({ key: "official", label: "Difference to official", kind: "rounding", value: toOfficial });
    const sum = items.reduce((s, x) => s + x.value, 0);
    return { items, total, selection: at(src.selection, i), allocation: at(src.allocation, i), gap: total - sum };
  }

  // Running start and end of each bar, ending with the total from zero.
  function waterfall(items, total) {
    let run = 0;
    const rows = items.map((x) => {
      const row = { ...x, start: run, end: run + x.value };
      run += x.value;
      return row;
    });
    rows.push({ key: "total", label: "Net alpha", kind: "total", value: total, start: 0, end: total });
    return rows;
  }

  /* ---------- Scales ---------- */

  function niceStep(range, count) {
    const raw = range / Math.max(1, count);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / mag;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  }

  function niceScale(lo, hi, count = 5) {
    if (!isNum(lo) || !isNum(hi)) return null;
    if (hi - lo < 1e-9) {
      lo -= 0.5;
      hi += 0.5;
    }
    const step = niceStep(hi - lo, count);
    const min = Math.floor(lo / step + 1e-9) * step;
    const max = Math.ceil(hi / step - 1e-9) * step;
    const ticks = [];
    for (let k = 0; min + k * step <= max + step / 2; k++) ticks.push(fixed(min + k * step, 10));
    return { min: ticks[0], max: ticks[ticks.length - 1], step, ticks };
  }

  const extent = (values) => {
    const v = values.filter(isNum);
    return v.length ? [Math.min(...v), Math.max(...v)] : [0, 0];
  };

  // The simple mean of the n figures to each point, or null until there are n in a row.
  function trailingMean(values, n) {
    return values.map((_, k) => {
      if (k < n - 1) return null;
      let sum = 0;
      for (let q = k - n + 1; q <= k; q++) {
        if (!isNum(values[q])) return null;
        sum += values[q];
      }
      return sum / n;
    });
  }

  /* ---------- Statement ---------- */

  const headlineName = (data, m) => (m < data.splice ? "FCIM" : "FCIM + VIF");

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function ordinal(n) {
    const tail = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
    return `${n}${tail}`;
  }

  // A month estimated from State Street's daily figures until its official figures are in the Vault, or null.
  function provisionalOf(data, m) {
    return (data.provisional || []).find((p) => p.month === m) || null;
  }

  // Each sentence comes as plain text and as HTML, where figures are wrapped so the page can set them apart
  // and net alpha takes the colour of its word.
  function statement(data, key, i) {
    const t = data.bases[key].total;
    const m = data.months[i];
    const prov = provisionalOf(data, m);
    const part = prov && !prov.complete;
    const a = diff(at(t.r, i), at(t.b, i));
    const cat = category(a, "month");
    const name = headlineName(data, m);
    const out = { month: m, name, alpha: a, category: cat, sentences: [], html: [] };
    const add = (parts) => {
      out.sentences.push(parts.map((p) => (typeof p === "string" ? p : p.text)).join(""));
      out.html.push(parts.map((p) => (typeof p === "string" ? esc(p)
        : `<span class="fig${p.tone ? ` ${p.tone}` : ""}">${esc(p.text)}</span>`)).join(""));
    };
    if (!cat) {
      add([`${name}'s return or benchmark for ${longMonth(m)} is not in the Vault.`]);
      return out;
    }
    const pct = (v) => ({ text: `${fmt(v)}%` });
    // "behind by 0.30pp" stays one figure, so the word and its colour go together.
    const gap = (v, kind, perYear) => {
      const c = category(v, kind);
      const unit = `pp${perYear ? " a year" : ""}`;
      if (c.key === "in-line") return ["in line (", { text: `${signed(v)}${unit}` }, ")"];
      return [{ text: `${c.word.toLowerCase()} by ${magnitude(v)}${unit}`, tone: TONE[c.key] }];
    };
    add([`${part ? `In the month to ${dateLabel(prov.asof)}` : `In ${longMonth(m)}`}${prov ? ", on provisional figures" : ""}, `
      + `${name} returned `, pct(t.r[i]), ` after fees, ${cat.phrase} its benchmark of `, pct(t.b[i]),
      ": a net alpha of ", { text: `${signed(a)}pp`, tone: TONE[cat.key] }, "."]);
    const fy = diff(at(t.rFytd, i), at(t.bFytd, i));
    if (fy !== null && fyStart(m) !== m) {
      add([`For the financial year to date (${span(fyStart(m), m)}), the return is `, pct(t.rFytd[i]), " against ",
        pct(t.bFytd[i]), ": ", ...gap(fy, "period"), "."]);
    }
    const y1 = diff(at(t.r1y, i), at(t.b1y, i));
    const y3 = diff(at(t.r3y, i), at(t.b3y, i));
    const longer = [];
    if (y1 !== null) longer.push(["Over 1 year it is ", ...gap(y1, "period")]);
    if (y3 !== null) longer.push([longer.length ? ", and over 3 years " : "Over 3 years it is ", ...gap(y3, "period", true)]);
    if (longer.length) add([...longer.flat(), "."]);
    // Like a climate statement: where the month sits in the record so far, once there are two years of it,
    // said only when it is in the top or bottom tenth. A provisional month, an estimate, is not ranked.
    const record = [];
    for (let j = 0; j <= i; j++) {
      const v = diff(at(t.r, j), at(t.b, j));
      if (v !== null) record.push({ j, v });
    }
    if (!prov && cat.key !== "in-line" && record.length >= 24) {
      const low = a < 0;
      const word = low ? "lowest" : "highest";
      const rank = 1 + record.filter((x) => (low ? x.v < a : x.v > a)).length;
      if (rank <= Math.floor(record.length / 10)) {
        let text = `It is the ${rank > 1 ? `${ordinal(rank)} ` : ""}${word} monthly net alpha of the ${record.length} `
          + `months from ${longMonth(data.months[record[0].j])} to ${longMonth(m)}`;
        const last = record.filter((x) => x.j < i && (low ? x.v <= a : x.v >= a)).pop();
        if (rank > 1 && last && i - last.j >= 12) text += `, and the ${word} since ${longMonth(data.months[last.j])}`;
        add([`${text}.`]);
      }
    }
    return out;
  }

  /* ---------- CSV ---------- */

  function csvCell(v) {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  const toCsv = (rows) => rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";

  function monthlyRows(data, key) {
    const t = data.bases[key].total;
    const head = ["Month", "Return (%)", "Benchmark (%)", "Net alpha (pp)", "FYTD return (%)", "FYTD benchmark (%)",
      "FYTD net alpha (pp)", "1 year return (%)", "1 year benchmark (%)", "1 year net alpha (pp)",
      "3 years return (% a year)", "3 years benchmark (% a year)", "3 years net alpha (pp a year)",
      "Source codes (return, benchmark: month, FYTD, 1 year, 3 years)", "FCIM share (%)", "VIF share (%)",
      "Cash account share (%)", "Opening value ($)", "Figures"];
    const rows = data.months.map((m, i) => {
      const cells = [m];
      for (const p of ["month", "fytd", "1y", "3y"]) {
        const r = at(t[PERIODS[p].r], i);
        const b = at(t[PERIODS[p].b], i);
        cells.push(plain(r), plain(b), plain(diff(r, b)));
      }
      cells.push(["r", "b", "rFytd", "bFytd", "r1y", "b1y", "r3y", "b3y"].map((k) => t.src[k][i]).join(""));
      cells.push(plain(at(t.share.FCIM, i), 4), plain(at(t.share.VIF, i), 4), plain(at(t.share.CASH, i), 4));
      cells.push(plain(at(t.bmv, i), 0));
      const prov = provisionalOf(data, m);
      cells.push(prov ? `Provisional, from State Street's daily figures to ${prov.asof}${prov.complete ? "" : " (part month)"}` : "Official");
      return cells;
    });
    return [head, ...rows];
  }

  return {
    MINUS, DASH, STEPS, PERIODS, TONE, isNum, fixed, fmt, signed, magnitude, plain, diff, money, at, esc, ordinal,
    addMonths, monthLabel, longMonth, monthName, lastDay, fyStart, fyName, fyMonths, span, dateLabel,
    category, attribution, waterfall, niceScale, extent, trailingMean, headlineName, provisionalOf, statement, csvCell, toCsv, monthlyRows,
  };
});
