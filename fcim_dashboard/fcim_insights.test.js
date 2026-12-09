// Run from this folder with: node --test
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("./fcim_calc.js");
const P = require("./fcim_portfolio.js");
const I = require("./fcim_insights.js");

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
const wave = (n, size, freq, phase = 0, mean = 0) => Array.from({ length: n }, (_, k) => mean + size * Math.sin(k * freq + phase));
const grow = (r, i0, i1) => {
  let g = 1;
  for (let k = i0; k <= i1; k++) g *= 1 + r[k] / 100;
  return g;
};
// The financial year to date, and 3 years a year, to each month, as the refresh gives them.
function periods(r, months) {
  const fy = months.map((m, k) => (grow(r, months.indexOf(C.fyStart(m)), k) - 1) * 100);
  const y3 = r.map((_, k) => (k >= 35 ? (Math.pow(grow(r, k - 35, k), 1 / 3) - 1) * 100 : null));
  return { fy, y3 };
}

// A made-up fund of $10bn over the 61 months to July 2026, the last of them provisional. Australian equities'
// managers trail steadily after fees and international equities' lead; infrastructure, measured against inflation
// plus a margin, trails; hedge funds show no skill.
function fund() {
  const T = 61;
  const months = Array.from({ length: T }, (_, k) => C.addMonths("2021-07", k));
  const value = 1e10;
  const spec = [
    // Key, name, family, benchmark, weight, benchmark (mean, size, frequency), alpha (mean, size, frequency), fee a month.
    ["AE", "Australian equities", "equities", "S&P/ASX 300 Accumulation", 20, [0.7, 4, 0.9], [-0.06, 0.2, 2.3], 0.03],
    ["IE", "International equities", "equities", "MSCI ACWI ex Australia", 35, [0.8, 3.5, 1.3], [0.12, 0.3, 1.7], 0.04],
    ["IN", "Infrastructure", "real", "CPI + 4% p.a.", 15, [0.6, 0.1, 0.4], [-0.08, 0.5, 0.7], 0.06],
    ["HF", "Hedge funds", "alternatives", "HFRI Fund of Funds Composite", 20, [0.4, 0.8, 2.1], [0, 0.2, 2.9], 0.08],
    ["CH", "Cash", "defensive", "Bloomberg AusBond Bank Bill", 10, [0.25, 0.05, 0.3], [0, 0.01, 1.1], 0],
  ];
  const zeros = months.map(() => 0);
  const fees = [];
  const classes = spec.map(([key, name, family, benchmark, w, bw, aw, fee], j) => {
    const b = wave(T, bw[1], bw[2], j, bw[0]);
    const alpha = wave(T, aw[1], aw[2], j * 0.6, aw[0]);
    const r = b.map((v, k) => v + alpha[k]);
    const a = alpha.map((v) => (w * v) / 100);
    const pr = periods(r, months);
    const pb = periods(b, months);
    fees.push({ key, fee: months.map(() => fee), allow: zeros });
    return {
      key, name, family, benchmark, w: months.map(() => w), saa: months.map(() => w), bmv: months.map(() => (w / 100) * value),
      r, b, a, rFytd: pr.fy, bFytd: pb.fy, r3y: pr.y3, b3y: pb.y3,
      aFytd: months.map((m, k) => a.slice(months.indexOf(C.fyStart(m)), k + 1).reduce((s, v) => s + v, 0)),
    };
  });
  const r = months.map((_, k) => classes.reduce((s, c) => s + (c.w[k] * c.r[k]) / 100, 0));
  const b = months.map((_, k) => classes.reduce((s, c) => s + (c.w[k] * c.b[k]) / 100, 0));
  const pr = periods(r, months);
  const pb = periods(b, months);
  const part = { closes: months.map(() => 1), allocation: zeros, mix: zeros, vif: zeros, rounding: zeros, compounding: zeros, toOfficial: zeros };
  return {
    months, attributionFrom: months[0], provisional: [{ month: months[T - 1], complete: false }],
    bases: {
      505: {
        total: { r, b, bmv: months.map(() => value), rFytd: pr.fy, bFytd: pb.fy, r3y: pr.y3, b3y: pb.y3 },
        attribution: { classes, month: part, periods: { fytd: part, "1y": part } },
      },
    },
    fees: {
      from: months[0],
      total: { fee: months.map((_, k) => fees.reduce((s, f, j) => s + (classes[j].w[k] * f.fee[k]) / 100, 0)), allow: zeros },
      classes: fees,
    },
    policy: {
      alphaTarget: 0.75,
      governance: { dynamic: "CIO, within ranges, for under 3 years", medium: "CIO and CEO", strategic: "Board" },
      ranges: { AE: [10, 30], IE: [25, 45], IN: [5, 25], HF: [10, 25], CH: [0, 20] },
      illiquid: ["IN"], semiLiquid: ["HF"], move: 2,
      cma: {
        horizon: "10 years", keys: ["AE", "IE", "IN", "HF", "CH"], ret: [7, 7.5, 6.5, 5.5, 3], vol: [16, 15, 9, 5, 1],
        corr: [[1, 0.6, 0.4, 0.3, 0], [0.6, 1, 0.4, 0.3, 0], [0.4, 0.4, 1, 0.2, 0], [0.3, 0.3, 0.2, 1, 0], [0, 0, 0, 0, 1]],
      },
      saa: { current: { AE: 20, IE: 35, IN: 15, HF: 20, CH: 10 }, destination: { AE: 20, IE: 35, IN: 15, HF: 20, CH: 10 } },
    },
  };
}

// The fund with a second basis, as if ESS franking credits added `add` a month to every class's return.
function franked(data, add = 0.02) {
  const base = data.bases["505"];
  const lift = (r) => r.map((v) => v + add);
  const classes = base.attribution.classes.map((c) => {
    const r = lift(c.r);
    const pr = periods(r, data.months);
    return { ...c, r, rFytd: pr.fy, r3y: pr.y3 };
  });
  const r = lift(base.total.r);
  const pr = periods(r, data.months);
  data.bases["509"] = { total: { ...base.total, r, rFytd: pr.fy, r3y: pr.y3 }, attribution: { ...base.attribution, classes } };
  return data;
}

// An optimiser's plan with two sure moves, shaped as plan() gives it, with `over` replacing any part.
const plan = (over = {}) => ({
  lens: "irmp", s: 90, draws: 200, horizon: 10,
  moves: [
    { key: "IE", name: "International equities", now: 35, lo: 33, hi: 37, sure: true, dir: 1, delta: 1.5, pace: "listed", why: "step", edge: null },
    { key: "IN", name: "Infrastructure", now: 15, lo: 13, hi: 17, sure: true, dir: -1, delta: -1.5, pace: "illiquid", why: "liquidity", edge: null },
  ],
  gain: { dollars: 5e6, beta: 0.02, alpha: 0.01, geo: 0.03 },
  odds: { better: 0.85, low: -0.01, high: 0.05, dollars: { low: -1e6, high: 1e7 } },
  liquidity: { dollars: 2e6 },
  ...over,
});
const words = (parts) => I.text(parts);
const clean = (s) => assert.ok(!/undefined|NaN|null|n\/a|\[object/.test(s), `"${s}" has a missing figure`);

test("decisions rest on the last official month, while the headline figures follow the month shown", () => {
  const data = fund();
  const i = data.months.length - 1;
  assert.equal(I.officialEnd(data, i), i - 1);
  assert.equal(I.officialEnd(data, i - 1), i - 1);
  const page = I.build(data, "505", i);
  assert.deepEqual([page.month, page.official, page.e, page.pending], [data.months[i], data.months[i - 1], i - 1, true]);
  assert.ok(page.kpis.find((k) => k.key === "fytd").provisional);
  assert.ok(!page.kpis.find((k) => k.key === "value").provisional);
  assert.ok(page.kpis.find((k) => k.key === "value").note.endsWith(C.monthLabel(data.months[i - 1])));
});

test("the headline figures tie to the official series, and the 3 years are judged against the IRMP's target", () => {
  const data = fund();
  const t = data.bases["505"].total;
  const i = data.months.length - 2;
  const of = (d) => Object.fromEntries(I.kpis(d, "505", i).map((k) => [k.key, k]));
  const k = of(data);
  close(k.fytd.value, t.rFytd[i] - t.bFytd[i]);
  const y3 = t.r3y[i] - t.b3y[i];
  close(k["3y"].value, y3);
  assert.ok(y3 > 0);
  data.policy.alphaTarget = y3 + 0.5;
  assert.deepEqual([of(data)["3y"].tone, of(data)["3y"].note], ["", "0.50pp short of the IRMP's target of " + C.fmt(y3 + 0.5) + "pp"]);
  data.policy.alphaTarget = y3 - 0.1;
  assert.equal(of(data)["3y"].tone, "ahead");
  assert.ok(of(data)["3y"].note.startsWith("At or above the IRMP's target"));
  // Fees over the last 3 years: the fund's fee is its classes' fees by weight.
  close(k.fees.value, ((0.2 * 0.36 + 0.35 * 0.48 + 0.15 * 0.72 + 0.2 * 0.96) / 100) * 1e10, 2e5);
  Object.values(k).forEach((x) => clean(`${x.text} ${x.note}`));
});

test("a listed class that trails steadily after fees is a case for indexing, at its shrunk expected gain", () => {
  const data = fund();
  const e = data.months.length - 2;
  const ev = I.evidence(data, "505", e);
  const cards = I.managerCards(ev, data.policy);
  assert.deepEqual(cards.map((c) => [c.theme, c.classes]), [["managers", ["AE"]]]);
  const card = cards[0];
  const ae = ev.rows.find((r) => r.key === "AE");
  const gain = -ae.rec.expect.mean + ae.rec.allowance - I.INDEX;
  close(card.dollars.mid, (gain / 100) * ae.value, 1e-3);
  assert.ok(card.dollars.low < card.dollars.mid && card.dollars.mid < card.dollars.high);
  assert.ok(card.confidence >= I.SURE);
  assert.deepEqual([card.feasibility.who, card.feasibility.how], ["the CIO", "Within weeks"]);
  [card.title, ...card.why].forEach((p) => clean(words(p)));
  clean(card.change);
  // Infrastructure trails as steadily, but against inflation plus a margin, so it is left to a peer comparison.
  const inf = ev.rows.find((r) => r.key === "IN");
  assert.ok(inf.plus && inf.rec.net < 0 && inf.rec.steady);
  assert.ok(!ev.rows.find((r) => r.key === "AE").plus);
});

test("a manager's record must be three years long and steady before it counts", () => {
  const short = fund();
  const e = short.months.length - 2;
  const ae = short.bases["505"].attribution.classes.find((c) => c.key === "AE");
  for (let k = 0; k < e - 30; k++) ae.r[k] = null;
  assert.deepEqual(I.managerCards(I.evidence(short, "505", e), short.policy), []);
  // Ahead in the first half and behind in the second: one stretch, not a record.
  const turn = fund();
  const c = turn.bases["505"].attribution.classes.find((x) => x.key === "AE");
  for (let k = 0; k < 30; k++) c.r[k] = c.b[k] + 0.2;
  const ev = I.evidence(turn, "505", e);
  assert.equal(ev.rows.find((r) => r.key === "AE").rec.steady, false);
  assert.deepEqual(I.managerCards(ev, turn.policy), []);
  // Nor is it a case for a review: on its whole record, the managers beat an index after fees.
  assert.equal(I.reviewCard(ev, turn.policy, "June 2026"), null);
});

test("a listed class that trailed after fees, but not steadily, goes to a review with indexing as the alternative", () => {
  const data = fund();
  const e = data.months.length - 2;
  const c = data.bases["505"].attribution.classes.find((x) => x.key === "AE");
  for (let k = 0; k < 30; k++) c.r[k] += 0.1;
  const ev = I.evidence(data, "505", e);
  const ae = ev.rows.find((r) => r.key === "AE");
  assert.ok(!ae.rec.steady && ae.rec.halves[0] > 0 && ae.rec.halves[1] < 0 && ae.fee.net < 0);
  assert.deepEqual(I.managerCards(ev, data.policy), []);
  const card = I.reviewCard(ev, data.policy, C.longMonth(data.months[e]));
  assert.deepEqual([card.theme, card.key, card.tab, card.classes], ["managers", "review", "fees", ["AE"]]);
  const gain = -ae.rec.expect.mean + ae.rec.allowance - I.INDEX;
  close(card.dollars.mid, (gain / 100) * ae.value, 1e-3);
  assert.ok(gain > 0 && card.confidence >= 0.5 && card.confidence <= 1);
  assert.ok(words(card.why[0]).startsWith(`Australian equities: net alpha of ${C.signed(ae.fee.net)}pp a year over the 3 years `
    + `to June 2026, after fees of ${C.fmt(ae.fee.fee)}pp a year.`), words(card.why[0]));
  assert.match(words(card.why[0]), /in the first half and −[\d.]+pp a year in the second, so one stretch could be luck\.$/);
  assert.match(words(card.why[1]), /^Indexing would add an expected \$[\d.]+m a year, with an? \d+% chance of adding value\.$/);
  assert.deepEqual([card.feasibility.who, card.feasibility.how], ["the CIO", "Within a year"]);
  [card.title, ...card.why].forEach((p) => clean(words(p)));
  clean(card.change);
  // On the page it stands in for the case for indexing, which a steady record makes instead.
  const last = data.months.length - 1;
  assert.ok(I.build(data, "505", last).decisions.some((d) => d.key === "review"));
  const steady = I.build(fund(), "505", last).decisions;
  assert.ok(steady.some((d) => d.key === "managers-listed") && !steady.some((d) => d.key === "review"));
  // A class measured against inflation plus a margin, or one that cannot be indexed, is never reviewed for indexing.
  assert.deepEqual(I.reviewCard(I.evidence(fund(), "505", e), data.policy, "June 2026").classes, ["AE"]);
});

test("active risk moves from a listed class without skill to one with it, no class more than doubling or halving", () => {
  const data = fund();
  const e = data.months.length - 2;
  const ev = I.evidence(data, "505", e);
  const inp = P.build(data, "505", e, "irmp");
  const card = I.riskCard(inp, ev, data.policy, data.bases["505"].total.bmv[e]);
  assert.ok(card);
  assert.deepEqual(card.classes, ["IE", "AE"]);
  assert.ok(card.dollars.mid > 0 && card.confidence > 0.5 && card.confidence <= 1);
  const times = Number(card.action.match(/up to ([\d.]+) times/)[1]);
  assert.ok(times > 1 && times <= 2);
  // Neither the plus-benchmark class nor cash takes part, whatever their figures.
  assert.ok(!card.classes.includes("IN") && !card.classes.includes("CH"));
  card.why.forEach((p) => clean(words(p)));
  // Nor does a class another decision already covers.
  const rest = I.riskCard(inp, ev, data.policy, data.bases["505"].total.bmv[e], ["AE"]);
  assert.ok(!rest || !rest.classes.includes("AE"));
});

test("a tilt needs sure moves, good odds and a gain; otherwise holding the mix is the decision", () => {
  const policy = fund().policy;
  const tilt = I.tiltCard({ irmp: plan(), record: plan() }, policy);
  assert.equal(tilt.theme, "tilt");
  assert.equal(words(tilt.title), "Tilt towards International equities, away from Infrastructure");
  assert.deepEqual([tilt.grade.key, tilt.confidence, tilt.feasibility.how], ["moderate", 0.85, "Over several years"]);
  assert.match(tilt.feasibility.constraint, /Infrastructure can move only 2\.0pp now/);
  assert.match(tilt.feasibility.constraint, /International equities moves at most 2\.0pp at one review/);
  [tilt.title, ...tilt.why].forEach((p) => clean(words(p)));
  // When the record lens disagrees, the evidence is weaker.
  const against = plan({ moves: plan().moves.map((m) => ({ ...m, dir: -m.dir })) });
  assert.equal(I.tiltCard({ irmp: plan(), record: against }, policy).grade.key, "weak");
  // No sure move, poor odds or no gain: no tilt, and the hold card says why.
  const cases = [
    [plan({ moves: plan().moves.map((m) => ({ ...m, sure: false })) }), /No move within the IRMP's ranges/],
    [plan({ odds: { ...plan().odds, better: 0.6 } }), /only 60% of resamples/],
    [plan({ gain: { ...plan().gain, dollars: -1e6 } }), /no mix within the IRMP's ranges adds/],
  ];
  for (const [p, why] of cases) {
    assert.equal(I.tiltCard({ irmp: p }, policy), null);
    const hold = I.holdCard({ irmp: p }, policy);
    assert.deepEqual([hold.theme, hold.score], ["hold", 0]);
    assert.match(words(hold.why[0]), why);
  }
});

test("holding the mix notes when the fund's own record alone favours another, and why the record does not decide", () => {
  const policy = fund().policy;
  const weak = plan({ odds: { ...plan().odds, better: 0.6 } });
  const strong = plan({ gain: { ...plan().gain, dollars: 3e7 }, odds: { ...plan().odds, better: 0.95 } });
  const hold = I.holdCard({ irmp: weak, record: strong }, policy, 1e6, 85 / 12);
  assert.equal(hold.why.length, 2);
  assert.match(words(hold.why[1]), /^Judged on the fund's own record of 7\.1 years alone, a different mix would add an expected \$30(\.0)?m a year\. A few years of returns are a weak guide to the next 10 years, so decisions rest on the IRMP's assumptions\.$/);
  hold.why.forEach((p) => clean(words(p)));
  // Not when the record's case is unsure or too small to matter, or when the record is the only lens.
  assert.equal(I.holdCard({ irmp: weak, record: weak }, policy, 1e6, 7).why.length, 1);
  assert.equal(I.holdCard({ irmp: weak, record: strong }, policy, 5e7, 7).why.length, 1);
  assert.equal(I.holdCard({ record: strong }, policy, 5e7, 7).why.length, 1);
});

test("the page keeps one decision a theme, at most three, each worth at least the material amount", () => {
  const card = (theme, mid, confidence, score = 1) => ({ theme, dollars: { mid }, confidence, feasibility: { score } });
  const out = I.decide([card("a", 10, 0.9), card("a", 20, 0.9), card("b", 5, 0.8), card("c", 1, 1), card("d", 50, 0.1)]);
  assert.deepEqual(out.map((c) => [c.theme, c.dollars.mid]), [["a", 20], ["d", 50], ["b", 5]]);
  const data = fund();
  const i = data.months.length - 1;
  const material = (I.MATERIAL / 100) * 1e10;
  const page = I.build(data, "505", i, { plans: { irmp: plan(), record: plan() } });
  assert.ok(page.decisions.length <= I.CARDS && page.decisions.length > 0);
  assert.equal(new Set(page.decisions.map((c) => c.theme)).size, page.decisions.length);
  page.decisions.forEach((c) => assert.ok(c.theme === "hold" || c.dollars.mid >= material));
  assert.ok(page.decisions.some((c) => c.theme === "tilt"));
  // No class is in two decisions: one a manager decision covers stays out of the risk decision.
  const covered = page.decisions.filter((c) => c.theme.startsWith("managers")).flatMap((c) => c.classes);
  assert.ok(covered.length > 0);
  page.decisions.filter((c) => c.theme === "risk").forEach((c) => assert.ok(!c.classes.some((k) => covered.includes(k)), c.classes));
  // A tilt worth less than the material amount gives way to holding the mix, which says so.
  const small = I.build(data, "505", i, { plans: { irmp: plan({ gain: { ...plan().gain, dollars: material / 2 } }) } });
  const hold = small.decisions.find((c) => c.theme === "hold");
  assert.ok(!small.decisions.some((c) => c.theme === "tilt"));
  assert.match(words(hold.why[0]), /a change needs to be worth its costs/);
  page.decisions.forEach((c) => [c.title, ...c.why].forEach((p) => clean(words(p))));
});

test("insights take at most two from each tab, in the order of the tabs, with every figure filled", () => {
  const data = fund();
  const page = I.build(data, "505", data.months.length - 1, { plans: { irmp: plan(), record: plan() } });
  const tabs = page.insights.map((x) => x.tab);
  assert.ok(tabs.length > 0 && tabs.length <= I.PER_TAB * I.TABS.length);
  I.TABS.forEach((tab) => assert.ok(tabs.filter((t) => t === tab).length <= I.PER_TAB));
  const order = tabs.map((t) => I.TABS.indexOf(t));
  assert.deepEqual(order, order.slice().sort((p, q) => p - q));
  page.insights.forEach((x) => {
    x.parts.forEach((p) => assert.ok(typeof p === "string" || (typeof p.text === "string" && typeof p.tone === "string")));
    clean(words(x.parts));
  });
  // The scorecard has a row for each class held, with the plan's move where there is one.
  assert.deepEqual(page.scorecard.map((r) => r.key), ["AE", "IE", "IN", "HF", "CH"]);
  assert.equal(page.scorecard.find((r) => r.key === "IE").move.dir, 1);
  assert.equal(page.scorecard.find((r) => r.key === "IE").both, true);
});

test("a complete provisional month is a whole month; only a part month falls back to the one before", () => {
  const data = fund();
  const i = data.months.length - 1;
  data.provisional = [{ month: data.months[i - 1], complete: true }, { month: data.months[i], complete: false }];
  assert.equal(I.officialEnd(data, i), i - 1);
  assert.equal(I.officialEnd(data, i - 1), i - 1);
});

test("fee figures stay on the Fees tab's basis, without ESS franking credits, whichever basis the page shows", () => {
  const data = franked(fund());
  const i = data.months.length - 1;
  const ctx = { plans: { irmp: plan(), record: plan() } };
  const [net, frank] = ["505", "509"].map((key) => I.build(data, key, i, ctx));
  const fees = (p) => p.kpis.find((k) => k.key === "fees");
  assert.deepEqual([fees(frank).value, fees(frank).note], [fees(net).value, fees(net).note]);
  assert.deepEqual(frank.scorecard.map((r) => [r.fee, r.verdict]), net.scorecard.map((r) => [r.fee, r.verdict]));
  const cover = (p) => words(p.insights.find((x) => x.key === "cover").parts);
  assert.equal(cover(frank), cover(net).replace(". Net alpha was", ". Net alpha, without ESS franking credits, was"));
  // The franked basis has more alpha before fees of its own, so the figures would differ had they followed it.
  const ev = I.evidence(data, "509", I.officialEnd(data, i));
  assert.ok(ev.rows.every((r) => r.fee && r.fee.gross > r.feeTab.gross));
});

test("figures are escaped and set apart in HTML, and decisions name who takes them", () => {
  assert.equal(I.html(["a < b, ", { text: "+1.00pp", tone: "ahead" }, " & ", { text: "2", tone: "" }]),
    'a &lt; b, <span class="fig ahead">+1.00pp</span> &amp; <span class="fig">2</span>');
  const policy = { governance: { dynamic: "CIO, within ranges", strategic: "The Board, on advice" } };
  assert.equal(I.who(policy, "dynamic"), "the CIO");
  assert.equal(I.who(policy, "strategic"), "The Board");
  assert.equal(I.who(policy, "medium"), "the CIO and CEO");
  assert.equal(I.who({}, "dynamic"), "the CIO");
});
