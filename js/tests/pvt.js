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
    <div class="pvt-stage state-waiting" id="pvt-pad" role="button" tabindex="0" aria-label="Reaction pad. Wait for green, then tap or press Space.">
      <div class="pvt-headline" id="pvt-headline">Wait for green</div>
      <div class="pvt-rt" id="pvt-rt" hidden></div>
      <div class="pvt-sub" id="pvt-sub">Tap anywhere here or press Space when the surface turns green</div>
    </div>
    <div class="pvt-trials-strip" id="pvt-chips" aria-label="Recorded reaction times">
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
    onProgress?.(`Trial ${Math.min(rts.length + 1, TOTAL_TRIALS)} of ${TOTAL_TRIALS}`);
    progressFill.style.width = `${(rts.length / TOTAL_TRIALS) * 100}%`;
  }

  function scheduleTrial() {
    if (destroyed) return;
    clearTimer();
    state = 'waiting';
    pad.className = 'pvt-stage state-waiting';
    headline.textContent = 'Wait for green';
    rtEl.hidden = true;
    sub.textContent = rts.length === 0 ? 'Keep your finger or thumb ready on Space or the surface' : 'Hold steady…';
    updateProgress();

    const delay = MIN_DELAY_MS + Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS);
    timerId = setTimeout(() => {
      if (destroyed) return;
      state = 'go';
      goTime = performance.now();
      pad.className = 'pvt-stage state-go';
      headline.textContent = 'Tap now';
      rtEl.hidden = true;
      sub.textContent = 'Space or tap';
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
        { label: 'Median RT', value: `${med} ms` },
        { label: 'Fastest', value: `${fastest} ms` },
        { label: 'Mean RT', value: `${mean} ms` },
        { label: 'Variability', value: `±${sd} ms` },
        { label: 'Lapses (>500ms)', value: String(lapses) },
        { label: 'False Starts', value: String(falseStarts) },
      ],
    });
  }

  function triggerResponse() {
    if (destroyed || state === 'done' || state === 'feedback' || state === 'early') return;

    if (state === 'waiting') {
      clearTimer();
      falseStarts += 1;
      state = 'early';
      pad.className = 'pvt-stage state-early';
      headline.textContent = 'Too early';
      rtEl.hidden = true;
      sub.textContent = 'Wait until the surface turns green — retrying trial';
      playError();
      timerId = setTimeout(scheduleTrial, 1100);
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
        sub.textContent = 'Anticipation detected (<100 ms) — retrying trial';
        playError();
        timerId = setTimeout(scheduleTrial, 1100);
        return;
      }

      const rt = Math.round(elapsed);
      rts.push(rt);
      const chip = chips[rts.length - 1];
      if (chip) {
        chip.textContent = `${rt} ms`;
        chip.classList.add('is-done');
      }

      state = 'feedback';
      pad.className = 'pvt-stage state-feedback';
      headline.textContent = rt > LAPSE_THRESHOLD_MS ? 'Slow response (lapse)' : 'Recorded';
      rtEl.textContent = `${rt} ms`;
      rtEl.hidden = false;
      sub.textContent = rts.length >= TOTAL_TRIALS ? 'Calculating summary…' : `Trial ${rts.length} of ${TOTAL_TRIALS} complete`;
      playSoftTick();
      progressFill.style.width = `${(rts.length / TOTAL_TRIALS) * 100}%`;

      if (rts.length >= TOTAL_TRIALS) {
        timerId = setTimeout(finishTest, 750);
      } else {
        timerId = setTimeout(scheduleTrial, 850);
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
