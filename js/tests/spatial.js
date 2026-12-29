// Spatial Sequence (Corsi Block-Tapping Task) — Visuospatial Working Memory
// Upgraded with glossy 3D toy tiles, 110ms input buffering, golden bonus tiles,
// escalating pentatonic marimba cues, combo/Fever bursts, and visibility pause.
import { playSpatialTile, playCorrect } from '../audio.js?v=5';
import { hapticSuccess } from '../haptics.js?v=5';
import { JUICE_CONFIG } from '../config/juice-config.js?v=5';
import { isHintSeen, markHintSeen } from '../engine/combo.js?v=5';

const START_SPAN = 3;
const MAX_SPAN = 12;
const INITIAL_LIVES = 2;
const FLASH_MS = 450;
const STEP_GAP_MS = 190;

function gridSizeForSpan(span) {
  if (span <= 4) return 3;
  if (span <= 8) return 4;
  return 5;
}

function generateSequence(totalTiles, length) {
  const seq = [];
  while (seq.length < length) {
    const pick = Math.floor(Math.random() * totalTiles);
    if (seq.length > 0 && pick === seq[seq.length - 1]) continue;
    seq.push(pick);
  }
  return seq;
}

export function runSpatialTest(container, { onProgress, onComplete, juice = {} }) {
  const { combo, vfx } = juice;
  const startedAt = performance.now();
  let span = START_SPAN;
  let maxSpanAchieved = 0;
  let roundsCleared = 0;
  let lives = INITIAL_LIVES;
  let totalTaps = 0;
  let correctTaps = 0;
  let sequence = [];
  let userIndex = 0;
  let mysteryTileIdx = -1;
  let phase = 'showing'; // showing | input | transition | paused | done
  let timers = [];
  let destroyed = false;
  let bufferedTap = null; // { idx, x, y, at }
  let showHint = !isHintSeen('spatial');

  container.innerHTML = `
    <div class="spatial-stage is-watch-phase" id="spatial-stage">
      <div class="spatial-hud">
        <span class="spatial-status" id="spatial-status">Watch</span>
        <span class="spatial-lives" id="spatial-lives" aria-label="Lives">
          ${Array.from({ length: INITIAL_LIVES }, (_, i) => `<span class="life-dot" data-life="${i}"></span>`).join('')}
        </span>
      </div>
      <div class="spatial-grid-wrap">
        <div class="spatial-grid" id="spatial-grid" role="group" aria-label="Memory grid"></div>
        <div class="pause-overlay" id="spatial-pause" hidden>
          <div class="pause-pill">Paused · Tap to resume</div>
        </div>
      </div>
      <div class="spatial-steps" id="spatial-steps" aria-hidden="true"></div>
      <p class="stroop-prompt" id="spatial-hint">Span <span class="mono" id="spatial-span-num">${span}</span></p>
    </div>
  `;

  const stageEl = container.querySelector('#spatial-stage');
  const statusEl = container.querySelector('#spatial-status');
  const gridEl = container.querySelector('#spatial-grid');
  const stepsEl = container.querySelector('#spatial-steps');
  const spanNumEl = container.querySelector('#spatial-span-num');
  const pauseEl = container.querySelector('#spatial-pause');
  const lifeDots = [...container.querySelectorAll('.life-dot')];

  let tiles = [];
  let stepDots = [];

  function schedule(fn, ms) {
    const id = setTimeout(() => {
      timers = timers.filter((t) => t !== id);
      if (!destroyed && phase !== 'paused') fn();
    }, ms);
    timers.push(id);
    return id;
  }

  function clearTimers() {
    for (const id of timers) clearTimeout(id);
    timers = [];
  }

  function updateLives() {
    lifeDots.forEach((dot, idx) => {
      dot.classList.toggle('is-lost', idx >= lives);
    });
  }

  function renderSteps(length) {
    stepsEl.innerHTML = Array.from({ length }, () => '<span class="step-dot"></span>').join('');
    stepDots = [...stepsEl.querySelectorAll('.step-dot')];
  }

  function renderGrid(size) {
    gridEl.style.gridTemplateColumns = `repeat(${size}, minmax(0, 1fr))`;
    gridEl.style.gridTemplateRows = `repeat(${size}, minmax(0, 1fr))`;
    const count = size * size;
    gridEl.innerHTML = Array.from(
      { length: count },
      (_, i) => `<button type="button" class="spatial-tile" data-idx="${i}" aria-label="Tile ${i + 1}" aria-disabled="true"></button>`
    ).join('');
    tiles = [...gridEl.querySelectorAll('.spatial-tile')];
  }

  function setTilesEnabled(enabled) {
    for (const tile of tiles) {
      tile.setAttribute('aria-disabled', enabled ? 'false' : 'true');
      tile.classList.toggle('is-ready', enabled);
    }
  }

  function startRound() {
    if (destroyed) return;
    const size = gridSizeForSpan(span);
    renderGrid(size);
    renderSteps(span);
    sequence = generateSequence(size * size, span);
    mysteryTileIdx = span >= 4 && Math.random() < JUICE_CONFIG.mystery.spawnChance
      ? sequence[sequence.length - 1]
      : -1;
    userIndex = 0;
    bufferedTap = null;
    phase = 'showing';
    stageEl.className = 'spatial-stage is-watch-phase';
    spanNumEl.textContent = String(span);
    onProgress?.(`Span ${span}`);
    statusEl.textContent = 'Watch';
    setTilesEnabled(false);

    sequence.forEach((tileIdx, step) => {
      const startDelay = 460 + step * (FLASH_MS + STEP_GAP_MS);
      schedule(() => {
        const el = tiles[tileIdx];
        if (!el) return;
        const isMysteryStep = tileIdx === mysteryTileIdx && step === sequence.length - 1;
        el.classList.add('is-lit');
        if (isMysteryStep) el.classList.add('is-mystery');
        stepDots[step]?.classList.add('is-watch');
        playSpatialTile(step, combo?.feverActive);
        const rect = el.getBoundingClientRect();
        vfx?.spawnRing(rect.left + rect.width / 2, rect.top + rect.height / 2, isMysteryStep ? '#FFE066' : '#3B82F6', 64);
        schedule(() => el.classList.remove('is-lit'), FLASH_MS);
      }, startDelay);
    });

    const totalShowMs = 460 + sequence.length * (FLASH_MS + STEP_GAP_MS) + 120;
    schedule(() => {
      phase = 'input';
      stageEl.className = 'spatial-stage is-input-phase';
      stepDots.forEach((d) => d.classList.remove('is-watch'));
      statusEl.textContent = 'Your turn!';
      setTilesEnabled(true);
      if (showHint) {
        tiles[sequence[0]]?.classList.add('is-guide-pulse');
      }
      // Consume 110ms input buffer if player tapped just before input opened
      if (bufferedTap && performance.now() - bufferedTap.at <= JUICE_CONFIG.controls.inputBufferMs) {
        const bt = bufferedTap;
        bufferedTap = null;
        processTap(bt.idx, bt.x, bt.y);
      } else {
        bufferedTap = null;
      }
    }, totalShowMs);
  }

  function finishTest() {
    if (destroyed) return;
    phase = 'done';
    clearTimers();
    setTilesEnabled(false);

    const accuracy = totalTaps > 0 ? Math.round((correctTaps / totalTaps) * 100) : 0;
    const effectiveSpan = maxSpanAchieved || 0;

    onComplete({
      primaryMetric: effectiveSpan,
      primaryUnit: 'tiles',
      durationMs: performance.now() - startedAt,
      metrics: {
        maxSpan: effectiveSpan,
        roundsCleared,
        accuracy,
        totalTaps,
        correctTaps,
      },
      summaryItems: [
        { label: 'Span', value: `${effectiveSpan} tiles` },
        { label: 'Cleared', value: String(roundsCleared) },
        { label: 'Accuracy', value: `${accuracy}%` },
        { label: 'Hits', value: `${correctTaps}/${totalTaps}` },
      ],
    });
  }

  function processTap(idx, clientX, clientY) {
    const tile = tiles[idx];
    if (!tile) return;
    const rect = tile.getBoundingClientRect();
    const x = Number.isFinite(clientX) ? clientX : rect.left + rect.width / 2;
    const y = Number.isFinite(clientY) ? clientY : rect.top + rect.height / 2;

    if (showHint) {
      showHint = false;
      markHintSeen('spatial');
      tiles.forEach((t) => t.classList.remove('is-guide-pulse'));
    }

    totalTaps += 1;
    if (idx === sequence[userIndex]) {
      correctTaps += 1;
      const isMystery = idx === mysteryTileIdx && userIndex === sequence.length - 1;
      tile.classList.add('is-correct');
      stepDots[userIndex]?.classList.add('is-hit');
      playSpatialTile(userIndex, combo?.feverActive);
      combo?.registerHit({
        x,
        y,
        color: isMystery ? '#FFE066' : '#15B87B',
        isMystery,
        skipSound: true,
      });
      schedule(() => tile.classList.remove('is-correct'), 240);
      userIndex += 1;

      if (userIndex >= sequence.length) {
        phase = 'transition';
        setTilesEnabled(false);
        maxSpanAchieved = Math.max(maxSpanAchieved, span);
        roundsCleared += 1;
        statusEl.textContent = 'Awesome!';
        const gRect = gridEl.getBoundingClientRect();
        vfx?.burstConfetti(gRect.left + gRect.width / 2, gRect.top + gRect.height / 2, 22);
        schedule(() => {
          playCorrect(span, combo?.feverActive);
          hapticSuccess();
        }, 90);

        if (span >= MAX_SPAN) {
          schedule(finishTest, 780);
        } else {
          span += 1;
          schedule(startRound, 800);
        }
      }
    } else {
      phase = 'transition';
      setTilesEnabled(false);
      tile.classList.add('is-wrong');
      stepDots[userIndex]?.classList.add('is-miss');
      const expectedTile = tiles[sequence[userIndex]];
      if (expectedTile) {
        schedule(() => expectedTile.classList.add('is-expected'), 140);
      }
      combo?.registerMiss({ x, y, label: 'RETRY!' });
      lives -= 1;
      updateLives();

      if (lives <= 0) {
        statusEl.textContent = 'Great try!';
        schedule(finishTest, 840);
      } else {
        statusEl.textContent = 'One more!';
        schedule(startRound, 1080);
      }
    }
  }

  function handlePointerDown(e) {
    if (destroyed) return;
    const tile = e.target.closest('.spatial-tile');
    if (!tile) return;
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    const idx = Number(tile.dataset.idx);
    if (phase === 'showing') {
      // Buffer eager tap just before input opens
      bufferedTap = { idx, x: e.clientX, y: e.clientY, at: performance.now() };
      return;
    }
    if (phase !== 'input') return;
    processTap(idx, e.clientX, e.clientY);
  }

  function handleVisibility() {
    if (document.hidden && !destroyed && phase !== 'done') {
      clearTimers();
      phase = 'paused';
      pauseEl.hidden = false;
      combo?.setPaused(true);
    }
  }

  pauseEl.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (phase !== 'paused' || destroyed) return;
    pauseEl.hidden = true;
    combo?.setPaused(false);
    startRound();
  });

  gridEl.addEventListener('pointerdown', handlePointerDown);
  document.addEventListener('visibilitychange', handleVisibility);
  updateLives();
  startRound();

  return {
    destroy() {
      destroyed = true;
      clearTimers();
      gridEl.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('visibilitychange', handleVisibility);
    },
  };
}
