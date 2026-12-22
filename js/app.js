// Main application shell, hash router, test runner, and analysis view controller.
import { TEST_CATALOG, TEST_MAP, CONTEXT_TAGS, formatPrimaryValue } from './tests/catalog.js';
import { runPVTTest } from './tests/pvt.js';
import { runStroopTest } from './tests/stroop.js';
import { runSpatialTest } from './tests/spatial.js';
import { runNBackTest } from './tests/nback.js';
import { runTrailTest } from './tests/trail.js';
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
} from './storage.js';
import { analyzeSessions, timeBlockForHour } from './analysis.js';
import {
  renderCircadianChart,
  renderWeekdayChart,
  renderScheduleHeatmap,
  renderTrendChart,
} from './charts.js';
import { setSoundEnabled } from './audio.js';

const TEST_RUNNERS = {
  pvt: runPVTTest,
  stroop: runStroopTest,
  spatial: runSpatialTest,
  nback: runNBackTest,
  trail: runTrailTest,
};

const appRoot = document.getElementById('app-root');
const soundToggle = document.getElementById('sound-toggle');
const footerCount = document.getElementById('footer-session-count');
const toastRegion = document.getElementById('toast-region');

let state = {
  sessions: [],
  prefs: { soundEnabled: true },
  activeTestHandle: null,
  samplePreview: false,
  analysisFilterTest: 'all',
  analysisRangeDays: 0,
  circadianMode: 'blocks', // blocks | hours
};

function showToast(message) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  toastRegion.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 220ms ease';
    setTimeout(() => el.remove(), 240);
  }, 2400);
}

function updateFooterCount() {
  const n = state.sessions.length;
  footerCount.textContent = `${n} ${n === 1 ? 'session' : 'sessions'} logged`;
}

function updateNav(active) {
  document.querySelectorAll('.nav-link').forEach((link) => {
    const isActive = link.dataset.nav === active;
    link.classList.toggle('is-active', isActive);
    if (isActive) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

function cleanupActiveTest() {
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
  const dateStr = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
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

// ==========================================================================
// 1. Tests Catalog View (#tests)
// ==========================================================================

function renderCatalogView() {
  cleanupActiveTest();
  updateNav('tests');
  updateFooterCount();

  const now = new Date();
  const block = timeBlockForHour(now.getHours());
  const timeStr = now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const dayStr = now.toLocaleDateString(undefined, { weekday: 'long' });

  const quickStats = state.sessions.length >= 3 ? analyzeSessions(state.sessions) : null;
  const peakText = quickStats?.peakBlock
    ? `${quickStats.peakBlock.label} (${quickStats.peakBlock.rangeLabel})`
    : 'Log a few sessions';

  const cardsHtml = TEST_CATALOG.map((test) => {
    const testSessions = state.sessions.filter((s) => s.testId === test.id);
    const latest = testSessions.length ? testSessions[testSessions.length - 1] : null;
    const avgScore = testSessions.length
      ? Math.round(testSessions.reduce((a, b) => a + b.score, 0) / testSessions.length)
      : null;

    return `
      <button type="button" class="test-card" id="card-${test.id}" data-launch="${test.id}">
        <div class="test-card-top">
          <div class="test-card-meta">
            <span class="domain-label">
              <span class="domain-dot" style="background:${test.accent}"></span>
              ${test.domain}
            </span>
            <span class="duration-label">${test.durationLabel}</span>
          </div>
          <h2>${test.name}</h2>
          <p>${test.description}</p>
        </div>
        <div class="test-card-footer">
          <div class="card-stat">
            <span class="card-stat-label">${latest ? `Last · ${testSessions.length} ${testSessions.length === 1 ? 'run' : 'runs'}` : 'Baseline'}</span>
            <span class="card-stat-value ${latest ? '' : 'is-empty'}">
              ${latest ? `${formatPrimaryValue(test.id, latest.primaryMetric)} (${avgScore} avg)` : 'Not tested yet'}
            </span>
          </div>
          <span class="card-action">
            Start
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="5" y1="12" x2="19" y2="12" />
              <polyline points="12 5 19 12 12 19" />
            </svg>
          </span>
        </div>
      </button>
    `;
  }).join('');

  appRoot.innerHTML = `
    <section class="view-enter">
      <div class="catalog-hero">
        <h1>Measure your sharpest hours.</h1>
        <p class="catalog-lead">
          Brief, independent cognitive checks you can drop in for anytime — one test takes under a minute. Over days and weeks, Cadence maps how your attention, speed, and memory shift across the clock.
        </p>
      </div>

      <div class="context-strip" aria-label="Current session context">
        <div class="context-strip-metrics">
          <div class="strip-item">
            <span class="strip-label">Now</span>
            <span class="strip-value">${dayStr}, ${timeStr}</span>
          </div>
          <div class="strip-item">
            <span class="strip-label">Window</span>
            <span class="strip-value">${block.label}</span>
          </div>
          <div class="strip-item">
            <span class="strip-label">Logged</span>
            <span class="strip-value">${state.sessions.length} ${state.sessions.length === 1 ? 'session' : 'sessions'}</span>
          </div>
          <div class="strip-item">
            <span class="strip-label">Peak so far</span>
            <span class="strip-value is-insight">${peakText}</span>
          </div>
        </div>
        <a href="#analysis" class="strip-cta" id="catalog-analysis-cta">
          Open Analysis
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </a>
      </div>

      <div class="test-grid">
        ${cardsHtml}
      </div>

      <aside class="science-section">
        <h3>Why five short tests?</h3>
        <p>
          Alertness, working memory, and executive control do not always peak at the exact same hour. Raw reaction speed often sharpens quickly in the morning, while visuospatial memory and flexible task-switching can stay resilient later in the day. Testing any single task whenever you have 30 seconds builds a realistic map you can actually plan meetings and presentations around.
        </p>
      </aside>
    </section>
  `;

  appRoot.querySelectorAll('[data-launch]').forEach((card) => {
    card.addEventListener('click', () => {
      window.location.hash = `#test/${card.dataset.launch}`;
    });
  });
}

// ==========================================================================
// 2. Test Runner View (#test/<id>)
// ==========================================================================

function renderTestView(testId) {
  cleanupActiveTest();
  const test = TEST_MAP[testId];
  if (!test || !TEST_RUNNERS[testId]) {
    window.location.hash = '#tests';
    return;
  }
  updateNav('tests');

  appRoot.innerHTML = `
    <section class="stage-shell view-enter">
      <div class="stage-topbar">
        <a href="#tests" class="back-link" id="stage-back-link">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="15 18 9 12 15 6" />
          </svg>
          All tests
        </a>
        <span class="stage-progress-text" id="stage-progress-text">${test.durationLabel}</span>
      </div>
      <div class="stage-card" id="stage-card"></div>
    </section>
  `;

  const stageCard = appRoot.querySelector('#stage-card');
  const progressText = appRoot.querySelector('#stage-progress-text');

  function showIntro() {
    cleanupActiveTest();
    progressText.textContent = test.durationLabel;
    stageCard.innerHTML = `
      <div class="test-intro">
        <div class="test-intro-header">
          <span class="domain-label">
            <span class="domain-dot" style="background:${test.accent}"></span>
            ${test.domain}
          </span>
          <h1>${test.name}</h1>
          <p class="test-intro-desc">${test.description}</p>
        </div>

        <div class="intro-instructions">
          <span class="intro-instructions-title">How it works</span>
          <p>${test.instructions}</p>
        </div>

        <p class="intro-science">${test.scienceBrief}</p>

        <div class="intro-actions">
          <span class="shortcut-hint">
            <span class="kbd">${test.shortcutHint}</span>
          </span>
          <button type="button" class="btn btn-primary btn-lg" id="start-test-btn">
            Begin test
          </button>
        </div>
      </div>
    `;

    stageCard.querySelector('#start-test-btn').addEventListener('click', startRun);
  }

  function startRun() {
    cleanupActiveTest();
    progressText.textContent = 'Starting…';
    const runner = TEST_RUNNERS[testId];
    state.activeTestHandle = runner(stageCard, {
      onProgress: (text) => {
        if (progressText) progressText.textContent = text;
      },
      onComplete: (result) => {
        cleanupActiveTest();
        // Compare against previous baseline for this test before saving
        const prior = state.sessions.filter((s) => s.testId === testId);
        const priorAvg = prior.length
          ? prior.reduce((a, b) => a + b.score, 0) / prior.length
          : null;

        const record = createSessionRecord({
          testId,
          score: result.score,
          primaryMetric: result.primaryMetric,
          primaryUnit: result.primaryUnit,
          metrics: result.metrics,
          durationMs: result.durationMs,
        });
        state.sessions = saveSession(record);
        updateFooterCount();
        showResult(record, result.summaryItems, priorAvg);
      },
    });
  }

  function showResult(record, summaryItems, priorAvg) {
    progressText.textContent = 'Saved to browser';
    const delta = priorAvg !== null ? Math.round(record.score - priorAvg) : null;
    let deltaHtml = '<span class="result-delta is-flat">First baseline saved</span>';
    if (delta !== null) {
      if (delta > 0) deltaHtml = `<span class="result-delta is-up">+${delta} vs your avg</span>`;
      else if (delta < 0) deltaHtml = `<span class="result-delta is-down">${delta} vs your avg</span>`;
      else deltaHtml = '<span class="result-delta is-flat">Matches your avg</span>';
    }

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
        <div class="result-header">
          <div class="result-title-group">
            <span class="result-kicker">${test.domain}</span>
            <h1>${test.name} complete</h1>
            <p class="result-timestamp">${formatDateTime(record.timestamp)} · ${timeBlockForHour(record.localHour).label} window</p>
          </div>
          <div class="result-score-block">
            <div class="result-score-num">${record.score}</div>
            <div class="result-score-label">Performance Index</div>
            ${deltaHtml}
          </div>
        </div>

        <div class="result-metrics-grid">
          ${metricsHtml}
        </div>

        <div class="tags-section">
          <div class="tags-label">Optional context <span>— tap any that apply to enrich your analysis</span></div>
          <div class="tag-pills" id="result-tag-pills">
            ${tagsHtml}
          </div>
        </div>

        <div class="result-actions">
          <button type="button" class="btn btn-primary" id="result-again-btn">Run again</button>
          <a href="#analysis" class="btn btn-secondary" id="result-analysis-btn">View Analysis</a>
          <a href="#tests" class="btn btn-ghost" id="result-home-btn">Another test</a>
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

  showIntro();
}

// ==========================================================================
// 3. Analysis View (#analysis)
// ==========================================================================

function renderAnalysisView() {
  cleanupActiveTest();
  updateNav('analysis');
  updateFooterCount();

  const sourceSessions = state.samplePreview ? generateSampleSessions() : state.sessions;
  const analysis = analyzeSessions(sourceSessions, {
    testFilter: state.analysisFilterTest,
    rangeDays: state.analysisRangeDays,
  });
  const storage = getStorageStatus();

  const filterPillsHtml = [
    { id: 'all', label: 'All tests' },
    ...TEST_CATALOG.map((t) => ({ id: t.id, label: t.shortName })),
  ].map((p) => `
    <button type="button" class="filter-pill ${state.analysisFilterTest === p.id ? 'is-active' : ''}" data-filter="${p.id}">
      ${p.label}
    </button>
  `).join('');

  const sampleBannerHtml = state.samplePreview ? `
    <div class="sample-banner" id="sample-preview-banner">
      <span><strong>Sample Preview Mode</strong> — viewing 64 illustrative sessions to preview insights and charts. Your real browser data (${state.sessions.length} ${state.sessions.length === 1 ? 'session' : 'sessions'}) is untouched.</span>
      <button type="button" class="btn btn-secondary btn-sm" id="exit-sample-btn">Exit preview</button>
    </div>
  ` : '';

  const hasData = analysis.overall.n > 0;

  let bodyHtml = '';
  if (!hasData) {
    bodyHtml = `
      <div class="empty-state">
        <h2>No sessions ${state.analysisFilterTest === 'all' ? 'logged yet' : 'for this filter'}</h2>
        <p>
          Complete a quick 30-second test at a few different times of day to unlock your circadian curve, weekday rhythm, and scheduling recommendations.
        </p>
        <div class="empty-actions">
          <a href="#tests" class="btn btn-primary">Take a test</a>
          <button type="button" class="btn btn-secondary" id="empty-sample-btn">Preview with sample data</button>
        </div>
      </div>
    `;
  } else {
    const conf = analysis.confidence;
    const peakBlockVal = analysis.peakBlock ? `${analysis.peakBlock.label}` : '—';
    const peakBlockDetail = analysis.peakBlock
      ? `${analysis.peakBlock.rangeLabel} · avg ${Math.round(analysis.peakBlock.mean)} (n=${analysis.peakBlock.n})`
      : 'Need more sessions';

    const bestDayVal = analysis.bestDay ? analysis.bestDay.full : '—';
    let bestDayDetail = analysis.bestDay ? `Avg ${Math.round(analysis.bestDay.mean)} (n=${analysis.bestDay.n})` : 'Test across more days';
    if (analysis.weekdayVsWeekend.weekday.n >= 2 && analysis.weekdayVsWeekend.weekend.n >= 2) {
      bestDayDetail += ` · Wkday ${Math.round(analysis.weekdayVsWeekend.weekday.mean)} vs Wkend ${Math.round(analysis.weekdayVsWeekend.weekend.mean)}`;
    }

    const rhythmVal = analysis.chronotype || `${Math.round(analysis.overall.mean)} avg index`;
    const rhythmDetail = analysis.overall.n >= 2
      ? `Median ${Math.round(analysis.overall.median)} · Best ${Math.round(analysis.overall.max)} across ${analysis.overall.n} sessions`
      : '1 session recorded so far';

    const guidanceHtml = analysis.guidance.length ? `
      <section class="guidance-panel" aria-label="Scheduling guidance">
        <h2>Planning guidance</h2>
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

    const domainBarsHtml = analysis.domainStats.map((d) => `
      <div class="domain-row">
        <div class="domain-row-top">
          <span class="domain-row-name">
            <span class="domain-dot" style="background:${d.test.accent}"></span>
            ${d.test.shortName} <span style="color:var(--ink-muted);font-weight:400;font-size:0.78rem;">${d.test.domain}</span>
          </span>
          <span class="domain-row-meta">
            ${d.n > 0 ? `${Math.round(d.mean)} avg · n=${d.n}${d.bestBlock ? ` · Peak ${d.bestBlock.label}` : ''}` : 'No runs'}
          </span>
        </div>
        <div class="domain-bar-track">
          <div class="domain-bar-fill" style="width:${d.n > 0 ? Math.round(d.mean) : 0}%;background:${d.test.accent};opacity:${d.n > 0 ? 0.85 : 0};"></div>
        </div>
      </div>
    `).join('');

    const tagImpactHtml = analysis.tagImpacts.length ? `
      <div class="tag-impact-list">
        ${analysis.tagImpacts.map((t) => {
          const pct = Math.min(48, Math.abs(t.delta) * 3.2);
          const isPos = t.delta >= 0;
          return `
            <div class="tag-impact-row">
              <span class="tag-impact-name">${t.label}</span>
              <div class="tag-impact-track">
                <div class="tag-impact-center"></div>
                <div class="tag-impact-bar ${isPos ? 'is-pos' : 'is-neg'}"
                  style="${isPos ? `left:50%;width:${pct.toFixed(1)}%` : `right:50%;width:${pct.toFixed(1)}%`}"></div>
              </div>
              <span class="tag-impact-delta ${isPos ? 'is-pos' : 'is-neg'}">${isPos ? '+' : ''}${Math.round(t.delta)} (n=${t.n})</span>
            </div>
          `;
        }).join('')}
      </div>
    ` : '<div class="chart-empty" style="min-height:110px;">Tag sessions after completing a test (e.g., Caffeinated, Well-rested, Post-meal) to compare their impact.</div>';

    // History table (most recent 40 rows)
    const recentRows = [...analysis.filtered].reverse().slice(0, 40).map((s) => {
      const test = TEST_MAP[s.testId];
      const tags = (s.tags || []).map((id) => `<span class="mini-tag">${id.replace('-', ' ')}</span>`).join('');
      return `
        <tr>
          <td class="mono" style="white-space:nowrap;font-size:0.8rem;">${formatDateTime(s.timestamp)}</td>
          <td>
            <span style="display:inline-flex;align-items:center;gap:7px;">
              <span class="domain-dot" style="background:${test?.accent || '#2D5A4C'}"></span>
              ${test?.shortName || s.testId}
            </span>
          </td>
          <td class="mono" style="font-weight:600;">${s.score}</td>
          <td class="mono" style="color:var(--ink-secondary);">${formatPrimaryValue(s.testId, s.primaryMetric)}</td>
          <td><div class="table-tags">${tags || '<span style="color:var(--ink-muted)">—</span>'}</div></td>
          <td style="text-align:right;">
            ${state.samplePreview ? '' : `
              <button type="button" class="row-delete-btn" data-delete-id="${s.id}" aria-label="Delete session" title="Delete session">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                  <path d="M10 11v6" />
                  <path d="M14 11v6" />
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
          <div class="insight-kicker">
            <span>Peak Window</span>
            <span class="confidence-tag is-${conf.level}">${conf.label}</span>
          </div>
          <div class="insight-value">${peakBlockVal}</div>
          <div class="insight-detail">${peakBlockDetail}</div>
        </div>
        <div class="insight-card">
          <div class="insight-kicker"><span>Strongest Day</span></div>
          <div class="insight-value">${bestDayVal}</div>
          <div class="insight-detail">${bestDayDetail}</div>
        </div>
        <div class="insight-card">
          <div class="insight-kicker"><span>Cognitive Rhythm</span></div>
          <div class="insight-value">${rhythmVal}</div>
          <div class="insight-detail">${rhythmDetail}</div>
        </div>
      </div>

      ${guidanceHtml}

      <div class="charts-stack">
        <article class="chart-card">
          <div class="chart-card-head">
            <div>
              <h2>Time of day curve</h2>
              <p class="chart-card-desc">Compare your mean index across circadian windows or hour by hour.</p>
            </div>
            <div class="mode-toggle" role="group" aria-label="Chart granularity">
              <button type="button" id="mode-blocks-btn" class="${state.circadianMode === 'blocks' ? 'is-active' : ''}">Blocks</button>
              <button type="button" id="mode-hours-btn" class="${state.circadianMode === 'hours' ? 'is-active' : ''}">Hourly</button>
            </div>
          </div>
          <div class="chart-container" id="chart-circadian"></div>
          <div class="chart-legend">
            <span class="legend-item"><span class="legend-swatch" style="background:#2D5A4C"></span>Peak window</span>
            <span class="legend-item"><span class="legend-swatch" style="background:#B8503A"></span>Lowest window</span>
            <span class="legend-item"><span class="legend-swatch" style="background:#8E897F"></span>Dashed line = overall average</span>
          </div>
        </article>

        <div class="charts-two-col">
          <article class="chart-card">
            <div class="chart-card-head">
              <div>
                <h2>Weekday vs. weekend</h2>
                <p class="chart-card-desc">Spot which days support demanding thinking best.</p>
              </div>
            </div>
            <div class="chart-container" id="chart-weekday"></div>
          </article>

          <article class="chart-card">
            <div class="chart-card-head">
              <div>
                <h2>Trend over time</h2>
                <p class="chart-card-desc">Individual sessions with 5-session rolling average.</p>
              </div>
            </div>
            <div class="chart-container" id="chart-trend"></div>
          </article>
        </div>

        <article class="chart-card">
          <div class="chart-card-head">
            <div>
              <h2>Optimal meeting heatmap</h2>
              <p class="chart-card-desc">Every day of the week cross-referenced with six time-of-day windows.</p>
            </div>
            <div class="heatmap-scale" aria-hidden="true">
              <span>Lower</span>
              <span class="heatmap-scale-bar">
                <span style="background:rgb(243,229,217)"></span>
                <span style="background:rgb(232,236,226)"></span>
                <span style="background:rgb(168,200,186)"></span>
                <span style="background:rgb(45,90,76)"></span>
              </span>
              <span>Peak</span>
            </div>
          </div>
          <div class="heatmap-wrap">
            <div class="chart-container" id="chart-heatmap"></div>
          </div>
        </article>

        <div class="charts-two-col">
          <article class="chart-card">
            <div class="chart-card-head">
              <div>
                <h2>By cognitive domain</h2>
                <p class="chart-card-desc">Average index and peak time window per task.</p>
              </div>
            </div>
            <div class="domain-bars">${domainBarsHtml}</div>
          </article>

          <article class="chart-card">
            <div class="chart-card-head">
              <div>
                <h2>Context correlations</h2>
                <p class="chart-card-desc">Average score difference when a tag is present vs. absent.</p>
              </div>
            </div>
            ${tagImpactHtml}
          </article>
        </div>
      </div>

      <section class="history-card">
        <div class="history-head">
          <h2>Session log</h2>
          <span class="duration-label">${analysis.filtered.length} ${analysis.filtered.length === 1 ? 'record' : 'records'}${analysis.filtered.length > 40 ? ' (showing latest 40)' : ''}</span>
        </div>
        <div class="table-scroll">
          <table class="history-table">
            <thead>
              <tr>
                <th>Date & Time</th>
                <th>Test</th>
                <th>Index</th>
                <th>Key Metric</th>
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
        <div>
          <h1>Your cognitive rhythm</h1>
          <p class="analysis-subtitle">Patterns across time of day, weekdays, and state tags to help schedule deep work and presentations.</p>
        </div>
        <div class="sample-toggle-wrap">
          <button type="button" class="btn ${state.samplePreview ? 'btn-primary' : 'btn-secondary'} btn-sm" id="sample-toggle-btn">
            ${state.samplePreview ? 'Viewing sample data' : 'Sample preview'}
          </button>
        </div>
      </div>

      ${sampleBannerHtml}

      <div class="filter-bar">
        <div class="filter-pills" role="group" aria-label="Filter by test">
          ${filterPillsHtml}
        </div>
        <select class="filter-select" id="range-select" aria-label="Date range filter">
          <option value="0" ${state.analysisRangeDays === 0 ? 'selected' : ''}>All time</option>
          <option value="30" ${state.analysisRangeDays === 30 ? 'selected' : ''}>Last 30 days</option>
          <option value="7" ${state.analysisRangeDays === 7 ? 'selected' : ''}>Last 7 days</option>
        </select>
      </div>

      ${bodyHtml}

      <section class="data-card" aria-label="Browser storage and data backup">
        <div class="data-card-top">
          <div>
            <h2>Local storage & backups</h2>
            <p class="data-card-desc">
              Every session lives solely inside this browser — never sent to a server. Cadence stores your complete log in localStorage, mirrors it to IndexedDB, and keeps a compact recent backup in persistent cookies (400-day expiry).
            </p>
          </div>
        </div>
        <div class="storage-badges">
          <span class="storage-status-item">
            <span class="status-dot ${storage.localStorageAvailable ? '' : 'is-off'}"></span>
            localStorage: ${storage.totalSessions} saved
          </span>
          <span class="storage-status-item">
            <span class="status-dot ${storage.cookieActive ? '' : 'is-off'}"></span>
            Cookie backup: ${storage.cookieSessionCount} recent (${storage.cookieBytes}/${storage.cookieLimit} B)
          </span>
          <span class="storage-status-item">
            <span class="status-dot ${storage.idbActive ? '' : 'is-off'}"></span>
            IndexedDB mirror: ${storage.idbActive ? 'active' : 'standby'}
          </span>
        </div>
        <div class="data-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="export-json-btn">Export JSON</button>
          <button type="button" class="btn btn-secondary btn-sm" id="export-csv-btn">Export CSV</button>
          <button type="button" class="btn btn-secondary btn-sm" id="import-json-btn">Import JSON</button>
          <input type="file" id="import-file-input" accept="application/json,.json" hidden />
          <button type="button" class="btn btn-danger-ghost" id="clear-data-btn">Clear all data</button>
        </div>
      </section>
    </section>
  `;

  // Render SVGs if data exists
  if (hasData) {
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

    appRoot.querySelectorAll('[data-delete-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.deleteId;
        state.sessions = deleteSession(id);
        showToast('Session removed');
        renderAnalysisView();
      });
    });
  }

  // Filter & sample controls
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

  // Data portability
  appRoot.querySelector('#export-json-btn')?.addEventListener('click', () => {
    if (state.sessions.length === 0) {
      showToast('No personal sessions to export yet');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    downloadFile(`cadence-sessions-${stamp}.json`, exportJSON(state.sessions), 'application/json');
    showToast('Exported JSON backup');
  });

  appRoot.querySelector('#export-csv-btn')?.addEventListener('click', () => {
    if (state.sessions.length === 0) {
      showToast('No personal sessions to export yet');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    downloadFile(`cadence-sessions-${stamp}.csv`, exportCSV(state.sessions), 'text/csv');
    showToast('Exported CSV spreadsheet');
  });

  const fileInput = appRoot.querySelector('#import-file-input');
  appRoot.querySelector('#import-json-btn')?.addEventListener('click', () => fileInput.click());
  fileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = importJSON(text);
      state.sessions = res.sessions;
      state.samplePreview = false;
      showToast(`Imported ${res.added} new ${res.added === 1 ? 'session' : 'sessions'}`);
      renderAnalysisView();
    } catch (err) {
      showToast(err?.message || 'Could not import file');
    }
  });

  appRoot.querySelector('#clear-data-btn')?.addEventListener('click', () => {
    if (state.sessions.length === 0) {
      showToast('Storage is already empty');
      return;
    }
    if (window.confirm(`Remove all ${state.sessions.length} saved sessions from this browser? Consider exporting JSON first.`)) {
      state.sessions = clearAllSessions();
      state.samplePreview = false;
      showToast('All local sessions cleared');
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
  soundToggle.setAttribute('aria-pressed', String(state.prefs.soundEnabled));
  setSoundEnabled(state.prefs.soundEnabled);
  soundToggle.addEventListener('click', () => {
    state.prefs.soundEnabled = !state.prefs.soundEnabled;
    setSoundEnabled(state.prefs.soundEnabled);
    savePrefs(state.prefs);
    soundToggle.setAttribute('aria-pressed', String(state.prefs.soundEnabled));
    showToast(state.prefs.soundEnabled ? 'Sound on' : 'Sound muted');
  });
}

function init() {
  state.prefs = loadPrefs();
  state.sessions = loadSessions();
  initSoundToggle();
  updateFooterCount();

  window.addEventListener('hashchange', route);
  route();

  // Quiet background check for IndexedDB recovery if localStorage was wiped
  hydrateFromIndexedDB().then(({ updated, sessions }) => {
    if (updated) {
      state.sessions = sessions;
      updateFooterCount();
      showToast('Recovered sessions from browser backup');
      route();
    }
  });
}

init();
