// Run from this folder with: node --test
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const C = require("./fcim_calc.js");

const M = C.MINUS;
const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

// Two months of a made-up total with two asset classes, an overlay and period figures that add up.
function synthetic() {
  const months = ["2026-07", "2026-08"];
  const total = {
    r: [0.5, -0.42], b: [0.3, 0.18], rFytd: [0.5, 0.35], bFytd: [0.3, 0.41], r1y: [6.1, 7.32], b1y: [5.9, 7.05],
    r3y: [8.2, 8.64], b3y: [8.0, 8.46], share: { FCIM: [88, 88], VIF: [12, 12], CASH: [0, 0] },
    bmv: [9e10, 9.1e10], src: { r: "oo", b: "dd", rFytd: "oo", bFytd: "dd", r1y: "oo", b1y: "dd", r3y: "oo", b3y: "dd" },
  };
  const cls = (key, name, family, a, al, aFytd, alFytd) => ({ key, name, family, a, al, aFytd, alFytd, a1y: [null, null], al1y: [null, null] });
  const classes = [
    cls("AE", "Australian equities", "equities", [0.15, -0.54], [0.02, -0.01], [0.15, -0.05], [0.02, 0.01]),
    cls("PE", "Private equity", "alternatives", [null, null], [null, null], [null, null], [null, null]),
    cls("OV", "AAA overlay and WoP", "overlay", [0.05, 0.04], [0, 0], [0.05, 0.09], [0, 0]),
  ];
  const month = {
    selection: [0.2, -0.5], allocation: [0.02, -0.01], mix: [-0.02, -0.09], rounding: [0, 0], vif: [null, null],
    closes: [0, 0],
  };
  const fytd = {
    selection: [0.2, 0.04], allocation: [0.02, 0.01], mix: [-0.02, -0.11], rounding: [0, -0.0002],
    compounding: [0, 0.0002], toOfficial: [0, 0], vif: [0, 0], closes: [0, 0],
  };
  const basis = { total, attribution: { classes, month, periods: { fytd, "1y": { closes: [null, null] } } } };
  return { months, splice: "2023-07", bases: { "509": basis } };
}

test("numbers use a true minus sign, never show negative zero, and sign positives", () => {
  assert.equal(C.fmt(-0.3456), `${M}0.35`);
  assert.equal(C.fmt(-0.004), "0.00");
  assert.equal(C.signed(0.374), "+0.37");
  assert.equal(C.signed(-0.001), "0.00");
  assert.equal(C.fmt(1234.5, 1), "1,234.5");
  assert.equal(C.fmt(null), "n/a");
  assert.equal(C.magnitude(-0.58), "0.58");
  assert.equal(C.money(4.21837e10), "$42.2bn");
  assert.equal(C.money(-2.71e7), `${M}$27.1m`);
  assert.equal(C.plain(0.1234567), "0.123457");
  assert.equal(C.plain(null), "");
});

test("month and financial-year helpers", () => {
  assert.equal(C.addMonths("2026-10", 3), "2027-01");
  assert.equal(C.addMonths("2026-01", -1), "2025-12");
  assert.equal(C.fyStart("2026-10"), "2026-07");
  assert.equal(C.fyStart("2027-03"), "2026-07");
  assert.equal(C.fyName("2026-07"), `2026${C.DASH}27`);
  assert.equal(C.fyName("2000-03"), `1999${C.DASH}00`);
  assert.deepEqual([C.fyMonths("2027-02")[0], C.fyMonths("2027-02")[11], C.fyMonths("2027-02").length], ["2026-07", "2027-06", 12]);
  assert.equal(C.lastDay("2024-02"), 29);
  assert.equal(C.span("2026-07", "2026-10"), `Jul ${C.DASH} Oct 2026`);
  assert.equal(C.span("2025-07", "2026-06"), `Jul 2025 ${C.DASH} Jun 2026`);
  assert.equal(C.span("2026-10", "2026-10"), "Oct 2026");
  assert.equal(C.longMonth("2026-10"), "October 2026");
  assert.equal(C.dateLabel("2026-11-12"), "12 November 2026");
});

test("alpha words follow the figure as shown, with wider steps for longer periods", () => {
  const word = (v, kind) => C.category(v, kind).key;
  assert.equal(word(0.044), "in-line");
  assert.equal(word(-0.044), "in-line");
  assert.equal(word(0.049), "ahead");
  assert.equal(word(-0.244), "behind");
  assert.equal(word(-0.249), "well-behind");
  assert.equal(word(0.25), "well-ahead");
  assert.equal(word(0.094, "period"), "in-line");
  assert.equal(word(0.0999, "period"), "ahead");
  assert.equal(word(-0.494, "period"), "behind");
  assert.equal(word(0.5, "fytd"), "well-ahead");
  assert.equal(C.category(null), null);
  assert.equal(C.category(-0.3).word, "Well behind");
  assert.equal(C.category(0.1).phrase, "ahead of");
});

test("monthly attribution items add up to net alpha and skip classes not held", () => {
  const d = synthetic();
  const a = C.attribution(d.bases["509"], "month", 1);
  close(a.total, -0.6);
  close(a.gap, 0, 1e-12);
  assert.deepEqual(a.items.map((x) => x.key), ["AE", "OV", "allocation", "mix", "rounding"]);
  assert.equal(a.items.find((x) => x.key === "rounding").label, "Rounding");
});

test("period attribution folds compounding into rounding and shows a material difference to official", () => {
  const d = synthetic();
  const fy = d.bases["509"].attribution.periods.fytd;
  let a = C.attribution(d.bases["509"], "fytd", 1);
  close(a.total, -0.06);
  close(a.gap, 0, 1e-12);
  assert.equal(a.items.find((x) => x.key === "rounding").label, "Rounding and compounding");
  assert.equal(a.items.some((x) => x.key === "official"), false);
  fy.toOfficial[1] = 0.01;
  fy.mix[1] = -0.12;
  a = C.attribution(d.bases["509"], "fytd", 1);
  close(a.items.find((x) => x.key === "official").value, 0.01);
  close(a.gap, 0, 1e-12);
  assert.equal(C.attribution(d.bases["509"], "1y", 1), null);
});

test("waterfall bars run on from each other and end at the total", () => {
  const rows = C.waterfall([{ key: "a", value: 0.2 }, { key: "b", value: -0.5 }], -0.3);
  assert.deepEqual(rows.map((r) => [r.start, r.end].map((v) => Number(v.toFixed(10)))), [[0, 0.2], [0.2, -0.3], [0, -0.3]]);
  assert.equal(rows[2].kind, "total");
});

test("nice scales include zero and cover the range", () => {
  const s = C.niceScale(-0.87, 0.64);
  assert.deepEqual(s.ticks, [-1, -0.5, 0, 0.5, 1]);
  assert.ok(C.niceScale(2, 2).ticks.length >= 2);
  assert.deepEqual(C.extent([null, 3, -1, undefined]), [-1, 3]);
});

test("the trailing average waits for a full run of months and starts again after a gap", () => {
  assert.deepEqual(C.trailingMean([1, 2, 3, null, 4, 5, 6], 3), [null, null, 2, null, null, null, 5]);
});

test("the statement uses category words and leaves out what it cannot say", () => {
  const d = synthetic();
  const s = C.statement(d, "509", 1);
  assert.equal(s.name, "FCIM + VIF");
  assert.equal(s.category.key, "well-behind");
  assert.equal(s.sentences[0], `In August 2026, FCIM + VIF returned ${M}0.42% after fees, well behind its benchmark of 0.18%: a net alpha of ${M}0.60pp.`);
  assert.equal(s.sentences[1], `For the financial year to date (Jul ${C.DASH} Aug 2026), the return is 0.35% against 0.41%: in line (${M}0.06pp).`);
  assert.equal(s.sentences[2], "Over 1 year it is ahead by 0.27pp, and over 3 years ahead by 0.18pp a year.");
  assert.match(s.html[0], new RegExp(`<span class="fig behind">${M}0\\.60pp</span>`));
  assert.match(s.html[2], /<span class="fig ahead">ahead by 0\.27pp<\/span>/);
  assert.deepEqual(s.html.map((h) => h.replace(/<[^>]+>/g, "")), s.sentences);
  const july = C.statement(d, "509", 0);
  assert.equal(july.sentences.length, 2);
  d.months = ["2023-05", "2023-06"];
  assert.equal(C.statement(d, "509", 1).name, "FCIM");
  d.bases["509"].total.b[1] = null;
  assert.match(C.statement(d, "509", 1).sentences[0], /not in the Vault/);
});

test("the statement ranks a month in the top or bottom tenth of the record, once there are two years of it", () => {
  const months = Array.from({ length: 30 }, (_, k) => C.addMonths("2024-01", k));
  const alpha = months.map((_, k) => (k % 2 ? 1 : -1) * (0.2 - k / 1000));
  alpha[3] = -0.5;
  alpha[25] = 0.4;
  alpha[29] = -0.3;
  const total = { r: alpha.map((v) => v + 1), b: alpha.map(() => 1) };
  const d = { months, splice: "2023-07", bases: { "509": { total } } };
  const last = (i) => C.statement(d, "509", i).sentences.at(-1);
  assert.equal(last(29), "It is the 2nd lowest monthly net alpha of the 30 months from January 2024 to June 2026, "
    + "and the lowest since April 2024.");
  assert.equal(last(25), "It is the highest monthly net alpha of the 26 months from January 2024 to February 2026.");
  assert.equal(C.statement(d, "509", 28).sentences.length, 1);
  assert.equal(C.statement(d, "509", 22).sentences.length, 1);
  d.provisional = [{ month: months[29], asof: "2026-06-12", complete: false, share: 0.4, days: 9 }];
  assert.equal(C.statement(d, "509", 29).sentences.length, 1, "a part month is not ranked against whole ones");
  d.provisional[0].complete = true;
  assert.equal(C.statement(d, "509", 29).sentences.length, 1, "nor is a whole provisional month, an estimate");
  assert.deepEqual([1, 2, 3, 11, 12, 22, 103].map(C.ordinal), ["1st", "2nd", "3rd", "11th", "12th", "22nd", "103rd"]);
});

test("a provisional month says so in the statement and in the download", () => {
  const d = synthetic();
  d.provisional = [{ month: "2026-08", asof: "2026-08-31", complete: true, share: 1, days: 21 }];
  assert.match(C.statement(d, "509", 1).sentences[0], /^In August 2026, on provisional figures, FCIM \+ VIF returned /);
  assert.match(C.statement(d, "509", 0).sentences[0], /^In July 2026, FCIM \+ VIF returned /);
  assert.deepEqual(C.monthlyRows(d, "509").map((r) => r.at(-1)),
    ["Figures", "Official", "Provisional, from State Street's daily figures to 2026-08-31"]);
  d.provisional[0] = { month: "2026-08", asof: "2026-08-19", complete: false, share: 0.6, days: 14 };
  assert.match(C.statement(d, "509", 1).sentences[0], /^In the month to 19 August 2026, on provisional figures, /);
  assert.equal(C.monthlyRows(d, "509")[2].at(-1), "Provisional, from State Street's daily figures to 2026-08-19 (part month)");
});

test("CSV cells are quoted only when needed", () => {
  assert.equal(C.csvCell('a,"b"'), '"a,""b"""');
  assert.equal(C.csvCell(null), "");
  assert.equal(C.toCsv([["a", 1], ["b", 2]]), "a,1\r\nb,2\r\n");
  const rows = C.monthlyRows(synthetic(), "509");
  assert.equal(rows.length, 3);
  assert.ok(rows.every((r) => r.length === rows[0].length));
  assert.equal(rows[2][3], String(Number((-0.6).toFixed(6))));
});

// Ties the page's arithmetic to the refreshed data. Skipped on computers without data/fcim_data.json.
const DATA_FILE = path.join(__dirname, "data", "fcim_data.json");
test("refreshed data: attribution adds up to official net alpha every month and period", { skip: !fs.existsSync(DATA_FILE) && "no refreshed data on this computer" }, () => {
  const d = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  const first = d.months.indexOf(d.attributionFrom);
  assert.ok(first > 0);
  let periods = 0;
  for (const key of ["509", "505"]) {
    const basis = d.bases[key];
    for (let i = first; i < d.months.length; i++) {
      const a = C.attribution(basis, "month", i);
      if (C.provisionalOf(d, d.months[i])?.incomplete) {
        assert.equal(a, null, `${key} ${d.months[i]} incomplete attribution`);
        assert.equal(basis.total.r[i], null);
        assert.equal(basis.total.b[i], null);
        continue;
      }
      assert.ok(a, `${key} ${d.months[i]} month attribution`);
      assert.ok(Math.abs(a.gap) < 2e-5, `${key} ${d.months[i]} month gap ${a.gap}`);
      for (const p of ["fytd", "1y"]) {
        const lp = C.attribution(basis, p, i);
        if (!lp) continue;
        periods += 1;
        assert.ok(Math.abs(lp.gap) < 2e-5, `${key} ${d.months[i]} ${p} gap ${lp.gap}`);
      }
      assert.ok(C.statement(d, key, i).sentences.length >= 1);
    }
  }
  assert.ok(periods > 200, `only ${periods} linked periods`);
  assert.ok(d.checks.every((c) => ["pass", "note", "warn"].includes(c.status)));
});
