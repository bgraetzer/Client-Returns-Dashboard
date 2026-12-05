/*
 * The Overview tab of the FCIM + VIF returns dashboard: the one-page front sheet. It adds no new arithmetic on the
 * Vault's returns. It arranges figures the other tabs already work out, so every number on it ties to the tab it
 * links to: the four headline periods with the dollars each added, the series behind the small charts, where each
 * asset class sits against its IRMP range, the attribution grouped to fit one page, and the short list of what needs
 * a look this month. Pure functions of the data with no page access, so they can be tested.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./fcim_calc.js"));
  else root.FcimOverview = factory(root.FcimCalc);
})(typeof self !== "undefined" ? self : this, function (C) {
  "use strict";

  const { isNum, at } = C;
  // A weight within this many points of a range's edge is near it. The floor counts only when it is above zero,
  // since a class can always be run down to nothing.
  const NEAR = 1;
  // One asset class carrying this share of the fund's tracking error, or more, is a concentration to watch.
  const CONCENTRATED = 0.4;
  // The most items the watch list shows, and how many asset classes the attribution names before grouping the rest.
  const WATCH = 6;
  const TOP = 6;
  const LEVELS = ["act", "watch", "note", "info"];

  // Net alpha in dollars over months i0 to i1: each month's net alpha on the fund's opening value, summed. `partial`
  // is set when a month in the window has no figure, so the sum leaves it out.
  function dollars(t, i0, i1) {
    if (i0 < 0 || i1 < i0) return { value: null, partial: true };
    let s = 0;
    let n = 0;
    for (let k = i0; k <= i1; k++) {
      const a = C.diff(at(t.r, k), at(t.b, k));
      const v = at(t.bmv, k);
      if (isNum(a) && isNum(v)) {
        s += (a / 100) * v;
        n++;
      }
    }
    return { value: n ? s : null, partial: n < i1 - i0 + 1 };
  }

  const ROWS = [
    { key: "month", r: "r", b: "b", kind: "month", back: 0 },
    { key: "fytd", r: "rFytd", b: "bFytd", kind: "period", back: null },
    { key: "1y", r: "r1y", b: "b1y", kind: "period", back: 11 },
    { key: "3y", r: "r3y", b: "b3y", kind: "period", back: 35, annual: true },
  ];

  // The fund's return, benchmark and net alpha at month i for the month, the financial year to date, 1 year and
  // 3 years (a year), as the Vault reports them, each with the dollars net alpha added over it. Three years' dollars
  // are given a year, as their net alpha is.
  function periods(data, key, i) {
    const t = data.bases[key].total;
    const m = data.months[i];
    return ROWS.map((p) => {
      const r = at(t[p.r], i);
      const b = at(t[p.b], i);
      const a = C.diff(r, b);
      const cat = C.category(a, p.kind);
      const i0 = p.back === null ? data.months.indexOf(C.fyStart(m)) : i - p.back;
      const d = a === null ? { value: null, partial: true } : dollars(t, i0, i);
      return {
        key: p.key, label: C.PERIODS[p.key].label, r, b, a, kind: p.kind, annual: !!p.annual,
        tone: cat ? C.TONE[cat.key] || "" : "", word: cat ? cat.word : "",
        dollars: isNum(d.value) && p.annual ? d.value / 3 : d.value, partial: d.partial,
      };
    });
  }

  // Net alpha over 3 years, a year, at every month: the line the 3-year tile draws against the IRMP's target.
  function rolling3y(t) {
    return t.r.map((_, k) => C.diff(at(t.r3y, k), at(t.b3y, k)));
  }

  // Where a weight sits against its IRMP range [lo, hi], judged at the one decimal place the page shows:
  // "outside" it, "near" an edge, "inside", or "none" without a weight or a range.
  function rangeStatus(w, range) {
    if (!isNum(w) || !Array.isArray(range) || !isNum(range[0]) || !isNum(range[1])) return "none";
    const v = C.fixed(w, 1);
    const [lo, hi] = range;
    if (v < lo || v > hi) return "outside";
    if (hi - v <= NEAR || (lo > 0 && v - lo <= NEAR)) return "near";
    return "inside";
  }

  // The front page's scorecard rows with their IRMP range, where the weight sits in it, and the weight the suggested
  // asset mix would move it to. A move is drawn only when `moves` is set, as it is when the page's decisions include
  // the tilt, and only for a move that holds up in resampling; otherwise `to` is null.
  function matrix(rows, policy, { moves = false } = {}) {
    const ranges = (policy && policy.ranges) || {};
    return rows.map((r) => {
      const range = Array.isArray(ranges[r.key]) ? ranges[r.key] : null;
      const moving = moves && r.move && r.move.sure && r.move.dir !== 0 && isNum(r.move.delta) && isNum(r.w);
      return { ...r, range, status: rangeStatus(r.w, range), to: moving ? r.w + r.move.delta : null };
    });
  }

  // The attribution for one period, short enough for the front page: the `top` asset classes that moved net alpha
  // most, largest first, the rest as one line, then VIF and allocation as they are, and benchmark mix, timing and
  // rounding together. A difference to the official figure stays on its own line. Each item is held at the two decimal
  // places the page shows, and the mix line takes what rounding leaves, so the rows as shown add up to the total as shown.
  function groupAttribution(attr, top = TOP) {
    if (!attr) return null;
    const sel = attr.items.filter((x) => x.kind === "selection");
    const named = sel.slice().sort((p, q) => Math.abs(q.value) - Math.abs(p.value)).slice(0, top);
    const keep = new Set(named.map((x) => x.key));
    const rest = sel.filter((x) => !keep.has(x.key));
    const items = named.sort((p, q) => q.value - p.value).map((x) => ({ ...x }));
    if (rest.length === 1) items.push({ ...rest[0] });
    else if (rest.length > 1) {
      items.push({
        key: "other", label: `Other asset classes (${rest.length})`, family: "other", kind: "selection",
        value: rest.reduce((s, x) => s + x.value, 0), members: rest.map((x) => ({ key: x.key, label: x.label, value: x.value })),
      });
    }
    attr.items.filter((x) => x.kind === "vif" || x.kind === "allocation").forEach((x) => items.push({ ...x }));
    const official = attr.items.filter((x) => x.key === "official").map((x) => ({ ...x }));
    const shown = [...items, ...official];
    shown.forEach((x) => (x.value = C.fixed(x.value, 2)));
    const mix = C.fixed(C.fixed(attr.total, 2) - shown.reduce((s, x) => s + x.value, 0), 2);
    items.push({ key: "mix", label: "Benchmark mix, timing and rounding", kind: "mix", value: mix });
    return { items: [...items, ...official], total: attr.total };
  }

  // A provisional month's figure for an asset class stands out when its net alpha is more than Z standard deviations
  // from the class's own record before it (of at least HISTORY months), or when the class makes up more than SWAY of
  // the month's net alpha, in the same direction; either way only when it moved the fund's net alpha by MATERIAL or
  // more, the band the page calls in line. Daily figures for unlisted assets are estimates until month-end, so these
  // are the figures to confirm before quoting the month. Each is { key, name, family, r, b, a, z, share, pp, since,
  // unlisted }: `pp` is what the class added to the month's net alpha and `since` the first month of its record.
  const Z = 3;
  const HISTORY = 12;
  const SWAY = 0.5;
  const MATERIAL = 0.05;
  function outliers(data, key, i) {
    const basis = data.bases[key];
    if (!basis || !basis.attribution || !C.provisionalOf(data, data.months[i])) return [];
    const attr = C.attribution(basis, "month", i);
    const total = attr && isNum(attr.total) && Math.abs(attr.total) >= 0.005 ? attr.total : null;
    const part = new Map(attr ? attr.items.filter((x) => x.kind === "selection").map((x) => [x.key, x.value]) : []);
    const policy = data.policy || {};
    const unlisted = new Set([...(policy.illiquid || []), ...(policy.semiLiquid || [])]);
    const out = [];
    for (const c of basis.attribution.classes) {
      const v = part.get(c.key);
      const r = at(c.r, i);
      const b = at(c.b, i);
      const a = C.diff(r, b);
      if (c.key === "OV" || !isNum(a) || !isNum(v) || Math.abs(v) < MATERIAL) continue;
      const before = [];
      let since = null;
      for (let k = 0; k < i; k++) {
        const x = C.diff(at(c.r, k), at(c.b, k));
        if (!isNum(x)) continue;
        before.push(x);
        if (since === null) since = data.months[k];
      }
      let z = null;
      if (before.length >= HISTORY) {
        const mean = before.reduce((s, x) => s + x, 0) / before.length;
        const sd = Math.sqrt(before.reduce((s, x) => s + (x - mean) * (x - mean), 0) / (before.length - 1));
        if (sd > 1e-9) z = (a - mean) / sd;
      }
      const share = total !== null && Math.sign(v) === Math.sign(total) ? v / total : null;
      const far = isNum(z) && Math.abs(z) > Z;
      const sways = isNum(share) && share > SWAY;
      if (far || sways) {
        out.push({ key: c.key, name: c.name, family: c.family, r, b, a, z: far ? z : null, share: sways ? share : null, pp: v, since, unlisted: unlisted.has(c.key) });
      }
    }
    return out.sort((p, q) => Math.abs(q.z || 0) - Math.abs(p.z || 0) || (q.share || 0) - (p.share || 0));
  }

  const limit = (v) => (Number.isInteger(v) ? String(v) : C.fmt(v, 1));
  const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);

  // What needs a look this month, most pressing first, at most WATCH items. Each is { level, key, parts, tab, drill, set }:
  // `level` is act, watch, note or info; `parts` are text and figures, as the insights engine writes them; `tab` and
  // `drill` name where the detail is, and `set` any view the link sets there. `rows` are matrix rows, `kpis` the
  // insights engine's headline figures, `checks` the data's tie-out checks, `provisional` the month's provisional entry,
  // if it has one, `outliers` the provisional figures that stand out and `official3y` { value, month }, net alpha over
  // 3 years to the last official month, which judges the IRMP's target while the month is provisional.
  function watchList({ rows = [], kpis = [], checks = [], provisional = null, outliers: odd = [], official3y = null } = {}) {
    const out = [];
    const add = (level, key, parts, tab, drill, set = "") => out.push({ level, key, parts, tab, drill, set });
    const weight = (w) => `${C.fmt(w, 1)}%`;
    const pp = (v) => `${C.signed(v)}pp`;
    odd.forEach((o) => {
      const why = [isNum(o.z) && `${C.fmt(Math.abs(o.z), 1)} standard deviations from its average month${o.since ? ` since ${C.monthLabel(o.since)}` : ""}`,
        isNum(o.share) && `${C.fmt(o.share * 100, 0)}% of the month's net alpha`].filter(Boolean).join(" and ");
      const month = provisional ? ` in ${C.longMonth(provisional.month)}` : "";
      add("act", `outlier-${o.key}`, [`${o.name} `, { text: `${C.signed(o.r)}%`, tone: o.a < 0 ? "behind" : o.a > 0 ? "ahead" : "" },
        `${month} against ${C.signed(o.b)}% for its benchmark: ${why}.`
        + (o.unlisted ? " Unlisted, so a daily estimate: confirm before quoting." : " A daily figure: confirm before quoting.")],
        "returns", "attribution", "attrPeriod=month");
    });
    rows.filter((r) => r.status === "outside").forEach((r) => {
      const over = C.fixed(r.w, 1) > r.range[1];
      add("act", `range-${r.key}`, [`${r.name} is at `, { text: weight(r.w), tone: "behind" },
        `, ${over ? "above" : "below"} its IRMP range of ${limit(r.range[0])} to ${limit(r.range[1])}%.`], "portfolio", "port-moves");
    });
    const y3 = kpis.find((k) => k.key === "3y");
    const te = kpis.find((k) => k.key === "te");
    const official = provisional && official3y && isNum(official3y.value) ? official3y : null;
    if (y3 && isNum(y3.target) && (isNum(y3.value) || official)) {
      const short = (v) => isNum(v) && C.fixed(v, 2) < C.fixed(y3.target, 2);
      const sev = official ? official.value : y3.value;
      if (short(sev) || (official && short(y3.value))) {
        const goal = `the IRMP's ${C.fmt(y3.target)}pp target`;
        const gap = short(sev) ? `, ${C.magnitude(y3.target - sev)}pp short of ${goal}.` : `; the official figure meets ${goal}.`;
        const tone = (v) => (v < 0 ? "behind" : "");
        // While the month is provisional the official figure is the one judged, and the provisional one, which the
        // 3-year tile shows, is named only when it alone falls short.
        const parts = !official
          ? ["Net alpha over 3 years is ", { text: `${pp(y3.value)} a year`, tone: y3.tone || "" }, gap]
          : short(sev)
            ? ["Net alpha over 3 years is ", { text: `${pp(official.value)} a year`, tone: tone(official.value) },
              ` to ${C.monthLabel(official.month)} on official figures${gap}`]
            : ["Net alpha over 3 years is ", { text: `${pp(y3.value)} a year`, tone: tone(y3.value) },
              ` with ${C.monthLabel(provisional.month)} provisional, or `, { text: pp(official.value), tone: tone(official.value) },
              ` to ${C.monthLabel(official.month)} on official figures${gap}`];
        // What hitting the target asks of the managers at today's risk, against what the same 3 years achieved.
        if (short(sev) && te && isNum(te.value) && te.value > 0 && isNum(te.ir)) {
          const span = official3y && official3y.month ? `the 3 years to ${C.monthLabel(official3y.month)}` : "the last 3 years";
          const need = y3.target / te.value;
          const times = te.ir > 0 ? need / te.ir : null;
          const many = isNum(times) && (times >= 1.95 ? `about ${Math.round(times)} times` : `${C.fmt(times, 1)} times`);
          parts.push(" That needs an information ratio of ", { text: C.fmt(need) }, ` at ${C.fmt(te.value)}% tracking error`,
            ...(many ? [`, ${many} the `, { text: C.fmt(te.ir) }, " achieved"] : [`; ${span} gave `, { text: C.fmt(te.ir) }]),
            ": one for the next IRMP review.");
        }
        add(sev < 0 ? "act" : "watch", "target", parts, "returns", "rolling");
      }
    }
    // A class whose benchmark is partly inflation or cash plus a margin is not laid at its managers' door: some of its
    // gap is the market, so it is named with its net alpha, for the asset class review.
    rows.filter((r) => r.verdict && r.verdict.tone === "behind").forEach((r) => {
      if (!r.plus) {
        add("watch", `fee-${r.key}`, [`${r.name}: `, { text: lower(r.verdict.word), tone: "behind" },
          isNum(r.fee) ? ` on a fee of ${C.fmt(r.fee)}pp a year.` : "."], "fees", "fees-classes");
      } else if (isNum(r.y3) && r.y3 < 0) {
        add("watch", `fee-${r.key}`, [`${r.name}: `, { text: `${pp(r.y3)} a year`, tone: "behind" },
          " over 3 years against a benchmark partly of inflation or cash plus a margin, so some of the gap is the market: "
          + "one for the asset class review."], "returns", "classes", "classPeriod=3y");
      }
    });
    rows.filter((r) => isNum(r.teShare) && r.teShare >= CONCENTRATED).forEach((r) => {
      add("watch", `te-${r.key}`, [`${r.name} carries `, { text: `${C.fmt(r.teShare * 100, 0)}%` },
        " of the fund's tracking error over 3 years."], "risk", "risk-sources");
    });
    rows.filter((r) => r.status === "near").forEach((r) => {
      const top = r.range[1] - C.fixed(r.w, 1) <= NEAR;
      add("watch", `near-${r.key}`, [`${r.name} is at `, { text: weight(r.w) },
        `, within ${NEAR}pp of its IRMP ${top ? "ceiling" : "floor"} of ${limit(top ? r.range[1] : r.range[0])}%.`], "portfolio", "port-moves");
    });
    const warn = checks.filter((c) => c.status === "warn");
    if (warn.length) {
      add("watch", "checks", [`${warn.length} data ${warn.length === 1 ? "check needs" : "checks need"} a look, starting with ${warn[0].title}.`], "returns", "checks");
    }
    return out.map((x, k) => ({ x, k })).sort((p, q) => LEVELS.indexOf(p.x.level) - LEVELS.indexOf(q.x.level) || p.k - q.k)
      .slice(0, WATCH).map((p) => p.x);
  }

  return {
    NEAR, CONCENTRATED, WATCH, TOP, LEVELS, Z, HISTORY, SWAY, MATERIAL,
    dollars, periods, rolling3y, rangeStatus, matrix, groupAttribution, outliers, watchList,
  };
});
