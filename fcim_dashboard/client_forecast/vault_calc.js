/*
 * Calculations for the Vault returns dashboard. Pure functions with no page access, so the
 * same code runs in the browser and under `node --test`. Returns are percentages (1.5 = 1.5%).
 * Month keys are ISO month ends, e.g. "2026-10-31".
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.VaultCalc = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const isNum = (v) => typeof v === "number" && Number.isFinite(v);

  function growth(values) {
    let g = 1;
    for (const v of values) {
      if (!isNum(v)) return null;
      g *= 1 + v / 100;
    }
    return g;
  }

  function annualise(values) {
    const g = values.length ? growth(values) : null;
    return g === null || g <= 0 ? null : (Math.pow(g, 12 / values.length) - 1) * 100;
  }

  const monthlyFromQuarter = (q) => (Math.pow(1 + q / 100, 1 / 3) - 1) * 100;
  const monthlyFromAnnual = (a) => (Math.pow(1 + a / 100, 1 / 12) - 1) * 100;
  const quarterFromAnnual = (a) => (Math.pow(1 + a / 100, 1 / 4) - 1) * 100;

  function addMonths(month, n) {
    const y = Number(month.slice(0, 4));
    const m = Number(month.slice(5, 7)) - 1 + n;
    return new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
  }

  function quarterEnd(month) {
    return addMonths(month, (3 - (Number(month.slice(5, 7)) % 3)) % 3);
  }

  function monthRange(first, count) {
    const out = [];
    for (let k = 0; k < count; k++) out.push(addMonths(first, k));
    return out;
  }

  // Window length for each month: the objective horizon, or the months since inception (from 12)
  // until the horizon is reached. Mirrors windows_for() in refresh_vault_data.py.
  function windowsFor(horizon, inception, months) {
    if (!inception) return months.map(() => horizon);
    const start = months.indexOf(inception);
    return months.map((_, j) => (start < 0 || j - start + 1 < 12 ? null : Math.min(horizon, j - start + 1)));
  }

  // Annualised return over the window ending at each month; null where the window is incomplete.
  function rolling(values, windows) {
    const n = values.length;
    const logs = new Float64Array(n + 1);
    const gaps = new Int32Array(n + 1);
    for (let j = 0; j < n; j++) {
      const ok = isNum(values[j]);
      logs[j + 1] = logs[j] + (ok ? Math.log1p(values[j] / 100) : 0);
      gaps[j + 1] = gaps[j] + (ok ? 0 : 1);
    }
    return windows.map((w, j) => {
      if (!w || j >= n || j + 1 - w < 0 || gaps[j + 1] - gaps[j + 1 - w]) return null;
      return (Math.exp(((logs[j + 1] - logs[j + 1 - w]) * 12) / w) - 1) * 100;
    });
  }

  const INDEX_KEY = { CPI: "cpi", WPI: "wpi", AWE: "awe" };

  function defaultAssumptions(forecast) {
    return {
      quarters: forecast.quarters.map((q) => ({
        end: q.end, label: q.label, months: q.months.slice(), cpi: q.cpi, wpi: q.wpi, awe: q.awe, actual: q.actual,
      })),
      longTerm: Object.assign({}, forecast.longTerm),
      linked: true,
    };
  }

  // With linking on, WPI and AWE follow CPI plus the usual margins.
  function applyLinks(assumptions, margins) {
    if (!assumptions.linked) return assumptions;
    const r = (v) => Math.round(v * 1e6) / 1e6;
    for (const q of assumptions.quarters) {
      q.wpi = r(q.cpi + margins.wpiQ);
      q.awe = r(q.cpi + margins.aweQ);
    }
    const lt = assumptions.longTerm;
    lt.wpi = r(lt.cpi + margins.wpiLT);
    lt.awe = r(lt.cpi + margins.aweLT);
    return assumptions;
  }

  // Quarterly rates for each future month, chosen by calendar quarter. Months after the last
  // input quarter use the long-term rates (% a year) converted to a quarter.
  function assumptionPath(assumptions, months) {
    const byEnd = new Map(assumptions.quarters.map((q) => [q.end, q]));
    const lt = assumptions.longTerm;
    const longTerm = {
      cpi: quarterFromAnnual(lt.cpi), wpi: quarterFromAnnual(lt.wpi),
      awe: quarterFromAnnual(lt.awe), actual: quarterFromAnnual(lt.actual),
    };
    return months.map((m) => byEnd.get(quarterEnd(m)) || longTerm);
  }

  // Monthly objective = monthly margin + monthly inflation, as in the existing dashboard.
  function projectClient(spread, index, path) {
    const key = INDEX_KEY[index] || "cpi";
    const margin = monthlyFromAnnual(spread);
    return {
      actual: path.map((p) => monthlyFromQuarter(p.actual)),
      objective: path.map((p) => margin + monthlyFromQuarter(p[key])),
    };
  }

  // Cumulative for 12 months or less, otherwise % a year, as in the existing dashboard.
  function withBasis(monthly, monthsFromNow) {
    const cumulative = monthsFromNow <= 12;
    return {
      monthly, monthsFromNow, basis: cumulative ? "cumulative" : "pa",
      value: (Math.pow(1 + monthly / 100, cumulative ? monthsFromNow : 12) - 1) * 100,
    };
  }

  function windowParts(actual, windows, latestIndex, target) {
    const w = windows[target];
    if (!w || target <= latestIndex || target - w + 1 < 0) return null;
    const start = target - w + 1;
    const history = start <= latestIndex ? growth(actual.slice(start, latestIndex + 1)) : 1;
    if (history === null || history <= 0) return null;
    return { w, start, history, future: target - Math.max(start, latestIndex + 1) + 1 };
  }

  // The constant monthly return, earned from the month after latestIndex to target, that makes
  // the rolling return at target equal the rolling objective at target.
  function requiredReturn(actual, objective, windows, latestIndex, target) {
    const parts = windowParts(actual, windows, latestIndex, target);
    if (!parts) return null;
    const goal = growth(objective.slice(parts.start, target + 1));
    if (goal === null || goal <= 0) return null;
    const monthly = (Math.pow(goal / parts.history, 1 / parts.future) - 1) * 100;
    return withBasis(monthly, target - latestIndex);
  }

  function assumedReturn(futureActual, monthsFromNow) {
    const g = growth(futureActual.slice(0, monthsFromNow));
    if (g === null || monthsFromNow < 1 || futureActual.length < monthsFromNow) return null;
    return withBasis((Math.pow(g, 1 / monthsFromNow) - 1) * 100, monthsFromNow);
  }

  // One monthly return, earned by every client from now to target, that makes the FUM-weighted
  // rolling return equal the FUM-weighted rolling objective at target (bisection, as in the
  // existing dashboard). `series` items: { actual, objective, windows, fum } over the full timeline.
  function aggregateRequired(series, latestIndex, target) {
    const used = [];
    for (const s of series) {
      const parts = s.fum > 0 ? windowParts(s.actual, s.windows, latestIndex, target) : null;
      const goal = parts ? annualise(s.objective.slice(parts.start, target + 1)) : null;
      if (parts && goal !== null) used.push({ fum: s.fum, parts, goal });
    }
    if (!used.length) return null;
    const total = used.reduce((a, u) => a + u.fum, 0);
    const goal = used.reduce((a, u) => a + u.fum * u.goal, 0) / total;
    const achieved = (monthly) => used.reduce((a, u) => {
      const g = u.parts.history * Math.pow(1 + monthly / 100, u.parts.future);
      return a + u.fum * (Math.pow(g, 12 / u.parts.w) - 1) * 100;
    }, 0) / total;
    let lo = -5, hi = 10;
    if (achieved(lo) > goal || achieved(hi) < goal) return null;
    for (let k = 0; k < 200 && hi - lo > 1e-12; k++) {
      const mid = (lo + hi) / 2;
      if (achieved(mid) < goal) lo = mid;
      else hi = mid;
    }
    return withBasis((lo + hi) / 2, target - latestIndex);
  }

  function lastNumber(values) {
    for (let j = values.length - 1; j >= 0; j--) if (isNum(values[j])) return values[j];
    return null;
  }

  function weighted(rows) {
    const used = rows.filter((r) => isNum(r.weight) && r.weight > 0 && isNum(r.value));
    const total = used.reduce((a, r) => a + r.weight, 0);
    return total > 0 ? used.reduce((a, r) => a + r.weight * r.value, 0) / total : null;
  }

  // Everything the page shows, for one set of assumptions. With options.franking, clients that have
  // returns including franking credits (the ESS funds) use them for their history.
  function buildModel(data, assumptions, options = {}) {
    const latestIndex = data.months.length - 1;
    const future = monthRange(addMonths(data.latestMonth, 1), data.forecast.years * 12);
    const months = data.months.concat(future);
    const path = assumptionPath(assumptions, future);
    const futureActual = path.map((p) => monthlyFromQuarter(p.actual));
    const clients = data.clients.map((c) => {
      const info = c.objectiveInfo;
      const horizon = (info.horizonYears || 10) * 12;
      const windows = windowsFor(horizon, c.inception, months);
      const projected = projectClient(info.spread, info.index, path);
      const franking = Boolean(options.franking && c.actualFranking);
      const actual = (franking ? c.actualFranking : c.actual).concat(projected.actual);
      const objective = c.objective.concat(projected.objective);
      return {
        code: c.code, source: c, franking, windows, actual, objective,
        fum: lastNumber(c.fum),
        rollingActual: rolling(actual, windows),
        rollingObjective: rolling(objective, windows),
      };
    });
    return { months, future, latestIndex, path, futureActual, clients, franking: Boolean(options.franking) };
  }

  function juneTargets(model) {
    const out = [];
    model.months.forEach((m, j) => {
      if (j > model.latestIndex && m.slice(5, 7) === "06") out.push(j);
    });
    return out;
  }

  function forecastAt(model, target) {
    const rows = model.clients.map((c) => {
      const a = c.rollingActual[target], o = c.rollingObjective[target];
      return {
        code: c.code, fum: c.fum, actual: a, objective: o,
        excess: isNum(a) && isNum(o) ? a - o : null,
        required: requiredReturn(c.actual, c.objective, c.windows, model.latestIndex, target),
      };
    });
    return {
      target, month: model.months[target], rows,
      totalExcess: weighted(rows.map((r) => ({ weight: r.fum, value: r.excess }))),
      totalRequired: aggregateRequired(model.clients, model.latestIndex, target),
      assumed: assumedReturn(model.futureActual, target - model.latestIndex),
    };
  }

  function standingsAt(model, index) {
    const rows = model.clients.map((c) => {
      const a = c.rollingActual[index], o = c.rollingObjective[index];
      const fum = c.source.fum[index];
      return {
        code: c.code, window: c.windows[index], fum: isNum(fum) ? fum : null, actual: a, objective: o,
        excess: isNum(a) && isNum(o) ? a - o : null,
      };
    });
    const complete = rows.filter((r) => isNum(r.excess) && isNum(r.fum) && r.fum > 0);
    return {
      index, month: model.months[index], rows,
      total: {
        fum: complete.reduce((a, r) => a + r.fum, 0), clients: complete.length,
        actual: weighted(complete.map((r) => ({ weight: r.fum, value: r.actual }))),
        objective: weighted(complete.map((r) => ({ weight: r.fum, value: r.objective }))),
      },
    };
  }

  return {
    isNum, growth, annualise, monthlyFromQuarter, monthlyFromAnnual, quarterFromAnnual,
    addMonths, quarterEnd, monthRange, windowsFor, rolling, defaultAssumptions, applyLinks,
    assumptionPath, projectClient, withBasis, requiredReturn, assumedReturn, aggregateRequired,
    lastNumber, weighted, buildModel, juneTargets, forecastAt, standingsAt,
  };
});
