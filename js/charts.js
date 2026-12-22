// Custom responsive SVG visualizers for standardized z-scores & exercise distributions.
import { formatZ, formatZShort, normalPdf } from './stats.js';
import { formatPrimaryValue } from './tests/catalog.js';

const NS = 'http://www.w3.org/2000/svg';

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
  const x = Math.max(115, Math.min(window.innerWidth - 115, e.clientX));
  const y = Math.max(70, e.clientY);
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
}

function hideTooltip() {
  const tip = getTooltip();
  if (tip) tip.hidden = true;
}

function attachHover(el, title, lines) {
  el.style.cursor = 'pointer';
  el.addEventListener('pointerenter', (e) => showTooltip(e, title, lines));
  el.addEventListener('pointermove', positionTooltip);
  el.addEventListener('pointerleave', hideTooltip);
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

// Diverging alabaster/terracotta -> neutral -> deep sage color scale centered at z = 0
function zColor(z) {
  if (z === null || z === undefined || !Number.isFinite(z)) return '#EFECE4';
  const clamped = Math.max(-1.5, Math.min(1.5, z));
  const low = [214, 152, 134];  // soft terracotta (-1.5σ)
  const mid = [235, 233, 226];  // calm alabaster (0σ)
  const high = [45, 90, 76];    // deep forest sage (+1.5σ)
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
  const bound = Math.min(3.5, Math.ceil(maxAbs * 2) / 2); // snap to 0.5σ steps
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
      stroke: isZero ? '#8E897F' : '#ECE7DE',
      'stroke-width': isZero ? 1.2 : 1,
      'stroke-dasharray': isZero ? '4 4' : 'none',
    }));
    const lbl = svgEl('text', {
      x: pad.left - 8, y: y + 4,
      'text-anchor': 'end', fill: isZero ? '#5F5B53' : '#8E897F',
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
        fill: '#1C1B18', 'font-size': 12, 'font-weight': 500, 'font-family': 'Inter, sans-serif',
      });
      lbl.textContent = b.label;
      svg.appendChild(lbl);

      const sub = svgEl('text', {
        x: cx, y: H - 5, 'text-anchor': 'middle',
        fill: '#8E897F', 'font-size': 10, 'font-family': 'JetBrains Mono, monospace',
      });
      sub.textContent = b.shortRange;
      svg.appendChild(sub);

      if (b.n === 0) return;

      const isPeak = peakBlock && b.id === peakBlock.id;
      const isTrough = troughBlock && b.id === troughBlock.id && troughBlock.id !== peakBlock?.id;
      const fill = b.mean >= 0
        ? (isPeak ? '#2D5A4C' : '#6A9787')
        : (isTrough ? '#B8503A' : '#D08B7B');

      const valY = yScale(b.mean);
      const rectY = Math.min(valY, zeroY);
      const rectH = Math.max(3, Math.abs(valY - zeroY));

      svg.appendChild(svgEl('rect', {
        x: cx - barW / 2, y: rectY, width: barW, height: rectH,
        rx: 5, fill, opacity: isPeak || isTrough ? 0.94 : 0.78,
      }));

      // Mean label placed cleanly above positive bar or below negative bar
      const labelY = b.mean >= 0 ? Math.max(12, rectY - 6) : Math.min(H - 36, rectY + rectH + 13);
      const valText = svgEl('text', {
        x: cx, y: labelY, 'text-anchor': 'middle',
        fill: '#1C1B18', 'font-size': 10.5, 'font-weight': 600, 'font-family': 'JetBrains Mono, monospace',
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
      svg.appendChild(svgEl('path', { d: lineD, fill: 'none', stroke: '#2D5A4C', 'stroke-width': 2.2, 'stroke-linecap': 'round' }));
    }

    const stepTick = span > 14 ? 3 : 2;
    for (let h = minH; h <= maxH; h += stepTick) {
      const lbl = svgEl('text', {
        x: xScale(h), y: H - 14, 'text-anchor': 'middle',
        fill: '#8E897F', 'font-size': 10.5, 'font-family': 'JetBrains Mono, monospace',
      });
      lbl.textContent = `${String(h).padStart(2, '0')}h`;
      svg.appendChild(lbl);
    }

    pts.forEach((p) => {
      const stroke = p.mean >= 0 ? '#2D5A4C' : '#B8503A';
      const dot = svgEl('circle', {
        cx: p.x, cy: p.y, r: Math.min(7, 4 + p.n * 0.5),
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
      fill: '#1C1B18', 'font-size': 11, 'font-weight': 500, 'font-family': 'Inter, sans-serif',
    });
    dayLbl.textContent = d.short;
    svg.appendChild(dayLbl);

    const nLbl = svgEl('text', {
      x: cx, y: H - 4, 'text-anchor': 'middle',
      fill: '#8E897F', 'font-size': 9.5, 'font-family': 'JetBrains Mono, monospace',
    });
    nLbl.textContent = `n=${d.n}`;
    svg.appendChild(nLbl);

    if (d.n === 0) return;

    const isBest = bestDay && d.dow === bestDay.dow;
    const fill = d.mean >= 0 ? (isBest ? '#2D5A4C' : '#6A9787') : '#B8503A';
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
      fill: '#1C1B18', 'font-size': 9.5, 'font-weight': 600, 'font-family': 'JetBrains Mono, monospace',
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
      fill: '#1C1B18', 'font-size': 11.5, 'font-weight': 500, 'font-family': 'Inter, sans-serif',
    });
    t.textContent = lbl;
    svg.appendChild(t);

    const sub = svgEl('text', {
      x: cx, y: 27, 'text-anchor': 'middle',
      fill: '#8E897F', 'font-size': 9.5, 'font-family': 'JetBrains Mono, monospace',
    });
    sub.textContent = colRanges[c];
    svg.appendChild(sub);
  });

  heatmap.forEach((row, r) => {
    const y = top + r * (cellH + gap);
    const dayLbl = svgEl('text', {
      x: left - 12, y: y + cellH / 2 + 4, 'text-anchor': 'end',
      fill: '#5F5B53', 'font-size': 11.5, 'font-weight': 500, 'font-family': 'Inter, sans-serif',
    });
    dayLbl.textContent = row.short;
    svg.appendChild(dayLbl);

    row.cells.forEach((cell, c) => {
      const x = left + c * (cellW + gap);
      const rect = svgEl('rect', {
        x, y, width: cellW, height: cellH, rx: 5,
        fill: cell.n > 0 ? zColor(cell.mean) : '#F2EFE8',
        stroke: cell.n > 0 ? 'rgba(28,27,24,0.06)' : '#E6E1D8',
        'stroke-width': 1,
      });
      svg.appendChild(rect);

      if (cell.n > 0) {
        const darkText = cell.mean < 0.75;
        const val = svgEl('text', {
          x: x + cellW / 2, y: y + cellH / 2 + 4, 'text-anchor': 'middle',
          fill: darkText ? '#1C1B18' : '#FFFFFF',
          'font-size': 10, 'font-weight': 600, 'font-family': 'JetBrains Mono, monospace',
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
    d: smoothPath(rollPts), fill: 'none', stroke: '#2D5A4C', 'stroke-width': 2.2, 'stroke-linecap': 'round',
  }));

  trendPoints.forEach((p, i) => {
    const stroke = p.z >= 0 ? '#2D5A4C' : '#B8503A';
    const dot = svgEl('circle', {
      cx: xScale(i), cy: yScale(p.z), r: 3.6,
      fill: '#FFFFFF', stroke, 'stroke-width': 1.6,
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
      fill: '#8E897F', 'font-size': 10, 'font-family': 'JetBrains Mono, monospace',
    });
    lbl.textContent = trendPoints[i].dateLabel;
    svg.appendChild(lbl);
  });

  container.appendChild(svg);
}

// 5. Fitted Parametric Distribution Curve for a single exercise (latent space density + observations)
export function renderDistributionChart(container, dist) {
  container.innerHTML = '';
  if (!dist || dist.n < 2 || dist.sigma === null || dist.sigma < 1e-4) {
    container.innerHTML = `<div class="chart-empty">${dist && dist.n === 1 ? `1 run (${dist.centerFormatted}) · add 1 more to fit ${dist.modelLabel}` : 'No runs yet'}</div>`;
    return;
  }

  const W = 520;
  const H = 170;
  const pad = { top: 18, right: 18, bottom: 32, left: 18 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const yLo = dist.mu - 3.2 * dist.sigma;
  const yHi = dist.mu + 3.2 * dist.sigma;
  const xScale = (y) => pad.left + ((y - yLo) / (yHi - yLo)) * plotW;

  const peakPdf = normalPdf(dist.mu, dist.mu, dist.sigma);
  const yScale = (pdf) => pad.top + (1 - pdf / (peakPdf * 1.12)) * plotH;
  const baseY = pad.top + plotH;

  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${dist.modelLabel} distribution curve` });

  // Curve path in latent space (reversed visually for lower-is-better so RIGHT = BETTER? Keep natural metric left->right!)
  const samples = 60;
  const pts = [];
  for (let i = 0; i <= samples; i += 1) {
    const y = yLo + (i / samples) * (yHi - yLo);
    pts.push({ x: xScale(y), y: yScale(normalPdf(y, dist.mu, dist.sigma)) });
  }
  const lineD = smoothPath(pts);
  const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${baseY} L ${pts[0].x.toFixed(1)} ${baseY} Z`;

  svg.appendChild(svgEl('path', { d: areaD, fill: '#2D5A4C', opacity: 0.14 }));
  svg.appendChild(svgEl('path', { d: lineD, fill: 'none', stroke: '#2D5A4C', 'stroke-width': 2.2 }));

  // Base axis
  svg.appendChild(svgEl('line', {
    x1: pad.left, y1: baseY, x2: W - pad.right, y2: baseY,
    stroke: '#D5CEC2', 'stroke-width': 1,
  }));

  // Mean line
  const muX = xScale(dist.mu);
  svg.appendChild(svgEl('line', {
    x1: muX, y1: pad.top + 6, x2: muX, y2: baseY,
    stroke: '#2D5A4C', 'stroke-width': 1.2, 'stroke-dasharray': '3 3',
  }));

  // Plot actual observations along baseline as rug ticks
  dist.latents.forEach((y, i) => {
    const cx = Math.max(pad.left, Math.min(W - pad.right, xScale(y)));
    const tick = svgEl('circle', {
      cx, cy: baseY - 3, r: 3.2,
      fill: '#1C1B18', opacity: 0.65,
    });
    svg.appendChild(tick);
    const zVal = dist.higherIsBetter ? (y - dist.mu) / dist.sigma : (dist.mu - y) / dist.sigma;
    attachHover(tick, dist.model.formatValue(dist.raws[i]), [
      `z = ${formatZ(zVal)}`,
    ]);
  });

  // Labels at -1σ, μ, +1σ in natural units!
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
      fill: t.tag === 'μ' ? '#1C1B18' : '#8E897F',
      'font-size': 10, 'font-weight': t.tag === 'μ' ? 600 : 400,
      'font-family': 'JetBrains Mono, monospace',
    });
    lbl.textContent = dist.model.formatCenter(natural);
    svg.appendChild(lbl);
  });

  container.appendChild(svg);
}
