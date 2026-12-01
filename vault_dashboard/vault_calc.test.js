// Run from this folder with: node --test
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const C = require("./vault_calc.js");

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

function synthetic() {
  const months = C.monthRange("2015-01-31", 120);
  const wave = (j, base, amp) => base + amp * Math.sin(j / 5);
  const clients = [
    { code: "A", inception: null, horizonYears: 8, spread: 4.6, index: "CPI", fum: 15000, base: 0.6 },
    { code: "B", inception: null, horizonYears: 10, spread: 4.25, index: "WPI", fum: 5000, base: 0.75 },
    { code: "C", inception: "2022-09-30", horizonYears: 10, spread: 4, index: "AWE", fum: 10000, base: 0.8 },
  ].map((c, k) => {
    const start = c.inception ? months.indexOf(c.inception) : 0;
    return {
      code: c.code, entity: c.code, inception: c.inception,
      objectiveInfo: { text: c.code, index: c.index, spread: c.spread, horizonYears: c.horizonYears, history: [] },
      actual: months.map((_, j) => (j < start ? null : wave(j + k, c.base, 1.8))),
      objective: months.map((_, j) => (j < start ? null : wave(j, 0.62, 0.15))),
      fum: months.map(() => c.fum),
    };
  });
  const forecast = {
    years: 8,
    quarters: [
      { end: "2025-03-31", label: "Mar qtr 2025", months: ["2025-01-31", "2025-02-28", "2025-03-31"], cpi: 0.9, wpi: 0.9625, awe: 1.025, actual: 1.94 },
      { end: "2025-06-30", label: "Jun qtr 2025", months: ["2025-04-30", "2025-05-31", "2025-06-30"], cpi: 0.6, wpi: 0.6625, awe: 0.725, actual: 1.94 },
    ],
    longTerm: { cpi: 2.5, wpi: 2.75, awe: 3, actual: 8 },
    margins: { wpiQ: 0.0625, aweQ: 0.125, wpiLT: 0.25, aweLT: 0.5 },
  };
  return { months, latestMonth: months[months.length - 1], clients, forecast };
}

test("annualise compounds monthly returns", () => {
  close(C.annualise(Array(12).fill(1)), (1.01 ** 12 - 1) * 100);
  close(C.annualise(Array(24).fill(0.5)), (1.005 ** 12 - 1) * 100);
  assert.equal(C.annualise([1, null, 1]), null);
  assert.equal(C.annualise([]), null);
});

test("rolling uses full windows only and skips gaps", () => {
  const values = [1, 2, null, 1, 1, 1, 1];
  const out = C.rolling(values, values.map(() => 3));
  assert.deepEqual(out.slice(0, 5).map((v) => v === null), [true, true, true, true, true]);
  close(out[5], C.annualise([1, 1, 1]));
  close(out[6], C.annualise([1, 1, 1]));
});

test("since-inception windows start at 12 months and stop growing at the horizon", () => {
  const months = C.monthRange("2023-09-30", 140);
  const w = C.windowsFor(120, "2023-09-30", months);
  assert.equal(w[10], null);
  assert.equal(w[11], 12);
  assert.equal(w[119], 120);
  assert.equal(w[139], 120);
  assert.deepEqual(C.windowsFor(96, null, months.slice(0, 3)), [96, 96, 96]);
});

test("month helpers handle month ends and calendar quarters", () => {
  assert.equal(C.addMonths("2026-10-31", 1), "2026-11-30");
  assert.equal(C.addMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(C.addMonths("2026-01-31", -1), "2025-12-31");
  assert.equal(C.quarterEnd("2026-11-30"), "2026-12-31");
  assert.equal(C.quarterEnd("2027-01-31"), "2027-03-31");
  assert.equal(C.quarterEnd("2027-06-30"), "2027-06-30");
});

test("assumptions follow calendar quarters, then long-term rates", () => {
  const { forecast } = synthetic();
  const a = C.defaultAssumptions(forecast);
  const pathRows = C.assumptionPath(a, C.monthRange("2025-02-28", 6));
  assert.deepEqual(pathRows.slice(0, 5).map((p) => p.cpi), [0.9, 0.9, 0.6, 0.6, 0.6]);
  close(pathRows[5].cpi, C.quarterFromAnnual(2.5));
  a.longTerm.cpi = 3;
  a.quarters[0].cpi = 1;
  C.applyLinks(a, forecast.margins);
  close(a.quarters[0].wpi, 1.0625);
  close(a.longTerm.awe, 3.5);
});

test("earning the required return meets the objective exactly", () => {
  const data = synthetic();
  const model = C.buildModel(data, C.defaultAssumptions(data.forecast));
  for (const target of C.juneTargets(model)) {
    for (const c of model.clients) {
      const req = C.requiredReturn(c.actual, c.objective, c.windows, model.latestIndex, target);
      assert.ok(req, `${c.code} has a required return at ${model.months[target]}`);
      const actual = c.actual.slice();
      for (let j = model.latestIndex + 1; j <= target; j++) actual[j] = req.monthly;
      close(C.rolling(actual, c.windows)[target], c.rollingObjective[target], 1e-8);
      assert.equal(req.basis, target - model.latestIndex <= 12 ? "cumulative" : "pa");
    }
  }
});

test("aggregate required return equalises the FUM-weighted rolling figures", () => {
  const data = synthetic();
  const model = C.buildModel(data, C.defaultAssumptions(data.forecast));
  for (const target of C.juneTargets(model)) {
    const agg = C.aggregateRequired(model.clients, model.latestIndex, target);
    assert.ok(agg);
    const rows = model.clients.map((c) => {
      const actual = c.actual.slice();
      for (let j = model.latestIndex + 1; j <= target; j++) actual[j] = agg.monthly;
      return { fum: c.fum, a: C.rolling(actual, c.windows)[target], o: c.rollingObjective[target] };
    });
    const total = rows.reduce((s, r) => s + r.fum, 0);
    close(rows.reduce((s, r) => s + r.fum * r.a, 0) / total, rows.reduce((s, r) => s + r.fum * r.o, 0) / total, 1e-7);
  }
});

test("assumed return uses the same basis as the required return", () => {
  const months = Array(20).fill(C.monthlyFromQuarter(1.94));
  const short = C.assumedReturn(months, 8);
  close(short.value, ((1 + C.monthlyFromQuarter(1.94) / 100) ** 8 - 1) * 100);
  assert.equal(short.basis, "cumulative");
  const long = C.assumedReturn(months, 20);
  close(long.value, (1.0194 ** 4 - 1) * 100);
  assert.equal(long.basis, "pa");
});

test("the franking option swaps in franking-inclusive history only for clients that have it", () => {
  const data = synthetic();
  const a = data.clients[0];
  const start = 12;
  a.actualFranking = a.actual.map((v, j) => (j < start ? null : v + 0.05));
  const assumptions = C.defaultAssumptions(data.forecast);
  const off = C.buildModel(data, assumptions);
  const on = C.buildModel(data, assumptions, { franking: true });
  assert.deepEqual([off.franking, on.franking], [false, true]);
  assert.deepEqual(on.clients.map((c) => c.franking), [true, false, false]);
  assert.deepEqual(on.clients[1].rollingActual, off.clients[1].rollingActual);
  const latest = on.latestIndex, n = on.clients[0].windows[latest];
  close(on.clients[0].rollingActual[latest], C.annualise(a.actualFranking.slice(latest - n + 1, latest + 1)));
  assert.ok(on.clients[0].rollingActual[latest] > off.clients[0].rollingActual[latest]);
  // Windows that reach back before the franking series starts have no figure.
  assert.equal(on.clients[0].rollingActual[start + n - 2], null);
  assert.ok(C.isNum(on.clients[0].rollingActual[start + n - 1]));
});

const dataFile = path.join(__dirname, "data", "vault_data.json");
test("reproduces the official SIMCO figures from the local Vault data", { skip: !fs.existsSync(dataFile) && "no local data" }, () => {
  const data = JSON.parse(fs.readFileSync(dataFile, "utf8"));
  const model = C.buildModel(data, C.defaultAssumptions(data.forecast));
  for (const c of model.clients) {
    const official = c.source.official;
    assert.ok(official, `${c.code} has official figures`);
    const tol = c.source.sinceInception ? 0.002 : 0.001;
    close(c.rollingActual[model.latestIndex], official.returnPa, tol);
    close(c.rollingObjective[model.latestIndex], official.objectivePa, tol);
  }
});

test("reproduces the Vault's figures including franking credits for the ESS funds", { skip: !fs.existsSync(dataFile) && "no local data" }, () => {
  const data = JSON.parse(fs.readFileSync(dataFile, "utf8"));
  const model = C.buildModel(data, C.defaultAssumptions(data.forecast), { franking: true });
  const ess = model.clients.filter((c) => c.franking);
  assert.deepEqual(ess.map((c) => c.code), ["ESSDB", "ESSSF"]);
  for (const c of ess) {
    const official = c.source.franking.official;
    assert.ok(official, `${c.code} has a Vault figure including franking`);
    close(c.rollingActual[model.latestIndex], official.returnPa, 0.001);
  }
});
