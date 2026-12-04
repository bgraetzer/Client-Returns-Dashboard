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
  function waterfallBar(row, scale, W, H = 20) {
    const px = (v) => 6 + ((v - scale.min) / (scale.max - scale.min)) * (W - 12);
    const v = C.fixed(row.end - row.start, 2);
    const tone = v > 0 ? "ahead" : v < 0 ? "behind" : "even";
    const x0 = px(Math.min(row.start, row.end));
    const w = Math.max(1, px(Math.max(row.start, row.end)) - x0);
    const parts = [`<line class="zero" x1="${f1(px(0))}" x2="${f1(px(0))}" y1="0" y2="${H}"/>`];
    if (row.kind !== "total") parts.push(`<line class="wf-link" x1="${f1(px(row.start))}" x2="${f1(px(row.start))}" y1="1" y2="${H - 1}"/>`);
    parts.push(`<rect class="wf wf-${tone}${row.kind === "total" ? " wf-total" : ""}" x="${f1(x0)}" y="4" width="${f1(w)}" height="${H - 8}"/>`);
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

  return {
    M, INITIAL, guessHalf, linePath, bandPaths, yearTicks, tickDp, labelSpot, bandSpot, lineBand, alphaBars,
    alphaStrip, pairedBars, waterfallBar, classBar,
  };
});
