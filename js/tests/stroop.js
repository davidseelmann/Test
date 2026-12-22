// Chromatic Interference (Stroop Task) — Executive Control & Inhibition
import { clampScore } from './catalog.js';
import { playCorrect, playError, playComplete } from '../audio.js';

const TOTAL_TRIALS = 16;
const COLORS = [
  { id: 'red', label: 'Red', hex: '#C63A32', numKey: '1', letterKey: 'r' },
  { id: 'blue', label: 'Blue', hex: '#2B5EA8', numKey: '2', letterKey: 'b' },
  { id: 'green', label: 'Green', hex: '#247A53', numKey: '3', letterKey: 'g' },
  { id: 'amber', label: 'Amber', hex: '#C98218', numKey: '4', letterKey: 'a' },
];

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function buildTrials() {
  const incongruentCount = Math.round(TOTAL_TRIALS * 0.7); // 11 incongruent, 5 congruent
  const flags = [];
  for (let i = 0; i < TOTAL_TRIALS; i += 1) {
    flags.push(i < incongruentCount);
  }
  // Fisher-Yates shuffle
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
      <p class="stroop-prompt">Select the <strong>ink color</strong>, ignoring what the word reads</p>
      <div class="stroop-stimulus-box">
        <div class="stroop-word" id="stroop-word" aria-live="polite"></div>
        <div class="stroop-feedback-pill" id="stroop-feedback"></div>
      </div>
      <div class="stroop-buttons" role="group" aria-label="Color choices">
        ${COLORS.map((c) => `
          <button type="button" class="stroop-btn" id="stroop-btn-${c.id}" data-color="${c.id}">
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

  const wordEl = container.querySelector('#stroop-word');
  const feedbackEl = container.querySelector('#stroop-feedback');
  const progressEl = container.querySelector('#stroop-progress');
  const buttons = [...container.querySelectorAll('.stroop-btn')];

  function clearTimer() {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  }

  function showTrial() {
    if (destroyed) return;
    if (currentIndex >= TOTAL_TRIALS) {
      finishTest();
      return;
    }
    const trial = trials[currentIndex];
    onProgress?.(`Trial ${currentIndex + 1} of ${TOTAL_TRIALS}`);
    progressEl.style.width = `${(currentIndex / TOTAL_TRIALS) * 100}%`;
    feedbackEl.textContent = '';
    feedbackEl.className = 'stroop-feedback-pill';

    wordEl.textContent = trial.wordObj.label.toUpperCase();
    wordEl.style.color = trial.inkObj.hex;
    wordEl.style.transform = 'scale(0.96)';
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

    const accuracy = Math.round((correctCount / TOTAL_TRIALS) * 100);
    const congRT = Math.round(median(congruentRTs));
    const incongRT = Math.round(median(incongruentRTs.length ? incongruentRTs : congruentRTs));
    const interference = Math.max(0, incongRT - (congRT || incongRT));

    // Accuracy worth up to 60 pts, incongruent speed up to 40 pts (anchored 550ms -> 40, 1400ms -> 0)
    const accPts = (accuracy / 100) * 60;
    const speedPts = Math.max(0, Math.min(40, ((1400 - incongRT) / 850) * 40));
    const score = clampScore(accPts + speedPts, 10, 100);

    onComplete({
      score,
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
        { label: 'Incongruent RT', value: `${incongRT} ms` },
        { label: 'Congruent RT', value: congRT ? `${congRT} ms` : '—' },
        { label: 'Interference Cost', value: `${interference} ms` },
        { label: 'Correct Trials', value: `${correctCount}/${TOTAL_TRIALS}` },
      ],
    });
  }

  function handleAnswer(colorId) {
    if (destroyed || !accepting) return;
    accepting = false;
    const rt = performance.now() - trialStart;
    const trial = trials[currentIndex];
    const isCorrect = colorId === trial.inkObj.id;

    if (isCorrect) {
      correctCount += 1;
      if (trial.isIncongruent) incongruentRTs.push(rt);
      else congruentRTs.push(rt);
      feedbackEl.textContent = `${Math.round(rt)} ms`;
      feedbackEl.className = 'stroop-feedback-pill is-ok';
      playCorrect();
    } else {
      feedbackEl.textContent = `Ink was ${trial.inkObj.label}`;
      feedbackEl.className = 'stroop-feedback-pill is-err';
      playError();
    }

    currentIndex += 1;
    progressEl.style.width = `${(currentIndex / TOTAL_TRIALS) * 100}%`;

    timerId = setTimeout(() => {
      if (destroyed) return;
      wordEl.textContent = '';
      timerId = setTimeout(showTrial, 140);
    }, 320);
  }

  const btnHandlers = buttons.map((btn) => {
    const fn = () => handleAnswer(btn.dataset.color);
    btn.addEventListener('click', fn);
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
        btn.removeEventListener('click', fn);
      }
      window.removeEventListener('keydown', handleKeyDown);
    },
  };
}
