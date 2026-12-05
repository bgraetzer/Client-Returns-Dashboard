// Run from this folder with: node --test
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const R = require("./fcim_risk.js");

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
// A made-up run of months: a wave for the benchmark and a smaller, out-of-step wave for net alpha.
const wave = (n, size, phase = 0) => Array.from({ length: n }, (_, k) => size * Math.sin(k * 1.3 + phase) + size * 0.2);

test("standard deviations and covariances are the sample kind, as the Vault uses", () => {
  close(R.sd([1, 2, 3, 4]), Math.sqrt(5 / 3));
  close(R.cov([1, 2, 3], [2, 4, 7]), 2.5);
  close(R.corr([1, 2, 3], [2, 4, 6]), 1);
  close(R.corr([1, 2, 3], [3, 2, 1]), -1);
  assert.equal(R.corr([1, 1, 1], [1, 2, 3]), null);
  assert.equal(R.sd([1]), null);
});

test("annualising compounds a run of months to a yearly rate", () => {
  close(R.annualise(new Array(12).fill(1)), (1.01 ** 12 - 1) * 100);
  close(R.annualise(new Array(24).fill(1)), (1.01 ** 12 - 1) * 100);
  close(R.annualise([10, -10]), (Math.pow(1.1 * 0.9, 6) - 1) * 100);
});

test("rolling tracking error, volatility and information ratio follow the Vault's method and need every month", () => {
  const b = wave(40, 2);
  const a = wave(40, 0.3, 2);
  const r = b.map((v, k) => v + a[k]);
  const roll = R.rolling(r, b);
  const k = 20;
  const rr = r.slice(k - 11, k + 1);
  const bb = b.slice(k - 11, k + 1);
  const te = R.sd(a.slice(k - 11, k + 1)) * Math.sqrt(12);
  close(roll.te1[k], te);
  close(roll.vol1[k], R.sd(rr) * Math.sqrt(12));
  close(roll.ir1[k], (R.annualise(rr) - R.annualise(bb)) / te);
  assert.equal(roll.te1[10], null);
  assert.equal(roll.te3[34], null);
  assert.ok(roll.te3[35] > 0);
  assert.equal(roll.te5[39], null);

  const gap = r.slice();
  gap[15] = null;
  const g = R.rolling(gap, b);
  for (let i = 15; i <= 26; i++) assert.equal(g.te1[i], null, `month ${i} spans the missing month`);
  assert.ok(g.te1[27] > 0);
  assert.equal(g.te1[14], roll.te1[14]);
});

test("windows end at the chosen month and must fit after the first month with figures", () => {
  assert.deepEqual(R.windowOf("3y", 50), { i0: 15, i1: 50, n: 36 });
  assert.deepEqual(R.windowOf("all", 50, 10), { i0: 10, i1: 50, n: 41 });
  assert.equal(R.windowOf("5y", 50, 0), null);
  assert.equal(R.windowOf("1y", 20, 10), null);
  assert.deepEqual(R.windowOf("1y", 21, 10), { i0: 10, i1: 21, n: 12 });
});

test("a drawdown runs from the highest point so far, counting the start, and notes when it was made up", () => {
  const d = R.drawdown([10, -50, 20, 100, -10]);
  close(d.path[0], 0);
  close(d.path[1], -50);
  close(d.path[2], (1.1 * 0.5 * 1.2 / 1.1 - 1) * 100);
  close(d.deepest, -50);
  assert.equal(d.peak, 0);
  assert.equal(d.trough, 1);
  assert.equal(d.recovered, 3);
  close(d.now, -10);
  assert.equal(d.since, 3);

  const start = R.drawdown([-5, 2, 1]);
  assert.equal(start.peak, -1, "a fall in the first month runs from the start of the window");
  assert.equal(start.recovered, null);
  assert.equal(start.since, -1);

  const none = R.drawdown([1, 2, 3]);
  assert.equal(none.deepest, 0);
  assert.equal(none.peak, null);
  assert.equal(none.since, null);
});

test("net alpha's drawdown uses the fund's growth over the benchmark's", () => {
  const b = [5, -5, 3];
  assert.equal(R.drawdown(b, b).deepest, 0);
  const r = [5, -6, 3];
  close(R.drawdown(r, b).deepest, (0.94 / 0.95 - 1) * 100);
});

test("capture ratios compare geometric average months when the benchmark rose and fell", () => {
  const r = [2, -1, 4, -3];
  const b = [1, -2, 2, -2];
  close(R.capture(r, b, 1), ((Math.sqrt(1.02 * 1.04) - 1) / (Math.sqrt(1.01 * 1.02) - 1)) * 100);
  close(R.capture(r, b, -1), ((Math.sqrt(0.99 * 0.97) - 1) / (0.98 - 1)) * 100);
  assert.equal(R.capture([1, 2], [1, 2], -1), null);
});

test("the scorecard's figures agree with each other", () => {
  const b = wave(36, 2);
  const a = wave(36, 0.25, 1);
  const r = b.map((v, k) => v + a[k]);
  const rf = new Array(36).fill(0.3);
  const f = R.figures(r, b, rf);
  assert.equal(f.n, 36);
  close(f.alpha, f.rp - f.bp);
  close(f.ir, f.alpha / f.te);
  close(f.te, R.sd(a) * Math.sqrt(12));
  close(f.sharpeR, (f.rp - R.annualise(rf)) / f.volR);
  close(f.beta, R.cov(r, b) / R.cov(b, b));
  close(f.r2, f.corr ** 2);
  close(f.best.v, Math.max(...a));
  close(f.worst.v, Math.min(...a));
  close(f.hit, a.filter((v) => v > 0).length / 36);
  assert.equal(R.figures([1], [1]), null);
  assert.equal(R.figures(r, b).sharpeR, null);
});

test("a holding needs 12 months with a return and a benchmark, which need not run unbroken", () => {
  const b = wave(30, 1.5);
  const r = b.map((v, k) => (k % 3 === 0 ? null : v + 0.1));
  const h = R.holding(r, b, 0, 29);
  assert.equal(h.n, 20);
  assert.equal(h.at[0], 1);
  assert.ok(h.te < 1e-9);
  assert.deepEqual(R.holding(r, b, 0, 15), { n: 10, at: [1, 2, 4, 5, 7, 8, 10, 11, 13, 14] });
});

test("contributions to tracking error add up to it, and diversification is never below zero", () => {
  const x = wave(36, 0.4, 0);
  const y = wave(36, 0.3, 0.5);
  const z = x.map((v) => -0.5 * v);
  const alpha = x.map((v, k) => v + y[k] + z[k]);
  const s = R.split([x, y, z], alpha);
  close(s.contribution, s.te);
  close(s.te, R.sd(alpha) * Math.sqrt(12));
  close(s.rows.reduce((t, row) => t + row.share, 0), 1);
  assert.ok(s.rows.every((row) => row.diversification >= 0));
  close(s.diversification, s.scaled - s.te);
  assert.ok(s.rows[2].contribution < 0, "a part that leans against the rest takes tracking error away");

  const same = R.split([x, x], x.map((v) => 2 * v));
  close(same.diversification, 0);
  close(same.rows[0].corr, 1);
});

test("correlations need 12 shared months", () => {
  const x = wave(20, 1);
  const y = x.map((v) => 2 * v + 1);
  const z = x.map((v, k) => (k < 10 ? -v : null));
  const m = R.matrix([x, y, z], 0, 19);
  close(m.rho[1][0], 1);
  assert.equal(m.rho[2][0], null);
  assert.equal(m.count[2][0], 10);
  assert.equal(m.rho[2][2], null);
  close(R.averagePair(m.rho).mean, 1);
  assert.equal(R.averagePair([[1]]), null);
});

test("sources of net alpha add up to it, with a row for the month VIF was funded only when it is in the window", () => {
  const total = { r: [1, 2, 0.5, -1], b: [0.8, 2.2, 0.4, -1.3] };
  const classes = [
    { key: "AE", a: [0.1, -0.2, null, 0.2], w: [50, 50, null, 40] },
    { key: "OV", a: [0.02, 0.01, 0.03, 0], w: [1, 1, 1, 1] },
  ];
  const month = { allocation: [0.05, 0.02, 0.01, 0.04], vif: [null, 0.03, null, null] };
  const basis = { total, attribution: { classes, month } };
  const all = R.sources(basis, 0, 3);
  assert.deepEqual(all.rows.map((row) => row.key), ["AE", "OV", "allocation", "vif", "rest"]);
  close(all.rows[0].w, 35);
  for (let k = 0; k < 4; k++) close(all.rows.reduce((s, row) => s + row.v[k], 0), all.alpha[k], 1e-12);
  assert.deepEqual(R.sources(basis, 2, 3).rows.map((row) => row.key), ["AE", "OV", "allocation", "rest"]);
});

// Ties the page's working to the refreshed data. Skipped on computers without data/fcim_data.json.
const DATA_FILE = path.join(__dirname, "data", "fcim_data.json");
test("refreshed data: the page's rolling risk matches the refresh, and contributions add up", { skip: !fs.existsSync(DATA_FILE) && "no refreshed data on this computer" }, () => {
  const d = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  assert.ok(d.risk && d.risk.total, "the refresh wrote risk figures");
  const part = new Set((d.provisional || []).filter((p) => !p.complete).map((p) => d.months.indexOf(p.month)));
  const first = d.months.indexOf(d.attributionFrom);
  let compared = 0;
  for (const key of ["509", "505"]) {
    const t = d.bases[key].total;
    const blank = (v) => v.map((x, i) => (part.has(i) ? null : x));
    const roll = R.rolling(blank(t.r), blank(t.b));
    for (const [k, want] of Object.entries(d.risk.total[key])) {
      // The data file rounds monthly returns to 6 decimal places, which an information ratio magnifies.
      const tol = k.startsWith("ir") ? 2e-5 : 2e-6;
      want.forEach((w, i) => {
        const got = roll[k][i];
        if (w === null) return assert.equal(got, null, `${key} ${k} ${d.months[i]}`);
        compared += 1;
        close(got, w, tol);
      });
    }
    const last = d.months.length - 1 - (part.has(d.months.length - 1) ? 1 : 0);
    for (const win of ["1y", "3y", "5y", "all"]) {
      const w = R.windowOf(win, last, first);
      if (!w) continue;
      const src = R.sources(d.bases[key], w.i0, w.i1);
      const s = R.split(src.rows.map((row) => row.v), src.alpha);
      close(s.contribution, s.te, 1e-9);
      assert.ok(s.rows.every((row) => row.diversification >= 0));
      if (win !== "all") close(s.te, roll[`te${win[0]}`][last], 1e-9);
    }
  }
  assert.ok(compared > 1000, `only ${compared} figures compared`);
});
