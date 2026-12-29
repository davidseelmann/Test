// Chromatic Interference (Stroop Task) — Executive Control & Inhibition
// Upgraded with glossy 3D toy buttons, golden mystery trials, combo/Fever integration,
// spring-pop stimuli, hitstop/VFX bursts, diegetic first-play hint, and visibility pause.
import { JUICE_CONFIG } from '../config/juice-config.js?v=5';
import { isHintSeen, markHintSeen } from '../engine/combo.js?v=5';

const TOTAL_TRIALS = 16;
const COLORS = [
  { id: 'red', label: 'Red', hex: '#F04458', lip: '#C2293C', bg: '#FFEBEF', border: '#F8BDC8', numKey: '1', letterKey: 'r' },
  { id: 'blue', label: 'Blue', hex: '#3B82F6', lip: '#2563C9', bg: '#EAF2FF', border: '#B9D4FF', numKey: '2', letterKey: 'b' },
  { id: 'green', label: 'Green', hex: '#15B87B', lip: '#0D8558', bg: '#E3FBF1', border: '#AEEAD1', numKey: '3', letterKey: 'g' },
  { id: 'amber', label: 'Amber', hex: '#F59E0B', lip: '#C27804', bg: '#FFF6DE', border: '#F7DC94', numKey: '4', letterKey: 'a' },
];

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function buildTrials() {
  const incongruentCount = Math.round(TOTAL_TRIALS * 0.7);
  const flags = [];
  for (let i = 0; i < TOTAL_TRIALS; i += 1) {
    flags.push(i < incongruentCount);
  }
  for (let i = flags.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [flags[i], flags[j]] = [flags[j], flags[i]];
  }

  const trials = [];
  let prevSig = '';
  let mysteryCount = 0;
  for (let i = 0; i < flags.length; i += 1) {
    const isIncongruent = flags[i];
    let wordObj;
    let inkObj;
    let guard = 0;
    do {
      inkObj = COLORS[Math.floor(Math.random() * COLORS.length)];
      if (isIncongruent) {
        const others = COLORS.filter((c) => c.id !== inkObj.id);
        wordObj = others[Math.floor(Math.random() * others.length)];
      } else {
        wordObj = inkObj;
      }
      guard += 1;
    } while (`${wordObj.id}-${inkObj.id}` === prevSig && guard < 20);
    prevSig = `${wordObj.id}-${inkObj.id}`;
    const isMystery = i > 1 && mysteryCount < 2 && Math.random() < JUICE_CONFIG.mystery.spawnChance * 0.65;
    if (isMystery) mysteryCount += 1;
    trials.push({ wordObj, inkObj, isIncongruent, isMystery });
  }
  return trials;
}

export function runStroopTest(container, { onProgress, onComplete, juice = {} }) {
  const { combo, vfx } = juice;
  const startedAt = performance.now();
  const guardUntil = startedAt + JUICE_CONFIG.controls.guardMs;
  const trials = buildTrials();
  let currentIndex = 0;
  let trialStart = 0;
  let accepting = false;
  let paused = false;
  let timerId = null;
  let destroyed = false;
  let showHint = !isHintSeen('stroop');

  const congruentRTs = [];
  const incongruentRTs = [];
  let correctCount = 0;

  container.innerHTML = `
    <div class="stage-progress-track">
      <div class="stage-progress-fill" id="stroop-progress"></div>
    </div>
    <div class="stroop-stage">
      <p class="stroop-prompt">Tap the ink color!</p>
      <div class="stroop-stimulus-box" id="stroop-box">
        <div class="stroop-mystery-tag" id="stroop-mystery" hidden>★ BONUS!</div>
        <div class="stroop-word" id="stroop-word" aria-live="polite"></div>
        <div class="stroop-feedback-pill" id="stroop-feedback"></div>
        <div class="pause-overlay" id="stroop-pause" hidden>
          <div class="pause-pill">Paused · Tap to resume</div>
        </div>
      </div>
      <div class="stroop-buttons" role="group" aria-label="Color choices">
        ${COLORS.map((c) => `
          <button type="button" class="stroop-btn" id="stroop-btn-${c.id}" data-color="${c.id}"
            style="--stroop-bg:${c.bg};--stroop-border:${c.border};--stroop-lip:${c.lip};--stroop-hex:${c.hex};">
            <span class="stroop-btn-swatch">
              <span class="stroop-swatch-dot" style="background:${c.hex}"></span>
              <span>${c.label}</span>
            </span>
            <span class="stroop-btn-key">${c.numKey} · ${c.letterKey.toUpperCase()}</span>
          </button>
        `).join('')}
      </div>
    </div>
  `;

  const boxEl = container.querySelector('#stroop-box');
  const mysteryEl = container.querySelector('#stroop-mystery');
  const wordEl = container.querySelector('#stroop-word');
  const feedbackEl = container.querySelector('#stroop-feedback');
  const progressEl = container.querySelector('#stroop-progress');
  const pauseEl = container.querySelector('#stroop-pause');
  const buttons = [...container.querySelectorAll('.stroop-btn')];
  const buttonMap = Object.fromEntries(buttons.map((b) => [b.dataset.color, b]));

  function clearTimer() {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  }

  function clearFlashes() {
    boxEl.className = 'stroop-stimulus-box';
    for (const b of buttons) {
      b.classList.remove('is-correct-flash', 'is-wrong-flash', 'is-hint-flash', 'is-guide-pulse');
    }
  }

  function showTrial() {
    if (destroyed || paused) return;
    if (currentIndex >= TOTAL_TRIALS) {
      finishTest();
      return;
    }
    const trial = trials[currentIndex];
    onProgress?.(`${currentIndex + 1}/${TOTAL_TRIALS}`);
    progressEl.style.width = `${(currentIndex / TOTAL_TRIALS) * 100}%`;
    clearFlashes();
    feedbackEl.textContent = '';
    feedbackEl.className = 'stroop-feedback-pill';
    mysteryEl.hidden = !trial.isMystery;
    if (trial.isMystery) boxEl.classList.add('is-mystery');

    wordEl.textContent = trial.wordObj.label.toUpperCase();
    wordEl.style.color = trial.inkObj.hex;
    wordEl.classList.remove('is-pop-in');
    void wordEl.offsetWidth;
    wordEl.classList.add('is-pop-in');
    wordEl.style.opacity = '1';

    if (showHint && currentIndex === 0) {
      buttonMap[trial.inkObj.id]?.classList.add('is-guide-pulse');
    }

    trialStart = performance.now();
    accepting = true;
  }

  function finishTest() {
    if (destroyed) return;
    accepting = false;
    progressEl.style.width = '100%';

    const accuracy = Math.round((correctCount / TOTAL_TRIALS) * 100);
    const congRT = Math.round(median(congruentRTs));
    const incongRT = Math.round(median(incongruentRTs.length ? incongruentRTs : congruentRTs));
    const interference = Math.max(0, incongRT - (congRT || incongRT));

    onComplete({
      primaryMetric: incongRT,
      primaryUnit: 'ms',
      durationMs: performance.now() - startedAt,
      metrics: {
        accuracy,
        congruentRT: congRT,
        incongruentRT: incongRT,
        interference,
        correctCount,
        totalTrials: TOTAL_TRIALS,
      },
      summaryItems: [
        { label: 'Accuracy', value: `${accuracy}%` },
        { label: 'Conflict RT', value: `${incongRT} ms` },
        { label: 'Match RT', value: congRT ? `${congRT} ms` : '—' },
        { label: 'Cost', value: `${interference} ms` },
        { label: 'Hits', value: `${correctCount}/${TOTAL_TRIALS}` },
      ],
    });
  }

  function handleAnswer(colorId, clientX, clientY) {
    if (destroyed || paused || !accepting || performance.now() < guardUntil) return;
    accepting = false;
    const rt = performance.now() - trialStart;
    const trial = trials[currentIndex];
    const isCorrect = colorId === trial.inkObj.id;
    const tappedBtn = buttonMap[colorId];
    const trueBtn = buttonMap[trial.inkObj.id];

    if (showHint) {
      showHint = false;
      markHintSeen('stroop');
    }

    const rect = (tappedBtn || boxEl).getBoundingClientRect();
    const x = Number.isFinite(clientX) ? clientX : rect.left + rect.width / 2;
    const y = Number.isFinite(clientY) ? clientY : rect.top + rect.height / 2;

    if (isCorrect) {
      correctCount += 1;
      if (trial.isIncongruent) incongruentRTs.push(rt);
      else congruentRTs.push(rt);
      boxEl.classList.add('is-hit');
      tappedBtn?.classList.add('is-correct-flash');
      feedbackEl.textContent = `${Math.round(rt)} ms`;
      feedbackEl.className = 'stroop-feedback-pill is-ok';
      combo?.registerHit({
        x,
        y,
        color: trial.inkObj.hex,
        isMystery: trial.isMystery,
      });
    } else {
      boxEl.classList.add('is-err');
      tappedBtn?.classList.add('is-wrong-flash');
      trueBtn?.classList.add('is-hint-flash');
      feedbackEl.textContent = trial.inkObj.label;
      feedbackEl.className = 'stroop-feedback-pill is-err';
      combo?.registerMiss({ x, y, label: trial.inkObj.label.toUpperCase() });
    }

    currentIndex += 1;
    progressEl.style.width = `${(currentIndex / TOTAL_TRIALS) * 100}%`;

    timerId = setTimeout(() => {
      if (destroyed || paused) return;
      wordEl.style.opacity = '0';
      timerId = setTimeout(showTrial, 90);
    }, isCorrect ? 220 : 390);
  }

  function handleVisibility() {
    if (document.hidden && !destroyed) {
      paused = true;
      accepting = false;
      clearTimer();
      pauseEl.hidden = false;
      combo?.setPaused(true);
    }
  }

  pauseEl.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!paused || destroyed) return;
    paused = false;
    pauseEl.hidden = true;
    combo?.setPaused(false);
    showTrial();
  });

  const btnHandlers = buttons.map((btn) => {
    const fn = (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      handleAnswer(btn.dataset.color, e.clientX, e.clientY);
    };
    btn.addEventListener('pointerdown', fn);
    return { btn, fn };
  });

  function handleKeyDown(e) {
    if (e.repeat || !accepting || paused) return;
    const k = e.key.toLowerCase();
    const match = COLORS.find((c) => c.numKey === k || c.letterKey === k);
    if (match) {
      e.preventDefault();
      handleAnswer(match.id);
    }
  }

  window.addEventListener('keydown', handleKeyDown);
  document.addEventListener('visibilitychange', handleVisibility);
  showTrial();

  return {
    destroy() {
      destroyed = true;
      clearTimer();
      vfx?.setFeverMode(false);
      for (const { btn, fn } of btnHandlers) {
        btn.removeEventListener('pointerdown', fn);
      }
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('visibilitychange', handleVisibility);
    },
  };
}
