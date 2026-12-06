/*
 * Ex-post risk for the FCIM + VIF dashboard's Risk tab: tracking error, volatility, ratios, drawdowns,
 * correlations, and how each source of net alpha adds to tracking error. Pure functions of monthly figures in
 * per cent (net alpha in percentage points), with no page access. Nulls mark months without figures.
 *
 * Tracking error and volatility follow the Vault's method (fcim_risk.py checks it against the Vault's own
 * figures): the sample standard deviation of monthly net alpha (or return) times the root of 12, and the
 * information ratio is annualised return less annualised benchmark over tracking error.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./fcim_calc.js"));
  else root.FcimRisk = factory(root.FcimCalc);
})(typeof self !== "undefined" ? self : this, function (C) {
  "use strict";

  const { isNum } = C;
  const ROOT12 = Math.sqrt(12);
  // The fewest months for an asset class's own figures or a correlation: fewer say more about luck than risk.
  const LEAST = 12;
  const TINY = 1e-9;
  // The windows the page offers, in months; null runs from the first month with figures.
  const WINDOWS = { "1y": 12, "3y": 36, "5y": 60, all: null };

  const sum = (x) => x.reduce((s, v) => s + v, 0);
  const mean = (x) => (x.length ? sum(x) / x.length : null);

  // Sample covariance (n - 1), as the Vault uses.
  function cov(x, y) {
    const n = x.length;
    if (n < 2) return null;
    const mx = mean(x);
    const my = mean(y);
    let s = 0;
    for (let k = 0; k < n; k++) s += (x[k] - mx) * (y[k] - my);
    return s / (n - 1);
  }
  const sd = (x) => (x.length < 2 ? null : Math.sqrt(Math.max(0, cov(x, x))));
  function corr(x, y) {
    const sx = sd(x);
    const sy = sd(y);
    if (!isNum(sx) || !isNum(sy) || sx < TINY || sy < TINY) return null;
    return Math.max(-1, Math.min(1, cov(x, y) / (sx * sy)));
  }

  const growth = (x) => x.reduce((g, v) => g * (1 + v / 100), 1);
  // A run of monthly returns as a yearly rate: compounded, then taken to the power of 12 over its length.
  const annualise = (x) => (x.length ? (Math.pow(growth(x), 12 / x.length) - 1) * 100 : null);
  const less = (r, b) => r.map((v, k) => v - b[k]);

  // The figures for months i0 to i1, or null if any is missing.
  function run(v, i0, i1) {
    if (i0 < 0 || i1 >= v.length || i1 < i0) return null;
    const out = [];
    for (let i = i0; i <= i1; i++) {
      if (!isNum(v[i])) return null;
      out.push(v[i]);
    }
    return out;
  }

  // The months from i0 to i1 that have both figures, as matching lists, and which months they are.
  function paired(x, y, i0, i1) {
    const out = { x: [], y: [], at: [] };
    for (let i = Math.max(0, i0); i <= Math.min(i1, x.length - 1, y.length - 1); i++) {
      if (!isNum(x[i]) || !isNum(y[i])) continue;
      out.x.push(x[i]);
      out.y.push(y[i]);
      out.at.push(i);
    }
    return out;
  }

  // The months a window covers when it ends at month i: the last n months, or every month from `first` for the
  // window with no length. Null if the window reaches back before `first`.
  function windowOf(key, i, first = 0) {
    const n = WINDOWS[key];
    if (n === undefined || i < first) return null;
    if (n === null) return { i0: first, i1: i, n: i - first + 1 };
    return i - n + 1 < first ? null : { i0: i - n + 1, i1: i, n };
  }

  // Tracking error and volatility (per cent) and the information ratio over the n months to each month, where
  // every month in the window has its figures; also the annualised return and benchmark. Mirrors
  // fcim_risk.measures, which the data test ties this to.
  function measures(r, b, n) {
    const blank = () => new Array(r.length).fill(null);
    const out = { te: blank(), vol: blank(), ir: blank(), rp: blank(), bp: blank() };
    for (let i = n - 1; i < r.length; i++) {
      const rr = run(r, i - n + 1, i);
      if (!rr) continue;
      out.vol[i] = sd(rr) * ROOT12;
      const bb = run(b, i - n + 1, i);
      if (!bb) continue;
      const te = sd(less(rr, bb)) * ROOT12;
      out.te[i] = te;
      out.rp[i] = annualise(rr);
      out.bp[i] = annualise(bb);
      if (te > 0) out.ir[i] = (out.rp[i] - out.bp[i]) / te;
    }
    return out;
  }

  // Tracking error, volatility and information ratio over 1, 3 and 5 years to each month (te1, vol3, ir5 and so on).
  function rolling(r, b) {
    const out = {};
    for (const years of [1, 3, 5]) {
      const m = measures(r, b, 12 * years);
      for (const k of ["te", "vol", "ir"]) out[`${k}${years}`] = m[k];
    }
    return out;
  }

  // The fund's average monthly return over the months the benchmark rose (sign 1) or fell (sign -1), as a share of
  // the benchmark's in per cent. Both averages are geometric.
  function capture(r, b, sign) {
    const rr = [];
    const bb = [];
    b.forEach((v, k) => {
      if (sign > 0 ? v > 0 : v < 0) {
        rr.push(r[k]);
        bb.push(v);
      }
    });
    if (!bb.length) return null;
    const average = (x) => Math.pow(growth(x), 1 / x.length) - 1;
    const gb = average(bb);
    return Math.abs(gb) < TINY ? null : (average(rr) / gb) * 100;
  }

  // How alike each month's figure is to the month before's: near zero for independent months, high when
  // valuations are smoothed, which makes tracking error and volatility understate the risk.
  const persistence = (x) => (x.length < 3 ? null : corr(x.slice(0, -1), x.slice(1)));

  // A drawdown path over a run of months: growth from 1 (or, given a benchmark, the fund's growth over the
  // benchmark's), and each month's fall below the highest point so far in per cent, counting the start of the run
  // as a high. Also the deepest fall, the month its high was set (-1 for the start of the run), the month it
  // bottomed, the month it was made up (null if not yet), and the fall now with the month of its high.
  function drawdown(r, b = null) {
    const path = [];
    const level = [];
    let g = 1;
    let high = 1;
    let highAt = -1;
    let deepest = 0;
    let peak = null;
    let trough = null;
    let peakLevel = 1;
    for (let k = 0; k < r.length; k++) {
      g *= b ? (1 + r[k] / 100) / (1 + b[k] / 100) : 1 + r[k] / 100;
      level.push(g);
      if (g >= high * (1 - 1e-12)) {
        high = Math.max(high, g);
        highAt = k;
      }
      const fall = Math.min(0, (g / high - 1) * 100);
      path.push(fall);
      if (fall < deepest) {
        deepest = fall;
        peak = highAt;
        trough = k;
        peakLevel = high;
      }
    }
    let recovered = null;
    if (trough !== null) {
      for (let k = trough + 1; k < r.length; k++) {
        if (level[k] >= peakLevel * (1 - 1e-12)) {
          recovered = k;
          break;
        }
      }
    }
    const now = path.length ? path[path.length - 1] : null;
    return { path, deepest, peak, trough, recovered, now, since: isNum(now) && now < 0 ? highAt : null };
  }

  // The scorecard for one run of months with every figure: r and b are the fund's and benchmark's monthly returns,
  // rf the bank bill's (optional, for Sharpe ratios). Null below two months.
  function figures(r, b, rf = null) {
    const n = r.length;
    if (n < 2 || b.length !== n) return null;
    const a = less(r, b);
    const rp = annualise(r);
    const bp = annualise(b);
    const te = sd(a) * ROOT12;
    const volR = sd(r) * ROOT12;
    const volB = sd(b) * ROOT12;
    const varB = cov(b, b);
    const fp = rf && rf.length === n && rf.every(isNum) ? annualise(rf) : null;
    let best = 0;
    let worst = 0;
    a.forEach((v, k) => {
      if (v > a[best]) best = k;
      if (v < a[worst]) worst = k;
    });
    const rho = corr(r, b);
    return {
      n, rp, bp, alpha: rp - bp, te, ir: te > TINY ? (rp - bp) / te : null,
      volR, volB, beta: varB > TINY ? cov(r, b) / varB : null, corr: rho, r2: isNum(rho) ? rho * rho : null,
      sharpeR: isNum(fp) && volR > TINY ? (rp - fp) / volR : null,
      sharpeB: isNum(fp) && volB > TINY ? (bp - fp) / volB : null,
      rf: fp,
      hit: a.filter((v) => v > 0).length / n,
      up: capture(r, b, 1), down: capture(r, b, -1),
      best: { v: a[best], k: best }, worst: { v: a[worst], k: worst },
      persistence: persistence(a),
      dd: { r: drawdown(r), b: drawdown(b), a: drawdown(r, b) },
    };
  }

  // A holding's own figures over the months from i0 to i1 it has a return and a benchmark for, which need not run
  // unbroken: `at` lists them. Only the count below LEAST months.
  function holding(r, b, i0, i1) {
    const both = paired(r, b, i0, i1);
    const n = both.x.length;
    if (n < LEAST) return { n, at: both.at };
    return { ...figures(both.x, both.y), at: both.at };
  }

  // The sources of the total's net alpha month by month over months i0 to i1, from its attribution: each class's
  // selection, all of allocation, the month VIF was funded when it falls in the window, and benchmark mix, timing
  // and rounding as the rest, so they add up to net alpha exactly. A month without a figure counts as zero.
  function sources(basis, i0, i1) {
    const { total, attribution: A } = basis;
    const pick = (v) => {
      const out = [];
      for (let i = i0; i <= i1; i++) out.push(v && isNum(v[i]) ? v[i] : 0);
      return out;
    };
    const alpha = [];
    for (let i = i0; i <= i1; i++) alpha.push(total.r[i] - total.b[i]);
    const rows = A.classes.map((c) => ({ key: c.key, kind: "class", v: pick(c.a), w: mean(pick(c.w)) }));
    rows.push({ key: "allocation", kind: "allocation", v: pick(A.month.allocation), w: null });
    const vif = pick(A.month.vif);
    if (vif.some((x) => x !== 0)) rows.push({ key: "vif", kind: "vif", v: vif, w: null });
    const rest = alpha.map((x, k) => x - rows.reduce((s, row) => s + row.v[k], 0));
    rows.push({ key: "rest", kind: "rest", v: rest, w: null });
    return { alpha, rows };
  }

  // How sources of net alpha add to its tracking error. `parts` are lists of monthly contributions to net alpha
  // that add up to `alpha` month by month. A part's scaled tracking error is its own spread times the root of 12;
  // its contribution is its covariance with net alpha over net alpha's standard deviation, times the root of 12,
  // so contributions add up to the tracking error. Diversification, scaled less contribution, is never below zero.
  function split(parts, alpha) {
    const s = sd(alpha);
    const te = isNum(s) ? s * ROOT12 : null;
    const rows = parts.map((v) => {
      const own = sd(v);
      const c = cov(v, alpha);
      const scaled = own * ROOT12;
      const contribution = s > TINY ? (c / s) * ROOT12 : 0;
      return {
        scaled, contribution,
        share: te > TINY ? contribution / te : null,
        diversification: Math.max(0, scaled - contribution),
        corr: own > TINY && s > TINY ? Math.max(-1, Math.min(1, c / (own * s))) : null,
      };
    });
    const scaled = sum(rows.map((x) => x.scaled));
    return { te, scaled, contribution: sum(rows.map((x) => x.contribution)), diversification: Math.max(0, scaled - te), rows };
  }

  // Correlations between each pair of monthly series over the months from i0 to i1 that both have figures, null
  // where fewer than `least` months overlap; and how many months each pair shares.
  function matrix(series, i0, i1, least = LEAST) {
    const rho = [];
    const count = [];
    series.forEach((x, p) => {
      rho.push([]);
      count.push([]);
      series.forEach((y, q) => {
        const both = paired(x, y, i0, i1);
        const n = both.x.length;
        count[p].push(n);
        if (n < least) rho[p].push(null);
        else rho[p].push(p === q ? 1 : corr(both.x, both.y));
      });
    });
    return { rho, count };
  }

  // The average correlation between different series, over the pairs that have one.
  function averagePair(rho) {
    const v = [];
    for (let p = 0; p < rho.length; p++) for (let q = 0; q < p; q++) if (isNum(rho[p][q])) v.push(rho[p][q]);
    return v.length ? { mean: mean(v), pairs: v.length } : null;
  }

  return {
    ROOT12, LEAST, WINDOWS, mean, sd, cov, corr, growth, annualise, run, paired, windowOf, measures, rolling, capture,
    persistence, drawdown, figures, holding, sources, split, matrix, averagePair,
  };
});
