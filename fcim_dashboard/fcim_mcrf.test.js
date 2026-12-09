// Run from this folder with: node --test
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const LIM = require("./fcim_mcrf.js");

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
// Made-up parameters, not any framework's: whole-of-portfolio limits of 6% (liquid or fund of funds) and 3%
// (illiquid individual), a band of 20% of the limit and an assessment from 70%; asset-class limits fixed at 40%
// (passive) or set by tracking error as 2 / (2 x TE) + 6 between 8% and 25%, with bands of 8 and 4 points.
const params = {
  wop: { liquid: { individual: 6, fof: 6 }, illiquid: { individual: 3, fof: 6 }, band: 20, amber: 70 },
  classes: {
    AE: { passive: { max: 40, band: 8 }, active: { risk: { k: 2, mult: 2, plus: 6, min: 8, max: 25 }, band: 4 } },
    IN: { diversified: { max: 30, band: 8 }, sector: { max: 12, band: 4 }, coinvest: { max: 6, band: 4 } },
  },
  teams: { limit: 0.25 },
  scores: {},
};
// Two month-ends of a made-up fund of $1,000m: an equity class of $600m and an infrastructure class of $400m.
// Group 0 owns parents 0 and 1 (an active equity mandate and an infrastructure fund) and holds the group's
// securities, cash and derivatives; group 1 is parent 2 alone (a passive equity mandate); parent 3 runs under $1m.
const data = () => ({
  months: ["2026-09", "2026-10"],
  dates: ["2026-09-30", "2026-10-30"],
  configured: true,
  params: JSON.parse(JSON.stringify(params)),
  total: [1e9, 1e9],
  clients: { A: [7e8, 7e8], B: [3e8, 3e8] },
  derived: {},
  classes: [{ key: "AE", name: "Australian equities", v: [6e8, 6e8] }, { key: "IN", name: "Infrastructure", v: [4e8, 4e8] }],
  parents: [
    { name: "Alpha Equities", short: "Alpha", kind: "external", group: 0 },
    { name: "Alpha Infrastructure", short: "Alpha Infra", kind: "external", group: 0 },
    { name: "Beta Index", short: "Beta", kind: "external", group: 1 },
    { name: "Gamma", short: "Gamma", kind: "external", group: 2 },
    { name: "VFMC", short: "VFMC", kind: "internal", group: null },
  ],
  groups: [
    {
      name: "Alpha Group", short: "Alpha", parents: [0, 1], linked: true, note: "",
      direct: {
        securities: [0, 1e7], deposits: [0, 5e6], mtm: [0, 2e6], collateral: [0, -1e6], margin: [0, 0], notional: [0, 5e7],
        parts: [[], [{ kind: "securities", cls: "AE", liquid: true, v: 1e7 }, { kind: "deposits", cls: "CH", liquid: true, v: 5e6 }, { kind: "derivatives", cls: "CH", liquid: true, v: 1e6 }]],
        items: [[], []],
      },
    },
    { name: "Beta Index", short: "Beta", parents: [2], linked: false, note: "" },
    { name: "Gamma", short: "Gamma", parents: [3], linked: false, note: "" },
  ],
  lines: [
    { name: "Alpha Australian Shares", parent: 0, cls: "AE", kind: "mandate", type: "active", typeSrc: "inferred", liquid: true, v: [3e7, 3e7] },
    { name: "Alpha Infrastructure Fund", parent: 1, cls: "IN", kind: "fund", type: "diversified", typeSrc: "set", liquid: false, v: [2e7, 2e7] },
    { name: "Beta Australian Index", parent: 2, cls: "AE", kind: "mandate", type: "passive", typeSrc: "inferred", liquid: true, v: [5.5e7, 5.6e7] },
    { name: "Gamma Remnant", parent: 3, cls: "AE", kind: "fund", type: "active", typeSrc: "inferred", liquid: true, v: [2e5, 1e5] },
    { name: "VFMC Bonds", parent: 4, cls: "AE", kind: "internal", type: null, typeSrc: "", liquid: true, v: [4.848e8, 4.844e8] },
  ],
  slots: [
    { parent: 0, cls: "AE", type: "active", lines: [0], input: "te", x: [4, null], n: [60, 8] },
    { parent: 1, cls: "IN", type: "diversified", lines: [1] },
    { parent: 2, cls: "AE", type: "passive", lines: [2] },
    { parent: 3, cls: "AE", type: "active", lines: [3], input: "te", x: [5, 5], n: [60, 60] },
  ],
  teams: [{ name: "Bonds", lines: [4], w: [48, 48], te: [0.2, 0.1], var: [0.1, 0.3], n: [60, 60], nVar: [85, 85], parts: [[], []] }],
  unteamed: [],
  suggest: [],
});

test("an asset-class limit is fixed, or set by the manager's risk between its floor and cap", () => {
  assert.deepEqual(LIM.classLimit(params, "AE", "passive", null), { pre: 40, band: 8, rule: "fixed" });
  const mid = LIM.classLimit(params, "AE", "active", 4);
  close(mid.raw, (100 * 2) / (2 * 4) + 6); // 31, above the cap, so 25
  assert.equal(mid.pre, 25);
  close(LIM.classLimit(params, "AE", "active", 10).pre, 16);
  // 7, below the floor, so 8.
  assert.equal(LIM.classLimit(params, "AE", "active", 100).pre, 8);
  // No risk figure, or one that is no loss at all: the cap stands, and the first says its input is missing.
  const none = LIM.classLimit(params, "AE", "active", null);
  assert.deepEqual([none.pre, none.missing], [25, true]);
  assert.equal(LIM.classLimit(params, "AE", "active", 0).pre, 25);
  assert.equal(LIM.classLimit(params, "HF", "fof", 1), null);
});

test("a score of 5 leaves a limit, and 0 or 10 move it by the whole band", () => {
  assert.equal(LIM.adjustClass(20, 5, 4), 20);
  assert.equal(LIM.adjustClass(20, 10, 4), 24);
  assert.equal(LIM.adjustClass(20, 0, 4), 16);
  assert.equal(LIM.adjustClass(2, 0, 4), 0);
  close(LIM.adjustWop(6, 7.5, 20), 6 * 1.1);
  close(LIM.adjustWop(6, 0, 20), 6 * 0.8);
});

test("a group's limit weights the category limits by where its exposure sits, with its companies' holdings", () => {
  const M = LIM.prep(data());
  const rows = LIM.wopRows(M, 1);
  // Gamma runs under $1m, so it is not a manager exposure.
  assert.deepEqual(rows.map((r) => r.name), ["Alpha Group", "Beta Index"]);
  const a = rows[0];
  close(a.v, 3e7 + 2e7 + 1e7 + 5e6 + 1e6);
  close(a.limit, (3e7 * 6 + 2e7 * 3 + 1.6e7 * 6) / 6.6e7);
  close(a.share, 6.6);
  close(a.util, (6.6 / a.limit) * 100);
  assert.equal(a.status, "over");
  close(a.direct, 1.6e7);
  // Funds only leaves out the securities, cash and derivatives; no cash leaves out the cash alone.
  close(LIM.wopRows(M, 1, {}, "funds")[0].v, 5e7);
  close(LIM.wopRows(M, 1, {}, "nocash")[0].v, 6.1e7);
  // A month with no direct holdings counts only what the managers run.
  close(LIM.wopRows(M, 0)[0].v, 5e7);
});

test("a whole-of-portfolio score comes from the group, else its asset-class scores weighted by exposure", () => {
  const d = data();
  d.params.scores = { "Alpha Equities": { AE: 9 }, "Alpha Infrastructure": { IN: 1 } };
  const M = LIM.prep(d);
  const a = LIM.wopRows(M, 0)[0];
  // $30m at 9 and $20m at 1.
  close(a.score, (3e7 * 9 + 2e7 * 1) / 5e7);
  assert.equal(a.scoreSrc, "classes");
  close(a.adj, LIM.adjustWop(a.limit, a.score, 20));
  // Where only one class is scored, the other class takes its score too.
  d.params.scores = { "Alpha Equities": { AE: 9 } };
  close(LIM.wopRows(LIM.prep(d), 0)[0].score, 9);
  // A what-if for the group wins over the configuration.
  const w = LIM.wopRows(M, 0, { "Alpha Group|wop": 10 })[0];
  assert.deepEqual([w.score, w.scoreSrc], [10, "what-if"]);
  close(w.adj, a.limit * 1.2);
  assert.equal(w.status, LIM.status(w.utilAdj, 70));
});

test("without cash leaves out deposits and the cash securities a group's companies issue, not its other holdings", () => {
  const d = data();
  d.groups[0].direct.parts[1].push({ kind: "securities", cls: "CH", liquid: true, v: 4e6 });
  const M = LIM.prep(d);
  close(LIM.wopRows(M, 1, {}, "all")[0].v, 7e7);
  // Out go the $5m deposit and the $4m bank bill; the $10m of shares and $1m owed on derivatives stay.
  close(LIM.wopRows(M, 1, {}, "nocash")[0].v, 6.1e7);
  // Cash is what a security is, not the sleeve it sits in: a bank's floating-rate note in a cash sleeve counts, and its
  // certificate of deposit in a bond sleeve does not.
  const d2 = data();
  d2.groups[0].direct.parts[1].push({ kind: "securities", cls: "CH", liquid: true, cash: false, v: 4e6 }, { kind: "securities", cls: "AB", liquid: true, cash: true, v: 3e6 });
  close(LIM.wopRows(LIM.prep(d2), 1, {}, "nocash")[0].v, 6.5e7);
});

test("the positions behind a group's issuance and derivatives add up to its cells, saying what is left out and why", () => {
  const d = data();
  const x = d.groups[0].direct;
  x.detail = [
    null,
    [
      { k: "securities", nm: "Alpha Group Ltd", c: "AE", il: 0, v: 8e6, n: 3 },
      { k: "securities", nm: "Alpha Group Ltd Pref", c: "AE", il: 0, v: 2e6, n: 1 },
      { k: "deposits", nm: "Alpha Bank call account", c: "AE", il: 0, v: 5e6, n: 1 },
      { k: "derivatives", nm: "FWD_AUD/USD_20271118", c: "CH", v: 3e6, nt: 3e7, n: 2 },
      { k: "derivatives", nm: "BBSW VS FIXED 3.5% 2027", c: "AB", v: -1e6, nt: 2e7, n: 1 },
      { k: "collateral", nm: "Collateral", c: "CH", v: -1e6, n: 1 },
    ],
  ];
  x.items = [[], [{ kind: "securities", name: "Alpha Group Ltd", type: "LISTED EQ", cls: "AE", v: 8e6, notional: null }]];
  const M = LIM.prep(d);
  ["all", "nocash", "funds"].forEach((count) => {
    const iss = LIM.exposureItems(M, 0, 1, "issue", count);
    const der = LIM.exposureItems(M, 0, 1, "deriv", count);
    // What counts is the group's exposure through its companies in the whole-of-portfolio table.
    close(iss.cell + der.cell, LIM.wopRows(M, 1, {}, count)[0].direct);
    close(iss.counted, iss.cell);
    assert.equal(iss.rest, null);
  });
  const all = LIM.exposureItems(M, 0, 1, "issue", "all");
  assert.deepEqual([all.fine, all.rows.length, all.total, all.cell], [true, 3, 1.5e7, 1.5e7]);
  assert.deepEqual(LIM.exposureItems(M, 0, 1, "issue", "nocash").rows.map((r) => r.why), [null, null, "cash"]);
  assert.ok(LIM.exposureItems(M, 0, 1, "issue", "funds").rows.every((r) => r.why === "managed" && !r.counted));
  // Derivatives net with the collateral against them: $3m and -$1m marked to market, less $1m of collateral.
  const der = LIM.exposureItems(M, 0, 1, "deriv", "all");
  assert.deepEqual([der.rows.length, der.contracts, der.owed, der.cell, der.notional], [3, 3, 1e6, 1e6, 5e7]);
  assert.equal(LIM.exposureItems(M, 0, 1, "deriv", "funds").cell, 0);
  // Securities in a class whose holdings net to nothing do not count, nor do cash securities without cash.
  x.detail[1].push({ k: "securities", nm: "Alpha Bank bill", c: "CH", il: 0, v: 1e6, n: 1 }, { k: "securities", nm: "Alpha Infra Note", c: "IN", il: 1, v: 1e6, n: 1 });
  const more = LIM.exposureItems(LIM.prep(d), 0, 1, "issue", "nocash");
  assert.deepEqual(more.rows.slice(-2).map((r) => r.why), ["cash", "net"]);
  // A month-end not kept security by security falls back to the largest items, with the rest summed.
  d.groups[0].direct.detail = [null, null];
  const top = LIM.exposureItems(LIM.prep(d), 0, 1, "issue", "all");
  assert.deepEqual([top.fine, top.rows.length, top.rows[0].counted, top.rest.v, top.rest.n], [false, 1, true, 7e6, null]);
  // There, a counterparty's cash and margin are named totals, and its two codes for interest rate futures one row.
  d.groups[0].direct.items[1].push(
    { kind: "deposits", name: "Alpha Bank", type: "", cls: null, v: 2e6 },
    { kind: "derivatives", name: "Alpha Bank", type: "IRFUT", cls: null, v: 1e6, notional: 4e7 },
    { kind: "derivatives", name: "Alpha Bank", type: "IRF", cls: null, v: 5e5, notional: 1e7 },
    { kind: "margin", name: "Alpha Bank", type: "", cls: null, v: -2e5 }
  );
  const back = LIM.prep(d);
  const cash = LIM.exposureItems(back, 0, 1, "issue", "all").rows.find((r) => r.k === "deposits");
  assert.deepEqual([cash.nm, cash.c], ["All cash accounts", "CH"]);
  const fut = LIM.exposureItems(back, 0, 1, "deriv", "all").rows;
  assert.deepEqual(fut.map((r) => [r.nm, r.ty, r.v, r.nt || null]), [["", "IRFUT", 1.5e6, 5e7], ["All futures margin", "", -2e5, null]]);
});

test("an assessment scores its manager's class from the month it was made, behind a configured score or a what-if", () => {
  const d = data();
  d.assess = {
    list: [
      { id: "a1", p: 0, cls: "AE", date: "2026-10-05", stamp: "2026-10-05T09:00:00", month: "2026-10", score: 8, due: "2027-10" },
      { id: "a0", p: 0, cls: "AE", date: "2025-06-30", stamp: "2025-06-30T09:00:00", month: "2025-06", score: 3, due: "2026-06" },
    ],
  };
  const M = LIM.prep(d);
  const alpha = (rows) => rows.find((r) => r.name === "Alpha Equities");
  // In September the June 2025 assessment is in force, and past its annual review; October's replaces it.
  const sep = alpha(LIM.classRows(M, 0, "AE"));
  assert.deepEqual([sep.score, sep.scoreSrc, sep.assess.id, sep.overdue], [3, "assessed", "a0", true]);
  const oct = alpha(LIM.classRows(M, 1, "AE"));
  assert.deepEqual([oct.score, oct.assess.id, oct.overdue], [8, "a1", false]);
  close(oct.adj, LIM.adjustClass(oct.lim.pre, 8, 4));
  // October's exposures looked at as at December keep the same assessment.
  assert.equal(alpha(LIM.classRows(M, 1, "AE", {}, "2026-12")).assess.id, "a1");
  // The group's whole-of-portfolio score is its one assessment: the exposure it does not cover (here its companies'
  // holdings) takes the assessed score rather than 5.
  const g = LIM.wopRows(M, 1)[0];
  close(g.score, 8);
  close(g.cover, 3e7 / 6.6e7);
  assert.deepEqual([g.scoreSrc, g.scoreVia, g.assess.map((a) => a.id)], ["classes", "assessed", ["a1"]]);
  // The register says which is in force as at a month.
  assert.deepEqual(LIM.assessList(M, "2026-09").map((a) => [a.id, a.state, a.overdue]), [["a1", "later", false], ["a0", "inForce", true]]);
  // Scores kept for reference never set a limit, even when they are the latest.
  d.assess.list.push({ id: "r", p: 0, cls: "AE", date: "2026-10-20", stamp: "2026-10-20T09:00:00", month: "2026-10", score: 1, due: "2027-10", ref: true });
  const Mr = LIM.prep(d);
  assert.equal(alpha(LIM.classRows(Mr, 1, "AE")).assess.id, "a1");
  assert.equal(LIM.assessList(Mr, "2026-10").find((a) => a.id === "r").state, "ref");
  d.assess.list.pop();
  // A configured score wins over the assessment, and a what-if over both.
  d.params.scores = { "Alpha Equities": { AE: 6 } };
  const M2 = LIM.prep(d);
  assert.equal(alpha(LIM.classRows(M2, 1, "AE")).scoreSrc, "set");
  assert.equal(alpha(LIM.classRows(M2, 1, "AE", { "Alpha Equities|AE": 9 })).score, 9);
});

test("asset-class rows give each manager's share of the class against its limit, leaving out remnants", () => {
  const M = LIM.prep(data());
  const rows = LIM.classRows(M, 0, "AE");
  // Largest use first; Gamma's remnant, under 0.05% of the class, is left out.
  assert.deepEqual(rows.map((r) => r.name), ["Beta Index", "Alpha Equities"]);
  const [b, a] = rows;
  close(a.share, 5);
  assert.equal(a.lim.pre, 25);
  close(a.util, 20);
  assert.equal(a.inferred, true);
  close(b.util, (55 / 6 / 40) * 100);
  // With no tracking error in October, the cap stands and the row says so.
  const oct = LIM.classRows(M, 1, "AE").find((r) => r.name === "Alpha Equities");
  assert.deepEqual([oct.lim.missing, oct.n], [true, 8]);
  assert.deepEqual(LIM.limitedClasses(M, 0).map((c) => c.key), ["AE", "IN"]);
});

test("a team's use is the larger of its scaled tracking error and value at risk against the limit", () => {
  const M = LIM.prep(data());
  const [sep] = LIM.teamRows(M, 0);
  close(sep.util, 80);
  assert.deepEqual([sep.binding, sep.status], ["te", "amber"]);
  close(sep.teOwn, (0.2 / 48) * 100);
  const [oct] = LIM.teamRows(M, 1);
  close(oct.util, 120);
  assert.deepEqual([oct.binding, oct.status], ["var", "over"]);
});

test("the month-end looked at is the latest on or before the month chosen, and exposures add up", () => {
  const M = LIM.prep(data());
  assert.equal(LIM.monthOf(M, "2026-08"), -1);
  assert.equal(LIM.monthOf(M, "2026-10"), 1);
  assert.equal(LIM.monthOf(M, "2026-12"), 1);
  const rec = LIM.reconcile(M, 1);
  close(rec.external, 3e7 + 2e7 + 5.6e7 + 1e5);
  close(rec.gap, rec.external + rec.internal + rec.structure - 1e9);
  assert.deepEqual(rec.clients.map((c) => c.v), [7e8, 3e8]);
});

test("a group's, a slot's or a team's exposure lines lead to their Managers tab lines, with the share that has one", () => {
  const d = data();
  d.lines[0].mgr = [7, 3];
  d.lines[2].mgr = [2];
  d.lines[4].mgr = [9];
  d.lines[1].mgr = [];
  const M = LIM.prep(d);
  assert.deepEqual(LIM.groupLines(M, 0), [0, 1]);
  const g = LIM.mgrLink(M, LIM.groupLines(M, 0), 1);
  assert.deepEqual(g.ids, [3, 7]);
  close(g.cover, 3e7 / 5e7);
  assert.deepEqual(LIM.mgrLink(M, M.slots[2].lines, 1), { ids: [2], cover: 1 });
  assert.deepEqual(LIM.mgrLink(M, M.teams[0].lines, 1).ids, [9]);
  assert.deepEqual(LIM.mgrLink(M, [1], 1), { ids: [], cover: 0 });
  // A record adds the same managers' other lines on the Managers tab that no exposure line leads to (a fund they ran
  // before the exposures start), in the class asked for if any; never another's, nor a line an exposure leads to.
  const mgrLines = Array.from({ length: 12 }, (_, i) => ({ parent: 0, cls: "AE" }));
  mgrLines[3] = { parent: 1, cls: "AE" };
  mgrLines[10] = { parent: 1, cls: "IN" };
  mgrLines[11] = { parent: 1, cls: "AE" };
  mgrLines[2] = { parent: 4, cls: "AE" };
  mgrLines[9] = { parent: 5, cls: "IN" };
  assert.deepEqual(LIM.mgrRecord(M, mgrLines, LIM.groupLines(M, 0), 1).ids, [0, 1, 3, 4, 5, 6, 7, 8, 10, 11]);
  assert.deepEqual(LIM.mgrRecord(M, mgrLines, LIM.groupLines(M, 0), 1, "IN").ids, [3, 7, 10]);
  assert.deepEqual(LIM.mgrRecord(M, mgrLines, LIM.groupLines(M, 0), 1, false).ids, [3, 7]);
});

test("the contributions chart runs alpha either side of zero and scaled tracking error from zero, in proportion", () => {
  const svg = LIM.contribChart({
    W: 600,
    rows: [
      { name: "A", share: "6.0%", c: 0.3, s: 0.2, tipC: "a", tipS: "b" },
      { name: "B", share: "4.0%", c: -0.1, s: 0.1 },
      { name: "C", share: "1.0%", c: null, s: null },
    ],
  });
  const rects = [...svg.matchAll(/<rect class="(bar-ahead|bar-behind|cc-risk)" x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g)].map((m) => [m[1], Number(m[2]), Number(m[3])]);
  assert.deepEqual(rects.map((r) => r[0]), ["bar-ahead", "cc-risk", "bar-behind", "cc-risk"]);
  const [a, ar, b, br] = rects;
  // A's alpha bar starts at zero, where B's ends, three times as long; scaled tracking error from one start, 2 to 1.
  close(a[1], b[1] + b[2], 0.11);
  close(a[2] / b[2], 3, 0.02);
  close(ar[1], br[1]);
  close(ar[2] / br[2], 2, 0.02);
  assert.equal((svg.match(/>n\/a</g) || []).length, 2);
  assert.ok(svg.includes('data-tip="a"') && svg.includes(">\u22120.100<") && svg.includes(">0.200%<"));
});

test("a use-of-limit bar splits its fill by each part's exposure, outlined once it reaches the amber share", () => {
  const widths = (svg) => [...svg.matchAll(/class="ub-seg (\w+)" x="[\d.]+" y="[\d.]+" width="([\d.]+)"/g)].map((m) => [m[1], Number(m[2])]);
  const svg = LIM.utilBar({ util: 60, amber: 80, W: 122, segs: [{ v: 3, cls: "a" }, { v: 1, cls: "b" }, { v: 0, cls: "c" }] });
  // 60% of a 120% scale over 120 pixels is 60 pixels, split 3 to 1; an empty part draws nothing.
  assert.deepEqual(widths(svg), [["a", 45], ["b", 15]]);
  assert.ok(!svg.includes("ub-edge"));
  assert.ok(LIM.utilBar({ util: 90, amber: 80, segs: [{ v: 1, cls: "a" }] }).includes('class="ub-edge ub-amber"'));
  assert.ok(LIM.utilBar({ util: 90, amber: 80 }).includes('class="ub-fill ub-amber"'));
});
