// Spatial Sequence (Corsi Block-Tapping Task) — Visuospatial Working Memory
import { playSpatialTile, playCorrect, playError, playComplete } from '../audio.js?v=4';
import { hapticTap, hapticSuccess, hapticError, hapticComplete } from '../haptics.js?v=4';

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

export function runSpatialTest(container, { onProgress, onComplete }) {
  const startedAt = performance.now();
  let span = START_SPAN;
  let maxSpanAchieved = 0;
  let roundsCleared = 0;
  let lives = INITIAL_LIVES;
  let totalTaps = 0;
  let correctTaps = 0;
  let sequence = [];
  let userIndex = 0;
  let phase = 'showing'; // showing | input | transition | done
  let timers = [];
  let destroyed = false;

  container.innerHTML = `
    <div class="spatial-stage is-watch-phase" id="spatial-stage">
      <div class="spatial-hud">
        <span class="spatial-status" id="spatial-status">Watch</span>
        <span class="spatial-lives" id="spatial-lives" aria-label="Lives">
          ${Array.from({ length: INITIAL_LIVES }, (_, i) => `<span class="life-dot" data-life="${i}"></span>`).join('')}
        </span>
      </div>
      <div class="spatial-grid" id="spatial-grid" role="group" aria-label="Memory grid"></div>
      <div class="spatial-steps" id="spatial-steps" aria-hidden="true"></div>
      <p class="stroop-prompt" id="spatial-hint">Span <span class="mono" id="spatial-span-num">${span}</span></p>
    </div>
  `;

  const stageEl = container.querySelector('#spatial-stage');
  const statusEl = container.querySelector('#spatial-status');
  const gridEl = container.querySelector('#spatial-grid');
  const stepsEl = container.querySelector('#spatial-steps');
  const spanNumEl = container.querySelector('#spatial-span-num');
  const lifeDots = [...container.querySelectorAll('.life-dot')];

  let tiles = [];
  let stepDots = [];

  function schedule(fn, ms) {
    const id = setTimeout(() => {
      timers = timers.filter((t) => t !== id);
      if (!destroyed) fn();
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
      (_, i) => `<button type="button" class="spatial-tile" data-idx="${i}" aria-label="Tile ${i + 1}" disabled></button>`
    ).join('');
    tiles = [...gridEl.querySelectorAll('.spatial-tile')];
  }

  function setTilesEnabled(enabled) {
    for (const tile of tiles) {
      tile.disabled = !enabled;
    }
  }

  function startRound() {
    if (destroyed) return;
    const size = gridSizeForSpan(span);
    renderGrid(size);
    renderSteps(span);
    sequence = generateSequence(size * size, span);
    userIndex = 0;
    phase = 'showing';
    stageEl.className = 'spatial-stage is-watch-phase';
    spanNumEl.textContent = String(span);
    onProgress?.(`Span ${span}`);
    statusEl.textContent = 'Watch';
    setTilesEnabled(false);

    sequence.forEach((tileIdx, step) => {
      const startDelay = 480 + step * (FLASH_MS + STEP_GAP_MS);
      schedule(() => {
        const el = tiles[tileIdx];
        if (!el) return;
        el.classList.add('is-lit');
        stepDots[step]?.classList.add('is-watch');
        playSpatialTile(tileIdx);
        schedule(() => el.classList.remove('is-lit'), FLASH_MS);
      }, startDelay);
    });

    const totalShowMs = 480 + sequence.length * (FLASH_MS + STEP_GAP_MS) + 120;
    schedule(() => {
      phase = 'input';
      stageEl.className = 'spatial-stage is-input-phase';
      stepDots.forEach((d) => d.classList.remove('is-watch'));
      statusEl.textContent = 'Repeat';
      setTilesEnabled(true);
    }, totalShowMs);
  }

  function finishTest() {
    if (destroyed) return;
    phase = 'done';
    clearTimers();
    setTilesEnabled(false);
    playComplete();
    hapticComplete();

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

  function handlePointerDown(e) {
    if (destroyed || phase !== 'input') return;
    const tile = e.target.closest('.spatial-tile');
    if (!tile || tile.disabled) return;
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    const idx = Number(tile.dataset.idx);
    totalTaps += 1;

    if (idx === sequence[userIndex]) {
      correctTaps += 1;
      tile.classList.add('is-correct');
      stepDots[userIndex]?.classList.add('is-hit');
      playSpatialTile(idx);
      hapticTap();
      schedule(() => tile.classList.remove('is-correct'), 220);
      userIndex += 1;

      if (userIndex >= sequence.length) {
        phase = 'transition';
        setTilesEnabled(false);
        maxSpanAchieved = Math.max(maxSpanAchieved, span);
        roundsCleared += 1;
        statusEl.textContent = 'Nice';
        schedule(() => { playCorrect(); hapticSuccess(); }, 100);

        if (span >= MAX_SPAN) {
          schedule(finishTest, 750);
        } else {
          span += 1;
          schedule(startRound, 780);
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
      playError();
      hapticError();
      lives -= 1;
      updateLives();

      if (lives <= 0) {
        statusEl.textContent = 'Done';
        schedule(finishTest, 820);
      } else {
        statusEl.textContent = 'Retry';
        schedule(startRound, 1050);
      }
    }
  }

  gridEl.addEventListener('pointerdown', handlePointerDown);
  updateLives();
  startRound();

  return {
    destroy() {
      destroyed = true;
      clearTimers();
      gridEl.removeEventListener('pointerdown', handlePointerDown);
    },
  };
}
