// Working Memory Stream (2-Back Task) — Continuous Updating & Focus
import { clampScore } from './catalog.js';
import { playCorrect, playError, playSoftTick, playComplete } from '../audio.js';

const TOTAL_ITEMS = 20;
const STIMULUS_MS = 2200;
const ISI_MS = 300;
const LETTERS = ['C', 'H', 'K', 'L', 'Q', 'R', 'S', 'T'];
const RING_RADIUS = 88;
const RING_CIRC = 2 * Math.PI * RING_RADIUS;

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function buildStream() {
  const targetCount = 6 + (Math.random() < 0.5 ? 1 : 0); // 6 or 7 targets (~35%)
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
      <p class="nback-prompt">Press <strong>Match</strong> if the letter matches the one shown <strong>2 steps ago</strong></p>
      <div class="nback-ring-wrap" id="nback-ring-wrap">
        <svg class="nback-ring-svg" viewBox="0 0 196 196" aria-hidden="true">
          <circle class="nback-ring-bg" cx="98" cy="98" r="${RING_RADIUS}" />
          <circle class="nback-ring-progress" id="nback-ring" cx="98" cy="98" r="${RING_RADIUS}"
            stroke-dasharray="${RING_CIRC.toFixed(2)}" stroke-dashoffset="0" />
        </svg>
        <div class="nback-letter" id="nback-letter" aria-live="polite"></div>
      </div>
      <div class="nback-feedback" id="nback-feedback">First two letters are warm-up</div>
      <button type="button" class="nback-match-btn" id="nback-match-btn" disabled>
        <span>Match (2-Back)</span>
        <span class="kbd" style="background:rgba(255,255,255,0.18);border-color:rgba(255,255,255,0.3);color:#fff;">Space</span>
      </button>
    </div>
  `;

  const ringWrap = container.querySelector('#nback-ring-wrap');
  const ringEl = container.querySelector('#nback-ring');
  const letterEl = container.querySelector('#nback-letter');
  const feedbackEl = container.querySelector('#nback-feedback');
  const matchBtn = container.querySelector('#nback-match-btn');
  const progressEl = container.querySelector('#nback-progress');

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
    if (index < 2) return;
    const item = stream[index];
    if (!respondedThisItem) {
      if (item.isTarget) misses += 1;
      else correctRejections += 1;
    }
  }

  function finishTest() {
    if (destroyed) return;
    accepting = false;
    matchBtn.disabled = true;
    clearTimers();
    progressEl.style.width = '100%';
    playComplete();

    const totalTargets = hits + misses;
    const totalNonTargets = falseAlarms + correctRejections;
    const hitRate = totalTargets > 0 ? hits / totalTargets : 0;
    const specificity = totalNonTargets > 0 ? correctRejections / totalNonTargets : 0;
    const balancedAcc = Math.round(((hitRate + specificity) / 2) * 100);
    const medRT = hitRTs.length ? Math.round(median(hitRTs)) : 0;

    // 80% balanced accuracy + 20% speed bonus
    const accPart = (balancedAcc / 100) * 80;
    const speedPart = medRT > 0 ? Math.max(0, Math.min(20, ((1600 - medRT) / 1000) * 20)) : 8;
    const score = clampScore(accPart + speedPart, 10, 100);

    onComplete({
      score,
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
        { label: 'Balanced Acc', value: `${balancedAcc}%` },
        { label: 'Hits', value: `${hits}/${totalTargets}` },
        { label: 'Misses', value: String(misses) },
        { label: 'False Alarms', value: String(falseAlarms) },
        { label: 'Hit RT', value: medRT ? `${medRT} ms` : '—' },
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
    ringWrap.className = 'nback-ring-wrap';
    onProgress?.(`Letter ${index + 1} of ${TOTAL_ITEMS}`);
    progressEl.style.width = `${(index / TOTAL_ITEMS) * 100}%`;

    // Brief blank inter-stimulus gap
    letterEl.classList.add('is-blank');
    ringEl.setAttribute('stroke-dashoffset', '0');

    timerId = setTimeout(() => {
      if (destroyed) return;
      letterEl.textContent = item.letter;
      letterEl.classList.remove('is-blank');
      playSoftTick();

      if (index < 2) {
        feedbackEl.textContent = `Memorize (${index + 1}/2)`;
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
    if (destroyed || !accepting || respondedThisItem || index < 2) return;
    respondedThisItem = true;
    matchBtn.disabled = true;
    const rt = performance.now() - stimulusStart;
    const item = stream[index];

    if (item.isTarget) {
      hits += 1;
      hitRTs.push(rt);
      ringWrap.classList.add('is-hit');
      feedbackEl.textContent = `Match · ${Math.round(rt)} ms`;
      feedbackEl.className = 'nback-feedback is-hit';
      playCorrect();
    } else {
      falseAlarms += 1;
      ringWrap.classList.add('is-fa');
      feedbackEl.textContent = 'Not a 2-back match';
      feedbackEl.className = 'nback-feedback is-fa';
      playError();
    }
  }

  function handleKeyDown(e) {
    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      handleMatch();
    }
  }

  matchBtn.addEventListener('click', handleMatch);
  window.addEventListener('keydown', handleKeyDown);
  nextItem();

  return {
    destroy() {
      destroyed = true;
      clearTimers();
      matchBtn.removeEventListener('click', handleMatch);
      window.removeEventListener('keydown', handleKeyDown);
    },
  };
}
