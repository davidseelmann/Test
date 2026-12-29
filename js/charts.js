// Custom responsive SVG visualizers for standardized z-scores & exercise distributions.
import { formatZ, formatZShort, normalPdf } from './stats.js?v=5';
import { formatPrimaryValue } from './tests/catalog.js?v=5';

function themeColors() {
  const s = typeof document !== 'undefined' ? getComputedStyle(document.documentElement) : null;
  const get = (k, fallback) => s?.getPropertyValue(k).trim() || fallback;
  return {
    ink: get('--ink-primary', '#23203A'),
    secondary: get('--ink-secondary', '#534F73'),
    muted: get('--ink-muted', '#7D789C'),
    grid: get('--border-hairline', '#E7DBC1'),
    accent: get('--accent', '#15B87B'),
    coral: get('--color-terracotta', '#FF5C6C'),
    surface: get('--bg-surface', '#FFFFFF'),
  };
}

const NS = 'http://www.w3.org/2000/svg';
let outsideListenerAttached = false;

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function getTooltip() {
  return document.getElementById('chart-tooltip');
}

function ensureOutsideListener() {
  if (outsideListenerAttached || typeof document === 'undefined') return;
  outsideListenerAttached = true;
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest?.('[data-tip]')) {
      hideTooltip();
    }
  });
}

function showTooltip(e, title, lines) {
  const tip = getTooltip();
  if (!tip) return;
  tip.innerHTML = `<div class="tooltip-title">${title}</div>${lines.map((l) => `<div class="tooltip-mono">${l}</div>`).join('')}`;
  tip.hidden = false;
  positionTooltip(e);
}

function positionTooltip(e) {
  const tip = getTooltip();
  if (!tip || tip.hidden) return;
  const clientX = Number.isFinite(e.clientX) ? e.clientX : window.innerWidth / 2;
  const clientY = Number.isFinite(e.clientY) ? e.clientY : 120;
  const x = Math.max(115, Math.min(window.innerWidth - 115, clientX));
  const y = Math.max(76, clientY);
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
}

function hideTooltip() {
  const tip = getTooltip();
  if (tip) tip.hidden = true;
}

function attachHover(el, title, lines) {
  ensureOutsideListener();
  el.style.cursor = 'pointer';
  el.setAttribute('data-tip', '1');
  el.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'touch') showTooltip(e, title, lines);
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch') positionTooltip(e);
  });
  el.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'touch') hideTooltip();
  });
  el.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    showTooltip(e, title, lines);
  });
  el.addEventListener('blur', hideTooltip);
}

function smoothPath(points) {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx.toFixed(1)} ${p0.y.toFixed(1)}, ${cx.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

function zColor(z) {
  if (z === null || z === undefined || !Number.isFinite(z)) return themeColors().grid;
  const clamped = Math.max(-1.5, Math.min(1.5, z));
  const low = [214, 152, 134];
  const mid = [235, 233, 226];
  const high = [37, 83, 69];
  let rgb;
  if (clamped >= 0) {
    const t = clamped / 1.5;
    rgb = mid.map((c, i) => Math.round(c + (high[i] - c) * t));
  } else {
    const t = -clamped / 1.5;
    rgb = mid.map((c, i) => Math.round(c + (low[i] - c) * t));
  }
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

function getZDomain(values) {
  const valid = values.filter((v) => v !== null && v !== undefined && Number.isFinite(v));
  const maxAbs = valid.length ? Math.max(1.5, ...valid.map((v) => Math.abs(v))) : 2;
  const bound = Math.min(3.5, Math.ceil(maxAbs * 2) / 2);
  return { yMin: -bound, yMax: bound };
}

function drawZGrid(svg, { W, pad, yMin, yMax, yScale }) {
  const step = yMax - yMin > 4.5 ? 1.5 : (yMax > 2 ? 1 : 0.5);
  const ticks = [];
  for (let v = -Math.floor(yMax / step) * step; v <= Math.floor(yMax / step) * step + 1e-9; v += step) {
    ticks.push(Math.round(v * 10) / 10);
  }
  if (!ticks.includes(0)) ticks.push(0);

  for (const tick of ticks) {
    const y = yScale(tick);
    const isZero = Math.abs(tick) < 1e-6;
    svg.appendChild(svgEl('line', {
      x1: pad.left, y1: y, x2: W - pad.right, y2: y,
      stroke: isZero ? themeColors().muted : themeColors().grid,
      'stroke-width': isZero ? 1.2 : 1,
      'stroke-dasharray': isZero ? '4 4' : 'none',
    }));
    const lbl = svgEl('text', {
      x: pad.left - 8, y: y + 4,
      'text-anchor': 'end', fill: isZero ? themeColors().secondary : themeColors().muted,
      'font-size': 10.5, 'font-family': 'JetBrains Mono, monospace',
    });
    lbl.textContent = isZero ? '0σ' : `${tick > 0 ? '+' : ''}${tick}`;
    svg.appendChild(lbl);
  }
}

// 1. Circadian Chart (Time Blocks diverging z-bars OR Hourly z-curve)
export function renderCircadianChart(container, analysis, mode = 'blocks') {
  container.innerHTML = '';
  const { blockStats, hourStats, peakBlock, troughBlock, overall } = analysis;

  if (overall.n === 0) {
    container.innerHTML = '<div class="chart-empty">Need 2+ runs in an exercise to compute z-scores.</div>';
    return;
  }

  const W = 680;
  const H = 240;
  const pad = { top: 26, right: 18, bottom: 44, left: 42 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const vals = mode === 'blocks'
    ? blockStats.map((b) => b.mean)
    : hourStats.map((h) => h.mean);
  const { yMin, yMax } = getZDomain(vals);
  const yScale = (v) => pad.top + ((yMax - Math.max(yMin, Math.min(yMax, v))) / (yMax - yMin)) * plotH;
  const zeroY = yScale(0);

  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Mean z-score by time of day' });
  drawZGrid(svg, { W, pad, yMin, yMax, yScale });

  if (mode === 'blocks') {
    const step = plotW / blockStats.length;
    const barW = Math.min(52, step * 0.56);

    blockStats.forEach((b, i) => {
      const cx = pad.left + step * i + step / 2;

      const lbl = svgEl('text', {
        x: cx, y: H - 20, 'text-anchor': 'middle',
        fill: themeColors().ink, 'font-size': 12, 'font-weight': 500, 'font-family': 'Inter, sans-serif',
      });
      lbl.textContent = b.label;
      svg.appendChild(lbl);

      const sub = svgEl('text', {
        x: cx, y: H - 5, 'text-anchor': 'middle',
        fill: themeColors().muted, 'font-size': 10, 'font-family': 'JetBrains Mono, monospace',
      });
      sub.textContent = b.shortRange;
      svg.appendChild(sub);

      if (b.n === 0) return;

      const isPeak = peakBlock && b.id === peakBlock.id;
      const isTrough = troughBlock && b.id === troughBlock.id && troughBlock.id !== peakBlock?.id;
      const fill = b.mean >= 0
        ? (isPeak ? '#255345' : '#6A9787')
        : (isTrough ? '#B64B35' : '#D08B7B');

      const valY = yScale(b.mean);
      const rectY = Math.min(valY, zeroY);
      const rectH = Math.max(3, Math.abs(valY - zeroY));

      svg.appendChild(svgEl('rect', {
        x: cx - barW / 2, y: rectY, width: barW, height: rectH,
        rx: 5, fill, opacity: isPeak || isTrough ? 0.94 : 0.78,
      }));

      const labelY = b.mean >= 0 ? Math.max(12, rectY - 6) : Math.min(H - 36, rectY + rectH + 13);
      const valText = svgEl('text', {
        x: cx, y: labelY, 'text-anchor': 'middle',
        fill: themeColors().ink, 'font-size': 10.5, 'font-weight': 600, 'font-family': 'JetBrains Mono, monospace',
      });
      valText.textContent = formatZShort(b.mean);
      svg.appendChild(valText);

      const hit = svgEl('rect', {
        x: cx - step / 2 + 2, y: pad.top, width: step - 4, height: plotH,
        fill: 'transparent',
      });
      const lines = [
        `Mean z: ${formatZ(b.mean)}`,
        `Median z: ${formatZ(b.median)} · n=${b.n}`,
      ];
      if (b.n > 1) lines.push(`Range: ${formatZShort(b.min)} to ${formatZShort(b.max)}`);
      attachHover(hit, `${b.label} (${b.rangeLabel})`, lines);
      svg.appendChild(hit);
    });
  } else {
    const activeHours = hourStats.filter((h) => h.n > 0);
    if (activeHours.length === 0) {
      container.innerHTML = '<div class="chart-empty">No hourly z-scores yet.</div>';
      return;
    }
    const minH = Math.min(7, ...activeHours.map((h) => h.hour));
    const maxH = Math.max(21, ...activeHours.map((h) => h.hour));
    const span = Math.max(1, maxH - minH);
    const xScale = (h) => pad.left + ((h - minH) / span) * plotW;

    const pts = activeHours.map((h) => ({ ...h, x: xScale(h.hour), y: yScale(h.mean) }));
    const lineD = smoothPath(pts);

    if (pts.length >= 2) {
      svg.appendChild(svgEl('path', { d: lineD, fill: 'none', stroke: themeColors().accent, 'stroke-width': 2.2, 'stroke-linecap': 'round' }));
    }

    const stepTick = span > 14 ? 3 : 2;
    for (let h = minH; h <= maxH; h += stepTick) {
      const lbl = svgEl('text', {
        x: xScale(h), y: H - 14, 'text-anchor': 'middle',
        fill: themeColors().muted, 'font-size': 10.5, 'font-family': 'JetBrains Mono, monospace',
      });
      lbl.textContent = `${String(h).padStart(2, '0')}h`;
      svg.appendChild(lbl);
    }

    pts.forEach((p) => {
      const stroke = p.mean >= 0 ? '#255345' : '#B64B35';
      const dot = svgEl('circle', {
        cx: p.x, cy: p.y, r: Math.min(8, 4.5 + p.n * 0.5),
        fill: '#FFFFFF', stroke, 'stroke-width': 2.2,
      });
      svg.appendChild(dot);
      attachHover(dot, `${p.label}–${String((p.hour + 1) % 24).padStart(2, '0')}:00`, [
        `Mean z: ${formatZ(p.mean)}`,
        `n = ${p.n}`,
      ]);
    });
  }

  container.appendChild(svg);
}

// 2. Weekday Chart (Mon–Sun diverging z-bars)
export function renderWeekdayChart(container, analysis) {
  container.innerHTML = '';
  const { weekdayStats, bestDay, overall } = analysis;
  if (overall.n === 0) {
    container.innerHTML = '<div class="chart-empty">Need 2+ runs in an exercise.</div>';
    return;
  }

  const W = 480;
  const H = 220;
  const pad = { top: 24, right: 12, bottom: 40, left: 40 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const { yMin, yMax } = getZDomain(weekdayStats.map((d) => d.mean));
  const yScale = (v) => pad.top + ((yMax - Math.max(yMin, Math.min(yMax, v))) / (yMax - yMin)) * plotH;
  const zeroY = yScale(0);

  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Mean z-score by day of week' });
  drawZGrid(svg, { W, pad, yMin, yMax, yScale });

  const step = plotW / weekdayStats.length;
  const barW = Math.min(36, step * 0.58);

  weekdayStats.forEach((d, i) => {
    const cx = pad.left + step * i + step / 2;

    const dayLbl = svgEl('text', {
      x: cx, y: H - 18, 'text-anchor': 'middle',
      fill: themeColors().ink, 'font-size': 11, 'font-weight': 500, 'font-family': 'Inter, sans-serif',
    });
    dayLbl.textContent = d.short;
    svg.appendChild(dayLbl);

    const nLbl = svgEl('text', {
      x: cx, y: H - 4, 'text-anchor': 'middle',
      fill: themeColors().muted, 'font-size': 9.5, 'font-family': 'JetBrains Mono, monospace',
    });
    nLbl.textContent = `n=${d.n}`;
    svg.appendChild(nLbl);

    if (d.n === 0) return;

    const isBest = bestDay && d.dow === bestDay.dow;
    const fill = d.mean >= 0 ? (isBest ? '#255345' : '#6A9787') : '#B64B35';
    const valY = yScale(d.mean);
    const rectY = Math.min(valY, zeroY);
    const rectH = Math.max(3, Math.abs(valY - zeroY));

    svg.appendChild(svgEl('rect', {
      x: cx - barW / 2, y: rectY, width: barW, height: rectH,
      rx: 4, fill, opacity: isBest ? 0.94 : 0.78,
    }));

    const labelY = d.mean >= 0 ? Math.max(12, rectY - 5) : Math.min(H - 34, rectY + rectH + 12);
    const val = svgEl('text', {
      x: cx, y: labelY, 'text-anchor': 'middle',
      fill: themeColors().ink, 'font-size': 9.5, 'font-weight': 600, 'font-family': 'JetBrains Mono, monospace',
    });
    val.textContent = formatZShort(d.mean);
    svg.appendChild(val);

    const hit = svgEl('rect', {
      x: cx - step / 2 + 2, y: pad.top, width: step - 4, height: plotH,
      fill: 'transparent',
    });
    attachHover(hit, `${d.full}${d.isWeekend ? ' (Weekend)' : ''}`, [
      `Mean z: ${formatZ(d.mean)}`,
      `n = ${d.n}`,
    ]);
    svg.appendChild(hit);
  });

  container.appendChild(svg);
}

// 3. Heatmap (7 Days × 6 Time Blocks, z-centered)
export function renderScheduleHeatmap(container, analysis) {
  container.innerHTML = '';
  const { heatmap, overall } = analysis;
  if (overall.n === 0) {
    container.innerHTML = '<div class="chart-empty">Need 2+ runs in an exercise.</div>';
    return;
  }

  const colLabels = ['Early', 'Morning', 'Midday', 'Afternoon', 'Evening', 'Night'];
  const colRanges = ['5–8h', '8–11h', '11–14h', '14–17h', '17–20h', '20–5h'];

  const W = 680;
  const H = 266;
  const left = 54;
  const top = 38;
  const gap = 6;
  const cellW = (W - left - 12 - gap * 5) / 6;
  const cellH = 26;

  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Day by time-of-day z-score heatmap' });

  colLabels.forEach((lbl, c) => {
    const cx = left + c * (cellW + gap) + cellW / 2;
    const t = svgEl('text', {
      x: cx, y: 14, 'text-anchor': 'middle',
      fill: themeColors().ink, 'font-size': 11.5, 'font-weight': 500, 'font-family': 'Inter, sans-serif',
    });
    t.textContent = lbl;
    svg.appendChild(t);

    const sub = svgEl('text', {
      x: cx, y: 27, 'text-anchor': 'middle',
      fill: themeColors().muted, 'font-size': 9.5, 'font-family': 'JetBrains Mono, monospace',
    });
    sub.textContent = colRanges[c];
    svg.appendChild(sub);
  });

  heatmap.forEach((row, r) => {
    const y = top + r * (cellH + gap);
    const dayLbl = svgEl('text', {
      x: left - 12, y: y + cellH / 2 + 4, 'text-anchor': 'end',
      fill: themeColors().secondary, 'font-size': 11.5, 'font-weight': 500, 'font-family': 'Inter, sans-serif',
    });
    dayLbl.textContent = row.short;
    svg.appendChild(dayLbl);

    row.cells.forEach((cell, c) => {
      const x = left + c * (cellW + gap);
      const rect = svgEl('rect', {
        x, y, width: cellW, height: cellH, rx: 5,
        fill: cell.n > 0 ? zColor(cell.mean) : '#F0EDE5',
        stroke: cell.n > 0 ? 'rgba(26,25,22,0.06)' : '#E4DFD5',
        'stroke-width': 1,
      });
      svg.appendChild(rect);

      if (cell.n > 0) {
        const darkText = cell.mean < 0.75;
        const val = svgEl('text', {
          x: x + cellW / 2, y: y + cellH / 2 + 4, 'text-anchor': 'middle',
          fill: darkText ? '#1A1916' : '#FFFFFF',
          'font-size': 10, 'font-weight': 600, 'font-family': 'JetBrains Mono, monospace',
          'pointer-events': 'none',
        });
        const rounded = Math.abs(cell.mean) < 0.05 ? 0 : cell.mean;
        val.textContent = `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}`;
        svg.appendChild(val);

        attachHover(rect, `${cell.dayFull} · ${cell.blockLabel}`, [
          `Mean z: ${formatZ(cell.mean)}`,
          `n = ${cell.n}`,
        ]);
      } else {
        attachHover(rect, `${cell.dayFull} · ${cell.blockLabel}`, ['No data']);
      }
    });
  });

  container.appendChild(svg);
}

// 4. Longitudinal Trend Chart (z-scores + 5-run rolling mean)
export function renderTrendChart(container, analysis) {
  container.innerHTML = '';
  const { trendPoints } = analysis;
  if (trendPoints.length < 2) {
    container.innerHTML = '<div class="chart-empty">Need 2+ runs with z-scores.</div>';
    return;
  }

  const W = 480;
  const H = 220;
  const pad = { top: 20, right: 16, bottom: 34, left: 40 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const { yMin, yMax } = getZDomain(trendPoints.map((p) => p.z));
  const yScale = (v) => pad.top + ((yMax - Math.max(yMin, Math.min(yMax, v))) / (yMax - yMin)) * plotH;
  const xScale = (i) => pad.left + (i / Math.max(1, trendPoints.length - 1)) * plotW;

  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Z-score trend over time' });
  drawZGrid(svg, { W, pad, yMin, yMax, yScale });

  const rollPts = trendPoints.map((p, i) => ({ x: xScale(i), y: yScale(p.rolling) }));
  svg.appendChild(svgEl('path', {
    d: smoothPath(rollPts), fill: 'none', stroke: themeColors().accent, 'stroke-width': 2.2, 'stroke-linecap': 'round',
  }));

  trendPoints.forEach((p, i) => {
    const stroke = p.z >= 0 ? '#255345' : '#B64B35';
    const dot = svgEl('circle', {
      cx: xScale(i), cy: yScale(p.z), r: 4,
      fill: '#FFFFFF', stroke, 'stroke-width': 1.7,
    });
    svg.appendChild(dot);
    attachHover(dot, `${p.testName} · ${p.dateLabel}`, [
      `${formatPrimaryValue(p.testId, p.primaryMetric)} · ${formatZ(p.z)}`,
      `Roll avg: ${formatZ(p.rolling)}`,
    ]);
  });

  const idxs = [0, Math.floor((trendPoints.length - 1) / 2), trendPoints.length - 1];
  [...new Set(idxs)].forEach((i) => {
    const lbl = svgEl('text', {
      x: xScale(i), y: H - 10,
      'text-anchor': i === 0 ? 'start' : i === trendPoints.length - 1 ? 'end' : 'middle',
      fill: themeColors().muted, 'font-size': 10, 'font-family': 'JetBrains Mono, monospace',
    });
    lbl.textContent = trendPoints[i].dateLabel;
    svg.appendChild(lbl);
  });

  container.appendChild(svg);
}

// 5. Fitted Parametric Distribution Curve with Latest attempt highlight pin
export function renderDistributionChart(container, dist) {
  container.innerHTML = '';
  if (!dist || dist.n < 2 || dist.sigma === null || dist.sigma < 1e-4) {
    container.innerHTML = `<div class="chart-empty">${dist && dist.n === 1 ? `1 run (${dist.centerFormatted}) · add 1 more to fit ${dist.modelLabel}` : 'No runs yet'}</div>`;
    return;
  }

  const W = 520;
  const H = 186;
  const pad = { top: 28, right: 20, bottom: 32, left: 20 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const yLo = dist.mu - 3.2 * dist.sigma;
  const yHi = dist.mu + 3.2 * dist.sigma;
  const xScale = (y) => pad.left + ((y - yLo) / (yHi - yLo)) * plotW;

  const peakPdf = normalPdf(dist.mu, dist.mu, dist.sigma);
  const yScale = (pdf) => pad.top + (1 - pdf / (peakPdf * 1.1)) * plotH;
  const baseY = pad.top + plotH;

  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${dist.modelLabel} distribution curve` });

  const samples = 64;
  const pts = [];
  for (let i = 0; i <= samples; i += 1) {
    const y = yLo + (i / samples) * (yHi - yLo);
    pts.push({ x: xScale(y), y: yScale(normalPdf(y, dist.mu, dist.sigma)) });
  }
  const lineD = smoothPath(pts);
  const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${baseY} L ${pts[0].x.toFixed(1)} ${baseY} Z`;

  svg.appendChild(svgEl('path', { d: areaD, fill: themeColors().accent, opacity: 0.12 }));
  svg.appendChild(svgEl('path', { d: lineD, fill: 'none', stroke: themeColors().accent, 'stroke-width': 2.2 }));

  svg.appendChild(svgEl('line', {
    x1: pad.left, y1: baseY, x2: W - pad.right, y2: baseY,
    stroke: '#CFC8BA', 'stroke-width': 1,
  }));

  // Mean dashed reference line
  const muX = xScale(dist.mu);
  svg.appendChild(svgEl('line', {
    x1: muX, y1: pad.top + 4, x2: muX, y2: baseY,
    stroke: themeColors().accent, 'stroke-width': 1.2, 'stroke-dasharray': '3 3', opacity: 0.65,
  }));

  // Plot actual observations along baseline as rug dots
  const lastIdx = dist.latents.length - 1;
  dist.latents.forEach((y, i) => {
    const isLatest = i === lastIdx;
    const cx = Math.max(pad.left, Math.min(W - pad.right, xScale(y)));
    const zVal = dist.higherIsBetter ? (y - dist.mu) / dist.sigma : (dist.mu - y) / dist.sigma;

    if (isLatest) {
      const pinColor = zVal >= 0.15 ? '#177252' : zVal <= -0.15 ? '#B64B35' : '#1A1916';
      const curveY = yScale(normalPdf(y, dist.mu, dist.sigma));
      svg.appendChild(svgEl('line', {
        x1: cx, y1: pad.top - 4, x2: cx, y2: baseY,
        stroke: pinColor, 'stroke-width': 1.6, opacity: 0.75,
      }));
      const badge = svgEl('text', {
        x: Math.max(pad.left + 20, Math.min(W - pad.right - 20, cx)),
        y: pad.top - 10,
        'text-anchor': 'middle', fill: pinColor,
        'font-size': 9.5, 'font-weight': 600, 'font-family': 'JetBrains Mono, monospace',
      });
      badge.textContent = `Latest ${formatZShort(zVal)}`;
      svg.appendChild(badge);

      const dot = svgEl('circle', {
        cx, cy: curveY, r: 5,
        fill: pinColor, stroke: '#FFFFFF', 'stroke-width': 2,
      });
      svg.appendChild(dot);
      attachHover(dot, `Latest · ${dist.model.formatValue(dist.raws[i])}`, [`z = ${formatZ(zVal)}`]);
    } else {
      const tick = svgEl('circle', {
        cx, cy: baseY - 3, r: 3.1,
        fill: themeColors().ink, opacity: 0.55,
      });
      svg.appendChild(tick);
      attachHover(tick, dist.model.formatValue(dist.raws[i]), [`z = ${formatZ(zVal)}`]);
    }
  });

  // Labels at -1σ, μ, +1σ in natural units
  const ticks = [
    { y: dist.mu - dist.sigma, tag: dist.higherIsBetter ? '-1σ' : '+1σ' },
    { y: dist.mu, tag: 'μ' },
    { y: dist.mu + dist.sigma, tag: dist.higherIsBetter ? '+1σ' : '-1σ' },
  ];
  ticks.forEach((t) => {
    const x = xScale(t.y);
    const natural = dist.model.fromLatent(t.y);
    const lbl = svgEl('text', {
      x, y: H - 10, 'text-anchor': 'middle',
      fill: t.tag === 'μ' ? '#1A1916' : '#868177',
      'font-size': 10, 'font-weight': t.tag === 'μ' ? 600 : 400,
      'font-family': 'JetBrains Mono, monospace',
    });
    lbl.textContent = dist.model.formatCenter(natural);
    svg.appendChild(lbl);
  });

  container.appendChild(svg);
}
