// Trail Switch (Trail Making Test Part B) — Processing Speed & Mental Flexibility
// Upgraded with glossy toyboard nodes, generous magnetic tap snap on the next target,
// golden bonus star node, glowing trails, escalating pentatonic chimes, and combo/Fever.
import { playComboChime } from '../audio.js?v=5';
import { JUICE_CONFIG } from '../config/juice-config.js?v=5';
import { isHintSeen, markHintSeen } from '../engine/combo.js?v=5';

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

export function runTrailTest(container, { onProgress, onComplete, juice = {} }) {
  const { combo, vfx } = juice;
  const mountedAt = performance.now();
  const spec = getBoardSpec();
  const nodes = generateLayout(spec);
  const mysteryIdx = Math.random() < JUICE_CONFIG.mystery.spawnChance * 1.8
    ? 4 + Math.floor(Math.random() * (SEQUENCE.length - 5))
    : -1;

  let nextIndex = 0;
  let errors = 0;
  let timerStarted = false;
  let runStart = 0;
  let pausedAt = 0;
  let totalPausedMs = 0;
  let paused = false;
  let timerRaf = null;
  let destroyed = false;
  let showHint = !isHintSeen('trail');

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
          <g id="trail-pulse-layer">
            <circle class="trail-start-pulse" id="trail-start-pulse" cx="${nodes[0].x}" cy="${nodes[0].y}" r="${spec.R}" />
          </g>
          <g id="trail-nodes">
            ${nodes.map((n) => `
              <g class="trail-node ${n.isLetter ? 'is-letter' : 'is-number'} ${n.index === mysteryIdx ? 'is-mystery' : ''}" data-idx="${n.index}" transform="translate(${n.x}, ${n.y})" role="button" tabindex="0" aria-label="Node ${n.label}">
                <circle class="trail-node-lip" cy="3.5" r="${spec.R}" />
                <circle class="trail-node-circle" r="${spec.R}" />
                <ellipse class="trail-node-gloss" cx="-6" cy="-10" rx="8" ry="3.5" transform="rotate(-24 -6 -10)" />
                <text class="trail-node-label" dy="0.5">${n.label}</text>
              </g>
            `).join('')}
          </g>
        </svg>
        <div class="pause-overlay" id="trail-pause" hidden>
          <div class="pause-pill">Paused · Tap to resume</div>
        </div>
      </div>
      <div class="trail-hud" style="font-size:0.82rem;color:var(--ink-muted);">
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
  const pauseEl = container.querySelector('#trail-pause');
  const nodeEls = [...container.querySelectorAll('.trail-node')];

  function updateClock() {
    if (destroyed || !timerStarted || paused) return;
    const elapsed = (performance.now() - runStart - totalPausedMs) / 1000;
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

  function nodeScreenCenter(idx) {
    const el = nodeEls[idx];
    const r = el ? el.getBoundingClientRect() : svg.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  function finishTest() {
    if (destroyed) return;
    if (timerRaf !== null) {
      cancelAnimationFrame(timerRaf);
      timerRaf = null;
    }
    const elapsedSec = Number(((performance.now() - runStart - totalPausedMs) / 1000).toFixed(2));
    const avgTransMs = Math.round((elapsedSec * 1000) / (SEQUENCE.length - 1));
    timerEl.textContent = `${elapsedSec.toFixed(1)}s`;
    progressEl.style.width = '100%';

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
    if (destroyed || paused) return;
    const el = nodeEls[idx];
    if (!el) return;
    const pos = nodeScreenCenter(idx);

    if (idx === nextIndex) {
      if (showHint) {
        showHint = false;
        markHintSeen('trail');
      }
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
      const isMystery = idx === mysteryIdx;
      playComboChime(idx % 12, combo?.feverActive);
      combo?.registerHit({
        x: pos.x,
        y: pos.y,
        color: isMystery ? '#FFE066' : (nodes[idx].isLetter ? '#FF5C6C' : '#15B87B'),
        label: isMystery ? '' : nodes[idx].label,
        isMystery,
        skipSound: true,
      });

      nextIndex += 1;
      progressEl.style.width = `${(nextIndex / SEQUENCE.length) * 100}%`;
      onProgress?.(`${nextIndex}/${SEQUENCE.length}`);

      if (nextIndex >= SEQUENCE.length) {
        nextLabelEl.textContent = `${SEQUENCE.length}/${SEQUENCE.length}`;
        const rect = svg.getBoundingClientRect();
        vfx?.burstConfetti(rect.left + rect.width / 2, rect.top + rect.height / 2, 26);
        setTimeout(finishTest, 280);
      } else {
        nextLabelEl.textContent = `${nextIndex}/${SEQUENCE.length}`;
      }
    } else if (idx > nextIndex) {
      if (!timerStarted) {
        instrEl.textContent = 'Tap 1 first!';
      }
      errors += 1;
      errorsEl.textContent = String(errors);
      combo?.registerMiss({ x: pos.x, y: pos.y, label: `FIND ${SEQUENCE[nextIndex]}` });
      el.classList.remove('is-error');
      void el.getBBox();
      el.classList.add('is-error');
      setTimeout(() => {
        if (!destroyed) el.classList.remove('is-error');
      }, 340);
    }
  }

  // Generous magnetic snap toward next target node so mobile taps always feel awesome
  function findTargetFromPointer(e) {
    const direct = e.target.closest('.trail-node');
    if (direct) return Number(direct.dataset.idx);
    if (nextIndex >= SEQUENCE.length) return -1;
    const targetPos = nodeScreenCenter(nextIndex);
    const dist = Math.hypot(e.clientX - targetPos.x, e.clientY - targetPos.y);
    if (dist <= JUICE_CONFIG.controls.trailMagnetRadiusPx) {
      return nextIndex;
    }
    return -1;
  }

  function onPointerDown(e) {
    if (paused) return;
    const idx = findTargetFromPointer(e);
    if (idx === -1) return;
    e.preventDefault();
    handleNodeTap(idx);
  }

  function onKeyDown(e) {
    if (paused) return;
    if (e.key === 'Enter' || e.key === ' ') {
      const node = e.target.closest?.('.trail-node');
      if (node) {
        e.preventDefault();
        handleNodeTap(Number(node.dataset.idx));
      }
    }
  }

  function handleVisibility() {
    if (document.hidden && !destroyed && timerStarted && !paused) {
      paused = true;
      pausedAt = performance.now();
      if (timerRaf !== null) {
        cancelAnimationFrame(timerRaf);
        timerRaf = null;
      }
      pauseEl.hidden = false;
      combo?.setPaused(true);
    }
  }

  pauseEl.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!paused || destroyed) return;
    totalPausedMs += performance.now() - pausedAt;
    paused = false;
    pauseEl.hidden = true;
    combo?.setPaused(false);
    timerRaf = requestAnimationFrame(updateClock);
  });

  svg.addEventListener('pointerdown', onPointerDown);
  svg.addEventListener('keydown', onKeyDown);
  document.addEventListener('visibilitychange', handleVisibility);
  onProgress?.(`0/${SEQUENCE.length}`);

  return {
    destroy() {
      destroyed = true;
      if (timerRaf !== null) cancelAnimationFrame(timerRaf);
      svg.removeEventListener('pointerdown', onPointerDown);
      svg.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('visibilitychange', handleVisibility);
    },
  };
}
