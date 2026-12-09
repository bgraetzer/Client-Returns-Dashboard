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

test("a tile's line draws each reference level it is given, and keeps them in view", () => {
  const svg = G.spark({ series: [{ v: [80, 85, 90], dot: true }], i0: 0, i1: 2, W: 100, H: 40, zero: false,
    refs: [{ v: 100, cls: "spark-limit" }, { v: 70, cls: "spark-amber" }] });
  const y = (cls) => Number(svg.match(new RegExp(`class="${cls}"[^>]*y1="([\\d.]+)"`))[1]);
  // The limit sits above the line and the share that calls for a look below it, both inside the drawing.
  assert.ok(y("spark-limit") >= 0 && y("spark-limit") < y("spark-amber") && y("spark-amber") <= 40);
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

test("lines are named at their ends, never closer than a line of text, with a dot each on the cross", () => {
  const scale = { min: 0, max: 4, ticks: [0, 2, 4] };
  const series = [
    { v: [1, 2, 2.00], cls: "line-return", label: "3 years", dot: "dot-return" },
    { v: [1, null, 2.05], cls: "line-thin", label: "1 year", dot: "dot-thin" },
    { v: [null, null, null], cls: "line-dash", label: "5 years", dot: "dot-dash" },
  ];
  const { svg, geom } = G.lines({ series, i0: 0, i1: 2, W: 300, H: 120, scale, ticks: [] });
  const ys = [...svg.matchAll(/class="end-label[^"]*" x="[\d.]+" y="([\d.]+)"/g)].map((m) => Number(m[1]));
  assert.equal(ys.length, 2, "a line with no figures is not named");
  assert.ok(Math.abs(ys[0] - ys[1]) >= 12);
  assert.ok(geom.m.r > G.M.r, "the right margin makes room for the names");
  assert.equal((svg.match(/class="line-thin" d="M[^"]*M/g) || []).length, 1, "a missing month breaks the line");
  assert.deepEqual([...svg.matchAll(/<circle class="(dot-\w+)" data-k="(\d)"/g)].map((m) => m[1] + m[2]), ["dot-return0", "dot-thin1", "dot-dash2"]);
});

test("a drawdown hangs from zero, and its deepest fall is named with a true minus sign", () => {
  const { svg, geom, deepest } = G.underwater({
    series: [{ v: [0, -1.2, -3.4, null, -0.5, 0], cls: "line-return", area: "dd-area" }], i0: 0, i1: 5, W: 300, H: 140, ticks: [],
  });
  assert.equal(geom.scale.max, 0);
  assert.ok(geom.scale.min <= -3.4);
  assert.equal(deepest, 2);
  assert.match(svg, /class="label-dd"[^>]*>\u22123\.4%</);
  assert.equal((svg.match(/class="dd-area" d="[^"]*Z/g) || []).length, 1);
  assert.equal((svg.match(/Z/g) || []).length, 2, "the area closes once on each side of the missing month");
  const flat = G.underwater({ series: [{ v: [0, 0, 0], cls: "line-return" }], i0: 0, i1: 2, W: 300, H: 140, ticks: [] });
  assert.equal(flat.deepest, null);
  assert.ok(flat.geom.scale.min < 0, "a fund never below its high still gets a scale to hang from");
});

test("the correlation staircase draws each pair once, sized by strength and ringed when negative", () => {
  const rho = [[1], [0.81, 1], [-0.25, null, 1]];
  const { svg, geom } = G.dotMatrix({ labels: ["A", "B", "C"], rho, W: 200 });
  assert.equal(geom.cells.length, 3);
  assert.equal((svg.match(/class="m-pos"/g) || []).length, 1);
  assert.equal((svg.match(/class="m-neg"/g) || []).length, 1);
  assert.equal((svg.match(/class="m-none"/g) || []).length, 1, "a pair without a figure shows a dash, not a dot");
  const r = (cls) => Number(svg.match(new RegExp(`class="${cls}" cx="[\\d.]+" cy="[\\d.]+" r="([\\d.]+)"`))[1]);
  assert.ok(Math.abs(r("m-pos") / r("m-neg") - Math.sqrt(0.81 / 0.25)) < 0.02, "a dot's area, not its width, follows the figure");
  assert.deepEqual([...svg.matchAll(/data-p="(\d)"/g)].map((m) => m[1]), ["1", "2"], "rows start at the second series");
});

test("a source's tracking error bar shows its contribution inside its scaled figure, and a negative one runs left", () => {
  const scale = { min: -1, max: 3, ticks: [-1, 0, 1, 2, 3] };
  const bar = G.teBar({ scaled: 2, contribution: 1, scale, cls: "fam-equities", W: 112 });
  assert.match(bar, /class="te-scaled fam-equities" x="31\.0" y="3\.5" width="50\.0"/);
  assert.match(bar, /class="te-part fam-equities" x="31\.0" y="7" width="25\.0"/);
  assert.match(G.teBar({ scaled: 0.4, contribution: -0.5, scale, cls: "fam-cash", W: 112 }), /class="te-part fam-cash" x="18\.5" y="7" width="12\.5"/);
});

test("the risk map draws information-ratio rays and names each point clear of the others", () => {
  const points = [{ x: 1, y: 0.5, label: "Equities" }, { x: 1.02, y: 0.52, label: "Property" }, { x: 3, y: -1, label: "Cash" }];
  const { svg, geom } = G.scatter({ points, W: 400, H: 260, rays: [0.5, -0.5] });
  assert.equal(geom.at.length, 3);
  assert.equal((svg.match(/class="ray"/g) || []).length, 2);
  const boxes = [...svg.matchAll(/class="label-pt" x="([\d.]+)" y="([\d.]+)">([^<]+)</g)].map((m) => [Number(m[1]), Number(m[2]), m[3]]);
  assert.ok(boxes.length >= 2);
  for (let a = 0; a < boxes.length; a++) {
    for (let b = a + 1; b < boxes.length; b++) {
      const apart = Math.abs(boxes[a][1] - boxes[b][1]) >= 12 || Math.abs(boxes[a][0] - boxes[b][0]) >= 40;
      assert.ok(apart, `${boxes[a][2]} and ${boxes[b][2]} do not overlap`);
    }
  }
});

test("a point off the risk map's scale sits on the plot's edge", () => {
  const points = [{ x: 1, y: 0.5 }, { x: 2, y: -1 }, { x: 3.4, y: -4.2, edgeX: 1, edgeY: -1, label: "Private equity" }];
  const { svg, geom } = G.scatter({ points, W: 400, H: 260 });
  assert.equal(geom.at[2].x, 400 - geom.m.r);
  assert.equal(geom.at[2].y, 260 - geom.m.b);
  assert.ok(geom.at[1].x < 400 - geom.m.r && geom.at[1].y < 260 - geom.m.b, "the others keep their places");
  assert.match(svg, />Private equity<\/text>/, "a dot in the corner is still named");
});

test("the fee map fits each point's whisker on its scale and draws the line where alpha just pays the fee", () => {
  const points = [{ x: 0.4, y: 0.6, se: 1.5, label: "Equities" }, { x: 0.8, y: -0.2, label: "Property" }];
  const { svg, geom } = G.scatter({ points, W: 400, H: 260, diagonal: "Alpha = fee" });
  assert.equal((svg.match(/class="whisker"/g) || []).length, 1, "only a point with a standard error has a whisker");
  assert.ok(geom.py(2.1) >= geom.m.t - 1e-9, "the whisker's top is on the plot");
  const [, x1, y1, x2, y2] = svg.match(/<line class="ray" x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/).map(Number);
  assert.ok(Math.abs(x1 - geom.px(0)) < 0.1 && Math.abs(y1 - geom.py(0)) < 0.1, "the line starts at zero");
  const v = (x2 - geom.px(0)) / (geom.px(1) - geom.px(0));
  assert.ok(Math.abs(geom.py(v) - y2) < 0.2, "and runs where alpha equals the fee");
  assert.match(svg, />Alpha = fee<\/text>/);
});

test("the frontier's scales fit its figures rather than starting at zero, and each curve is named", () => {
  const pts = [{ x: 8, y: 6 }, { x: 10, y: 7 }, { x: 12, y: 7.6 }];
  const { svg, geom } = G.frontier({
    curves: [{ pts, cls: "line-frontier", label: "Within limits" }], points: [{ x: 10, y: 6.5, label: "Today" }], W: 400, H: 260,
  });
  assert.ok(geom.px(0) < 0 && geom.px(8) > geom.m.l, "risk starts near its lowest figure, not at zero");
  assert.match(svg, /<path class="line-frontier" d="M[\d.]+ [\d.]+L/);
  assert.match(svg, />Within limits<\/text>/);
  assert.match(svg, />Today<\/text>/);
  assert.equal(geom.at.length, 1);
  assert.equal(G.frontier({ curves: [], points: [], W: 400, H: 260 }).geom, null, "nothing to draw");
});

test("a curve that turns down at its end is named above the line, not through it", () => {
  const pts = [{ x: 4, y: 5 }, { x: 8, y: 7 }, { x: 11, y: 7.1 }, { x: 14, y: 6.6 }];
  const label = "Ranges only";
  const { svg, geom } = G.frontier({ curves: [{ pts, cls: "line-frontier-wide", label }], W: 400, H: 260 });
  const [, bx, base] = svg.match(/class="label-ray" x="([\d.]+)" y="([\d.]+)">Ranges only</).map(Number);
  const right = bx + G.guessHalf(label) * 2;
  const q = pts.map((p) => [geom.px(p.x), geom.py(p.y)]);
  for (let k = 1; k < q.length; k++) {
    for (let j = 0; j <= 50; j++) {
      const x = q[k - 1][0] + ((q[k][0] - q[k - 1][0]) * j) / 50;
      const y = q[k - 1][1] + ((q[k][1] - q[k - 1][1]) * j) / 50;
      if (x > bx && x < right) assert.ok(y > base + 3, `the name clears the line at x ${x.toFixed(1)}`);
    }
  }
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
