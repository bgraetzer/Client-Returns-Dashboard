const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("./fcim_calc.js");
const O = require("./fcim_overview.js");

const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
const sum = (x) => x.reduce((s, v) => s + v, 0);

// Forty months from July 2023: the fund ahead by 0.1pp every month on an opening value that grows $10m a month.
function fund(n = 40) {
  const months = Array.from({ length: n }, (_, k) => C.addMonths("2023-07", k));
  const flat = (v) => months.map(() => v);
  const total = {
    r: flat(0.6), b: flat(0.5), bmv: months.map((_, k) => 1e10 + k * 1e7),
    rFytd: flat(2.4), bFytd: flat(2), r1y: flat(7), b1y: flat(6.5), r3y: flat(6), b3y: flat(5.9),
  };
  return { months, bases: { 505: { total } } };
}
const added = (t, i0, i1) => sum(Array.from({ length: i1 - i0 + 1 }, (_, k) => 0.001 * t.bmv[i0 + k]));

test("each period's net alpha comes from the Vault's own period figures and its dollars from the months inside it", () => {
  const data = fund();
  const t = data.bases[505].total;
  const i = 39; // October 2026, the fourth month of the financial year from July 2026
  const [month, fytd, y1, y3] = O.periods(data, "505", i);
  assert.deepEqual([month.key, fytd.key, y1.key, y3.key], ["month", "fytd", "1y", "3y"]);
  close(month.a, 0.1);
  close(fytd.a, 0.4);
  close(y1.a, 0.5);
  close(y3.a, 0.1);
  close(month.dollars, 0.001 * t.bmv[39]);
  close(fytd.dollars, added(t, 36, 39));
  close(y1.dollars, added(t, 28, 39));
  close(y3.dollars, added(t, 4, 39) / 3, 1e-3);
  assert.equal(y3.annual, true);
  assert.equal(fytd.tone, C.TONE[C.category(0.4, "period").key]);
  assert.ok([month, fytd, y1, y3].every((p) => !p.partial));
});

test("a period reaching back past the first month, or over a month without figures, is marked partial", () => {
  const data = fund();
  const t = data.bases[505].total;
  const early = O.periods(data, "505", 20).find((p) => p.key === "3y");
  assert.equal(early.partial, true);
  assert.equal(early.dollars, null);
  t.r[38] = null;
  const y1 = O.periods(data, "505", 39).find((p) => p.key === "1y");
  assert.equal(y1.partial, true);
  close(y1.dollars, added(t, 28, 39) - 0.001 * t.bmv[38]);
});

test("rolling 3-year net alpha is the 3-year return less the 3-year benchmark at each month", () => {
  const t = fund(8).bases[505].total;
  assert.deepEqual(O.rolling3y(t).slice(0, 2).map((v) => C.fixed(v, 6)), [0.1, 0.1]);
});

test("a weight is outside, near or inside its range at the decimal place shown, and the floor counts only above zero", () => {
  assert.equal(O.rangeStatus(40.06, [0, 40]), "outside");
  assert.equal(O.rangeStatus(40.04, [0, 40]), "near");
  assert.equal(O.rangeStatus(39, [0, 40]), "near");
  assert.equal(O.rangeStatus(38.9, [0, 40]), "inside");
  assert.equal(O.rangeStatus(0.4, [0, 10]), "inside");
  assert.equal(O.rangeStatus(5.6, [5, 15]), "near");
  assert.equal(O.rangeStatus(4.96, [5, 15]), "near");
  assert.equal(O.rangeStatus(4.9, [5, 15]), "outside");
  assert.equal(O.rangeStatus(null, [0, 10]), "none");
  assert.equal(O.rangeStatus(5, null), "none");
  const rows = O.matrix(
    [
      { key: "AE", w: 39.5, move: { dir: -1, delta: -2, sure: true } },
      { key: "CH", w: 3, move: { dir: 0, delta: 0, sure: true } },
      { key: "IE", w: 20, move: { dir: 1, delta: 1, sure: false } },
      { key: "XX", w: 2, move: null },
    ],
    { ranges: { AE: [0, 40], CH: [0, 20] } },
    { moves: true }
  );
  assert.deepEqual(rows.map((r) => [r.status, r.to]), [["near", 37.5], ["inside", null], ["none", null], ["none", null]]);
  assert.deepEqual(rows[0].range, [0, 40]);
  // Moves are drawn only when the page's decisions include the tilt.
  assert.equal(O.matrix([{ key: "AE", w: 39.5, move: { dir: -1, delta: -2, sure: true } }], { ranges: {} })[0].to, null);
});

test("grouped attribution names the largest classes, folds the rest and adds up as shown", () => {
  const sel = (key, value) => ({ key, label: key, family: "equities", kind: "selection", value });
  const items = [sel("AE", 0.3), sel("IE", -0.2), sel("IN", 0.05), sel("PT", -0.01), sel("HF", 0.02),
    { key: "vif", label: "VIF", family: "vif", kind: "vif", value: 0.04 },
    { key: "allocation", label: "Allocation", kind: "allocation", value: -0.03 },
    { key: "mix", label: "Mix", kind: "mix", value: 0.01 },
    { key: "rounding", label: "Rounding", kind: "rounding", value: 0.002 },
    { key: "official", label: "Difference to official", kind: "rounding", value: 0.008 }];
  const attr = { items, total: 0.2, gap: 0.2 - sum(items.map((x) => x.value)) };
  const g = O.groupAttribution(attr, 3);
  assert.deepEqual(g.items.map((x) => x.key), ["AE", "IN", "IE", "other", "vif", "allocation", "mix", "official"]);
  const other = g.items[3];
  assert.equal(other.label, "Other asset classes (2)");
  close(other.value, 0.01);
  assert.deepEqual(other.members.map((m) => m.key), ["PT", "HF"]);
  close(g.items.find((x) => x.key === "mix").value, 0.02);
  close(sum(g.items.map((x) => x.value)), attr.total, 1e-9);
  // A single class left over keeps its own line.
  assert.deepEqual(O.groupAttribution(attr, 4).items.slice(0, 5).map((x) => x.key), ["AE", "IN", "HF", "IE", "PT"]);
  assert.equal(O.groupAttribution(null), null);
  // Rows that round to nothing leave their sum to the mix line, so the column still adds to the total shown.
  const tiny = O.groupAttribution({ items: [sel("A", 0.004), sel("B", 0.004), sel("C", 0.004)], total: 0.012 });
  assert.ok(tiny.items.every((x) => x.value === C.fixed(x.value, 2)));
  close(tiny.items.find((x) => x.key === "mix").value, 0.01);
  close(sum(tiny.items.map((x) => x.value)), C.fixed(tiny.total, 2), 1e-9);
});

const words = (x) => x.parts.map((p) => (typeof p === "string" ? p : p.text)).join("");

test("the watch list puts limits first, then what to watch, then notes, and keeps to its cap", () => {
  const rows = [
    { key: "A", name: "Alpha", w: 42, range: [0, 40], status: "outside" },
    { key: "B", name: "Beta", w: 39.5, range: [0, 40], status: "near" },
    { key: "C", name: "Gamma", w: 10, range: [0, 20], status: "inside", fee: 0.5, verdict: { word: "No alpha before fees", tone: "behind" } },
    { key: "D", name: "Delta", w: 10, range: [0, 20], status: "inside", teShare: 0.5 },
  ];
  const kpis = [{ key: "3y", value: 0.2, target: 1, tone: "" }];
  const checks = [{ status: "pass" }, { status: "note", title: "N" }, { status: "warn", title: "the fee file" }];
  const list = O.watchList({ rows, kpis, checks });
  assert.equal(list.length, O.WATCH);
  assert.deepEqual(list.map((x) => x.key), ["range-A", "target", "fee-C", "te-D", "near-B", "checks"]);
  assert.deepEqual(list.map((x) => x.level), ["act", "watch", "watch", "watch", "watch", "watch"]);
  assert.match(words(list[0]), /above its IRMP range of 0 to 40%/);
  assert.equal(list[0].tab, "portfolio");
  assert.match(words(list[5]), /1 data check needs a look, starting with the fee file/);
  // A seventh item falls off the end; checks that only carry notes add nothing.
  const more = O.watchList({ rows: [...rows, { key: "E", name: "Epsilon", w: 19.5, range: [0, 20], status: "near" }], kpis, checks });
  assert.equal(more.length, O.WATCH);
  assert.equal(more[5].key, "near-E");
  assert.ok(!O.watchList({ rows, kpis, checks: checks.slice(0, 2) }).some((x) => x.key === "checks"));
  // Behind target and below zero is a call to act; nothing to flag gives an empty list.
  const neg = O.watchList({ kpis: [{ key: "3y", value: -0.1, target: 1, tone: "behind" }], provisional: { month: "2026-11" } });
  assert.deepEqual(neg.map((x) => [x.key, x.level]), [["target", "act"]]);
  assert.deepEqual(O.watchList({}), []);
});

test("manager limits join the watch list: over is acted on, several of a kind share a line, and managers costing value are watched", () => {
  const limits = {
    amber: 70,
    wop: [
      { name: "Alpha Group", use: 104, status: "over", assessed: false, overdue: false, pick: 2 },
      { name: "Beta Group", use: 98, status: "amber", assessed: true, overdue: true, pick: 5 },
    ],
    cls: [
      { name: "Gamma", use: 90, status: "amber", assessed: false, overdue: false, pick: 7, cls: "PC", clsName: "Private credit" },
      { name: "Delta", use: 81, status: "amber", assessed: true, overdue: false, pick: 8, cls: "AE", clsName: "Australian equities" },
      { name: "Epsilon", use: 76, status: "amber", assessed: false, overdue: false, pick: 9, cls: "PT", clsName: "Property" },
    ],
    teams: [],
  };
  const list = O.watchList({ limits, managers: [{ name: "Zeta", net: -1.2 }] });
  assert.deepEqual(list.map((x) => [x.key, x.level]), [["lim-wop-2", "act"], ["lim-wop-5", "watch"], ["lim-cls-amber", "watch"], ["mgr-Zeta", "watch"]]);
  // One limit names its manager and links to it; the figure over the limit is red.
  assert.match(words(list[0]), /^Alpha Group is at 104% of its whole-of-portfolio limit, with no qualitative assessment on file\.$/);
  assert.deepEqual([list[0].tab, list[0].drill, list[0].set], ["mcrf-wop", "lim-drill", "limPick=2"]);
  assert.equal(list[0].parts[1].tone, "behind");
  assert.match(words(list[1]), /its qualitative assessment is past the annual review\.$/);
  // Several asset-class limits share one line, led by the most used, and open its class.
  assert.equal(words(list[2]), "Three asset-class limits are at 70% or more, led by Gamma at 90% in private credit; two have no assessment on file.");
  assert.deepEqual([list[2].drill, list[2].set], ["lim-classes", "limCls=PC"]);
  assert.match(words(list[3]), /^Zeta is costing value: −1\.20pp a year/);
  // A group another Count would put over its limit is a note, after what needs a look.
  const flips = O.watchList({ limits: { ...limits, flips: [{ as: "With cash counted", name: "Theta", use: 110, status: "over", pick: 4 }] } });
  const flip = flips.find((x) => x.key === "lim-flip-4");
  assert.equal(flip.level, "note");
  assert.equal(words(flip), "With cash counted, Theta would be over its whole-of-portfolio limit, at 110%.");
  // A group already on a limit's line carries its figure there instead, so the note is not repeated.
  const own = O.watchList({ limits: { ...limits, flips: [{ as: "With cash counted", name: "Beta Group", use: 112, status: "over", pick: 5 }] } });
  assert.ok(!own.some((x) => x.key === "lim-flip-5"));
  assert.equal(words(own.find((x) => x.key === "lim-wop-5")), "Beta Group is at 98% of its whole-of-portfolio limit (112% with cash counted); its qualitative assessment is past the annual review.");
  // Assessments past their annual review are watched, with how many still raise a limit.
  const late = O.watchList({ limits: { amber: 70, overdue: { n: 8, oldest: "November 2024", raise: 5 } } });
  assert.deepEqual(late.map((x) => [x.key, x.level, x.tab, x.drill]), [["lim-overdue", "watch", "mcrf-ac", "lim-register"]]);
  assert.equal(words(late[0]), "Eight qualitative assessments are past the annual review, the longest since November 2024; five of them still raise limits.");
});

test("a class measured partly against inflation or cash plus a margin is not laid at its managers' door", () => {
  const verdict = { word: "No alpha before fees", tone: "behind" };
  const rows = [
    { key: "PT", name: "Property", w: 9, range: [0, 20], status: "inside", fee: 0.4, y3: -2.5, plus: true, verdict },
    { key: "HF", name: "Hedge funds", w: 9, range: [0, 20], status: "inside", fee: 0.4, y3: 0.1, plus: true, verdict },
  ];
  const list = O.watchList({ rows });
  assert.deepEqual(list.map((x) => [x.key, x.level, x.tab, x.drill, x.set]), [["fee-PT", "watch", "returns", "classes", "classPeriod=3y"]]);
  assert.equal(words(list[0]), `Property: ${C.MINUS}2.50pp a year over 3 years against a benchmark partly of inflation or cash `
    + "plus a margin, so some of the gap is the market: one for the asset class review.");
});

test("in a provisional month the target is judged on official figures, with the information ratio it needs", () => {
  const provisional = { month: "2026-11", asof: "2026-11-28", complete: false };
  const kpis = [{ key: "3y", value: -0.2, target: 1, tone: "behind" }, { key: "te", value: 2, ir: 0.1 }];
  const official3y = { value: 0.2, month: "2026-10" };
  const list = O.watchList({ kpis, provisional, official3y });
  assert.deepEqual(list.map((x) => [x.key, x.level]), [["target", "watch"]]);
  assert.equal(words(list[0]), "Net alpha over 3 years is +0.20pp a year to Oct 2026 on official figures, 0.80pp short of the IRMP's "
    + "1.00pp target. That needs an information ratio of 0.50 at 2.00% tracking error, about 5 times the 0.10 achieved: one for "
    + "the next IRMP review.");
  // A ratio within twice the record is given to a decimal place; one at or below zero is quoted as it was.
  const ratio = (ir) => words(O.watchList({ kpis: [kpis[0], { key: "te", value: 2, ir }], provisional, official3y })[0]);
  assert.match(ratio(0.3), /, 1\.7 times the 0\.30 achieved: /);
  assert.match(ratio(-0.05), new RegExp(`tracking error; the 3 years to Oct 2026 gave ${C.MINUS}0\\.05: `));
  // Short only on the provisional month: still listed, saying the official figure meets the target, with no ratio.
  const met = O.watchList({ kpis, provisional, official3y: { value: 1.2, month: "2026-10" } });
  assert.deepEqual(met.map((x) => [x.key, x.level]), [["target", "watch"]]);
  assert.match(words(met[0]), /; the official figure meets the IRMP's 1\.00pp target\.$/);
  // Outside a provisional month the official figure is the month's own, so it changes nothing.
  assert.equal(O.watchList({ kpis: kpis.slice(0, 1), official3y })[0].level, "act");
  // The ratio needed and achieved come from the official 3 years too, where those are judged.
  const own = O.watchList({ kpis, provisional, official3y: { ...official3y, te: 2.5, ir: 0.2 } });
  assert.match(words(own[0]), /information ratio of 0\.40 at 2\.50% tracking error, about 2 times the 0\.20 achieved: /);
});

// Twenty months from July 2023, the last provisional: private credit, unlisted, far below its record and most of the
// month's net alpha; Australian equities in step with its record; cash far from its record but too small to matter;
// the overlay, never judged.
function provisionalFund() {
  const n = 20;
  const last = n - 1;
  const data = fund(n);
  data.bases[505].total.r[last] = 0.1;
  const cls = (key, name, alpha, a) => ({ key, name, family: "x", b: Array(n).fill(0.5), r: alpha.map((v) => 0.5 + v), a });
  const series = (size, end) => Array.from({ length: n }, (_, k) => (k === last ? end : k % 2 ? size : -size));
  const part = (v) => Array.from({ length: n }, (_, k) => (k === last ? v : 0.01));
  const flat = (v) => Array(n).fill(v);
  data.bases[505].attribution = {
    classes: [
      cls("AE", "Australian equities", series(0.1, 0.1), part(-0.06)),
      cls("PC", "Private credit", series(0.1, -2), part(-0.3)),
      cls("CH", "Cash", series(0.01, 0.5), part(0.02)),
      cls("OV", "Overlay", series(0.01, 3), part(-0.2)),
    ],
    month: { closes: flat(1), vif: flat(0), allocation: flat(0), mix: flat(0), rounding: flat(0), toOfficial: flat(0) },
    periods: {},
  };
  data.provisional = [{ month: data.months[last], asof: "2025-02-27", complete: false }];
  data.policy = { illiquid: ["PC"] };
  return data;
}

test("a provisional class figure far from its record, or carrying most of the month, is flagged to confirm", () => {
  const data = provisionalFund();
  const odd = O.outliers(data, "505", 19);
  assert.deepEqual(odd.map((o) => o.key), ["PC"]);
  const pc = odd[0];
  assert.ok(pc.z < -O.Z);
  close(pc.share, 0.75);
  close(pc.pp, -0.3);
  assert.equal(pc.since, "2023-07");
  assert.equal(pc.unlisted, true);
  assert.deepEqual(O.outliers(data, "505", 18), []);
  const [item] = O.watchList({ outliers: odd, provisional: data.provisional[0] });
  assert.deepEqual([item.key, item.level, item.tab, item.drill, item.set], ["outlier-PC", "act", "returns", "attribution", "attrPeriod=month"]);
  assert.equal(item.parts[1].tone, "behind");
  assert.match(words(item), new RegExp(`^Private credit ${C.MINUS}1\\.50% in February 2025 against \\+0\\.50% for its `
    + "benchmark: \\d+\\.\\d standard deviations from its average month since Jul 2023 and 75% of the month's net alpha\\. "
    + "Unlisted, so a daily estimate: confirm before quoting\\.$"));
  // Without a year's record to judge it by, only a class carrying most of the month is flagged.
  data.provisional = [{ month: data.months[10], asof: "2024-05-30", complete: false }];
  data.bases[505].attribution.classes[1].a[10] = -0.3;
  data.bases[505].total.r[10] = 0.1;
  assert.deepEqual(O.outliers(data, "505", 10).map((o) => [o.key, o.z]), [["PC", null]]);
});
