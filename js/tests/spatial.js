// Spatial Sequence (Corsi Block-Tapping Task) — Visuospatial Working Memory
import { clampScore } from './catalog.js';
import { playSpatialTile, playCorrect, playError, playComplete } from '../audio.js';

const START_SPAN = 3;
const MAX_SPAN = 12;
const INITIAL_LIVES = 2;
const FLASH_MS = 460;
const STEP_GAP_MS = 200;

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
    <div class="spatial-stage">
      <div class="spatial-hud">
        <span class="spatial-status" id="spatial-status">Watch the sequence</span>
        <span class="spatial-lives" id="spatial-lives" aria-label="Lives remaining">
          ${Array.from({ length: INITIAL_LIVES }, (_, i) => `<span class="life-dot" data-life="${i}"></span>`).join('')}
        </span>
      </div>
      <div class="spatial-grid" id="spatial-grid" role="group" aria-label="Spatial memory grid"></div>
      <p class="stroop-prompt" id="spatial-hint">Sequence length: <span class="mono" id="spatial-span-num">${span}</span></p>
    </div>
  `;

  const statusEl = container.querySelector('#spatial-status');
  const gridEl = container.querySelector('#spatial-grid');
  const spanNumEl = container.querySelector('#spatial-span-num');
  const lifeDots = [...container.querySelectorAll('.life-dot')];

  let tiles = [];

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
    sequence = generateSequence(size * size, span);
    userIndex = 0;
    phase = 'showing';
    spanNumEl.textContent = String(span);
    onProgress?.(`Span ${span} · ${size}×${size}`);
    statusEl.textContent = 'Watch the sequence';
    setTilesEnabled(false);

    // Slight pause before showing the first tile
    sequence.forEach((tileIdx, step) => {
      const startDelay = 520 + step * (FLASH_MS + STEP_GAP_MS);
      schedule(() => {
        const el = tiles[tileIdx];
        if (!el) return;
        el.classList.add('is-lit');
        playSpatialTile(tileIdx);
        schedule(() => el.classList.remove('is-lit'), FLASH_MS);
      }, startDelay);
    });

    const totalShowMs = 520 + sequence.length * (FLASH_MS + STEP_GAP_MS) + 120;
    schedule(() => {
      phase = 'input';
      statusEl.textContent = 'Repeat the pattern';
      setTilesEnabled(true);
    }, totalShowMs);
  }

  function finishTest() {
    if (destroyed) return;
    phase = 'done';
    clearTimers();
    setTilesEnabled(false);
    playComplete();

    const accuracy = totalTaps > 0 ? Math.round((correctTaps / totalTaps) * 100) : 0;
    const effectiveSpan = maxSpanAchieved || 0;
    // Anchor score: span 0->15, 3->42, 5->65, 7->85, 9+->98+
    let base = 15;
    if (effectiveSpan >= 3) {
      base = 42 + (effectiveSpan - 3) * 10.5;
    } else if (effectiveSpan > 0) {
      base = 15 + effectiveSpan * 8;
    }
    const accAdjust = ((accuracy - 75) / 25) * 4;
    const score = clampScore(base + accAdjust, 10, 100);

    onComplete({
      score,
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
        { label: 'Max Span', value: `${effectiveSpan} tiles` },
        { label: 'Rounds Cleared', value: String(roundsCleared) },
        { label: 'Tile Accuracy', value: `${accuracy}%` },
        { label: 'Correct Taps', value: `${correctTaps}/${totalTaps}` },
      ],
    });
  }

  function handleGridClick(e) {
    if (destroyed || phase !== 'input') return;
    const tile = e.target.closest('.spatial-tile');
    if (!tile || tile.disabled) return;
    const idx = Number(tile.dataset.idx);
    totalTaps += 1;

    if (idx === sequence[userIndex]) {
      correctTaps += 1;
      tile.classList.add('is-correct');
      playSpatialTile(idx);
      schedule(() => tile.classList.remove('is-correct'), 240);
      userIndex += 1;

      if (userIndex >= sequence.length) {
        phase = 'transition';
        setTilesEnabled(false);
        maxSpanAchieved = Math.max(maxSpanAchieved, span);
        roundsCleared += 1;
        statusEl.textContent = 'Exact match';
        schedule(() => playCorrect(), 120);

        if (span >= MAX_SPAN) {
          schedule(finishTest, 800);
        } else {
          span += 1;
          schedule(startRound, 850);
        }
      }
    } else {
      phase = 'transition';
      setTilesEnabled(false);
      tile.classList.add('is-wrong');
      playError();
      lives -= 1;
      updateLives();

      if (lives <= 0) {
        statusEl.textContent = 'Session complete';
        schedule(finishTest, 850);
      } else {
        statusEl.textContent = 'Missed step — trying again';
        schedule(startRound, 1100);
      }
    }
  }

  gridEl.addEventListener('click', handleGridClick);
  updateLives();
  startRound();

  return {
    destroy() {
      destroyed = true;
      clearTimers();
      gridEl.removeEventListener('click', handleGridClick);
    },
  };
}
