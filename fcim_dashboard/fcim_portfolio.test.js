// Run from this folder with: node --test
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("./fcim_portfolio.js");

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
const sum = (x) => x.reduce((s, v) => s + v, 0);
const wave = (n, size, freq, phase = 0, mean = 0) => Array.from({ length: n }, (_, k) => mean + size * Math.sin(k * freq + phase));
const matMul = (A, B) => A.map((row) => B[0].map((_, q) => row.reduce((s, v, k) => s + v * B[k][q], 0)));

test("eigenvectors rebuild the matrix, and the nearest valid covariance keeps each variance", () => {
  const A = [[4, 1, 0.5], [1, 3, -0.2], [0.5, -0.2, 2]];
  const e = P.eigen(A);
  P.rebuild(e.values, e.vectors).forEach((row, p) => row.forEach((v, q) => close(v, A[p][q], 1e-9)));
  // Correlations of 0.9, 0.9 and -0.9 cannot all hold at once: one eigenvalue is negative.
  const sd = [2, 3, 4];
  const rho = [[1, 0.9, 0.9], [0.9, 1, -0.9], [0.9, -0.9, 1]];
  const S = rho.map((row, p) => row.map((v, q) => v * sd[p] * sd[q]));
  assert.ok(Math.min(...P.eigen(S).values) < 0);
  const fixed = P.nearPsd(S);
  assert.ok(Math.min(...P.eigen(fixed).values) > -1e-9);
  fixed.forEach((row, k) => close(row[k], S[k][k], 1e-9));
  // A valid matrix comes back unchanged, and the inverse undoes it.
  assert.deepEqual(P.nearPsd(A), A);
  matMul(P.inverse(A), A).forEach((row, p) => row.forEach((v, q) => close(v, p === q ? 1 : 0, 1e-9)));
});

test("the Ledoit-Wolf weight lies between none and all, and falls as months accumulate", () => {
  const rows = (T) => Array.from({ length: T }, (_, t) => [Math.sin(t * 1.1), Math.sin(t * 1.1 + 0.4) + 0.5 * Math.cos(t * 2.3), Math.cos(t * 0.7)]);
  const short = P.ledoitWolf(rows(24));
  const long = P.ledoitWolf(rows(480));
  assert.ok(short.delta >= 0 && short.delta <= 1);
  assert.ok(long.delta < short.delta);
});

test("the projection sums to the total within the bounds, and leaves a mix that already fits alone", () => {
  const lo = [0, 0.1, 0, 0.2];
  const hi = [0.5, 0.4, 0.3, 0.6];
  const x = P.project([0.9, -0.3, 0.2, 0.4], lo, hi);
  close(sum(x), 1, 1e-12);
  x.forEach((v, k) => assert.ok(v >= lo[k] - 1e-12 && v <= hi[k] + 1e-12));
  const fits = [0.3, 0.2, 0.1, 0.4];
  P.project(fits, lo, hi).forEach((v, k) => close(v, fits[k], 1e-12));
});

test("ignoring risk, the highest return is filled first after every floor", () => {
  P.greedy([1, 3, 2], [0.1, 0, 0.2], [1, 0.5, 0.6]).forEach((v, k) => close(v, [0.1, 0.5, 0.4][k], 1e-12));
});

test("the optimiser matches the textbook answer when the limits do not bind, and hits a target risk", () => {
  const mu = [6, 9, 4];
  const S = [[100, 30, 5], [30, 300, 10], [5, 10, 25]];
  const lambda = 0.05;
  const lo = [-5, -5, -5];
  const hi = [5, 5, 5];
  // Unconstrained but summing to one: x = inv(S) (mu - g) / lambda with g set so the weights add to one.
  const inv = P.inverse(S);
  const a = inv.map((row) => sum(row.map((v, k) => v * mu[k])));
  const one = inv.map((row) => sum(row));
  const g = (sum(a) - lambda) / sum(one);
  const want = a.map((v, k) => (v - g * one[k]) / lambda);
  P.solve(mu, S, lo, hi, lambda).forEach((v, k) => close(v, want[k], 1e-6));
  // Long only, the best mix at 9% risk has 9% risk.
  const e = { mu, muBeta: mu, muAlpha: [0, 0, 0], Sigma: S, SA: S.map((row) => row.map(() => 0)) };
  const hit = P.atRisk(e, [0, 0, 0], [1, 1, 1], 9);
  close(P.stats(e, hit.x).vol, 9, 1e-4);
  close(sum(hit.x), 1, 1e-9);
  // A target above the riskiest mix's risk gives the highest-returning mix.
  assert.deepEqual(P.atRisk(e, [0, 0, 0], [1, 1, 1], 50).x, [0, 1, 0]);
});

test("desmoothing recovers returns smoothed by valuations, and leaves unsmoothed ones alone", () => {
  const rho = 0.4;
  const truth = wave(60, 2, 1.7, 0, 0.5);
  const seen = [];
  truth.forEach((v, t) => seen.push(t ? rho * seen[t - 1] + (1 - rho) * v : v));
  const back = P.desmooth(seen, rho);
  back.forEach((v, t) => close(v, truth[t], 1e-9));
  assert.ok(P.lag1(seen) > P.lag1(truth));
  assert.deepEqual(P.desmooth(seen, 0.05), seen);
  assert.equal(P.lag1(seen.slice(0, 20)), null);
});

test("Bayes-Stein means move part of the way to a common mean, and equal means do not move", () => {
  const S = [[4, 1, 0], [1, 9, 2], [0, 2, 16]];
  const j = P.jorion([0.5, 1.5, 0.2], S, 60);
  assert.ok(j.phi > 0 && j.phi <= 1);
  j.mu.forEach((v, k) => close(v, (1 - j.phi) * [0.5, 1.5, 0.2][k] + j.phi * j.mu0, 1e-12));
  P.jorion([1, 1, 1], S, 60).mu.forEach((v) => close(v, 1, 1e-12));
});

test("limits hold unlisted classes to their pace, listed ones to a step, and cash to its policy weight", () => {
  const policy = {
    ranges: { AE: [0, 40], PT: [0, 20], HF: [0, 20], IN: [5, 20], CH: [0, 25] },
    illiquid: ["PT", "IN"], semiLiquid: ["HF"], move: 2, saa: { current: { CH: 4, OP: 1 } },
  };
  const keys = ["AE", "PT", "HF", "IN", "CH", "OP"];
  const now = [38, 9, 10, 3, 5, 0.5];
  const step = P.bounds(keys, now, policy);
  const by = (list) => Object.fromEntries(list.map((x) => [x.key, x]));
  const s = by(step);
  assert.deepEqual([s.AE.lo, s.AE.hi, s.AE.why], [33, 40, "step"]);
  assert.deepEqual([s.PT.lo, s.PT.hi, s.PT.why], [7, 11, "liquidity"]);
  assert.deepEqual([s.HF.lo, s.HF.hi], [6, 14]);
  // Below its range and slow to buy: only as far as its pace allows, all towards the range.
  assert.deepEqual([s.IN.lo, s.IN.hi], [5, 5]);
  assert.deepEqual([s.CH.lo, s.CH.hi, s.CH.why], [4, 10, "reserve"]);
  // No range: within 10 points of policy.
  assert.deepEqual([s.OP.lo, s.OP.hi, s.OP.why], [0, 5.5, "step"]);
  const paced = by(P.bounds(keys, now, policy, "paced"));
  assert.deepEqual([paced.AE.lo, paced.AE.hi], [0, 40]);
  assert.deepEqual([paced.PT.lo, paced.PT.hi], [7, 11]);
  const free = by(P.bounds(keys, now, policy, "free"));
  assert.deepEqual([free.PT.lo, free.PT.hi], [0, 20]);
  assert.equal(free.CH.lo, 4);
});

test("the assumptions' horizon is read from a number or a description", () => {
  assert.equal(P.horizonOf(7), 7);
  assert.equal(P.horizonOf("Pathway: the first 10 years"), 10);
  assert.equal(P.horizonOf(null), P.HORIZON);
});

// A made-up fund: five classes over 72 months, with the IRMP's ranges, pace and assumptions for four of them.
function fund() {
  const T = 72;
  const months = Array.from({ length: T }, (_, k) => `${2019 + Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}`);
  const spec = [
    ["AE", "Australian equities", "Equities", 20, 0.7, 4, 0.9],
    ["IE", "International equities", "Equities", 35, 0.8, 3.5, 1.3],
    ["PT", "Property", "Real assets", 15, 0.5, 1.2, 0.5],
    ["HF", "Hedge funds", "Alternatives", 20, 0.45, 0.8, 2.1],
    ["CH", "Cash", "Defensive", 10, 0.25, 0.05, 0.3],
  ];
  const classes = spec.map(([key, name, family, w, mean, size, freq], j) => {
    const b = wave(T, size, freq, j, mean);
    const a = wave(T, 0.15 + 0.05 * j, 2.7 - 0.3 * j, j * 0.6, 0.02 * (j - 1));
    return { key, name, family, w: months.map(() => w), b, r: b.map((v, t) => v + a[t]) };
  });
  // A smoothed property series, so it is desmoothed.
  const pt = classes[2];
  pt.r = pt.r.map((v, t, all) => (t ? 0.5 * all[t - 1] + 0.5 * v : v));
  const keys = ["AE", "IE", "PT", "HF", "CH"];
  return {
    months, attributionFrom: months[0],
    bases: { 505: { total: { bmv: months.map(() => 1e10) }, attribution: { classes } } },
    policy: {
      ranges: { AE: [10, 30], IE: [25, 45], PT: [5, 20], HF: [10, 25], CH: [0, 20] },
      illiquid: ["PT"], semiLiquid: ["HF"], move: 2,
      cma: {
        horizon: "10 years", keys, ret: [7, 7.5, 6, 5.5, 3], vol: [16, 15, 10, 5, 1],
        corr: [[1, 0.6, 0.4, 0.3, 0], [0.6, 1, 0.4, 0.3, 0], [0.4, 0.4, 1, 0.2, 0], [0.3, 0.3, 0.2, 1, 0], [0, 0, 0, 0, 1]],
      },
      saa: { current: { AE: 20, IE: 35, PT: 15, HF: 20, CH: 10 }, destination: { AE: 18, IE: 37, PT: 15, HF: 20, CH: 10 } },
    },
  };
}

test("a plan keeps the fund's total, every limit and its seed, and both lenses run", () => {
  const data = fund();
  const i = data.months.length - 1;
  assert.deepEqual(P.lenses(data), ["irmp", "record"]);
  for (const lens of P.lenses(data)) {
    const inp = P.build(data, "505", i, lens);
    assert.equal(inp.lens, lens);
    assert.deepEqual(inp.keys, ["AE", "IE", "PT", "HF", "CH"]);
    assert.ok(inp.desmoothed.includes("PT"));
    const p = P.plan(inp, 8, 7);
    close(sum(p.moves.map((m) => m.suggest)), inp.s, 1e-6);
    close(sum(p.moves.map((m) => m.best)), inp.s, 1e-6);
    p.moves.forEach((m) => {
      assert.ok(m.suggest >= m.lo - 1e-6 && m.suggest <= m.hi + 1e-6, `${m.key} ${m.suggest} outside ${m.lo}-${m.hi}`);
      assert.ok(m.agree === null || (m.agree >= 0 && m.agree <= 1));
    });
    const pt = p.moves.find((m) => m.key === "PT");
    assert.ok(Math.abs(pt.suggest - 15) <= 2 + 1e-6);
    // The best mix at today's risk returns at least as much as today's, and freeing every limit costs nothing.
    assert.ok(p.best.geo >= p.now.geo - 1e-9);
    assert.ok(p.liquidity.geo >= -1e-6);
    assert.ok(p.odds.better >= 0 && p.odds.better <= 1 && p.odds.low <= p.odds.high);
    close(p.best.vol, p.now.vol, 1e-3);
    assert.deepEqual(P.plan(inp, 8, 7).suggest.x, p.suggest.x);
  }
  // Without assumptions only the record lens is on offer, and a class the assumptions miss is held where it is.
  assert.deepEqual(P.lenses({ ...data, policy: { ...data.policy, cma: null } }), ["record"]);
  const fewer = fund();
  fewer.policy.cma = { ...fewer.policy.cma, keys: ["AE", "IE", "PT", "HF"], ret: [7, 7.5, 6, 5.5], vol: [16, 15, 10, 5] };
  fewer.policy.cma.corr = fewer.policy.cma.corr.slice(0, 4).map((row) => row.slice(0, 4));
  const held = P.build(fewer, "505", i, "irmp");
  assert.deepEqual(held.fixed.map((f) => f.key), ["CH"]);
});

test("the active-risk budget shares add to one, with no share for classes that lose money", () => {
  const data = fund();
  const rows = P.budget(P.build(data, "505", data.months.length - 1, "irmp"));
  close(sum(rows.map((r) => r.share)), 1, 1e-12);
  close(sum(rows.map((r) => r.fair)), 1, 1e-12);
  rows.filter((r) => r.ir <= 0).forEach((r) => assert.equal(r.fair, 0));
  rows.forEach((r) => close(r.gap, r.fair - r.share, 1e-12));
});
