// Psychomotor Vigilance Task (PVT) — Alertness & Reaction Speed
// Upgraded with living Pip mascot, Golden Mystery Star GO, hitstop/particles/shake,
// diegetic first-play hint, combo/Fever integration, and visibilitychange pause.
import { playGo, playSoftTick, playBoing } from '../audio.js?v=5';
import { hapticGo } from '../haptics.js?v=5';
import { JUICE_CONFIG } from '../config/juice-config.js?v=5';
import { MascotController } from '../engine/mascot.js?v=5';
import { isHintSeen, markHintSeen } from '../engine/combo.js?v=5';

const TOTAL_TRIALS = 7;
const MIN_DELAY_MS = 1500;
const MAX_DELAY_MS = 4200;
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

export function runPVTTest(container, { onProgress, onComplete, juice = {} }) {
  const { combo, vfx, themeId, accessories } = juice;
  const startedAt = performance.now();
  const guardUntil = startedAt + JUICE_CONFIG.controls.guardMs;
  const rts = [];
  let falseStarts = 0;
  let state = 'waiting'; // waiting | go | feedback | early | paused | done
  let isMysteryTrial = false;
  let goTime = 0;
  let timerId = null;
  let remainingDelayMs = 0;
  let scheduledAt = 0;
  let destroyed = false;
  let showHint = !isHintSeen('pvt');

  container.innerHTML = `
    <div class="stage-progress-track">
      <div class="stage-progress-fill" id="pvt-progress-fill"></div>
    </div>
    <div class="pvt-stage state-waiting" id="pvt-pad" role="button" tabindex="0" aria-label="Tap when green">
      <div class="pvt-mystery-badge" id="pvt-mystery-badge" hidden>★ BONUS!</div>
      <div class="pvt-focal-ring" aria-hidden="true">
        <span class="pvt-ring-outer"></span>
        <canvas class="pvt-mascot-canvas" id="pvt-mascot" data-size="112"></canvas>
      </div>
      <div class="pvt-headline" id="pvt-headline">Wait for green</div>
      <div class="pvt-rt" id="pvt-rt" hidden></div>
      <div class="pvt-sub" id="pvt-sub">Tap when green</div>
      ${showHint ? '<div class="diegetic-hint" id="pvt-hint" aria-hidden="true"><span class="diegetic-hint-ring"></span><span class="diegetic-hint-dot"></span></div>' : ''}
      <div class="pause-overlay" id="pvt-pause" hidden>
        <div class="pause-pill">Paused · Tap to resume</div>
      </div>
    </div>
    <div class="pvt-trials-strip" id="pvt-chips" aria-label="Reaction times">
      ${Array.from({ length: TOTAL_TRIALS }, (_, i) => `<div class="pvt-chip" data-chip="${i}">—</div>`).join('')}
    </div>
  `;

  const pad = container.querySelector('#pvt-pad');
  const mysteryBadge = container.querySelector('#pvt-mystery-badge');
  const headline = container.querySelector('#pvt-headline');
  const rtEl = container.querySelector('#pvt-rt');
  const sub = container.querySelector('#pvt-sub');
  const progressFill = container.querySelector('#pvt-progress-fill');
  const hintEl = container.querySelector('#pvt-hint');
  const pauseEl = container.querySelector('#pvt-pause');
  const chips = [...container.querySelectorAll('.pvt-chip')];
  const mascotCanvas = container.querySelector('#pvt-mascot');

  const mascot = new MascotController(mascotCanvas, { themeId, accessories, mood: 'anticipation' });

  function clearTimer() {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  }

  function dismissHint() {
    if (!showHint) return;
    showHint = false;
    markHintSeen('pvt');
    hintEl?.remove();
  }

  function updateProgress() {
    onProgress?.(`${Math.min(rts.length + 1, TOTAL_TRIALS)}/${TOTAL_TRIALS}`);
    progressFill.style.width = `${(rts.length / TOTAL_TRIALS) * 100}%`;
  }

  function highlightChips() {
    if (!rts.length) return;
    const fastest = Math.min(...rts);
    chips.forEach((chip, i) => {
      if (i >= rts.length) return;
      const val = rts[i];
      chip.textContent = `${val}`;
      chip.className = 'pvt-chip is-done';
      if (val > LAPSE_THRESHOLD_MS) chip.classList.add('is-lapse');
      else if (val === fastest) chip.classList.add('is-fastest');
    });
  }

  function scheduleTrial() {
    if (destroyed) return;
    clearTimer();
    state = 'waiting';
    isMysteryTrial = rts.length > 0 && Math.random() < JUICE_CONFIG.mystery.spawnChance;
    mysteryBadge.hidden = true;
    pad.className = 'pvt-stage state-waiting';
    headline.textContent = 'Wait for green';
    rtEl.hidden = true;
    sub.textContent = 'Tap when green';
    mascot.setMood('anticipation');
    updateProgress();

    const delay = MIN_DELAY_MS + Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS);
    remainingDelayMs = delay;
    scheduledAt = performance.now();
    timerId = setTimeout(triggerGo, delay);
  }

  function triggerGo() {
    if (destroyed || state === 'paused') return;
    state = 'go';
    goTime = performance.now();
    pad.className = isMysteryTrial ? 'pvt-stage state-go is-mystery' : 'pvt-stage state-go';
    mysteryBadge.hidden = !isMysteryTrial;
    headline.textContent = isMysteryTrial ? 'GOLD TAP!' : 'TAP!';
    rtEl.hidden = true;
    sub.textContent = isMysteryTrial ? 'Bonus Star!' : '';
    mascot.setMood(isMysteryTrial ? 'fever' : 'surprised');
    mascot.bounce(isMysteryTrial ? 1.3 : 1.0);
    playGo();
    if (isMysteryTrial) playBoing();
    hapticGo();
    const rect = pad.getBoundingClientRect();
    vfx?.spawnRing(rect.left + rect.width / 2, rect.top + rect.height / 2, isMysteryTrial ? '#FFE066' : '#FFFFFF', 140);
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

    progressFill.style.width = '100%';
    onComplete({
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

  function triggerResponse(clientX, clientY) {
    if (destroyed || performance.now() < guardUntil || state === 'done' || state === 'feedback' || state === 'early') return;
    if (state === 'paused') {
      resumeGame();
      return;
    }

    const rect = pad.getBoundingClientRect();
    const x = Number.isFinite(clientX) ? clientX : rect.left + rect.width / 2;
    const y = Number.isFinite(clientY) ? clientY : rect.top + rect.height / 2;

    if (state === 'waiting') {
      clearTimer();
      falseStarts += 1;
      state = 'early';
      pad.className = 'pvt-stage state-early';
      headline.textContent = 'Too soon!';
      rtEl.hidden = true;
      sub.textContent = 'Wait for green';
      mascot.oops();
      combo?.registerMiss({ x, y, label: 'WHOA!' });
      timerId = setTimeout(scheduleTrial, 900);
      return;
    }

    if (state === 'go') {
      // Measure RT BEFORE any VFX/hitstop call for pure scientific precision!
      const elapsed = performance.now() - goTime;
      dismissHint();

      if (elapsed < ANTICIPATION_MS) {
        falseStarts += 1;
        state = 'early';
        pad.className = 'pvt-stage state-early';
        mysteryBadge.hidden = true;
        headline.textContent = 'Too soon!';
        rtEl.hidden = true;
        sub.textContent = 'Wait for green';
        mascot.oops();
        combo?.registerMiss({ x, y, label: 'EARLY!' });
        timerId = setTimeout(scheduleTrial, 900);
        return;
      }

      const rt = Math.round(elapsed);
      rts.push(rt);
      highlightChips();

      state = 'feedback';
      mysteryBadge.hidden = true;
      pad.className = 'pvt-stage state-feedback';
      headline.textContent = rt <= 240 ? 'ZOOM!' : (rt > LAPSE_THRESHOLD_MS ? 'Got it!' : 'Nice!');
      rtEl.textContent = `${rt} ms`;
      rtEl.hidden = false;
      sub.textContent = `${rts.length}/${TOTAL_TRIALS}`;
      progressFill.style.width = `${(rts.length / TOTAL_TRIALS) * 100}%`;

      if (rt <= LAPSE_THRESHOLD_MS) {
        combo?.registerHit({
          x,
          y,
          color: rt <= 260 ? '#FFB800' : '#15B87B',
          label: isMysteryTrial ? '' : `${rt}ms!`,
          isMystery: isMysteryTrial,
        });
        mascot.celebrate();
      } else {
        playSoftTick();
        mascot.bounce(0.7);
        vfx?.burstStars(x, y, 8, '#15B87B');
      }

      if (rts.length >= TOTAL_TRIALS) {
        timerId = setTimeout(finishTest, 640);
      } else {
        timerId = setTimeout(scheduleTrial, 720);
      }
    }
  }

  function pauseGame() {
    if (destroyed || state === 'done' || state === 'paused') return;
    if (state === 'waiting') {
      remainingDelayMs = Math.max(400, remainingDelayMs - (performance.now() - scheduledAt));
    }
    clearTimer();
    state = 'paused';
    pauseEl.hidden = false;
    combo?.setPaused(true);
  }

  function resumeGame() {
    if (destroyed || state !== 'paused') return;
    pauseEl.hidden = true;
    combo?.setPaused(false);
    scheduleTrial();
  }

  function handleVisibility() {
    if (document.hidden) pauseGame();
  }

  function handlePointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    mascot.lookAtClient(e.clientX, e.clientY);
    triggerResponse(e.clientX, e.clientY);
  }

  function handleKeyDown(e) {
    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      triggerResponse();
    }
  }

  pad.addEventListener('pointerdown', handlePointerDown);
  window.addEventListener('keydown', handleKeyDown);
  document.addEventListener('visibilitychange', handleVisibility);

  scheduleTrial();

  return {
    destroy() {
      destroyed = true;
      clearTimer();
      mascot.destroy();
      pad.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('visibilitychange', handleVisibility);
    },
  };
}
