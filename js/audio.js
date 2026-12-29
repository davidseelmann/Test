// Procedural Web Audio API "Toybox" synthesizer.
// Zero external audio files — warm marimba/bell/bubble synthesis, escalating major pentatonic
// combo chimes, playful cartoon bonk, dynamic Fever pulse, and auto-unlock / tab-mute hygiene.

let audioCtx = null;
let masterGain = null;
let compressor = null;
let enabled = true;
let listenersAttached = false;
let feverTimerId = null;
let feverStep = 0;

// 2.5 octaves of cheerful C Major Pentatonic (C, D, E, G, A)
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
  880.00, // A5
  1046.50, // C6
  1174.66, // D6
  1318.51, // E6
];

function ensureContext() {
  if (!enabled || typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      audioCtx = new Ctx();
      compressor = audioCtx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, audioCtx.currentTime);
      compressor.knee.setValueAtTime(18, audioCtx.currentTime);
      compressor.ratio.setValueAtTime(6, audioCtx.currentTime);
      compressor.attack.setValueAtTime(0.003, audioCtx.currentTime);
      compressor.release.setValueAtTime(0.14, audioCtx.currentTime);

      masterGain = audioCtx.createGain();
      masterGain.gain.setValueAtTime(0.85, audioCtx.currentTime);

      compressor.connect(masterGain);
      masterGain.connect(audioCtx.destination);
    } catch {
      audioCtx = null;
      return null;
    }
  }
  if (audioCtx.state === 'suspended' && !document.hidden) {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function attachLifecycleListeners() {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;

  const unlock = () => {
    if (!enabled) return;
    ensureContext();
  };
  window.addEventListener('pointerdown', unlock, { passive: true, capture: true });
  window.addEventListener('keydown', unlock, { passive: true, capture: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopFeverPulse();
      if (audioCtx && audioCtx.state === 'running') {
        audioCtx.suspend().catch(() => {});
      }
    } else if (enabled && audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  });
}

function playMarimba(freq, duration = 0.22, peakGain = 0.14, delay = 0, harmonicGain = 0.04) {
  const ctx = ensureContext();
  if (!ctx || !compressor) return;

  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const overtone = ctx.createOscillator();
  const gain = ctx.createGain();
  const oGain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, now);
  overtone.type = 'triangle';
  overtone.frequency.setValueAtTime(freq * 2, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peakGain, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  oGain.gain.setValueAtTime(0.0001, now);
  oGain.gain.linearRampToValueAtTime(harmonicGain, now + 0.005);
  oGain.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.45);

  osc.connect(gain);
  overtone.connect(oGain);
  gain.connect(compressor);
  oGain.connect(compressor);

  osc.start(now);
  overtone.start(now);
  osc.stop(now + duration + 0.03);
  overtone.stop(now + duration + 0.03);
}

function playGlide(startFreq, endFreq, duration = 0.14, type = 'sine', peakGain = 0.11, delay = 0) {
  const ctx = ensureContext();
  if (!ctx || !compressor) return;

  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(startFreq, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peakGain, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(compressor);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function initAudio() {
  attachLifecycleListeners();
}

export function setSoundEnabled(value) {
  enabled = Boolean(value);
  if (!enabled) {
    stopFeverPulse();
  }
  attachLifecycleListeners();
}

export function isSoundEnabled() {
  return enabled;
}

// Soft tactile UI click-down & bouncy pop-up
export function playButtonDown() {
  playGlide(340, 220, 0.055, 'triangle', 0.075);
}

export function playButtonUp() {
  playGlide(380, 560, 0.06, 'sine', 0.065);
}

export function playWhoosh() {
  playGlide(260, 620, 0.12, 'sine', 0.055);
}

export function playBoing() {
  const ctx = ensureContext();
  if (!ctx || !compressor) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(190, now);
  osc.frequency.exponentialRampToValueAtTime(480, now + 0.07);
  osc.frequency.exponentialRampToValueAtTime(320, now + 0.15);
  osc.frequency.exponentialRampToValueAtTime(420, now + 0.24);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.11, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
  osc.connect(gain);
  gain.connect(compressor);
  osc.start(now);
  osc.stop(now + 0.3);
}

// Escalating major pentatonic combo chime
export function playComboChime(streak = 0, isFever = false) {
  const idx = Math.max(0, Math.min(PENTATONIC_HZ.length - 1, streak));
  const freq = PENTATONIC_HZ[idx];
  playMarimba(freq, 0.24, 0.13, 0, isFever ? 0.065 : 0.04);
  if (isFever || streak >= 3) {
    playMarimba(freq * 1.5, 0.2, 0.065, 0.045, 0.025);
  }
  if (isFever) {
    playMarimba(freq * 2, 0.18, 0.05, 0.085, 0.015);
  }
}

export function playPickup(isMystery = false) {
  if (isMystery) {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((hz, i) => playMarimba(hz, 0.26, 0.1, i * 0.045, 0.04));
    return;
  }
  playGlide(460, 880, 0.09, 'sine', 0.085);
  playMarimba(783.99, 0.18, 0.09, 0.035, 0.03);
}

export function playSpatialTile(index, isFever = false) {
  const freq = PENTATONIC_HZ[index % 10];
  playMarimba(freq, 0.28, 0.13, 0, isFever ? 0.06 : 0.045);
}

export function playGo() {
  playMarimba(587.33, 0.14, 0.12, 0, 0.045);
  playMarimba(880.0, 0.2, 0.12, 0.045, 0.045);
}

export function playCorrect(streak = 0, isFever = false) {
  playComboChime(streak, isFever);
}

export function playSoftTick() {
  playMarimba(440, 0.11, 0.075, 0, 0.025);
}

// Playful gentle cartoon "bonk/wobble" — never harsh or stressful
export function playError() {
  const ctx = ensureContext();
  if (!ctx || !compressor) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  const gain = ctx.createGain();

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(240, now);
  osc.frequency.exponentialRampToValueAtTime(145, now + 0.18);

  lfo.frequency.setValueAtTime(18, now);
  lfoGain.gain.setValueAtTime(16, now);
  lfo.connect(lfoGain);
  lfoGain.connect(osc.frequency);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.11, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

  osc.connect(gain);
  gain.connect(compressor);
  osc.start(now);
  lfo.start(now);
  osc.stop(now + 0.25);
  lfo.stop(now + 0.25);
}

export function playFeverStart() {
  const chord = [523.25, 659.25, 783.99, 987.77, 1174.66, 1318.51];
  chord.forEach((hz, i) => playMarimba(hz, 0.36, 0.11, i * 0.055, 0.045));
}

export function playStarReveal(starIndex = 0) {
  const base = [523.25, 659.25, 783.99];
  const hz = base[Math.min(base.length - 1, Math.max(0, starIndex))];
  playMarimba(hz, 0.34, 0.13, 0, 0.055);
  playMarimba(hz * 2, 0.24, 0.06, 0.03, 0.02);
}

export function playComplete(isNewBest = false) {
  const arpeggio = isNewBest
    ? [392.0, 523.25, 659.25, 783.99, 1046.5]
    : [392.0, 493.88, 587.33, 783.99];
  arpeggio.forEach((hz, i) => {
    playMarimba(hz, i === arpeggio.length - 1 ? 0.42 : 0.2, 0.11, i * 0.075, 0.04);
  });
}

export function playUnlock() {
  const notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.51];
  notes.forEach((hz, i) => playMarimba(hz, 0.28, 0.1, i * 0.06, 0.04));
}

// Gentle cheerful rhythmic pulse during Rainbow Fever Mode
const FEVER_LOOP_HZ = [261.63, 329.63, 392.0, 523.25, 440.0, 392.0, 329.63, 392.0];

export function startFeverPulse() {
  if (!enabled || feverTimerId !== null || typeof window === 'undefined') return;
  feverStep = 0;
  feverTimerId = window.setInterval(() => {
    if (!enabled || document.hidden) return;
    const hz = FEVER_LOOP_HZ[feverStep % FEVER_LOOP_HZ.length];
    playMarimba(hz * 0.5, 0.13, 0.038, 0, 0.01);
    if (feverStep % 2 === 1) {
      playMarimba(hz * 2, 0.09, 0.024, 0, 0.008);
    }
    feverStep += 1;
  }, 190);
}

export function stopFeverPulse() {
  if (feverTimerId !== null) {
    clearInterval(feverTimerId);
    feverTimerId = null;
  }
}
