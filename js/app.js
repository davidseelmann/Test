// Cadence — elevated mobile-first one-tap controller with native metrics & retroactive z-scores.
import { TEST_CATALOG, TEST_MAP, CONTEXT_TAGS, formatPrimaryValue } from './tests/catalog.js?v=4';
import { runPVTTest } from './tests/pvt.js?v=4';
import { runStroopTest } from './tests/stroop.js?v=4';
import { runSpatialTest } from './tests/spatial.js?v=4';
import { runNBackTest } from './tests/nback.js?v=4';
import { runTrailTest } from './tests/trail.js?v=4';
import {
  loadSessions,
  hydrateFromIndexedDB,
  createSessionRecord,
  saveSession,
  updateSessionTags,
  deleteSession,
  clearAllSessions,
  loadPrefs,
  savePrefs,
  exportJSON,
  exportCSV,
  importJSON,
  getStorageStatus,
  generateSampleSessions,
} from './storage.js?v=4';
import { fitExerciseDistributions, formatZ, formatZShort, zClass } from './stats.js?v=4';
import { analyzeSessions, timeBlockForHour } from './analysis.js?v=4';
import {
  renderCircadianChart,
  renderWeekdayChart,
  renderScheduleHeatmap,
  renderTrendChart,
  renderDistributionChart,
} from './charts.js?v=4';
import { setSoundEnabled } from './audio.js?v=4';
import { setHapticsEnabled } from './haptics.js?v=4';

const TEST_RUNNERS = {
  pvt: runPVTTest,
  stroop: runStroopTest,
  spatial: runSpatialTest,
  nback: runNBackTest,
  trail: runTrailTest,
};

const TEST_ICONS = {
  pvt: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  stroop: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9.5" cy="9.5" r="5"/><circle cx="15" cy="14.5" r="5"/></svg>`,
  spatial: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" fill="currentColor" fill-opacity="0.28"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" fill="currentColor" fill-opacity="0.28"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/></svg>`,
  nback: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><polyline points="3 3 3 8 8 8"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/></svg>`,
  trail: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="17" r="2.5"/><circle cx="12" cy="7" r="2.5"/><circle cx="18" cy="15" r="2.5"/><line x1="7.3" y1="14.8" x2="10.7" y2="9.2"/><line x1="13.5" y1="9" x2="16.5" y2="13"/></svg>`,
  analysis: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="6" y1="20" x2="6" y2="13"/><line x1="12" y1="20" x2="12" y2="5"/><line x1="18" y1="20" x2="18" y2="9"/></svg>`,
};

const appRoot = document.getElementById('app-root');
const soundToggle = document.getElementById('sound-toggle');
const toastRegion = document.getElementById('toast-region');

const state = {
  sessions: [],
  prefs: { soundEnabled: true },
  activeTestHandle: null,
  samplePreview: false,
  analysisFilterTest: 'all',
  analysisRangeDays: 0,
  circadianMode: 'blocks',
};

function showToast(message) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  toastRegion.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 200ms ease';
    setTimeout(() => el.remove(), 220);
  }, 1900);
}

function updateNav(active) {
  document.querySelectorAll('.bottom-tab').forEach((tab) => {
    const isActive = tab.dataset.nav === active;
    tab.classList.toggle('is-active', isActive);
    if (isActive) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
}

function cleanupActiveTest() {
  document.body.classList.remove('is-playing');
  if (state.activeTestHandle) {
    try {
      state.activeTestHandle.destroy();
    } catch { /* ignore */ }
    state.activeTestHandle = null;
  }
  const tip = document.getElementById('chart-tooltip');
  if (tip) tip.hidden = true;
}

function formatDateTime(ts) {
  const d = new Date(ts);
  const dateStr = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const timeStr = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return `${dateStr} · ${timeStr}`;
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildSparklineSvg(runs, accent) {
  const zs = runs.map((r) => r.z).filter((v) => Number.isFinite(v)).slice(-8);
  if (zs.length < 2) return '';
  const w = 50;
  const h = 16;
  const maxAbs = Math.max(1.2, ...zs.map((v) => Math.abs(v)));
  const xAt = (i) => 2 + (i / (zs.length - 1)) * (w - 4);
  const yAt = (z) => h / 2 - (z / maxAbs) * (h / 2 - 2.5);
  const d = zs.map((z, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(z).toFixed(1)}`).join(' ');
  const last = zs[zs.length - 1];
  const lx = xAt(zs.length - 1).toFixed(1);
  const ly = yAt(last).toFixed(1);
  return `
    <svg class="tile-spark" viewBox="0 0 ${w} ${h}" aria-hidden="true">
      <line x1="1" y1="${h / 2}" x2="${w - 1}" y2="${h / 2}" stroke="#E4DFD5" stroke-width="1" stroke-dasharray="2 2"/>
      <path d="${d}" fill="none" stroke="${accent}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.8"/>
      <circle cx="${lx}" cy="${ly}" r="2.2" fill="${last >= 0 ? '#177252' : '#B64B35'}"/>
    </svg>
  `;
}

// ==========================================================================
// 1. One-Tap Launcher View (#tests)
// ==========================================================================

function renderCatalogView() {
  cleanupActiveTest();
  updateNav('tests');
  appRoot.classList.remove('is-analysis');

  const now = new Date();
  const dayStr = now.toLocaleDateString(undefined, { weekday: 'short' });
  const timeStr = now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const total = state.sessions.length;
  const { enriched } = fitExerciseDistributions(state.sessions);
  const quickStats = total >= 3 ? analyzeSessions(state.sessions) : null;
  const statusRight = quickStats?.peakBlock
    ? `Peak ${quickStats.peakBlock.label}`
    : `${total} ${total === 1 ? 'run' : 'runs'}`;

  const tilesHtml = TEST_CATALOG.map((test) => {
    const runs = enriched.filter((s) => s.testId === test.id);
    const latest = runs.length ? runs[runs.length - 1] : null;
    let sub = test.hint;
    if (latest) {
      const metricStr = formatPrimaryValue(test.id, latest.primaryMetric);
      sub = Number.isFinite(latest.z) ? `${metricStr} · ${formatZShort(latest.z)}` : metricStr;
    }
    const spark = buildSparklineSvg(runs, test.accent);

    return `
      <button type="button" class="launcher-tile" id="card-${test.id}" data-launch="${test.id}">
        <div class="tile-top">
          <span class="tile-icon" style="background:${test.accentSoft};color:${test.accent}">
            ${TEST_ICONS[test.id]}
          </span>
          <div class="tile-top-right">
            <span class="tile-badge">${test.durationLabel}</span>
            ${spark}
          </div>
        </div>
        <div class="tile-body">
          <span class="tile-title">${test.name}</span>
          <span class="tile-sub ${latest ? 'mono' : ''}">${sub}</span>
        </div>
      </button>
    `;
  }).join('');

  appRoot.innerHTML = `
    <section class="launcher-view view-enter">
      <div class="launcher-status">
        <span class="mono">${dayStr} ${timeStr}</span>
        <span class="launcher-peak">${statusRight}</span>
      </div>

      <div class="launcher-grid" role="group" aria-label="Games and analysis">
        ${tilesHtml}
        <a href="#analysis" class="launcher-tile is-analysis-tile" id="card-analysis">
          <div class="tile-top">
            <span class="tile-icon is-sage">
              ${TEST_ICONS.analysis}
            </span>
            <span class="tile-badge">${total}</span>
          </div>
          <div class="tile-body">
            <span class="tile-title">Analysis</span>
            <span class="tile-sub">${total > 0 ? 'z-scores & peak' : 'View charts'}</span>
          </div>
        </a>
      </div>
    </section>
  `;

  appRoot.querySelectorAll('[data-launch]').forEach((tile) => {
    tile.addEventListener('click', () => {
      window.location.hash = `#test/${tile.dataset.launch}`;
    });
  });
}

// ==========================================================================
// 2. Direct One-Tap Test Runner (#test/<id>)
// ==========================================================================

function renderTestView(testId) {
  cleanupActiveTest();
  const test = TEST_MAP[testId];
  if (!test || !TEST_RUNNERS[testId]) {
    window.location.hash = '#tests';
    return;
  }
  updateNav('tests');
  appRoot.classList.remove('is-analysis');

  appRoot.innerHTML = `
    <section class="stage-shell view-enter">
      <div class="stage-topbar">
        <a href="#tests" class="back-link" id="stage-back-link" aria-label="Back">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="15 18 9 12 15 6" />
          </svg>
          <span>${test.name}</span>
        </a>
        <div class="stage-topbar-right">
          <span class="stage-progress-text" id="stage-progress-text">${test.durationLabel}</span>
          <button type="button" class="restart-btn" id="stage-restart-btn" aria-label="Restart" title="Restart">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <polyline points="3 3 3 8 8 8" />
            </svg>
          </button>
        </div>
      </div>
      <div class="stage-card" id="stage-card"></div>
    </section>
  `;

  const stageCard = appRoot.querySelector('#stage-card');
  const progressText = appRoot.querySelector('#stage-progress-text');
  const restartBtn = appRoot.querySelector('#stage-restart-btn');

  function startRun() {
    cleanupActiveTest();
    document.body.classList.add('is-playing');
    restartBtn.hidden = false;
    progressText.textContent = '';
    const runner = TEST_RUNNERS[testId];
    state.activeTestHandle = runner(stageCard, {
      onProgress: (text) => {
        if (progressText) progressText.textContent = text;
      },
      onComplete: (result) => {
        cleanupActiveTest();
        restartBtn.hidden = true;
        const record = createSessionRecord({
          testId,
          primaryMetric: result.primaryMetric,
          primaryUnit: result.primaryUnit,
          metrics: result.metrics,
          durationMs: result.durationMs,
        });
        state.sessions = saveSession(record);

        const { distributions, enriched } = fitExerciseDistributions(state.sessions);
        const savedEnriched = enriched.find((s) => s.id === record.id) || record;
        const dist = distributions[testId];
        showResult(savedEnriched, result.summaryItems, dist);
      },
    });
  }

  function showResult(record, summaryItems, dist) {
    progressText.textContent = 'Saved';
    const hasZ = Number.isFinite(record.z);
    const deltaHtml = hasZ
      ? `<span class="result-delta ${zClass(record.z)}">${formatZ(record.z)}</span>`
      : `<span class="result-delta is-flat">1st run</span>`;

    const gaugeHtml = hasZ ? (() => {
      const clamped = Math.max(-2, Math.min(2, record.z));
      const pct = ((clamped + 2) / 4) * 100;
      return `
        <div class="z-gauge" aria-label="Position relative to baseline">
          <div class="z-gauge-track">
            <span class="z-gauge-mid"></span>
            <span class="z-gauge-marker ${zClass(record.z)}" style="left:${pct.toFixed(1)}%"></span>
          </div>
          <div class="z-gauge-labels">
            <span>−2σ</span>
            <span>μ</span>
            <span>+2σ</span>
          </div>
        </div>
      `;
    })() : '';

    const distLine = dist.n >= 2
      ? `${dist.modelLabel} · μ ${dist.centerFormatted} · n=${dist.n}`
      : `${dist.modelLabel} · n=${dist.n}`;

    const metricsHtml = summaryItems.map((m) => `
      <div class="metric-cell">
        <span class="metric-cell-label">${m.label}</span>
        <span class="metric-cell-value">${m.value}</span>
      </div>
    `).join('');

    const tagsHtml = CONTEXT_TAGS.map((t) => `
      <button type="button" class="tag-pill" data-tag="${t.id}" aria-pressed="false">${t.label}</button>
    `).join('');

    stageCard.innerHTML = `
      <div class="result-view">
        <div class="result-hero">
          <div class="result-score-num">${formatPrimaryValue(record.testId, record.primaryMetric)}</div>
          <div class="result-meta-row">
            ${deltaHtml}
            <span class="result-timestamp">${timeBlockForHour(record.localHour).label}</span>
          </div>
          ${gaugeHtml}
          <div class="result-dist-line mono">${distLine}</div>
        </div>

        <div class="result-metrics-grid">
          ${metricsHtml}
        </div>

        <div class="tags-section">
          <div class="tag-pills" id="result-tag-pills">
            ${tagsHtml}
          </div>
        </div>

        <div class="result-actions">
          <button type="button" class="btn btn-primary" id="result-again-btn">Again</button>
          <a href="#tests" class="btn btn-secondary" id="result-home-btn">Home</a>
          <a href="#analysis" class="btn btn-ghost" id="result-analysis-btn">Analysis</a>
        </div>
      </div>
    `;

    const selectedTags = new Set();
    stageCard.querySelectorAll('.tag-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.tag;
        if (selectedTags.has(id)) {
          selectedTags.delete(id);
          btn.classList.remove('is-selected');
          btn.setAttribute('aria-pressed', 'false');
        } else {
          selectedTags.add(id);
          btn.classList.add('is-selected');
          btn.setAttribute('aria-pressed', 'true');
        }
        state.sessions = updateSessionTags(record.id, [...selectedTags]);
      });
    });

    stageCard.querySelector('#result-again-btn').addEventListener('click', startRun);
  }

  restartBtn.addEventListener('click', startRun);
  startRun();
}

// ==========================================================================
// 3. Streamlined Analysis View (#analysis)
// ==========================================================================

function renderAnalysisView() {
  cleanupActiveTest();
  updateNav('analysis');
  appRoot.classList.add('is-analysis');

  const sourceSessions = state.samplePreview ? generateSampleSessions() : state.sessions;
  const analysis = analyzeSessions(sourceSessions, {
    testFilter: state.analysisFilterTest,
    rangeDays: state.analysisRangeDays,
  });
  const storage = getStorageStatus();

  const filterPillsHtml = [
    { id: 'all', label: 'All' },
    ...TEST_CATALOG.map((t) => ({ id: t.id, label: t.shortName })),
  ].map((p) => `
    <button type="button" class="filter-pill ${state.analysisFilterTest === p.id ? 'is-active' : ''}" data-filter="${p.id}">
      ${p.label}
    </button>
  `).join('');

  const sampleBannerHtml = state.samplePreview ? `
    <div class="sample-banner" id="sample-preview-banner">
      <span>Sample data · real data untouched</span>
      <button type="button" class="btn btn-secondary btn-sm" id="exit-sample-btn">Exit</button>
    </div>
  ` : '';

  const hasAnyRuns = analysis.filtered.length > 0;

  let bodyHtml = '';
  if (!hasAnyRuns) {
    bodyHtml = `
      <div class="empty-state">
        <h2>No runs yet</h2>
        <div class="empty-actions">
          <a href="#tests" class="btn btn-primary">Play</a>
          <button type="button" class="btn btn-secondary" id="empty-sample-btn">Sample</button>
        </div>
      </div>
    `;
  } else {
    const activeDist = analysis.activeDistribution;
    const peakVal = analysis.peakBlock ? analysis.peakBlock.label : '—';
    const peakSub = analysis.peakBlock ? `${analysis.peakBlock.shortRange} · ${formatZShort(analysis.peakBlock.mean)}` : 'Need 2+';

    const dayVal = analysis.bestDay ? analysis.bestDay.short : '—';
    const daySub = analysis.bestDay ? formatZShort(analysis.bestDay.mean) : 'Need 2+';

    const thirdKicker = activeDist ? activeDist.modelLabel : 'Runs';
    const thirdVal = activeDist ? activeDist.centerFormatted : String(analysis.overall.totalRuns);
    const thirdSub = activeDist ? `n=${activeDist.n}` : `${analysis.overall.n} scored`;

    const guidanceHtml = analysis.guidance.length ? `
      <section class="guidance-panel" aria-label="Insights">
        <ul class="guidance-list">
          ${analysis.guidance.map((g) => `
            <li class="guidance-item">
              <span class="guidance-item-title">${g.title}</span>
              <span class="guidance-item-text">${g.text}</span>
            </li>
          `).join('')}
        </ul>
      </section>
    ` : '';

    const distCardHtml = activeDist ? `
      <article class="chart-card" id="dist-card">
        <div class="chart-card-head">
          <h2>${TEST_MAP[activeDist.testId].name} · ${activeDist.modelLabel}</h2>
          <span class="duration-label">μ ${activeDist.centerFormatted} · n=${activeDist.n}</span>
        </div>
        <div class="chart-container" id="chart-dist"></div>
      </article>
    ` : '';

    const domainRowsHtml = analysis.domainStats.map((d) => {
      const dist = d.dist;
      const centerText = dist.n > 0 ? dist.centerFormatted : '—';
      const metaRight = dist.n >= 2
        ? `μ ${centerText} · n=${dist.n}${d.bestBlock ? ` · ${d.bestBlock.label}` : ''}`
        : (dist.n === 1 ? `${centerText} · n=1` : '—');
      return `
        <button type="button" class="dist-summary-row" data-select-dist="${d.test.id}">
          <div class="dist-summary-left">
            <span class="domain-dot" style="background:${d.test.accent}"></span>
            <span class="domain-row-name">${d.test.shortName}</span>
            <span class="dist-model-tag">${dist.modelLabel}</span>
          </div>
          <span class="domain-row-meta">${metaRight}</span>
        </button>
      `;
    }).join('');

    const tagImpactHtml = analysis.tagImpacts.length ? `
      <div class="tag-impact-list">
        ${analysis.tagImpacts.map((t) => {
          const pct = Math.min(48, Math.abs(t.delta) * 28);
          const isPos = t.delta >= 0;
          return `
            <div class="tag-impact-row">
              <span class="tag-impact-name">${t.label}</span>
              <div class="tag-impact-track">
                <div class="tag-impact-center"></div>
                <div class="tag-impact-bar ${isPos ? 'is-pos' : 'is-neg'}"
                  style="${isPos ? `left:50%;width:${pct.toFixed(1)}%` : `right:50%;width:${pct.toFixed(1)}%`}"></div>
              </div>
              <span class="tag-impact-delta ${isPos ? 'is-pos' : 'is-neg'}">${formatZShort(t.delta)} (${t.n})</span>
            </div>
          `;
        }).join('')}
      </div>
    ` : '<div class="chart-empty">No tags yet</div>';

    const recentRows = [...analysis.filtered].reverse().slice(0, 40).map((s) => {
      const test = TEST_MAP[s.testId];
      const tags = (s.tags || []).map((id) => `<span class="mini-tag">${id.replace('-', ' ')}</span>`).join('');
      const zCellClass = Number.isFinite(s.z) ? zClass(s.z) : 'is-flat';
      return `
        <tr>
          <td class="mono" style="white-space:nowrap;font-size:0.78rem;">${formatDateTime(s.timestamp)}</td>
          <td>
            <span style="display:inline-flex;align-items:center;gap:6px;">
              <span class="domain-dot" style="background:${test?.accent || '#255345'}"></span>
              ${test?.shortName || s.testId}
            </span>
          </td>
          <td class="mono" style="font-weight:600;">${formatPrimaryValue(s.testId, s.primaryMetric)}</td>
          <td class="mono z-cell ${zCellClass}">${Number.isFinite(s.z) ? formatZ(s.z) : '—'}</td>
          <td><div class="table-tags">${tags || ''}</div></td>
          <td style="text-align:right;">
            ${state.samplePreview ? '' : `
              <button type="button" class="row-delete-btn" data-delete-id="${s.id}" aria-label="Delete" title="Delete">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                </svg>
              </button>
            `}
          </td>
        </tr>
      `;
    }).join('');

    bodyHtml = `
      <div class="insights-grid">
        <div class="insight-card">
          <span class="insight-kicker">Peak</span>
          <div class="insight-value">${peakVal}</div>
          <div class="insight-detail mono">${peakSub}</div>
        </div>
        <div class="insight-card">
          <span class="insight-kicker">Best Day</span>
          <div class="insight-value">${dayVal}</div>
          <div class="insight-detail mono">${daySub}</div>
        </div>
        <div class="insight-card">
          <span class="insight-kicker">${thirdKicker}</span>
          <div class="insight-value mono">${thirdVal}</div>
          <div class="insight-detail mono">${thirdSub}</div>
        </div>
      </div>

      ${guidanceHtml}

      <div class="charts-stack">
        ${distCardHtml}

        <article class="chart-card">
          <div class="chart-card-head">
            <h2>Time of day (z)</h2>
            <div class="mode-toggle" role="group" aria-label="Chart granularity">
              <button type="button" id="mode-blocks-btn" class="${state.circadianMode === 'blocks' ? 'is-active' : ''}">Blocks</button>
              <button type="button" id="mode-hours-btn" class="${state.circadianMode === 'hours' ? 'is-active' : ''}">Hourly</button>
            </div>
          </div>
          <div class="chart-container" id="chart-circadian"></div>
        </article>

        <div class="charts-two-col">
          <article class="chart-card">
            <div class="chart-card-head">
              <h2>By day (z)</h2>
            </div>
            <div class="chart-container" id="chart-weekday"></div>
          </article>

          <article class="chart-card">
            <div class="chart-card-head">
              <h2>Trend (z)</h2>
            </div>
            <div class="chart-container" id="chart-trend"></div>
          </article>
        </div>

        <article class="chart-card">
          <div class="chart-card-head">
            <h2>Heatmap (z)</h2>
            <div class="heatmap-scale" aria-hidden="true">
              <span>−σ</span>
              <span class="heatmap-scale-bar">
                <span style="background:rgb(214,152,134)"></span>
                <span style="background:rgb(235,233,226)"></span>
                <span style="background:rgb(140,162,151)"></span>
                <span style="background:rgb(37,83,69)"></span>
              </span>
              <span>+σ</span>
            </div>
          </div>
          <div class="heatmap-wrap">
            <div class="chart-container" id="chart-heatmap"></div>
          </div>
        </article>

        <div class="charts-two-col">
          <article class="chart-card">
            <div class="chart-card-head">
              <h2>Distributions</h2>
            </div>
            <div class="domain-bars">${domainRowsHtml}</div>
          </article>

          <article class="chart-card">
            <div class="chart-card-head">
              <h2>Tags (Δz)</h2>
            </div>
            ${tagImpactHtml}
          </article>
        </div>
      </div>

      <section class="history-card">
        <div class="history-head">
          <h2>History</h2>
          <span class="duration-label">${analysis.filtered.length}</span>
        </div>
        <div class="table-scroll">
          <table class="history-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Game</th>
                <th>Metric</th>
                <th>z</th>
                <th>Tags</th>
                <th></th>
              </tr>
            </thead>
            <tbody>${recentRows}</tbody>
          </table>
        </div>
      </section>
    `;
  }

  appRoot.innerHTML = `
    <section class="view-enter">
      <div class="analysis-header">
        <h1>Analysis</h1>
        <button type="button" class="btn ${state.samplePreview ? 'btn-primary' : 'btn-secondary'} btn-sm" id="sample-toggle-btn">
          ${state.samplePreview ? 'Sample on' : 'Sample'}
        </button>
      </div>

      ${sampleBannerHtml}

      <div class="filter-bar">
        <div class="filter-pills" role="group" aria-label="Filter">
          ${filterPillsHtml}
        </div>
        <select class="filter-select" id="range-select" aria-label="Range">
          <option value="0" ${state.analysisRangeDays === 0 ? 'selected' : ''}>All</option>
          <option value="30" ${state.analysisRangeDays === 30 ? 'selected' : ''}>30d</option>
          <option value="7" ${state.analysisRangeDays === 7 ? 'selected' : ''}>7d</option>
        </select>
      </div>

      ${bodyHtml}

      <section class="data-card" aria-label="Data">
        <div class="data-header-row">
          <h2>Data</h2>
          <span class="data-inline-status mono">Local ${storage.totalSessions} · Cookie ${storage.cookieSessionCount} · ${storage.idbActive ? 'IDB' : 'No IDB'}</span>
        </div>
        <div class="data-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="export-json-btn">JSON</button>
          <button type="button" class="btn btn-secondary btn-sm" id="export-csv-btn">CSV</button>
          <button type="button" class="btn btn-secondary btn-sm" id="import-json-btn">Import</button>
          <input type="file" id="import-file-input" accept="application/json,.json" hidden />
          <button type="button" class="btn btn-danger-ghost btn-sm" id="clear-data-btn">Clear</button>
        </div>
      </section>
    </section>
  `;

  if (hasAnyRuns) {
    if (analysis.activeDistribution) {
      renderDistributionChart(appRoot.querySelector('#chart-dist'), analysis.activeDistribution);
    }
    renderCircadianChart(appRoot.querySelector('#chart-circadian'), analysis, state.circadianMode);
    renderWeekdayChart(appRoot.querySelector('#chart-weekday'), analysis);
    renderTrendChart(appRoot.querySelector('#chart-trend'), analysis);
    renderScheduleHeatmap(appRoot.querySelector('#chart-heatmap'), analysis);

    appRoot.querySelector('#mode-blocks-btn')?.addEventListener('click', () => {
      state.circadianMode = 'blocks';
      renderAnalysisView();
    });
    appRoot.querySelector('#mode-hours-btn')?.addEventListener('click', () => {
      state.circadianMode = 'hours';
      renderAnalysisView();
    });

    appRoot.querySelectorAll('[data-select-dist]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.analysisFilterTest = btn.dataset.selectDist;
        renderAnalysisView();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    appRoot.querySelectorAll('[data-delete-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.sessions = deleteSession(btn.dataset.deleteId);
        showToast('Deleted');
        renderAnalysisView();
      });
    });
  }

  appRoot.querySelectorAll('[data-filter]').forEach((pill) => {
    pill.addEventListener('click', () => {
      state.analysisFilterTest = pill.dataset.filter;
      renderAnalysisView();
    });
  });

  appRoot.querySelector('#range-select')?.addEventListener('change', (e) => {
    state.analysisRangeDays = Number(e.target.value);
    renderAnalysisView();
  });

  const toggleSample = () => {
    state.samplePreview = !state.samplePreview;
    renderAnalysisView();
  };
  appRoot.querySelector('#sample-toggle-btn')?.addEventListener('click', toggleSample);
  appRoot.querySelector('#exit-sample-btn')?.addEventListener('click', toggleSample);
  appRoot.querySelector('#empty-sample-btn')?.addEventListener('click', () => {
    state.samplePreview = true;
    renderAnalysisView();
  });

  appRoot.querySelector('#export-json-btn')?.addEventListener('click', () => {
    if (state.sessions.length === 0) {
      showToast('Nothing to export');
      return;
    }
    const { enriched } = fitExerciseDistributions(state.sessions);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadFile(`cadence-${stamp}.json`, exportJSON(enriched), 'application/json');
    showToast('Exported JSON');
  });

  appRoot.querySelector('#export-csv-btn')?.addEventListener('click', () => {
    if (state.sessions.length === 0) {
      showToast('Nothing to export');
      return;
    }
    const { enriched } = fitExerciseDistributions(state.sessions);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadFile(`cadence-${stamp}.csv`, exportCSV(enriched), 'text/csv');
    showToast('Exported CSV');
  });

  const fileInput = appRoot.querySelector('#import-file-input');
  appRoot.querySelector('#import-json-btn')?.addEventListener('click', () => fileInput.click());
  fileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = importJSON(await file.text());
      state.sessions = res.sessions;
      state.samplePreview = false;
      showToast(`Imported ${res.added}`);
      renderAnalysisView();
    } catch {
      showToast('Invalid file');
    }
  });

  appRoot.querySelector('#clear-data-btn')?.addEventListener('click', () => {
    if (state.sessions.length === 0) {
      showToast('Already empty');
      return;
    }
    if (window.confirm(`Clear ${state.sessions.length} saved runs?`)) {
      state.sessions = clearAllSessions();
      state.samplePreview = false;
      showToast('Cleared');
      renderAnalysisView();
    }
  });
}

// ==========================================================================
// Router & Bootstrap
// ==========================================================================

function route() {
  const hash = (window.location.hash || '#tests').trim();
  if (hash === '#analysis') {
    renderAnalysisView();
    window.scrollTo({ top: 0, behavior: 'auto' });
    return;
  }
  if (hash.startsWith('#test/')) {
    const testId = hash.slice('#test/'.length).split('?')[0];
    renderTestView(testId);
    window.scrollTo({ top: 0, behavior: 'auto' });
    return;
  }
  renderCatalogView();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function initSoundToggle() {
  const apply = (on) => {
    setSoundEnabled(on);
    setHapticsEnabled(on);
    soundToggle.setAttribute('aria-pressed', String(on));
  };
  apply(state.prefs.soundEnabled);
  soundToggle.addEventListener('click', () => {
    state.prefs.soundEnabled = !state.prefs.soundEnabled;
    apply(state.prefs.soundEnabled);
    savePrefs(state.prefs);
    showToast(state.prefs.soundEnabled ? 'Sound on' : 'Muted');
  });
}

function init() {
  state.prefs = loadPrefs();
  state.sessions = loadSessions();
  initSoundToggle();

  window.addEventListener('hashchange', route);
  route();

  hydrateFromIndexedDB().then(({ updated, sessions }) => {
    if (updated) {
      state.sessions = sessions;
      showToast('Backup restored');
      route();
    }
  });
}

init();
