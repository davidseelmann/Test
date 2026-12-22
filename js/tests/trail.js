// Trail Switch (Trail Making Test Part B) — Processing Speed & Mental Flexibility
import { clampScore } from './catalog.js';
import { playSoftTick, playError, playComplete } from '../audio.js';

const SEQUENCE = ['1', 'A', '2', 'B', '3', 'C', '4', 'D', '5', 'E', '6', 'F', '7', 'G', '8', 'H'];
const VIEW_W = 600;
const VIEW_H = 420;
const NODE_R = 24;
const PADDING = 46;
const MIN_DIST = 78;

function generateLayout() {
  const positions = [];
  for (let i = 0; i < SEQUENCE.length; i += 1) {
    let placed = false;
    let x = VIEW_W / 2;
    let y = VIEW_H / 2;
    let attempts = 0;
    const minDist = i > 12 ? MIN_DIST - 8 : MIN_DIST;

    while (!placed && attempts < 400) {
      x = PADDING + Math.random() * (VIEW_W - PADDING * 2);
      y = PADDING + Math.random() * (VIEW_H - PADDING * 2);
      placed = positions.every((p) => Math.hypot(p.x - x, p.y - y) >= minDist);
      attempts += 1;
    }

    // Fallback: relax distance slightly if tight
    if (!placed) {
      for (let k = 0; k < 200; k += 1) {
        const cx = PADDING + Math.random() * (VIEW_W - PADDING * 2);
        const cy = PADDING + Math.random() * (VIEW_H - PADDING * 2);
        if (positions.every((p) => Math.hypot(p.x - cx, p.y - cy) >= 56)) {
          x = cx;
          y = cy;
          break;
        }
      }
    }

    positions.push({ label: SEQUENCE[i], x: Math.round(x), y: Math.round(y), index: i });
  }
  return positions;
}

export function runTrailTest(container, { onProgress, onComplete }) {
  const mountedAt = performance.now();
  const nodes = generateLayout();
  let nextIndex = 0;
  let errors = 0;
  let timerStarted = false;
  let runStart = 0;
  let timerRaf = null;
  let destroyed = false;

  container.innerHTML = `
    <div class="stage-progress-track">
      <div class="stage-progress-fill" id="trail-progress"></div>
    </div>
    <div class="trail-stage">
      <div class="trail-hud">
        <span id="trail-instruction">Tap <strong>1</strong> to begin, then alternate 1 → A → 2 → B…</span>
        <span class="trail-timer" id="trail-timer">0.0s</span>
      </div>
      <div class="trail-canvas-wrap">
        <svg class="trail-svg" id="trail-svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" role="group" aria-label="Trail Making B board">
          <g id="trail-lines"></g>
          <g id="trail-nodes">
            ${nodes.map((n) => `
              <g class="trail-node" data-idx="${n.index}" transform="translate(${n.x}, ${n.y})" role="button" tabindex="0" aria-label="Node ${n.label}">
                <circle class="trail-node-circle" r="${NODE_R}" />
                <text class="trail-node-label" dy="0.5">${n.label}</text>
              </g>
            `).join('')}
          </g>
        </svg>
      </div>
      <div class="trail-hud" style="font-size:0.8rem;color:var(--ink-muted);">
        <span>Sequence: <span class="mono" id="trail-next-label">Start at 1</span></span>
        <span>Errors: <span class="mono" id="trail-errors">0</span></span>
      </div>
    </div>
  `;

  const svg = container.querySelector('#trail-svg');
  const linesGroup = container.querySelector('#trail-lines');
  const timerEl = container.querySelector('#trail-timer');
  const progressEl = container.querySelector('#trail-progress');
  const errorsEl = container.querySelector('#trail-errors');
  const nextLabelEl = container.querySelector('#trail-next-label');
  const instrEl = container.querySelector('#trail-instruction');
  const nodeEls = [...container.querySelectorAll('.trail-node')];

  function updateClock() {
    if (destroyed || !timerStarted) return;
    const elapsed = (performance.now() - runStart) / 1000;
    timerEl.textContent = `${elapsed.toFixed(1)}s`;
    timerRaf = requestAnimationFrame(updateClock);
  }

  function addLine(fromNode, toNode) {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('class', 'trail-line');
    line.setAttribute('x1', String(fromNode.x));
    line.setAttribute('y1', String(fromNode.y));
    line.setAttribute('x2', String(toNode.x));
    line.setAttribute('y2', String(toNode.y));
    linesGroup.appendChild(line);
  }

  function finishTest() {
    if (destroyed) return;
    if (timerRaf !== null) {
      cancelAnimationFrame(timerRaf);
      timerRaf = null;
    }
    const elapsedSec = Number(((performance.now() - runStart) / 1000).toFixed(2));
    const avgTransMs = Math.round((elapsedSec * 1000) / (SEQUENCE.length - 1));
    timerEl.textContent = `${elapsedSec.toFixed(1)}s`;
    progressEl.style.width = '100%';
    playComplete();

    // Anchor: 14s -> 100, 55s -> 20, minus 4 pts per error
    const speedScore = 100 - ((elapsedSec - 14) / 41) * 80;
    const score = clampScore(speedScore - errors * 4, 10, 100);

    onComplete({
      score,
      primaryMetric: elapsedSec,
      primaryUnit: 's',
      durationMs: performance.now() - mountedAt,
      metrics: {
        completionSec: elapsedSec,
        errors,
        avgTransitionMs: avgTransMs,
        nodesCount: SEQUENCE.length,
      },
      summaryItems: [
        { label: 'Completion', value: `${elapsedSec.toFixed(1)}s` },
        { label: 'Avg Step', value: `${avgTransMs} ms` },
        { label: 'Errors', value: String(errors) },
        { label: 'Nodes Linked', value: `${SEQUENCE.length}/${SEQUENCE.length}` },
      ],
    });
  }

  function handleNodeTap(idx) {
    if (destroyed) return;
    const el = nodeEls[idx];
    if (!el) return;

    if (idx === nextIndex) {
      if (!timerStarted) {
        timerStarted = true;
        runStart = performance.now();
        instrEl.textContent = 'Keep alternating numbers and letters: 1 → A → 2 → B…';
        timerRaf = requestAnimationFrame(updateClock);
      }

      if (idx > 0) {
        nodeEls[idx - 1].classList.remove('is-current');
        nodeEls[idx - 1].classList.add('is-done');
        addLine(nodes[idx - 1], nodes[idx]);
      }

      el.classList.add('is-current');
      playSoftTick();
      nextIndex += 1;
      progressEl.style.width = `${(nextIndex / SEQUENCE.length) * 100}%`;
      onProgress?.(`${nextIndex} of ${SEQUENCE.length}`);

      if (nextIndex >= SEQUENCE.length) {
        nextLabelEl.textContent = 'Complete';
        setTimeout(finishTest, 260);
      } else {
        nextLabelEl.textContent = `${nextIndex} / ${SEQUENCE.length} linked`;
      }
    } else if (idx > nextIndex) {
      // Ignore taps on already completed nodes
      if (!timerStarted) {
        instrEl.textContent = 'Begin by tapping node 1';
      }
      errors += 1;
      errorsEl.textContent = String(errors);
      playError();
      el.classList.remove('is-error');
      void el.getBBox(); // trigger reflow
      el.classList.add('is-error');
      setTimeout(() => {
        if (!destroyed) el.classList.remove('is-error');
      }, 360);
    }
  }

  function onPointerDown(e) {
    const node = e.target.closest('.trail-node');
    if (!node) return;
    e.preventDefault();
    handleNodeTap(Number(node.dataset.idx));
  }

  function onKeyDown(e) {
    if (e.key === 'Enter' || e.key === ' ') {
      const node = e.target.closest?.('.trail-node');
      if (node) {
        e.preventDefault();
        handleNodeTap(Number(node.dataset.idx));
      }
    }
  }

  svg.addEventListener('pointerdown', onPointerDown);
  svg.addEventListener('keydown', onKeyDown);
  onProgress?.(`0 of ${SEQUENCE.length}`);

  return {
    destroy() {
      destroyed = true;
      if (timerRaf !== null) cancelAnimationFrame(timerRaf);
      svg.removeEventListener('pointerdown', onPointerDown);
      svg.removeEventListener('keydown', onKeyDown);
    },
  };
}
