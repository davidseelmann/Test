// Lightweight Web Audio API sound engine with lazy context initialization.

let audioCtx = null;
let enabled = true;

const PENTATONIC_HZ = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.00, // G4
  440.00, // A4
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
];

function ensureContext() {
  if (!enabled) return null;
  if (!audioCtx && typeof window !== 'undefined') {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) {
      try {
        audioCtx = new Ctx();
      } catch {
        audioCtx = null;
      }
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, duration = 0.12, type = 'sine', peakGain = 0.08, delay = 0) {
  const ctx = ensureContext();
  if (!ctx) return;

  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function setSoundEnabled(value) {
  enabled = Boolean(value);
}

export function isSoundEnabled() {
  return enabled;
}

export function playSpatialTile(index) {
  const freq = PENTATONIC_HZ[index % PENTATONIC_HZ.length];
  playTone(freq, 0.22, 'sine', 0.09);
}

export function playGo() {
  playTone(587.33, 0.1, 'sine', 0.07);
}

export function playCorrect() {
  playTone(523.25, 0.09, 'sine', 0.06, 0);
  playTone(659.25, 0.13, 'sine', 0.055, 0.05);
}

export function playSoftTick() {
  playTone(440, 0.06, 'triangle', 0.045);
}

export function playError() {
  playTone(170, 0.16, 'triangle', 0.08);
}

export function playComplete() {
  playTone(392.0, 0.14, 'sine', 0.06, 0);
  playTone(493.88, 0.14, 'sine', 0.06, 0.08);
  playTone(587.33, 0.28, 'sine', 0.07, 0.16);
}
