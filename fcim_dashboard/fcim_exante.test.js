"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const X = require("./fcim_exante.js");

// A made-up date: two asset classes, one strategy each, a manager with two securities and the rest.
const snap = () => ({
  date: "2030-03-29",
  total: { pv: 1000, vol: 60, v95: 5, v99: 50, isd: 60 / X.SQ12, bpv: 400, dv01: -0.1, st: { gfc: -200 } },
  tree: [
    { id: "c:Alpha", n: "Alpha", kind: "cls", pv: 600, isd: 50 / X.SQ12, i99: 45, bpv: 380, st: { gfc: -190 }, sa: { vol: 55 } },
    { id: "c:Alpha|s:One", p: "c:Alpha", n: "One", kind: "str", pv: 600, isd: 50 / X.SQ12, i99: 45, bpv: 380 },
    { id: "c:Alpha|s:One|m:Mgr A", p: "c:Alpha|s:One", n: "Mgr A", kind: "mgr", pv: 600, isd: 50 / X.SQ12, i99: 45, bpv: 380 },
    { id: "c:Alpha|s:One|m:Mgr A|I:X1", p: "c:Alpha|s:One|m:Mgr A", n: "Sec 1", kind: "sec", pv: 400, isd: 40 / X.SQ12, i99: 30, cnt: 2 },
    { id: "c:Alpha|s:One|m:Mgr A|rest", p: "c:Alpha|s:One|m:Mgr A", n: "3 other positions", kind: "rest", pv: 200, isd: 10 / X.SQ12, i99: 15, cnt: 3 },
    { id: "c:Beta", n: "Beta", kind: "cls", pv: 400, isd: 10 / X.SQ12, i99: 5, bpv: 20, dv01: -0.1, st: { gfc: -10 } },
    { id: "c:Beta|s:Two", p: "c:Beta", n: "Two", kind: "str", pv: 400, isd: 10 / X.SQ12, i99: 5, bpv: 20 },
    { id: "c:Beta|s:Two|m:Mgr A", p: "c:Beta|s:Two", n: "Mgr A", kind: "mgr", pv: 400, isd: 10 / X.SQ12, i99: 5, bpv: 20 },
    { id: "c:Beta|s:Two|m:Mgr A|I:X1", p: "c:Beta|s:Two|m:Mgr A", n: "Sec 1", kind: "sec", pv: 100, isd: 4 / X.SQ12, i99: 2, cnt: 1 },
  ],
  clients: [
    { id: "k:P", n: "Client P", kind: "client", pv: 700, isd: 42 / X.SQ12 },
    { id: "k:P|Alpha", p: "k:P", n: "Alpha", kind: "cls", pv: 420, isd: 35 / X.SQ12 },
  ],
  stocks: [{ id: "I:X1", n: "Sec 1", kind: "sec", pv: 500, isd: 44 / X.SQ12 }],
});

test("dates: a month opens on its latest date and compares with the month-end before", () => {
  const snaps = ["2030-01-31", "2030-02-27", "2030-02-28", "2030-03-06", "2030-03-29"].map((date) => ({ date }));
  assert.equal(X.dateFor(snaps, "2030-02"), "2030-02-28");
  assert.equal(X.dateFor(snaps, "2030-05"), "2030-03-29");
  assert.equal(X.dateFor(snaps, "2029-12"), "2030-01-31");
  assert.equal(X.compareFor(snaps, "2030-03-29"), "2030-02-28");
  assert.equal(X.compareFor(snaps, "2030-01-31"), null);
  assert.equal(X.nearest(["2030-01-31", "2030-02-28", "2030-03-31"], "2030-03-10"), 1);
  assert.deepEqual(X.span(["2028-12-29", "2029-03-29", "2029-06-28", "2030-03-29"], "2030-03-29", 1), [2, 3]);
});

test("lenses: shares add up to the fund's, and a manager is merged across asset classes", () => {
  const s = snap();
  const top = X.lensRows(s, "cls");
  const shares = top.map((r) => X.share(r, "vol", s.total));
  assert.ok(Math.abs(shares.reduce((a, b) => a + b, 0) - 1) < 1e-12);
  assert.equal(X.lensRows(s, "cls", "c:Alpha")[0].n, "One");
  const m = X.lensRows(s, "mgr");
  assert.equal(m.length, 1);
  assert.equal(m[0].pv, 1000);
  assert.deepEqual(m[0].classes, ["Alpha", "Beta"]);
  const secs = X.lensRows(s, "mgr", m[0].id);
  const one = secs.find((r) => r.n === "Sec 1");
  assert.equal(one.pv, 500);
  assert.equal(one.cls, "Several");
  assert.equal(secs.find((r) => r.kind === "rest").n, "3 other positions");
  assert.equal(X.lensRows(s, "client", "k:P")[0].n, "Alpha");
  assert.equal(X.canOpen(s, "cls", top[0]), true);
  assert.equal(X.canOpen(s, "sec", s.stocks[0]), true);
  assert.equal(X.openId(s.stocks[0]), "S:I:X1");
  assert.equal(X.canOpen(s, "mgr", secs.find((r) => r.kind === "rest")), false);
});

// Every position of the made-up date, as fcim_exante.py packs them: three rows, Sec 1 held by two paths.
const posFile = () => ({
  paths: ["c:Alpha|s:One|m:Mgr A", "c:Beta|s:Two|m:Mgr B"],
  keys: ["I:X1", "I:X2", "T:FUT"],
  names: ["Sec 1", "Sec 2", "A future"],
  meta: { sector: ["Banks", null, null], type: ["Equity", "Equity", "Future"], ccy: ["AUD", "USD", "AUD"] },
  rows: { p: [0, 0, 1, 1], k: [0, 1, 0, 2], n: [2, 1, 1, 1], pv: [400, 200, 100, 2], isd: [40, 10, 4, 6], i99: [30, 15, 2, 3],
    i95l: [10, 5, 1, 1], dv01: [0, 0, 0, 0], gfc: [-100, -50, -10, -20], ne: { 3: 300 } },
});

test("every position: securities across holders, who holds one, and groups by sector or currency", () => {
  const s = snap();
  const pos = X.posRows(posFile());
  assert.equal(pos.length, 4);
  assert.equal(pos[3].nexp, 300);
  const secs = X.lensRows(s, "sec", null, pos);
  const one = secs.find((r) => r.id === "I:X1");
  assert.deepEqual([one.pv, one.nm, one.mgr, one.cls], [500, 2, "Several", "Several"]);
  assert.deepEqual(X.lensRows(s, "sec", "S:I:X1", pos).map((r) => [r.n, r.sub]), [["Mgr A", "Alpha · One"], ["Mgr B", "Beta · Two"]]);
  const sectors = X.lensRows(s, "sector", null, pos);
  assert.deepEqual(sectors.map((g) => [g.n, g.pv]).sort(), [["Banks", 500], ["Not given", 202]]);
  assert.deepEqual(X.lensRows(s, "ccy", "g:ccy:USD", pos).map((r) => r.n), ["Sec 2"]);
  // A bucket the page sets (here the future) groups a position by its bucket for sector and country, not currency.
  pos[3].bucket = "Derivatives";
  assert.deepEqual(X.lensRows(s, "sector", null, pos).map((g) => [g.n, g.bucket]).sort(), [["Banks", false], ["Derivatives", true], ["Not given", false]]);
  assert.deepEqual(X.lensRows(s, "sector", "g:sector:Derivatives", pos).map((r) => r.n), ["A future"]);
  assert.ok(X.lensRows(s, "ccy", null, pos).every((g) => !g.bucket));
  delete pos[3].bucket;
  assert.equal(X.lensRows(s, "sector", null, null).length, 0);
  // Below a manager, its full list replaces its largest few.
  assert.deepEqual(X.lensRows(s, "cls", "c:Alpha|s:One|m:Mgr A", pos).map((r) => r.id), ["c:Alpha|s:One|m:Mgr A|I:X1", "c:Alpha|s:One|m:Mgr A|I:X2"]);
});

test("money: a derivative counts its exposure, a hedged sleeve and a kind of risk get no ratio", () => {
  const total = { pv: 1000, vol: 60, v99: 50, t99: { equity: 40 } };
  const fut = { pv: 2, nexp: 300, isd: 6 / X.SQ12, meta: { type: "Future" } };
  assert.equal(X.money(fut), 300);
  // A short-rate future's exposure is its face value: it counts at its value, typed IRF or Future.
  assert.equal(X.money({ pv: 2, nexp: 8000, meta: { type: "IRF" } }), 2);
  assert.equal(X.money({ n: "90-DAY BANK BILL Mar27", pv: 1, nexp: 6000, meta: { type: "Future" } }), 1);
  assert.equal(X.money({ n: "NZ 3MO BILL Dec26", pv: 1, nexp: 4000, meta: { type: "Future" } }), 1);
  // Unnamed, by its duration for its exposure: a quarter of a year is a short-rate future, a bond future's years and an
  // equity future's negative figure are not.
  assert.equal(X.money({ n: "X1", pv: 1, nexp: 6000, dv01: -0.24 * 6000 / 1e4, meta: { type: "Future" } }), 1);
  assert.equal(X.money({ n: "X2", pv: 1, nexp: 400, dv01: -1.65 * 400 / 1e4, meta: { type: "Future" } }), 400);
  assert.equal(X.money({ n: "X3", pv: 1, nexp: 900, dv01: 0.2 * 900 / 1e4, meta: { type: "Future" } }), 900);
  // A swap RiskManager leaves untyped, or types as its own instrument, is a swap by its sector.
  assert.equal(X.derivType({ pv: 1, meta: { sector: "Derivatives" } }), "Swap");
  assert.equal(X.derivType({ pv: 1, meta: { type: "XpressInstrument", sector: "Derivatives" } }), "Swap");
  assert.equal(X.derivType({ pv: 1, meta: { type: "Equity", sector: "Banks" } }), null);
  assert.ok(Math.abs(X.intensity(fut, "vol", total) - (6 / 60) / 0.3) < 1e-12);
  const sleeve = { pv: 10, nexp: -200, isd: 1, sa: { vol: 9 } };
  assert.equal(X.intensity(sleeve, "vol", total), null);
  assert.equal(X.own(sleeve, "vol", total), null);
  const eq = { pv: 500, t99: { equity: 20 } };
  assert.equal(X.share(eq, "t99:equity", total), 0.4);
  assert.equal(X.intensity(eq, "t99:equity", total), null);
  assert.equal(X.own({ pv: 0.5, sa: { vol: 1 } }, "vol", total), null);
  assert.equal(X.own({ pv: 100, sa: { vol: 12 } }, "vol", total), 12);
});

test("measures: a stress loss's share is positive and intensity compares risk with money", () => {
  const s = snap();
  const alpha = s.tree[0];
  assert.ok(Math.abs(X.share(alpha, "st:gfc", s.total) - 0.95) < 1e-12);
  assert.ok(Math.abs(X.intensity(alpha, "vol", s.total) - (50 / 60) / 0.6) < 1e-12);
  assert.equal(X.asFund("dur", X.measure("dur").total(s.total), s.total.pv), 1);
  assert.equal(X.asFund("beta", X.measure("beta").amt(alpha), s.total.pv), 0.38);
});

test("bridge: steps run from the SAA benchmark to the portfolio, and classes split allocation from holdings", () => {
  const steps = X.bridge({ tb: 5, ta: 6, tilt: 6.25, actual: 6.5 });
  assert.deepEqual(steps.map((x) => x.key), ["tb", "hold", "tilt", "drift", "actual"]);
  assert.equal(steps[3].to, 6.5);
  assert.deepEqual(X.bridge({ tb: 5, ta: 6, actual: 6.5 }).map((x) => x.key), ["tb", "hold", "alloc", "actual"]);
  const cb = X.classBridge([{ n: "A", v: 4 }, { n: "Overlay", v: 0.5 }], [{ n: "A", v: 3.5 }], [{ n: "A", v: 2 }], (r) => r.v);
  assert.deepEqual(cb.rows.map((r) => [r.n, r.alloc, r.hold]), [["A", 0.5, 1.5], ["Overlay", 0.5, 0]]);
  assert.equal(cb.total.alloc + cb.total.hold, cb.total.a - cb.total.tb);
});

test("active risk: classes' contributions, the scaled sum and the diversification benefit", () => {
  const lb = (t, i) => ({ t, p: 7, b: 6.5, i, ty: { equity: i } });
  const te = {
    total: [
      { lvl: -1, fund: "Total", wp: 100, "5Y": lb(0.6, 0.6), v99: 0.5 },
      { lvl: 0, fund: "A", wp: 60, wb: -55, wt: 5, "5Y": lb(0.3, 0.45) },
      { lvl: 0, fund: "B", wp: 40, wb: -45, wt: -5, "5Y": lb(0.2, 0.15) },
    ],
    standalone: [{ lvl: -1, fund: "A", "5Y": lb(0.5, 0.5) }, { lvl: -1, fund: "B", "5Y": lb(0.4, 0.4) }, { lvl: -1, fund: "Total", "5Y": lb(0.6, 0.6) }],
    selection: [{ lvl: -1, fund: "Total", "5Y": lb(0.55, 0.55) }, { lvl: 0, fund: "A", "5Y": lb(0.3, 0.4) }],
    teams: { "Team T": [{ lvl: -1, fund: "Total", pvp: 10, "5Y": lb(0.8, 0.8) }, { lvl: 0, fund: "F", wp: 100, "5Y": lb(0.8, 0.8) }] },
  };
  const v = X.teView(te, "5Y");
  assert.equal(v.t, 0.6);
  assert.ok(Math.abs(v.classes.reduce((a, c) => a + c.share, 0) - 1) < 1e-12);
  assert.ok(Math.abs(v.scaled - (0.5 * 0.6 + 0.4 * 0.4)) < 1e-12);
  // What the classes' own (selection) tracking errors cancel is measured against the selection tracking error.
  assert.ok(Math.abs(v.diversification - (0.46 - 0.55)) < 1e-12);
  assert.equal(v.divAgainst, "selection");
  assert.equal(v.classes[0].sel, 0.4);
  assert.equal(v.selection.t, 0.55);
  assert.equal(X.teView(te, "1Y"), null);
  const t = X.teams(te, "5Y");
  assert.equal(t[0].funds[0].share, 1);
  te.teams.combined = te.teams["Team T"];
  assert.deepEqual(X.teams(te, "5Y").map((x) => x.n), ["Team T"]);
});

test("team limit: tracking error and active VaR scaled by the team's share of FUM, the larger against the limit", () => {
  const u = X.teamUse({ t: 0.5, v95: 0.4, pv: 20 }, 100, 0.2);
  assert.ok(Math.abs(u.te - 0.1) < 1e-12);
  assert.ok(Math.abs(u.use - 50) < 1e-9);
  assert.equal(u.binding, "te");
  assert.equal(X.teamUse({ t: 0.5, pv: 20 }, 100, null), null);
});

test("currency what-ifs: a parabola in variance finds the least-volatile exposure and the portfolio as held", () => {
  // Variance 36 + 0.0025(x - 40)^2: least at x = 40 (volatility 6); 6.2 at x = 40 -/+ sqrt(976).
  const pts = [0, 10, 20, 30, 40, 50, 60, 70, 80].map((x) => ({ x, vol: Math.sqrt(36 + 0.0025 * (x - 40) * (x - 40)) }));
  const L = X.fxLadder(pts, 6.2, true);
  assert.ok(Math.abs(L.min.x - 40) < 1e-6 && Math.abs(L.min.vol - 6) < 1e-9);
  assert.ok(L.worst < 1e-9);
  assert.ok(Math.abs(L.held.x - (40 - Math.sqrt(976))) < 1e-6);
  assert.ok(Math.abs(X.fxLadder(pts, 6.2, false).held.x - (40 + Math.sqrt(976))) < 1e-6);
  assert.equal(X.fxLadder(pts, 5.9, true).held, null);
  assert.equal(X.fxLadder(pts.slice(0, 2), 6.2), null);
  // 0.0025 = (5/100)^2: the currency's own volatility is 5% a year.
  assert.ok(Math.abs(L.fxVol - 5) < 1e-6);
});

test("history: a figure's range over the year, and the days it jumps", () => {
  const dates = ["2029-03-29", "2029-09-28", "2030-01-31", "2030-02-28", "2030-03-29"];
  const r = X.range(dates, [9, 5, 7, null, 6], "2030-03-29", 1);
  assert.deepEqual([r.lo, r.hi, r.n], [5, 7, 3]);
  assert.equal(r.pct, 50);
  assert.deepEqual(X.jumps(dates, [5, 5.1, null, 6, 6.05], 0.5).map((j) => [j.d, j.from]), [["2030-02-28", "2029-09-28"]]);
  assert.deepEqual(X.viewSpan(dates, 1, "2029-03-29"), [0, 4]);
  assert.deepEqual(X.viewSpan(dates, 1, null), [1, 4]);
});

test("changes and concentration", () => {
  const ch = X.changes([{ id: "a", v: 3 }, { id: "b", v: 1 }], [{ id: "a", v: 2 }], (r) => r.v);
  assert.equal(ch.get("a"), 1);
  assert.equal(ch.get("b"), null);
  // A change in share takes each date's share of its own total, so the changes add up to nothing.
  const now = [{ id: "a", isd: 30 }, { id: "b", isd: 10 }];
  const then = [{ id: "a", isd: 20 }, { id: "b", isd: 20 }];
  const sh = X.changes(now, then, (r) => X.share(r, "vol", { vol: 40 * X.SQ12 }), (r) => X.share(r, "vol", { vol: 40 * X.SQ12 }));
  const sh2 = X.changes(now, then, (r) => X.share(r, "vol", { vol: 40 * X.SQ12 }), (r) => X.share(r, "vol", { vol: 40 * X.SQ12 }));
  assert.ok(Math.abs(sh.get("a") + sh.get("b")) < 1e-12 && Math.abs(sh2.get("a") - 0.25) < 1e-12);
  const grown = X.changes([{ id: "a", isd: 45 }, { id: "b", isd: 15 }], then, (r) => X.share(r, "vol", { vol: 60 * X.SQ12 }), (r) => X.share(r, "vol", { vol: 40 * X.SQ12 }));
  assert.ok(Math.abs(grown.get("a") + grown.get("b")) < 1e-12);
  assert.equal(X.concentration([{ v: 6 }, { v: -3 }, { v: 1 }], (r) => r.v, 0.5), 1);
  assert.equal(X.concentration([{ v: 4 }, { v: 3 }, { v: 3 }], (r) => r.v, 0.6), 2);
});
