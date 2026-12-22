// Working Memory Stream (2-Back Task) — Continuous Updating & Focus
import { playCorrect, playError, playSoftTick, playComplete } from '../audio.js?v=4';
import { hapticTap, hapticError, hapticComplete } from '../haptics.js?v=4';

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
  for (let i = 0; i < TOTAL_ITEMS; i += 1) {
    const isTarget = targetSet.has(i);
    if (isTarget) {
      stream.push({ letter: stream[i - 2].letter, isTarget: true });
    } else {
      const forbidden = new Set();
      if (i >= 2) forbidden.add(stream[i - 2].letter);
      const pool = LETTERS.filter((l) => !forbidden.has(l));
      const letter = pool[Math.floor(Math.random() * pool.length)];
      stream.push({ letter, isTarget: false });
    }
  }
  return stream;
}

export function runNBackTest(container, { onProgress, onComplete }) {
  const startedAt = performance.now();
  const guardUntil = startedAt + 220;
  const stream = buildStream();
  let index = -1;
  let respondedThisItem = false;
  let stimulusStart = 0;
  let accepting = false;
  let rafId = null;
  let timerId = null;
  let destroyed = false;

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
      <p class="nback-prompt">Match 2 back</p>
      <div class="nback-center">
        <div class="nback-ring-wrap" id="nback-ring-wrap" role="button" tabindex="0" aria-label="Tap when matching 2 steps ago">
          <svg class="nback-ring-svg" viewBox="0 0 204 204" aria-hidden="true">
            <circle class="nback-ring-bg" cx="102" cy="102" r="${RING_RADIUS}" />
            <circle class="nback-ring-progress" id="nback-ring" cx="102" cy="102" r="${RING_RADIUS}"
              stroke-dasharray="${RING_CIRC.toFixed(2)}" stroke-dashoffset="0" />
          </svg>
          <div class="nback-letter" id="nback-letter" aria-live="polite"></div>
        </div>
        <div class="nback-feedback" id="nback-feedback">Warm-up 1/2</div>
      </div>
      <div class="nback-controls">
        <button type="button" class="nback-match-btn" id="nback-match-btn" disabled>
          <span>Match</span>
          <span class="kbd" style="background:rgba(255,255,255,0.18);border-color:rgba(255,255,255,0.3);color:#fff;">Space</span>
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
    if (destroyed) return;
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
    playComplete();
    hapticComplete();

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
    if (destroyed) return;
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
      if (destroyed) return;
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
      }

      stimulusStart = performance.now();
      rafId = requestAnimationFrame(animateRing);

      timerId = setTimeout(() => {
        if (destroyed) return;
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        nextItem();
      }, STIMULUS_MS);
    }, index === 0 ? 120 : ISI_MS);
  }

  function handleMatch() {
    if (destroyed || !accepting || respondedThisItem || index < 2 || performance.now() < guardUntil) return;
    respondedThisItem = true;
    matchBtn.disabled = true;
    const rt = performance.now() - stimulusStart;
    const item = stream[index];
    const seg = segments[index];
    seg?.classList.remove('is-current');

    if (item.isTarget) {
      hits += 1;
      hitRTs.push(rt);
      seg?.classList.add('is-hit');
      ringWrap.classList.add('is-hit');
      feedbackEl.textContent = `${Math.round(rt)} ms`;
      feedbackEl.className = 'nback-feedback is-hit';
      playCorrect();
      hapticTap();
    } else {
      falseAlarms += 1;
      seg?.classList.add('is-fa');
      ringWrap.classList.add('is-fa');
      feedbackEl.textContent = 'No match';
      feedbackEl.className = 'nback-feedback is-fa';
      playError();
      hapticError();
    }
  }

  function handlePointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    handleMatch();
  }

  function handleKeyDown(e) {
    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      handleMatch();
    }
  }

  matchBtn.addEventListener('pointerdown', handlePointerDown);
  ringWrap.addEventListener('pointerdown', handlePointerDown);
  window.addEventListener('keydown', handleKeyDown);
  nextItem();

  return {
    destroy() {
      destroyed = true;
      clearTimers();
      matchBtn.removeEventListener('pointerdown', handlePointerDown);
      ringWrap.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    },
  };
}
