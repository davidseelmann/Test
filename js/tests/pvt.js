// Psychomotor Vigilance Task (PVT) — Alertness & Reaction Speed
import { clampScore } from './catalog.js';
import { playGo, playError, playSoftTick, playComplete } from '../audio.js';

const TOTAL_TRIALS = 7;
const MIN_DELAY_MS = 1500;
const MAX_DELAY_MS = 4500;
const ANTICIPATION_MS = 100;
const LAPSE_THRESHOLD_MS = 500;

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function stdDev(values) {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

export function runPVTTest(container, { onProgress, onComplete }) {
  const startedAt = performance.now();
  const guardUntil = startedAt + 220;
  const rts = [];
  let falseStarts = 0;
  let state = 'waiting'; // waiting | go | feedback | early | done
  let goTime = 0;
  let timerId = null;
  let destroyed = false;

  container.innerHTML = `
    <div class="stage-progress-track">
      <div class="stage-progress-fill" id="pvt-progress-fill"></div>
    </div>
    <div class="pvt-stage state-waiting" id="pvt-pad" role="button" tabindex="0" aria-label="Tap when green">
      <div class="pvt-headline" id="pvt-headline">Wait for green</div>
      <div class="pvt-rt" id="pvt-rt" hidden></div>
      <div class="pvt-sub" id="pvt-sub">Tap when green</div>
    </div>
    <div class="pvt-trials-strip" id="pvt-chips" aria-label="Reaction times">
      ${Array.from({ length: TOTAL_TRIALS }, (_, i) => `<div class="pvt-chip" data-chip="${i}">—</div>`).join('')}
    </div>
  `;

  const pad = container.querySelector('#pvt-pad');
  const headline = container.querySelector('#pvt-headline');
  const rtEl = container.querySelector('#pvt-rt');
  const sub = container.querySelector('#pvt-sub');
  const progressFill = container.querySelector('#pvt-progress-fill');
  const chips = [...container.querySelectorAll('.pvt-chip')];

  function clearTimer() {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  }

  function updateProgress() {
    onProgress?.(`${Math.min(rts.length + 1, TOTAL_TRIALS)}/${TOTAL_TRIALS}`);
    progressFill.style.width = `${(rts.length / TOTAL_TRIALS) * 100}%`;
  }

  function scheduleTrial() {
    if (destroyed) return;
    clearTimer();
    state = 'waiting';
    pad.className = 'pvt-stage state-waiting';
    headline.textContent = 'Wait for green';
    rtEl.hidden = true;
    sub.textContent = 'Tap when green';
    updateProgress();

    const delay = MIN_DELAY_MS + Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS);
    timerId = setTimeout(() => {
      if (destroyed) return;
      state = 'go';
      goTime = performance.now();
      pad.className = 'pvt-stage state-go';
      headline.textContent = 'TAP';
      rtEl.hidden = true;
      sub.textContent = '';
      playGo();
    }, delay);
  }

  function finishTest() {
    if (destroyed) return;
    state = 'done';
    clearTimer();
    const med = Math.round(median(rts));
    const mean = Math.round(rts.reduce((a, b) => a + b, 0) / rts.length);
    const fastest = Math.round(Math.min(...rts));
    const sd = Math.round(stdDev(rts));
    const lapses = rts.filter((t) => t > LAPSE_THRESHOLD_MS).length;
    const score = clampScore(100 - (med - 190) / 3.0 - lapses * 7 - falseStarts * 3, 10, 100);

    progressFill.style.width = '100%';
    playComplete();

    onComplete({
      score,
      primaryMetric: med,
      primaryUnit: 'ms',
      durationMs: performance.now() - startedAt,
      metrics: {
        medianRT: med,
        meanRT: mean,
        fastestRT: fastest,
        variabilitySD: sd,
        lapses,
        falseStarts,
        trials: rts.map((t) => Math.round(t)),
      },
      summaryItems: [
        { label: 'Median', value: `${med} ms` },
        { label: 'Fastest', value: `${fastest} ms` },
        { label: 'Mean', value: `${mean} ms` },
        { label: 'SD', value: `±${sd} ms` },
        { label: 'Lapses', value: String(lapses) },
        { label: 'Early', value: String(falseStarts) },
      ],
    });
  }

  function triggerResponse() {
    if (destroyed || performance.now() < guardUntil || state === 'done' || state === 'feedback' || state === 'early') return;

    if (state === 'waiting') {
      clearTimer();
      falseStarts += 1;
      state = 'early';
      pad.className = 'pvt-stage state-early';
      headline.textContent = 'Too early';
      rtEl.hidden = true;
      sub.textContent = 'Wait for green';
      playError();
      timerId = setTimeout(scheduleTrial, 1000);
      return;
    }

    if (state === 'go') {
      const elapsed = performance.now() - goTime;
      if (elapsed < ANTICIPATION_MS) {
        falseStarts += 1;
        state = 'early';
        pad.className = 'pvt-stage state-early';
        headline.textContent = 'Too early';
        rtEl.hidden = true;
        sub.textContent = 'Wait for green';
        playError();
        timerId = setTimeout(scheduleTrial, 1000);
        return;
      }

      const rt = Math.round(elapsed);
      rts.push(rt);
      const chip = chips[rts.length - 1];
      if (chip) {
        chip.textContent = `${rt}`;
        chip.classList.add('is-done');
      }

      state = 'feedback';
      pad.className = 'pvt-stage state-feedback';
      headline.textContent = rt > LAPSE_THRESHOLD_MS ? 'Slow' : '';
      rtEl.textContent = `${rt} ms`;
      rtEl.hidden = false;
      sub.textContent = `${rts.length}/${TOTAL_TRIALS}`;
      playSoftTick();
      progressFill.style.width = `${(rts.length / TOTAL_TRIALS) * 100}%`;

      if (rts.length >= TOTAL_TRIALS) {
        timerId = setTimeout(finishTest, 650);
      } else {
        timerId = setTimeout(scheduleTrial, 750);
      }
    }
  }

  function handlePointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    triggerResponse();
  }

  function handleKeyDown(e) {
    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      triggerResponse();
    }
  }

  pad.addEventListener('pointerdown', handlePointerDown);
  window.addEventListener('keydown', handleKeyDown);

  scheduleTrial();

  return {
    destroy() {
      destroyed = true;
      clearTimer();
      pad.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    },
  };
}
