// Cadence — Toybox Juice Edition controller.
// 100% procedural visuals, Pip mascot, pooled VFX, pentatonic audio, Rainbow Fever,
// gameplay-earned Wardrobe/Themes, and full preservation of scientific z-score analytics.
import { TEST_CATALOG, TEST_MAP, CONTEXT_TAGS, formatPrimaryValue } from './tests/catalog.js?v=5';
import { runPVTTest } from './tests/pvt.js?v=5';
import { runStroopTest } from './tests/stroop.js?v=5';
import { runSpatialTest } from './tests/spatial.js?v=5';
import { runNBackTest } from './tests/nback.js?v=5';
import { runTrailTest } from './tests/trail.js?v=5';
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
} from './storage.js?v=5';
import { fitExerciseDistributions, formatZ, formatZShort, zClass } from './stats.js?v=5';
import { analyzeSessions, timeBlockForHour } from './analysis.js?v=5';
import {
  renderCircadianChart,
  renderWeekdayChart,
  renderScheduleHeatmap,
  renderTrendChart,
  renderDistributionChart,
} from './charts.js?v=5';
import {
  initAudio,
  setSoundEnabled,
  playButtonDown,
  playButtonUp,
  playBoing,
  playStarReveal,
  playComplete,
  playUnlock,
} from './audio.js?v=5';
import { setHapticsEnabled, hapticButton, hapticStar, hapticComplete } from './haptics.js?v=5';
import { THEME_LIST, COSMETICS_CATALOG, applyThemeTokens } from './config/theme-config.js?v=5';
import { vfx } from './engine/vfx.js?v=5';
import { MascotController } from './engine/mascot.js?v=5';
import {
  ComboSession,
  loadProgression,
  awardStars,
  unlockItem,
  equipTheme,
  toggleAccessory,
  hasAffordableUnlock,
  computeRoundStars,
} from './engine/combo.js?v=5';

const TEST_RUNNERS = {
  pvt: runPVTTest,
  stroop: runStroopTest,
  spatial: runSpatialTest,
  nback: runNBackTest,
  trail: runTrailTest,
};

const TEST_ICONS = {
  pvt: `<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" stroke="var(--outline)" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 11 14 10 22 21 9.5 13 9.5 13 2"/></svg>`,
  stroop: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="9.5" cy="10" r="5.5" fill="currentColor" stroke="var(--outline)" stroke-width="2"/><circle cx="15" cy="14.5" r="5.5" fill="#FFB800" stroke="var(--outline)" stroke-width="2"/><ellipse cx="7.5" cy="8" rx="2" ry="1" fill="#FFF" opacity="0.7" transform="rotate(-30 7.5 8)"/></svg>`,
  spatial: `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="7.5" height="7.5" rx="2.2" fill="#FFF" stroke="var(--outline)" stroke-width="2"/><rect x="13" y="3.5" width="7.5" height="7.5" rx="2.2" fill="currentColor" stroke="var(--outline)" stroke-width="2"/><rect x="3.5" y="13" width="7.5" height="7.5" rx="2.2" fill="currentColor" stroke="var(--outline)" stroke-width="2"/><rect x="13" y="13" width="7.5" height="7.5" rx="2.2" fill="#FFF" stroke="var(--outline)" stroke-width="2"/></svg>`,
  nback: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5"/><polyline points="3.5 3.5 3.5 8.5 8.5 8.5"/><circle cx="12" cy="12" r="2.6" fill="#FFB800" stroke="var(--outline)" stroke-width="1.5"/></svg>`,
  trail: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><line x1="6.5" y1="16.5" x2="12" y2="7" stroke="var(--outline)" stroke-width="2.6" stroke-linecap="round"/><line x1="12" y1="7" x2="18" y2="15" stroke="var(--outline)" stroke-width="2.6" stroke-linecap="round"/><circle cx="6.5" cy="16.5" r="3.4" fill="#15B87B" stroke="var(--outline)" stroke-width="1.8"/><circle cx="12" cy="7" r="3.4" fill="#FFB800" stroke="var(--outline)" stroke-width="1.8"/><circle cx="18" cy="15" r="3.4" fill="#FF5C6C" stroke="var(--outline)" stroke-width="1.8"/></svg>`,
  analysis: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="12" width="4" height="8" rx="1.5" fill="#FFF" stroke="var(--outline)" stroke-width="1.6"/><rect x="10" y="5" width="4" height="15" rx="1.5" fill="#FFB800" stroke="var(--outline)" stroke-width="1.6"/><rect x="16" y="9" width="4" height="11" rx="1.5" fill="#FFF" stroke="var(--outline)" stroke-width="1.6"/></svg>`,
};

const appRoot = document.getElementById('app-root');
const soundToggle = document.getElementById('sound-toggle');
const hapticsToggle = document.getElementById('haptics-toggle');
const starBankBtn = document.getElementById('star-bank-btn');
const starBankCount = document.getElementById('star-bank-count');
const toastRegion = document.getElementById('toast-region');

const state = {
  sessions: [],
  prefs: { soundEnabled: true, hapticsEnabled: true },
  prog: loadProgression(),
  activeTestHandle: null,
  activeCombo: null,
  activeMascots: [],
  activeTimers: [],
  samplePreview: false,
  analysisFilterTest: 'all',
  analysisRangeDays: 0,
  circadianMode: 'blocks',
  wardrobeTab: 'worlds',
};

function clearViewResources() {
  document.body.classList.remove('is-playing', 'is-fever');
  vfx.setFeverMode(false);
  vfx.setShakeTarget(null);
  for (const id of state.activeTimers) clearTimeout(id);
  state.activeTimers = [];
  if (state.activeCombo) {
    state.activeCombo.destroy();
    state.activeCombo = null;
  }
  for (const m of state.activeMascots) {
    try { m.destroy(); } catch { /* ignore */ }
  }
  state.activeMascots = [];
  if (state.activeTestHandle) {
    try { state.activeTestHandle.destroy(); } catch { /* ignore */ }
    state.activeTestHandle = null;
  }
  const tip = document.getElementById('chart-tooltip');
  if (tip) tip.hidden = true;
}

function addViewTimer(fn, ms) {
  const id = setTimeout(() => {
    state.activeTimers = state.activeTimers.filter((t) => t !== id);
    fn();
  }, ms);
  state.activeTimers.push(id);
  return id;
}

function syncThemeAndHeader() {
  state.prog = loadProgression();
  const theme = applyThemeTokens(state.prog.equippedTheme);
  vfx.setTheme(theme);
  vfx.setRainbowTrail(state.prog.equippedAccessories.includes('rainbow_trail'));
  if (starBankCount) starBankCount.textContent = String(state.prog.starsBalance);
  const canBuy = hasAffordableUnlock(state.prog);
  starBankBtn?.classList.toggle('has-unlock', canBuy);
  document.getElementById('nav-wardrobe')?.classList.toggle('has-unlock', canBuy);
}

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
      <line x1="1" y1="${h / 2}" x2="${w - 1}" y2="${h / 2}" stroke="var(--border-strong)" stroke-width="1" stroke-dasharray="2 2"/>
      <path d="${d}" fill="none" stroke="${accent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="${lx}" cy="${ly}" r="2.6" fill="${last >= 0 ? 'var(--color-emerald)' : 'var(--color-terracotta)'}" stroke="var(--outline)" stroke-width="1"/>
    </svg>
  `;
}

function renderStarsInline(count, total = 3) {
  return Array.from({ length: total }, (_, i) =>
    `<span class="mini-star ${i < count ? 'is-earned' : ''}" aria-hidden="true">★</span>`
  ).join('');
}

// ==========================================================================
// 1. Toybox Launcher View (#tests) — 3-Second Rule Onboarding
// ==========================================================================

function renderCatalogView() {
  clearViewResources();
  syncThemeAndHeader();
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

  // Recommend least-recently-played or quick Reaction game for the giant PLAY button
  const nextGameId = TEST_CATALOG.reduce((best, t) => {
    const count = enriched.filter((s) => s.testId === t.id).length;
    if (!best || count < best.count) return { id: t.id, count };
    return best;
  }, null)?.id || 'pvt';

  const tilesHtml = TEST_CATALOG.map((test) => {
    const runs = enriched.filter((s) => s.testId === test.id);
    const latest = runs.length ? runs[runs.length - 1] : null;
    const bestStars = state.prog.bestStarsByTest[test.id] || 0;
    let sub = test.hint;
    if (latest) {
      const metricStr = formatPrimaryValue(test.id, latest.primaryMetric);
      sub = Number.isFinite(latest.z) ? `${metricStr} · ${formatZShort(latest.z)}` : metricStr;
    }
    const spark = buildSparklineSvg(runs, test.accent);

    return `
      <button type="button" class="launcher-tile toy-btn" id="card-${test.id}" data-launch="${test.id}" style="--tile-accent:${test.accent};--tile-soft:${test.accentSoft}">
        <div class="tile-top">
          <span class="tile-icon" style="background:${test.accentSoft};color:${test.accent}">
            ${TEST_ICONS[test.id]}
          </span>
          <div class="tile-top-right">
            <span class="tile-badge">${test.durationLabel}</span>
            ${bestStars > 0 ? `<span class="tile-stars" aria-label="${bestStars} stars">${renderStarsInline(bestStars)}</span>` : spark}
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
      <div class="toybox-hero">
        <button type="button" class="hero-mascot-btn" id="hero-mascot-btn" aria-label="Tap Pip">
          <canvas id="hero-mascot-canvas" class="hero-mascot-canvas" data-size="116"></canvas>
        </button>
        <div class="hero-copy">
          <div class="hero-meta mono">${dayStr} ${timeStr} · ${statusRight}</div>
          <h1 class="hero-title">Ready to Play?</h1>
          <button type="button" class="btn-play-giant toy-btn" id="hero-play-btn" data-launch="${nextGameId}">
            <span>PLAY!</span>
          </button>
        </div>
      </div>

      <div class="launcher-grid" role="group" aria-label="Games and stats">
        ${tilesHtml}
        <a href="#analysis" class="launcher-tile is-analysis-tile toy-btn" id="card-analysis">
          <div class="tile-top">
            <span class="tile-icon is-sage">
              ${TEST_ICONS.analysis}
            </span>
            <span class="tile-badge">${total}</span>
          </div>
          <div class="tile-body">
            <span class="tile-title">Stats</span>
            <span class="tile-sub">${total > 0 ? 'z-scores & peak' : 'View charts'}</span>
          </div>
        </a>
      </div>
    </section>
  `;

  const heroCanvas = appRoot.querySelector('#hero-mascot-canvas');
  const heroMascot = new MascotController(heroCanvas, {
    themeId: state.prog.equippedTheme,
    accessories: state.prog.equippedAccessories,
    mood: 'idle',
  });
  state.activeMascots.push(heroMascot);

  appRoot.querySelector('#hero-mascot-btn')?.addEventListener('click', (e) => {
    const rect = heroCanvas.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    heroMascot.celebrate();
    playBoing();
    hapticButton();
    vfx.burstStars(cx, cy, 12, '#FFB800');
    vfx.spawnPopup(cx, cy - 30, 'BOING!', '#FFB800', 1.05);
  });

  appRoot.querySelectorAll('[data-launch]').forEach((tile) => {
    tile.addEventListener('click', () => {
      window.location.hash = `#test/${tile.dataset.launch}`;
    });
  });
}

// ==========================================================================
// 2. Toybox Wardrobe & Worlds (#wardrobe)
// ==========================================================================

function renderWardrobeView() {
  clearViewResources();
  syncThemeAndHeader();
  updateNav('wardrobe');
  appRoot.classList.remove('is-analysis');

  const prog = state.prog;
  const worldsHtml = THEME_LIST.map((t) => {
    const unlocked = prog.unlockedIds.includes(t.id);
    const equipped = prog.equippedTheme === t.id;
    const canBuy = !unlocked && prog.starsBalance >= t.cost;
    const swatches = t.swatch.map((c) => `<span class="world-swatch-dot" style="background:${c}"></span>`).join('');
    let actionLabel = `★ ${t.cost}`;
    let btnClass = 'toy-chip-btn';
    if (equipped) { actionLabel = 'ON ✓'; btnClass += ' is-equipped'; }
    else if (unlocked) { actionLabel = 'USE'; btnClass += ' is-unlocked'; }
    else if (canBuy) { actionLabel = `GET ★ ${t.cost}`; btnClass += ' is-buyable'; }
    else { btnClass += ' is-locked'; }

    return `
      <button type="button" class="wardrobe-card toy-btn ${equipped ? 'is-active' : ''}" data-item-kind="theme" data-item-id="${t.id}">
        <div class="world-swatches">${swatches}</div>
        <div class="wardrobe-card-name">${t.name}</div>
        <div class="wardrobe-card-sub">${t.tagline}</div>
        <span class="${btnClass}">${actionLabel}</span>
      </button>
    `;
  }).join('');

  const toysHtml = COSMETICS_CATALOG.map((c) => {
    const unlocked = prog.unlockedIds.includes(c.id);
    const equipped = prog.equippedAccessories.includes(c.id);
    const canBuy = !unlocked && prog.starsBalance >= c.cost;
    let actionLabel = `★ ${c.cost}`;
    let btnClass = 'toy-chip-btn';
    if (equipped) { actionLabel = 'ON ✓'; btnClass += ' is-equipped'; }
    else if (unlocked) { actionLabel = 'WEAR'; btnClass += ' is-unlocked'; }
    else if (canBuy) { actionLabel = `GET ★ ${c.cost}`; btnClass += ' is-buyable'; }
    else { btnClass += ' is-locked'; }

    const glyph = c.id === 'crown' ? '♛' : (c.id === 'shades' ? '★' : (c.id === 'rainbow_trail' ? '≈' : '✧'));
    return `
      <button type="button" class="wardrobe-card toy-btn ${equipped ? 'is-active' : ''}" data-item-kind="cosmetic" data-item-id="${c.id}">
        <span class="cosmetic-badge" style="background:${c.accent}">${glyph}</span>
        <div class="wardrobe-card-name">${c.name}</div>
        <div class="wardrobe-card-sub">${c.tagline}</div>
        <span class="${btnClass}">${actionLabel}</span>
      </button>
    `;
  }).join('');

  appRoot.innerHTML = `
    <section class="wardrobe-view view-enter">
      <div class="wardrobe-hero">
        <canvas id="wardrobe-mascot-canvas" class="wardrobe-mascot-canvas" data-size="132"></canvas>
        <div class="wardrobe-hero-info">
          <h1>Toybox</h1>
          <div class="wardrobe-balance">
            <span class="star-glyph">★</span>
            <span class="mono">${prog.starsBalance}</span>
            <span class="wardrobe-earned">(${prog.totalStarsEarned} total)</span>
          </div>
          <p class="wardrobe-hint">Play games to earn stars!</p>
        </div>
      </div>

      <div class="wardrobe-tabs" role="tablist">
        <button type="button" class="wardrobe-tab ${state.wardrobeTab === 'worlds' ? 'is-active' : ''}" data-wtab="worlds" role="tab">Worlds</button>
        <button type="button" class="wardrobe-tab ${state.wardrobeTab === 'toys' ? 'is-active' : ''}" data-wtab="toys" role="tab">Toys</button>
      </div>

      <div class="wardrobe-grid">
        ${state.wardrobeTab === 'worlds' ? worldsHtml : toysHtml}
      </div>
    </section>
  `;

  const wCanvas = appRoot.querySelector('#wardrobe-mascot-canvas');
  const wMascot = new MascotController(wCanvas, {
    themeId: prog.equippedTheme,
    accessories: prog.equippedAccessories,
    mood: 'happy',
  });
  state.activeMascots.push(wMascot);

  appRoot.querySelectorAll('[data-wtab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.wardrobeTab = tab.dataset.wtab;
      renderWardrobeView();
    });
  });

  appRoot.querySelectorAll('[data-item-id]').forEach((card) => {
    card.addEventListener('click', () => {
      const id = card.dataset.itemId;
      const kind = card.dataset.itemKind;
      const rect = card.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;

      if (!state.prog.unlockedIds.includes(id)) {
        const res = unlockItem(id);
        if (res.ok) {
          playUnlock();
          hapticComplete();
          vfx.confettiCannon();
          vfx.spawnPopup(cx, cy - 18, 'UNLOCKED!', '#FFE066', 1.25);
          showToast(`Unlocked ${res.item.name}!`);
          syncThemeAndHeader();
          renderWardrobeView();
        } else {
          playBoing();
          showToast('Play more to earn stars!');
        }
        return;
      }

      if (kind === 'theme') {
        equipTheme(id);
        playBoing();
        vfx.burstStars(cx, cy, 12, '#FFB800');
      } else {
        toggleAccessory(id);
        playBoing();
        vfx.burstStars(cx, cy, 10, '#9B5DE5');
      }
      syncThemeAndHeader();
      renderWardrobeView();
    });
  });
}

// ==========================================================================
// 3. Direct One-Tap Test Runner (#test/<id>) + Combo HUD + Joyful Celebration
// ==========================================================================

function renderTestView(testId) {
  clearViewResources();
  syncThemeAndHeader();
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
        <a href="#tests" class="back-link toy-btn-ghost" id="stage-back-link" aria-label="Back">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="15 18 9 12 15 6" />
          </svg>
          <span>${test.name}</span>
        </a>
        <div class="stage-topbar-right">
          <span class="stage-progress-text" id="stage-progress-text">${test.durationLabel}</span>
          <button type="button" class="restart-btn" id="stage-restart-btn" aria-label="Restart" title="Restart">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <polyline points="3 3 3 8 8 8" />
            </svg>
          </button>
        </div>
      </div>

      <div class="combo-hud" id="combo-hud">
        <canvas class="combo-mini-pip" id="combo-mini-pip" data-size="40"></canvas>
        <div class="combo-bar-wrap">
          <div class="combo-bar-track">
            <div class="combo-bar-fill" id="combo-bar-fill"></div>
          </div>
          <div class="combo-bar-labels">
            <span class="combo-pill" id="combo-pill">READY</span>
            <span class="combo-stars mono" id="combo-stars">+0 ★</span>
          </div>
        </div>
      </div>

      <div class="stage-card" id="stage-card"></div>
    </section>
  `;

  const stageCard = appRoot.querySelector('#stage-card');
  const progressText = appRoot.querySelector('#stage-progress-text');
  const restartBtn = appRoot.querySelector('#stage-restart-btn');
  const comboHud = appRoot.querySelector('#combo-hud');
  const comboFill = appRoot.querySelector('#combo-bar-fill');
  const comboPill = appRoot.querySelector('#combo-pill');
  const comboStars = appRoot.querySelector('#combo-stars');
  const miniPipCanvas = appRoot.querySelector('#combo-mini-pip');

  const miniPip = new MascotController(miniPipCanvas, {
    themeId: state.prog.equippedTheme,
    accessories: state.prog.equippedAccessories,
    mood: 'idle',
  });
  state.activeMascots.push(miniPip);

  function startRun() {
    if (state.activeCombo) state.activeCombo.destroy();
    if (state.activeTestHandle) {
      try { state.activeTestHandle.destroy(); } catch { /* ignore */ }
      state.activeTestHandle = null;
    }
    for (const id of state.activeTimers) clearTimeout(id);
    state.activeTimers = [];

    document.body.classList.add('is-playing');
    vfx.setShakeTarget(stageCard);
    comboHud.hidden = false;
    restartBtn.hidden = false;
    progressText.textContent = '';

    const combo = new ComboSession({
      vfx,
      mascot: miniPip,
      onUpdate: ({ streak, charge, feverActive, multiplier, liveBonusStars }) => {
        if (comboFill) comboFill.style.width = `${Math.round(charge * 100)}%`;
        comboHud?.classList.toggle('is-fever', feverActive);
        if (comboPill) {
          comboPill.textContent = feverActive
            ? `FEVER x${multiplier}!`
            : (streak >= 2 ? `STREAK x${streak}` : 'COMBO');
        }
        if (comboStars) comboStars.textContent = `+${liveBonusStars} ★`;
      },
    });
    state.activeCombo = combo;

    const runner = TEST_RUNNERS[testId];
    state.activeTestHandle = runner(stageCard, {
      juice: {
        combo,
        vfx,
        themeId: state.prog.equippedTheme,
        accessories: state.prog.equippedAccessories,
      },
      onProgress: (text) => {
        if (progressText) progressText.textContent = text;
      },
      onComplete: (result) => {
        const comboStats = combo.getStats();
        combo.destroy();
        state.activeCombo = null;
        if (state.activeTestHandle) {
          try { state.activeTestHandle.destroy(); } catch { /* ignore */ }
          state.activeTestHandle = null;
        }
        document.body.classList.remove('is-playing');
        vfx.setShakeTarget(null);
        comboHud.hidden = true;
        restartBtn.hidden = true;

        const prevSessions = state.sessions;
        const reward = computeRoundStars(testId, result.primaryMetric, result.metrics, prevSessions, comboStats);
        state.prog = awardStars(reward.totalEarned, testId, reward.stars);
        syncThemeAndHeader();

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
        showResult(savedEnriched, result.summaryItems, dist, reward);
      },
    });
  }

  function showResult(record, summaryItems, dist, reward) {
    progressText.textContent = 'Saved';
    playComplete(reward.isNewBest);
    hapticComplete();

    if (reward.isNewBest) {
      vfx.confettiCannon();
    } else {
      vfx.burstConfetti(window.innerWidth / 2, window.innerHeight * 0.35, 24);
    }

    const hasZ = Number.isFinite(record.z);
    const deltaHtml = hasZ
      ? `<span class="result-delta ${zClass(record.z)}">${formatZ(record.z)}</span>`
      : `<span class="result-delta is-flat">1st run!</span>`;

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

    const canUnlockNow = hasAffordableUnlock(state.prog);
    const unlockCtaHtml = canUnlockNow
      ? `<a href="#wardrobe" class="btn-unlock-cta toy-btn">★ New Toy Ready! Open Toybox</a>`
      : '';

    stageCard.innerHTML = `
      <div class="result-view">
        <div class="result-hero">
          ${reward.isNewBest ? '<div class="new-best-ribbon">NEW BEST!</div>' : ''}
          <canvas id="result-mascot-canvas" class="result-mascot-canvas" data-size="96"></canvas>
          <div class="result-stars-row" id="result-stars-row" aria-label="${reward.stars} of 3 stars">
            <span class="big-star" data-star="0">★</span>
            <span class="big-star is-center" data-star="1">★</span>
            <span class="big-star" data-star="2">★</span>
          </div>
          <div class="result-earned-pill mono">+${reward.totalEarned} ★ Earned!</div>
          <div class="result-score-num" id="result-score-num">${formatPrimaryValue(record.testId, 0)}</div>
          <div class="result-meta-row">
            ${deltaHtml}
            <span class="result-timestamp">${timeBlockForHour(record.localHour).label}</span>
          </div>
          ${gaugeHtml}
          <div class="result-dist-line mono">${distLine}</div>
        </div>

        ${unlockCtaHtml}

        <div class="result-metrics-grid">
          ${metricsHtml}
        </div>

        <div class="tags-section">
          <div class="tag-pills" id="result-tag-pills">
            ${tagsHtml}
          </div>
        </div>

        <div class="result-actions">
          <button type="button" class="btn btn-primary toy-btn" id="result-again-btn">PLAY AGAIN</button>
          <a href="#tests" class="btn btn-secondary toy-btn" id="result-home-btn">Home</a>
          <a href="#analysis" class="btn btn-ghost" id="result-analysis-btn">Stats</a>
        </div>
      </div>
    `;

    // Celebrating Pip
    const rCanvas = stageCard.querySelector('#result-mascot-canvas');
    const rMascot = new MascotController(rCanvas, {
      themeId: state.prog.equippedTheme,
      accessories: state.prog.equippedAccessories,
      mood: 'happy',
    });
    rMascot.celebrate();
    state.activeMascots.push(rMascot);

    // Sequential 1-2-3 bouncing star reveal with rising chimes & sparkles
    const starEls = [...stageCard.querySelectorAll('.big-star')];
    for (let i = 0; i < reward.stars; i += 1) {
      addViewTimer(() => {
        const el = starEls[i];
        if (!el) return;
        el.classList.add('is-lit');
        playStarReveal(i);
        hapticStar();
        const r = el.getBoundingClientRect();
        vfx.burstStars(r.left + r.width / 2, r.top + r.height / 2, 10, '#FFB800');
      }, 180 + i * 260);
    }

    // Fast rolling score counter
    const scoreEl = stageCard.querySelector('#result-score-num');
    const targetVal = Number(record.primaryMetric) || 0;
    const rollStart = performance.now();
    const rollDur = 520;
    function tickScore(now) {
      if (!scoreEl || !scoreEl.isConnected) return;
      const t = Math.min(1, (now - rollStart) / rollDur);
      const ease = 1 - Math.pow(1 - t, 3);
      scoreEl.textContent = formatPrimaryValue(record.testId, targetVal * ease);
      if (t < 1) requestAnimationFrame(tickScore);
      else scoreEl.textContent = formatPrimaryValue(record.testId, targetVal);
    }
    requestAnimationFrame(tickScore);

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
// 4. Streamlined Analysis View (#analysis) — 100% Preserved z-score Analytics
// ==========================================================================

function renderAnalysisView() {
  clearViewResources();
  syncThemeAndHeader();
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
          <a href="#tests" class="btn btn-primary toy-btn">Play</a>
          <button type="button" class="btn btn-secondary toy-btn" id="empty-sample-btn">Sample</button>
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
              <span class="domain-dot" style="background:${test?.accent || '#15B87B'}"></span>
              ${test?.shortName || s.testId}
            </span>
          </td>
          <td class="mono" style="font-weight:700;">${formatPrimaryValue(s.testId, s.primaryMetric)}</td>
          <td class="mono z-cell ${zCellClass}">${Number.isFinite(s.z) ? formatZ(s.z) : '—'}</td>
          <td><div class="table-tags">${tags || ''}</div></td>
          <td style="text-align:right;">
            ${state.samplePreview ? '' : `
              <button type="button" class="row-delete-btn" data-delete-id="${s.id}" aria-label="Delete" title="Delete">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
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
        <h1>Stats</h1>
        <button type="button" class="btn ${state.samplePreview ? 'btn-primary' : 'btn-secondary'} btn-sm toy-btn" id="sample-toggle-btn">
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
    if (state.sessions.length === 0) { showToast('Nothing to export'); return; }
    const { enriched } = fitExerciseDistributions(state.sessions);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadFile(`cadence-${stamp}.json`, exportJSON(enriched), 'application/json');
    showToast('Exported JSON');
  });

  appRoot.querySelector('#export-csv-btn')?.addEventListener('click', () => {
    if (state.sessions.length === 0) { showToast('Nothing to export'); return; }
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
    if (state.sessions.length === 0) { showToast('Already empty'); return; }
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
  if (hash === '#wardrobe') {
    renderWardrobeView();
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

function initToggles() {
  const applySound = (on) => {
    setSoundEnabled(on);
    soundToggle?.setAttribute('aria-pressed', String(on));
  };
  const applyHaptics = (on) => {
    setHapticsEnabled(on);
    hapticsToggle?.setAttribute('aria-pressed', String(on));
  };
  applySound(state.prefs.soundEnabled !== false);
  applyHaptics(state.prefs.hapticsEnabled !== false);

  soundToggle?.addEventListener('click', () => {
    state.prefs.soundEnabled = !(state.prefs.soundEnabled !== false);
    applySound(state.prefs.soundEnabled);
    savePrefs(state.prefs);
    showToast(state.prefs.soundEnabled ? 'Sound on' : 'Muted');
  });

  hapticsToggle?.addEventListener('click', () => {
    state.prefs.hapticsEnabled = !(state.prefs.hapticsEnabled !== false);
    applyHaptics(state.prefs.hapticsEnabled);
    savePrefs(state.prefs);
    showToast(state.prefs.hapticsEnabled ? 'Vibrate on' : 'Vibrate off');
  });
}

function initGlobalJuiceInteractions() {
  // Pointer tracking for parallax, Pip eye-tracking, and glowing ribbon trail
  let lastTrailAt = 0;
  window.addEventListener('pointermove', (e) => {
    vfx.setPointer(e.clientX, e.clientY);
    for (const m of state.activeMascots) {
      m.lookAtClient(e.clientX, e.clientY);
    }
    const now = performance.now();
    if (e.buttons > 0 || vfx.feverMode || state.prog.equippedAccessories.includes('rainbow_trail')) {
      if (now - lastTrailAt > 20) {
        lastTrailAt = now;
        vfx.addTrailPoint(e.clientX, e.clientY);
      }
    }
  }, { passive: true });

  // Tactile soft click-down / pop-up audio + haptics on toy buttons
  document.addEventListener('pointerdown', (e) => {
    const btn = e.target.closest?.('.toy-btn, .bottom-tab, .icon-button, .tag-pill, .wardrobe-tab');
    if (btn && !btn.disabled) {
      playButtonDown();
      hapticButton();
    }
  }, { passive: true });

  document.addEventListener('pointerup', (e) => {
    const btn = e.target.closest?.('.toy-btn');
    if (btn && !btn.disabled) {
      playButtonUp();
    }
  }, { passive: true });
}

function init() {
  initAudio();
  state.prefs = loadPrefs();
  state.sessions = loadSessions();
  state.prog = loadProgression();

  vfx.init();
  syncThemeAndHeader();
  initToggles();
  initGlobalJuiceInteractions();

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
