// Trail Switch (Trail Making Test Part B) — Processing Speed & Mental Flexibility
import { playSoftTick, playError, playComplete } from '../audio.js?v=4';
import { hapticTap, hapticError, hapticComplete } from '../haptics.js?v=4';

const SEQUENCE = ['1', 'A', '2', 'B', '3', 'C', '4', 'D', '5', 'E', '6', 'F', '7', 'G', '8', 'H'];

function getBoardSpec() {
  const isPortrait = typeof window !== 'undefined' && window.innerWidth < 600;
  if (isPortrait) {
    return { W: 360, H: 470, R: 26, PAD: 38, MIN_DIST: 68 };
  }
  return { W: 560, H: 400, R: 25, PAD: 42, MIN_DIST: 76 };
}

function generateLayout(spec) {
  const { W, H, PAD, MIN_DIST } = spec;
  const positions = [];
  for (let i = 0; i < SEQUENCE.length; i += 1) {
    let placed = false;
    let x = W / 2;
    let y = H / 2;
    let attempts = 0;
    const minDist = i > 12 ? MIN_DIST - 4 : MIN_DIST;

    while (!placed && attempts < 600) {
      x = PAD + Math.random() * (W - PAD * 2);
      y = PAD + Math.random() * (H - PAD * 2);
      placed = positions.every((p) => Math.hypot(p.x - x, p.y - y) >= minDist);
      attempts += 1;
    }

    if (!placed) {
      for (let k = 0; k < 400; k += 1) {
        const cx = PAD + Math.random() * (W - PAD * 2);
        const cy = PAD + Math.random() * (H - PAD * 2);
        if (positions.every((p) => Math.hypot(p.x - cx, p.y - cy) >= spec.R * 2 + 10)) {
          x = cx;
          y = cy;
          break;
        }
      }
    }

    const label = SEQUENCE[i];
    const isLetter = Number.isNaN(Number(label));
    positions.push({ label, isLetter, x: Math.round(x), y: Math.round(y), index: i });
  }
  return positions;
}

export function runTrailTest(container, { onProgress, onComplete }) {
  const mountedAt = performance.now();
  const spec = getBoardSpec();
  const nodes = generateLayout(spec);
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
        <span id="trail-instruction">1 → A → 2 → B … 8 → H</span>
        <span class="trail-timer" id="trail-timer">0.0s</span>
      </div>
      <div class="trail-canvas-wrap">
        <svg class="trail-svg" id="trail-svg" viewBox="0 0 ${spec.W} ${spec.H}" role="group" aria-label="Trail board">
          <g id="trail-lines"></g>
          <g id="trail-nodes">
            ${nodes.map((n) => `
              <g class="trail-node ${n.isLetter ? 'is-letter' : 'is-number'}" data-idx="${n.index}" transform="translate(${n.x}, ${n.y})" role="button" tabindex="0" aria-label="Node ${n.label}">
                ${n.index === 0 ? `<circle class="trail-start-pulse" id="trail-start-pulse" r="${spec.R}" />` : ''}
                <circle class="trail-node-circle" r="${spec.R}" />
                <text class="trail-node-label" dy="0.5">${n.label}</text>
              </g>
            `).join('')}
          </g>
        </svg>
      </div>
      <div class="trail-hud" style="font-size:0.8rem;color:var(--ink-muted);">
        <span class="mono" id="trail-next-label">0/${SEQUENCE.length}</span>
        <span>Err <span class="mono" id="trail-errors">0</span></span>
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
  const startPulse = container.querySelector('#trail-start-pulse');
  const nodeEls = [...container.querySelectorAll('.trail-node')];

  function updateClock() {
    if (destroyed || !timerStarted) return;
    const elapsed = (performance.now() - runStart) / 1000;
    timerEl.textContent = `${elapsed.toFixed(1)}s`;
    timerRaf = requestAnimationFrame(updateClock);
  }

  function addLine(fromNode, toNode) {
    const len = Math.hypot(toNode.x - fromNode.x, toNode.y - fromNode.y);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('class', 'trail-line');
    line.setAttribute('x1', String(fromNode.x));
    line.setAttribute('y1', String(fromNode.y));
    line.setAttribute('x2', String(toNode.x));
    line.setAttribute('y2', String(toNode.y));
    line.setAttribute('stroke-dasharray', String(len));
    line.setAttribute('stroke-dashoffset', String(len));
    linesGroup.appendChild(line);
    requestAnimationFrame(() => {
      line.setAttribute('stroke-dashoffset', '0');
    });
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
    hapticComplete();

    onComplete({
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
        { label: 'Time', value: `${elapsedSec.toFixed(1)}s` },
        { label: 'Step', value: `${avgTransMs} ms` },
        { label: 'Errors', value: String(errors) },
        { label: 'Linked', value: `${SEQUENCE.length}/${SEQUENCE.length}` },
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
        startPulse?.remove();
        timerRaf = requestAnimationFrame(updateClock);
      }

      if (idx > 0) {
        nodeEls[idx - 1].classList.remove('is-current');
        nodeEls[idx - 1].classList.add('is-done');
        addLine(nodes[idx - 1], nodes[idx]);
      }

      el.classList.add('is-current');
      playSoftTick();
      hapticTap();
      nextIndex += 1;
      progressEl.style.width = `${(nextIndex / SEQUENCE.length) * 100}%`;
      onProgress?.(`${nextIndex}/${SEQUENCE.length}`);

      if (nextIndex >= SEQUENCE.length) {
        nextLabelEl.textContent = `${SEQUENCE.length}/${SEQUENCE.length}`;
        setTimeout(finishTest, 220);
      } else {
        nextLabelEl.textContent = `${nextIndex}/${SEQUENCE.length}`;
      }
    } else if (idx > nextIndex) {
      if (!timerStarted) {
        instrEl.textContent = 'Tap 1 first';
      }
      errors += 1;
      errorsEl.textContent = String(errors);
      playError();
      hapticError();
      el.classList.remove('is-error');
      void el.getBBox();
      el.classList.add('is-error');
      setTimeout(() => {
        if (!destroyed) el.classList.remove('is-error');
      }, 340);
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
  onProgress?.(`0/${SEQUENCE.length}`);

  return {
    destroy() {
      destroyed = true;
      if (timerRaf !== null) cancelAnimationFrame(timerRaf);
      svg.removeEventListener('pointerdown', onPointerDown);
      svg.removeEventListener('keydown', onKeyDown);
    },
  };
}
