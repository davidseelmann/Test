// Chromatic Interference (Stroop Task) — Executive Control & Inhibition
import { playCorrect, playError, playComplete } from '../audio.js?v=4';
import { hapticTap, hapticError, hapticComplete } from '../haptics.js?v=4';

const TOTAL_TRIALS = 16;
const COLORS = [
  { id: 'red', label: 'Red', hex: '#C63A32', bg: '#FDF3F2', border: '#E8C5C2', numKey: '1', letterKey: 'r' },
  { id: 'blue', label: 'Blue', hex: '#2B5EA8', bg: '#F2F6FC', border: '#C3D3E8', numKey: '2', letterKey: 'b' },
  { id: 'green', label: 'Green', hex: '#247A53', bg: '#F1F8F5', border: '#C0DCD0', numKey: '3', letterKey: 'g' },
  { id: 'amber', label: 'Amber', hex: '#C98218', bg: '#FDF8EE', border: '#E9D6B5', numKey: '4', letterKey: 'a' },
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
  for (const isIncongruent of flags) {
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
    trials.push({ wordObj, inkObj, isIncongruent });
  }
  return trials;
}

export function runStroopTest(container, { onProgress, onComplete }) {
  const startedAt = performance.now();
  const guardUntil = startedAt + 220;
  const trials = buildTrials();
  let currentIndex = 0;
  let trialStart = 0;
  let accepting = false;
  let timerId = null;
  let destroyed = false;

  const congruentRTs = [];
  const incongruentRTs = [];
  let correctCount = 0;

  container.innerHTML = `
    <div class="stage-progress-track">
      <div class="stage-progress-fill" id="stroop-progress"></div>
    </div>
    <div class="stroop-stage">
      <p class="stroop-prompt">Tap ink color</p>
      <div class="stroop-stimulus-box" id="stroop-box">
        <div class="stroop-word" id="stroop-word" aria-live="polite"></div>
        <div class="stroop-feedback-pill" id="stroop-feedback"></div>
      </div>
      <div class="stroop-buttons" role="group" aria-label="Color choices">
        ${COLORS.map((c) => `
          <button type="button" class="stroop-btn" id="stroop-btn-${c.id}" data-color="${c.id}"
            style="--stroop-bg:${c.bg};--stroop-border:${c.border};">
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
  const wordEl = container.querySelector('#stroop-word');
  const feedbackEl = container.querySelector('#stroop-feedback');
  const progressEl = container.querySelector('#stroop-progress');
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
      b.classList.remove('is-correct-flash', 'is-wrong-flash', 'is-hint-flash');
    }
  }

  function showTrial() {
    if (destroyed) return;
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

    wordEl.textContent = trial.wordObj.label.toUpperCase();
    wordEl.style.color = trial.inkObj.hex;
    wordEl.style.transform = 'scale(0.95)';
    wordEl.style.opacity = '1';
    requestAnimationFrame(() => {
      if (!destroyed) wordEl.style.transform = 'scale(1)';
    });

    trialStart = performance.now();
    accepting = true;
  }

  function finishTest() {
    if (destroyed) return;
    accepting = false;
    progressEl.style.width = '100%';
    playComplete();
    hapticComplete();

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

  function handleAnswer(colorId) {
    if (destroyed || !accepting || performance.now() < guardUntil) return;
    accepting = false;
    const rt = performance.now() - trialStart;
    const trial = trials[currentIndex];
    const isCorrect = colorId === trial.inkObj.id;
    const tappedBtn = buttonMap[colorId];
    const trueBtn = buttonMap[trial.inkObj.id];

    if (isCorrect) {
      correctCount += 1;
      if (trial.isIncongruent) incongruentRTs.push(rt);
      else congruentRTs.push(rt);
      boxEl.classList.add('is-hit');
      tappedBtn?.classList.add('is-correct-flash');
      feedbackEl.textContent = `${Math.round(rt)} ms`;
      feedbackEl.className = 'stroop-feedback-pill is-ok';
      playCorrect();
      hapticTap();
    } else {
      boxEl.classList.add('is-err');
      tappedBtn?.classList.add('is-wrong-flash');
      trueBtn?.classList.add('is-hint-flash');
      feedbackEl.textContent = trial.inkObj.label;
      feedbackEl.className = 'stroop-feedback-pill is-err';
      playError();
      hapticError();
    }

    currentIndex += 1;
    progressEl.style.width = `${(currentIndex / TOTAL_TRIALS) * 100}%`;

    timerId = setTimeout(() => {
      if (destroyed) return;
      wordEl.style.opacity = '0';
      timerId = setTimeout(showTrial, 90);
    }, isCorrect ? 220 : 380);
  }

  const btnHandlers = buttons.map((btn) => {
    const fn = (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      handleAnswer(btn.dataset.color);
    };
    btn.addEventListener('pointerdown', fn);
    return { btn, fn };
  });

  function handleKeyDown(e) {
    if (e.repeat || !accepting) return;
    const k = e.key.toLowerCase();
    const match = COLORS.find((c) => c.numKey === k || c.letterKey === k);
    if (match) {
      e.preventDefault();
      handleAnswer(match.id);
    }
  }

  window.addEventListener('keydown', handleKeyDown);
  showTrial();

  return {
    destroy() {
      destroyed = true;
      clearTimer();
      for (const { btn, fn } of btnHandlers) {
        btn.removeEventListener('pointerdown', fn);
      }
      window.removeEventListener('keydown', handleKeyDown);
    },
  };
}
