// Custom responsive SVG visualizers with interactive hover tooltips.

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
  const x = Math.max(120, Math.min(window.innerWidth - 120, e.clientX));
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

function scoreColor(score) {
  if (score === null || score === undefined) return '#EFECE4';
  // Map 40..95 onto subtle warm alabaster -> sage gradient
  const t = Math.max(0, Math.min(1, (score - 40) / 55));
  const stops = [
    [243, 229, 217], // soft sand/terracotta tint (low)
    [232, 236, 226], // calm sage-ivory (mid)
    [168, 200, 186], // gentle sage
    [45, 90, 76],    // deep forest sage (peak)
  ];
  const scaled = t * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const rgb = stops[idx].map((c, i) => Math.round(c + (stops[idx + 1][i] - c) * frac));
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

// 1. Circadian Chart (Time Blocks bar+range OR Hourly smooth curve)
export function renderCircadianChart(container, analysis, mode = 'blocks') {
  container.innerHTML = '';
  const { blockStats, hourStats, peakBlock, troughBlock, overall } = analysis;

  if (overall.n === 0) {
    container.innerHTML = '<div class="chart-empty">Complete a test to begin plotting your time-of-day rhythm.</div>';
    return;
  }

  const W = 680;
  const H = 240;
  const pad = { top: 28, right: 20, bottom: 44, left: 40 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const yMin = 20;
  const yMax = 100;
  const yScale = (v) => pad.top + ((yMax - Math.max(yMin, Math.min(yMax, v))) / (yMax - yMin)) * plotH;

  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Performance by time of day chart' });

  // Horizontal guide lines
  for (const tick of [20, 40, 60, 80, 100]) {
    const y = yScale(tick);
    svg.appendChild(svgEl('line', {
      x1: pad.left, y1: y, x2: W - pad.right, y2: y,
      stroke: tick === 20 ? '#D5CEC2' : '#ECE7DE',
      'stroke-width': 1,
    }));
    const label = svgEl('text', {
      x: pad.left - 8, y: y + 4,
      'text-anchor': 'end', fill: '#8E897F',
      'font-size': 11, 'font-family': 'JetBrains Mono, monospace',
    });
    label.textContent = String(tick);
    svg.appendChild(label);
  }

  // Overall mean reference line
  if (overall.mean !== null) {
    const my = yScale(overall.mean);
    svg.appendChild(svgEl('line', {
      x1: pad.left, y1: my, x2: W - pad.right, y2: my,
      stroke: '#8E897F', 'stroke-width': 1, 'stroke-dasharray': '4 4', opacity: 0.7,
    }));
  }

  if (mode === 'blocks') {
    const step = plotW / blockStats.length;
    const barW = Math.min(54, step * 0.56);

    blockStats.forEach((b, i) => {
      const cx = pad.left + step * i + step / 2;

      // X-axis label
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

      if (b.n === 0) {
        const emptyBar = svgEl('rect', {
          x: cx - barW / 2, y: yScale(24), width: barW, height: yScale(20) - yScale(24),
          rx: 4, fill: '#EFECE4',
        });
        svg.appendChild(emptyBar);
        attachHover(emptyBar, `${b.label} (${b.rangeLabel})`, ['No sessions logged yet']);
        return;
      }

      const isPeak = peakBlock && b.id === peakBlock.id;
      const isTrough = troughBlock && b.id === troughBlock.id && troughBlock.id !== peakBlock?.id;
      const fill = isPeak ? '#2D5A4C' : isTrough ? '#B8503A' : '#8BA99D';

      const topY = yScale(b.mean);
      const bottomY = yScale(yMin);

      const bar = svgEl('rect', {
        x: cx - barW / 2, y: topY, width: barW, height: Math.max(4, bottomY - topY),
        rx: 6, fill, opacity: isPeak ? 0.94 : isTrough ? 0.82 : 0.72,
      });
      svg.appendChild(bar);

      // Range whiskers if n > 1
      let labelBaseY = topY;
      if (b.n > 1 && b.min !== null && b.max !== null) {
        const maxY = yScale(b.max);
        const minY = yScale(b.min);
        labelBaseY = Math.min(topY, maxY);
        svg.appendChild(svgEl('line', {
          x1: cx, y1: maxY, x2: cx, y2: minY,
          stroke: '#1C1B18', 'stroke-width': 1.3, opacity: 0.4,
        }));
        svg.appendChild(svgEl('line', {
          x1: cx - 4, y1: maxY, x2: cx + 4, y2: maxY,
          stroke: '#1C1B18', 'stroke-width': 1.2, opacity: 0.4,
        }));
        svg.appendChild(svgEl('line', {
          x1: cx - 4, y1: minY, x2: cx + 4, y2: minY,
          stroke: '#1C1B18', 'stroke-width': 1.2, opacity: 0.4,
        }));
        svg.appendChild(svgEl('circle', {
          cx, cy: topY, r: 3.5, fill: '#FFFFFF', stroke: '#1C1B18', 'stroke-width': 1.2,
        }));
      }

      // Mean value cleanly above bar / whisker cap
      const valText = svgEl('text', {
        x: cx, y: Math.max(12, labelBaseY - 7),
        'text-anchor': 'middle', fill: '#1C1B18',
        'font-size': 11, 'font-weight': 600, 'font-family': 'JetBrains Mono, monospace',
      });
      valText.textContent = String(Math.round(b.mean));
      svg.appendChild(valText);

      // Hit target overlay
      const hit = svgEl('rect', {
        x: cx - step / 2 + 2, y: pad.top, width: step - 4, height: plotH,
        fill: 'transparent',
      });
      const lines = [
        `Mean: ${Math.round(b.mean)} / 100`,
        `Median: ${Math.round(b.median)}  ·  n = ${b.n}`,
      ];
      if (b.n > 1) lines.push(`Range: ${Math.round(b.min)}–${Math.round(b.max)}`);
      attachHover(hit, `${b.label} (${b.rangeLabel})`, lines);
      svg.appendChild(hit);
    });
  } else {
    // Hourly smooth curve (only active hours span or 6..23)
    const activeHours = hourStats.filter((h) => h.n > 0);
    if (activeHours.length === 0) {
      container.innerHTML = '<div class="chart-empty">No hourly data available yet.</div>';
      return;
    }
    const minH = Math.min(7, ...activeHours.map((h) => h.hour));
    const maxH = Math.max(21, ...activeHours.map((h) => h.hour));
    const span = Math.max(1, maxH - minH);
    const xScale = (h) => pad.left + ((h - minH) / span) * plotW;

    const pts = activeHours.map((h) => ({ ...h, x: xScale(h.hour), y: yScale(h.mean) }));
    const lineD = smoothPath(pts);

    if (pts.length >= 2) {
      const defs = svgEl('defs');
      const grad = svgEl('linearGradient', { id: 'cadenceAreaGrad', x1: '0', y1: '0', x2: '0', y2: '1' });
      grad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#2D5A4C', 'stop-opacity': '0.2' }));
      grad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#2D5A4C', 'stop-opacity': '0.01' }));
      defs.appendChild(grad);
      svg.appendChild(defs);

      const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${yScale(yMin)} L ${pts[0].x.toFixed(1)} ${yScale(yMin)} Z`;
      svg.appendChild(svgEl('path', { d: areaD, fill: 'url(#cadenceAreaGrad)' }));
      svg.appendChild(svgEl('path', { d: lineD, fill: 'none', stroke: '#2D5A4C', 'stroke-width': 2.4, 'stroke-linecap': 'round' }));
    }

    // X-axis hour ticks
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
      const dot = svgEl('circle', {
        cx: p.x, cy: p.y, r: Math.min(7, 4 + p.n * 0.5),
        fill: '#FFFFFF', stroke: '#2D5A4C', 'stroke-width': 2.2,
      });
      svg.appendChild(dot);
      attachHover(dot, `${p.label} – ${String((p.hour + 1) % 24).padStart(2, '0')}:00`, [
        `Mean: ${Math.round(p.mean)} / 100`,
        `Sessions: n = ${p.n}`,
        p.n > 1 ? `Range: ${Math.round(p.min)}–${Math.round(p.max)}` : 'Single session',
      ]);
    });
  }

  container.appendChild(svg);
}

// 2. Weekday Chart (Mon–Sun)
export function renderWeekdayChart(container, analysis) {
  container.innerHTML = '';
  const { weekdayStats, bestDay, overall } = analysis;
  if (overall.n === 0) {
    container.innerHTML = '<div class="chart-empty">Sessions across different days will reveal your weekly rhythm.</div>';
    return;
  }

  const W = 480;
  const H = 220;
  const pad = { top: 22, right: 14, bottom: 40, left: 36 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const yMin = 20;
  const yMax = 100;
  const yScale = (v) => pad.top + ((yMax - Math.max(yMin, Math.min(yMax, v))) / (yMax - yMin)) * plotH;

  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Performance by day of week' });

  for (const tick of [20, 40, 60, 80, 100]) {
    const y = yScale(tick);
    svg.appendChild(svgEl('line', {
      x1: pad.left, y1: y, x2: W - pad.right, y2: y,
      stroke: tick === 20 ? '#D5CEC2' : '#ECE7DE', 'stroke-width': 1,
    }));
    const lbl = svgEl('text', {
      x: pad.left - 8, y: y + 4, 'text-anchor': 'end',
      fill: '#8E897F', 'font-size': 10.5, 'font-family': 'JetBrains Mono, monospace',
    });
    lbl.textContent = String(tick);
    svg.appendChild(lbl);
  }

  const step = plotW / weekdayStats.length;
  const barW = Math.min(38, step * 0.58);

  weekdayStats.forEach((d, i) => {
    const cx = pad.left + step * i + step / 2;

    const dayLbl = svgEl('text', {
      x: cx, y: H - 18, 'text-anchor': 'middle',
      fill: d.isWeekend ? '#5F5B53' : '#1C1B18',
      'font-size': 11.5, 'font-weight': 500, 'font-family': 'Inter, sans-serif',
    });
    dayLbl.textContent = d.short;
    svg.appendChild(dayLbl);

    const nLbl = svgEl('text', {
      x: cx, y: H - 4, 'text-anchor': 'middle',
      fill: '#8E897F', 'font-size': 9.5, 'font-family': 'JetBrains Mono, monospace',
    });
    nLbl.textContent = `n=${d.n}`;
    svg.appendChild(nLbl);

    if (d.n === 0) {
      svg.appendChild(svgEl('rect', {
        x: cx - barW / 2, y: yScale(24), width: barW, height: yScale(20) - yScale(24),
        rx: 4, fill: '#EFECE4',
      }));
      return;
    }

    const isBest = bestDay && d.dow === bestDay.dow;
    const fill = isBest ? '#2D5A4C' : d.isWeekend ? '#C98218' : '#7B9B8E';
    const topY = yScale(d.mean);
    const bar = svgEl('rect', {
      x: cx - barW / 2, y: topY, width: barW, height: Math.max(4, yScale(yMin) - topY),
      rx: 5, fill, opacity: isBest ? 0.94 : 0.72,
    });
    svg.appendChild(bar);

    const val = svgEl('text', {
      x: cx, y: Math.max(13, topY - 6), 'text-anchor': 'middle',
      fill: '#1C1B18', 'font-size': 10.5, 'font-weight': 600, 'font-family': 'JetBrains Mono, monospace',
    });
    val.textContent = String(Math.round(d.mean));
    svg.appendChild(val);

    const hit = svgEl('rect', {
      x: cx - step / 2 + 2, y: pad.top, width: step - 4, height: plotH,
      fill: 'transparent',
    });
    attachHover(hit, `${d.full}${d.isWeekend ? ' (Weekend)' : ''}`, [
      `Mean: ${Math.round(d.mean)} / 100`,
      `Sessions: n = ${d.n}`,
      d.n > 1 ? `Range: ${Math.round(d.min)}–${Math.round(d.max)}` : 'Single session',
    ]);
    svg.appendChild(hit);
  });

  container.appendChild(svg);
}

// 3. Optimal Scheduling Heatmap (7 Days × 6 Time Blocks)
export function renderScheduleHeatmap(container, analysis) {
  container.innerHTML = '';
  const { heatmap, overall } = analysis;
  if (overall.n === 0) {
    container.innerHTML = '<div class="chart-empty">Your optimal meeting heatmap populates automatically as you log sessions.</div>';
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

  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Day by time-of-day heatmap' });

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
        fill: cell.n > 0 ? scoreColor(cell.mean) : '#F2EFE8',
        stroke: cell.n > 0 ? 'rgba(28,27,24,0.06)' : '#E6E1D8',
        'stroke-width': 1,
      });
      svg.appendChild(rect);

      if (cell.n > 0) {
        const darkText = cell.mean < 78;
        const val = svgEl('text', {
          x: x + cellW / 2, y: y + cellH / 2 + 4, 'text-anchor': 'middle',
          fill: darkText ? '#1C1B18' : '#FFFFFF',
          'font-size': 10.5, 'font-weight': 600, 'font-family': 'JetBrains Mono, monospace',
        });
        val.textContent = String(Math.round(cell.mean));
        svg.appendChild(val);

        attachHover(rect, `${cell.dayFull} · ${cell.blockLabel} (${cell.rangeLabel})`, [
          `Mean: ${Math.round(cell.mean)} / 100`,
          `Sessions: n = ${cell.n}`,
        ]);
      } else {
        attachHover(rect, `${cell.dayFull} · ${cell.blockLabel} (${cell.rangeLabel})`, ['No data yet']);
      }
    });
  });

  container.appendChild(svg);
}

// 4. Longitudinal Trend Chart (Scatter + 5-session rolling mean)
export function renderTrendChart(container, analysis) {
  container.innerHTML = '';
  const { trendPoints } = analysis;
  if (trendPoints.length < 2) {
    container.innerHTML = '<div class="chart-empty">Complete at least two sessions to see your trend line over time.</div>';
    return;
  }

  const W = 480;
  const H = 220;
  const pad = { top: 20, right: 16, bottom: 34, left: 36 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const yMin = 20;
  const yMax = 100;
  const yScale = (v) => pad.top + ((yMax - Math.max(yMin, Math.min(yMax, v))) / (yMax - yMin)) * plotH;
  const xScale = (i) => pad.left + (i / Math.max(1, trendPoints.length - 1)) * plotW;

  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Performance trend over time' });

  for (const tick of [20, 40, 60, 80, 100]) {
    const y = yScale(tick);
    svg.appendChild(svgEl('line', {
      x1: pad.left, y1: y, x2: W - pad.right, y2: y,
      stroke: tick === 20 ? '#D5CEC2' : '#ECE7DE', 'stroke-width': 1,
    }));
    const lbl = svgEl('text', {
      x: pad.left - 8, y: y + 4, 'text-anchor': 'end',
      fill: '#8E897F', 'font-size': 10.5, 'font-family': 'JetBrains Mono, monospace',
    });
    lbl.textContent = String(tick);
    svg.appendChild(lbl);
  }

  const rollPts = trendPoints.map((p, i) => ({ x: xScale(i), y: yScale(p.rolling) }));
  svg.appendChild(svgEl('path', {
    d: smoothPath(rollPts), fill: 'none', stroke: '#2D5A4C', 'stroke-width': 2.2, 'stroke-linecap': 'round',
  }));

  trendPoints.forEach((p, i) => {
    const dot = svgEl('circle', {
      cx: xScale(i), cy: yScale(p.score), r: 3.8,
      fill: '#FFFFFF', stroke: '#2D5A4C', 'stroke-width': 1.6, opacity: 0.9,
    });
    svg.appendChild(dot);
    attachHover(dot, `${p.testName} · ${p.dateLabel}`, [
      `Time: ${p.timeLabel}`,
      `Score: ${p.score} / 100`,
      `Rolling avg: ${Math.round(p.rolling)}`,
    ]);
  });

  // First, middle, last date labels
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
