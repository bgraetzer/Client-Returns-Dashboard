/*
 * SVG charts for the FCIM + VIF returns dashboard. Pure string builders with no page access: each takes
 * figures and a size and returns SVG markup, plus the geometry the page needs to find the month under the
 * pointer. Returns are % and net alpha is percentage points, as in fcim_calc.js.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./fcim_calc.js"));
  else root.FcimCharts = factory(root.FcimCalc);
})(typeof self !== "undefined" ? self : this, function (C) {
  "use strict";

  const { isNum, fmt } = C;
  const f1 = (v) => v.toFixed(1);
  const M = { l: 40, r: 12, t: 16, b: 26 };
  const INITIAL = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
  // Half the width of an 11px chart word, used to fit labels. The page passes one measured in its own font.
  const guessHalf = (word) => word.length * 3.4 + 1;

  const svgOpen = (W, H) => `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true" focusable="false">`;

  // Stripes laid over a provisional bar. The stripe pattern is defined once on the page (#prov-hatch).
  const hatch = (x, y, w, h) => `<rect class="hatch" x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}"/>`;

  function linePath(values, from, to, px, py) {
    let d = "";
    let pen = false;
    for (let j = from; j <= to; j++) {
      if (!isNum(values[j])) { pen = false; continue; }
      d += `${pen ? "L" : "M"}${f1(px(j))} ${f1(py(values[j]))}`;
      pen = true;
    }
    return d;
  }

  // Shading between the two lines, split where they cross so each piece is all ahead or all behind.
  function bandPaths(a, o, from, to, px, py) {
    const out = [];
    let top = [], bottom = [], sign = 0, prev = null;
    const flush = () => {
      if (sign && top.length > 1) {
        const pts = top.concat(bottom.reverse()).map((p) => `${f1(p[0])} ${f1(p[1])}`);
        out.push(`<path class="${sign > 0 ? "band-ahead" : "band-behind"}" d="M${pts.join("L")}Z"/>`);
      }
      top = []; bottom = []; sign = 0;
    };
    for (let j = from; j <= to; j++) {
      if (!isNum(a[j]) || !isNum(o[j])) { flush(); prev = null; continue; }
      const d = a[j] - o[j];
      const s = Math.sign(d);
      if (prev && sign && s && s !== sign) {
        const t = prev.d / (prev.d - d);
        const p = [px(prev.j) + t * (px(j) - px(prev.j)), py(prev.a + t * (a[j] - prev.a))];
        top.push(p); bottom.push(p);
        flush();
        top.push(p); bottom.push(p);
      }
      if (!sign) sign = s;
      top.push([px(j), py(a[j])]);
      bottom.push([px(j), py(o[j])]);
      prev = { j, d, a: a[j] };
    }
    flush();
    return out.join("");
  }

  // Calendar-year labels at year ends, spaced so they never crowd. j is the December the year follows.
  function yearTicks(months, i0, i1, plotW) {
    const perYear = (plotW * 12) / Math.max(12, i1 - i0 + 1);
    const step = [1, 2, 5, 10, 20].find((s) => s * perYear >= 40) || 50;
    const out = [];
    for (let j = i0; j <= i1; j++) {
      if (months[j].slice(5, 7) !== "12") continue;
      const year = Number(months[j].slice(0, 4)) + 1;
      if (year % step === 0) out.push({ j, text: String(year) });
    }
    return out;
  }

  // The fewest decimal places that show every tick exactly.
  const tickDp = (scale) => [0, 1, 2, 3].find((dp) => scale.ticks.every((t) => Math.abs(Number(t.toFixed(dp)) - t) < 1e-9)) ?? 3;

  // Value labels down the left, with a range frame from the lowest to the highest figure drawn.
  function yAxis(scale, py, m, lo, hi) {
    const dp = tickDp(scale);
    const parts = scale.ticks.map((t) => `<text x="${m.l - 9}" y="${f1(py(t))}" dy="0.32em" text-anchor="end">${fmt(t, dp)}</text>`);
    if (isNum(lo) && isNum(hi)) parts.push(`<line class="axis" x1="${m.l - 4}" x2="${m.l - 4}" y1="${f1(py(hi))}" y2="${f1(py(lo))}"/>`);
    return parts.join("");
  }

  function xAxis(W, H, m, ticks, px) {
    const base = H - m.b + 5;
    const parts = [`<line class="axis" x1="${m.l}" x2="${W - m.r}" y1="${base}" y2="${base}"/>`];
    for (const t of ticks) {
      const x = f1(px(t.j));
      parts.push(`<line class="tick" x1="${x}" x2="${x}" y1="${base}" y2="${base + 4}"/>`
        + `<text x="${x}" y="${base + 16}" text-anchor="middle">${t.text}</text>`);
    }
    return parts.join("");
  }

  const zeroLine = (scale, py, x1, x2) => (scale.min < 0 && scale.max > 0
    ? `<line class="zero" x1="${f1(x1)}" x2="${f1(x2)}" y1="${f1(py(0))}" y2="${f1(py(0))}"/>` : "");

  // Where to name the two lines: a stretch where both words sit beside their own line, outside the shading.
  function labelSpot(a, o, from, to, px, py, top, bottom, wR, wO) {
    let best = null;
    for (let j = from; j <= to; j++) {
      if (!isNum(a[j]) || !isNum(o[j]) || px(to) < px(j) + wO) continue;
      const up = a[j] >= o[j];
      let aTop = Infinity, aBot = -Infinity, oTop = Infinity, oBot = -Infinity, ok = true;
      for (let k = j; k <= to && px(k) <= px(j) + wO; k++) {
        if (!isNum(a[k]) || !isNum(o[k]) || (a[k] >= o[k]) !== up) { ok = false; break; }
        if (px(k) <= px(j) + wR) { aTop = Math.min(aTop, py(a[k])); aBot = Math.max(aBot, py(a[k])); }
        oTop = Math.min(oTop, py(o[k]));
        oBot = Math.max(oBot, py(o[k]));
      }
      if (!ok) continue;
      const yR = up ? aTop - 5 : aBot + 13;
      const yO = up ? oBot + 13 : oTop - 5;
      if (Math.min(yR, yO) - 9 < top || Math.max(yR, yO) > bottom - 2) continue;
      const cost = Math.abs(yR - py(a[j])) + Math.abs(yO - py(o[j])) + (j - from) * 0.02;
      if (!best || cost < best.cost) best = { j, yR, yO, cost };
    }
    return best;
  }

  // The deepest stretch of shading wide enough for its word, so the band can be named where it is.
  function bandSpot(a, o, from, to, px, py, sign, half) {
    const reach = Math.ceil((half + 1) / Math.max(0.01, px(from + 1) - px(from)));
    let best = null;
    for (let j = from; j <= to; j++) {
      if (px(j) - half < px(from) || px(j) + half > px(to) - 3) continue;
      let top = -Infinity, bottom = Infinity, ok = true;
      for (let k = Math.max(from, j - reach); k <= Math.min(to, j + reach); k++) {
        if (!isNum(a[k]) || !isNum(o[k]) || Math.sign(a[k] - o[k]) !== sign) { ok = false; break; }
        top = Math.max(top, Math.min(py(a[k]), py(o[k])));
        bottom = Math.min(bottom, Math.max(py(a[k]), py(o[k])));
      }
      if (ok && bottom - top >= 13 && (!best || bottom - top > best.depth)) {
        best = { x: px(j), y: (top + bottom) / 2 + 4, depth: bottom - top };
      }
    }
    return best;
  }

  // Return and benchmark lines with the gap shaded ahead or behind. The lines and the shading are named on
  // the chart where they fit; `unnamed` lists what is drawn but not named, for the legend to key instead.
  // `zone`, when given as [from, to], hatches the stretch of the chart that ends in provisional figures.
  function lineBand({ a, o, i0, i1, to = i1, W, H, scale, ticks, half = guessHalf, m = M, zone = null }) {
    const px = (j) => m.l + ((j - i0) / Math.max(1, i1 - i0)) * (W - m.l - m.r);
    const py = (v) => m.t + ((scale.max - v) / (scale.max - scale.min)) * (H - m.t - m.b);
    let lo = Infinity, hi = -Infinity, first = null;
    const drawn = new Set();
    for (let j = i0; j <= to; j++) {
      if (isNum(a[j]) && isNum(o[j]) && a[j] !== o[j]) drawn.add(a[j] > o[j] ? "ahead" : "behind");
      for (const v of [a[j], o[j]]) {
        if (!isNum(v)) continue;
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
        if (first === null) first = j;
      }
    }
    const parts = [yAxis(scale, py, m, first === null ? null : lo, first === null ? null : hi), xAxis(W, H, m, ticks, px),
      zeroLine(scale, py, m.l, W - m.r)];
    if (zone) {
      const z0 = Math.max(i0, zone[0]);
      const z1 = Math.min(to, zone[1]);
      if (z1 > z0) {
        parts.unshift(`<rect class="prov-zone" x="${f1(px(z0))}" y="${m.t - 4}" width="${f1(px(z1) - px(z0))}" height="${f1(H - m.b - m.t + 4)}"/>`);
        drawn.add("provisional");
      }
    }
    if (first !== null) {
      drawn.add("lines");
      parts.push(bandPaths(a, o, first, to, px, py));
      parts.push(`<path class="line-benchmark" d="${linePath(o, i0, to, px, py)}"/>`);
      parts.push(`<path class="line-return" d="${linePath(a, i0, to, px, py)}"/>`);
      const spot = labelSpot(a, o, first, to, px, py, m.t, H - m.b, half("return") * 2, half("benchmark") * 2);
      if (spot) {
        const x = f1(px(spot.j));
        parts.push(`<text class="label-return" x="${x}" y="${f1(spot.yR)}">return</text>`
          + `<text class="label-benchmark" x="${x}" y="${f1(spot.yO)}">benchmark</text>`);
        drawn.delete("lines");
      }
      for (const [word, sign] of [["ahead", 1], ["behind", -1]]) {
        if (!drawn.has(word)) continue;
        const s = bandSpot(a, o, first, to, px, py, sign, half(word));
        if (!s) continue;
        parts.push(`<text class="label-${word}" x="${f1(s.x)}" y="${f1(s.y)}" text-anchor="middle">${word}</text>`);
        drawn.delete(word);
      }
    }
    parts.push(`<g class="cross" style="display:none"><line class="crosshair" x1="0" x2="0" y1="${m.t - 4}" y2="${H - m.b}"/>`
      + '<circle class="dot-benchmark" r="3.2"/><circle class="dot-return" r="3"/></g>');
    return { svg: `${svgOpen(W, H)}${parts.join("")}</svg>`, geom: { W, H, i0, i1, px, py, m }, unnamed: drawn };
  }

  // Monthly net alpha as bars from zero: up when ahead of benchmark, down when behind, and toned by the word
  // the statement uses, so a bar and its sentence always agree. The chosen month is marked just above its bar. A
  // `mean`, when given, runs over the bars as a trend line, named at its end where the chart is wide enough.
  // Months for which `prov(j)` is true are provisional, and their bars are hatched.
  function alphaBars({ months, alpha, i0, i1, sel, W, H, kind = "month", mean = null, meanLabel = "12-month average", half = guessHalf, prov = null }) {
    const label = mean && W >= 640 ? meanLabel : "";
    const m = { l: 40, r: label ? 12 + half(label) * 2 : 8, t: 14, b: 26 };
    let lo = 0, hi = 0;
    for (let j = i0; j <= i1; j++) {
      for (const v of [alpha[j], mean ? mean[j] : null]) if (isNum(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    }
    const scale = C.niceScale(lo, hi, 6);
    const slot = (W - m.l - m.r) / (i1 - i0 + 1);
    const px = (j) => m.l + (j - i0 + 0.5) * slot;
    const py = (v) => m.t + ((scale.max - v) / (scale.max - scale.min)) * (H - m.t - m.b);
    const bw = Math.max(1, Math.min(16, slot * (slot > 4 ? 0.72 : 0.9)));
    const y0 = py(0);
    const years = yearTicks(months, i0, i1, W - m.l - m.r).map((t) => ({ j: t.j + 0.5, text: t.text }));
    const parts = [yAxis(scale, py, m, lo, hi), xAxis(W, H, m, years, px),
      `<rect class="slot-hover" x="0" y="${m.t - 4}" width="${f1(slot)}" height="${f1(H - m.b - m.t + 8)}" style="display:none"/>`];
    for (let j = i0; j <= i1; j++) {
      const v = alpha[j];
      if (!isNum(v)) continue;
      const cat = C.category(v, kind);
      const tone = C.TONE[cat.key] || "even";
      const h = Math.max(1, Math.abs(py(v) - y0));
      const y = v < 0 ? y0 : y0 - h;
      parts.push(`<rect class="bar bar-${tone}${j === sel ? " is-current" : ""}" data-j="${j}" x="${f1(px(j) - bw / 2)}" `
        + `y="${f1(y)}" width="${f1(bw)}" height="${f1(h)}"/>`);
      if (prov && prov(j)) parts.push(hatch(px(j) - bw / 2, y, bw, h));
    }
    parts.push(`<line class="zero" x1="${m.l}" x2="${W - m.r}" y1="${f1(y0)}" y2="${f1(y0)}"/>`);
    if (mean) {
      const d = linePath(mean, i0, i1, px, py);
      if (d) parts.push(`<path class="line-mean-halo" d="${d}"/><path class="line-mean" d="${d}"/>`);
      if (label && isNum(mean[i1])) {
        parts.push(`<text class="label-mean" x="${f1(px(i1) + slot / 2 + 4)}" y="${f1(py(mean[i1]))}" dy="0.32em">${label}</text>`);
      }
    }
    if (sel >= i0 && sel <= i1) {
      // Above the bar, the zero line and the average line's halo, so the mark never reads as part of any of them.
      let top = y0;
      if (isNum(alpha[sel])) top = Math.min(top, py(alpha[sel]));
      if (mean && isNum(mean[sel])) top = Math.min(top, py(mean[sel]) - 2);
      parts.push(`<path class="sel-mark" d="M${f1(px(sel))} ${f1(top - 3)}l-4.5 -7h9z"/>`);
    }
    return { svg: `${svgOpen(W, H)}${parts.join("")}</svg>`, geom: { W, H, i0, i1, px, slot, m, scale } };
  }

  // Net alpha under a line chart, as bars from zero on that chart's own months and margins, so the gap
  // between its two lines reads plainly as ahead or behind. Toned by the word steps for `kind`.
  function alphaStrip({ alpha, i0, i1, px, m, W, H = 90, kind = "period", prov = null }) {
    const s = { l: m.l, r: m.r, t: 20, b: 4 };
    let lo = 0, hi = 0;
    for (let j = i0; j <= i1; j++) if (isNum(alpha[j])) { lo = Math.min(lo, alpha[j]); hi = Math.max(hi, alpha[j]); }
    const scale = C.niceScale(lo, hi, 3);
    const py = (v) => s.t + ((scale.max - v) / (scale.max - scale.min)) * (H - s.t - s.b);
    const bw = Math.max(1, Math.min(8, ((W - s.l - s.r) / Math.max(1, i1 - i0)) * 0.8));
    const y0 = py(0);
    const parts = [`<text class="strip-label" x="${s.l}" y="11">Net alpha, pp</text>`, yAxis(scale, py, s, lo, hi)];
    for (let j = i0; j <= i1; j++) {
      const v = alpha[j];
      if (!isNum(v)) continue;
      const tone = C.TONE[C.category(v, kind).key] || "even";
      const h = Math.max(1, Math.abs(py(v) - y0));
      parts.push(`<rect class="bar bar-${tone}" x="${f1(px(j) - bw / 2)}" y="${f1(v < 0 ? y0 : y0 - h)}" width="${f1(bw)}" height="${f1(h)}"/>`);
      if (prov && prov(j)) parts.push(hatch(px(j) - bw / 2, v < 0 ? y0 : y0 - h, bw, h));
    }
    parts.push(`<line class="zero" x1="${s.l}" x2="${W - s.r}" y1="${f1(y0)}" y2="${f1(y0)}"/>`,
      `<g class="cross" style="display:none"><line class="crosshair" x1="0" x2="0" y1="${s.t - 4}" y2="${H - s.b}"/></g>`);
    return { svg: `${svgOpen(W, H)}${parts.join("")}</svg>`, geom: { W, H, py, m: s, scale } };
  }

  // The financial year as twelve slots, July to June: each month's return in ink beside its benchmark in
  // grey. Months not yet reported stay empty, so the year keeps its shape as it fills in. Slots for which
  // `prov(k)` is true are provisional, and their bars are hatched.
  function pairedBars({ r, b, start, W, H, sel = -1, prov = null }) {
    const m = { l: 40, r: 8, t: 14, b: 26 };
    let lo = 0, hi = 0;
    for (const v of [...r, ...b]) if (isNum(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const scale = C.niceScale(lo, hi, 4);
    const slot = (W - m.l - m.r) / 12;
    const px = (k) => m.l + (k + 0.5) * slot;
    const py = (v) => m.t + ((scale.max - v) / (scale.max - scale.min)) * (H - m.t - m.b);
    const bw = Math.max(2, Math.min(14, slot * 0.34));
    const y0 = py(0);
    const first = Number(start.slice(5, 7)) - 1;
    const names = Array.from({ length: 12 }, (_, k) => {
      const month = C.monthName(C.addMonths(start, k));
      return { j: k, text: slot >= 34 ? month : INITIAL[(first + k) % 12] };
    });
    const parts = [yAxis(scale, py, m, lo, hi), xAxis(W, H, m, names, px),
      `<rect class="slot-hover" x="0" y="${m.t - 4}" width="${f1(slot)}" height="${f1(H - m.b - m.t + 8)}" style="display:none"/>`];
    const bar = (cls, v, x, p) => {
      const h = Math.max(1, Math.abs(py(v) - y0));
      const y = v < 0 ? y0 : y0 - h;
      return `<rect class="${cls}" x="${f1(x)}" y="${f1(y)}" width="${f1(bw)}" height="${f1(h)}"/>${p ? hatch(x, y, bw, h) : ""}`;
    };
    for (let k = 0; k < 12; k++) {
      const cur = k === sel ? " is-current" : "";
      const p = !!(prov && prov(k));
      if (isNum(r[k])) parts.push(bar(`bar-return${cur}`, r[k], px(k) - bw - 0.75, p));
      if (isNum(b[k])) parts.push(bar(`bar-benchmark${cur}`, b[k], px(k) + 0.75, p));
      if (!isNum(r[k]) && !isNum(b[k])) parts.push(`<line class="slot-empty" x1="${f1(px(k) - bw)}" x2="${f1(px(k) + bw)}" y1="${f1(y0)}" y2="${f1(y0)}"/>`);
    }
    parts.push(`<line class="zero" x1="${m.l}" x2="${W - m.r}" y1="${f1(y0)}" y2="${f1(y0)}"/>`);
    return { svg: `${svgOpen(W, H)}${parts.join("")}</svg>`, geom: { W, H, i0: 0, i1: 11, px, slot, m, scale } };
  }

  // One row of the attribution waterfall, on the scale every row shares: a bar from where the running total
  // stood to where this item takes it, with a hairline back to where it picked up. Net alpha runs from zero.
  // A window that takes in a provisional month hatches its bars, as the monthly record does.
  function waterfallBar(row, scale, W, H = 20, prov = false) {
    const px = (v) => 6 + ((v - scale.min) / (scale.max - scale.min)) * (W - 12);
    const v = C.fixed(row.end - row.start, 2);
    const tone = v > 0 ? "ahead" : v < 0 ? "behind" : "even";
    const x0 = px(Math.min(row.start, row.end));
    const w = Math.max(1, px(Math.max(row.start, row.end)) - x0);
    const parts = [`<line class="zero" x1="${f1(px(0))}" x2="${f1(px(0))}" y1="0" y2="${H}"/>`];
    if (row.kind !== "total") parts.push(`<line class="wf-link" x1="${f1(px(row.start))}" x2="${f1(px(row.start))}" y1="1" y2="${H - 1}"/>`);
    parts.push(`<rect class="wf wf-${tone}${row.kind === "total" ? " wf-total" : ""}" x="${f1(x0)}" y="4" width="${f1(w)}" height="${H - 8}"/>`);
    if (prov) parts.push(hatch(x0, 4, w, H - 8));
    return `${svgOpen(W, H)}${parts.join("")}</svg>`;
  }

  // A figure for one table row as a bar from zero, on the scale every row shares, with a hairline at zero:
  // a class's tilt from SAA in its family's colour, or its excess return toned ahead or behind.
  function classBar({ v, scale, cls, W, H = 20, total = false }) {
    if (!isNum(v) || !scale) return "";
    const px = (x) => 6 + ((x - scale.min) / (scale.max - scale.min)) * (W - 12);
    const x0 = px(Math.min(0, v));
    const w = Math.max(1, px(Math.max(0, v)) - x0);
    return `${svgOpen(W, H)}<line class="zero" x1="${f1(px(0))}" x2="${f1(px(0))}" y1="0" y2="${H}"/>`
      + `<rect class="${cls}${total ? " wf-total" : ""}" x="${f1(x0)}" y="4" width="${f1(w)}" height="${H - 8}"/></svg>`;
  }

  /* ---------- Risk ---------- */

  // Hatches the stretch of a line chart from `zone[0]` to `zone[1]` that ends in provisional figures.
  function zoneRect(zone, i0, to, px, m, H) {
    if (!zone) return "";
    const z0 = Math.max(i0, zone[0]);
    const z1 = Math.min(to, zone[1]);
    return z1 > z0 ? `<rect class="prov-zone" x="${f1(px(z0))}" y="${m.t - 4}" width="${f1(px(z1) - px(z0))}" height="${f1(H - m.b - m.t + 4)}"/>` : "";
  }

  // The cross that marks the month pointed to, with a dot for each series: dot k takes the class `dots[k]`.
  const crossOf = (m, H, dots) => `<g class="cross" style="display:none"><line class="crosshair" x1="0" x2="0" y1="${m.t - 4}" y2="${H - m.b}"/>`
    + `${dots.map((cls, k) => `<circle class="${cls}" data-k="${k}" r="3"/>`).join("")}</g>`;

  // Several lines on one scale, such as tracking error over three rolling windows. `series` are { v, cls, label, dot }:
  // each line's class, its name, written just past its last point, and the class of its dot on the cross. The right
  // margin widens to fit the names, which move apart where they would touch.
  function lines({ series, i0, i1, W, H, scale, ticks, half = guessHalf, zone = null }) {
    const ends = [];
    series.forEach((s, n) => {
      let k = i1;
      while (k >= i0 && !isNum(s.v[k])) k--;
      if (k >= i0 && s.label) ends.push({ s, n, k });
    });
    const room = ends.length ? Math.max(...ends.map((e) => half(e.s.label) * 2)) + 8 : 0;
    const m = { l: M.l, r: M.r + room, t: M.t, b: M.b };
    const px = (j) => m.l + ((j - i0) / Math.max(1, i1 - i0)) * (W - m.l - m.r);
    const py = (v) => m.t + ((scale.max - v) / (scale.max - scale.min)) * (H - m.t - m.b);
    let lo = Infinity, hi = -Infinity;
    for (const s of series) for (let j = i0; j <= i1; j++) if (isNum(s.v[j])) { lo = Math.min(lo, s.v[j]); hi = Math.max(hi, s.v[j]); }
    const any = lo <= hi;
    const unnamed = new Set();
    const zoned = zoneRect(zone, i0, i1, px, m, H);
    if (zoned) unnamed.add("provisional");
    const parts = [zoned, yAxis(scale, py, m, any ? lo : null, any ? hi : null), xAxis(W, H, m, ticks, px), zeroLine(scale, py, m.l, W - m.r)];
    for (const s of series) {
      const d = linePath(s.v, i0, i1, px, py);
      if (d) parts.push(`<path class="${s.cls}" d="${d}"/>`);
    }
    const GAP = 12;
    const placed = ends.map((e) => ({ ...e, y: py(e.s.v[e.k]) })).sort((a, b) => a.y - b.y);
    for (let n = 1; n < placed.length; n++) placed[n].y = Math.max(placed[n].y, placed[n - 1].y + GAP);
    for (let n = placed.length - 1; n >= 0; n--) {
      placed[n].y = Math.min(placed[n].y, n === placed.length - 1 ? H - m.b : placed[n + 1].y - GAP);
    }
    for (const e of placed) {
      parts.push(`<text class="end-label ${e.s.labelCls || ""}" x="${f1(px(e.k) + 6)}" y="${f1(e.y)}" dy="0.32em">${e.s.label}</text>`);
    }
    parts.push(crossOf(m, H, series.map((s) => s.dot || "dot-return")));
    return { svg: `${svgOpen(W, H)}${parts.join("")}</svg>`, geom: { W, H, i0, i1, px, py, m, scale }, unnamed };
  }

  // The area between a line and zero, closed back along zero, in pieces that break where figures are missing.
  function areaPath(values, from, to, px, py) {
    let d = "";
    let piece = [];
    const flush = () => {
      if (piece.length > 1) {
        const y0 = f1(py(0));
        d += `M${f1(px(piece[0]))} ${y0}${piece.map((j) => `L${f1(px(j))} ${f1(py(values[j]))}`).join("")}L${f1(px(piece[piece.length - 1]))} ${y0}Z`;
      }
      piece = [];
    };
    for (let j = from; j <= to; j++) {
      if (isNum(values[j])) piece.push(j);
      else flush();
    }
    flush();
    return d;
  }

  // Falls below the highest point so far, in per cent, hanging from a zero line at the top. `series` are
  // { v, cls, area, dot }, drawn in order; `area`, when given, fills between the line and zero. The first series'
  // deepest fall is named with its figure beside the point.
  function underwater({ series, i0, i1, W, H, ticks, zone = null }) {
    const m = M;
    let lo = 0;
    for (const s of series) for (let j = i0; j <= i1; j++) if (isNum(s.v[j])) lo = Math.min(lo, s.v[j]);
    const scale = C.niceScale(Math.min(lo, -0.5), 0, 4);
    const px = (j) => m.l + ((j - i0) / Math.max(1, i1 - i0)) * (W - m.l - m.r);
    const py = (v) => m.t + ((scale.max - v) / (scale.max - scale.min)) * (H - m.t - m.b);
    const unnamed = new Set();
    const zoned = zoneRect(zone, i0, i1, px, m, H);
    if (zoned) unnamed.add("provisional");
    const parts = [zoned, yAxis(scale, py, m, lo, 0), xAxis(W, H, m, ticks, px)];
    for (const s of series) if (s.area) parts.push(`<path class="${s.area}" d="${areaPath(s.v, i0, i1, px, py)}"/>`);
    parts.push(`<line class="zero" x1="${m.l}" x2="${W - m.r}" y1="${f1(py(0))}" y2="${f1(py(0))}"/>`);
    for (const s of series) {
      const d = linePath(s.v, i0, i1, px, py);
      if (d) parts.push(`<path class="${s.cls}" d="${d}"/>`);
    }
    const first = series[0];
    let deep = null;
    if (first) for (let j = i0; j <= i1; j++) if (isNum(first.v[j]) && first.v[j] < 0 && (deep === null || first.v[j] < first.v[deep])) deep = j;
    if (deep !== null) {
      const x = px(deep);
      const right = x < m.l + (W - m.l - m.r) * 0.7;
      parts.push(`<circle class="dd-deepest" cx="${f1(x)}" cy="${f1(py(first.v[deep]))}" r="2.5"/>`
        + `<text class="label-dd" x="${f1(x + (right ? 7 : -7))}" y="${f1(py(first.v[deep]))}" dy="0.32em" text-anchor="${right ? "start" : "end"}">`
        + `${fmt(first.v[deep], 1)}%</text>`);
    }
    parts.push(crossOf(m, H, series.map((s) => s.dot || "dot-return")));
    return { svg: `${svgOpen(W, H)}${parts.join("")}</svg>`, geom: { W, H, i0, i1, px, py, m, scale }, unnamed, deepest: deep };
  }

  // Correlations between pairs of series as a staircase of dots: a row for each series from the second, a column
  // for each to the last but one. A dot's area is the size of the correlation; positive ones are filled and negative
  // ones are rings, and a pair without a figure shows a short dash. Names run down the left and slant along the foot.
  // The geometry lists each cell, so the page can find the pair under the pointer.
  function dotMatrix({ labels, rho, W, half = guessHalf }) {
    const n = labels.length;
    const longest = n ? Math.max(...labels.map((t) => half(t) * 2)) : 0;
    const left = Math.ceil(longest) + 10;
    const size = Math.max(14, Math.min(40, (W - left - 4) / Math.max(1, n - 1)));
    const top = 4;
    const base = top + size * Math.max(0, n - 1) + 8;
    const H = Math.ceil(base + longest * Math.SQRT1_2 + 6);
    const cx = (q) => left + (q + 0.5) * size;
    const cy = (p) => top + (p - 0.5) * size;
    const parts = [`<rect class="m-hover" width="${f1(size)}" height="${f1(size)}" style="display:none"/>`];
    for (let p = 1; p < n; p++) {
      parts.push(`<text class="m-label" data-p="${p}" x="${left - 8}" y="${f1(cy(p))}" dy="0.32em" text-anchor="end">${C.esc(labels[p])}</text>`);
    }
    for (let q = 0; q < n - 1; q++) {
      const x = f1(cx(q));
      parts.push(`<text class="m-label" data-q="${q}" x="${x}" y="${f1(base)}" dy="0.32em" text-anchor="end" transform="rotate(-45 ${x} ${f1(base)})">${C.esc(labels[q])}</text>`);
    }
    const cells = [];
    for (let p = 1; p < n; p++) {
      for (let q = 0; q < p; q++) {
        const x = cx(q);
        const y = cy(p);
        cells.push({ p, q, x, y });
        const v = rho[p] ? rho[p][q] : null;
        if (!isNum(v)) {
          parts.push(`<line class="m-none" x1="${f1(x - 3)}" x2="${f1(x + 3)}" y1="${f1(y)}" y2="${f1(y)}"/>`);
          continue;
        }
        const r = Math.max(0.8, Math.sqrt(Math.abs(v)) * (size / 2 - 2));
        parts.push(`<circle class="${v >= 0 ? "m-pos" : "m-neg"}" cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}"/>`);
      }
    }
    return { svg: `${svgOpen(W, H)}${parts.join("")}</svg>`, geom: { W, H, size, left, top, n, cells } };
  }

  // Points on two scales, such as each asset class's net alpha against its tracking error, with rays from the origin
  // at the slopes given (information ratios), named at their ends. `points` are { x, y, label, cls }; each is named
  // beside its dot where the name fits clear of the others, and the geometry gives each dot's position. A point with
  // edgeX or edgeY of 1 or -1 is off the scale that way: the scale is drawn to fit its x and y, and the dot sits on the edge.
  // A point's `se` draws a whisker one standard error either side of its y. `diagonal`, if given, draws the line where y
  // equals x, named with it, as where alpha before fees just pays the fee. `zones` name regions of the plot, such as
  // where a fee is rich or fair for the risk: each { text, corner } is set in its corner ("tl" or "br") where it keeps
  // clear of the dots, or left out.
  function scatter({ points, W, H, rays = [], half = guessHalf, xTitle = "", yTitle = "", diagonal = "", zones = [] }) {
    const m = { l: 44, r: 14, t: 22, b: 40 };
    const whisker = (p) => (isNum(p.se) && p.se > 0 && !p.edgeY ? p.se : 0);
    let xHi = 0, yLo = 0, yHi = 0;
    for (const p of points) {
      xHi = Math.max(xHi, p.x);
      yLo = Math.min(yLo, p.y - whisker(p));
      yHi = Math.max(yHi, p.y + whisker(p));
    }
    const sx = C.niceScale(0, xHi || 1, 5);
    const sy = C.niceScale(yLo, yHi, 5);
    const vx = (p) => (p.edgeX > 0 ? sx.max : p.edgeX < 0 ? sx.min : p.x);
    const vy = (p) => (p.edgeY > 0 ? sy.max : p.edgeY < 0 ? sy.min : p.y);
    const ys = points.map(vy);
    const px = (v) => m.l + ((v - sx.min) / (sx.max - sx.min)) * (W - m.l - m.r);
    const py = (v) => m.t + ((sy.max - v) / (sy.max - sy.min)) * (H - m.t - m.b);
    const xdp = tickDp(sx);
    const parts = [yAxis(sy, py, m, Math.min(0, ...ys), Math.max(0, ...ys)), xAxis(W, H, m, sx.ticks.map((t) => ({ j: t, text: fmt(t, xdp) })), px),
      zeroLine(sy, py, m.l, W - m.r)];
    // A ray is a slope, named as an information ratio, or { s, label } to name it otherwise. Its name sits inside the
    // plot at its end: to the left on the ray's outer side, else to the right, else to the left on its inner side,
    // whichever first keeps clear of the dots; the dots' names keep clear of it.
    const at = points.map((p) => ({ x: px(vx(p)), y: py(vy(p)) }));
    const held = [];
    const dotBoxes = at.map((d) => [d.x - 5, d.y - 5, d.x + 5, d.y + 5]);
    const free = (b) => b[0] >= m.l && b[2] <= W - 2 && b[1] >= 2 && b[3] <= H - m.b
      && dotBoxes.concat(held).every((o) => b[2] <= o[0] || b[0] >= o[2] || b[3] <= o[1] || b[1] >= o[3]);
    for (const ray of rays) {
      const s = typeof ray === "number" ? ray : ray.s;
      const text = typeof ray === "number" ? `IR ${fmt(s, 1)}` : C.esc(ray.label);
      const yEnd = s > 0 ? sy.max : sy.min;
      const xEnd = Math.min(sx.max, yEnd / s);
      if (xEnd <= sx.min) continue;
      const x = px(xEnd);
      const y = py(xEnd * s);
      const outer = y + (s > 0 ? 11 : -5);
      const inner = y + (s > 0 ? -5 : 11);
      const w = half(text) * 2;
      const tries = [{ x0: x - 3 - w, ty: outer, left: true }, { x0: x + 4, ty: outer, left: false }, { x0: x - 3 - w, ty: inner, left: true }];
      const spot = tries.find((t) => free([t.x0, t.ty - 9, t.x0 + w, t.ty + 3])) || (x - 3 - w >= m.l + 4 ? tries[0] : tries[1]);
      parts.push(`<line class="ray" x1="${f1(px(0))}" y1="${f1(py(0))}" x2="${f1(x)}" y2="${f1(y)}"/>`
        + `<text class="label-ray" x="${f1(spot.left ? x - 3 : x + 4)}" y="${f1(spot.ty)}" text-anchor="${spot.left ? "end" : "start"}">${text}</text>`);
      held.push([spot.x0, spot.ty - 9, spot.x0 + w, spot.ty + 3]);
    }
    if (diagonal) {
      const lo = Math.max(sx.min, sy.min);
      const hi = Math.min(sx.max, sy.max);
      if (hi > lo) {
        const x = px(hi) - 3;
        const y = py(hi) + 11;
        const w = half(diagonal) * 2;
        parts.push(`<line class="ray" x1="${f1(px(lo))}" y1="${f1(py(lo))}" x2="${f1(px(hi))}" y2="${f1(py(hi))}"/>`
          + `<text class="label-ray" x="${f1(x)}" y="${f1(y)}" text-anchor="end">${C.esc(diagonal)}</text>`);
        held.push([x - w, y - 9, x, y + 3]);
      }
    }
    if (xTitle) parts.push(`<text class="axis-title" x="${W - m.r}" y="${H - 3}" text-anchor="end">${xTitle}</text>`);
    if (yTitle) parts.push(`<text class="axis-title" x="${m.l - 9}" y="${m.t - 10}">${yTitle}</text>`);
    // A corner's name tries the corner itself, then steps in from it, and is left out where the dots fill it.
    for (const z of zones) {
      const text = C.esc(z.text);
      const w = half(z.text) * 2;
      const top = z.corner === "tl";
      const steps = [0, 14, 28];
      const spot = steps
        .map((d) => (top ? { x0: m.l + 6, ty: m.t + 10 + d } : { x0: W - m.r - 4 - w, ty: H - m.b - 6 - d }))
        .find((t) => free([t.x0, t.ty - 9, t.x0 + w, t.ty + 3]));
      if (!spot) continue;
      parts.push(`<text class="label-zone" x="${f1(spot.x0)}" y="${f1(spot.ty)}">${text}</text>`);
      held.push([spot.x0, spot.ty - 9, spot.x0 + w, spot.ty + 3]);
    }
    points.forEach((p, k) => {
      const s = whisker(p);
      if (!s) return;
      const x = at[k].x;
      const top = f1(py(p.y + s));
      const foot = f1(py(p.y - s));
      parts.push(`<path class="whisker" d="M${f1(x)} ${top}V${foot}M${f1(x - 3)} ${top}h6M${f1(x - 3)} ${foot}h6"/>`);
    });
    points.forEach((p, k) => {
      parts.push(`<circle class="pt ${p.cls || ""}" cx="${f1(at[k].x)}" cy="${f1(at[k].y)}" r="4.5"/>`);
    });
    nameDots(parts, points, at, held, half, W, H, m);
    parts.push('<circle class="spot-ring" r="8" style="display:none"/>');
    return { svg: `${svgOpen(W, H)}${parts.join("")}</svg>`, geom: { W, H, m, px, py, at } };
  }

  // Names each dot beside it where the name fits inside the plot clear of every dot, of the names already placed and
  // of the boxes in `held`: level with it, or nudged a little up or down, then above or below it, then diagonally, as
  // a dot pinned to an edge or hemmed in by others and the lines may need.
  function nameDots(parts, points, at, held, half, W, H, m) {
    const boxes = at.map((d) => [d.x - 5, d.y - 5, d.x + 5, d.y + 5]).concat(held);
    const clear = (b) => b[0] >= m.l && b[2] <= W - 2 && b[1] >= 2 && b[3] <= H - m.b
      && boxes.every((o) => b[2] <= o[0] || b[0] >= o[2] || b[3] <= o[1] || b[1] >= o[3]);
    points.forEach((p, k) => {
      if (!p.label) return;
      const w = half(p.label) * 2;
      const { x, y } = at[k];
      const tries = [[x + 8, y - 6], [x - 8 - w, y - 6]];
      for (const d of [4, -4]) tries.push([x + 8, y - 6 + d], [x - 8 - w, y - 6 + d]);
      tries.push([x - w / 2, y - 19], [x - w / 2, y + 7]);
      tries.push([x - 8 - w, y - 17], [x + 8, y - 17], [x - 8 - w, y + 5], [x + 8, y + 5]);
      for (const [bx, by] of tries) {
        const b = [bx, by, bx + w, by + 12];
        if (!clear(b)) continue;
        boxes.push(b);
        parts.push(`<text class="label-pt" x="${f1(bx)}" y="${f1(by + 9)}">${C.esc(p.label)}</text>`);
        return;
      }
    });
  }

  // Expected return against risk for mixes of asset classes. Each curve is drawn through its points as given, such as
  // a frontier (the most return for each level of risk) within one set of limits, and named at its upper end, clear
  // of every line; the points, such as today's mix and the suggested one, are named as in scatter, clear of the curves
  // and the curves' names. Neither scale is held to zero. `curves` are { pts: [{ x, y }], cls, label }, a curve
  // without a label left unnamed; `points` are { x, y, label, cls }.
  function frontier({ curves = [], points = [], W, H, half = guessHalf, xTitle = "", yTitle = "" }) {
    const m = { l: 44, r: 14, t: 22, b: 40 };
    const ok = (p) => isNum(p.x) && isNum(p.y);
    const lines = curves.map((c) => ({ ...c, pts: (c.pts || []).filter(ok) })).filter((c) => c.pts.length > 1);
    const dots = points.filter(ok);
    const all = [...lines.flatMap((c) => c.pts), ...dots];
    if (!all.length) return { svg: "", geom: null };
    const room = (lo, hi) => {
      const d = hi - lo || Math.abs(hi) * 0.1 || 1;
      return [lo - d * 0.04, hi + d * 0.04];
    };
    const [xLo, xHi] = C.extent(all.map((p) => p.x));
    const [yLo, yHi] = C.extent(all.map((p) => p.y));
    const sx = C.niceScale(...room(xLo, xHi), 5);
    const sy = C.niceScale(...room(yLo, yHi), 5);
    const px = (v) => m.l + ((v - sx.min) / (sx.max - sx.min)) * (W - m.l - m.r);
    const py = (v) => m.t + ((sy.max - v) / (sy.max - sy.min)) * (H - m.t - m.b);
    const xdp = tickDp(sx);
    const parts = [yAxis(sy, py, m, yLo, yHi), xAxis(W, H, m, sx.ticks.map((t) => ({ j: t, text: fmt(t, xdp) })), px),
      zeroLine(sy, py, m.l, W - m.r)];
    const held = [];
    lines.forEach((c) => {
      parts.push(`<path class="${c.cls || "line-mid"}" d="M${c.pts.map((p) => `${f1(px(p.x))} ${f1(py(p.y))}`).join("L")}"/>`);
    });
    // Small boxes every few pixels along each curve, so the names keep clear of the lines.
    const traces = lines.map((c) => {
      const q = c.pts.map((p) => [px(p.x), py(p.y)]);
      const boxes = [];
      for (let k = 1; k < q.length; k++) {
        const [x0, y0] = q[k - 1];
        const [x1, y1] = q[k];
        const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 4));
        for (let j = 0; j <= n; j++) {
          const x = x0 + ((x1 - x0) * j) / n;
          const y = y0 + ((y1 - y0) * j) / n;
          boxes.push([x - 2, y - 2, x + 2, y + 2]);
        }
      }
      return boxes;
    });
    const trace = traces.flat();
    const hits = (b, o) => !(b[2] <= o[0] || b[0] >= o[2] || b[3] <= o[1] || b[1] >= o[3]);
    // Each curve is named over its upper end, above the curve's highest point under the name, so a curve that turns
    // down at its end is not struck through; else just below that end, if that is clear of the lines and the plot's
    // edges.
    lines.forEach((c, i) => {
      if (!c.label) return;
      const end = c.pts[c.pts.length - 1];
      const w = half(c.label) * 2;
      const x = px(end.x);
      const y = py(end.y);
      const under = traces[i].filter((o) => o[2] > x - w && o[0] < x).map((o) => o[1]);
      const top = Math.min(y - 2, ...under);
      const tries = [[x - w, top - 15], [x - w - 8, y + 6], [x - w - 8, y - 6]];
      for (const [bx, by] of tries) {
        const b = [bx, by, bx + w, by + 12];
        if (b[0] < m.l || b[1] < 2 || b[3] > H - m.b) continue;
        if (held.some((o) => hits(b, o)) || trace.some((o) => hits(b, o))) continue;
        held.push(b);
        parts.push(`<text class="label-ray" x="${f1(bx)}" y="${f1(by + 9)}">${C.esc(c.label)}</text>`);
        return;
      }
    });
    if (xTitle) parts.push(`<text class="axis-title" x="${W - m.r}" y="${H - 3}" text-anchor="end">${xTitle}</text>`);
    if (yTitle) parts.push(`<text class="axis-title" x="${m.l - 9}" y="${m.t - 10}">${yTitle}</text>`);
    const at = dots.map((p) => ({ x: px(p.x), y: py(p.y) }));
    dots.forEach((p, k) => {
      parts.push(`<circle class="pt ${p.cls || ""}" cx="${f1(at[k].x)}" cy="${f1(at[k].y)}" r="4.5"/>`);
    });
    nameDots(parts, dots, at, held.concat(trace), half, W, H, m);
    parts.push('<circle class="spot-ring" r="8" style="display:none"/>');
    return { svg: `${svgOpen(W, H)}${parts.join("")}</svg>`, geom: { W, H, m, px, py, at } };
  }

  // A source's tracking error on the scale every row shares: a hollow bar for its own tracking error scaled by its
  // weight, and inside it a solid bar for what it adds to the total's. A solid bar left of zero takes some off. A bar
  // beyond the scale stops at its end with a break across it.
  function teBar({ scaled, contribution, scale, cls, W, H = 20, total = false }) {
    if (!scale) return "";
    const px = (x) => 6 + ((x - scale.min) / (scale.max - scale.min)) * (W - 12);
    const cut = (x) => Math.min(scale.max, Math.max(scale.min, x));
    const over = (x) => isNum(x) && x > scale.max + 1e-9;
    const under = (x) => isNum(x) && x < scale.min - 1e-9;
    const parts = [`<line class="zero" x1="${f1(px(0))}" x2="${f1(px(0))}" y1="0" y2="${H}"/>`];
    if (isNum(scaled) && scaled > 0) {
      parts.push(`<rect class="te-scaled ${cls}" x="${f1(px(0))}" y="3.5" width="${f1(Math.max(1, px(cut(scaled)) - px(0)))}" height="${H - 7}"/>`);
    }
    if (isNum(contribution)) {
      const x0 = px(cut(Math.min(0, contribution)));
      const w = Math.max(1, px(cut(Math.max(0, contribution))) - x0);
      parts.push(`<rect class="te-part ${cls}${total ? " te-total" : ""}" x="${f1(x0)}" y="7" width="${f1(w)}" height="${H - 14}"/>`);
    }
    const brk = (a) => `<path class="bar-break" d="M${f1(a)} ${H - 1}L${f1(a + 4)} 1M${f1(a + 3)} ${H - 1}L${f1(a + 7)} 1"/>`;
    if (over(scaled) || over(contribution)) parts.push(brk(px(scale.max) - 10));
    if (under(contribution)) parts.push(brk(px(scale.min) + 3));
    return `${svgOpen(W, H)}${parts.join("")}</svg>`;
  }

  /* ---------- Overview ---------- */

  // A small line with no axes, for a front-page tile. `series` are { v, cls, dot } over months i0 to i1, each with a
  // dot at its last point where `dot` is set. `band` shades one series: against zero in two tones, ahead and behind,
  // or, given `against` and `cls`, the wedge between it and another series in one colour. `ref` is a dashed level,
  // such as a target, and `refs` any more levels as { v, cls } (a limit and the share of it that calls for a look, say).
  // `zero` keeps zero in view, with a hairline where it falls. `zone` hatches the provisional stretch.
  function spark({ series, i0, i1, W, H, ref = null, refCls = "spark-ref", refs = [], zero = true, band = null, zone = null }) {
    const m = { l: 2, r: 5, t: 4, b: 4 };
    let lo = zero ? 0 : Infinity;
    let hi = zero ? 0 : -Infinity;
    const take = (v) => {
      if (isNum(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    };
    series.forEach((s) => { for (let j = i0; j <= i1; j++) take(s.v[j]); });
    take(ref);
    refs.forEach((r) => take(r.v));
    if (!(hi >= lo) || i1 <= i0) return "";
    if (hi - lo < 1e-9) { lo -= 0.5; hi += 0.5; }
    const room = (hi - lo) * 0.06;
    lo -= room;
    hi += room;
    const px = (j) => m.l + ((j - i0) / (i1 - i0)) * (W - m.l - m.r);
    const py = (v) => m.t + ((hi - v) / (hi - lo)) * (H - m.t - m.b);
    const parts = [zoneRect(zone, i0, i1, px, { t: 4, b: 0 }, H)];
    if (band && band.v) {
      if (band.against) {
        const pts = [];
        for (let j = i0; j <= i1; j++) if (isNum(band.v[j]) && isNum(band.against[j])) pts.push(j);
        if (pts.length > 1) {
          const top = pts.map((j) => `${f1(px(j))} ${f1(py(band.v[j]))}`);
          const bottom = pts.slice().reverse().map((j) => `${f1(px(j))} ${f1(py(band.against[j]))}`);
          parts.push(`<path class="${band.cls || "spark-wedge"}" d="M${top.concat(bottom).join("L")}Z"/>`);
        }
      } else {
        parts.push(bandPaths(band.v, band.v.map(() => 0), i0, i1, px, py));
      }
    }
    if (lo < 0 && hi > 0) parts.push(`<line class="zero" x1="${m.l}" x2="${W - m.r}" y1="${f1(py(0))}" y2="${f1(py(0))}"/>`);
    if (isNum(ref)) parts.push(`<line class="${refCls}" x1="${m.l}" x2="${W - m.r}" y1="${f1(py(ref))}" y2="${f1(py(ref))}"/>`);
    refs.forEach((r) => {
      if (isNum(r.v)) parts.push(`<line class="${r.cls || refCls}" x1="${m.l}" x2="${W - m.r}" y1="${f1(py(r.v))}" y2="${f1(py(r.v))}"/>`);
    });
    series.forEach((s) => {
      const d = linePath(s.v, i0, i1, px, py);
      if (d) parts.push(`<path class="spark-line ${s.cls || ""}" d="${d}"/>`);
    });
    series.forEach((s) => {
      if (!s.dot) return;
      let j = i1;
      while (j >= i0 && !isNum(s.v[j])) j--;
      if (j >= i0) parts.push(`<circle class="spark-dot ${s.cls || ""}" cx="${f1(px(j))}" cy="${f1(py(s.v[j]))}" r="2.6"/>`);
    });
    return `${svgOpen(W, H)}${parts.join("")}</svg>`;
  }

  // One period's net alpha as a bullet on the scale every row shares: a bar from zero, toned by the word the period
  // takes, over a pale track, with the target as an upright tick where there is one. A provisional figure is hatched.
  function bulletBar({ v, scale, W, H = 20, target = null, prov = false, kind = "period" }) {
    if (!scale) return "";
    const px = (x) => 6 + ((Math.max(scale.min, Math.min(scale.max, x)) - scale.min) / (scale.max - scale.min)) * (W - 12);
    const y = H / 2 - 4;
    const parts = [`<rect class="bullet-track" x="6" y="${f1(y)}" width="${f1(W - 12)}" height="8"/>`];
    if (isNum(v)) {
      const cat = C.category(v, kind);
      const tone = (cat && C.TONE[cat.key]) || "even";
      const x0 = px(Math.min(0, v));
      const w = Math.max(1.5, px(Math.max(0, v)) - x0);
      parts.push(`<rect class="bullet bullet-${tone}" x="${f1(x0)}" y="${f1(y)}" width="${f1(w)}" height="8"/>`);
      if (prov) parts.push(hatch(x0, y, w, 8));
    }
    parts.push(`<line class="zero" x1="${f1(px(0))}" x2="${f1(px(0))}" y1="2" y2="${H - 2}"/>`);
    if (isNum(target)) parts.push(`<line class="bullet-target" x1="${f1(px(target))}" x2="${f1(px(target))}" y1="1" y2="${H - 1}"/>`);
    return `${svgOpen(W, H)}${parts.join("")}</svg>`;
  }

  // Where an asset class's weight sits in its IRMP range, on a scale of its own padded around the range: the range as
  // a band, the SAA as an upright tick, the weight as a dot (ringed when near an edge, a triangle outside the range),
  // and an arrow to the weight the suggested asset mix would move it to.
  function rangeGlyph({ lo, hi, saa = null, w, to = null, W, H = 20, status = "inside" }) {
    const vals = [lo, hi, saa, w, to].filter(isNum);
    if (!vals.length) return "";
    const ranged = isNum(lo) && isNum(hi);
    const pad = Math.max((ranged ? hi - lo : Math.max(...vals) - Math.min(...vals)) * 0.25, 1);
    const a = Math.min(...vals) - pad;
    const b = Math.max(...vals) + pad;
    const px = (x) => 6 + ((x - a) / (b - a)) * (W - 12);
    const y = H / 2;
    const parts = [`<line class="rg-track" x1="6" x2="${W - 6}" y1="${f1(y)}" y2="${f1(y)}"/>`];
    if (ranged) parts.push(`<rect class="rg-band" x="${f1(px(lo))}" y="${f1(y - 4)}" width="${f1(Math.max(1, px(hi) - px(lo)))}" height="8" rx="1"/>`);
    if (isNum(saa)) parts.push(`<line class="rg-saa" x1="${f1(px(saa))}" x2="${f1(px(saa))}" y1="${f1(y - 7)}" y2="${f1(y + 7)}"/>`);
    if (isNum(w) && isNum(to) && Math.abs(to - w) >= 0.05) {
      const dir = to > w ? 1 : -1;
      const x1 = px(to);
      parts.push(`<line class="rg-move" x1="${f1(px(w))}" x2="${f1(x1 - dir * 4)}" y1="${f1(y)}" y2="${f1(y)}"/>`
        + `<path class="rg-head" d="M${f1(x1)} ${f1(y)}l${-dir * 5} -3.5v7z"/>`);
    }
    if (isNum(w)) {
      const x = px(w);
      if (status === "outside") parts.push(`<path class="rg-dot rg-out" d="M${f1(x)} ${f1(y - 5)}l5 9h-10z"/>`);
      else {
        if (status === "near") parts.push(`<circle class="rg-ring" cx="${f1(x)}" cy="${f1(y)}" r="6.5"/>`);
        parts.push(`<circle class="rg-dot${status === "near" ? " rg-near" : ""}" cx="${f1(x)}" cy="${f1(y)}" r="4"/>`);
      }
    }
    return `${svgOpen(W, H)}${parts.join("")}</svg>`;
  }

  // A decision's dollars a year on the scale the decisions share: a line from the low case to the high, capped at both
  // ends, with the middle case as a dot.
  function rangeBar({ low, mid, high, scale, W, H = 16 }) {
    if (!scale || !isNum(mid)) return "";
    const px = (x) => 5 + ((Math.max(scale.min, Math.min(scale.max, x)) - scale.min) / (scale.max - scale.min)) * (W - 10);
    const y = H / 2;
    const parts = [`<line class="rb-track" x1="5" x2="${W - 5}" y1="${f1(y)}" y2="${f1(y)}"/>`];
    if (scale.min < 0 && scale.max > 0) parts.push(`<line class="rb-zero" x1="${f1(px(0))}" x2="${f1(px(0))}" y1="${f1(y - 5)}" y2="${f1(y + 5)}"/>`);
    if (isNum(low) && isNum(high)) {
      const x0 = px(Math.min(low, high));
      const x1 = px(Math.max(low, high));
      parts.push(`<line class="rb-range" x1="${f1(x0)}" x2="${f1(x1)}" y1="${f1(y)}" y2="${f1(y)}"/>`
        + `<line class="rb-cap" x1="${f1(x0)}" x2="${f1(x0)}" y1="${f1(y - 3.5)}" y2="${f1(y + 3.5)}"/>`
        + `<line class="rb-cap" x1="${f1(x1)}" x2="${f1(x1)}" y1="${f1(y - 3.5)}" y2="${f1(y + 3.5)}"/>`);
    }
    parts.push(`<circle class="rb-mid" cx="${f1(px(mid))}" cy="${f1(y)}" r="3.6"/>`);
    return `${svgOpen(W, H)}${parts.join("")}</svg>`;
  }

  return {
    M, INITIAL, guessHalf, linePath, bandPaths, yearTicks, tickDp, labelSpot, bandSpot, lineBand, alphaBars,
    alphaStrip, pairedBars, waterfallBar, classBar, lines, areaPath, underwater, dotMatrix, scatter, frontier, teBar,
    spark, bulletBar, rangeGlyph, rangeBar,
  };
});
