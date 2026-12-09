/*
 * Managers for the FCIM + VIF dashboard's Managers tab: what each manager, and each parent manager across its funds
 * and asset classes, added to its asset class and to the whole fund; its own return against its own benchmark; its
 * risk; and its fee against the active risk it takes. Pure functions of the refresh's figures (data.managers and the
 * Net of fees 2 attribution), with no page access.
 *
 * Each manager line's monthly value added (percentage points of the total, against its asset class's benchmark) comes
 * from fcim_managers.py, and a class's lines add up to its selection in the attribution every month. Over a window,
 * each month is scaled by the total's growth from the start of the window to the month before, as the attribution
 * links (fcim_attrib.window), so the lines add up to the linked selection exactly and the bridge closes on the
 * official net alpha. Windows of a year or less are cumulative; longer ones are a year (divided by their years).
 *
 * Value added splits into skill, the line's contribution less its weight times its own benchmark, and benchmark
 * misfit, its own benchmark against its class's. Fees are the Vault's gross (501) less Net of fees 2 return, so a
 * pooled fund that takes its fee inside the unit price shows none: its fee is "not visible", not zero.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports)
    module.exports = factory(require("./fcim_calc.js"), require("./fcim_risk.js"), require("./fcim_fees.js"));
  else root.FcimManagers = factory(root.FcimCalc, root.FcimRisk, root.FcimFees);
})(typeof self !== "undefined" ? self : this, function (C, R, F) {
  "use strict";

  const { isNum, at } = C;
  const KEY = "505";
  // The windows the tab offers, and the months in each fixed one.
  const WINDOWS = ["1m", "fytd", "1y", "3y", "5y", "all"];
  const SPAN = { "1m": 1, "3m": 3, "1y": 12, "3y": 36, "5y": 60 };
  // Months before risk figures (fewer say more about luck than risk), and before a verdict on skill.
  const LEAST = R.LEAST;
  const FULL = F.FULL;
  // A fee against the active risk taken: the fee a year over tracking error is the information ratio a manager needs
  // just to pay it. A good active manager's information ratio before fees is about 0.3, so a fee of a tenth of the
  // tracking error takes a third of such a manager's alpha and leaves the fund two-thirds ("fair for the risk"); above
  // 0.15 of it, the fee takes more than half ("rich for the risk"). A fee under CHEAP a year is too small to weigh, and
  // a net return more than CHEAP above the gross one is a question for the data, not a fee.
  const FAIR = 0.1;
  const RICH = 0.15;
  const CHEAP = F.CHEAP;
  // Classes measured against a cash-plus, inflation-plus or appraisal-based benchmark: a manager's return against it
  // is mostly market exposure and smoothing, not skill, so they get no verdict on skill or on fee for risk.
  const ABSOLUTE = new Set(["IN", "PT", "HF", "PC", "IS", "PE", "OP"]);
  // Classes valued by appraisal or with lagged marks: their monthly figures understate risk.
  const SMOOTHED = new Set(["IN", "PT", "PC", "PE", "OP"]);
  // A class weight (per cent of the total) below which a month's value added to the class is left out: dividing by
  // a weight near zero means nothing.
  const THIN = 0.05;
  // The share of a manager's money whose fee the Vault shows before its fee counts.
  const SEEN = 0.5;
  const TINY = 1e-9;

  // Whether a manager's whole record says it adds value, by how many standard errors its net alpha a year sits from
  // zero: as the Fees tab grades evidence, only two or more (moderate or strong) takes a colour.
  const VERDICT = {
    absolute: { key: "absolute", word: "Not judged", tone: "", rank: 0 },
    structure: { key: "structure", word: "Not judged", tone: "", rank: 0 },
    early: { key: "early", word: "Too early", tone: "", rank: 0 },
    adding: { key: "adding", word: "Adding value", tone: "ahead", rank: 5 },
    likely: { key: "likely", word: "Likely adding", tone: "", rank: 4 },
    unclear: { key: "unclear", word: "Unclear", tone: "", rank: 3 },
    doubtful: { key: "doubtful", word: "Likely costing", tone: "", rank: 2 },
    costing: { key: "costing", word: "Costing value", tone: "behind", rank: 1 },
  };
  // A fee's band says what it costs for the risk, not whether the manager earned it (the verdict does), so none
  // takes a colour.
  const BAND = {
    hidden: { key: "hidden", word: "Fee not visible", tone: "", rank: 0 },
    short: { key: "short", word: "Too early", tone: "", rank: 0 },
    absolute: { key: "absolute", word: "Not judged", tone: "", rank: 0 },
    mixed: { key: "mixed", word: "See each class", tone: "", rank: 0 },
    negative: { key: "negative", word: "Net above gross", tone: "", rank: 0 },
    cheap: { key: "cheap", word: "Low cost", tone: "", rank: 1 },
    fair: { key: "fair", word: "Fair for the risk", tone: "", rank: 2 },
    full: { key: "full", word: "Dearer than fair", tone: "", rank: 3 },
    rich: { key: "rich", word: "Rich for the risk", tone: "", rank: 4 },
  };
  // The bridge's manager steps in order, each with the group it belongs to: external managers against their own
  // benchmarks, their benchmarks against the class's, and those in classes with absolute benchmarks against the
  // class's alone; VFMC's overlay and its own portfolios; and implementation and timing.
  const STEPS = [
    ["ext-skill", "external"],
    ["ext-fit", "external"],
    ["ext-abs", "external"],
    ["overlay", "internal"],
    ["portfolios", "internal"],
    ["structure", "structure"],
  ];
  const BRIDGE_LABEL = {
    external: "External managers",
    internal: "VFMC strategies",
    structure: "Implementation and timing",
    "ext-skill": "External managers, against their own benchmarks",
    "ext-fit": "External managers' benchmark fit",
    "ext-abs": "Unlisted and other managers, against class benchmarks",
    overlay: "VFMC overlay",
    portfolios: "VFMC portfolios",
    unsplit: "Not split by manager",
    allocation: "Asset allocation",
    vif: "VIF, before class data",
    mix: "Benchmark mix and timing",
  };
  // What implementation and timing is made of: each structure line's bucket (fcim_managers.py), in this order, with
  // what it holds. A bucket the refresh names that is not here follows them under its own name.
  const PARTS = [
    ["Futures and overlays", "Futures, swaps and other holdings named as a market exposure, held to keep a class at its weight."],
    ["Currency hedging", "Currency hedging accounts, and the hedge in trusts that hedge their currency at the unit level."],
    ["Transitions and implementation", "Transition accounts, and a holding's first month under $1m and its last month as it is wound up."],
    ["Trust costs and timing", "What VFMC's own trusts return beyond their managers, once looked through: the trusts' costs, cash and timing."],
    ["Flows and timing", "What a class returns beyond its holdings' contributions: flows and timing within the month. In a provisional month, also where the managers' daily estimates disagree with their class's."],
    ["Trusts not looked through", "Trusts the refresh does not look through to the managers inside them."],
    ["Not itemised", "Holdings the Vault's trees do not itemise."],
  ];
  const PART_ORDER = new Map(PARTS.map(([k], n) => [k, n]));
  const PART_TIP = Object.fromEntries(PARTS);
  const partOrder = (a, b) => (PART_ORDER.has(a.key) ? PART_ORDER.get(a.key) : PARTS.length) - (PART_ORDER.has(b.key) ? PART_ORDER.get(b.key) : PARTS.length) || (a.key < b.key ? -1 : 1);
  const partOf = (l) => l.bucket || "Other";

  const blank = (n) => new Array(n).fill(null);
  const plus = (arr, t, v) => {
    if (isNum(v)) arr[t] = (arr[t] || 0) + v;
  };
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  // A run of monthly returns compounded, as a yearly rate when `pa`.
  const rateOf = (x, pa) => (!x.length ? null : pa ? R.annualise(x) : (R.growth(x) - 1) * 100);
  // Geltner's correction for smoothed valuations: a series whose months echo the month before by rho has a true
  // spread of root((1 + rho) / (1 - rho)) times the one measured. Rho is held between 0 and 0.8.
  const desmooth = (rho) => {
    const p = isNum(rho) ? clamp(rho, 0, 0.8) : 0;
    return Math.sqrt((1 + p) / (1 - p));
  };
  const remember = (model, key, make) => {
    if (!model.cache.has(key)) model.cache.set(key, make());
    return model.cache.get(key);
  };

  /* ---------- The model ---------- */

  // The manager lines at full length (a slot for every month in data.months, null outside a line's months), with
  // each month's skill and misfit, and each parent's lines. Null when the refresh has no manager lines.
  function prep(data) {
    const M = data && data.managers;
    const basis = data && data.bases && data.bases[KEY];
    if (!M || !basis || !Array.isArray(M.lines) || !M.lines.length) return null;
    const months = data.months;
    const N = months.length;
    const first = months.indexOf(M.from);
    const last = months.indexOf(M.to);
    if (first < 0 || last < first) return null;
    const A = basis.attribution;
    // A part month has no fund totals or class figures in the attribution; the Managers page carries its own
    // opening value and class weights (and returns where every holding in a class has one).
    const part = M.part || {};
    const fill = (arr, get) => {
      const out = (arr || []).slice();
      Object.keys(part).forEach((m) => {
        const t = months.indexOf(m);
        const v = t >= 0 ? get(part[m]) : null;
        if (t >= 0 && isNum(v)) out[t] = v;
      });
      return out;
    };
    const total = { ...basis.total, bmv: fill(basis.total.bmv, (p) => p.bmv) };
    const classes = A.classes.map((c, order) => {
      const own = (k) => (p) => (p.classes[c.key] ? p.classes[c.key][k] : null);
      const src = { ...c, w: fill(c.w, own("w")), r: fill(c.r, own("r")), b: fill(c.b, own("b")) };
      return { key: c.key, name: c.name, family: c.family, order, src };
    });
    const byKey = new Map(classes.map((c) => [c.key, c]));
    const lines = M.lines.map((l, id) => {
      const x = {
        id, name: l.name, parent: l.parent, cls: l.cls, kind: l.kind, bucket: l.bucket || null, how: l.how,
        entities: l.entities || [], own: l.own, hedged: l.hedged, feeSeen: l.feeSeen, s: l.s,
        e: Math.min(N - 1, l.s + l.w.length - 1),
      };
      for (const k of ["w", "c", "v", "r", "b", "f"]) {
        x[k] = blank(N);
        (l[k] || []).forEach((v, j) => {
          if (l.s + j < N && isNum(v)) x[k][l.s + j] = v;
        });
      }
      // Value added against the class benchmark is skill against the line's own benchmark plus misfit, its own
      // benchmark against the class's. A month without a benchmark of its own is all skill.
      x.skill = blank(N);
      x.misfit = blank(N);
      for (let t = x.s; t <= x.e; t++) {
        const v = x.v[t] || 0;
        const skill = isNum(x.w[t]) && isNum(x.c[t]) && isNum(x.b[t]) ? x.c[t] - (x.w[t] / 100) * x.b[t] : v;
        x.skill[t] = skill;
        x.misfit[t] = v - skill;
      }
      return x;
    });
    const parents = M.parents.map((p, id) => ({ id, name: p.name, short: p.short || p.name, kind: p.kind, mapped: !!p.mapped, lines: [] }));
    lines.forEach((l) => {
      if (parents[l.parent]) parents[l.parent].lines.push(l.id);
    });
    return { months, N, first, last, lines, parents, classes, byKey, total, A, cache: new Map() };
  }

  const byOrder = (model) => (a, b) => model.byKey.get(a).order - model.byKey.get(b).order;
  const kindOf = (model, l) => (model.parents[l.parent] ? model.parents[l.parent].kind : "external");

  /* ---------- Windows ---------- */

  // The months a window covers to month `end`, within the months the manager lines reach; null when it reaches back
  // before the first. A window ending after the lines' last month is cut there (`cut`). A financial year that began
  // before the lines did is `short`.
  function windowOf(model, key, end) {
    const { months, first, last } = model;
    if (!isNum(end)) return null;
    const i1 = Math.min(end, last);
    if (!(i1 >= first)) return null;
    let i0;
    if (key === "fytd") i0 = Math.max(first, months.indexOf(C.fyStart(months[i1])));
    else if (key === "all") i0 = first;
    else if (SPAN[key]) i0 = i1 - SPAN[key] + 1;
    else return null;
    if (i0 < first) return null;
    const n = i1 - i0 + 1;
    return {
      key, i0, i1, n, years: n / 12, pa: n > 12, cut: end > last,
      short: key === "fytd" && months[i0] !== C.fyStart(months[i1]),
    };
  }

  // The months risk is measured over: the window, or the year to its end when the window is shorter.
  function riskWindow(model, w) {
    if (!w) return null;
    if (w.n >= LEAST) return { i0: w.i0, i1: w.i1, n: w.n, own: true };
    const i0 = w.i1 - LEAST + 1;
    return i0 < model.first ? null : { i0, i1: w.i1, n: LEAST, own: false };
  }

  // The total's and each class's growth from the start of a window to the month before each month in it: the
  // scales that link monthly figures as the attribution does.
  function frame(model, w) {
    return remember(model, `f${w.i0}:${w.i1}`, () => {
      const grow = (r) => {
        const g = blank(model.N);
        let run = 1;
        for (let t = w.i0; t <= w.i1; t++) {
          g[t] = run;
          run *= 1 + (at(r, t) || 0) / 100;
        }
        return g;
      };
      return { g: grow(model.total.r), cls: new Map(model.classes.map((c) => [c.key, grow(c.src.r)])), per: w.pa ? 1 / w.years : 1 };
    });
  }

  /* ---------- One manager, or a set of lines ---------- */

  // Monthly series for a set of lines (one line, a parent's lines, or a class's), at full length: the weight held,
  // value added, skill, misfit and fee (all of the total); the return and own benchmark weighted by value over the
  // lines with both; the fee as a rate on the money it is charged on, over the lines whose fee shows; and the weight
  // whose fee shows.
  function series(model, ids) {
    return remember(model, `s${ids.join(",")}`, () => {
      const N = model.N;
      const out = { ids, w: blank(N), v: blank(N), c: blank(N), skill: blank(N), misfit: blank(N), f: blank(N), r: blank(N), b: blank(N), ro: blank(N), rate: blank(N), seen: blank(N), s: N, e: -1 };
      const zero = () => new Array(N).fill(0);
      const wr = zero();
      const rw = zero();
      const bw = zero();
      const wo = zero();
      const ow = zero();
      const wf = zero();
      const fs = zero();
      const cls = new Set();
      ids.forEach((id) => {
        const l = model.lines[id];
        cls.add(l.cls);
        out.s = Math.min(out.s, l.s);
        out.e = Math.max(out.e, l.e);
        for (let t = l.s; t <= l.e; t++) {
          plus(out.v, t, l.v[t]);
          plus(out.c, t, l.c[t]);
          plus(out.skill, t, l.skill[t]);
          plus(out.misfit, t, l.misfit[t]);
          const w = l.w[t];
          if (!isNum(w)) continue;
          plus(out.w, t, w);
          if (isNum(l.r[t])) {
            wo[t] += w;
            ow[t] += w * l.r[t];
          }
          if (isNum(l.r[t]) && isNum(l.b[t])) {
            wr[t] += w;
            rw[t] += w * l.r[t];
            bw[t] += w * l.b[t];
          }
          if (isNum(l.f[t])) {
            plus(out.f, t, l.f[t]);
            if (Math.abs(l.f[t]) > TINY) {
              wf[t] += w;
              fs[t] += l.f[t];
              plus(out.seen, t, w);
            }
          }
        }
      });
      for (let t = Math.max(0, out.s); t <= out.e; t++) {
        if (Math.abs(wr[t]) > TINY) {
          out.r[t] = rw[t] / wr[t];
          out.b[t] = bw[t] / wr[t];
        }
        if (Math.abs(wo[t]) > TINY) out.ro[t] = ow[t] / wo[t];
        if (Math.abs(wf[t]) > TINY) out.rate[t] = (100 * fs[t]) / wf[t];
      }
      out.classes = [...cls].sort(byOrder(model));
      return out;
    });
  }

  // The fee a year on a set of lines over months i0 to i1: the money whose fee shows earns its return plus the fee
  // rate, compounded over the months the fee shows, less its return compounded. Visible only when the fee shows on at
  // least SEEN of the money held; `coverage` is that share.
  function feeOf(ser, i0, i1) {
    let wSum = 0;
    let seen = 0;
    const f0 = [];
    const f1 = [];
    for (let t = Math.max(i0, ser.s); t <= Math.min(i1, ser.e); t++) {
      if (!isNum(ser.w[t])) continue;
      wSum += ser.w[t];
      seen += ser.seen[t] || 0;
      if (isNum(ser.r[t]) && isNum(ser.rate[t])) {
        f0.push(ser.r[t]);
        f1.push(ser.r[t] + ser.rate[t]);
      }
    }
    const coverage = wSum > TINY ? clamp(seen / wSum, 0, 1) : null;
    const visible = isNum(coverage) && coverage >= SEEN && f0.length > 0;
    return { coverage, visible, pa: visible ? R.annualise(f1) - R.annualise(f0) : null, months: f0.length };
  }

  // Whether a fee is fair for the active risk taken: the fee over tracking error, against FAIR and RICH. Classes
  // with absolute benchmarks are not judged; a set of lines across both kinds is judged class by class.
  function band(fee, te, classes) {
    if (!fee.visible) return BAND.hidden;
    if (fee.pa < -CHEAP) return BAND.negative;
    if (fee.pa < CHEAP) return BAND.cheap;
    const absolute = classes.filter((k) => ABSOLUTE.has(k)).length;
    if (absolute === classes.length) return BAND.absolute;
    if (absolute) return BAND.mixed;
    if (!isNum(te) || te <= TINY) return BAND.short;
    const ratio = fee.pa / te;
    return ratio <= FAIR + TINY ? BAND.fair : ratio <= RICH + TINY ? BAND.full : BAND.rich;
  }

  // A set of lines over a window. Value added, skill and misfit are linked (percentage points of the total, and of
  // the class for lines in one class) and in dollars from the total's opening value each month; a window over a year
  // gives each a year (`usdSum` keeps the dollars over the whole window). The return and benchmark are the lines'
  // own, over the months they have both: a year once the window is over a year and there are a year of figures.
  // Risk and the fee a year are over the risk window, so the fee can be weighed against the tracking error.
  function figures(model, ser, w) {
    return remember(model, `g${ser.ids.join(",")}|${w.i0}:${w.i1}`, () => {
      const fr = frame(model, w);
      const { g, per } = fr;
      const T = model.total;
      const t0 = Math.max(w.i0, ser.s);
      const t1 = Math.min(w.i1, ser.e);
      let va = 0, skill = 0, misfit = 0, usd = 0, usdSkill = 0, usdMisfit = 0, feeUsd = 0, wSum = 0, n = 0, ct = 0;
      let from = null, to = null;
      const rr = [];
      const bb = [];
      const ro = [];
      for (let t = t0; t <= t1; t++) {
        const v = ser.v[t] || 0;
        va += v * g[t];
        ct += (ser.c[t] || 0) * g[t];
        skill += (ser.skill[t] || 0) * g[t];
        misfit += (ser.misfit[t] || 0) * g[t];
        const cap = at(T.bmv, t);
        if (isNum(cap)) {
          usd += (v / 100) * cap;
          usdSkill += ((ser.skill[t] || 0) / 100) * cap;
          usdMisfit += ((ser.misfit[t] || 0) / 100) * cap;
          if (isNum(ser.f[t])) feeUsd += (ser.f[t] / 100) * cap;
        }
        if (!isNum(ser.w[t])) continue;
        n++;
        if (from === null) from = t;
        to = t;
        wSum += ser.w[t];
        if (isNum(ser.ro[t])) ro.push(ser.ro[t]);
        if (isNum(ser.r[t]) && isNum(ser.b[t])) {
          rr.push(ser.r[t]);
          bb.push(ser.b[t]);
        }
      }
      // Value added to the class: each month's share of the class's weight, linked by the class's own growth. The
      // contribution to the class's return is linked the same way.
      let cva = null, cskill = null, cmisfit = null, cc = null;
      if (ser.classes.length === 1 && ser.classes[0] !== "OV") {
        const c = model.byKey.get(ser.classes[0]).src;
        const G = fr.cls.get(ser.classes[0]);
        cva = cskill = cmisfit = cc = 0;
        for (let t = t0; t <= t1; t++) {
          const wk = at(c.w, t);
          if (!isNum(wk) || Math.abs(wk) < THIN) continue;
          const k = (100 / wk) * G[t];
          cva += (ser.v[t] || 0) * k;
          cc += (ser.c[t] || 0) * k;
          cskill += (ser.skill[t] || 0) * k;
          cmisfit += (ser.misfit[t] || 0) * k;
        }
        cva *= per;
        cc *= per;
        cskill *= per;
        cmisfit *= per;
      }
      const pa = w.pa && rr.length >= LEAST;
      const r = rateOf(rr, pa);
      const b = rateOf(bb, pa);
      const rw = riskWindow(model, w);
      const risk = rw ? R.holding(ser.r, ser.b, rw.i0, rw.i1) : { n: 0, at: [] };
      const smoothed = ser.classes.some((k) => SMOOTHED.has(k));
      if (smoothed && isNum(risk.te)) {
        const rho = R.persistence(risk.at.map((t) => ser.r[t]));
        risk.smooth = { rho, volR: risk.volR * desmooth(rho), rhoA: risk.persistence, te: risk.te * desmooth(risk.persistence) };
      }
      const fee = rw ? feeOf(ser, rw.i0, rw.i1) : feeOf(ser, w.i0, w.i1);
      fee.usd = feeUsd * per;
      fee.usdSum = feeUsd;
      fee.band = band(fee, risk.te, ser.classes);
      const paid = fee.visible && fee.pa > 0;
      fee.breakEven = paid && isNum(risk.te) && risk.te > TINY ? fee.pa / risk.te : null;
      // Alpha before fees over the risk window, and how much of it the fee takes (none of nothing).
      fee.gross = fee.visible && isNum(risk.alpha) ? risk.alpha + fee.pa : null;
      fee.take = paid && isNum(fee.gross) && fee.gross > TINY ? fee.pa / fee.gross : null;
      return {
        n, months: w.n, partial: n < w.n, from, to,
        wAvg: n ? wSum / n : null, wEnd: at(ser.w, w.i1),
        va: va * per, skill: skill * per, misfit: misfit * per, usd: usd * per, usdSum: usd, cva, cskill, cmisfit,
        ct: ct * per, cc, ret: rateOf(ro, w.pa && ro.length >= LEAST),
        usdSkill: usdSkill * per, usdMisfit: usdMisfit * per,
        own: { n: rr.length, pa, r, b, rel: isNum(r) && isNum(b) ? r - b : null },
        risk, riskWin: rw, smoothed, fee,
      };
    });
  }

  function judge(absolute, n, t) {
    if (absolute) return VERDICT.absolute;
    if (n < FULL) return VERDICT.early;
    if (!isNum(t)) return VERDICT.unclear;
    if (t >= 2) return VERDICT.adding;
    if (t >= 1) return VERDICT.likely;
    if (t > -1) return VERDICT.unclear;
    if (t > -2) return VERDICT.doubtful;
    return VERDICT.costing;
  }

  // A set of lines' whole record against its own benchmark, from the first month of the manager lines to month
  // `end`, and whether it adds value. Lines in classes with absolute benchmarks are left out where there are others
  // (`part`); a set of only those is not judged. Net alpha is a year, with its standard error (tracking error over the
  // root of the years); the verdict needs FULL months. `expect` shrinks the record toward no skill
  // (FcimFees.expectNet) for the net alpha to expect a year from here; gross alpha is net plus the fee where the fee
  // shows, else net, which flatters a little. The halves say whether net alpha had the same sign in the first and
  // second half of the record. Implementation and timing is not a manager, so it is never judged (`structure`). A
  // record too short to judge still says which way it leans.
  function record(model, ids, end) {
    return remember(model, `r${ids.join(",")}|${end}`, () => {
      const judged = ids.filter((id) => !ABSOLUTE.has(model.lines[id].cls));
      const absolute = !judged.length;
      const part = judged.length > 0 && judged.length < ids.length;
      const structure = ids.every((id) => kindOf(model, model.lines[id]) === "structure");
      const verdict = (t) => (structure ? VERDICT.structure : judge(absolute, n, t));
      const ser = series(model, absolute ? ids : judged);
      const both = R.paired(ser.r, ser.b, model.first, Math.min(end, model.last));
      const n = both.x.length;
      if (n < 2) return { n, absolute, part, structure, verdict: verdict(null), grade: F.grade(null) };
      const net = R.annualise(both.x) - R.annualise(both.y);
      const te = R.sd(both.x.map((v, j) => v - both.y[j])) * R.ROOT12;
      const years = n / 12;
      const se = te / Math.sqrt(years);
      const fee = feeOf(ser, both.at[0], both.at[n - 1]);
      const gross = fee.visible ? net + fee.pa : net;
      const expect = F.expectNet(gross, se, years, fee.visible ? fee.pa : 0, 0);
      const half = Math.floor(n / 2);
      const piece = (a, z) => R.annualise(both.x.slice(a, z)) - R.annualise(both.y.slice(a, z));
      const halves = n >= 24 ? [piece(0, half), piece(half, n)] : null;
      const tNet = se > TINY ? net / se : null;
      const said = verdict(tNet);
      return {
        n, absolute, part, structure, from: both.at[0], to: both.at[n - 1], years, net, te, se, fee, gross, expect, tNet,
        ir: te > TINY ? net / te : null,
        halves,
        steady: !!halves && Math.sign(halves[0]) === Math.sign(halves[1]) && Math.sign(halves[0]) === Math.sign(net),
        verdict: said.key === "early" ? { ...said, word: `Too early, ${net >= 0 ? "ahead" : "behind"} so far` } : said,
        grade: F.grade(tNet),
      };
    });
  }

  /* ---------- The league table ---------- */

  // Whether a line holds money at some point in months i0 to i1.
  function heldIn(l, w) {
    for (let t = Math.max(w.i0, l.s); t <= Math.min(w.i1, l.e); t++) if (isNum(l.w[t])) return true;
    return false;
  }

  function node(model, w, ids, extra) {
    const ser = series(model, ids);
    return { ...extra, ids, classes: ser.classes, fig: figures(model, ser, w), rec: record(model, ids, w.i1) };
  }

  // The order rows come in: largest at the end of the window, then on average (for one no longer held).
  const size = (row) => (isNum(row.fig.wEnd) ? row.fig.wEnd : 0) * 1e3 + (row.fig.wAvg || 0);
  const bySize = (a, b) => size(b) - size(a);

  // The league table for a scope (the whole fund, or one class's key) over a window: each parent manager with lines
  // held in the window; under a parent that spans classes, a row for each class; and the lines under those. Also
  // every line as a flat list, and the scope's total.
  function table(model, w, scope = null) {
    return remember(model, `t${w.i0}:${w.i1}|${scope || ""}`, () => {
      const live = model.lines.filter((l) => (!scope || l.cls === scope) && heldIn(l, w));
      const flat = [];
      const lineRow = (l) => {
        const row = node(model, w, [l.id], {
          key: `l${l.id}`, level: "line", name: l.name, short: l.name, line: l, cls: l.cls, pkind: kindOf(model, l), parent: model.parents[l.parent],
        });
        flat.push(row);
        return row;
      };
      const byParent = new Map();
      live.forEach((l) => {
        if (!byParent.has(l.parent)) byParent.set(l.parent, []);
        byParent.get(l.parent).push(l);
      });
      const rows = [...byParent.entries()].map(([pid, ls]) => {
        const p = model.parents[pid];
        const classes = [...new Set(ls.map((l) => l.cls))].sort(byOrder(model));
        const children =
          classes.length > 1
            ? classes
                .map((k) => {
                  const mine = ls.filter((l) => l.cls === k);
                  const cn = model.byKey.get(k).name;
                  return node(model, w, mine.map((l) => l.id), {
                    key: `p${pid}:${k}`, level: "class", name: cn, short: cn, cls: k, pkind: p.kind, parent: p,
                    children: mine.map(lineRow).sort(bySize),
                  });
                })
                .sort(bySize)
            : ls.map(lineRow).sort(bySize);
        return node(model, w, ls.map((l) => l.id), {
          key: `p${pid}`, level: "parent", name: p.name, short: p.short, pkind: p.kind, parent: p,
          cls: classes.length === 1 ? classes[0] : null, children,
        });
      });
      rows.sort(bySize);
      const total = node(model, w, live.map((l) => l.id), {
        key: "all", level: "total", name: scope ? model.byKey.get(scope).name : "FCIM + VIF", cls: scope,
      });
      return { w, scope, rows, lines: flat.sort(bySize), total };
    });
  }

  // Inside one asset class over a window: each line held in it, largest first, with its weight in the class at the
  // start of the window's last month, and the class's own return, benchmark and contribution to the total, to tie
  // the lines to. Figures are over the whole window (never a year), so the lines' contributions sum to the class's
  // return; their value added sums to its excess up to the linking.
  function inside(model, w, cls) {
    return remember(model, `i${w.i0}:${w.i1}|${cls}`, () => {
      const c = model.byKey.get(cls);
      if (!c) return null;
      const tab = table(model, w, cls);
      const wk = at(c.src.w, w.i1);
      const k = w.pa ? w.years : 1;
      const run = (x, keep) => {
        const v = [];
        for (let t = w.i0; t <= w.i1; t++) if (isNum(at(x, t)) && (!keep || keep(t))) v.push(x[t]);
        return rateOf(v, false);
      };
      const rows = tab.lines.map((row) => {
        const ser = series(model, row.ids);
        const both = (t) => isNum(ser.r[t]) && isNum(ser.b[t]);
        const f = row.fig;
        const b = run(ser.b, both);
        const rb = run(ser.r, both);
        return {
          ...row,
          wCls: isNum(f.wEnd) && isNum(wk) && Math.abs(wk) >= THIN ? (100 * f.wEnd) / wk : null,
          ret: run(ser.ro),
          b, rel: isNum(rb) && isNum(b) ? rb - b : null,
          cc: isNum(f.cc) ? f.cc * k : null, cva: isNum(f.cva) ? f.cva * k : null, ct: f.ct * k, va: f.va * k,
        };
      });
      const { g } = frame(model, w);
      let ct = 0;
      for (let t = w.i0; t <= w.i1; t++) ct += (at(c.src.c, t) || 0) * g[t];
      const r = run(c.src.r);
      const b = run(c.src.b);
      const sum = (key) => rows.reduce((s, row) => s + (row[key] || 0), 0);
      return {
        w, cls, name: c.name, rows, cum: w.pa,
        sum: { wCls: sum("wCls"), cc: sum("cc"), cva: sum("cva"), ct: sum("ct"), va: sum("va") },
        own: { r, b, ex: isNum(r) && isNum(b) ? r - b : null, ct, w: wk },
      };
    });
  }

  // Each row of a table and those under it, depth first, with their depth.
  function walk(rows, depth = 0, out = []) {
    rows.forEach((row) => {
      out.push({ row, depth });
      if (row.children) walk(row.children, depth + 1, out);
    });
    return out;
  }

  // The managers in a class, or in a class within a parent: every parent row in one class, and each class row of a
  // parent across classes. The level at which a fee can be weighed against its risk.
  function inClass(tab) {
    const out = [];
    tab.rows.forEach((row) => {
      if (row.cls) out.push(row);
      else (row.children || []).forEach((c) => c.level === "class" && out.push(c));
    });
    return out;
  }

  // The rows with the largest positive and negative figures, `n` each way, by `pick`.
  function rank(rows, pick, n = 10) {
    const have = rows.filter((r) => isNum(pick(r)));
    return {
      up: have.filter((r) => pick(r) > 0).sort((a, b) => pick(b) - pick(a)).slice(0, n),
      down: have.filter((r) => pick(r) < 0).sort((a, b) => pick(a) - pick(b)).slice(0, n),
      count: have.length,
      positive: have.filter((r) => pick(r) > 0).length,
    };
  }

  // How many managers the money is really spread across: one over the sum of squared shares of the external
  // managers' weight at the end of the window.
  function breadth(rows) {
    const ws = rows.filter((r) => r.pkind === "external" && isNum(r.fig.wEnd) && r.fig.wEnd > 0).map((r) => r.fig.wEnd);
    const sum = ws.reduce((s, x) => s + x, 0);
    if (sum <= TINY) return null;
    return { count: ws.length, effective: 1 / ws.reduce((s, x) => s + (x / sum) * (x / sum), 0), weight: sum };
  }

  // Parents across more than one class, each with its class rows: the layers of a manager working across classes.
  function grid(model, tab) {
    const rows = tab.rows.filter((r) => !r.cls && r.children && r.children.length > 1);
    const classes = [...new Set(rows.flatMap((r) => r.children.map((c) => c.cls)))].sort(byOrder(model));
    return { classes, rows: rows.map((row) => ({ row, cells: new Map(row.children.map((c) => [c.cls, c])) })) };
  }

  /* ---------- Active risk ---------- */

  // How each manager's value added adds to tracking error over the risk window of a window (FcimRisk.split), by
  // parent or by line, for the whole fund or one class. For the whole fund the whole is the total's net alpha, with
  // asset allocation, VIF before class data and the rest (benchmark mix, timing and rounding) as parts of their own;
  // for a class it is the class's return less its benchmark, with what its lines leave as the rest. Every line held
  // in the risk window takes part. Also what external managers, VFMC strategies and implementation each add, how much
  // the five largest external managers take, and how many of the largest make up half (null when all of them
  // together give less).
  function riskSplit(model, w, level = "parent", scope = null) {
    const rw = riskWindow(model, w);
    if (!rw) return null;
    return remember(model, `k${rw.i0}:${rw.i1}|${level}|${scope || ""}`, () => {
      const live = model.lines.filter((l) => (!scope || l.cls === scope) && heldIn(l, rw));
      if (!live.length) return null;
      const groups = new Map();
      live.forEach((l) => {
        const p = model.parents[l.parent];
        const key = level === "line" ? `l${l.id}` : `p${l.parent}`;
        if (!groups.has(key))
          groups.set(key, { key, level, name: level === "line" ? l.name : p.name, short: level === "line" ? l.name : p.short, pkind: p.kind, parent: p, ids: [] });
        groups.get(key).ids.push(l.id);
      });
      const items = [...groups.values()];
      items.forEach((x) => (x.classes = series(model, x.ids).classes));
      const T = model.total;
      const A = model.A;
      const ts = [];
      for (let t = rw.i0; t <= rw.i1; t++) ts.push(t);
      let parts;
      let alpha;
      const extra = [];
      if (!scope) {
        alpha = ts.map((t) => (at(T.r, t) || 0) - (at(T.b, t) || 0));
        parts = items.map((x) => {
          const v = series(model, x.ids).v;
          return ts.map((t) => v[t] || 0);
        });
        extra.push({ key: "allocation", v: ts.map((t) => at(A.month.allocation, t) || 0) });
        const vif = ts.map((t) => at(A.month.vif, t) || 0);
        if (vif.some((x) => Math.abs(x) > TINY)) extra.push({ key: "vif", v: vif });
      } else {
        const c = model.byKey.get(scope).src;
        const wk = ts.map((t) => at(c.w, t));
        const ok = (k) => isNum(wk[k]) && Math.abs(wk[k]) >= THIN;
        parts = items.map((x) => {
          const v = series(model, x.ids).v;
          return ts.map((t, k) => (ok(k) ? ((v[t] || 0) * 100) / wk[k] : 0));
        });
        alpha = ts.map((t, k) => {
          if (!ok(k)) return 0;
          if (isNum(at(c.r, t)) && isNum(at(c.b, t))) return c.r[t] - c.b[t];
          return parts.reduce((s, p) => s + p[k], 0);
        });
      }
      extra.push({ key: "rest", v: alpha.map((a, k) => a - parts.reduce((s, p) => s + p[k], 0) - extra.reduce((s, x) => s + x.v[k], 0)) });
      const s = R.split([...parts, ...extra.map((x) => x.v)], alpha);
      const rows = items.map((item, k) => ({ item, ...s.rows[k] }));
      const others = extra.map((x, k) => ({ key: x.key, ...s.rows[items.length + k] }));
      const big = rows.filter((x) => x.item.pkind === "external" && x.contribution > 0).sort((a, b) => b.contribution - a.contribution);
      let half = null;
      if (s.te > TINY) {
        let run = 0;
        for (let k = 0; k < big.length; k++) {
          run += big[k].contribution;
          if (run >= s.te / 2) {
            half = k + 1;
            break;
          }
        }
      }
      const sumOf = (kind) => rows.filter((x) => x.item.pkind === kind).reduce((t, x) => t + x.contribution, 0);
      const external = sumOf("external");
      const internal = sumOf("internal");
      const structure = sumOf("structure");
      return {
        te: s.te, scaled: s.scaled, diversification: s.diversification, rows, others, win: rw,
        external, internal, structure, managers: external + internal,
        top5: s.te > TINY ? big.slice(0, 5).reduce((t, x) => t + x.contribution, 0) / s.te : null,
        half,
      };
    });
  }

  // Correlations between rows' monthly returns less their own benchmarks over the risk window, and the average
  // between different rows: low means the managers' active bets diversify each other.
  function alphaMatrix(model, w, rows) {
    const rw = riskWindow(model, w);
    if (!rw || rows.length < 2) return null;
    const list = rows.map((row) => {
      const s = series(model, row.ids);
      return s.r.map((v, t) => (isNum(v) && isNum(s.b[t]) ? v - s.b[t] : null));
    });
    const m = R.matrix(list, rw.i0, rw.i1);
    return { ...m, average: R.averagePair(m.rho), win: rw };
  }

  /* ---------- The whole fund ---------- */

  // From the managers' value added to the official net alpha over a window: external managers against their own
  // benchmarks (skill) and their benchmarks against their classes' (fit); external managers in classes with absolute
  // benchmarks, against the class's alone; VFMC's overlay and its own portfolios; and implementation and timing (each
  // linked). Then any class selection the lines leave, asset allocation, VIF before class data, and benchmark mix and
  // timing (with rounding), from the attribution and linked the same way. The last step closes on the official
  // figure: rounding for a month, compounding for the financial year and year (where the attribution closes the same
  // way); over longer windows each step is a year and the last also turns their sum into the official rate a year.
  // Each manager step has its dollars; a step with no line held in the window is left out. `groups` adds the steps
  // up to external managers, VFMC strategies and implementation; implementation and timing also carries its parts
  // (`parts`, PARTS), which add up to it.
  function bridge(model, w) {
    return remember(model, `b${w.i0}:${w.i1}`, () => {
      const { g, per } = frame(model, w);
      const T = model.total;
      const A = model.A;
      const steps = new Map(STEPS.map(([key, group]) => [key, { key, group, value: 0, usdSum: 0, held: false }]));
      // Implementation and timing's parts, by bucket.
      const parts = new Map();
      const add = (key, t, v, to = steps.get(key)) => {
        const s = to;
        s.value += v * g[t];
        const cap = at(T.bmv, t);
        if (isNum(cap)) s.usdSum += (v / 100) * cap;
      };
      model.lines.forEach((l) => {
        const k = kindOf(model, l);
        const split = k === "external" && !ABSOLUTE.has(l.cls);
        const key = k === "structure" ? "structure" : k === "internal" ? (l.cls === "OV" ? "overlay" : "portfolios") : split ? "ext-skill" : "ext-abs";
        let part = null;
        if (k === "structure") {
          const pk = partOf(l);
          if (!parts.has(pk)) parts.set(pk, { key: pk, value: 0, usdSum: 0, held: false });
          part = parts.get(pk);
        }
        if (heldIn(l, w)) {
          steps.get(key).held = true;
          if (split) steps.get("ext-fit").held = true;
          if (part) part.held = true;
        }
        for (let t = Math.max(w.i0, l.s); t <= Math.min(w.i1, l.e); t++) {
          if (split) {
            add("ext-skill", t, l.skill[t] || 0);
            add("ext-fit", t, l.misfit[t] || 0);
          } else add(key, t, l.v[t] || 0);
          if (part) add(null, t, l.v[t] || 0, part);
        }
      });
      const structureParts = [...parts.values()]
        .filter((s) => s.held || Math.abs(s.value) > TINY)
        .map((s) => ({ key: s.key, label: s.key, tip: PART_TIP[s.key] || "", value: s.value * per, usd: s.usdSum * per, usdSum: s.usdSum }))
        .sort(partOrder);
      let selection = 0, allocation = 0, vif = 0, mix = 0, compounding = 0, gB = 1;
      const rr = [];
      const bb = [];
      for (let t = w.i0; t <= w.i1; t++) {
        selection += (at(A.month.selection, t) || 0) * g[t];
        allocation += (at(A.month.allocation, t) || 0) * g[t];
        vif += (at(A.month.vif, t) || 0) * g[t];
        mix += ((at(A.month.mix, t) || 0) + (at(A.month.rounding, t) || 0)) * g[t];
        compounding += (at(T.b, t) || 0) * (g[t] - gB);
        gB *= 1 + (at(T.b, t) || 0) / 100;
        rr.push(at(T.r, t) || 0);
        bb.push(at(T.b, t) || 0);
      }
      const i1 = w.i1;
      // A window with a part month has no fund totals for it, so no official net alpha: the bridge stops at the
      // managers.
      let open = false;
      for (let t = w.i0; t <= w.i1; t++) if (!isNum(at(T.r, t)) || !isNum(at(T.b, t))) open = true;
      const official = (rk, bk) => (isNum(at(T[rk], i1)) && isNum(at(T[bk], i1)) ? T[rk][i1] - T[bk][i1] : null);
      let total = null;
      if (w.key === "1m") total = official("r", "b");
      else if (w.key === "fytd" && !w.short) total = official("rFytd", "bFytd");
      else if (w.key === "1y") total = official("r1y", "b1y");
      else if (w.key === "3y") total = official("r3y", "b3y");
      if (!isNum(total) && !open) total = rateOf(rr, w.pa) - rateOf(bb, w.pa);
      if (open) total = null;
      const groups = {};
      ["external", "internal", "structure"].forEach((k) => (groups[k] = { key: k, label: BRIDGE_LABEL[k], value: 0, usd: 0, usdSum: 0 }));
      steps.forEach((s) => {
        const G = groups[s.group];
        G.value += s.value * per;
        G.usd += s.usdSum * per;
        G.usdSum += s.usdSum;
      });
      groups.structure.parts = structureParts;
      const managed = [...steps.values()].reduce((t, s) => t + s.value, 0);
      const items = [...steps.values()]
        .filter((s) => s.held || Math.abs(s.value) > TINY)
        .map((s) => ({ key: s.key, group: s.group, value: s.value * per, usd: s.usdSum * per, usdSum: s.usdSum, ...(s.key === "structure" ? { parts: structureParts } : {}) }));
      if (open) {
        items.forEach((x) => {
          x.label = BRIDGE_LABEL[x.key];
          x.kind = x.key;
        });
        return { rows: C.waterfall(items, managed * per), items, groups, total: null, open: true, managed: managed * per, selection: null, w };
      }
      const unsplit = selection - managed;
      const apart = Math.abs(unsplit * per) >= 0.005;
      if (apart) items.push({ key: "unsplit", value: unsplit * per });
      items.push({ key: "allocation", value: allocation * per });
      if (Math.abs(vif) > TINY) items.push({ key: "vif", value: vif * per });
      items.push({ key: "mix", value: (mix + (apart ? 0 : unsplit)) * per });
      const sum = items.reduce((s, x) => s + x.value, 0);
      items.push({ key: "rest", value: total - sum, compounding: compounding * per });
      items.forEach((x) => {
        x.label = x.key === "rest" ? (w.key === "1m" ? "Rounding" : w.pa ? "Compounding and annualising" : "Compounding") : BRIDGE_LABEL[x.key];
        x.kind = x.key;
      });
      return { rows: C.waterfall(items, total), items, groups, total, selection: selection * per, w };
    });
  }

  // A class's own return less its benchmark over a window, each compounded over the months with both (a year when
  // the window is over a year and there is a year of figures).
  function classAlpha(c, w) {
    const both = R.paired(c.r || [], c.b || [], w.i0, w.i1);
    if (!both.x.length) return null;
    const pa = w.pa && both.x.length >= LEAST;
    return rateOf(both.x, pa) - rateOf(both.y, pa);
  }

  // What the lines in each asset class added over a window, split into external managers, VFMC strategies and
  // implementation, each with its figures (value added to the fund and to the class, dollars, skill and misfit), and
  // the class's own alpha; implementation and timing also by its parts (`structureParts`). Classes with no lines held in the window are left out. `held` counts the window's months
  // the class held money and `big` those it held at least THIN of the fund: a class that is mostly too small is
  // `thin`, and its value added to the class is too noisy to split; one held only part of the window is `part`.
  function byClass(model, w) {
    return remember(model, `c${w.i0}:${w.i1}`, () =>
      model.classes
        .map((c) => {
          const ls = model.lines.filter((l) => l.cls === c.key && heldIn(l, w));
          if (!ls.length) return null;
          const part = (pick) => {
            const ids = ls.filter(pick).map((l) => l.id);
            return ids.length ? figures(model, series(model, ids), w) : null;
          };
          let held = 0;
          let big = 0;
          for (let t = w.i0; t <= w.i1; t++) {
            const wk = at(c.src.w, t);
            if (!isNum(wk)) continue;
            if (Math.abs(wk) > TINY) held++;
            if (Math.abs(wk) >= THIN) big++;
          }
          return {
            key: c.key, name: c.name, family: c.family,
            managers: new Set(ls.filter((l) => kindOf(model, l) === "external").map((l) => l.parent)).size,
            all: part(() => true),
            external: part((l) => kindOf(model, l) === "external"),
            internal: part((l) => kindOf(model, l) === "internal"),
            structure: part((l) => kindOf(model, l) === "structure"),
            // Implementation and timing within the class, by its parts.
            structureParts: [...new Set(ls.filter((l) => kindOf(model, l) === "structure").map(partOf))]
              .map((pk) => {
                const fig = part((l) => kindOf(model, l) === "structure" && partOf(l) === pk);
                return { key: pk, label: pk, tip: PART_TIP[pk] || "", cva: fig.cva, va: fig.va, usd: fig.usd };
              })
              .sort(partOrder),
            alpha: classAlpha(c.src, w),
            absolute: ABSOLUTE.has(c.key),
            held, big, n: w.n, thin: big * 2 < w.n, part: held < w.n,
          };
        })
        .filter(Boolean)
    );
  }

  // How many external managers beat their own benchmarks after fees over a window: each external parent in a table,
  // over its lines in classes with relative benchmarks, that has a return against its own benchmark over the
  // window's months or a year, whichever is fewer (`need`). Also the share of their money, by average weight, with
  // the managers that beat, and how many external managers run only money with absolute benchmarks, so are not
  // counted.
  function scorecard(model, tab) {
    const w = tab.w;
    const need = Math.min(w.n, LEAST);
    let count = 0, beat = 0, wAll = 0, wBeat = 0, absolute = 0;
    tab.rows.forEach((row) => {
      if (row.pkind !== "external") return;
      const ids = row.ids.filter((id) => !ABSOLUTE.has(model.lines[id].cls));
      if (!ids.length) {
        absolute++;
        return;
      }
      const fig = ids.length === row.ids.length ? row.fig : figures(model, series(model, ids), w);
      if (!fig.own || !isNum(fig.own.rel) || fig.own.n < need) return;
      count++;
      wAll += fig.wAvg || 0;
      if (fig.own.rel > 0) {
        beat++;
        wBeat += fig.wAvg || 0;
      }
    });
    return { count, beat, share: wAll > TINY ? wBeat / wAll : null, absolute, need };
  }

  // Dollars of value added summed from the start of a window, by month (zero the month before it starts): external
  // managers, VFMC strategies and implementation, for the whole fund or one class.
  function paths(model, w, scope = null) {
    const N = model.N;
    const out = { external: blank(N), internal: blank(N), structure: blank(N) };
    const run = { external: 0, internal: 0, structure: 0 };
    const lines = model.lines.filter((l) => !scope || l.cls === scope);
    if (w.i0 > 0) Object.keys(out).forEach((k) => (out[k][w.i0 - 1] = 0));
    for (let t = w.i0; t <= w.i1; t++) {
      const cap = at(model.total.bmv, t);
      if (isNum(cap))
        lines.forEach((l) => {
          if (t >= l.s && t <= l.e && isNum(l.v[t])) run[kindOf(model, l)] += (l.v[t] / 100) * cap;
        });
      Object.keys(out).forEach((k) => (out[k][t] = run[k]));
    }
    return out;
  }

  // A set of lines' story over a window, by month: dollars of value added summed from the start (zero the month
  // before), weight held, its return less its own benchmark over the 12 months to each month, and how far its
  // return relative to its benchmark is below its best since the start of the window.
  function story(model, w, ids) {
    const ser = series(model, ids);
    const N = model.N;
    const cum = blank(N);
    const wt = blank(N);
    if (w.i0 > 0) cum[w.i0 - 1] = 0;
    let run = 0;
    for (let t = w.i0; t <= w.i1; t++) {
      const cap = at(model.total.bmv, t);
      if (isNum(cap)) run += ((ser.v[t] || 0) / 100) * cap;
      cum[t] = run;
      wt[t] = ser.w[t];
    }
    const m = R.measures(ser.r, ser.b, 12);
    const roll = m.rp.map((v, t) => (isNum(v) && isNum(m.bp[t]) && t >= w.i0 && t <= w.i1 ? v - m.bp[t] : null));
    const both = R.paired(ser.r, ser.b, w.i0, w.i1);
    const dd = blank(N);
    if (both.x.length) R.drawdown(both.x, both.y).path.forEach((v, k) => (dd[both.at[k]] = v));
    return { cum, w: wt, roll, dd };
  }

  // A set of lines' figures over every window the tab offers, to month `end`; null for a window that reaches back
  // before the manager lines.
  function timeframes(model, ids, end) {
    const ser = series(model, ids);
    const out = {};
    WINDOWS.forEach((k) => {
      const w = windowOf(model, k, end);
      out[k] = w ? { w, fig: figures(model, ser, w) } : null;
    });
    return out;
  }

  // A set of lines' return after fees against its own benchmark (alpha), tracking error and information ratio over the
  // last 3 months, year and 3 years to month `end`, as the league table gives them for those windows: alpha over the
  // months it has both figures, a year once there are more than 12; tracking error a year, over the window once there
  // are a year of months, and over 3 months only from all three. Null for a window before the lines or with none.
  const ACTIVE = ["3m", "1y", "3y"];
  function active(model, ids, end) {
    const out = {};
    ACTIVE.forEach((k) => {
      const w = ids.length ? windowOf(model, k, end) : null;
      if (!w) return (out[k] = null);
      const ser = series(model, ids);
      const fig = figures(model, ser, w);
      let te = isNum(fig.risk.te) ? fig.risk.te : null;
      let ir = isNum(fig.risk.ir) ? fig.risk.ir : null;
      if (w.n < LEAST) {
        const both = R.paired(ser.r, ser.b, w.i0, w.i1);
        te = both.x.length === w.n && w.n >= 3 ? R.sd(both.x.map((v, j) => v - both.y[j])) * R.ROOT12 : null;
        ir = null;
      }
      const smooth = fig.risk.smooth && w.n >= LEAST ? fig.risk.smooth.te : null;
      out[k] = { w, n: fig.own.n, held: fig.n, alpha: fig.own.rel, pa: fig.own.pa, te, ir, smooth, smoothed: fig.smoothed, partial: fig.own.n < w.n };
    });
    return out;
  }

  return {
    KEY, WINDOWS, ACTIVE, LEAST, FULL, FAIR, RICH, CHEAP, SEEN, THIN, ABSOLUTE, SMOOTHED, VERDICT, BAND, BRIDGE_LABEL, STEPS, PARTS,
    desmooth, prep, windowOf, riskWindow, series, feeOf, band, figures, judge, record, heldIn, table, inside, walk, inClass,
    rank, breadth, grid, riskSplit, alphaMatrix, bridge, classAlpha, byClass, scorecard, paths, story, timeframes, active,
  };
});
