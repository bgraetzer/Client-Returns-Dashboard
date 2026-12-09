/*
 * The Insights tab, the dashboard's front page: the headline figures, the insights that matter most from the other
 * tabs, a scorecard of asset classes, and up to three decisions. Each decision carries its value a year as a range,
 * the chance it adds value, the strength of its evidence, how soon it can be made and who decides. Pure functions of
 * the refresh's figures and the other modules' results, with no page access.
 *
 * The guardrails come from the research behind the page. No decision rests on fewer than 36 months of record or on
 * one good or bad stretch: net alpha must have the same sign in both halves of the record. Managers' alpha is shrunk
 * towards no skill before it is valued, while fees are certain. A decision needs at least a 70% chance of adding
 * value and must be worth at least half a basis point of the fund a year, and holding the mix is a valid answer. A
 * review of managers decides nothing yet, so it needs only better than even odds that indexing would add value.
 * Sentences come as parts: plain strings, and figures as { text, tone } that the page sets apart and colours.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./fcim_calc.js"), require("./fcim_risk.js"), require("./fcim_fees.js"),
      require("./fcim_portfolio.js"));
  } else root.FcimInsights = factory(root.FcimCalc, root.FcimRisk, root.FcimFees, root.FcimPortfolio);
})(typeof self !== "undefined" ? self : this, function (C, R, F, P) {
  "use strict";

  const { isNum, at } = C;
  // Months of record before a decision, the chance of adding value it needs, and the least it must be worth in
  // percentage points of the fund a year.
  const LEAST = 36;
  const SURE = 0.7;
  const MATERIAL = 0.005;
  // Percentage points a year: what indexing a listed class would cost, a cautious figure for a mandate this size.
  const INDEX = 0.05;
  // Moving active risk: a class takes more when its share of the fund's skill beats its share of active risk by GAP,
  // it already runs at least ROOM tracking error (% a year) and its record is steady and at least moderate; a listed
  // class gives when its share of skill trails by GAP. At most SLICE of the fund's active risk moves, and no class
  // more than doubles or halves its own.
  const GAP = 0.1;
  const ROOM = 0.5;
  const SLICE = 0.1;
  // The 10th and 90th percentiles of a normal distribution sit this many standard deviations either side of its middle.
  const Z80 = 1.2816;
  const CARDS = 3;
  const PER_TAB = 2;
  const TABS = ["returns", "fees", "risk", "portfolio"];
  const NOT_HELD = 0.005;
  // Who decides at each level of the IRMP's governance when it does not say, and how soon each kind of change happens.
  const WHO = { dynamic: "the CIO", medium: "the CIO and CEO", strategic: "the Board" };
  const HOW = {
    now: { score: 1, word: "Within weeks" },
    year: { score: 0.8, word: "Within a year" },
    slow: { score: 0.5, word: "Over several years" },
    scale: { score: 0.5, word: "As managers' capacity allows" },
    commitments: { score: 0.3, word: "At the next commitment" },
  };
  const PACE = { listed: "now", semi: "year", illiquid: "slow" };
  const GRADES = ["none", "weak", "moderate", "strong"];
  // A benchmark set partly as inflation or cash plus a margin measures an unlisted class against a target rather than
  // its market, so part of any gap to it is the market rather than the managers.
  const PLUS = /(CPI|bank\s*bill|bnk\s*bill|cash)[^+]*\+/i;

  const sum = (x) => x.reduce((s, v) => s + v, 0);
  const num = (text, tone = "") => ({ text, tone });
  const toneOf = (v) => (isNum(v) && C.fixed(v, 2) > 0 ? "ahead" : isNum(v) && C.fixed(v, 2) < 0 ? "behind" : "");
  const pp = (v) => `${C.signed(v)}pp`;
  const ppYear = (v) => `${C.signed(v)}pp a year`;
  const perYear = (v) => `${C.money(v)} a year`;
  // Dollars toned by their own sign carry it, as net alpha in points does; a word such as "added" or "cost" can carry it instead.
  const signedMoney = (v) => `${isNum(v) && v > 0 ? "+" : ""}${C.money(v)}`;
  const signedYear = (v) => `${signedMoney(v)} a year`;
  const share = (v) => `${C.fmt(v * 100, 0)}%`;
  function and(names) {
    if (names.length < 2) return names.join("");
    return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  }
  const text = (parts) => parts.map((p) => (typeof p === "string" ? p : p.text)).join("");
  const html = (parts) => parts.map((p) => (typeof p === "string" ? C.esc(p)
    : `<span class="fig${p.tone ? ` ${p.tone}` : ""}">${C.esc(p.text)}</span>`)).join("");
  const weakest = (grades) => grades.reduce((w, g) => (GRADES.indexOf(g.key) < GRADES.indexOf(w.key) ? g : w));
  const gradeOf = (key) => ({ key, word: key[0].toUpperCase() + key.slice(1) });
  // The classes that hold the fund's liquid reserve, as the optimiser treats them.
  const reserveOf = (policy) => (policy && Array.isArray(policy.reserve) ? policy.reserve : ["CH"]);

  // Who takes decisions at a level of the IRMP's governance: the role its description starts with.
  function who(policy, level) {
    const g = policy && policy.governance && policy.governance[level];
    const head = typeof g === "string" ? g.split(",")[0].trim() : "";
    if (!head) return WHO[level];
    return /^the\s/i.test(head) ? head : `the ${head}`;
  }

  // The last whole month to i: an official month or a complete provisional one. A part month has too few days to
  // judge, so it reads the month before.
  function officialEnd(data, i) {
    let e = Math.min(i, data.months.length - 1);
    while (e > 0 && (C.provisionalOf(data, data.months[e]) || {}).complete === false) e--;
    return e;
  }

  // Net alpha in dollars a year over months i0 to i1: each month's net alpha on the fund's opening value.
  function valueAdded(t, i0, i1) {
    let s = 0;
    for (let k = i0; k <= i1; k++) {
      const a = C.diff(at(t.r, k), at(t.b, k));
      const v = at(t.bmv, k);
      if (isNum(a) && isNum(v)) s += (a / 100) * v;
    }
    return (s * 12) / (i1 - i0 + 1);
  }

  // The months fees are weighed over at month e: the last 3 years, or every month with fees if fewer.
  function feeWindow(data, e) {
    const fees = data.fees;
    if (!fees || !fees.total) return null;
    const from = data.months.indexOf(fees.from);
    if (from < 0) return null;
    const w = F.windowOf("3y", data.months, e, from) || F.windowOf("all", data.months, e, from);
    return w && w.n >= 12 ? w : null;
  }

  /* ---------- Headline figures ---------- */

  // The fund's headline figures at month i: net alpha for the financial year to date and over 3 years (against the
  // IRMP's target), from the official series and flagged when the month is provisional; and value added, tracking
  // error and fees over the 3 years to the last official month.
  function kpis(data, key, i) {
    const t = data.bases[key].total;
    const months = data.months;
    const m = months[i];
    const provisional = !!C.provisionalOf(data, m);
    const e = officialEnd(data, i);
    const out = [];
    const fy = C.diff(at(t.rFytd, i), at(t.bFytd, i));
    if (isNum(fy)) {
      out.push({
        key: "fytd", tab: "returns", label: "Net alpha, financial year to date", text: C.signed(fy), unit: "pp", value: fy,
        tone: C.TONE[C.category(fy, "period").key], provisional,
        note: `${C.fmt(t.rFytd[i])}% against ${C.fmt(t.bFytd[i])}%, ${C.span(C.fyStart(m), m)}`,
      });
    }
    const y3 = C.diff(at(t.r3y, i), at(t.b3y, i));
    const target = data.policy && isNum(data.policy.alphaTarget) ? data.policy.alphaTarget : null;
    if (isNum(y3)) {
      let tone = C.TONE[C.category(y3, "period").key];
      let note = `Over the 3 years to ${C.monthLabel(m)}`;
      if (isNum(target)) {
        const met = C.fixed(y3, 2) >= C.fixed(target, 2);
        const goal = `the IRMP's target of ${C.fmt(target)}pp`;
        tone = met ? "ahead" : y3 < 0 ? "behind" : "";
        note = met ? `At or above ${goal}` : `${C.magnitude(target - y3)}pp short of ${goal}`;
        // While the month is provisional, the official 3 years to the last official month, which the front page judges.
        if (provisional) {
          let eo = i;
          while (eo > 0 && C.provisionalOf(data, months[eo])) eo--;
          const o = C.diff(at(t.r3y, eo), at(t.b3y, eo));
          if (isNum(o) && eo !== i)
            note += `; on official figures to ${C.monthLabel(months[eo])}, ${C.signed(o)}pp` +
              (C.fixed(o, 2) >= C.fixed(target, 2) ? ", meeting it" : `, ${C.magnitude(target - o)}pp short`);
        }
      }
      out.push({ key: "3y", tab: "returns", label: "Net alpha, 3 years", text: C.signed(y3), unit: "pp a year", value: y3, tone, provisional, note, target });
    }
    const i0 = e - 35;
    const r = i0 >= 0 ? R.run(t.r, i0, e) : null;
    const b = i0 >= 0 ? R.run(t.b, i0, e) : null;
    if (r && b) {
      const v = valueAdded(t, i0, e);
      const to = `Over the 3 years to ${C.monthLabel(months[e])}`;
      out.push({ key: "value", tab: "returns", label: "Value added after fees", text: signedMoney(v), unit: "a year", value: v, tone: toneOf(v), provisional: false, note: to });
      const f = R.figures(r, b);
      out.push({
        key: "te", tab: "risk", label: "Tracking error, 3 years", text: C.fmt(f.te), unit: "% a year", value: f.te, ir: f.ir, tone: "",
        provisional: false, note: `Information ratio ${C.fmt(f.ir)}, to ${C.monthLabel(months[e])}`,
      });
    }
    const w = feeWindow(data, e);
    if (w) {
      // On the Fees tab's basis, so the figures tie to it whatever the franking choice.
      const f = F.figures((data.bases[F.KEY] || data.bases[key]).total, data.fees.total, w.i0, w.i1);
      if (f.n >= 12) {
        const covered = !isNum(f.gross) || !isNum(f.cover) ? ""
          : f.gross <= 0 ? ", not covered by alpha before fees"
          : f.cover >= 1 ? `, covered ${C.fmt(f.cover, 1)} times by alpha before fees`
          : `, ${C.fmt(f.cover * 100, 0)}% covered by alpha before fees`;
        // The parts of alpha before fees go with it, so the page can show how the cover is worked out: alpha before
        // fees is net alpha plus fees, less what the benchmarks allow for fees.
        out.push({
          key: "fees", tab: "fees", label: "Fees", text: C.money(f.perYear.fee), unit: "a year", value: f.perYear.fee, tone: "",
          provisional: false, note: `${C.fmt(f.fee)}pp of the fund${covered}`,
          net: f.net, gross: f.gross, fee: f.fee, allowance: f.allowance, netPerYear: f.perYear.net, win: w.key, from: w.i0, cover: f.cover,
        });
      }
    }
    return out;
  }

  /* ---------- Evidence for each asset class ---------- */

  // For each asset class held at month e (other than the overlay): its weights, its official net alpha, its fees over
  // the fee window, its whole record since attribution began, and where the fund's tracking error and alpha came from
  // over the last 3 years, in shares and dollars a year. `fee` is on the page's basis, as decisions weigh it; `feeTab`
  // is the Fees tab's, for anything the page shows as a fee figure.
  function evidence(data, key, e) {
    const basis = data.bases[key];
    const t = basis.total;
    const months = data.months;
    const from = Math.max(0, months.indexOf(data.attributionFrom));
    const policy = data.policy || {};
    const ill = new Set(policy.illiquid || []);
    const semi = new Set(policy.semiLiquid || []);
    const fw = feeWindow(data, e);
    const feeOf = new Map(fw ? data.fees.classes.map((f) => [f.key, f]) : []);
    const feeBasis = key !== F.KEY && data.bases[F.KEY] ? data.bases[F.KEY] : null;
    const feeNet = new Map(feeBasis ? feeBasis.attribution.classes.map((c) => [c.key, c]) : []);
    const over = (c, fc) => {
      const f = fc && c ? F.figures({ r: c.r, b: c.b, bmv: c.bmv }, fc, fw.i0, fw.i1) : null;
      return f && f.n >= 12 ? f : null;
    };
    const out = { e, fw, risk: null, rows: [] };
    const i0 = Math.max(from, e - 35);
    if (e - i0 + 1 >= LEAST && R.run(t.r, i0, e) && R.run(t.b, i0, e)) {
      const src = R.sources(basis, i0, e);
      const sp = R.split(src.rows.map((x) => x.v), src.alpha);
      const years = (e - i0 + 1) / 12;
      const rows = new Map();
      src.rows.forEach((row, k) => rows.set(row.key, {
        ...sp.rows[k], kind: row.kind, dollars: sum(row.v.map((v, j) => (v / 100) * (at(t.bmv, i0 + j) || 0))) / years,
      }));
      out.risk = { i0, i1: e, te: sp.te, scaled: sp.scaled, diversification: sp.diversification, rows };
    }
    out.rows = basis.attribution.classes
      .filter((c) => c.key !== "OV" && isNum(at(c.w, e)) && c.w[e] > NOT_HELD)
      .map((c) => {
        const fc = feeOf.get(c.key);
        const fee = over(c, fc);
        return {
          key: c.key, name: c.name, family: c.family, c,
          pace: ill.has(c.key) ? "illiquid" : semi.has(c.key) ? "semi" : "listed", plus: PLUS.test(c.benchmark || ""),
          w: c.w[e], saa: at(c.saa, e), active: C.diff(c.w[e], at(c.saa, e)), value: at(c.bmv, e),
          fytd: C.diff(at(c.rFytd, e), at(c.bFytd, e)), y3: C.diff(at(c.r3y, e), at(c.b3y, e)),
          fee, feeTab: feeBasis ? over(feeNet.get(c.key), fc) : fee,
          rec: F.record(c, from, e, fee), risk: out.risk ? out.risk.rows.get(c.key) || null : null,
        };
      });
    return out;
  }

  /* ---------- Decisions ---------- */

  // A card's value a year in dollars, as a middle figure and the 10th to 90th percentile around it.
  const range = (mid, sd) => ({ mid, low: mid - Z80 * sd, high: mid + Z80 * sd });

  // Managers whose record says they trail their benchmark after fees, steadily and for at least three years. A listed
  // class can be indexed: its expected net alpha (alpha before fees shrunk towards no skill, less the fee) gives way to
  // the benchmark less an index fee. An unlisted class cannot, so its managers are weighed against an average manager
  // at the same fee, and the gain is only their shrunk shortfall before fees. A class measured against inflation or
  // cash plus a margin is left out: a gap to a target says more about its market than its managers.
  function managerCards(ev, policy) {
    const found = { listed: [], unlisted: [] };
    for (const row of ev.rows) {
      const { rec, fee } = row;
      if (row.plus || !fee || !rec || !(rec.n >= LEAST) || !rec.steady || !(rec.net < 0) || !(fee.fee >= F.CHEAP)) continue;
      if (!rec.expect || !isNum(row.value)) continue;
      const listed = row.pace === "listed";
      const x = rec.expect;
      const gain = listed ? -x.mean + rec.allowance - INDEX : -x.k * rec.gross;
      const p = x.spread > 1e-9 ? F.normal(gain / x.spread) : gain > 0 ? 1 : 0;
      if (gain > 0 && p >= SURE) found[listed ? "listed" : "unlisted"].push({ row, gain, spread: x.spread });
    }
    return [managerCard(found.listed, true, policy), managerCard(found.unlisted, false, policy)].filter(Boolean);
  }

  function managerCard(items, listed, policy) {
    if (!items.length) return null;
    const dollars = (v, row) => (v / 100) * row.value;
    items.sort((p, q) => dollars(q.gain, q.row) - dollars(p.gain, p.row));
    const mid = sum(items.map((x) => dollars(x.gain, x.row)));
    const sd = Math.sqrt(sum(items.map((x) => Math.pow(dollars(x.spread, x.row), 2))));
    const names = and(items.map((x) => x.row.name));
    const why = items.slice(0, 3).map(({ row, gain }) => [
      `${row.name}: net alpha of `, num(ppYear(row.rec.net), "behind"), ` over ${C.fmt(row.rec.years, 1)} years, below zero in `
        + "both halves, paying fees of ", num(`${C.fmt(row.fee.fee)}pp a year`), `. ${listed ? "Indexing it" : "An average manager at the same fee"}`
        + " would add an expected ", num(ppYear(gain), "ahead"), `, or ${perYear(dollars(gain, row))}.`,
    ]);
    const lead = items[0].row;
    let change;
    if (listed) {
      // The fee at which keeping the managers is as good as indexing: their shrunk alpha before fees plus the index fee.
      const fair = lead.rec.expect.k * lead.rec.gross + INDEX;
      if (fair > INDEX + 0.005) {
        change = `A fee of ${C.fmt(fair)}pp a year or less in ${lead.name}, or managers with a record of beating the benchmark after fees.`;
      } else {
        change = `Only better managers: alpha before fees in ${lead.name} is ${lead.rec.gross > 0 ? "too small to cover even an index fee"
          : "below zero"}, so no fee cut closes the gap.`;
      }
    } else change = `A peer comparison showing the managers in ${lead.name} in line with others at the same fee.`;
    const how = listed ? "now" : "commitments";
    const p = sd > 1e-9 ? F.normal(mid / sd) : 1;
    // For a listed class, the fee saved by indexing (near certain) apart from the managers' shortfall before fees.
    const fees = listed ? sum(items.map((x) => dollars(x.row.fee.fee - INDEX, x.row))) : null;
    return {
      theme: listed ? "managers" : "managers-unlisted", key: `managers-${listed ? "listed" : "unlisted"}`, tab: "fees",
      title: [listed ? `Index or replace the active managers in ${names}` : `Review the managers in ${names} before the next commitment`],
      action: listed
        ? `Move part or all of ${names} to an index, or to managers with a record of beating the benchmark after fees.`
        : `Before the next commitment to ${names}, renegotiate fees or replace the managers that trail.`,
      why, change, classes: items.map((x) => x.row.key),
      dollars: range(mid, sd), split: isNum(fees) ? { fees, alpha: mid - fees } : null, confidence: p, grade: weakest(items.map((x) => F.grade(x.row.rec.tNet))),
      feasibility: {
        score: HOW[how].score, who: who(policy, "dynamic"), how: HOW[how].word,
        constraint: listed ? "Transition costs and managers' notice periods" : "Closed-end commitments: a change applies only to new money",
      },
    };
  }

  // Listed classes whose managers trailed their benchmark after fees over the last 3 years, where indexing would more
  // likely than not add value, but whose record falls short of the bar for a change: a good stretch and a bad one, a
  // better record as a whole, or too little certainty. Managers replaced after a bad stretch often do as well
  // afterwards as those hired in their place, so the decision is a review with indexing as the alternative, and the
  // result that would lead to indexing agreed before it starts.
  function reviewCard(ev, policy, month) {
    const items = [];
    for (const row of ev.rows) {
      const { rec, fee } = row;
      if (row.plus || row.pace !== "listed" || !fee || !(fee.n >= LEAST) || !(fee.fee >= F.CHEAP) || !(fee.net < 0)) continue;
      if (!rec || !(rec.n >= LEAST) || !rec.expect || !isNum(row.value)) continue;
      const x = rec.expect;
      const gain = -x.mean + rec.allowance - INDEX;
      const p = x.spread > 1e-9 ? F.normal(gain / x.spread) : gain > 0 ? 1 : 0;
      if (gain > 0 && p >= 0.5) items.push({ row, gain, spread: x.spread });
    }
    if (!items.length) return null;
    const dollars = (v, row) => (v / 100) * row.value;
    items.sort((p, q) => dollars(q.gain, q.row) - dollars(p.gain, p.row));
    const mid = sum(items.map((x) => dollars(x.gain, x.row)));
    const sd = Math.sqrt(sum(items.map((x) => Math.pow(dollars(x.spread, x.row), 2))));
    const p = sd > 1e-9 ? F.normal(mid / sd) : 1;
    const names = and(items.map((x) => x.row.name));
    const why = items.slice(0, 3).map(({ row }) => {
      const { rec, fee } = row;
      const record = `. Over its ${C.fmt(rec.years, 1)}-year record, net alpha was `;
      const parts = [`${row.name}: net alpha of `, num(ppYear(fee.net), "behind"), ` over the ${C.fmt(fee.years, 0)} years to ${month}, `
        + "after fees of ", num(`${C.fmt(fee.fee)}pp a year`)];
      if (!rec.steady) {
        parts.push(record, num(ppYear(rec.halves[0]), toneOf(rec.halves[0])), " in the first half and ",
          num(ppYear(rec.halves[1]), toneOf(rec.halves[1])), " in the second, so one stretch could be luck.");
      } else if (rec.net >= 0) parts.push(record, num(ppYear(rec.net), toneOf(rec.net)), " a year as a whole, so the shortfall is recent.");
      else parts.push(record, num(ppYear(rec.net), "behind"), ", with too little certainty to act on alone.");
      return parts;
    });
    why.push(["Indexing would add an expected ", num(perYear(mid), "ahead"), `, with ${/^(8|11|18)/.test(share(p)) ? "an" : "a"} `, num(share(p)),
      " chance of adding value."]);
    const lead = items[0].row;
    // The fee at which keeping the managers is as good as indexing: their shrunk alpha before fees plus the index fee.
    const fair = lead.rec.expect.k * lead.rec.gross + INDEX;
    return {
      theme: "managers", key: "review", tab: "fees", title: [`Review the managers in ${names}`],
      action: `Review the managers in ${names}, with indexing as the alternative, and agree now the result over the next year `
        + "that would lead to indexing.",
      why,
      change: fair > INDEX + 0.005
        ? `A fee of ${C.fmt(fair)}pp a year or less in ${lead.name}, at which keeping the managers is as good as indexing, or a year above the benchmark after fees.`
        : `A year above the benchmark after fees: alpha before fees in ${lead.name} is too small for a fee cut to close the gap.`,
      classes: items.map((x) => x.row.key), dollars: range(mid, sd), confidence: p,
      grade: weakest(items.map((x) => F.grade(x.row.rec.tNet))),
      feasibility: {
        score: HOW.year.score, who: who(policy, "dynamic"), how: HOW.year.word,
        constraint: "Managers' notice periods and transition costs, if it leads to indexing",
      },
    };
  }

  // Active risk where the record shows skill: classes whose share of the fund's skill (shrunk information ratio)
  // beats their share of its active risk take more, and listed classes whose share trails take less, so the fund's
  // active risk stays about the same. The gain is the risk moved times the difference in information ratios. Classes
  // measured against inflation or cash plus a margin are left out, as their tracking error is mostly market risk, as
  // are the classes in `skip`, which another decision already covers.
  function riskCard(inp, ev, policy, value, skip = []) {
    if (!inp || !isNum(value)) return null;
    const fixed = new Set(["OV", ...reserveOf(policy), ...skip]);
    ev.rows.forEach((r) => r.plus && fixed.add(r.key));
    const byKey = new Map(ev.rows.map((r) => [r.key, r]));
    const steady = (k) => {
      const r = byKey.get(k);
      return !!r && !!r.rec && r.rec.n >= LEAST && r.rec.steady && r.rec.net > 0 && isNum(r.rec.tNet) && r.rec.tNet >= 2;
    };
    const listed = (k) => !!byKey.get(k) && byKey.get(k).pace === "listed";
    const all = P.budget(inp).filter((r) => isNum(r.te) && isNum(r.ir) && isNum(r.gap));
    const rows = all.filter((r) => !fixed.has(r.key));
    const take = rows.filter((r) => r.gap >= GAP && r.ir > 0 && r.te >= ROOM && steady(r.key));
    const give = rows.filter((r) => r.gap <= -GAP && listed(r.key));
    if (!take.length || !give.length) return null;
    const used = (r) => (r.w / 100) * r.te;
    const room = sum(take.map(used));
    const spare = sum(give.map(used));
    const delta = Math.min(SLICE * sum(all.map(used)), room, spare / 2);
    if (!(delta > 1e-9)) return null;
    // A shrunk information ratio is uncertain by the root of the share kept over the root of the years it covers.
    const spreadIr = (r) => Math.sqrt(F.shrink(r.years) / Math.max(r.years, 1e-9));
    const moved = [...take.map((r) => ({ r, d: (delta * used(r)) / room })), ...give.map((r) => ({ r, d: (-delta * used(r)) / spare }))];
    const gain = sum(moved.map((x) => x.d * x.r.ir));
    const sd = Math.sqrt(sum(moved.map((x) => Math.pow(x.d * spreadIr(x.r), 2))));
    const toDollars = (v) => (v / 100) * value;
    const names = (list) => and(list.map((r) => r.name));
    const ir = (list) => sum(list.map((r) => used(r) * r.ir)) / sum(list.map(used));
    const shares = (list, k) => sum(list.map((r) => r[k]));
    return {
      theme: "risk", key: "risk", tab: "portfolio",
      title: [`Move active risk from ${names(give)} to ${names(take)}`],
      action: `Let the managers in ${names(take)} take up to ${C.fmt(1 + delta / room, 1)} times their active risk, and run `
        + `${names(give)} closer to the index, so the fund's active risk stays about the same.`,
      why: [
        ["The record shows the most skill for the risk in ", names(take), ": a shrunk information ratio of ", num(C.fmt(ir(take))), " on ",
          num(share(shares(take, "share"))), " of the fund's active risk taken alone, where that skill would warrant ",
          num(share(shares(take, "fair"))), "."],
        ["In ", names(give), " it is the reverse: ", num(share(shares(give, "share"))), " of the active risk for ",
          num(share(shares(give, "fair"))), " of the skill, at a shrunk information ratio of ", num(C.fmt(ir(give))), "."],
        ["Moving ", num(`${C.fmt(delta)}pp`), " of the fund's active risk adds an expected ", num(ppYear(gain), toneOf(gain)), `, or ${perYear(toDollars(gain))}.`],
      ],
      change: `If the alpha in ${names(take)} does not grow with more risk, because of managers' capacity or because it is market `
        + `exposure rather than skill${take.some((r) => r.family === "defensive") ? ", as bond managers' alpha can be extra credit or interest rate risk" : ""}.`,
      classes: [...take, ...give].map((r) => r.key),
      dollars: range(toDollars(gain), toDollars(sd)), confidence: sd > 1e-9 ? F.normal(gain / sd) : 1,
      grade: weakest(take.map((r) => F.grade(byKey.get(r.key).rec.tNet))),
      feasibility: { score: HOW.scale.score, who: who(policy, "dynamic"), how: HOW.scale.word, constraint: "Mandate limits and the managers' capacity" },
    };
  }

  // The asset mix, from the optimiser's plan on the IRMP's assumptions, cross-checked against the record's: a tilt when
  // at least one move holds up in 70% of resamples, the suggested mix beats today's in 70% of them and it adds value.
  function tiltCard(plans, policy) {
    const main = plans.irmp || plans.record;
    const other = plans.irmp ? plans.record : null;
    if (!main || !main.odds) return null;
    const sure = main.moves.filter((m) => m.sure);
    if (!sure.length || main.odds.better < P.AGREE || !(main.gain.dollars > 0)) return null;
    const otherOf = new Map(other ? other.moves.map((m) => [m.key, m]) : []);
    const both = sure.filter((m) => !!otherOf.get(m.key) && otherOf.get(m.key).dir === m.dir);
    const better = main.odds.better;
    const grade = gradeOf(better >= 0.95 && other && both.length === sure.length ? "strong" : better >= 0.8 && both.length ? "moderate" : "weak");
    const up = sure.filter((m) => m.dir > 0).sort((p, q) => q.delta - p.delta);
    const down = sure.filter((m) => m.dir < 0).sort((p, q) => p.delta - q.delta);
    const names = (list) => and(list.map((m) => m.name));
    let title;
    if (up.length && down.length) title = `Tilt towards ${names(up)}, away from ${names(down)}`;
    else title = up.length ? `Add to ${names(up)}` : `Trim ${names(down)}`;
    const g = main.gain;
    let mix;
    if (g.beta > 0 && g.alpha > 0) mix = `Both rise: about ${share(g.beta / (g.beta + g.alpha))} of the gain is from asset class returns, the rest from managers' alpha.`;
    else if (g.beta > 0) mix = "The gain is from asset class returns; managers' expected alpha falls a little.";
    else mix = "The gain is from managers' alpha; expected asset class returns fall a little.";
    const agree = !other ? "" : both.length === sure.length ? " The record lens agrees on every move."
      : both.length ? ` The record lens agrees on ${names(both)}.` : " The record lens agrees on none of the moves.";
    const limit = (m) => {
      const room = C.fmt(Math.abs(m.dir > 0 ? m.hi - m.now : m.now - m.lo), 1);
      if (m.why === "liquidity") return `${m.name} can move only ${room}pp now, as it takes time to buy and sell`;
      if (m.why === "step") return `${m.name} moves at most ${room}pp at one review`;
      if (m.why === "reserve") return `${m.name} is held at its reserve`;
      if (m.edge) return `${m.name} is at the ${m.edge === "top" ? "top" : "bottom"} of its range`;
      return null;
    };
    const binds = sure.map(limit).filter(Boolean);
    const slowest = sure.map((m) => PACE[m.pace] || "now").sort((p, q) => HOW[p].score - HOW[q].score)[0];
    const lead = up[0] || down[0];
    const cma = policy && policy.cma;
    const j = main.lens === "irmp" && cma && Array.isArray(cma.keys) ? cma.keys.indexOf(lead.key) : -1;
    return {
      theme: "tilt", key: "tilt", tab: "portfolio", title: [title],
      action: `Within the IRMP's ranges, at today's risk: ${sure.map((m) => `${m.name} ${C.signed(m.delta, 1)}pp`).join(", ")}.`,
      why: [
        ["The suggested mix adds an expected ", num(perYear(g.dollars), "ahead"), ", or ", num(ppYear((g.geo * main.s) / 100)),
          ` of the fund. ${mix}`],
        ["It beats today's mix in ", num(share(better)), ` of ${main.draws} resamples of the record${main.horizon ? " and the assumptions" : ""}.${agree}`],
      ],
      change: j >= 0
        ? `New capital market assumptions for ${lead.name} (the IRMP assumes ${C.fmt(cma.ret[j], 1)}% a year, with volatility of `
          + `${C.fmt(cma.vol[j], 1)}%), or a record lens that stops agreeing.`
        : `A year of figures that reverses the record's case for ${lead.name}.`,
      classes: sure.map((m) => m.key),
      dollars: { mid: g.dollars, low: main.odds.dollars.low, high: main.odds.dollars.high }, confidence: better, grade,
      feasibility: {
        score: HOW[slowest].score, who: who(policy, "dynamic"), how: HOW[slowest].word,
        constraint: binds.length ? `${binds.join("; ")}.` : "None binding within the IRMP's ranges",
      },
    };
  }

  // No change to the asset mix: a valid decision when no tilt clears the bar, or one does but is worth less than
  // `material` dollars a year. When the decision rests on the IRMP's assumptions but the fund's own record of `years`
  // years alone would favour a different mix, it says so, and why the record does not decide.
  function holdCard(plans, policy, material = 0, years = null) {
    const main = plans.irmp || plans.record;
    let why;
    if (!main) why = [["The mix could not be weighed: too few asset classes have three years of record."]];
    else if (!main.moves.some((m) => m.sure)) {
      why = [["No move within the IRMP's ranges holds up in ", num(share(P.AGREE)), " of resamples, so any gain is within the noise."]];
    } else if (!(main.gain.dollars > 0)) why = [["At today's risk, no mix within the IRMP's ranges adds to today's expected return."]];
    else if (!main.odds) why = [["The suggested mix could not be tested against resamples of the record."]];
    else if (main.odds.better < P.AGREE) {
      why = [["The suggested mix beats today's in only ", num(share(main.odds.better)), " of resamples, short of the ",
        num(share(P.AGREE)), " a decision needs."]];
    } else {
      why = [["The suggested mix would add an expected ", num(perYear(main.gain.dollars)), ", less than the ", num(perYear(material)),
        " a change needs to be worth its costs."]];
    }
    const rec = plans.irmp ? plans.record : null;
    if (rec && rec.odds && isNum(rec.gain.dollars) && rec.gain.dollars > material && rec.odds.better >= P.AGREE) {
      why.push([`Judged on the fund's own record${isNum(years) ? ` of ${C.fmt(years, 1)} years` : ""} alone, a different mix would add `
        + "an expected ", num(perYear(rec.gain.dollars)), `. A few years of returns are a weak guide to the next `
        + `${main.horizon ? `${C.fmt(main.horizon, 0)} years` : "decade"}, so decisions rest on the IRMP's assumptions.`]);
    }
    const odds = main && main.odds;
    return {
      theme: "hold", key: "hold", tab: "portfolio", title: ["Hold the asset mix"],
      action: "Keep today's weights within the IRMP's ranges, and weigh them again when the next month's figures are in.",
      why, change: `A move that holds up in at least ${share(P.AGREE)} of resamples, or new capital market assumptions.`, classes: [],
      dollars: { mid: 0, low: odds ? odds.dollars.low : null, high: odds ? odds.dollars.high : null }, confidence: null,
      grade: { key: "none", word: "No change" },
      feasibility: { score: 1, who: who(policy, "dynamic"), how: "No change", constraint: null }, score: 0,
    };
  }

  // The top cards by value a year times the chance of adding it times how feasible it is, one for each theme.
  function decide(cards) {
    cards.forEach((c) => {
      if (!isNum(c.score)) c.score = Math.max(0, c.dollars.mid) * (isNum(c.confidence) ? c.confidence : 0) * c.feasibility.score;
    });
    const seen = new Set();
    const out = [];
    cards.slice().sort((p, q) => q.score - p.score).forEach((c) => {
      if (out.length < CARDS && !seen.has(c.theme)) {
        seen.add(c.theme);
        out.push(c);
      }
    });
    return out;
  }

  /* ---------- Insights ---------- */

  function returnsInsights(data, key, ev) {
    const out = [];
    const rk = ev.risk;
    if (rk) {
      const cls = ev.rows.filter((r) => r.risk && isNum(r.risk.dollars)).sort((p, q) => q.risk.dollars - p.risk.dollars);
      const best = cls[0];
      const worst = cls[cls.length - 1];
      const parts = [];
      if (best && best.risk.dollars > 0) parts.push(`Over 3 years, ${best.name} added the most alpha, `, num(perYear(best.risk.dollars), "ahead"));
      if (worst && worst !== best && worst.risk.dollars < 0) {
        parts.push(parts.length ? `, and ${worst.name} cost the most, ` : `Over 3 years, ${worst.name} cost the most alpha, `,
          num(perYear(Math.abs(worst.risk.dollars)), "behind"));
      }
      if (parts.length) {
        parts.push(".");
        out.push({ key: "drivers", tab: "returns", rank: 3, parts });
      }
      const al = rk.rows.get("allocation");
      if (al && isNum(al.dollars) && Math.abs(al.dollars) >= 1e5) {
        out.push({
          key: "allocation", tab: "returns", rank: 1,
          parts: ["Over 3 years, holding asset classes above or below their benchmark weights ", al.dollars > 0 ? "added " : "cost ",
            num(perYear(Math.abs(al.dollars)), toneOf(al.dollars)), "."],
        });
      }
    }
    const m = data.months[ev.e];
    const fy = C.fyStart(m) !== m ? C.attribution(data.bases[key], "fytd", ev.e) : null;
    if (fy) {
      const top = fy.items.filter((x) => x.kind === "selection" || x.kind === "allocation").sort((p, q) => Math.abs(q.value) - Math.abs(p.value))[0];
      if (top && Math.abs(top.value) >= 0.005) {
        out.push({
          key: "fytd", tab: "returns", rank: 2,
          parts: [`In the financial year to ${C.longMonth(m)}, the largest effect on net alpha was `,
            top.kind === "allocation" ? "allocation" : `selection in ${top.label}`, ", at ", num(pp(top.value), toneOf(top.value)),
            " of the fund's ", num(pp(fy.total), toneOf(fy.total)), "."],
        });
      }
    }
    return out;
  }

  // Fee figures are the Fees tab's, on its basis, so they tie to it whatever the franking choice.
  function feeInsights(data, key, ev) {
    const out = [];
    const w = ev.fw;
    if (!w) return out;
    const own = !data.bases[F.KEY] || key === F.KEY;
    const f = F.figures(data.bases[own ? key : F.KEY].total, data.fees.total, w.i0, w.i1);
    if (f.n >= 12 && f.perYear.fee > 1e-9) {
      const y = f.perYear;
      // Net alpha is alpha before fees less fees plus what the benchmarks already allow for fees, so the sentence
      // names the allowance when it matters.
      out.push({
        key: "cover", tab: "fees", rank: 4,
        parts: [`Over ${w.key === "3y" ? "the 3 years" : `the ${C.fmt(f.years, 1)} years`} to ${C.longMonth(data.months[w.i1])}, fees cost `,
          num(perYear(y.fee)), ` (${C.fmt(f.fee)}pp of the fund) against `, num(signedYear(y.gross), toneOf(y.gross)), " of alpha before fees",
          ...(isNum(f.cover) && f.gross > 0 ? [", ", num(`${C.fmt(f.cover, 1)} times`, f.cover >= 1 ? "ahead" : "behind"), " as much"] : []),
          `. Net alpha${own ? "" : ", without ESS franking credits,"} was `, num(signedYear(y.net), toneOf(y.net)),
          ...(Math.abs(y.allow) >= 1e5 ? [", as some benchmarks already allow ", num(perYear(y.allow)), " for fees."] : ["."])],
      });
    }
    const sure = (g) => g.key === "strong" || g.key === "moderate";
    const judged = ev.rows.filter((r) => r.feeTab && r.feeTab.verdict && sure(r.feeTab.verdict.grade));
    const lists = (rows) => ({ fee: sum(rows.map((r) => r.feeTab.perYear.fee)), gross: sum(rows.map((r) => r.feeTab.perYear.gross)) });
    const short = judged.filter((r) => r.feeTab.verdict.key === "partial" || r.feeTab.verdict.key === "none");
    if (short.length) {
      const d = lists(short);
      const plus = short.filter((r) => r.plus);
      out.push({
        key: "short", tab: "fees", rank: 3,
        parts: [`In ${and(short.map((r) => r.name))}, managers' alpha before fees fell short of their fees: `, num(signedYear(d.gross), toneOf(d.gross)),
          " before fees, for ", num(perYear(d.fee)), ` in fees.${plus.length ? ` ${and(plus.map((r) => r.name))} ${plus.length > 1 ? "are" : "is"} `
            + "measured against inflation or cash plus a margin in part, so some of the gap is the market rather than the managers." : ""}`],
      });
    }
    const earn = judged.filter((r) => r.feeTab.verdict.key === "earning");
    if (earn.length) {
      const d = lists(earn);
      out.push({
        key: "earned", tab: "fees", rank: 2,
        parts: [`Fees are paying off in ${and(earn.map((r) => r.name))}: `, num(perYear(d.gross), "ahead"), " of alpha before fees, for ",
          num(perYear(d.fee)), " in fees."],
      });
    }
    const hard = ev.rows.filter((r) => r.feeTab && r.feeTab.hard && isNum(r.feeTab.breakEven))
      .sort((p, q) => q.feeTab.breakEven - p.feeTab.breakEven);
    if (hard.length) {
      const parts = ["Fees are hard to earn back in ", and(hard.map((r) => r.name)), ": managers need an information ratio before fees of "];
      hard.forEach((r, k) => parts.push(k ? (k === hard.length - 1 ? " and " : ", ") : "", num(C.fmt(r.feeTab.breakEven))));
      parts.push(" just to cover them, and few sustain more than ", num(C.fmt(F.HARD, 1)), ".");
      out.push({ key: "hard", tab: "fees", rank: 1, parts: parts.filter((p) => p !== "") });
    }
    return out;
  }

  function riskInsights(data, key, ev) {
    const out = [];
    const rk = ev.risk;
    const months = data.months;
    if (rk && isNum(rk.te) && rk.te > 0) {
      const top = ev.rows.filter((r) => r.risk && isNum(r.risk.share)).sort((p, q) => q.risk.share - p.risk.share).slice(0, 2);
      if (top.length === 2) {
        out.push({
          key: "concentration", tab: "risk", rank: 3,
          parts: [`${and(top.map((r) => r.name))} carry `, num(share(sum(top.map((r) => r.risk.share)))),
            " of the fund's tracking error over 3 years, which is ", num(`${C.fmt(rk.te)}% a year`), "."],
        });
      }
      if (rk.scaled > rk.te) {
        out.push({
          key: "diversification", tab: "risk", rank: 1,
          parts: ["Because the sources of alpha do not move together, the fund's tracking error is ", num(`${C.fmt(rk.te)}%`),
            " a year rather than the ", num(`${C.fmt(rk.scaled)}%`), " their own risks add up to."],
        });
      }
      // As the Risk tab measures it: each class held at least a year of the window other than the overlay, net alpha
      // being its return less its own benchmark.
      const classes = data.bases[key].attribution.classes
        .filter((c) => c.key !== "OV" && c.r && c.b && R.holding(c.r, c.b, rk.i0, rk.i1).n >= R.LEAST);
      const pair = R.averagePair(R.matrix(classes.map((c) => c.r.map((v, k) => C.diff(v, at(c.b, k)))), rk.i0, rk.i1, R.LEAST).rho);
      if (pair) {
        out.push({
          key: "correlation", tab: "risk", rank: 0.5,
          parts: ["Over 3 years, two asset classes' net alphas had an average correlation of ", num(C.signed(pair.mean)),
            pair.mean < 0.2 ? ", so their managers' results largely go their own ways." : ", so their managers' results tend to rise and fall together."],
        });
      }
    }
    // Net alpha's drawdown over the 3 years, as the Risk tab shows it: the month before the window counts as a high.
    const t = data.bases[key].total;
    const i0 = ev.e - 35;
    const r = i0 >= 0 ? R.run(t.r, i0, ev.e) : null;
    const b = i0 >= 0 ? R.run(t.b, i0, ev.e) : null;
    if (r && b) {
      const dd = R.drawdown(r, b);
      if (isNum(dd.now) && dd.now <= -0.25 && isNum(dd.since)) {
        const high = i0 + dd.since >= 0 ? months[i0 + dd.since] : null;
        out.push({
          key: "drawdown", tab: "risk", rank: dd.now <= -1 ? 4 : 2,
          parts: [`Over the 3 years to ${C.longMonth(months[ev.e])}, the fund's net alpha stands `, num(`${C.magnitude(dd.now)}% below`, "behind"),
            ` ${high ? `its high at the end of ${C.longMonth(high)}` : "where it started"}.`],
        });
      }
    }
    return out;
  }

  function portfolioInsights(plans, budget, skip) {
    const out = [];
    const main = plans && (plans.irmp || plans.record);
    if (main && main.odds && isNum(main.gain.dollars)) {
      const g = main.gain.dollars;
      out.push({
        key: "mix", tab: "portfolio", rank: 3,
        parts: g > 0
          ? ["Within the IRMP's ranges and at today's risk, the suggested mix would add an expected ", num(perYear(g), "ahead"),
            ", beating today's mix in ", num(share(main.odds.better)), ` of ${main.draws} resamples.`]
          : ["Within the IRMP's ranges and at today's risk, no mix adds to today's expected return."],
      });
      if (isNum(main.liquidity.dollars) && main.liquidity.dollars >= 1e5) {
        out.push({
          key: "liquidity", tab: "portfolio", rank: 1,
          parts: ["The time unlisted assets take to buy and sell costs the best mix ", num(perYear(main.liquidity.dollars)),
            " against a free hand within the ranges."],
        });
      }
    }
    // Where active risk and skill part most, among classes measured against their markets, other than the reserve.
    if (budget && budget.length) {
      const rows = budget.filter((r) => isNum(r.gap) && !skip.has(r.key));
      const over = rows.slice().sort((p, q) => p.gap - q.gap)[0];
      const under = rows.slice().sort((p, q) => q.gap - p.gap)[0];
      if (over && under && over.gap <= -GAP && under.gap >= GAP) {
        out.push({
          key: "budget", tab: "portfolio", rank: 2,
          parts: [`${over.name}: `, num(share(over.share)), " of the fund's active risk taken alone, but ", num(share(over.fair)),
            ` of the skill on the record. ${under.name}: `, num(share(under.share)), " of it, but ", num(share(under.fair)), " of the skill."],
        });
      }
    }
    return out;
  }

  // Up to two insights from each tab, in the order the tabs tell the story: returns, fees, risk, construction.
  function pick(cands) {
    const out = [];
    TABS.forEach((tab) => {
      cands.filter((c) => c.tab === tab).sort((p, q) => q.rank - p.rank).slice(0, PER_TAB).forEach((c) => out.push(c));
    });
    return out;
  }

  /* ---------- Scorecard ---------- */

  function scorecard(ev, plans) {
    const main = plans && (plans.irmp || plans.record);
    const other = plans && plans.irmp ? plans.record : null;
    const moveOf = (p, k) => (p ? p.moves.find((m) => m.key === k) || null : null);
    return ev.rows.map((r) => {
      const m = moveOf(main, r.key);
      const o = moveOf(other, r.key);
      return {
        key: r.key, name: r.name, family: r.family, pace: r.pace, w: r.w, saa: r.saa, active: r.active, fytd: r.fytd, y3: r.y3,
        fee: r.feeTab ? r.feeTab.fee : null, verdict: r.feeTab ? r.feeTab.verdict : null,
        teShare: r.risk ? r.risk.share : null, added: r.risk ? r.risk.dollars : null,
        t: r.rec && isNum(r.rec.tNet) ? r.rec.tNet : null, grade: F.grade(r.rec ? r.rec.tNet : null), years: r.rec ? r.rec.years || null : null,
        steady: r.rec ? !!r.rec.steady : false, plus: r.plus,
        move: m ? { delta: m.delta, dir: m.dir, sure: m.sure, agree: m.agree } : null,
        both: m && o && m.dir !== 0 ? o.dir === m.dir : null,
      };
    });
  }

  /* ---------- The page ---------- */

  // Everything the front page shows at month i. `ctx.plans` holds the optimiser's plans at the last official month
  // ({ irmp, record }, either may be missing); without them the decisions leave the asset mix out and `pending` is set.
  // `ctx.input` is the optimiser's input at that month, built here when not given.
  function build(data, key, i, ctx = {}) {
    const e = officialEnd(data, i);
    const ev = evidence(data, key, e);
    const policy = data.policy || {};
    const plans = ctx.plans || null;
    const value = at(data.bases[key].total.bmv, e);
    const lens = P.lenses(data)[0];
    const inp = ctx.input !== undefined ? ctx.input : P.build(data, key, e, lens);
    const budget = inp ? P.budget(inp) : null;
    const material = isNum(value) ? (MATERIAL / 100) * value : 0;
    const from = Math.max(0, data.months.indexOf(data.attributionFrom));
    const managers = managerCards(ev, policy);
    const review = managers.some((c) => c.theme === "managers") ? null : reviewCard(ev, policy, C.longMonth(data.months[e]));
    // A class a manager decision already covers stays out of the risk decision, so no two decisions pull one class
    // two ways.
    const covered = [...managers, review].filter((c) => c && c.dollars.mid >= material).flatMap((c) => c.classes);
    const cards = [...managers, review, riskCard(inp, ev, policy, value, covered)];
    if (plans) {
      const tilt = tiltCard(plans, policy);
      cards.push(tilt && tilt.dollars.mid >= material ? tilt : holdCard(plans, policy, material, (e - from + 1) / 12));
    }
    const decisions = decide(cards.filter((c) => c && (c.theme === "hold" || c.dollars.mid >= material)));
    const skip = new Set(["OV", ...reserveOf(policy), ...ev.rows.filter((r) => r.plus).map((r) => r.key)]);
    const insights = pick([
      ...returnsInsights(data, key, ev), ...feeInsights(data, key, ev), ...riskInsights(data, key, ev),
      ...portfolioInsights(plans, budget, skip),
    ]);
    return {
      month: data.months[i], official: data.months[e], i, e, value, pending: !plans,
      kpis: kpis(data, key, i), decisions, insights, scorecard: scorecard(ev, plans), budget,
    };
  }

  return {
    LEAST, SURE, MATERIAL, INDEX, GAP, ROOM, SLICE, CARDS, PER_TAB, TABS, HOW, text, html, who, officialEnd, kpis,
    evidence, managerCards, reviewCard, riskCard, tiltCard, holdCard, decide, build,
  };
});
