// Run from this folder with: node --test
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const G = require("./fcim_charts.js");

const px = (j) => j * 10;
const py = (v) => 100 - v * 10;

test("shading splits where the lines cross and stops at a gap", () => {
  const out = G.bandPaths([2, 3, 1, 0, null, 2, 3], [1, 1, 2, 2, 1, 1, 1], 0, 6, px, py);
  assert.deepEqual(out.match(/band-(ahead|behind)/g), ["band-ahead", "band-behind", "band-ahead"]);
  assert.match(out, /L16\.7 /, "the crossing is interpolated two thirds of the way from the second month to the third");
});

test("net alpha bars take the statement's word for their tone and mark the chosen month", () => {
  const months = ["2025-11", "2025-12", "2026-01", "2026-02"];
  const { svg, geom } = G.alphaBars({ months, alpha: [0.3, -0.06, 0.01, null], i0: 0, i1: 3, sel: 1, W: 400, H: 160 });
  const bars = [...svg.matchAll(/class="bar bar-(\w+)( is-current)?" data-j="(\d)"/g)].map((m) => [m[3], m[1], !!m[2]]);
  assert.deepEqual(bars, [["0", "ahead", false], ["1", "behind", true], ["2", "even", false]]);
  assert.match(svg, />2026<\/text>/);
  assert.match(svg, /class="sel-mark"/);
  assert.equal(geom.slot, (400 - geom.m.l - geom.m.r) / 4);
});

test("the legend is asked to key only what is drawn and not named on the chart", () => {
  const scale = { min: 0, max: 4, ticks: [0, 2, 4] };
  const ahead = G.lineBand({ a: [2, 3, 3.5], o: [1, 1.5, 2], i0: 0, i1: 2, W: 120, H: 120, scale, ticks: [] });
  assert.equal(ahead.unnamed.has("behind"), false);
  assert.match(ahead.svg, /class="line-return"/);
  const empty = G.lineBand({ a: [null, null], o: [null, null], i0: 0, i1: 1, W: 300, H: 160, scale, ticks: [] });
  assert.deepEqual([...empty.unnamed], []);
});

test("provisional months are hatched in the bar charts, and the line charts shade the stretch into them", () => {
  const months = ["2026-09", "2026-10", "2026-11"];
  const prov = (j) => j === 2;
  const hatches = (svg) => (svg.match(/class="hatch"/g) || []).length;
  assert.equal(hatches(G.alphaBars({ months, alpha: [0.1, -0.2, 0.3], i0: 0, i1: 2, sel: 2, W: 300, H: 160, prov }).svg), 1);
  assert.equal(hatches(G.alphaBars({ months, alpha: [0.1, -0.2, 0.3], i0: 0, i1: 2, sel: 2, W: 300, H: 160 }).svg), 0);
  const twelve = (v) => Array.from({ length: 12 }, (_, k) => (k < 3 ? v + k : null));
  const paired = G.pairedBars({ r: twelve(1), b: twelve(0.5), start: "2026-07", W: 400, H: 200, prov });
  assert.equal(hatches(paired.svg), 2, "both the return and benchmark bars of the provisional month");
  assert.equal(hatches(G.alphaStrip({ alpha: [0.07, -0.2, 0.3], i0: 0, i1: 2, px: (j) => 40 + j * 20, m: { l: 40, r: 12 }, W: 112, prov }).svg), 1);

  const scale = { min: 0, max: 4, ticks: [0, 2, 4] };
  const base = { a: [0, 1, 2, 3], o: [0, 1, 1.5, 2], i0: 0, i1: 3, W: 160, H: 120, scale, ticks: [] };
  const line = G.lineBand({ ...base, zone: [2, 3] });
  const [, x, w] = line.svg.match(/class="prov-zone" x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/).map(Number);
  assert.equal(x, Number(line.geom.px(2).toFixed(1)));
  assert.equal(w, Number((line.geom.px(3) - line.geom.px(2)).toFixed(1)));
  assert.ok(line.unnamed.has("provisional"), "the legend is asked to key the shading");
  assert.doesNotMatch(G.lineBand(base).svg, /prov-zone/);
  assert.doesNotMatch(G.lineBand({ ...base, to: 2, zone: [2, 3] }).svg, /prov-zone/, "nothing is shaded past the last point drawn");
});

test("waterfall rows are toned by the sign shown, with net alpha drawn from zero", () => {
  const scale = { min: -1, max: 1 };
  assert.match(G.waterfallBar({ kind: "selection", start: 0.2, end: -0.3 }, scale, 200), /wf wf-behind"/);
  assert.match(G.waterfallBar({ kind: "rounding", start: -0.3, end: -0.301 }, scale, 200), /wf wf-even"/);
  const total = G.waterfallBar({ kind: "total", start: 0, end: 0.4 }, scale, 200);
  assert.match(total, /wf wf-ahead wf-total"/);
  assert.doesNotMatch(total, /wf-link/);
  assert.equal(G.classBar({ v: null, scale, cls: "wf wf-even", W: 112 }), "");
  assert.match(G.classBar({ v: -0.5, scale, cls: "wf wf-behind", W: 112 }), /<rect class="wf wf-behind" x="31\.0" y="4" width="25\.0"/,
    "a figure below zero runs left from the zero line");
});

test("rolling net alpha is toned by the longer periods' steps, and the record can carry a named average", () => {
  const px = (j) => 40 + j * 20;
  const strip = G.alphaStrip({ alpha: [0.07, -0.2, null], i0: 0, i1: 2, px, m: { l: 40, r: 12 }, W: 112 });
  assert.deepEqual(strip.svg.match(/bar bar-\w+/g), ["bar bar-even", "bar bar-behind"]);
  const months = ["2026-01", "2026-02", "2026-03"];
  const wide = G.alphaBars({ months, alpha: [0.1, 0.2, 0.3], mean: [null, 0.15, 0.25], i0: 0, i1: 2, sel: 2, W: 700, H: 200 });
  assert.match(wide.svg, /class="line-mean"/);
  assert.match(wide.svg, /class="label-mean"[^>]*>12-month average</);
  const narrow = G.alphaBars({ months, alpha: [0.1, 0.2, 0.3], mean: [null, 0.15, 0.25], i0: 0, i1: 2, sel: 2, W: 300, H: 200 });
  assert.doesNotMatch(narrow.svg, /label-mean/);
});

test("the chosen month's mark sits clear of the average line when the line runs above its bar", () => {
  const months = ["2026-01", "2026-02"];
  const H = 200;
  const { svg, geom } = G.alphaBars({ months, alpha: [0.4, -0.3], mean: [null, 0.2], i0: 0, i1: 1, sel: 1, W: 300, H });
  const { m, scale } = geom;
  const py = (v) => m.t + ((scale.max - v) / (scale.max - scale.min)) * (H - m.t - m.b);
  const tip = Number(svg.match(/class="sel-mark" d="M[\d.]+ ([\d.]+)/)[1]);
  assert.ok(tip <= py(0.2) - 2, "the mark's tip is above the average line and its halo");
});
