/*
 * Manager concentration limits for the MCRF tabs (Manager Concentration Risk Framework). Pure functions of the refresh's
 * exposures (DATA.limits) and the framework's parameters (from the local configuration the refresh embeds), with
 * no page access. Exposures are dollars at a month's end; shares, limits and utilisation are per cent.
 *
 * Whole of portfolio: a manager group's exposure is what its managers run for VFMC plus the securities and deposits
 * VFMC holds with its companies and what VFMC is owed on derivatives with them, as a share of total VFMC FUM. Its
 * limit is the average of the category limits (liquid or illiquid; individual manager or fund of funds) weighted by
 * where that exposure sits. Asset class: a parent manager's exposure in a class under one type of limit, as a share
 * of the class; the limit is fixed, or set by the manager's tracking error or value at risk between a floor and a
 * cap. A qualitative score out of 10 moves a limit within its band: (score - 5) / 5 times the band, in points of the
 * class for asset-class limits and as a share of the limit for whole-of-portfolio limits. Scores come from a what-if,
 * the configuration, or the asset class team's assessment in force at the month (the latest made by then), in that
 * order; a group's whole-of-portfolio score is its managers' class scores weighted by where its exposure sits. Internal
 * teams: tracking error and active value at risk in per cent of the total, each held against the team limit.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./fcim_calc.js"));
  else root.FcimLimits = factory(root.FcimCalc);
})(typeof self !== "undefined" ? self : this, function (C) {
  "use strict";

  const { isNum } = C;
  const NEUTRAL = 5;
  const MIN_FUM = 1e6; // dollars: a group whose managers run less than this for VFMC is not shown
  const TYPE_NAME = {
    passive: "Passive", active: "Active", diversified: "Diversified", sector: "Sector", coinvest: "Co-investment",
    fof: "Fund of funds", individual: "Individual", fund: "Fund",
  };
  const KIND_NAME = { fum: "Managed for VFMC", securities: "Securities", deposits: "Cash and deposits", derivatives: "Derivatives" };
  const STATUS = { over: "Over limit", amber: "Assess", ok: "Within", none: "n/a" };
  const at = (a, k) => (a && isNum(a[k]) ? a[k] : null);
  const sum = (xs) => xs.reduce((s, x) => s + x, 0);
  const pos = (v) => (isNum(v) && v > 0 ? v : 0);

  const quarterEnd = (m) => /-(03|06|09|12)$/.test(m);

  // The latest month-end of the limits data on or before month m (YYYY-MM), or -1 before the first.
  function monthOf(L, m) {
    let k = -1;
    L.months.forEach((x, j) => {
      if (x <= m) k = j;
    });
    return k;
  }

  // Lines by parent, the class values by key and the assessments by manager and class, worked out once.
  function prep(L) {
    if (!L || !L.months || !L.months.length) return null;
    const byParent = new Map();
    L.lines.forEach((ln, i) => {
      if (!byParent.has(ln.parent)) byParent.set(ln.parent, []);
      byParent.get(ln.parent).push(i);
    });
    const cls = new Map(L.classes.map((c) => [c.key, c]));
    const assessBy = new Map();
    ((L.assess || {}).list || []).forEach((a) => {
      const p = L.parents[a.p];
      // Scores read from a cross-manager table are for reference where the manager has a full assessment.
      if (!p || a.ref) return;
      const key = `${p.name}|${a.cls}`;
      if (!assessBy.has(key)) assessBy.set(key, []);
      assessBy.get(key).push(a);
    });
    assessBy.forEach((xs) => xs.sort((a, b) => (a.stamp || a.date).localeCompare(b.stamp || b.date)));
    // `amber` is the share of a limit that calls for a qualitative assessment; unset, nothing is flagged short of the limit.
    return { ...L, byParent, cls, assessBy, amber: isNum(((L.params || {}).wop || {}).amber) ? L.params.wop.amber : 100 };
  }

  // The assessment in force for one of a manager's names in a class at month asOf (YYYY-MM): the latest made in or
  // before that month.
  function assessFor(M, names, cls, asOf = null) {
    if (!M.assessBy) return null;
    for (const n of names) {
      const xs = M.assessBy.get(`${n}|${cls}`);
      if (!xs) continue;
      let hit = null;
      xs.forEach((a) => {
        if (!asOf || a.month <= asOf) hit = a;
      });
      if (hit) return hit;
    }
    return null;
  }
  // An assessment is past its annual review after the month it falls due.
  const overdue = (a, asOf) => !!(a && asOf && a.due && asOf > a.due);

  // A score out of 10 for one of a manager's names and a key ("wop" or a class): a what-if first, then the
  // configuration's, then the asset class team's assessment in force at month asOf, else 5, which leaves a limit as
  // it is.
  function scoreFor(M, names, key, over = {}, asOf = null) {
    for (const n of names) {
      const o = over[`${n}|${key}`];
      if (isNum(o)) return { score: o, src: "what-if" };
    }
    const all = (M.params || {}).scores || {};
    for (const n of names) {
      const s = all[n];
      if (s && isNum(s[key])) return { score: s[key], src: "set" };
    }
    if (key !== "wop") {
      const a = assessFor(M, names, key, asOf);
      if (a && isNum(a.score)) return { score: a.score, src: "assessed", a };
    }
    return { score: NEUTRAL, src: "default" };
  }
  function reviewOf(M, names) {
    const all = (M.params || {}).scores || {};
    for (const n of names) if (all[n] && all[n].review) return String(all[n].review);
    return "";
  }

  // The asset-class limit for one type in one class: fixed, or from the manager's risk (x, per cent) between the
  // floor and the cap. With no risk figure the cap stands, and is marked as missing its input.
  function classLimit(params, cls, type, x) {
    const rule = ((((params || {}).classes || {})[cls]) || {})[type];
    if (!rule || !isNum(rule.band)) return null;
    if (rule.risk) {
      const r = rule.risk;
      if (![r.k, r.mult, r.plus, r.min, r.max].every(isNum)) return null;
      if (!isNum(x)) return { pre: r.max, band: rule.band, rule: "risk", input: null, missing: true, raw: null, floor: r.min, cap: r.max };
      const raw = x > 0 ? (100 * r.k) / (r.mult * x) + r.plus : Infinity;
      return { pre: Math.min(r.max, Math.max(r.min, raw)), band: rule.band, rule: "risk", input: x, missing: false, raw, floor: r.min, cap: r.max };
    }
    if (!isNum(rule.max)) return null;
    return { pre: rule.max, band: rule.band, rule: "fixed" };
  }
  const adjustClass = (pre, score, band) => Math.max(0, pre + ((score - NEUTRAL) / NEUTRAL) * band);
  const adjustWop = (limit, score, band) => Math.max(0, limit * (1 + (((score - NEUTRAL) / NEUTRAL) * band) / 100));

  // Over a limit, at or above the amber share of it (assess), or within.
  function status(util, amber) {
    if (!isNum(util)) return "none";
    if (util > 100 + 1e-9) return "over";
    return util >= amber ? "amber" : "ok";
  }

  const wopLimitOf = (W, part) => ((W || {})[part.liquid ? "liquid" : "illiquid"] || {})[part.fof ? "fof" : "individual"];
  // Cash with a group's companies: deposits anywhere, and the bank bills, certificates of deposit and other discount
  // securities they issue, whatever sleeve holds them (the refresh marks each part; data from before it marked them
  // takes the Cash class instead).
  const CASH_TYPES = new Set(["DISCOUNT"]);
  const isCash = (p) => p.kind === "deposits" || (p.kind === "securities" && (typeof p.cash === "boolean" ? p.cash : p.cls === "CH"));

  // Each manager group's whole-of-portfolio exposure, limit and use of it at month-end k, largest use first. `count`
  // chooses what direct exposure counts: "all" (securities, cash and deposits, derivatives), "nocash" (no cash: no
  // deposits and none of the cash securities its companies issue) or "funds" (only the money its managers run).
  // Scores are those in force at month asOf (YYYY-MM), month-end k's own month unless given.
  function wopRows(M, k, over = {}, count = "all", asOf = null) {
    asOf = asOf || M.months[k];
    const W = (M.params || {}).wop || {};
    const total = at(M.total, k);
    if (!total) return [];
    const out = [];
    M.groups.forEach((g, gi) => {
      const parts = [];
      g.parents.forEach((pi) =>
        (M.byParent.get(pi) || []).forEach((li) => {
          const ln = M.lines[li];
          if (ln.kind !== "fund" && ln.kind !== "mandate") return;
          const v = at(ln.v, k);
          if (v > 0) parts.push({ kind: "fum", cls: ln.cls, liquid: ln.liquid, fof: ln.type === "fof", v, line: li, parent: pi });
        })
      );
      // A group none of whose managers runs money for VFMC now is not a manager exposure.
      if (sum(parts.map((p) => p.v)) < MIN_FUM) return;
      const d = g.direct;
      if (d && d.parts[k] && count !== "funds")
        d.parts[k].forEach((p) => p.v > 0 && !(count === "nocash" && isCash(p)) && parts.push({ kind: p.kind, cls: p.cls, liquid: p.liquid, fof: false, v: p.v }));
      const v = sum(parts.map((p) => p.v));
      if (!(v > 0)) return;
      const limits = parts.map((p) => wopLimitOf(W, p));
      const limit = limits.every(isNum) ? sum(parts.map((p, j) => p.v * limits[j])) / v : null;
      const share = (v / total) * 100;
      const names = [g.name, ...g.parents.map((pi) => M.parents[pi].name)];
      // The asset class teams' assessments in force for its managers, wherever they hold money for VFMC.
      const assess = [];
      parts.forEach((p) => {
        if (!isNum(p.parent)) return;
        const a = assessFor(M, [M.parents[p.parent].name], p.cls, asOf);
        if (a && !assess.includes(a)) assess.push(a);
      });
      let sc = scoreFor(M, names, "wop", over, asOf);
      let mix = null;
      let cover = null;
      if (sc.src === "default") {
        // No whole-of-portfolio score: its managers' scores in the classes they are scored in, weighted by the exposure
        // there (the framework's exposure-weighted average). One assessment applies to the whole group; exposure no score
        // covers (another class, or its companies' securities, cash and derivatives) takes the average of those that do.
        const byKey = new Map();
        let wsum = 0, ssum = 0, whatIf = false, assessed = false;
        parts.forEach((p) => {
          if (!isNum(p.parent)) return;
          const s = scoreFor(M, [M.parents[p.parent].name, g.name], p.cls, over, asOf);
          if (s.src === "default") return;
          if (s.src === "what-if") whatIf = true;
          if (s.src === "assessed") assessed = true;
          wsum += p.v;
          ssum += p.v * s.score;
          const key = `${p.parent}|${p.cls}`;
          const m = byKey.get(key) || { parent: p.parent, cls: p.cls, v: 0, score: s.score, src: s.src };
          m.v += p.v;
          byKey.set(key, m);
        });
        if (wsum > 0) {
          sc = { score: ssum / wsum, src: "classes", via: whatIf ? "what-if" : assessed ? "assessed" : "set" };
          mix = [...byKey.values()].map((m) => ({ ...m, w: m.v / wsum })).sort((a, b) => b.v - a.v);
          cover = wsum / sum(parts.map((p) => p.v));
        }
      }
      const util = isNum(limit) && limit > 0 ? (share / limit) * 100 : null;
      const adj = isNum(limit) && isNum(W.band) ? adjustWop(limit, sc.score, W.band) : null;
      const utilAdj = isNum(adj) && adj > 0 ? (share / adj) * 100 : null;
      const scored = sc.src !== "default";
      // Merge the parts by kind, class, liquidity and type for the table.
      const merged = new Map();
      parts.forEach((p, j) => {
        const key = `${p.kind}|${p.cls}|${p.liquid}|${p.fof}`;
        const m = merged.get(key) || { kind: p.kind, cls: p.cls, liquid: p.liquid, fof: p.fof, v: 0, limit: limits[j], parents: new Set() };
        m.v += p.v;
        if (isNum(p.parent)) m.parents.add(p.parent);
        merged.set(key, m);
      });
      const shown = [...merged.values()].map((m) => ({ ...m, parents: [...m.parents], share: (m.v / total) * 100 })).sort((a, b) => (a.kind === "fum") === (b.kind === "fum") ? b.v - a.v : a.kind === "fum" ? -1 : 1);
      out.push({
        gi, name: g.name, short: g.short || g.name, linked: g.linked, note: g.note, v, share, limit, util,
        required: isNum(util) && util >= M.amber, score: sc.score, scoreSrc: sc.src, scoreVia: sc.via || null, mix, cover, adj, utilAdj,
        status: status(scored ? utilAdj : util, M.amber), review: reviewOf(M, names), parts: shown,
        assess, overdue: assess.some((a) => overdue(a, asOf)),
        direct: sum(parts.filter((p) => p.kind !== "fum").map((p) => p.v)), fum: sum(parts.filter((p) => p.kind === "fum").map((p) => p.v)),
      });
    });
    return out.sort((a, b) => (b.util ?? -1) - (a.util ?? -1) || b.v - a.v);
  }

  // The classes with asset-class limits that hold external managers at month-end k, largest first.
  function limitedClasses(M, k) {
    const keys = new Set(M.slots.map((s) => s.cls));
    return M.classes.filter((c) => keys.has(c.key) && at(c.v, k) > 0 && M.slots.some((s) => s.cls === c.key && sum(s.lines.map((j) => pos(at(M.lines[j].v, k)))) > 0));
  }

  // Each parent manager's exposure in one class under one type of limit at month-end k, largest use first, scored as
  // at month asOf (month-end k's own month unless given).
  function classRows(M, k, cls, over = {}, asOf = null) {
    asOf = asOf || M.months[k];
    const c = M.cls.get(cls);
    const total = c ? at(c.v, k) : null;
    if (!total) return [];
    const out = [];
    M.slots.forEach((s, si) => {
      if (s.cls !== cls) return;
      const v = sum(s.lines.map((j) => pos(at(M.lines[j].v, k))));
      if (!(v > 0)) return;
      const share = (v / total) * 100;
      // A remnant (a fund being wound up, a sliver held through another vehicle) is too small to limit.
      if (share < 0.05) return;
      const x = s.x ? at(s.x, k) : null;
      const lim = classLimit(M.params, cls, s.type, x);
      const p = M.parents[s.parent];
      const g = isNum(p.group) ? M.groups[p.group] : null;
      const names = [p.name, ...(g && g.name !== p.name ? [g.name] : [])];
      const sc = scoreFor(M, names, cls, over, asOf);
      const assess = assessFor(M, names, cls, asOf);
      const util = lim && lim.pre > 0 ? (share / lim.pre) * 100 : null;
      const adj = lim ? adjustClass(lim.pre, sc.score, lim.band) : null;
      const utilAdj = isNum(adj) && adj > 0 ? (share / adj) * 100 : null;
      const scored = sc.src !== "default";
      const inferred = s.lines.some((j) => M.lines[j].typeSrc === "inferred");
      out.push({
        si, parent: s.parent, gi: p.group, name: p.name, short: p.short || p.name, type: s.type, typeName: TYPE_NAME[s.type] || s.type,
        inferred, v, share, lim, input: s.input || null, x, n: s.n ? s.n[k] : null, util, required: isNum(util) && util >= M.amber,
        score: sc.score, scoreSrc: sc.src, adj, utilAdj, status: status(scored ? utilAdj : util, M.amber), review: reviewOf(M, names),
        assess, overdue: overdue(assess, asOf),
        lines: s.lines.filter((j) => pos(at(M.lines[j].v, k)) > 0),
      });
    });
    return out.sort((a, b) => (b.util ?? -1) - (a.util ?? -1) || b.v - a.v);
  }

  // Every internal team's weight, risk and use of its limit at month-end k.
  function teamRows(M, k) {
    const lim = ((M.params || {}).teams || {}).limit;
    return M.teams.map((t, ti) => {
      const te = at(t.te, k), va = at(t.var, k);
      const worst = Math.max(isNum(te) ? te : -Infinity, isNum(va) ? va : -Infinity);
      const util = isNum(lim) && lim > 0 && isFinite(worst) ? (worst / lim) * 100 : null;
      const w = at(t.w, k);
      return {
        ti, name: t.name, w, te, var: va, n: t.n[k], nVar: t.nVar[k], util, binding: !isFinite(worst) ? null : te >= (va ?? -Infinity) ? "te" : "var",
        teOwn: isNum(te) && w > 0 ? (te / w) * 100 : null, varOwn: isNum(va) && w > 0 ? (va / w) * 100 : null,
        status: status(util, M.amber), parts: (t.parts[k] || []).slice().sort((a, b) => (b.te ?? 0) - (a.te ?? 0)),
      };
    });
  }

  // A group's whole-of-portfolio use of its limit at every month-end (against the adjusted limit where it is scored),
  // and each team's.
  function wopHistory(M, gi, over = {}, count = "all") {
    return M.months.map((_, k) => {
      const r = wopRows(M, k, over, count).find((x) => x.gi === gi);
      return r ? (r.scoreSrc === "default" ? r.util : r.utilAdj) : null;
    });
  }
  const teamHistory = (M, ti) => M.months.map((_, k) => teamRows(M, k)[ti].util);

  // The Managers tab's lines behind some exposure lines (the refresh links each, by class and any of its names, to every
  // line that holds it there), in order, and the share of their value at month-end k that has one. A group's lines are
  // every fund and mandate of its managers, held now or before, so its record covers what it ran over each window.
  function mgrLink(M, lines, k) {
    const ids = new Set();
    let all = 0;
    let seen = 0;
    lines.forEach((j) => {
      const ln = M.lines[j];
      const v = pos(at(ln.v, k));
      const to = Array.isArray(ln.mgr) ? ln.mgr : isNum(ln.mgr) ? [ln.mgr] : [];
      all += v;
      if (to.length) {
        to.forEach((x) => ids.add(x));
        seen += v;
      }
    });
    return { ids: [...ids].sort((a, b) => a - b), cover: all > 0 ? seen / all : null };
  }
  // A record from the Managers tab for some exposure lines: the lines they lead to, and every other line of the same
  // managers there (in class `scope` alone, if given) that no exposure line leads to, such as funds they ran before the
  // exposures start, so a record covers each window as the Managers tab does. `mgrLines` are the Managers tab's lines
  // ({ parent, cls }); a `scope` of false adds nothing.
  function mgrRecord(M, mgrLines, lines, k, scope = null) {
    const link = mgrLink(M, lines, k);
    if (scope === false || !mgrLines) return link;
    if (!M.mgrSeen) {
      M.mgrSeen = new Set();
      M.lines.forEach((ln) => (Array.isArray(ln.mgr) ? ln.mgr : isNum(ln.mgr) ? [ln.mgr] : []).forEach((x) => M.mgrSeen.add(x)));
    }
    const parents = new Set(link.ids.map((i) => mgrLines[i] && mgrLines[i].parent));
    const ids = new Set(link.ids);
    mgrLines.forEach((l, i) => {
      if (parents.has(l.parent) && (!scope || l.cls === scope) && !M.mgrSeen.has(i)) ids.add(i);
    });
    return { ids: [...ids].sort((a, b) => a - b), cover: link.cover };
  }
  const groupLines = (M, gi) =>
    M.groups[gi].parents.flatMap((pi) => (M.byParent.get(pi) || []).filter((li) => M.lines[li].kind === "fund" || M.lines[li].kind === "mandate"));

  // What a group's exposure through its companies is made of at month-end k. `which` is "issue" (the securities its
  // companies issue and the cash VFMC has with them) or "deriv" (derivatives with them, and the collateral and margin
  // against them). Rows come security by security for the month-ends the refresh keeps so (fine), else as the largest
  // items. On the issue side each row says whether it counts under `count`, and why not: "managed" (Count says
  // Managed only), "cash" (cash, which Without cash leaves out) or "net" (its asset class nets to nothing); what counts
  // is the table's Issuance cell. On the derivatives side the rows net together, and what VFMC is owed after collateral
  // and margin, if anything, is the Derivatives cell. `rest` is what the rows listed leave out.
  const ISSUE_KINDS = new Set(["securities", "deposits"]);
  const DERIV_KINDS = new Set(["derivatives", "collateral", "margin"]);
  // Whether a position is cash, as isCash judges its part.
  const rowCash = (x) => x.k === "deposits" || (x.k === "securities" && (isNum(x.ca) ? x.ca === 1 : x.ty ? CASH_TYPES.has(x.ty) : x.c === "CH"));
  const TOTAL_NAME = { deposits: "All cash accounts", collateral: "All collateral", margin: "All futures margin" };
  const SAME_TYPE = { IRF: "IRFUT" };
  function fallback(items) {
    const out = new Map();
    items.forEach((x, n) => {
      const ty = SAME_TYPE[x.type] || x.type;
      const row =
        x.kind === "securities"
          ? { k: x.kind, nm: x.name, ty, c: x.cls, v: x.v, nt: x.notional, agg: true }
          : { k: x.kind, nm: TOTAL_NAME[x.kind] || "", is: x.name, ty, c: x.kind === "deposits" ? "CH" : null, v: x.v, nt: x.notional, agg: true };
      const key = x.kind === "securities" ? `s${n}` : `${x.kind}|${x.name}|${ty}`;
      const was = out.get(key);
      if (!was) out.set(key, row);
      else {
        was.v += row.v || 0;
        if (isNum(row.nt)) was.nt = (was.nt || 0) + row.nt;
      }
    });
    return [...out.values()];
  }
  function exposureItems(M, gi, k, which, count = "all") {
    const g = M.groups[gi];
    const d = g && g.direct;
    if (!d) return null;
    const fine = !!(d.detail && d.detail[k]);
    const side = which === "issue" ? ISSUE_KINDS : DERIV_KINDS;
    // The largest items stand in where positions are not kept: a security, or a counterparty's total of one type (cash
    // and margin named as totals, and the two codes for interest rate futures taken as one type).
    const src = fine ? d.detail[k] : fallback(d.items[k] || []);
    const rows = src.filter((x) => side.has(x.k) && !x.rest).map((x) => ({ ...x }));
    const left = src.find((x) => x.rest && (which === "issue" ? x.k === "securities" : x.k === "derivatives"));
    const parts = (d.parts[k] || []).filter((p) => p.v > 0);
    // Rows are in whole dollars, so what they leave out counts only beyond their rounding (under half a cent in $m).
    const rest = (v, nt = 0) => (left || Math.abs(v) >= 5000 || Math.abs(nt) >= 5000 ? { n: left ? left.rest : null, v, nt } : null);
    if (which === "issue") {
      const live = new Set(parts.map((p) => `${p.kind}|${p.cls}|${p.liquid}|${isCash(p)}`));
      rows.forEach((x) => {
        const cash = rowCash(x);
        const inPlay =
          x.k === "deposits"
            ? live.has("deposits|CH|true|true")
            : isNum(x.il)
              ? live.has(`securities|${x.c}|${!x.il}|${cash}`)
              : live.has(`securities|${x.c}|true|${cash}`) || live.has(`securities|${x.c}|false|${cash}`);
        x.why = count === "funds" ? "managed" : count === "nocash" && cash ? "cash" : inPlay ? null : "net";
        x.counted = !x.why;
      });
      const cell = count === "funds" ? 0 : sum(parts.filter((p) => ISSUE_KINDS.has(p.kind) && !(count === "nocash" && isCash(p))).map((p) => p.v));
      const total = (at(d.securities, k) || 0) + (at(d.deposits, k) || 0);
      const counted = sum(rows.filter((x) => x.counted).map((x) => x.v));
      return { which, fine, rows, total, cell, counted, rest: rest(total - sum(rows.map((x) => x.v))) };
    }
    const mtm = at(d.mtm, k) || 0;
    const collateral = at(d.collateral, k) || 0;
    const margin = at(d.margin, k) || 0;
    const notional = at(d.notional, k) || 0;
    const owed = mtm + collateral + margin;
    const cell = count === "funds" ? 0 : sum(parts.filter((p) => p.kind === "derivatives").map((p) => p.v));
    rows.forEach((x) => (x.counted = cell > 0));
    return {
      which, fine, rows, mtm, collateral, margin, owed, notional, cell, total: owed,
      contracts: sum(rows.filter((x) => x.k === "derivatives").map((x) => x.n || 0)),
      rest: rest(owed - sum(rows.map((x) => x.v)), notional - sum(rows.map((x) => x.nt || 0))),
    };
  }

  // How the month's exposures add up: external managers, VFMC's strategies and the structure, by class, to the total
  // VFMC tree; and the clients.
  function reconcile(M, k) {
    const total = at(M.total, k) || 0;
    const kinds = { external: 0, internal: 0, structure: 0 };
    const buckets = new Map();
    const byCls = new Map();
    M.lines.forEach((ln) => {
      const v = at(ln.v, k);
      if (!isNum(v)) return;
      const kind = ln.kind === "fund" || ln.kind === "mandate" ? "external" : ln.kind;
      kinds[kind] += v;
      if (kind === "structure") buckets.set(ln.bucket || ln.name, (buckets.get(ln.bucket || ln.name) || 0) + v);
      const c = byCls.get(ln.cls) || { external: 0, internal: 0, structure: 0 };
      c[kind] += v;
      byCls.set(ln.cls, c);
    });
    const classes = M.classes.map((c) => {
      const x = byCls.get(c.key) || { external: 0, internal: 0, structure: 0 };
      const lines = x.external + x.internal + x.structure;
      return { key: c.key, name: c.name, v: at(c.v, k), ...x, gap: lines - (at(c.v, k) || 0) };
    });
    const clients = Object.entries(M.clients || {}).map(([name, v]) => ({ name, v: at(v, k) }));
    const lines = kinds.external + kinds.internal + kinds.structure;
    return { total, ...kinds, gap: lines - total, buckets: [...buckets.entries()].map(([name, v]) => ({ name, v })).sort((a, b) => b.v - a.v), classes, clients, clientGap: sum(clients.map((c) => c.v || 0)) - total };
  }

  // What the framework needs that the Data Layer does not give in full, as counts at month-end k, with assessments as
  // at month asOf.
  function gaps(M, k, asOf = null) {
    asOf = asOf || M.months[k];
    const live = M.slots.filter((s) => sum(s.lines.map((j) => pos(at(M.lines[j].v, k)))) > 0);
    const te = live.filter((s) => s.input === "te");
    const va = live.filter((s) => s.input === "var");
    const inferred = M.lines.filter((ln) => ln.typeSrc === "inferred" && pos(at(ln.v, k)) > 0).length;
    const groups = M.groups.filter((g) => g.parents.some((pi) => (M.byParent.get(pi) || []).some((li) => pos(at(M.lines[li].v, k)) > 0)));
    const linked = groups.filter((g) => g.linked).length;
    const tlook = ((M.params || {}).teams || {}).varLookback || 240;
    const short = M.teams.filter((t) => isNum(t.nVar[k]) && t.nVar[k] > 0 && t.nVar[k] < tlook).length;
    const scored = Object.keys((M.params || {}).scores || {}).filter((n) => !/^example/i.test(n)).length;
    const fof = M.lines.filter((ln) => ln.type === "fof" && pos(at(ln.v, k)) > 0).length;
    const inForce = [...new Set(live.map((s) => assessFor(M, [M.parents[s.parent].name], s.cls, asOf)).filter(Boolean))];
    return {
      teProxy: te.filter((s) => isNum(at(s.x, k))).length, teMissing: te.filter((s) => !isNum(at(s.x, k))).length,
      varProxy: va.filter((s) => isNum(at(s.x, k))).length, varMissing: va.filter((s) => !isNum(at(s.x, k))).length,
      inferred, groups: groups.length, linked, suggest: (M.suggest || []).length, teamsShort: short, scored, fof,
      assessed: inForce.length, assessedManagers: new Set(inForce.map((a) => a.p)).size,
      assessOverdue: inForce.filter((a) => overdue(a, asOf)).length,
    };
  }

  // A use-of-limit bar: the share of the limit used, with marks at the amber share and at the limit itself, and an
  // outline at the qualitatively adjusted limit where a score moves it. Per cent of the limit, to at least 120.
  // With segs ([{v, cls}], each part's exposure), the fill is split in proportion, each part in its own colour, and
  // outlined in the status colour once the use reaches the amber share.
  function utilBar({ util, adjUtil = null, amber = 100, W = 160, H = 16, max = null, segs = null }) {
    const top = Math.max(120, max || 0, isNum(util) ? util : 0, isNum(adjUtil) ? adjUtil : 0);
    const x = (v) => (Math.max(0, Math.min(v, top)) / top) * (W - 2) + 1;
    const f = (v) => v.toFixed(1);
    const st = status(isNum(adjUtil) ? adjUtil : util, amber);
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="none" aria-hidden="true" focusable="false">`;
    s += `<rect class="ub-track" x="1" y="${f(H / 2 - 4)}" width="${f(W - 2)}" height="8" rx="2"/>`;
    const parts = (segs || []).filter((p) => isNum(p.v) && p.v > 0);
    const sum = parts.reduce((a, p) => a + p.v, 0);
    if (isNum(util) && parts.length && sum > 0) {
      const end = x(util);
      let at = 1;
      parts.forEach((p) => {
        const w = ((end - 1) * p.v) / sum;
        s += `<rect class="ub-seg ${p.cls}" x="${f(at)}" y="${f(H / 2 - 4)}" width="${f(Math.max(0.5, w))}" height="8"/>`;
        at += w;
      });
      if (st === "amber" || st === "over") s += `<rect class="ub-edge ub-${st}" x="1" y="${f(H / 2 - 4)}" width="${f(Math.max(1, end - 1))}" height="8"/>`;
    } else if (isNum(util)) s += `<rect class="ub-fill ub-${st}" x="1" y="${f(H / 2 - 4)}" width="${f(Math.max(1, x(util) - 1))}" height="8" rx="2"/>`;
    if (isNum(adjUtil) && Math.abs(adjUtil - util) > 0.05) s += `<line class="ub-adj" x1="${f(x(adjUtil))}" x2="${f(x(adjUtil))}" y1="1" y2="${H - 1}"/>`;
    s += `<line class="ub-amber" x1="${f(x(amber))}" x2="${f(x(amber))}" y1="2" y2="${H - 2}"/>`;
    s += `<line class="ub-limit" x1="${f(x(100))}" x2="${f(x(100))}" y1="0" y2="${H}"/>`;
    return `${s}</svg>`;
  }

  const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthShort = (m) => `${SHORT[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;

  // Use of a limit at each month-end, one line for each series ({name, values, cls, tip(k)}), with the amber share and
  // the limit drawn across, quarter-ends named on the axis, each line named at its end, and the chosen month-end
  // ringed. Each point carries a tip for the page's tooltip; label, where given, says the figures in words.
  function historyChart({ months, series, W, H = 230, amber = 100, sel = null, half = (w) => w.length * 3.3 + 1, label = "" }) {
    const n = months.length;
    const names = series.map((s) => s.name);
    const labelW = Math.min(170, Math.max(60, ...names.map((nm) => 2 * half(nm) + 46)));
    const m = { l: 38, r: labelW, t: 12, b: 24 };
    const vals = series.flatMap((s) => s.values.filter(isNum));
    const top = Math.ceil(Math.max(125, ...vals) / 25) * 25;
    const px = (j) => m.l + (n <= 1 ? (W - m.l - m.r) / 2 : (j / (n - 1)) * (W - m.l - m.r));
    const py = (v) => m.t + (1 - Math.max(0, v) / top) * (H - m.t - m.b);
    const f = (v) => v.toFixed(1);
    const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"';
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" ${a11y} focusable="false">`;
    for (let v = 0; v <= top; v += 25) {
      if (v === amber || v === 100) continue;
      s += `<line class="lh-grid" x1="${m.l}" x2="${f(W - m.r)}" y1="${f(py(v))}" y2="${f(py(v))}"/>`;
      s += `<text class="lh-ax" x="${m.l - 6}" y="${f(py(v) + 4)}" text-anchor="end">${v}%</text>`;
    }
    s += `<line class="lh-amber" x1="${m.l}" x2="${f(W - m.r)}" y1="${f(py(amber))}" y2="${f(py(amber))}"/>`;
    s += `<text class="lh-ax lh-amber-t" x="${m.l - 6}" y="${f(py(amber) + 4)}" text-anchor="end">${amber}%</text>`;
    s += `<line class="lh-limit" x1="${m.l}" x2="${f(W - m.r)}" y1="${f(py(100))}" y2="${f(py(100))}"/>`;
    s += `<text class="lh-ax lh-limit-t" x="${m.l - 6}" y="${f(py(100) + 4)}" text-anchor="end">100%</text>`;
    months.forEach((mo, j) => {
      if (!quarterEnd(mo) && j !== n - 1) return;
      s += `<line class="tick" x1="${f(px(j))}" x2="${f(px(j))}" y1="${H - m.b}" y2="${H - m.b + 4}"/>`;
      if (quarterEnd(mo)) s += `<text class="lh-ax" x="${f(px(j))}" y="${H - m.b + 16}" text-anchor="middle">${monthShort(mo)}</text>`;
    });
    if (isNum(sel) && sel >= 0) s += `<line class="lh-sel" x1="${f(px(sel))}" x2="${f(px(sel))}" y1="${m.t}" y2="${H - m.b}"/>`;
    // End labels, pushed apart so they do not overlap.
    const ends = [];
    series.forEach((ser, i) => {
      let d = "";
      let pen = false;
      ser.values.forEach((v, j) => {
        if (!isNum(v)) {
          pen = false;
          return;
        }
        d += `${pen ? "L" : "M"}${f(px(j))} ${f(py(v))}`;
        pen = true;
      });
      if (d) s += `<path class="lh-line ${ser.cls || ""}" d="${d}"/>`;
      let last = -1;
      ser.values.forEach((v, j) => {
        if (isNum(v)) last = j;
      });
      if (last >= 0) ends.push({ i, y: py(ser.values[last]), x: px(last), v: ser.values[last] });
    });
    ends.sort((a, b) => a.y - b.y);
    for (let j = 1; j < ends.length; j++) if (ends[j].y - ends[j - 1].y < 13) ends[j].y = ends[j - 1].y + 13;
    const over = ends.length ? ends[ends.length - 1].y - (H - m.b) : 0;
    if (over > 0) ends.forEach((e) => (e.y -= over));
    ends.forEach((e) => {
      const ser = series[e.i];
      s += `<text class="lh-name ${ser.cls || ""}" x="${f(W - m.r + 8)}" y="${f(e.y + 4)}">${esc(ser.name)} ${Math.round(e.v)}%</text>`;
    });
    // Points with tips, drawn last so the pointer finds them.
    series.forEach((ser) =>
      ser.values.forEach((v, j) => {
        if (!isNum(v)) return;
        const tip = ser.tip ? ser.tip(j) : `${ser.name}, ${monthShort(months[j])}: ${Math.round(v)}% of its limit`;
        s += `<circle class="lh-pt ${ser.cls || ""}${j === sel ? " is-current" : ""}" cx="${f(px(j))}" cy="${f(py(v))}" r="${j === sel ? 3.5 : 2.2}" data-tip="${esc(tip)}"/>`;
      })
    );
    return `${s}</svg>`;
  }

  // Return and risk contributions side by side, one row each in the order given (largest first): alpha contribution in
  // percentage points of FUM as a bar either side of a zero rule (ahead to the right, behind to the left), and
  // tracking error scaled by FUM as a bar from zero, each with its figure at its end. rows: [{ name, share, c, s, tipC,
  // tipS }] with c in percentage points and s in per cent (null for none) and share the text set beside the name; each
  // bar carries its tip for the page's tooltip. Label, where given, says the figures in words.
  function contribChart({ rows, W = 640, label = "", heads = ["Alpha contribution, pp of FUM", "Tracking error scaled by FUM, %"] }) {
    const rowH = 22;
    const top = 28;
    const bar = 12;
    const H = top + rows.length * rowH + 4;
    const nameW = Math.round(Math.min(270, Math.max(180, W * 0.28)));
    const gap = 30;
    const pw = Math.max(60, (W - nameW - 2 * gap) / 2);
    const xa = nameW + gap;
    const xb = xa + pw + gap;
    // Room for a figure beside a bar, on whichever sides the bars run.
    const room = 52;
    const cs = rows.map((r) => r.c).filter(isNum);
    const ss = rows.map((r) => r.s).filter(isNum);
    const lo = Math.min(0, ...cs);
    const hi = Math.max(0, ...cs);
    const l0 = xa + (lo < 0 ? room : 0);
    const l1 = xa + pw - (hi > 0 ? room : 0);
    const ax = (v) => (hi === lo ? (l0 + l1) / 2 : l0 + ((v - lo) / (hi - lo)) * (l1 - l0));
    const smax = Math.max(0, ...ss);
    const bx = (v) => xb + (smax > 0 ? (Math.max(0, v) / smax) * (pw - room) : 0);
    const f = (v) => v.toFixed(1);
    const signed = (v) => `${v > 0 ? "+" : v < 0 ? "\u2212" : ""}${Math.abs(v).toFixed(3)}`;
    const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"';
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" ${a11y} focusable="false">`;
    s += `<text class="cc-head" x="${f(xa)}" y="12">${esc(heads[0])}</text><text class="cc-head" x="${f(xb)}" y="12">${esc(heads[1])}</text>`;
    s += `<line class="cc-zero" x1="${f(ax(0))}" x2="${f(ax(0))}" y1="${top - 6}" y2="${H}"/><line class="cc-zero" x1="${f(xb)}" x2="${f(xb)}" y1="${top - 6}" y2="${H}"/>`;
    rows.forEach((r, i) => {
      const cy = top + i * rowH + rowH / 2;
      const by = f(cy - bar / 2);
      if (i % 2 === 1) s += `<rect class="cc-band" x="0" y="${f(cy - rowH / 2)}" width="${W}" height="${rowH}"/>`;
      s += `<text class="cc-name" x="${nameW - 52}" y="${f(cy + 4)}" text-anchor="end">${esc(r.name)}</text>`;
      if (r.share) s += `<text class="cc-share" x="${nameW}" y="${f(cy + 4)}" text-anchor="end">${esc(r.share)}</text>`;
      if (isNum(r.c)) {
        const x0 = ax(Math.min(0, r.c));
        const x1 = ax(Math.max(0, r.c));
        s += `<rect class="${r.c < 0 ? "bar-behind" : "bar-ahead"}" x="${f(x0)}" y="${by}" width="${f(Math.max(1, x1 - x0))}" height="${bar}"${r.tipC ? ` data-tip="${esc(r.tipC)}"` : ""}/>`;
        s += `<text class="cc-fig ${r.c < 0 ? "behind" : r.c > 0 ? "ahead" : ""}" x="${f(r.c < 0 ? x0 - 4 : x1 + 4)}" y="${f(cy + 4)}" text-anchor="${r.c < 0 ? "end" : "start"}">${signed(r.c)}</text>`;
      } else s += `<text class="cc-fig cc-none" x="${f(ax(0) + 4)}" y="${f(cy + 4)}">n/a</text>`;
      if (isNum(r.s)) {
        s += `<rect class="cc-risk" x="${f(xb)}" y="${by}" width="${f(Math.max(1, bx(r.s) - xb))}" height="${bar}"${r.tipS ? ` data-tip="${esc(r.tipS)}"` : ""}/>`;
        s += `<text class="cc-fig" x="${f(bx(r.s) + 4)}" y="${f(cy + 4)}">${r.s.toFixed(3)}%</text>`;
      } else s += `<text class="cc-fig cc-none" x="${f(xb + 4)}" y="${f(cy + 4)}">n/a</text>`;
    });
    return `${s}</svg>`;
  }
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // Every assessment on record as at month asOf, newest first within each manager and class: whether it is the one in
  // force, made after asOf, or superseded by a later one; and whether the one in force is past its annual review.
  function assessList(M, asOf) {
    return ((M.assess || {}).list || [])
      .map((a) => {
        const p = M.parents[a.p];
        const live = assessFor(M, [p.name], a.cls, asOf);
        const state = a.ref ? "ref" : a.month > asOf ? "later" : live === a ? "inForce" : "earlier";
        return { ...a, name: p.name, gi: p.group, state, overdue: state === "inForce" && overdue(a, asOf) };
      })
      .sort((x, y) => x.name.localeCompare(y.name) || x.cls.localeCompare(y.cls) || (y.stamp || y.date).localeCompare(x.stamp || x.date));
  }

  return {
    NEUTRAL, MIN_FUM, TYPE_NAME, KIND_NAME, STATUS, quarterEnd, monthShort, monthOf, prep, scoreFor, assessFor, assessList, overdue, isCash,
    classLimit, adjustClass, adjustWop, status, wopRows, limitedClasses, classRows, teamRows, wopHistory, teamHistory, reconcile, gaps,
    mgrLink, mgrRecord, groupLines, exposureItems, rowCash, utilBar, historyChart, contribChart,
  };
});
