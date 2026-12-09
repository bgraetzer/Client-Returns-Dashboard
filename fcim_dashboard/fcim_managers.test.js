// Run from this folder with: node --test
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("./fcim_calc.js");
const R = require("./fcim_risk.js");
const M = require("./fcim_managers.js");

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
const sum = (x) => x.reduce((s, v) => s + v, 0);

// Made-up months and figures: 90 months from July 2019, manager lines from October 2019 to September 2026, three
// asset classes (two listed, one with an absolute benchmark) and six lines under four parents:
//   0 Alpha mandate (AE, own benchmark 0.05 a month above the class's, a visible fee of 0.06% a month)
//   1 Alpha co-investment (PT, the class benchmark, fee inside the unit price so none shows)
//   2 Beta mandate (AE, steady alpha of 0.1 a month, a visible fee of 0.02% a month)
//   3 Beta fund (IE, from month 60 only, no gross figure)
//   4 VFMC strategy (IE, its own benchmark 0.1 a month below the class's, no fee)
//   5 Flows and timing (AE, structure)
const N = 90;
const months = Array.from({ length: N }, (_, k) => C.addMonths("2019-07", k));
const S = 3;
const E = 86;
const Bk = {
  AE: months.map((_, t) => 1 + 0.8 * Math.sin(t)),
  IE: months.map((_, t) => 0.9 + 0.7 * Math.cos(t)),
  PT: months.map((_, t) => 0.6 + 0.1 * Math.sin(0.3 * t)),
};
const spec = [
  { name: "Alpha mandate", parent: 0, cls: "AE", kind: "mandate", s: S, e: E, w: (t) => 10 + 0.01 * t, r: (t) => Bk.AE[t] + 0.15 + 0.3 * Math.sin(1.7 * t), b: (t) => Bk.AE[t] + 0.05, fee: 0.06 },
  { name: "Alpha co-investment", parent: 0, cls: "PT", kind: "fund", s: S, e: E, w: () => 3, r: (t) => Bk.PT[t] + 0.2 * Math.sin(0.9 * t), b: (t) => Bk.PT[t], fee: 0 },
  { name: "Beta mandate", parent: 1, cls: "AE", kind: "mandate", s: S, e: E, w: () => 8, r: (t) => Bk.AE[t] + 0.1 + 0.05 * Math.sin(2.1 * t), b: (t) => Bk.AE[t], fee: 0.02 },
  { name: "Beta fund", parent: 1, cls: "IE", kind: "fund", s: 60, e: E, w: () => 4, r: (t) => Bk.IE[t] + 0.4 * Math.sin(1.1 * t), b: (t) => Bk.IE[t], fee: null },
  { name: "VFMC strategy", parent: 2, cls: "IE", kind: "internal", s: S, e: E, w: () => 12, r: (t) => Bk.IE[t] - 0.05 + 0.1 * Math.sin(0.7 * t), b: (t) => Bk.IE[t] - 0.1, fee: 0 },
  { name: "Flows and timing", parent: 3, cls: "AE", kind: "structure", bucket: "Flows and timing", s: S, e: E, w: () => 0.5, c: (t) => 0.002 * Math.cos(t), b: (t) => Bk.AE[t], fee: null },
];
const parents = [
  { name: "Alpha Partners", short: "Alpha", kind: "external", mapped: true },
  { name: "Beta Capital", short: "Beta", kind: "external", mapped: true },
  { name: "VFMC", short: "VFMC", kind: "internal", mapped: true },
  { name: "Implementation and timing", short: "Implementation and timing", kind: "structure", mapped: true },
];
const lines = spec.map((x) => {
  const out = { name: x.name, parent: x.parent, cls: x.cls, kind: x.kind, bucket: x.bucket || null, how: "manager", entities: [], own: 1, hedged: 0, feeSeen: x.fee ? 1 : 0, s: x.s, w: [], c: [], v: [], r: [], b: [], f: [] };
  for (let t = x.s; t <= x.e; t++) {
    const w = x.w(t);
    const r = x.r ? x.r(t) : null;
    const c = x.c ? x.c(t) : (w / 100) * r;
    out.w.push(w);
    out.c.push(c);
    out.v.push(c - (w / 100) * Bk[x.cls][t]);
    out.r.push(r);
    out.b.push(x.b(t));
    out.f.push(x.fee === null ? null : (w / 100) * x.fee);
  }
  return out;
});
const at = (l, k, t) => (t >= l.s && t < l.s + l.w.length ? l[k][t - l.s] : null);
const classes = ["AE", "IE", "PT"].map((key) => {
  const mine = lines.filter((l) => l.cls === key);
  const w = months.map((_, t) => {
    const h = mine.filter((l) => at(l, "w", t) !== null);
    return h.length ? sum(h.map((l) => at(l, "w", t))) : null;
  });
  const c = months.map((_, t) => sum(mine.map((l) => at(l, "c", t) || 0)));
  const a = months.map((_, t) => (w[t] === null ? 0 : sum(mine.map((l) => at(l, "v", t) || 0))));
  return {
    key, name: { AE: "Australian equities", IE: "International equities", PT: "Property" }[key], family: key === "PT" ? "real" : "equities",
    w, c, r: w.map((x, t) => (x ? (c[t] * 100) / x : null)), b: w.map((x, t) => (x ? Bk[key][t] : null)), a,
    al: months.map((_, t) => 0.01 * Math.sin(0.4 * t + key.length)),
  };
});
const selection = months.map((_, t) => sum(classes.map((c) => c.a[t])));
const allocation = months.map((_, t) => sum(classes.map((c) => c.al[t])));
const mix = months.map((_, t) => 0.01 * Math.sin(t));
const rounding = months.map((_, t) => 0.001 * Math.cos(t));
const vif = months.map((_, t) => (t <= 10 ? 0.02 : 0));
const B = months.map((_, t) => 0.8 + 0.5 * Math.sin(0.5 * t));
const Rt = B.map((b, t) => b + selection[t] + allocation[t] + mix[t] + rounding[t] + vif[t]);
const chain = (x, i0, i1) => (R.growth(x.slice(i0, i1 + 1)) - 1) * 100;
const fy0 = (i) => months.indexOf(C.fyStart(months[i]));
const total = {
  r: Rt, b: B, bmv: months.map((_, t) => 1e10 + 1e7 * t),
  rFytd: Rt.map((_, i) => chain(Rt, fy0(i), i)), bFytd: B.map((_, i) => chain(B, fy0(i), i)),
  r1y: Rt.map((_, i) => (i >= 11 ? chain(Rt, i - 11, i) : null)), b1y: B.map((_, i) => (i >= 11 ? chain(B, i - 11, i) : null)),
  // The official three-year figures differ a little from the monthly chain, as the Vault's do.
  r3y: Rt.map((_, i) => (i >= 35 ? R.annualise(Rt.slice(i - 35, i + 1)) + 0.003 : null)), b3y: B.map((_, i) => (i >= 35 ? R.annualise(B.slice(i - 35, i + 1)) : null)),
};
const data = {
  months,
  managers: { from: months[S], to: months[E], basis: "505", parents, lines },
  bases: { 505: { total, attribution: { classes, month: { selection, allocation, mix, rounding, vif } } } },
};
const model = M.prep(data);

test("windows end at the last month the lines reach and never start before the first", () => {
  const w1 = M.windowOf(model, "1m", E);
  assert.equal(w1.i0, E);
  assert.equal(w1.n, 1);
  const late = M.windowOf(model, "1y", N - 1);
  assert.equal(late.i1, E);
  assert.equal(late.cut, true);
  // The first financial year began before the lines did, so it runs from their first month and says so.
  const short = M.windowOf(model, "fytd", months.indexOf("2019-12"));
  assert.deepEqual([short.i0, short.n, short.short], [S, 3, true]);
  const fy = M.windowOf(model, "fytd", E);
  assert.deepEqual([months[fy.i0], fy.n, fy.short, fy.pa], ["2026-07", 3, false, false]);
  assert.equal(M.windowOf(model, "3y", months.indexOf("2022-06")), null);
  assert.equal(M.windowOf(model, "3y", months.indexOf("2022-09")).i0, S);
  const all = M.windowOf(model, "all", E);
  assert.deepEqual([all.i0, all.n, all.pa], [S, E - S + 1, true]);
  // Risk runs over the year to the window's end when the window is shorter, and not before the first month.
  assert.deepEqual(M.riskWindow(model, w1), { i0: E - 11, i1: E, n: 12, own: false });
  assert.equal(M.riskWindow(model, M.windowOf(model, "1m", S + 5)), null);
});

test("value added splits into skill against the line's own benchmark and misfit of its benchmark", () => {
  model.lines.forEach((l) => {
    for (let t = l.s; t <= l.e; t++) {
      close(l.skill[t] + l.misfit[t], l.v[t], 1e-12);
      close(l.misfit[t], (l.w[t] / 100) * (l.b[t] - Bk[l.cls][t]), 1e-12);
    }
  });
  const w = M.windowOf(model, "3y", E);
  const alpha = M.figures(model, M.series(model, [0]), w);
  close(alpha.skill + alpha.misfit, alpha.va, 1e-12);
  close(alpha.usdSkill + alpha.usdMisfit, alpha.usd, 1e-9);
  assert.ok(alpha.misfit > 0, "a benchmark above the class's adds misfit");
});

test("lines add up to the linked class selection, and the bridge closes on the official net alpha", () => {
  for (const key of M.WINDOWS) {
    const w = M.windowOf(model, key, E);
    const b = M.bridge(model, w);
    const g = [];
    let run = 1;
    for (let t = w.i0; t <= w.i1; t++) {
      g.push(run);
      run *= 1 + Rt[t] / 100;
    }
    const per = w.pa ? 1 / w.years : 1;
    const linked = sum(g.map((x, k) => x * selection[w.i0 + k])) * per;
    close(b.selection, linked, 1e-9);
    const tab = M.table(model, w);
    close(sum(tab.lines.map((r) => r.fig.va)), linked, 1e-9);
    close(sum(tab.rows.map((r) => r.fig.va)), linked, 1e-9);
    close(tab.total.fig.va, linked, 1e-9);
    // The bridge's groups match the managers' value added, and its manager steps add up to their groups.
    const G = b.groups;
    close(G.external.value, sum(tab.rows.filter((r) => r.pkind === "external").map((r) => r.fig.va)), 1e-9);
    close(G.internal.value + G.structure.value, sum(tab.rows.filter((r) => r.pkind !== "external").map((r) => r.fig.va)), 1e-9);
    const steps = (group) => sum(b.items.filter((x) => x.group === group).map((x) => x.value));
    ["external", "internal", "structure"].forEach((k) => close(steps(k), G[k].value, 1e-9));
    close(sum(b.items.map((x) => x.value)), b.total, 1e-9);
    close(b.rows[b.rows.length - 1].end, b.total, 1e-12);
    const i = w.i1;
    const official = { "1m": Rt[i] - B[i], fytd: total.rFytd[i] - total.bFytd[i], "1y": total.r1y[i] - total.b1y[i], "3y": total.r3y[i] - total.b3y[i] };
    const want = key in official ? official[key] : R.annualise(Rt.slice(w.i0, i + 1)) - R.annualise(B.slice(w.i0, i + 1));
    close(b.total, want, 1e-9);
  }
  // Over a month the attribution closes by itself, so nothing is left for rounding.
  close(M.bridge(model, M.windowOf(model, "1m", E)).items.find((x) => x.key === "rest").value, 0, 1e-12);
});

test("the bridge stops at the managers when a month in the window has no fund totals", () => {
  const cut = (x) => x.map((v, t) => (t === E ? null : v));
  const open = M.prep({ ...data, bases: { 505: { ...data.bases[505], total: { ...total, r: cut(Rt), b: cut(B) } } } });
  const w = M.windowOf(open, "3y", E);
  const b = M.bridge(open, w);
  assert.equal(b.open, true);
  assert.equal(b.total, null);
  const G = b.groups;
  close(b.managed, G.external.value + G.internal.value + G.structure.value, 1e-9);
  close(b.rows[b.rows.length - 1].end, b.managed, 1e-12);
  assert.ok(!b.items.some((x) => ["allocation", "rest", "vif"].includes(x.key)));
  assert.equal(M.bridge(model, w).open, undefined);
});

test("the bridge splits external managers into skill, benchmark fit and absolute-benchmark value added", () => {
  const w = M.windowOf(model, "3y", E);
  const b = M.bridge(model, w);
  const fig = (id) => M.table(model, w).lines.find((r) => r.line.id === id).fig;
  const step = (k) => b.items.find((x) => x.key === k);
  // Alpha's and Beta's mandates and Beta's fund have relative benchmarks; Alpha's property co-investment does not.
  close(step("ext-skill").value, fig(0).skill + fig(2).skill + fig(3).skill, 1e-9);
  close(step("ext-fit").value, fig(0).misfit + fig(2).misfit + fig(3).misfit, 1e-9);
  close(step("ext-abs").value, fig(1).va, 1e-9);
  close(step("portfolios").value, fig(4).va, 1e-9);
  // No line sits in the overlay, so it has no step.
  assert.deepEqual(b.items.slice(0, 5).map((x) => x.key), ["ext-skill", "ext-fit", "ext-abs", "portfolios", "structure"]);
  close(step("ext-skill").usd + step("ext-fit").usd + step("ext-abs").usd, b.groups.external.usd, 1e-3);
});

test("implementation and timing splits into its parts, which add up to it in the bridge and within each class", () => {
  const fut = { ...lines[5], name: "Futures sleeve", cls: "IE", bucket: "Futures and overlays", v: lines[5].v.map((_, k) => 0.003 * Math.sin(0.5 * k)) };
  const two = M.prep({ ...data, managers: { ...data.managers, lines: [...lines, fut] } });
  for (const key of M.WINDOWS) {
    const w = M.windowOf(two, key, E);
    const b = M.bridge(two, w);
    const G = b.groups.structure;
    assert.deepEqual(G.parts.map((p) => p.key), ["Futures and overlays", "Flows and timing"], "in the order the parts are listed");
    close(sum(G.parts.map((p) => p.value)), G.value, 1e-9);
    close(sum(G.parts.map((p) => p.usd)), G.usd, 1e-3);
    assert.equal(b.items.find((x) => x.key === "structure").parts, G.parts);
    const cs = M.byClass(two, w);
    cs.forEach((c) => {
      if (!c.structure) return assert.equal(c.structureParts.length, 0);
      close(sum(c.structureParts.map((p) => p.cva)), c.structure.cva, 1e-9);
      close(sum(c.structureParts.map((p) => p.usd)), c.structure.usd, 1e-3);
    });
    assert.deepEqual(cs.find((c) => c.key === "IE").structureParts.map((p) => p.key), ["Futures and overlays"]);
  }
});

test("lines' value added to their class adds up to the class's selection over its weight, linked on its growth", () => {
  const w = M.windowOf(model, "3y", E);
  for (const key of ["AE", "IE", "PT"]) {
    const c = classes.find((x) => x.key === key);
    let want = 0;
    let run = 1;
    for (let t = w.i0; t <= w.i1; t++) {
      if (c.w[t]) want += ((c.a[t] * 100) / c.w[t]) * run;
      run *= 1 + (c.r[t] || 0) / 100;
    }
    const tab = M.table(model, w, key);
    close(sum(tab.lines.map((r) => r.fig.cva)), want / w.years, 1e-9);
  }
});

test("inside a class, the lines' contributions add up to the class's return and their weights to the whole class", () => {
  for (const key of ["1m", "1y", "3y"]) {
    const w = M.windowOf(model, key, E);
    for (const cls of ["AE", "IE"]) {
      const x = M.inside(model, w, cls);
      close(sum(x.rows.map((r) => r.cc)), x.own.r, 1e-9);
      close(sum(x.rows.map((r) => r.ct)), x.own.ct, 1e-9);
      close(x.sum.wCls, 100, 1e-9);
      // A one-month window has no linking, so value added is exactly the excess.
      if (key === "1m") close(x.sum.cva, x.own.ex, 1e-9);
    }
  }
});

test("a parent across classes has a row for each class, and its figures add up", () => {
  const w = M.windowOf(model, "1y", E);
  const tab = M.table(model, w);
  const alpha = tab.rows.find((r) => r.name === "Alpha Partners");
  assert.equal(alpha.cls, null);
  assert.deepEqual(alpha.children.map((c) => [c.level, c.cls]).sort(), [["class", "AE"], ["class", "PT"]]);
  close(sum(alpha.children.map((c) => c.fig.va)), alpha.fig.va, 1e-12);
  close(sum(alpha.children.map((c) => c.fig.usd)), alpha.fig.usd, 1e-3);
  close(alpha.fig.wEnd, 10 + 0.01 * E + 3, 1e-9);
  // The largest parent comes first; VFMC's strategy holds 12% and Alpha 13.86%.
  assert.equal(tab.rows[0].name, "Alpha Partners");
  const g = M.grid(model, tab);
  assert.deepEqual(g.classes, ["AE", "IE", "PT"]);
  assert.deepEqual(g.rows.map((x) => x.row.name).sort(), ["Alpha Partners", "Beta Capital"]);
  assert.equal(M.inClass(tab).length, 6);
  assert.equal(M.walk(tab.rows).length, tab.rows.length + 4 + tab.lines.length);
  const ranked = M.rank(tab.lines, (r) => r.fig.va, 2);
  assert.ok(ranked.up.length <= 2 && ranked.up.every((r, k, a) => !k || a[k - 1].fig.va >= r.fig.va));
  const wide = M.breadth(tab.rows);
  assert.equal(wide.count, 2);
  assert.ok(wide.effective > 1 && wide.effective < 2);
});

test("the fee is a year on the money it shows on, weighed against tracking error", () => {
  const w = M.windowOf(model, "3y", E);
  const alpha = M.figures(model, M.series(model, [0]), w);
  const rr = lines[0].r.slice(w.i0 - S, w.i1 - S + 1);
  close(alpha.fee.pa, R.annualise(rr.map((v) => v + 0.06)) - R.annualise(rr), 1e-9);
  assert.equal(alpha.fee.coverage, 1);
  close(alpha.fee.breakEven, alpha.fee.pa / alpha.risk.te, 1e-12);
  close(alpha.fee.usdSum, sum(lines[0].f.slice(w.i0 - S, w.i1 - S + 1).map((f, k) => (f / 100) * total.bmv[w.i0 + k])), 1e-3);
  // Alpha's two lines: the fee shows on the mandate's money only, most of the parent's, so it counts.
  const both = M.figures(model, M.series(model, [0, 1]), w);
  assert.ok(both.fee.visible && both.fee.coverage > 0.7 && both.fee.coverage < 0.8);
  assert.equal(both.fee.band.key, "mixed");
  // The property co-investment and VFMC's strategy show no fee: not visible, not zero.
  const none = M.figures(model, M.series(model, [1, 4]), w);
  assert.equal(none.fee.visible, false);
  assert.equal(none.fee.pa, null);
  assert.equal(none.fee.band.key, "hidden");
  // Fair at a tenth of tracking error or less, rich above 0.15 of it; a net return above the gross one is no fee.
  const fee = (pa) => ({ visible: true, pa });
  assert.equal(M.band(fee(0.18), 1.8, ["AE"]).key, "fair");
  assert.equal(M.band(fee(0.19), 1.8, ["AE"]).key, "full");
  assert.equal(M.band(fee(0.27), 1.8, ["AE"]).key, "full");
  assert.equal(M.band(fee(0.28), 1.8, ["AE"]).key, "rich");
  assert.equal(M.band(fee(0.04), 1.8, ["AE"]).key, "cheap");
  assert.equal(M.band(fee(-0.06), 1.8, ["AE"]).key, "negative");
  assert.equal(M.band(fee(0.5), 1.8, ["PT"]).key, "absolute");
  assert.equal(M.band(fee(0.5), null, ["AE"]).key, "short");
  assert.equal(M.band({ visible: false }, 1.8, ["AE"]).key, "hidden");
});

test("the verdict needs three years, skips absolute benchmarks and grades the evidence", () => {
  assert.equal(M.judge(false, 84, 2.5).key, "adding");
  assert.equal(M.judge(false, 84, 1.5).key, "likely");
  assert.equal(M.judge(false, 84, 0.2).key, "unclear");
  assert.equal(M.judge(false, 84, -1.5).key, "doubtful");
  assert.equal(M.judge(false, 84, -2).key, "costing");
  assert.equal(M.judge(false, 35, 4).key, "early");
  assert.equal(M.judge(true, 84, 4).key, "absolute");
  const beta = M.record(model, [2], E);
  assert.equal(beta.n, E - S + 1);
  assert.equal(beta.verdict.key, "adding");
  close(beta.tNet, beta.net / beta.se, 1e-12);
  close(beta.gross, beta.net + beta.fee.pa, 1e-12);
  assert.ok(beta.expect.mean < beta.net, "shrinking pulls the record toward no skill");
  assert.equal(beta.steady, true);
  assert.equal(M.record(model, [1], E).verdict.key, "absolute");
  const early = M.record(model, [3], E);
  assert.equal(early.verdict.key, "early");
  assert.equal(early.verdict.word, `Too early, ${early.net >= 0 ? "ahead" : "behind"} so far`);
  assert.equal(M.record(model, [5], E).verdict.key, "structure", "implementation and timing is not a manager to judge");
  // A parent across a listed and an absolute class is judged on its listed lines alone.
  const alpha = M.record(model, [0, 1], E);
  assert.equal(alpha.part, true);
  close(alpha.net, M.record(model, [0], E).net, 1e-12);
});

test("managers' shares of tracking error add up to it, for the whole fund and one class", () => {
  const w = M.windowOf(model, "3y", E);
  const fund = M.riskSplit(model, w, "parent");
  const a = Rt.slice(w.i0, w.i1 + 1).map((r, k) => r - B[w.i0 + k]);
  close(fund.te, R.sd(a) * Math.sqrt(12), 1e-12);
  close(sum(fund.rows.map((x) => x.contribution)) + sum(fund.others.map((x) => x.contribution)), fund.te, 1e-9);
  assert.deepEqual(fund.others.map((x) => x.key), ["allocation", "rest"]);
  assert.equal(fund.rows.length, 4);
  const cls = M.riskSplit(model, w, "line", "AE");
  const c = classes[0];
  const ca = [];
  for (let t = w.i0; t <= w.i1; t++) ca.push(c.r[t] - c.b[t]);
  close(cls.te, R.sd(ca) * Math.sqrt(12), 1e-9);
  close(sum(cls.rows.map((x) => x.contribution)), cls.te, 1e-9);
  close(cls.others[0].contribution, 0, 1e-9);
  // Concentration counts external managers only: implementation and timing is not a manager.
  const ext = cls.rows.filter((x) => x.item.pkind === "external");
  close(cls.external, sum(ext.map((x) => x.contribution)), 1e-12);
  close(cls.external + cls.internal + cls.structure, cls.te, 1e-9);
  close(cls.top5 * cls.te, sum(ext.filter((x) => x.contribution > 0).map((x) => x.contribution)), 1e-9);
  assert.ok(cls.half >= 1 && cls.half <= ext.length);
  assert.equal(fund.managers, fund.external + fund.internal);
  // VIF's months fall before the window, so only the whole history has a VIF part.
  assert.ok(M.riskSplit(model, M.windowOf(model, "all", E), "parent").others.some((x) => x.key === "vif"));
});

test("Geltner's correction grows with smoothing and stops at 0.8", () => {
  assert.equal(M.desmooth(0), 1);
  assert.equal(M.desmooth(-0.4), 1);
  close(M.desmooth(0.5), Math.sqrt(3), 1e-12);
  close(M.desmooth(0.95), 3, 1e-12);
  const w = M.windowOf(model, "3y", E);
  const pt = M.figures(model, M.series(model, [1]), w);
  assert.equal(pt.smoothed, true);
  assert.ok(pt.risk.smooth.te >= pt.risk.te);
});

test("a manager's story sums dollars from the start of the window and tracks its relative drawdown", () => {
  const w = M.windowOf(model, "1y", E);
  const s = M.story(model, w, [0]);
  assert.equal(s.cum[w.i0 - 1], 0);
  close(s.cum[w.i1], sum(lines[0].v.slice(w.i0 - S, w.i1 - S + 1).map((v, k) => (v / 100) * total.bmv[w.i0 + k])), 1e-3);
  assert.ok(s.dd.slice(w.i0, w.i1 + 1).every((x) => x <= 0));
  assert.equal(s.cum[w.i1 + 1], null);
  const p = M.paths(model, w);
  const G = M.bridge(model, w).groups;
  ["external", "internal", "structure"].forEach((k) => close(p[k][w.i1], G[k].usd, 1e-3));
  const tf = M.timeframes(model, [2], E);
  assert.deepEqual(Object.keys(tf), M.WINDOWS);
  assert.ok(tf["5y"].fig.own.pa && !tf["1y"].fig.own.pa);
});

test("alpha and tracking error over 3 months, a year and 3 years match the league table, 3 months from its own months", () => {
  const a = M.active(model, [0, 1], E);
  assert.deepEqual(Object.keys(a), M.ACTIVE);
  ["1y", "3y"].forEach((k) => {
    const f = M.figures(model, M.series(model, [0, 1]), M.windowOf(model, k, E));
    close(a[k].alpha, f.own.rel, 1e-12);
    close(a[k].te, f.risk.te, 1e-12);
    close(a[k].ir, f.risk.ir, 1e-12);
  });
  assert.ok(a["3y"].pa && !a["1y"].pa && !a["3m"].pa);
  // Over 3 months: alpha compounded over them, and tracking error from those three months alone, with no ratio.
  const ser = M.series(model, [0, 1]);
  const t3 = [E - 2, E - 1, E];
  close(a["3m"].alpha, (R.growth(t3.map((t) => ser.r[t])) - R.growth(t3.map((t) => ser.b[t]))) * 100, 1e-9);
  close(a["3m"].te, R.sd(t3.map((t) => ser.r[t] - ser.b[t])) * R.ROOT12, 1e-12);
  assert.equal(a["3m"].ir, null);
  // A line held for part of 3 years is marked; one that starts within the last 3 months has no 3-month tracking error.
  const beta = M.active(model, [3], E);
  assert.equal(beta["3y"].partial, true);
  assert.equal(M.active(model, [3], 61)["3m"].te, null);
  assert.deepEqual(M.active(model, [], E), { "3m": null, "1y": null, "3y": null });
});

test("the scorecard counts external managers against their own benchmarks, leaving absolute-benchmark money out", () => {
  const w = M.windowOf(model, "3y", E);
  const card = M.scorecard(model, M.table(model, w));
  assert.deepEqual([card.count, card.beat, card.absolute, card.need], [2, 2, 0, 12]);
  close(card.share, 1, 1e-12);
  // In property, Alpha's co-investment is the only external manager, and its benchmark is absolute.
  const pt = M.scorecard(model, M.table(model, w, "PT"));
  assert.deepEqual([pt.count, pt.absolute, pt.share], [0, 1, null]);
});

test("a class held for less than half the window at a useful weight is too thin to split", () => {
  const w = M.windowOf(model, "3y", E);
  const late = classes.map((c) => (c.key === "PT" ? { ...c, w: c.w.map((x, t) => (t < 70 ? null : x)) } : c));
  const thin = M.prep({ ...data, bases: { 505: { total, attribution: { ...data.bases[505].attribution, classes: late } } } });
  const pt = M.byClass(thin, w).find((c) => c.key === "PT");
  assert.deepEqual([pt.held, pt.big, pt.n, pt.thin, pt.part], [E - 70 + 1, E - 70 + 1, 36, true, true]);
  const ae = M.byClass(model, w).find((c) => c.key === "AE");
  assert.deepEqual([ae.held, ae.thin, ae.part], [36, false, false]);
});

test("no manager lines, no model", () => {
  assert.equal(M.prep({ months, bases: data.bases }), null);
  assert.equal(M.prep({ ...data, managers: { ...data.managers, lines: [] } }), null);
});
