/*
 * Fees and value for money for the FCIM + VIF dashboard's Fees tab. Pure functions of the refresh's monthly figures
 * in per cent, with no page access: returns and benchmarks net of fees (Net of fees 2), each month's fee (gross of
 * fees return less net) and benchmark fee allowance (gross benchmark less net), and opening values.
 *
 * Over a window, the gross return compounds each month's net return plus its fee, and the gross benchmark each
 * month's net benchmark plus its allowance, so that each a year, net alpha = gross alpha - fee + allowance exactly.
 * Evidence is weighed as the Risk tab measures risk: tracking error is the spread of monthly net alpha times the root
 * of 12, and a yearly figure's standard error is tracking error over the root of the years it covers.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./fcim_calc.js"), require("./fcim_risk.js"));
  else root.FcimFees = factory(root.FcimCalc, root.FcimRisk);
})(typeof self !== "undefined" ? self : this, function (C, R) {
  "use strict";

  const { isNum } = C;
  // The basis fees are measured on: Net of fees 2, without ESS franking credits, as fees are charged on that basis.
  const KEY = "505";
  // Months of figures before a verdict: fewer say more about luck than skill.
  const FULL = 36;
  // Percentage points a year: a fee below this is too small to weigh against alpha.
  const CHEAP = 0.05;
  // The information ratio a manager needs just to cover the fee; above this the fee is hard to earn back.
  const HARD = 0.5;
  // Standard errors from zero that make evidence strong, moderate or weak.
  const GRADES = [[3, "strong", "Strong"], [2, "moderate", "Moderate"], [1, "weak", "Weak"]];
  // The spread of managers' true information ratios: a prior centred on no skill, so a short record moves it little.
  const PRIOR_IR = 0.3;
  const TINY = 1e-9;
  const WINDOWS = ["fytd", "1y", "3y", "all"];

  const at = C.at;
  const sumOver = (list, f) => list.reduce((s, k) => s + f(k), 0);

  // The standard normal distribution function (Abramowitz and Stegun 7.1.26, to within 1.5e-7).
  function normal(z) {
    const x = Math.abs(z) / Math.SQRT2;
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
  }

  // The months a window covers when it ends at month i, within the fee history that starts at month `from`: the
  // financial year to date (from July, or from `from` if later), the last 12 or 36 months, or every month from `from`.
  // Null when the window reaches back before the fee history.
  function windowOf(key, months, i, from) {
    if (!(i >= from) || i >= months.length) return null;
    const fy = months.indexOf(C.fyStart(months[i]));
    let i0;
    if (key === "fytd") i0 = Math.max(from, fy);
    else if (key === "1y") i0 = i - 11;
    else if (key === "3y") i0 = i - 35;
    else if (key === "all") i0 = from;
    else return null;
    if (i0 < from) return null;
    return { key, i0, i1: i, n: i - i0 + 1, short: key === "fytd" && i0 > fy };
  }

  function grade(t) {
    if (!isNum(t)) return { key: "none", word: "None" };
    const a = Math.abs(t);
    for (const [cut, key, word] of GRADES) if (a >= cut) return { key, word };
    return { key: "none", word: "Not yet" };
  }

  // Whether an asset class's managers earned their fee, judged on gross alpha (before fees) against the fee. Evidence
  // is how many standard errors gross alpha sits from the fee; only moderate or strong evidence takes a colour.
  function verdict(x) {
    if (!x || !(x.n >= FULL)) return { key: "early", word: "Too early to tell", tone: "", grade: grade(null) };
    if (!(x.fee >= CHEAP)) return { key: "cheap", word: "Low cost", tone: "", grade: grade(null) };
    const g = grade(x.tFee);
    const sure = g.key === "strong" || g.key === "moderate";
    if (x.gross >= x.fee) return { key: "earning", word: "Earning its fee", tone: sure ? "ahead" : "", grade: g };
    if (x.gross > 0) return { key: "partial", word: "Alpha below its fee", tone: sure ? "behind" : "", grade: g };
    return { key: "none", word: "No alpha before fees", tone: sure ? "behind" : "", grade: g };
  }

  // An asset class's (or the total's) fees and alpha over the months from i0 to i1 that have a return, a benchmark
  // and a fee. `x` holds the net figures { r, b, bmv }; `f` the fee figures { fee, allow, dollars }, each by month.
  // Everything is a year: returns and alphas in per cent, dollars both in all and a year.
  function figures(x, f, i0, i1) {
    const months = [];
    for (let k = Math.max(0, i0); k <= i1; k++) if (isNum(at(x.r, k)) && isNum(at(x.b, k)) && isNum(at(f.fee, k))) months.push(k);
    const n = months.length;
    if (n < 2) return { n, at: months };
    const allow = (k) => at(f.allow, k) || 0;
    const bmv = (k) => at(x.bmv, k) || 0;
    const rN = R.annualise(months.map((k) => x.r[k]));
    const bN = R.annualise(months.map((k) => x.b[k]));
    const rG = R.annualise(months.map((k) => x.r[k] + f.fee[k]));
    const bG = R.annualise(months.map((k) => x.b[k] + allow(k)));
    const te = R.sd(months.map((k) => x.r[k] - x.b[k])) * R.ROOT12;
    const years = n / 12;
    const se = te / Math.sqrt(years);
    const net = rN - bN;
    const gross = rG - bG;
    const fee = rG - rN;
    const allowance = bG - bN;
    const feeD = sumOver(months, (k) => (isNum(at(f.dollars, k)) ? f.dollars[k] : (f.fee[k] / 100) * bmv(k)));
    const netD = sumOver(months, (k) => ((x.r[k] - x.b[k]) / 100) * bmv(k));
    const allowD = sumOver(months, (k) => (allow(k) / 100) * bmv(k));
    const dollars = { fee: feeD, net: netD, allow: allowD, gross: netD + feeD - allowD };
    const perYear = {};
    Object.keys(dollars).forEach((k) => (perYear[k] = dollars[k] / years));
    const ir = te > TINY ? gross / te : null;
    const out = {
      n, at: months, years, rN, bN, rG, bG, net, gross, fee, allowance, te, se, dollars, perYear,
      bmv: R.mean(months.map(bmv)),
      t: se > TINY ? gross / se : null,
      tFee: se > TINY ? (gross - fee) / se : null,
      cover: fee > TINY ? gross / fee : null,
      breakEven: te > TINY ? fee / te : null,
      ir,
      prove: isNum(ir) && ir > TINY ? Math.pow(2 / ir, 2) : null,
    };
    out.hard = isNum(out.breakEven) && out.breakEven > HARD && fee >= CHEAP;
    out.verdict = verdict(out);
    return out;
  }

  // The share of a record's alpha to expect again, given a prior centred on no skill: q / (q + 1), q = IR^2 * years.
  const shrink = (years, prior = PRIOR_IR) => {
    const q = prior * prior * Math.max(0, years);
    return q / (q + 1);
  };

  // Net alpha to expect a year from here, from gross alpha `gross` with standard error `se` over `years`, after a
  // fee and allowance: the posterior mean and spread, and how likely the true figure is above zero.
  function expectNet(gross, se, years, fee, allowance = 0) {
    if (![gross, se, years, fee].every(isNum)) return null;
    const k = shrink(years);
    const mean = k * gross - fee + allowance;
    const spread = Math.sqrt(k) * se;
    return { k, mean, spread, above: spread > TINY ? normal(mean / spread) : mean > 0 ? 1 : 0 };
  }

  // A class's whole record of net alpha from month i0 to i1, with the fee and allowance a year measured over the
  // fee window (`fw`, from figures()) taken to apply throughout, so gross alpha = net alpha + fee - allowance. The
  // halves say whether net alpha had the same sign in the first and second half of the record.
  function record(x, i0, i1, fw) {
    const both = R.paired(x.r || [], x.b || [], i0, i1);
    const n = both.x.length;
    if (n < 2) return { n };
    const net = R.annualise(both.x) - R.annualise(both.y);
    const te = R.sd(both.x.map((v, j) => v - both.y[j])) * R.ROOT12;
    const years = n / 12;
    const se = te / Math.sqrt(years);
    const fee = fw && isNum(fw.fee) ? fw.fee : null;
    const allowance = fw && isNum(fw.allowance) ? fw.allowance : 0;
    const gross = isNum(fee) ? net + fee - allowance : null;
    const half = Math.floor(n / 2);
    const part = (a, z) => R.annualise(both.x.slice(a, z)) - R.annualise(both.y.slice(a, z));
    const halves = n >= 24 ? [part(0, half), part(half, n)] : null;
    return {
      n, from: both.at[0], to: both.at[n - 1], years, net, te, se, gross, fee, allowance,
      tNet: se > TINY ? net / se : null,
      t: se > TINY && isNum(gross) ? gross / se : null,
      halves,
      steady: !!halves && Math.sign(halves[0]) === Math.sign(halves[1]) && Math.sign(halves[0]) === Math.sign(net),
      expect: isNum(gross) ? expectNet(gross, se, years, fee, allowance) : null,
    };
  }

  // Every asset class with fee figures, and the total, over a window: the class's fee figures joined to its net
  // figures in the attribution by key. Classes without enough months are kept, with their count, so the page can
  // list them as too short.
  function table(basis, fees, w) {
    const net = new Map(basis.attribution.classes.map((c) => [c.key, c]));
    const rows = fees.classes
      .filter((fc) => net.has(fc.key))
      .map((fc) => {
        const c = net.get(fc.key);
        return { key: fc.key, name: fc.name, family: fc.family, fig: figures({ r: c.r, b: c.b, bmv: c.bmv }, fc, w.i0, w.i1) };
      });
    const total = figures({ r: basis.total.r, b: basis.total.b, bmv: basis.total.bmv }, fees.total, w.i0, w.i1);
    const feeSum = rows.reduce((s, r) => s + (r.fig.n >= 2 ? r.fig.dollars.fee : 0), 0);
    rows.forEach((r) => (r.share = r.fig.n >= 2 && Math.abs(feeSum) > TINY ? r.fig.dollars.fee / feeSum : null));
    return { rows, total, feeSum };
  }

  // Running sums from the start of a window of fee dollars, net value added and gross value added, by month: null
  // outside the window, zero the month before it starts so each line begins at zero. A month without figures adds nothing.
  function cumulative(x, f, i0, i1, length) {
    const blank = () => new Array(length).fill(null);
    const out = { fee: blank(), net: blank(), gross: blank() };
    let fee = 0;
    let net = 0;
    let allow = 0;
    if (i0 - 1 >= 0) ["fee", "net", "gross"].forEach((k) => (out[k][i0 - 1] = 0));
    for (let k = i0; k <= Math.min(i1, length - 1); k++) {
      const bmv = at(x.bmv, k);
      if (isNum(at(x.r, k)) && isNum(at(x.b, k)) && isNum(at(f.fee, k)) && isNum(bmv)) {
        fee += isNum(at(f.dollars, k)) ? f.dollars[k] : (f.fee[k] / 100) * bmv;
        net += ((x.r[k] - x.b[k]) / 100) * bmv;
        allow += ((at(f.allow, k) || 0) / 100) * bmv;
      }
      out.fee[k] = fee;
      out.net[k] = net;
      out.gross[k] = net + fee - allow;
    }
    return out;
  }

  // The total's net alpha a year built up from alpha before fees: less fees, plus the benchmark's fee allowance.
  function waterfall(x) {
    return C.waterfall(
      [
        { key: "gross", label: "Alpha before fees", kind: "gross", value: x.gross },
        { key: "fee", label: "Fees", kind: "fee", value: -x.fee },
        { key: "allow", label: "Benchmark fee allowance", kind: "allow", value: x.allowance },
      ],
      x.net
    );
  }

  return {
    KEY, FULL, CHEAP, HARD, PRIOR_IR, WINDOWS, normal, windowOf, grade, verdict, figures, shrink, expectNet, record, table,
    cumulative, waterfall,
  };
});
