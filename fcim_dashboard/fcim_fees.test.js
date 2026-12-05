// Run from this folder with: node --test
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const F = require("./fcim_fees.js");
const R = require("./fcim_risk.js");

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
const wave = (n, size, phase = 0) => Array.from({ length: n }, (_, k) => size * Math.sin(k * 1.3 + phase) + size * 0.2);
// Made-up months and figures: 48 months from July 2022, a 1% a month benchmark, net alpha that wobbles around a
// small positive figure, a fee of 0.03% a month and an allowance of 0.01% a month.
const months = Array.from({ length: 48 }, (_, k) => `${2022 + Math.floor((6 + k) / 12)}-${String(((6 + k) % 12) + 1).padStart(2, "0")}`);
const b = months.map((_, k) => 1 + 0.5 * Math.sin(k));
const a = wave(48, 0.2, 1);
const r = b.map((v, k) => v + a[k]);
const fee = months.map(() => 0.03);
const allow = months.map(() => 0.01);
const bmv = months.map((_, k) => 1e9 + k * 1e7);

test("windows run from July, the last 12 or 36 months, or the whole fee history, and never before it", () => {
  const i = months.indexOf("2026-03");
  assert.deepEqual(F.windowOf("fytd", months, i, 0), { key: "fytd", i0: months.indexOf("2025-07"), i1: i, n: 9, short: false });
  assert.equal(F.windowOf("1y", months, i, 0).i0, i - 11);
  assert.equal(F.windowOf("3y", months, i, 0).n, 36);
  assert.equal(F.windowOf("3y", months, i, 10), null);
  assert.deepEqual(F.windowOf("all", months, i, 10), { key: "all", i0: 10, i1: i, n: i - 9, short: false });
  // A financial year that started before the fee history runs from its first month, and says so.
  const late = F.windowOf("fytd", months, months.indexOf("2022-09"), months.indexOf("2022-08"));
  assert.equal(late.n, 2);
  assert.equal(late.short, true);
});

test("net alpha = gross alpha - fee + allowance each year, and dollars add up the same way", () => {
  const x = F.figures({ r, b, bmv }, { fee, allow }, 12, 47);
  assert.equal(x.n, 36);
  close(x.net, x.gross - x.fee + x.allowance);
  close(x.net, R.annualise(r.slice(12)) - R.annualise(b.slice(12)));
  close(x.fee, R.annualise(r.slice(12).map((v) => v + 0.03)) - R.annualise(r.slice(12)));
  close(x.dollars.gross, x.dollars.net + x.dollars.fee - x.dollars.allow);
  close(x.dollars.fee, bmv.slice(12).reduce((s, v) => s + 0.0003 * v, 0), 1e-3);
  close(x.perYear.fee, x.dollars.fee / 3, 1e-6);
  close(x.te, R.sd(a.slice(12)) * Math.sqrt(12));
  close(x.se, x.te / Math.sqrt(3));
  close(x.tFee, (x.gross - x.fee) / x.se);
  close(x.breakEven, x.fee / x.te);
  close(x.prove, Math.pow((2 * x.te) / x.gross, 2));
  // The refresh's own fee dollars win over value times rate.
  const own = F.figures({ r, b, bmv }, { fee, allow, dollars: months.map(() => 5) }, 12, 47);
  assert.equal(own.dollars.fee, 180);
});

test("months without a return, benchmark or fee are left out", () => {
  const gap = fee.map((v, k) => (k === 20 ? null : v));
  const rr = r.map((v, k) => (k === 30 ? null : v));
  const x = F.figures({ r: rr, b, bmv }, { fee: gap, allow }, 12, 47);
  assert.equal(x.n, 34);
  assert.ok(!x.at.includes(20) && !x.at.includes(30));
  assert.equal(F.figures({ r, b, bmv }, { fee: fee.map(() => null), allow }, 0, 47).n, 0);
});

test("verdicts need three years of figures, judge gross alpha against the fee, and colour only clear evidence", () => {
  const base = { n: 36, fee: 0.3, se: 0.5 };
  assert.equal(F.verdict({ ...base, n: 35, gross: 2, tFee: 4 }).key, "early");
  assert.equal(F.verdict({ ...base, fee: 0.02, gross: 1, tFee: 2 }).key, "cheap");
  const earning = F.verdict({ ...base, gross: 2, tFee: 3.4 });
  assert.equal(earning.key, "earning");
  assert.equal(earning.tone, "ahead");
  assert.equal(earning.grade.key, "strong");
  assert.equal(F.verdict({ ...base, gross: 0.4, tFee: 0.2 }).tone, "");
  const partial = F.verdict({ ...base, gross: 0.1, tFee: -2.1 });
  assert.equal(partial.key, "partial");
  assert.equal(partial.tone, "behind");
  assert.equal(F.verdict({ ...base, gross: -0.3, tFee: -1.2 }).key, "none");
  assert.equal(F.verdict({ ...base, gross: -0.3, tFee: -1.2 }).tone, "");
});

test("a fee is hard to earn back when the information ratio needed just to cover it is above 0.5", () => {
  const steady = b.map((v, k) => v + 0.01 * Math.sin(k));
  const x = F.figures({ r: steady, b, bmv }, { fee, allow }, 12, 47);
  assert.ok(x.breakEven > F.HARD);
  assert.equal(x.hard, true);
  const loose = b.map((v, k) => v + 1.5 * Math.sin(k * 1.3));
  assert.equal(F.figures({ r: loose, b, bmv }, { fee, allow }, 12, 47).hard, false);
});

test("a short record's alpha is shrunk towards no skill, and less so the longer it runs", () => {
  close(F.shrink(3), (0.09 * 3) / (0.09 * 3 + 1));
  assert.ok(F.shrink(10) > F.shrink(3));
  assert.equal(F.shrink(0), 0);
  const e = F.expectNet(2, 1, 4, 0.3, 0.1);
  close(e.mean, F.shrink(4) * 2 - 0.2);
  close(e.spread, Math.sqrt(F.shrink(4)));
  close(e.above, F.normal(e.mean / e.spread));
  close(F.normal(0), 0.5, 1e-7);
  close(F.normal(1.959964), 0.975, 1e-6);
  close(F.normal(-1), 1 - F.normal(1), 1e-7);
});

test("the whole record takes the fee window's fee and checks both halves agree", () => {
  const fw = F.figures({ r, b, bmv }, { fee, allow }, 12, 47);
  const rec = F.record({ r, b }, 0, 47, fw);
  assert.equal(rec.n, 48);
  close(rec.gross, rec.net + fw.fee - fw.allowance);
  assert.equal(rec.halves.length, 2);
  assert.equal(rec.steady, Math.sign(rec.halves[0]) === Math.sign(rec.halves[1]) && Math.sign(rec.halves[0]) === Math.sign(rec.net));
  assert.equal(F.record({ r: [1], b: [1] }, 0, 0, fw).n, 1);
  assert.equal(F.record({ r: r.slice(0, 20), b: b.slice(0, 20) }, 0, 19, null).halves, null);
});

test("the table joins fee figures to net figures by key and shares out the fee dollars", () => {
  const basis = {
    total: { r, b, bmv: bmv.map((v) => v * 3) },
    attribution: { classes: [{ key: "AE", r, b, bmv }, { key: "IE", r: b, b, bmv: bmv.map((v) => v * 2) }] },
  };
  const fees = {
    total: { fee, allow, dollars: null },
    classes: [
      { key: "AE", name: "Australian equities", family: "growth", fee, allow },
      { key: "IE", name: "International equities", family: "growth", fee, allow: months.map(() => 0) },
      { key: "ZZ", name: "Gone", family: "growth", fee, allow },
    ],
  };
  const t = F.table(basis, fees, { i0: 12, i1: 47 });
  assert.deepEqual(t.rows.map((x) => x.key), ["AE", "IE"]);
  close(t.rows[0].share + t.rows[1].share, 1);
  close(t.rows[1].share, 2 / 3, 1e-3);
  close(t.rows[1].fig.net, 0);
  assert.equal(t.total.n, 36);
});

test("running dollars start at zero the month before the window and carry over gaps", () => {
  const gap = fee.map((v, k) => (k === 14 ? null : v));
  const c = F.cumulative({ r, b, bmv }, { fee: gap, allow }, 12, 16, 48);
  assert.equal(c.fee[11], 0);
  assert.equal(c.fee[10], null);
  assert.equal(c.fee[17], null);
  close(c.fee[14], c.fee[13]);
  close(c.fee[16], [12, 13, 15, 16].reduce((s, k) => s + 0.0003 * bmv[k], 0), 1e-3);
  close(c.gross[16], c.net[16] + c.fee[16] - [12, 13, 15, 16].reduce((s, k) => s + 0.0001 * bmv[k], 0), 1e-3);
});

test("the waterfall runs from alpha before fees, less fees, plus the allowance, to net alpha", () => {
  const w = F.waterfall({ gross: 0.5, fee: 0.25, allowance: 0.05, net: 0.3 });
  assert.deepEqual(w.map((x) => x.key), ["gross", "fee", "allow", "total"]);
  close(w[2].end, 0.3);
  assert.equal(w[3].start, 0);
  close(w[3].end, 0.3);
});
