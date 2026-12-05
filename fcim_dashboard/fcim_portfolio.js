/*
 * Portfolio construction for the FCIM + VIF dashboard's Portfolio tab: the mix of asset classes with the highest
 * expected return, beta plus alpha, for the risk the fund takes now, within the IRMP's ranges, a step at each review
 * for listed classes, the limits on how fast unlisted assets can be bought or sold, and a cash reserve held at its
 * policy weight. Pure functions with no page access; returns are in per cent.
 *
 * Alpha (our managers' return over benchmark, net of fees) always comes from our record, shrunk towards no skill by
 * how long the record runs. Beta (the asset class's own expected return and risk) comes either from the IRMP's
 * capital market assumptions or from our record, where unlisted returns are desmoothed and means shrunk. Every
 * covariance is shrunk towards one average correlation, and resampling the record in 12-month blocks shows which
 * moves survive estimation error.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./fcim_calc.js"), require("./fcim_risk.js"), require("./fcim_fees.js"));
  } else root.FcimPortfolio = factory(root.FcimCalc, root.FcimRisk, root.FcimFees);
})(typeof self !== "undefined" ? self : this, function (C, R, F) {
  "use strict";

  const { isNum } = C;
  const TINY = 1e-12;
  // Lag-1 autocorrelation above which an unlisted class's returns are desmoothed, and the most that is taken out.
  const SMOOTH = 0.1;
  const SMOOTH_CAP = 0.75;
  // Months two series must share for a covariance, and months of record a class needs before it can be moved.
  const PAIR = 24;
  const RECORD = 36;
  // Resamples of the record, and the length of each block of months drawn.
  const DRAWS = 40;
  const BLOCK = 12;
  // A move smaller than this, in percentage points of the fund, is a hold; the share of resamples that must agree.
  const STILL = 0.25;
  const AGREE = 0.7;
  // Without IRMP ranges, how far a class may move from its policy weight, in percentage points of the fund.
  const LOOSE = 10;
  // The most a listed class moves at one review, in percentage points of the fund, unless the policy sets a step.
  const STEP = 5;
  // Classes that hold the fund's liquid reserve (calls from unlisted funds, currency hedges): never run below their
  // policy weight, or below today's if that is lower, unless the policy names others.
  const RESERVE = ["CH"];
  // Years the IRMP's assumptions describe when the policy does not say: how uncertain each expected return is.
  const HORIZON = 10;
  const LENSES = ["irmp", "record"];

  const sum = (x) => x.reduce((s, v) => s + v, 0);

  /* ---------- Linear algebra ---------- */

  const zeros = (n, m = n) => Array.from({ length: n }, () => new Array(m).fill(0));
  function dot(x, y) {
    let s = 0;
    for (let k = 0; k < x.length; k++) s += x[k] * y[k];
    return s;
  }
  const matVec = (A, x) => A.map((row) => dot(row, x));
  const quad = (A, x) => dot(x, matVec(A, x));
  const pick = (A, idx) => idx.map((p) => idx.map((q) => A[p][q]));

  // Eigenvalues and eigenvectors (the columns of `vectors`) of a symmetric matrix, by cyclic Jacobi rotations.
  function eigen(A) {
    const n = A.length;
    const a = A.map((row) => row.slice());
    const v = zeros(n);
    for (let k = 0; k < n; k++) v[k][k] = 1;
    for (let sweep = 0; sweep < 100; sweep++) {
      let off = 0;
      for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p][q] * a[p][q];
      if (off < 1e-26) break;
      for (let p = 0; p < n - 1; p++) {
        for (let q = p + 1; q < n; q++) {
          if (Math.abs(a[p][q]) < 1e-300) continue;
          const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
          const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
          const c = 1 / Math.sqrt(t * t + 1);
          const s = t * c;
          for (let k = 0; k < n; k++) {
            const kp = a[k][p];
            const kq = a[k][q];
            a[k][p] = c * kp - s * kq;
            a[k][q] = s * kp + c * kq;
          }
          for (let k = 0; k < n; k++) {
            const pk = a[p][k];
            const qk = a[q][k];
            a[p][k] = c * pk - s * qk;
            a[q][k] = s * pk + c * qk;
          }
          for (let k = 0; k < n; k++) {
            const kp = v[k][p];
            const kq = v[k][q];
            v[k][p] = c * kp - s * kq;
            v[k][q] = s * kp + c * kq;
          }
        }
      }
    }
    return { values: a.map((row, k) => row[k]), vectors: v };
  }

  function rebuild(values, vectors) {
    const n = values.length;
    const out = zeros(n);
    for (let p = 0; p < n; p++) {
      for (let q = p; q < n; q++) {
        let s = 0;
        for (let k = 0; k < n; k++) s += vectors[p][k] * values[k] * vectors[q][k];
        out[p][q] = out[q][p] = s;
      }
    }
    return out;
  }

  // The nearest covariance matrix that gives every mix a risk: the correlations' negative eigenvalues lifted to a
  // floor, the correlations put back on a unit diagonal and each class's own variance kept.
  function nearPsd(S, floor = 1e-6) {
    const sd = S.map((row, k) => Math.sqrt(Math.max(row[k], 0)));
    const corr = S.map((row, p) => row.map((v, q) => (p === q ? 1 : sd[p] > TINY && sd[q] > TINY ? v / (sd[p] * sd[q]) : 0)));
    const e = eigen(corr);
    const top = Math.max(...e.values, TINY);
    if (Math.min(...e.values) >= floor * top) return S.map((row) => row.slice());
    const fixed = rebuild(e.values.map((v) => Math.max(v, floor * top)), e.vectors);
    const d = fixed.map((row, k) => Math.sqrt(row[k]));
    return fixed.map((row, p) => row.map((v, q) => (v / (d[p] * d[q])) * sd[p] * sd[q]));
  }

  function inverse(S) {
    const e = eigen(S);
    const top = Math.max(...e.values, TINY);
    return rebuild(e.values.map((v) => 1 / Math.max(v, 1e-10 * top)), e.vectors);
  }

  const topEigen = (S) => Math.max(...eigen(S).values, TINY);

  /* ---------- Estimates ---------- */

  // Lag-1 autocorrelation over consecutive months that both have figures; smoothed valuations push it up.
  function lag1(v) {
    const x = [];
    const y = [];
    for (let t = 1; t < v.length; t++) {
      if (isNum(v[t]) && isNum(v[t - 1])) {
        x.push(v[t]);
        y.push(v[t - 1]);
      }
    }
    return x.length >= RECORD ? R.corr(x, y) : null;
  }

  // Geltner's desmoothing: the return the valuations lag, (r_t - rho r_t-1) / (1 - rho). Keeps the average and
  // restores the spread that appraisal smoothing hides. The first month, with nothing before it, is kept as is.
  function desmooth(v, rho) {
    if (!isNum(rho) || rho <= SMOOTH) return v.slice();
    const p = Math.min(rho, SMOOTH_CAP);
    return v.map((x, t) => (!isNum(x) ? null : t > 0 && isNum(v[t - 1]) ? (x - p * v[t - 1]) / (1 - p) : x));
  }

  // Ledoit and Wolf's (2004) weight on a constant-correlation target for months `X` (rows) of N series that all have
  // figures: the expected error of the sample covariance against the target's bias.
  function ledoitWolf(X) {
    const T = X.length;
    const N = X[0].length;
    const m = new Array(N).fill(0);
    X.forEach((row) => row.forEach((v, k) => (m[k] += v / T)));
    const Y = X.map((row) => row.map((v, k) => v - m[k]));
    const S = zeros(N);
    Y.forEach((row) => {
      for (let p = 0; p < N; p++) for (let q = 0; q < N; q++) S[p][q] += (row[p] * row[q]) / T;
    });
    const sd = S.map((row, k) => Math.sqrt(row[k]));
    let rbar = 0;
    let pairs = 0;
    for (let p = 0; p < N; p++) {
      for (let q = p + 1; q < N; q++) {
        if (sd[p] > TINY && sd[q] > TINY) {
          rbar += S[p][q] / (sd[p] * sd[q]);
          pairs++;
        }
      }
    }
    rbar = pairs ? rbar / pairs : 0;
    let pi = 0;
    let rho = 0;
    let gamma = 0;
    for (let p = 0; p < N; p++) {
      for (let q = 0; q < N; q++) {
        let e = 0;
        for (let t = 0; t < T; t++) e += Math.pow(Y[t][p] * Y[t][q] - S[p][q], 2);
        e /= T;
        pi += e;
        if (p === q) {
          rho += e;
          continue;
        }
        const f = rbar * sd[p] * sd[q];
        gamma += Math.pow(f - S[p][q], 2);
        if (!(sd[p] > TINY && sd[q] > TINY)) continue;
        let tp = 0;
        let tq = 0;
        for (let t = 0; t < T; t++) {
          const c = Y[t][p] * Y[t][q] - S[p][q];
          tp += (Y[t][p] * Y[t][p] - S[p][p]) * c;
          tq += (Y[t][q] * Y[t][q] - S[q][q]) * c;
        }
        rho += (rbar / 2) * (Math.sqrt(S[q][q] / S[p][p]) * (tp / T) + Math.sqrt(S[p][p] / S[q][q]) * (tq / T));
      }
    }
    const kappa = gamma > TINY ? (pi - rho) / gamma : 0;
    return { delta: Math.max(0, Math.min(1, kappa / T)), rbar };
  }

  // The covariance of monthly series that may start at different times: each pair over the months both have, shrunk
  // towards one average correlation by the Ledoit-Wolf weight measured over the months all have (a half if too
  // few), then made positive semi-definite.
  function shrinkCov(series, least = PAIR) {
    const N = series.length;
    const S = zeros(N);
    for (let p = 0; p < N; p++) {
      for (let q = p; q < N; q++) {
        const both = R.paired(series[p], series[q], 0, series[p].length - 1);
        const c = both.x.length >= least ? R.cov(both.x, both.y) : null;
        S[p][q] = S[q][p] = isNum(c) ? c : NaN;
      }
    }
    const sd = S.map((row, k) => (isNum(row[k]) ? Math.sqrt(Math.max(row[k], 0)) : 0));
    const rhos = [];
    for (let p = 0; p < N; p++) {
      for (let q = p + 1; q < N; q++) if (isNum(S[p][q]) && sd[p] > TINY && sd[q] > TINY) rhos.push(S[p][q] / (sd[p] * sd[q]));
    }
    const rbar = rhos.length ? R.mean(rhos) : 0;
    const rows = [];
    for (let t = 0; t < (series[0] || []).length; t++) if (series.every((s) => isNum(s[t]))) rows.push(series.map((s) => s[t]));
    const delta = N > 1 && rows.length >= least ? ledoitWolf(rows).delta : 0.5;
    const out = zeros(N);
    for (let p = 0; p < N; p++) {
      for (let q = 0; q < N; q++) {
        if (p === q) out[p][q] = sd[p] * sd[p];
        else {
          const target = rbar * sd[p] * sd[q];
          out[p][q] = delta * target + (1 - delta) * (isNum(S[p][q]) ? S[p][q] : target);
        }
      }
    }
    return { cov: nearPsd(out), delta, rbar, common: rows.length };
  }

  // Jorion's (1986) Bayes-Stein means: each mean pulled towards the minimum-variance mix's mean, the further the
  // noisier the means are against how far apart they sit. Means and covariance per month, over T months.
  function jorion(mu, S, T) {
    const N = mu.length;
    const inv = inverse(S);
    const one = new Array(N).fill(1);
    const w = matVec(inv, one);
    const mu0 = dot(w, mu) / dot(w, one);
    const d = mu.map((v) => v - mu0);
    const phi = (N + 2) / (N + 2 + T * quad(inv, d));
    return { mu: mu.map((v) => (1 - phi) * v + phi * mu0), phi, mu0 };
  }

  // Expected returns (arithmetic, % a year) and covariance (%² a year) from a panel of monthly series: actual net
  // returns r, benchmarks b, net alpha a and desmoothed returns rd, one array per class, all over the same months.
  // `ctx.cma` holds the IRMP's assumptions for the same classes, or null for the record lens.
  function estimate(panel, ctx) {
    const alpha = panel.r.map((r, k) => {
      const both = R.paired(r, panel.b[k], 0, r.length - 1);
      const n = both.x.length;
      if (n < 2) return { n, net: 0, te: null, years: 0, k: 0, shrunk: 0, se: null };
      const net = R.annualise(both.x) - R.annualise(both.y);
      const te = R.sd(both.x.map((v, j) => v - both.y[j])) * R.ROOT12;
      const years = n / 12;
      const kept = F.shrink(years);
      return { n, net, te, years, k: kept, shrunk: kept * net, se: te / Math.sqrt(years) };
    });
    const muAlpha = alpha.map((x) => x.shrunk);
    const SA = shrinkCov(panel.a).cov.map((row) => row.map((v) => v * 12));
    let muBeta;
    let SB;
    let delta = null;
    let phi = null;
    if (ctx.cma) {
      // The IRMP's returns compound over ten years; the arithmetic mean a mix adds up is higher by half the variance.
      muBeta = ctx.cma.ret.map((g, k) => g + (ctx.cma.vol[k] * ctx.cma.vol[k]) / 200);
      SB = ctx.cma.corr.map((row, p) => row.map((v, q) => v * ctx.cma.vol[p] * ctx.cma.vol[q]));
    } else {
      const s = shrinkCov(panel.rd);
      delta = s.delta;
      const monthly = panel.b.map((b) => R.mean(b.filter(isNum)));
      const T = Math.round(R.mean(panel.b.map((b) => b.filter(isNum).length)));
      const j = jorion(monthly, s.cov, T);
      phi = j.phi;
      muBeta = j.mu.map((v) => v * 12);
      // Total risk from desmoothed actual returns already holds the alpha's own spread.
      SB = s.cov.map((row) => row.map((v) => v * 12));
    }
    const Sigma = ctx.cma ? SB.map((row, p) => row.map((v, q) => v + SA[p][q])) : SB;
    return { muBeta, muAlpha, mu: muBeta.map((v, k) => v + muAlpha[k]), Sigma, SA, SB, alpha, delta, phi };
  }

  /* ---------- Limits ---------- */

  // How far each class can move at this review, in percentage points of the fund, within its IRMP range: a listed
  // class by at most a step (the policy's `step`, or 5 points), so that no one estimate drives a large switch; an
  // unlisted class by the policy's `move` (2 points a year) and a semi-liquid one by twice that, as they take time
  // to buy and sell. Mode "paced" keeps only the unlisted limits and "free" only the ranges; in every mode the
  // reserve stays at least at its policy weight (or today's, if lower). Without IRMP ranges, a class stays within
  // 10 points of its policy weight.
  function bounds(keys, now, policy, mode = "step") {
    const p = policy || {};
    const ranges = p.ranges || {};
    const ill = new Set(p.illiquid || []);
    const semi = new Set(p.semiLiquid || []);
    const reserve = new Set(Array.isArray(p.reserve) ? p.reserve : RESERVE);
    const move = isNum(p.move) ? p.move : 2;
    const step = isNum(p.step) ? p.step : STEP;
    const saa = (p.saa && p.saa.current) || {};
    return keys.map((k, j) => {
      const c = now[j];
      const pace = ill.has(k) ? "illiquid" : semi.has(k) ? "semi" : "listed";
      const rg = ranges[k];
      let lo;
      let hi;
      let why = "range";
      if (Array.isArray(rg) && isNum(rg[0]) && isNum(rg[1])) [lo, hi] = rg;
      else {
        const ref = isNum(saa[k]) ? saa[k] : c;
        lo = Math.max(0, ref - LOOSE);
        hi = ref + LOOSE;
        why = "assumed";
      }
      const m = pace === "illiquid" ? move : pace === "semi" ? 2 * move : step;
      if (mode === "step" || (mode === "paced" && pace !== "listed")) {
        const tag = pace === "listed" ? "step" : "liquidity";
        const a = Math.max(lo, c - m);
        const z = Math.min(hi, c + m);
        if (a <= z) {
          if (a > lo + TINY || z < hi - TINY) why = tag;
          lo = a;
          hi = z;
        } else {
          // Outside its range: as far back towards the range as the limit allows.
          lo = hi = c < lo ? Math.min(c + m, lo) : Math.max(c - m, hi);
          why = tag;
        }
      }
      if (reserve.has(k)) {
        const floor = Math.min(hi, c, isNum(saa[k]) ? saa[k] : c);
        if (floor > lo + TINY) {
          lo = floor;
          why = "reserve";
        }
      }
      return { key: k, lo, hi, why, move: m, pace };
    });
  }

  /* ---------- Optimiser ---------- */

  // The nearest mix to v that sums to `total` with each weight within its bounds: v less one shift, clipped. The
  // sum falls as the shift rises, piece by straight piece, so the shift is found exactly between two breakpoints.
  function project(v, lo, hi, total = 1) {
    const clip = (tau) => v.map((x, k) => Math.min(hi[k], Math.max(lo[k], x - tau)));
    const at = (tau) => sum(clip(tau));
    const pts = [];
    v.forEach((x, k) => pts.push(x - hi[k], x - lo[k]));
    pts.sort((p, q) => p - q);
    let a = pts[0];
    let sa = at(a);
    if (sa <= total) return clip(a);
    for (let j = 1; j < pts.length; j++) {
      const b = pts[j];
      const sb = at(b);
      if (sb <= total) return clip(sa - sb > TINY ? a + ((sa - total) * (b - a)) / (sa - sb) : b);
      a = b;
      sa = sb;
    }
    return clip(a);
  }

  // The mix with the highest expected return, ignoring risk: everything at its floor, then the best filled first.
  function greedy(mu, lo, hi, total = 1) {
    const x = lo.slice();
    let left = total - sum(lo);
    const order = mu.map((_, k) => k).sort((p, q) => mu[q] - mu[p]);
    for (const k of order) {
      if (left <= TINY) break;
      const add = Math.min(hi[k] - x[k], left);
      x[k] += add;
      left -= add;
    }
    return x;
  }

  // The mix that maximises expected return less lambda/2 times variance within the limits, by accelerated
  // projected gradient (FISTA), starting from `start` if given.
  function solve(mu, S, lo, hi, lambda, start, top = topEigen(S)) {
    if (!(lambda > 0)) return greedy(mu, lo, hi);
    const step = 1 / (lambda * top);
    let x = project(start || lo.map((v, k) => (v + hi[k]) / 2), lo, hi);
    let y = x.slice();
    let t = 1;
    for (let it = 0; it < 3000; it++) {
      const g = matVec(S, y);
      const nx = project(y.map((v, k) => v - step * (lambda * g[k] - mu[k])), lo, hi);
      const nt = (1 + Math.sqrt(1 + 4 * t * t)) / 2;
      let moved = 0;
      for (let k = 0; k < nx.length; k++) moved = Math.max(moved, Math.abs(nx[k] - x[k]));
      // Restart the momentum whenever it carries the mix the wrong way.
      const back = dot(nx.map((v, k) => v - x[k]), y.map((v, k) => v - nx[k])) > 0;
      y = back ? nx.slice() : nx.map((v, k) => v + ((t - 1) / nt) * (v - x[k]));
      t = back ? 1 : nt;
      x = nx;
      if (moved < 1e-11) break;
    }
    return x;
  }

  // Expected return (arithmetic and compound, % a year), risk and its beta and alpha parts for mix x.
  function stats(e, x) {
    const v = Math.max(0, quad(e.Sigma, x));
    const ret = dot(e.mu, x);
    return {
      ret, vol: Math.sqrt(v), geo: ret - v / 200, beta: dot(e.muBeta, x), alpha: dot(e.muAlpha, x),
      te: Math.sqrt(Math.max(0, quad(e.SA, x))),
    };
  }

  // The best mix within the limits whose risk is no more than `vol`: the risk aversion is found by halving its log.
  function atRisk(e, lo, hi, vol, start) {
    const top = greedy(e.mu, lo, hi);
    if (stats(e, top).vol <= vol + 1e-9) return { x: top, lambda: 0 };
    const big = topEigen(e.Sigma);
    let a = Math.log(1e-5);
    let z = Math.log(1e4);
    let best = null;
    let x = start;
    for (let it = 0; it < 48; it++) {
      const m = (a + z) / 2;
      x = solve(e.mu, e.Sigma, lo, hi, Math.exp(m), x, big);
      const v = stats(e, x).vol;
      if (v > vol) a = m;
      else {
        z = m;
        best = x;
      }
      if (Math.abs(v - vol) < 1e-7 && v <= vol + 1e-7) break;
    }
    return { x: best || x, lambda: Math.exp(z) };
  }

  // The efficient frontier within the limits: the best mix for each level of risk from the least risky mix to the
  // highest-returning one.
  function frontier(e, lo, hi, count = 60) {
    const big = topEigen(e.Sigma);
    const pts = [];
    const low = solve(e.mu.map(() => 0), e.Sigma, lo, hi, 1, null, big);
    let x = low;
    pts.push({ x: low, ...stats(e, low) });
    for (let j = 0; j < count; j++) {
      const lambda = Math.exp(Math.log(1e2) - (j / (count - 1)) * (Math.log(1e2) - Math.log(1e-3)));
      x = solve(e.mu, e.Sigma, lo, hi, lambda, x, big);
      pts.push({ x, ...stats(e, x) });
    }
    const top = greedy(e.mu, lo, hi);
    pts.push({ x: top, ...stats(e, top) });
    pts.sort((p, q) => p.vol - q.vol);
    // Keep the upper edge only: each point must return more than the last.
    const out = [];
    for (const p of pts) {
      const last = out[out.length - 1];
      if (!last || (p.vol > last.vol + 1e-4 && p.ret > last.ret + 1e-6)) out.push(p);
    }
    return out;
  }

  /* ---------- Inputs from the dashboard's figures ---------- */

  const cmaOf = (policy) => {
    const c = policy && policy.cma;
    return c && Array.isArray(c.keys) && Array.isArray(c.ret) && Array.isArray(c.vol) && Array.isArray(c.corr) &&
      c.ret.every(isNum) && c.vol.every(isNum) ? c : null;
  };
  // The assumptions' horizon in years, from a number or the first number in a description such as "10 years".
  const horizonOf = (h) => {
    const n = isNum(h) ? h : parseFloat((String(h || "").match(/\d+(\.\d+)?/) || [])[0]);
    return n > 0 ? n : HORIZON;
  };
  const lenses = (data) => (cmaOf(data.policy) ? LENSES.slice() : ["record"]);

  // Everything the optimiser needs at month i: the classes it can move (held now, with three years of record and,
  // when the IRMP gives assumptions, an assumption), their weights now as fractions of what they hold together,
  // their limits and their monthly figures since attribution began. Classes it cannot move stay where they are.
  function build(data, basisKey, i, lens = "irmp") {
    const basis = data.bases[basisKey];
    const policy = data.policy || null;
    const cma = cmaOf(policy);
    const use = lens === "irmp" && cma ? "irmp" : "record";
    const from = Math.max(0, data.months.indexOf(data.attributionFrom));
    const held = basis.attribution.classes.filter((c) => isNum(C.at(c.w, i)) && c.w[i] > 0.005);
    const span = (c) => R.paired(c.r || [], c.b || [], from, i).x.length;
    const movable = held.filter((c) => span(c) >= RECORD && (!cma || cma.keys.includes(c.key)));
    if (movable.length < 2) return null;
    const fixed = held.filter((c) => !movable.includes(c)).map((c) => ({ key: c.key, name: c.name, w: c.w[i] }));
    const keys = movable.map((c) => c.key);
    const now = movable.map((c) => c.w[i]);
    const s = sum(now);
    const x0 = now.map((v) => v / s);
    const T = i - from + 1;
    const cut = (v) => Array.from({ length: T }, (_, t) => (isNum(C.at(v, from + t)) ? v[from + t] : null));
    const r = movable.map((c) => cut(c.r));
    const b = movable.map((c) => cut(c.b));
    const a = r.map((rr, k) => rr.map((v, t) => (isNum(v) && isNum(b[k][t]) ? v - b[k][t] : null)));
    const slow = new Set([...((policy && policy.illiquid) || []), ...((policy && policy.semiLiquid) || [])]);
    const rho = r.map((rr) => lag1(rr));
    const rd = r.map((rr, k) => (slow.has(keys[k]) ? desmooth(rr, rho[k]) : rr.slice()));
    let sub = null;
    if (use === "irmp") {
      const idx = keys.map((k) => cma.keys.indexOf(k));
      sub = {
        ret: idx.map((j) => cma.ret[j]), vol: idx.map((j) => cma.vol[j]), corr: pick(cma.corr, idx),
        horizon: horizonOf(cma.horizon),
      };
    }
    const ctx = { keys, cma: sub, T };
    const panel = { r, b, a, rd };
    const limits = bounds(keys, now, policy, "step");
    const slowOnly = bounds(keys, now, policy, "paced");
    const open = bounds(keys, now, policy, "free");
    const fits = (lo, hi) => sum(lo) <= 1 + 1e-9 && sum(hi) >= 1 - 1e-9;
    const frac = (list) => {
      let lo = list.map((x) => x.lo / s);
      let hi = list.map((x) => x.hi / s);
      // If the limits cannot hold the classes' total, let the listed classes move anywhere in their ranges to make
      // room, and failing that anywhere at all.
      const listed = (k) => list[k].pace === "listed";
      if (!fits(lo, hi)) {
        lo = lo.map((v, k) => (listed(k) ? open[k].lo / s : v));
        hi = hi.map((v, k) => (listed(k) ? open[k].hi / s : v));
      }
      if (!fits(lo, hi)) {
        lo = lo.map((v, k) => (listed(k) ? 0 : v));
        hi = hi.map((v, k) => (listed(k) ? 1 : v));
      }
      return { lo, hi };
    };
    const saa = (which) => {
      const p = policy && policy.saa && policy.saa[which];
      if (!p) return null;
      const w = keys.map((k) => (isNum(p[k]) ? p[k] : 0));
      const t = sum(w);
      return t > TINY ? w.map((v) => v / t) : null;
    };
    return {
      lens: use, basis: basisKey, month: data.months[i], i, keys,
      names: movable.map((c) => c.name), families: movable.map((c) => c.family), now, s, x0, fixed,
      value: C.at(basis.total.bmv, i), limits, open, bound: frac(limits), paced: frac(slowOnly), free: frac(open),
      panel, ctx,
      rho, desmoothed: keys.filter((k, j) => slow.has(k) && isNum(rho[j]) && rho[j] > SMOOTH),
      saa: { now: saa("current"), end: saa("destination") }, e: estimate(panel, ctx),
    };
  }

  /* ---------- Robustness ---------- */

  // A seeded random number generator, so the page shows the same resamples every time.
  function lcg(seed) {
    let s = seed >>> 0 || 1;
    return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  }

  // T months drawn as runs of `block` consecutive months from random starts, keeping the record's autocorrelation.
  function blocks(T, block, rnd) {
    const idx = [];
    const b = Math.min(block, T);
    while (idx.length < T) {
      const st = Math.floor(rnd() * (T - b + 1));
      for (let k = 0; k < b && idx.length < T; k++) idx.push(st + k);
    }
    return idx;
  }

  const draw = (panel, idx) => {
    const out = {};
    Object.keys(panel).forEach((k) => (out[k] = panel[k].map((v) => idx.map((t) => v[t]))));
    return out;
  };

  // A standard normal draw (Box-Muller) from a uniform generator.
  const gauss = (rnd) => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());

  // A square root of a covariance matrix (eigenvectors scaled by the root of each eigenvalue), to draw correlated
  // noise from independent normal draws.
  function rootOf(S) {
    const { values, vectors } = eigen(S);
    return S.map((_, p) => values.map((v, j) => vectors[p][j] * Math.sqrt(Math.max(v, 0))));
  }

  // The suggested mix and how sure we can be of it. Each resample re-estimates alpha and risk (and, for the record
  // lens, beta) from the record drawn in blocks; for the IRMP lens it also moves each assumed return by the error
  // an average over the assumptions' horizon would carry (Michaud's resampling). It then finds the best mix at
  // that resample's risk now. The suggestion is the average of those mixes, which keeps only moves that hold up
  // across the noise; a move counts when at least 70% of resamples move the same way by at least a quarter of a
  // point.
  function plan(inp, draws = DRAWS, seed = 20191) {
    const { e, x0, bound, paced, free, s } = inp;
    const now = stats(e, x0);
    const best = atRisk(e, bound.lo, bound.hi, now.vol);
    const slow = atRisk(e, paced.lo, paced.hi, now.vol);
    const open = atRisk(e, free.lo, free.hi, now.vol);
    const rnd = lcg(seed);
    const cma = inp.ctx.cma;
    const root = cma ? rootOf(e.SB) : null;
    const xs = [];
    const eds = [];
    for (let d = 0; d < draws; d++) {
      const ed = estimate(draw(inp.panel, blocks(inp.ctx.T, BLOCK, rnd)), inp.ctx);
      if (root) {
        const z = x0.map(() => gauss(rnd));
        const shift = root.map((row) => dot(row, z) / Math.sqrt(cma.horizon));
        ed.muBeta = ed.muBeta.map((v, k) => v + shift[k]);
        ed.mu = ed.mu.map((v, k) => v + shift[k]);
      }
      eds.push(ed);
      xs.push(atRisk(ed, bound.lo, bound.hi, stats(ed, x0).vol, best.x).x);
    }
    const xs1 = x0.map((_, k) => R.mean(xs.map((x) => x[k])));
    const total = sum(xs1);
    const suggest = xs1.map((v) => v / total);
    const sorted = x0.map((_, k) => xs.map((x) => x[k]).sort((p, q) => p - q));
    const q = (list, f) => list[Math.min(list.length - 1, Math.max(0, Math.round(f * (list.length - 1))))];
    const moves = inp.keys.map((key, k) => {
      const delta = (suggest[k] - x0[k]) * s;
      const dir = Math.abs(delta) < STILL ? 0 : Math.sign(delta);
      const same = dir ? xs.filter((x) => (x[k] - x0[k]) * s * dir >= STILL).length / xs.length : null;
      const lim = inp.limits[k];
      const w = suggest[k] * s;
      const edge = w >= lim.hi - 0.05 ? "top" : w <= lim.lo + 0.05 ? "floor" : null;
      return {
        key, name: inp.names[k], family: inp.families[k], now: inp.now[k], best: best.x[k] * s, suggest: w, delta,
        low: q(sorted[k], 0.1) * s, high: q(sorted[k], 0.9) * s, dir, agree: same, sure: dir !== 0 && same >= AGREE,
        lo: lim.lo, hi: lim.hi, why: lim.why, pace: lim.pace, edge,
        muBeta: e.muBeta[k], muAlpha: e.muAlpha[k], mu: e.mu[k], vol: Math.sqrt(e.Sigma[k][k]),
        alpha: e.alpha[k], rho: inp.rho[k],
      };
    });
    const out = {
      lens: inp.lens, s, value: inp.value, now, best: { x: best.x, ...stats(e, best.x) },
      suggest: { x: suggest, ...stats(e, suggest) }, paced: { x: slow.x, ...stats(e, slow.x) },
      open: { x: open.x, ...stats(e, open.x) }, moves, draws, horizon: cma ? cma.horizon : null,
      saa: inp.saa.now ? stats(e, inp.saa.now) : null, saaEnd: inp.saa.end ? stats(e, inp.saa.end) : null,
    };
    // How much more mix `to` returns a year than mix `from` on the part of the fund the optimiser can move, then in
    // dollars on the whole fund.
    const gain = (to, from = now) => ({
      ret: to.ret - from.ret, geo: to.geo - from.geo, beta: to.beta - from.beta, alpha: to.alpha - from.alpha,
      vol: to.vol - from.vol, dollars: isNum(inp.value) ? ((to.geo - from.geo) / 100) * (s / 100) * inp.value : null,
    });
    out.gain = gain(out.suggest);
    out.gainBest = gain(out.best);
    // How the suggested mix fares against today's in each resample: the share in which it returns more, and the
    // middle 80% of the gain, in % a year on the part of the fund the optimiser moves and in dollars on the whole.
    const gains = eds.map((ed) => stats(ed, suggest).geo - stats(ed, x0).geo).sort((p, q2) => p - q2);
    const toDollars = (g) => (isNum(inp.value) ? (g / 100) * (s / 100) * inp.value : null);
    const low = q(gains, 0.1);
    const high = q(gains, 0.9);
    out.odds = {
      better: gains.filter((g) => g > 0).length / gains.length, low, high,
      dollars: { low: toDollars(low), high: toDollars(high) },
    };
    // What the pace of unlisted assets costs: the best mix within the ranges alone against the best mix when only
    // unlisted classes are held to their pace.
    out.liquidity = gain(out.open, out.paced);
    return out;
  }

  // Where active risk sits against where the record says skill is: each class's share of the fund's scaled
  // tracking error (weight times tracking error) now, against a share in line with its shrunk information ratio
  // (Grinold and Kahn's rule for independent managers: active risk in proportion to skill).
  function budget(inp) {
    const e = inp.e;
    const rows = inp.keys.map((key, k) => {
      const a = e.alpha[k];
      return {
        key, name: inp.names[k], family: inp.families[k], w: inp.now[k], te: a.te, net: a.net, shrunk: a.shrunk,
        years: a.years, ir: isNum(a.te) && a.te > TINY ? a.shrunk / a.te : null,
      };
    });
    const used = rows.map((r) => (isNum(r.te) ? r.w * r.te : 0));
    const U = sum(used);
    const skill = rows.map((r) => Math.max(0, r.ir || 0));
    const P = sum(skill);
    rows.forEach((r, k) => {
      r.share = U > TINY ? used[k] / U : null;
      r.fair = P > TINY ? skill[k] / P : null;
      r.gap = isNum(r.share) && isNum(r.fair) ? r.fair - r.share : null;
    });
    return rows;
  }

  return {
    LENSES, RECORD, DRAWS, STILL, AGREE, SMOOTH, STEP, HORIZON, eigen, rebuild, nearPsd, inverse, lag1, desmooth,
    ledoitWolf, shrinkCov, jorion, estimate, bounds, project, greedy, solve, stats, atRisk, frontier, lenses,
    horizonOf, build, lcg, blocks, rootOf, plan, budget,
  };
});
