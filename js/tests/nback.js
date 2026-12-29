// Working Memory Stream (2-Back Task) — Continuous Updating & Focus
// Upgraded with glossy medallion, 95ms coyote grace window on targets, golden mystery
// matches, giant 3D-extruded MATCH button, rainbow Fever ring, and visibility pause.
import { playSoftTick } from '../audio.js?v=5';
import { JUICE_CONFIG } from '../config/juice-config.js?v=5';
import { isHintSeen, markHintSeen } from '../engine/combo.js?v=5';

const TOTAL_ITEMS = 20;
const STIMULUS_MS = 2200;
const ISI_MS = 280;
const LETTERS = ['C', 'H', 'K', 'L', 'Q', 'R', 'S', 'T'];
const RING_RADIUS = 92;
const RING_CIRC = 2 * Math.PI * RING_RADIUS;

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function buildStream() {
  const targetCount = 6 + (Math.random() < 0.5 ? 1 : 0);
  const eligible = [];
  for (let i = 2; i < TOTAL_ITEMS; i += 1) eligible.push(i);
  for (let i = eligible.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [eligible[i], eligible[j]] = [eligible[j], eligible[i]];
  }
  const targetSet = new Set(eligible.slice(0, targetCount));

  const stream = [];
  let mysteryGiven = false;
  for (let i = 0; i < TOTAL_ITEMS; i += 1) {
    const isTarget = targetSet.has(i);
    if (isTarget) {
      const isMystery = !mysteryGiven && Math.random() < JUICE_CONFIG.mystery.spawnChance * 1.4;
      if (isMystery) mysteryGiven = true;
      stream.push({ letter: stream[i - 2].letter, isTarget: true, isMystery });
    } else {
      const forbidden = new Set();
      if (i >= 2) forbidden.add(stream[i - 2].letter);
      const pool = LETTERS.filter((l) => !forbidden.has(l));
      const letter = pool[Math.floor(Math.random() * pool.length)];
      stream.push({ letter, isTarget: false, isMystery: false });
    }
  }
  return stream;
}

export function runNBackTest(container, { onProgress, onComplete, juice = {} }) {
  const { combo, vfx } = juice;
  const startedAt = performance.now();
  const guardUntil = startedAt + JUICE_CONFIG.controls.guardMs;
  const stream = buildStream();
  let index = -1;
  let respondedThisItem = false;
  let stimulusStart = 0;
  let accepting = false;
  let coyoteUntil = 0;
  let coyoteIndex = -1;
  let paused = false;
  let rafId = null;
  let timerId = null;
  let destroyed = false;
  let showHint = !isHintSeen('nback');

  let hits = 0;
  let misses = 0;
  let falseAlarms = 0;
  let correctRejections = 0;
  const hitRTs = [];

  container.innerHTML = `
    <div class="stage-progress-track">
      <div class="stage-progress-fill" id="nback-progress"></div>
    </div>
    <div class="nback-stage">
      <p class="nback-prompt">Tap MATCH if same as 2 ago!</p>
      <div class="nback-center">
        <div class="nback-ring-wrap" id="nback-ring-wrap" role="button" tabindex="0" aria-label="Tap when matching 2 steps ago">
          <svg class="nback-ring-svg" viewBox="0 0 204 204" aria-hidden="true">
            <circle class="nback-ring-bg" cx="102" cy="102" r="${RING_RADIUS}" />
            <circle class="nback-ring-progress" id="nback-ring" cx="102" cy="102" r="${RING_RADIUS}"
              stroke-dasharray="${RING_CIRC.toFixed(2)}" stroke-dashoffset="0" />
          </svg>
          <div class="nback-letter" id="nback-letter" aria-live="polite"></div>
          <div class="pause-overlay" id="nback-pause" hidden>
            <div class="pause-pill">Paused</div>
          </div>
        </div>
        <div class="nback-feedback" id="nback-feedback">Warm-up 1/2</div>
      </div>
      <div class="nback-controls">
        <button type="button" class="nback-match-btn" id="nback-match-btn" disabled>
          <span>MATCH!</span>
          <span class="kbd">Space</span>
        </button>
        <div class="nback-rail" id="nback-rail" aria-hidden="true">
          ${Array.from({ length: TOTAL_ITEMS }, () => '<span class="nback-seg"></span>').join('')}
        </div>
      </div>
    </div>
  `;

  const ringWrap = container.querySelector('#nback-ring-wrap');
  const ringEl = container.querySelector('#nback-ring');
  const letterEl = container.querySelector('#nback-letter');
  const feedbackEl = container.querySelector('#nback-feedback');
  const matchBtn = container.querySelector('#nback-match-btn');
  const progressEl = container.querySelector('#nback-progress');
  const pauseEl = container.querySelector('#nback-pause');
  const segments = [...container.querySelectorAll('.nback-seg')];

  function clearTimers() {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function animateRing() {
    if (destroyed || paused) return;
    const elapsed = performance.now() - stimulusStart;
    const ratio = Math.min(1, elapsed / STIMULUS_MS);
    ringEl.setAttribute('stroke-dashoffset', String((ratio * RING_CIRC).toFixed(2)));
    if (ratio < 1 && !destroyed) {
      rafId = requestAnimationFrame(animateRing);
    }
  }

  function finalizePreviousItem() {
    if (index < 0) return;
    const seg = segments[index];
    if (index < 2) {
      seg?.classList.remove('is-current');
      seg?.classList.add('is-warmup');
      return;
    }
    const item = stream[index];
    if (!respondedThisItem) {
      seg?.classList.remove('is-current');
      if (item.isTarget) {
        misses += 1;
        seg?.classList.add('is-miss');
        feedbackEl.textContent = 'Missed';
        feedbackEl.className = 'nback-feedback is-fa';
        ringWrap.classList.add('is-miss');
        combo?.registerMiss({
          x: ringWrap.getBoundingClientRect().left + 102,
          y: ringWrap.getBoundingClientRect().top + 102,
          label: 'MISSED',
        });
      } else {
        correctRejections += 1;
        seg?.classList.add('is-cr');
      }
    }
  }

  function finishTest() {
    if (destroyed) return;
    accepting = false;
    matchBtn.disabled = true;
    clearTimers();
    progressEl.style.width = '100%';

    const totalTargets = hits + misses;
    const totalNonTargets = falseAlarms + correctRejections;
    const hitRate = totalTargets > 0 ? hits / totalTargets : 0;
    const specificity = totalNonTargets > 0 ? correctRejections / totalNonTargets : 0;
    const balancedAcc = Math.round(((hitRate + specificity) / 2) * 100);
    const medRT = hitRTs.length ? Math.round(median(hitRTs)) : 0;

    onComplete({
      primaryMetric: balancedAcc,
      primaryUnit: '%',
      durationMs: performance.now() - startedAt,
      metrics: {
        balancedAccuracy: balancedAcc,
        hits,
        misses,
        falseAlarms,
        correctRejections,
        hitRate: Math.round(hitRate * 100),
        falseAlarmRate: totalNonTargets > 0 ? Math.round((falseAlarms / totalNonTargets) * 100) : 0,
        medianRT: medRT,
      },
      summaryItems: [
        { label: 'Acc', value: `${balancedAcc}%` },
        { label: 'Hits', value: `${hits}/${totalTargets}` },
        { label: 'Misses', value: String(misses) },
        { label: 'False', value: String(falseAlarms) },
        { label: 'RT', value: medRT ? `${medRT} ms` : '—' },
      ],
    });
  }

  function nextItem() {
    if (destroyed || paused) return;
    finalizePreviousItem();
    index += 1;

    if (index >= TOTAL_ITEMS) {
      finishTest();
      return;
    }

    const item = stream[index];
    respondedThisItem = false;
    accepting = index >= 2;
    segments[index]?.classList.add('is-current');
    onProgress?.(`${index + 1}/${TOTAL_ITEMS}`);
    progressEl.style.width = `${(index / TOTAL_ITEMS) * 100}%`;

    letterEl.classList.add('is-blank');
    ringEl.setAttribute('stroke-dashoffset', '0');

    timerId = setTimeout(() => {
      if (destroyed || paused) return;
      ringWrap.className = 'nback-ring-wrap';
      letterEl.textContent = item.letter;
      letterEl.classList.remove('is-blank');
      playSoftTick();

      if (index < 2) {
        feedbackEl.textContent = `Warm-up ${index + 1}/2`;
        feedbackEl.className = 'nback-feedback';
        matchBtn.disabled = true;
      } else {
        feedbackEl.textContent = '';
        feedbackEl.className = 'nback-feedback';
        matchBtn.disabled = false;
        if (showHint && item.isTarget) {
          matchBtn.classList.add('is-guide-pulse');
        } else {
          matchBtn.classList.remove('is-guide-pulse');
        }
      }

      stimulusStart = performance.now();
      coyoteIndex = -1;
      coyoteUntil = 0;
      rafId = requestAnimationFrame(animateRing);

      timerId = setTimeout(() => {
        if (destroyed || paused) return;
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        // Open brief coyote grace window for late edge taps on current item
        if (!respondedThisItem && index >= 2) {
          coyoteIndex = index;
          coyoteUntil = performance.now() + JUICE_CONFIG.controls.coyoteGraceMs;
        }
        nextItem();
      }, STIMULUS_MS);
    }, index === 0 ? 120 : ISI_MS);
  }

  function handleMatch(clientX, clientY) {
    if (destroyed || paused || performance.now() < guardUntil) return;
    const now = performance.now();
    // Support 95ms coyote grace if user tapped right as a target rolled over
    const inCoyote = coyoteIndex >= 2 && now <= coyoteUntil && stream[coyoteIndex]?.isTarget;
    const targetIdx = accepting && !respondedThisItem && index >= 2
      ? index
      : (inCoyote ? coyoteIndex : -1);

    if (targetIdx === -1) return;

    if (showHint) {
      showHint = false;
      markHintSeen('nback');
      matchBtn.classList.remove('is-guide-pulse');
    }

    const rect = ringWrap.getBoundingClientRect();
    const x = Number.isFinite(clientX) ? clientX : rect.left + rect.width / 2;
    const y = Number.isFinite(clientY) ? clientY : rect.top + rect.height / 2;

    if (targetIdx === coyoteIndex && targetIdx !== index) {
      // Rescue a missed coyote target
      coyoteIndex = -1;
      misses = Math.max(0, misses - 1);
      hits += 1;
      hitRTs.push(STIMULUS_MS);
      segments[targetIdx]?.classList.remove('is-miss');
      segments[targetIdx]?.classList.add('is-hit');
      feedbackEl.textContent = 'CLOSE!';
      feedbackEl.className = 'nback-feedback is-hit';
      combo?.registerHit({ x, y, color: '#15B87B', label: 'CLOSE!' });
      return;
    }

    respondedThisItem = true;
    matchBtn.disabled = true;
    const rt = now - stimulusStart;
    const item = stream[targetIdx];
    const seg = segments[targetIdx];
    seg?.classList.remove('is-current');

    if (item.isTarget) {
      hits += 1;
      hitRTs.push(rt);
      seg?.classList.add('is-hit');
      ringWrap.classList.add('is-hit');
      feedbackEl.textContent = `${Math.round(rt)} ms`;
      feedbackEl.className = 'nback-feedback is-hit';
      combo?.registerHit({
        x,
        y,
        color: item.isMystery ? '#FFE066' : '#15B87B',
        isMystery: item.isMystery,
      });
    } else {
      falseAlarms += 1;
      seg?.classList.add('is-fa');
      ringWrap.classList.add('is-fa');
      feedbackEl.textContent = 'No match';
      feedbackEl.className = 'nback-feedback is-fa';
      combo?.registerMiss({ x, y, label: 'NO MATCH' });
    }
  }

  function handleVisibility() {
    if (document.hidden && !destroyed) {
      paused = true;
      accepting = false;
      clearTimers();
      pauseEl.hidden = false;
      combo?.setPaused(true);
    }
  }

  ringWrap.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    if (paused) {
      paused = false;
      pauseEl.hidden = true;
      combo?.setPaused(false);
      nextItem();
      return;
    }
    handleMatch(e.clientX, e.clientY);
  });

  matchBtn.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    handleMatch(e.clientX, e.clientY);
  });

  function handleKeyDown(e) {
    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      handleMatch();
    }
  }

  window.addEventListener('keydown', handleKeyDown);
  document.addEventListener('visibilitychange', handleVisibility);
  nextItem();

  return {
    destroy() {
      destroyed = true;
      clearTimers();
      vfx?.setFeverMode(false);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('visibilitychange', handleVisibility);
    },
  };
}
