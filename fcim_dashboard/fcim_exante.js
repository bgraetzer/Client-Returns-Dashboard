/*
 * The Risk ex-ante tab's arithmetic, over the figures fcim_exante.py writes. Pure functions with no page access:
 * picking dates, looking at a date through a lens (asset class, client, strategy, manager, security, or a security's
 * sector, country or currency) and drilling down, each measure's contribution and share, the bridge from the SAA
 * benchmark to the portfolio, active risk from the Tracking Error dashboard and its use of the team limit, the
 * currency what-ifs as a curve, and the history's ranges and jumps. Amounts are AUD; the page turns them into shares.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./fcim_calc.js"));
  else root.FcimExante = factory(root.FcimCalc);
})(typeof self !== "undefined" ? self : this, function (C) {
  "use strict";

  const { isNum } = C;
  const SQ12 = Math.sqrt(12);
  const ADD = ["pv", "isd", "i95", "i95l", "i99", "bpv", "dv01", "cv01", "idv01", "nexp"];
  const NESTED = ["st", "t99", "t95", "kr"];
  const num = (v) => (isNum(v) ? v : 0);
  // RiskManager's instrument types whose value says little about their exposure.
  const DERIV = new Set(["Future", "FX forward", "Swap", "Total return swap", "IRF", "CDS", "Swaption", "Option"]);
  // Derivatives whose net exposure is a fair measure of their money: futures, total return swaps (their index leg) and
  // currency forwards. A short-rate future's exposure is its face value and an option's its value turned round, so the
  // rest are taken at their value.
  const EXPOSED = new Set(["Future", "Total return swap", "FX forward"]);

  /* ---------- Dates ---------- */
  const monthOf = (d) => String(d || "").slice(0, 7);
  // The date a month opens on: its latest date with detail, else the latest before it, else the first.
  function dateFor(snaps, month) {
    const ds = (snaps || []).map((s) => s.date);
    const inMonth = ds.filter((d) => monthOf(d) === month);
    if (inMonth.length) return inMonth[inMonth.length - 1];
    const before = ds.filter((d) => monthOf(d) < month);
    return before.length ? before[before.length - 1] : ds[0] || null;
  }
  // What a date is compared with by default: the last date of an earlier month (its month-end), else the one before.
  function compareFor(snaps, date) {
    const ds = (snaps || []).map((s) => s.date).filter((d) => d < date);
    const earlier = ds.filter((d) => monthOf(d) < monthOf(date));
    if (earlier.length) return earlier[earlier.length - 1];
    return ds.length ? ds[ds.length - 1] : null;
  }
  const dayNo = (d) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / 864e5;
  // The position of the date nearest to d in a sorted list.
  function nearest(dates, d) {
    if (!dates || !dates.length || !d) return -1;
    const t = dayNo(d);
    let lo = 0, hi = dates.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (dayNo(dates[mid]) < t) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && Math.abs(dayNo(dates[lo - 1]) - t) <= Math.abs(dayNo(dates[lo]) - t)) return lo - 1;
    return lo;
  }
  // The last date at or before d, as a position, or -1.
  function atOrBefore(dates, d) {
    let k = -1;
    for (let j = 0; j < (dates || []).length; j++) if (dates[j] <= d) k = j;
    return k;
  }
  // The positions of the dates in the `years` before `end` (inclusive of end); all of them when years is null.
  function span(dates, end, years) {
    const i1 = atOrBefore(dates, end);
    if (i1 < 0) return null;
    if (!years) return [0, i1];
    const y = Number(end.slice(0, 4)) - years;
    const from = `${y}${end.slice(4)}`;
    let i0 = i1;
    while (i0 > 0 && dates[i0 - 1] > from) i0--;
    return [i0, i1];
  }
  // The window a chart shows: `years` back from the latest date, stretched back to take in `chosen` with a margin.
  function viewSpan(dates, years, chosen) {
    if (!dates || !dates.length) return null;
    const end = dates[dates.length - 1];
    const sp = span(dates, end, years) || [0, dates.length - 1];
    let i0 = sp[0];
    const jc = chosen ? atOrBefore(dates, chosen) : -1;
    if (jc >= 0 && jc < i0) i0 = Math.max(0, jc - Math.max(5, Math.round((sp[1] - jc) * 0.05)));
    return [i0, sp[1]];
  }

  /* ---------- Summing ---------- */
  function sum(nodes) {
    const out = {};
    for (const n of nodes) {
      for (const k of ADD) if (isNum(n[k])) out[k] = (out[k] || 0) + n[k];
      for (const k of NESTED) {
        if (!n[k]) continue;
        out[k] = out[k] || {};
        for (const [s, v] of Object.entries(n[k])) if (isNum(v)) out[k][s] = (out[k][s] || 0) + v;
      }
      out.cnt = (out.cnt || 0) + (n.cnt || 0);
    }
    return out;
  }

  /* ---------- One date's tree, indexed once ---------- */
  // A node's id is its path, so its parent is the id up to the last "|" (or the parent it names).
  const parentOf = (n) => (n.p !== undefined ? n.p || "" : String(n.id).includes("|") ? String(n.id).slice(0, String(n.id).lastIndexOf("|")) : "");
  const INDEX = typeof WeakMap === "function" ? new WeakMap() : null;
  function index(snap) {
    if (INDEX && INDEX.has(snap)) return INDEX.get(snap);
    const byId = new Map();
    const kids = new Map();
    const add = (list) =>
      (list || []).forEach((n) => {
        byId.set(n.id, n);
        const p = parentOf(n);
        if (!kids.has(p)) kids.set(p, []);
        kids.get(p).push(n);
      });
    add(snap.tree);
    const cl = new Map();
    (snap.clients || []).forEach((n) => {
      cl.set(n.id, n);
      const p = `client:${parentOf(n)}`;
      if (!kids.has(p)) kids.set(p, []);
      kids.get(p).push(n);
    });
    const mgrs = new Map();
    (snap.tree || []).forEach((n) => {
      if (n.kind !== "mgr") return;
      if (!mgrs.has(n.n)) mgrs.set(n.n, []);
      mgrs.get(n.n).push(n);
    });
    const out = { byId, kids, cl, mgrs };
    if (INDEX) INDEX.set(snap, out);
    return out;
  }
  const clsOf = (id) => String(id || "").split("|")[0].replace(/^c:/, "");

  /* ---------- Every position, from a date's position file ---------- */
  // The file lists paths (class, strategy, manager) and securities once, and each row points into them. Unpacked once
  // into rows shaped like the tree's securities.
  const POS = typeof WeakMap === "function" ? new WeakMap() : null;
  function posRows(pf) {
    if (!pf || !pf.rows) return [];
    if (POS && POS.has(pf)) return POS.get(pf);
    const R = pf.rows;
    const paths = (pf.paths || []).map((p) => {
      const [c, s, m] = String(p).split("|");
      return { path: p, cls: (c || "").replace(/^c:/, ""), str: (s || "").replace(/^s:/, ""), mgr: (m || "").replace(/^m:/, "") };
    });
    const meta = pf.meta || {};
    const metaOf = (k) => {
      const out = {};
      for (const f of Object.keys(meta)) if (meta[f] && meta[f][k]) out[f] = meta[f][k];
      return out;
    };
    const metas = (pf.keys || []).map((_, k) => metaOf(k));
    const ne = R.ne || {};
    const at = (a, j) => (a ? a[j] : null);
    const rows = (R.p || []).map((p, j) => {
      const k = R.k[j];
      const P = paths[p] || {};
      const r = {
        id: pf.keys[k], n: pf.names[k], kind: "sec", meta: metas[k], path: P.path, cls: P.cls, str: P.str, mgr: P.mgr,
        pv: at(R.pv, j), isd: at(R.isd, j), i99: at(R.i99, j), i95l: at(R.i95l, j), dv01: at(R.dv01, j), cnt: at(R.n, j),
      };
      if (isNum(at(R.gfc, j))) r.st = { gfc: R.gfc[j] };
      // Exposure is kept only where it differs from value, so a sum over positions counts the rest at their value.
      r.nexp = ne[j] !== undefined ? ne[j] : r.pv;
      return r;
    });
    if (POS) POS.set(pf, rows);
    return rows;
  }
  // Rows summed by security: across every holder, or those `keep` lets through. Each says who holds it.
  function posBySec(rows, keep = null) {
    const by = new Map();
    for (const r of rows) {
      if (keep && !keep(r)) continue;
      let o = by.get(r.id);
      if (!o) by.set(r.id, (o = { id: r.id, n: r.n, kind: "sec", meta: r.meta, parts: [], mgrs: new Set(), clss: new Set() }));
      o.parts.push(r);
      o.mgrs.add(r.mgr);
      o.clss.add(r.cls);
    }
    return [...by.values()].map((o) => {
      const s = sum(o.parts);
      return { ...s, id: o.id, n: o.n, kind: "sec", meta: o.meta, nm: o.mgrs.size, mgr: o.mgrs.size > 1 ? "Several" : [...o.mgrs][0],
        cls: o.clss.size > 1 ? "Several" : [...o.clss][0] };
    });
  }
  // Who holds a security: one row for each manager, strategy and class it sits in.
  const posHolders = (rows, key) =>
    rows.filter((r) => r.id === key).map((r) => ({ ...r, id: `${r.path}|${r.id}`, n: r.mgr, kind: "hold", sub: `${r.cls} · ${r.str}` }));
  // A field of each security (sector, country, currency) as groups, each summed over its securities. Sector and country
  // describe listed securities, so a position the page has put in a bucket (its derivatives; its unlisted assets, cash
  // and overlays) is grouped under the bucket's name there instead; for currency, only one RiskManager gives none for.
  // A bucket group says so.
  const GROUP_FIELD = { sector: "sector", country: "country", ccy: "ccy" };
  const groupOf = (r, field) =>
    field === "ccy" ? (r.meta && r.meta.ccy) || r.bucket || "Not given" : r.bucket || (r.meta && r.meta[GROUP_FIELD[field]]) || "Not given";
  function posGroups(rows, field) {
    const by = new Map();
    for (const r of rows) {
      const v = groupOf(r, field);
      if (!by.has(v)) by.set(v, []);
      by.get(v).push(r);
    }
    return [...by.entries()].map(([v, list]) => ({
      ...sum(list), id: `g:${field}:${v}`, n: v, kind: "grp", secs: new Set(list.map((r) => r.id)).size,
      bucket: !!list[0].bucket && v === list[0].bucket,
    }));
  }
  const posInGroup = (rows, field, value) => posBySec(rows, (r) => groupOf(r, field) === value);

  /* ---------- Lenses ---------- */
  const LENSES = ["cls", "client", "str", "mgr", "sec", "sector", "country", "ccy"];
  const NEEDS_POS = new Set(["sector", "country", "ccy"]);
  // A manager across every asset class and strategy it runs, and its securities merged across them.
  function manager(snap, name) {
    const X = index(snap);
    const parts = X.mgrs.get(name) || [];
    const node = { ...sum(parts), id: `M:${name}`, n: name, kind: "mgr", classes: [...new Set(parts.map((p) => clsOf(p.id)))] };
    node.secs = parts.reduce((a, p) => a + (p.secs || 0), 0);
    const ie = parts.map((p) => p.ie).filter(Boolean);
    if (ie.length) node.ie = ie[0];
    return node;
  }
  function managerSecs(snap, name) {
    const X = index(snap);
    const merged = new Map();
    for (const m of X.mgrs.get(name) || []) {
      for (const s of X.kids.get(m.id) || []) {
        const key = s.kind === "rest" ? "rest" : s.id.slice(s.id.lastIndexOf("|") + 1);
        const was = merged.get(key);
        if (!was) merged.set(key, { ...s, id: `M:${name}|${key}`, p: `M:${name}`, cls: clsOf(m.id), parts: [s] });
        else {
          was.parts.push(s);
          Object.assign(was, sum(was.parts), { cls: was.cls === clsOf(m.id) ? was.cls : "Several" });
        }
      }
    }
    const rows = [...merged.values()];
    const rest = rows.filter((r) => r.kind === "rest");
    if (rest.length) rest[0].n = `${rest.reduce((a, r) => a + (r.cnt || 0), 0)} other positions`;
    return rows;
  }
  // The rows a lens shows at a level: its top level when `at` is null, else the children of the node `at`. Lenses that
  // need every position (and a manager's or a security's full list) use `pos`, the date's position rows, when given.
  function lensRows(snap, lens, at = null, pos = null) {
    const X = index(snap);
    if (NEEDS_POS.has(lens)) {
      if (!pos) return [];
      if (!at) return posGroups(pos, lens);
      if (at.startsWith("g:")) return posInGroup(pos, lens, at.slice(at.indexOf(":", 2) + 1));
      return at.startsWith("S:") ? posHolders(pos, at.slice(2)) : [];
    }
    if (lens === "sec") {
      if (at && at.startsWith("S:")) return pos ? posHolders(pos, at.slice(2)) : [];
      return pos ? posBySec(pos) : (snap.stocks || []).slice();
    }
    if (lens === "client") return (X.kids.get(`client:${at || ""}`) || []).slice();
    if (lens === "mgr") {
      if (!at) return [...X.mgrs.keys()].map((n) => manager(snap, n));
      if (at.startsWith("S:")) return pos ? posHolders(pos, at.slice(2)) : [];
      if (at.startsWith("M:")) {
        const name = at.slice(2);
        return pos ? posBySec(pos, (r) => r.mgr === name).map((r) => ({ ...r, id: `M:${name}|${r.id}`, p: at })) : managerSecs(snap, name);
      }
      return (X.kids.get(at) || []).slice();
    }
    if (lens === "str" && !at) return (snap.tree || []).filter((n) => n.kind === "str");
    // Below a manager in the class or strategy lens: its full list when every position is loaded.
    const node = X.byId.get(at || "");
    if (node && node.kind === "mgr" && pos) return posBySec(pos, (r) => r.path === at).map((r) => ({ ...r, id: `${at}|${r.id}`, p: at, cls: undefined }));
    if (at && at.startsWith("S:")) return pos ? posHolders(pos, at.slice(2)) : [];
    return (X.kids.get(at || "") || []).slice();
  }
  // The node a lens is drilled into, for its name and totals.
  function nodeOf(snap, lens, id, pos = null) {
    if (!id) return null;
    const X = index(snap);
    if (id.startsWith("S:")) {
      const key = id.slice(2);
      const rows = pos ? posBySec(pos, (r) => r.id === key) : (snap.stocks || []).filter((r) => r.id === key);
      return rows.length ? { ...rows[0], id } : null;
    }
    if (id.startsWith("g:")) {
      if (!pos) return null;
      const g = posGroups(pos, lens).find((x) => x.id === id);
      return g || null;
    }
    if (lens === "client") return X.cl.get(id) || null;
    if (lens === "mgr" && id.startsWith("M:")) return manager(snap, id.slice(2));
    return X.byId.get(id) || null;
  }
  // Whether a row opens to rows beneath it.
  function canOpen(snap, lens, row, pos = null) {
    if (!row || row.kind === "rest" || row.kind === "hold") return false;
    if (row.kind === "sec") return true;
    if (row.kind === "grp") return true;
    if (lens === "mgr" && row.kind === "mgr") return true;
    const X = index(snap);
    if (row.kind === "mgr") return true;
    return lens === "client" ? (X.kids.get(`client:${row.id}`) || []).length > 0 : (X.kids.get(row.id) || []).length > 0 || !!pos;
  }
  // The id a row opens to: a security opens to its holders.
  const openId = (row) => (row.kind === "sec" ? `S:${String(row.id).slice(String(row.id).lastIndexOf("|") + 1)}` : row.id);

  /* ---------- Measures ---------- */
  // amt: a row's contribution in AUD (for a stress, its gain or loss); total: the fund's; sa: the row's own, alone.
  const MEASURES = {
    vol: { amt: (n) => (isNum(n.isd) ? n.isd * SQ12 : null), total: (t) => t.vol, sa: (n) => n.sa && n.sa.vol },
    v95: { amt: (n) => n.i95, total: (t) => t.v95, sa: (n) => n.sa && n.sa.v95 },
    v95l: { amt: (n) => n.i95l, total: (t) => t.v95l, sa: (n) => n.sa && n.sa.v95l },
    v99: { amt: (n) => n.i99, total: (t) => t.v99, sa: (n) => n.sa && n.sa.v99 },
    beta: { amt: (n) => n.bpv, total: (t) => t.bpv, sa: () => null },
    dur: { amt: (n) => (isNum(n.dv01) ? -n.dv01 * 1e4 : null), total: (t) => (isNum(t.dv01) ? -t.dv01 * 1e4 : null), sa: () => null },
  };
  // A kind of risk (t99:equity) is measured against the fund's whole value at risk, so its rows' shares say how much of
  // that VaR the kind accounts for there.
  function measure(key) {
    if (MEASURES[key]) return MEASURES[key];
    const [kind, k] = String(key).split(":");
    if (kind === "st") return { amt: (n) => (n.st ? n.st[k] : null), total: (t) => (t.st ? t.st[k] : null), sa: () => null, stress: true };
    if (kind === "t99" || kind === "t95") {
      const tot = kind === "t99" ? "v99" : "v95";
      return { amt: (n) => (n[kind] ? n[kind][k] : null), total: (t) => t[tot], sa: () => null, type: true };
    }
    return MEASURES.vol;
  }
  // Whether a row is a derivative (its exposure, not its value, is its money), or a mix whose exposure dwarfs its value
  // (a sleeve with its hedges), where risk for the money says nothing.
  // RiskManager leaves some swaps untyped (overnight index swaps) or typed as its own instruments (inflation swaps); their
  // sector still says Derivatives, and they count as swaps.
  const isDerivative = (n) => !!(n && n.meta && (DERIV.has(n.meta.type) || n.meta.sector === "Derivatives"));
  const derivType = (n) => (!isDerivative(n) ? null : DERIV.has(n.meta.type) ? n.meta.type : "Swap");
  // A bank bill or 3-month rate future is typed "Future" too, but its exposure is its face value. It is known by its name,
  // or by its duration for its exposure: about a quarter of a year, where a bond future's is more than a year and an
  // equity future's is below zero (it gains when rates rise).
  const SHORT_RATE = /\bbank bill|\bbills?\b|\b(30|90)[- ]?day\b|\b[13] ?mo\b|\b[13][- ]?month|\bsofr\b|\bsonia\b|\beuribor\b|\bcorra\b|\bbbsw\b|eurodollar|fed funds|\bestr\b|\bsaron\b|\btona\b/i;
  function shortRate(n) {
    if (!(n && n.meta && n.meta.type === "Future")) return false;
    if (SHORT_RATE.test(String(n.n || ""))) return true;
    if (!isNum(n.dv01) || !isNum(n.nexp) || !n.nexp) return false;
    const d = (-n.dv01 * 1e4) / n.nexp;
    return d >= 0.1 && d <= 0.6;
  }
  const exposed = (n) => !!(n && n.meta && EXPOSED.has(n.meta.type)) && !shortRate(n);
  const hedged = (n) => !isDerivative(n) && isNum(n.nexp) && Math.abs(n.nexp) > 3 * Math.abs(n.pv || 0);
  const money = (n) => (exposed(n) && isNum(n.nexp) ? n.nexp : n.pv);
  // A row's share of the fund's figure: its contribution over the total, so the rows add to 1 (a hedge is negative).
  function share(node, key, total) {
    const m = measure(key);
    const a = m.amt(node);
    const t = m.total(total);
    return isNum(a) && isNum(t) && t !== 0 ? a / t : null;
  }
  // Risk for its capital: a row's share of the risk over its share of the money (1 is as much risk as money). None
  // for a kind of risk, for a sleeve whose exposure dwarfs its value, and under a tenth of a per cent of the money.
  function intensity(node, key, total) {
    if (measure(key).type || hedged(node)) return null;
    const s = share(node, key, total);
    const m = money(node);
    const w = isNum(m) && isNum(total.pv) && total.pv ? m / total.pv : null;
    return isNum(s) && isNum(w) && Math.abs(w) >= 1e-3 ? s / w : null;
  }
  // A row's own figure held alone, as a % of its value; none where its value is tiny or its exposure dwarfs it.
  function own(node, key, total) {
    const v = measure(key).sa(node);
    if (!isNum(v) || !isNum(node.pv) || !node.pv || hedged(node)) return null;
    if (isNum(total && total.pv) && Math.abs(node.pv / total.pv) < 1e-3) return null;
    return (v / node.pv) * 100;
  }
  // A measure as a figure of the fund: volatility and VaR in %, beta as a beta, duration in years, stress in %.
  function asFund(key, amt, pv) {
    if (!isNum(amt) || !isNum(pv) || !pv) return null;
    if (key === "beta") return amt / pv;
    if (key === "dur") return amt / pv;
    return (amt / pv) * 100;
  }

  /* ---------- The bridge from the SAA benchmark ---------- */
  // Steps from the benchmarks at SAA weights to the portfolio: holding actual positions rather than the benchmarks,
  // the AAA targets' tilts from SAA, then drift and the rest. Each value is the measure for that portfolio.
  function bridge({ tb, ta, tilt, actual }) {
    if (![tb, ta, actual].every(isNum)) return null;
    const steps = [{ key: "tb", value: tb }, { key: "hold", delta: ta - tb }];
    if (isNum(tilt)) steps.push({ key: "tilt", delta: tilt - ta }, { key: "drift", delta: actual - tilt });
    else steps.push({ key: "alloc", delta: actual - ta });
    steps.push({ key: "actual", value: actual });
    let run = tb;
    return steps.map((s) => {
      if (isNum(s.value)) return { ...s, from: 0, to: s.value };
      const out = { ...s, from: run, to: run + s.delta };
      run += s.delta;
      return out;
    });
  }
  // Asset class by asset class: each portfolio's contribution, and the effects of allocation (actual less SAA weights)
  // and of holdings (SAA weights with actual positions less the benchmarks). `fn` takes a class row to its contribution.
  function classBridge(actual, ta, tb, fn) {
    const names = new Set();
    [actual, ta, tb].forEach((list) => (list || []).forEach((r) => names.add(r.n)));
    const get = (list, n) => {
      const r = (list || []).find((x) => x.n === n);
      return r ? fn(r) : null;
    };
    const rows = [...names].map((n) => {
      const a = get(actual, n);
      const sa = get(ta, n);
      const sb = get(tb, n);
      return { n, a, ta: sa, tb: sb, alloc: num(a) - num(sa), hold: num(sa) - num(sb) };
    });
    const tot = rows.reduce((o, r) => ({ a: o.a + num(r.a), ta: o.ta + num(r.ta), tb: o.tb + num(r.tb), alloc: o.alloc + r.alloc, hold: o.hold + r.hold }),
      { a: 0, ta: 0, tb: 0, alloc: 0, hold: 0 });
    return { rows, total: tot };
  }

  /* ---------- Active risk, from the Tracking Error dashboard ---------- */
  const LOOKBACKS = ["1Y", "5Y", "10Y", "20Y"];
  const top = (rows) => (rows || []).find((r) => r.lvl === -1 && (!r.fund || r.fund === "Total")) || (rows || []).find((r) => r.lvl === -1) || null;
  // The fund's tracking error against the dashboard's SAA benchmark at one look-back, split by asset class: each
  // class's weight and the benchmark's, its own tracking error against its benchmark, that scaled by its weight, and
  // what it adds to the fund's; with the tracking error against benchmarks at actual weights (selection alone) beside
  // it. The classes' own tracking errors are selection alone, so what they cancel is measured against that.
  function teView(te, lb = "5Y") {
    if (!te || !te.total || !te.total.length) return null;
    const t = top(te.total);
    if (!t || !t[lb] || !isNum(t[lb].t)) return null;
    const stand = new Map((te.standalone || []).filter((r) => r.fund && r.fund !== "Total").map((r) => [r.fund, r]));
    const sel = new Map((te.selection || []).filter((r) => r.lvl === 0).map((r) => [r.fund, r]));
    const classes = te.total
      .filter((r) => r.lvl === 0 && r.fund)
      .map((r) => {
        const s = stand.get(r.fund);
        const ownTe = s && s[lb] ? s[lb].t : null;
        const w = isNum(r.wp) ? r.wp / 100 : null;
        const x = sel.get(r.fund);
        return {
          n: r.fund, w, wb: isNum(r.wb) ? -r.wb / 100 : null, active: isNum(r.wt) ? r.wt / 100 : null,
          i: r[lb].i, share: isNum(r[lb].i) && t[lb].t ? r[lb].i / t[lb].t : null, own: ownTe, scaled: isNum(ownTe) && isNum(w) ? ownTe * w : null,
          sel: x && x[lb] ? x[lb].i : null, v99: r.v99, i99: r.i99, beta: r.beta, types: r[lb].ty || {},
        };
      });
    const scaled = classes.reduce((a, c) => a + num(c.scaled), 0);
    const st = top(te.selection);
    const selection = st && st[lb] && isNum(st[lb].t) ? { t: st[lb].t, p: st[lb].p, b: st[lb].b } : null;
    return {
      lb, t: t[lb].t, p: t[lb].p, b: t[lb].b, v99: t.v99, v95: t.v95, i99: t.i99, beta: t.beta, pv: t.pvp,
      types: t[lb].ty || {}, ty99: t.ty99 || {}, classes, scaled, selection,
      diversification: scaled - (selection ? selection.t : num(t[lb].t)), divAgainst: selection ? "selection" : "total",
    };
  }
  // Each internal team's tracking error and value at risk against its benchmark, and its funds' parts.
  function teams(te, lb = "5Y") {
    if (!te || !te.teams) return [];
    return Object.entries(te.teams)
      .filter(([name]) => !/^combined/i.test(name))
      .map(([name, rows]) => {
        const t = top(rows);
        if (!t || !t[lb]) return null;
        const funds = rows
          .filter((r) => r.lvl === 0 && r.fund)
          .map((r) => ({ n: r.fund, w: isNum(r.wp) ? r.wp / 100 : null, i: r[lb] ? r[lb].i : null,
            share: r[lb] && isNum(r[lb].i) && t[lb].t ? r[lb].i / t[lb].t : null, own: r[lb] ? r[lb].t : null,
            v99: r.v99, i99: r.i99, beta: r.beta, pv: r.pvp }));
        return { n: name, t: t[lb].t, p: t[lb].p, b: t[lb].b, v99: t.v99, v95: t.v95, beta: t.beta, pv: t.pvp, funds,
          types: t[lb].ty || {} };
      })
      .filter(Boolean)
      .sort((a, b) => num(b.pv) - num(a.pv));
  }
  // A team's forecast use of the MCRF team limit: its tracking error and active VaR (each %) scaled by its share of FUM,
  // the larger against the limit (% of FUM). Null where there is no limit or no FUM.
  function teamUse(team, fum, limit) {
    if (!team || !isNum(fum) || !fum || !isNum(limit) || !limit || !isNum(team.pv)) return null;
    const w = team.pv / fum;
    const te = isNum(team.t) ? team.t * w : null;
    const va = isNum(team.v95) ? team.v95 * w : null;
    const big = [te, va].filter(isNum);
    if (!big.length) return null;
    const m = Math.max(...big);
    return { w: w * 100, te, var: va, use: (m / limit) * 100, binding: m === te ? "te" : "var" };
  }

  /* ---------- Change between two dates ---------- */
  // Each row's change in a figure since the other date, matched by id: `fn` on today's rows and `fnThen` (else `fn`)
  // on the other date's, so a share can be taken of each date's own total. Null where a row is not in the other list.
  function changes(now, then, fn, fnThen = fn) {
    const before = new Map((then || []).map((r) => [r.id || r.n, r]));
    const out = new Map();
    (now || []).forEach((r) => {
      const b = before.get(r.id || r.n);
      const a = fn(r);
      const c = b ? fnThen(b) : null;
      out.set(r.id || r.n, isNum(a) && isNum(c) ? a - c : null);
    });
    return out;
  }

  // The largest rows that make up `cover` of a total's absolute contributions, as a count.
  function concentration(rows, fn, cover = 0.5) {
    const v = rows.map(fn).filter(isNum).map(Math.abs).sort((a, b) => b - a);
    const all = v.reduce((a, x) => a + x, 0);
    if (!all) return null;
    let run = 0;
    for (let k = 0; k < v.length; k++) {
      run += v[k];
      if (run >= cover * all) return k + 1;
    }
    return v.length;
  }

  /* ---------- The currency what-ifs as a curve ---------- */
  // RiskManager's what-ifs that move the currency hedge trace volatility against foreign-currency exposure. Moving
  // one hedge makes variance a parabola in the exposure, so a fit through the points finds the exposure with the least
  // volatility, and the exposure at which the curve passes through the portfolio as held: of the two, the one on the
  // side the currency risk points to (below the least-volatility point when currency offsets the rest of the risk).
  function fxLadder(points, heldVol, offsets = true) {
    const pts = (points || []).filter((p) => isNum(p.x) && isNum(p.vol)).sort((a, b) => a.x - b.x);
    if (pts.length < 3) return null;
    // Least squares for v^2 = a + b x + c x^2, from the normal equations.
    const S = [0, 0, 0, 0, 0];
    const T = [0, 0, 0];
    pts.forEach((p) => {
      const y = p.vol * p.vol;
      for (let k = 0; k <= 4; k++) S[k] += Math.pow(p.x, k);
      for (let k = 0; k <= 2; k++) T[k] += y * Math.pow(p.x, k);
    });
    const A = [[S[0], S[1], S[2]], [S[1], S[2], S[3]], [S[2], S[3], S[4]]];
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det(A);
    if (!D) return null;
    const col = (j) => A.map((row, i) => row.map((v, k) => (k === j ? T[i] : v)));
    const [a, b, c] = [0, 1, 2].map((j) => det(col(j)) / D);
    const fit = (x) => Math.sqrt(Math.max(0, a + b * x + c * x * x));
    const worst = Math.max(...pts.map((p) => Math.abs(fit(p.x) - p.vol)));
    // With x in per cent, the curve's x^2 term is the currency's own variance: its square root, times 100, is the
    // currency's volatility, % a year, so an exposure gap of g points carries about fxVol * g / 100 of risk on its own.
    const out = { pts, fit, worst, min: null, held: null, coef: { a, b, c }, fxVol: c > 0 ? Math.sqrt(c) * 100 : null };
    if (c > 0) {
      const xm = -b / (2 * c);
      out.min = { x: xm, vol: fit(xm) };
      if (isNum(heldVol)) {
        const disc = b * b - 4 * c * (a - heldVol * heldVol);
        if (disc >= 0) {
          const lo = (-b - Math.sqrt(disc)) / (2 * c);
          const hi = (-b + Math.sqrt(disc)) / (2 * c);
          const x = offsets ? lo : hi;
          if (x >= pts[0].x - 10 && x <= pts[pts.length - 1].x + 10) out.held = { x, vol: heldVol };
        }
      }
    }
    return out;
  }

  /* ---------- The history: ranges and jumps ---------- */
  // A figure's low and high over the `years` to `end`, and where `end`'s value sits among the window's (0 to 100).
  function range(dates, vals, end, years = 1) {
    const sp = span(dates, end, years);
    if (!sp) return null;
    const v = [];
    for (let j = sp[0]; j <= sp[1]; j++) if (isNum(vals[j])) v.push(vals[j]);
    const now = vals[sp[1]];
    if (v.length < 2 || !isNum(now)) return null;
    const below = v.filter((x) => x < now).length;
    const same = v.filter((x) => x === now).length;
    return { lo: Math.min(...v), hi: Math.max(...v), now, pct: ((below + same / 2) / v.length) * 100, n: v.length };
  }
  // Day-to-day moves of at least `thr`, skipping days without a figure: where a chart has a step worth explaining.
  function jumps(dates, vals, thr) {
    const out = [];
    let last = -1;
    for (let j = 0; j < (vals || []).length; j++) {
      if (!isNum(vals[j])) continue;
      if (last >= 0 && Math.abs(vals[j] - vals[last]) >= thr) out.push({ j, d: dates[j], from: dates[last], delta: vals[j] - vals[last] });
      last = j;
    }
    return out;
  }

  return {
    SQ12, ADD, DERIV, EXPOSED, LENSES, NEEDS_POS, LOOKBACKS, monthOf, dateFor, compareFor, nearest, atOrBefore, span, viewSpan, sum,
    parentOf, index, posRows, posBySec, posHolders, posGroups, posInGroup, manager, managerSecs, lensRows, nodeOf, canOpen,
    openId, measure, isDerivative, derivType, shortRate, exposed, hedged, money, share, intensity, own, asFund, bridge, classBridge, teView, teams, teamUse,
    changes, concentration, fxLadder, range, jumps,
  };
});
