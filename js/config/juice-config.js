// Centralized tuning configuration for "Toybox Juice" feel, physics, VFX, and loops.
// Tweak any value here to dial intensity up or down globally.

export const JUICE_CONFIG = {
  spring: {
    bouncy: { stiffness: 320, damping: 16 },
    snappy: { stiffness: 460, damping: 24 },
    ui: { stiffness: 380, damping: 20 },
    star: { stiffness: 260, damping: 12 },
    character: { stiffness: 240, damping: 15 },
  },

  hitstop: {
    minorMs: 28,
    majorMs: 48,
    feverMs: 62,
  },

  shake: {
    maxOffsetPx: 14,
    maxAngleRad: 0.022,
    decayPerSec: 2.8,
    zoomPunchScale: 0.032,
    traumaTap: 0.16,
    traumaHit: 0.28,
    traumaCombo: 0.44,
    traumaError: 0.34,
    traumaFever: 0.62,
  },

  particles: {
    maxPool: 260,
    confettiCount: 30,
    starBurstCount: 16,
    dustCount: 8,
    trailPool: 48,
    ringPool: 24,
    popupPool: 24,
    speedLinePool: 18,
  },

  combo: {
    feverThreshold: 5,
    feverDurationSec: 9.0,
    multiplierBase: 1,
    multiplierFever: 3,
    callouts: ['NICE!', 'GREAT!', 'AWESOME!', 'SUPER!', 'MEGA!', 'UNSTOPPABLE!'],
  },

  controls: {
    inputBufferMs: 110,
    coyoteGraceMs: 95,
    trailMagnetRadiusPx: 44,
    guardMs: 180,
  },

  mystery: {
    spawnChance: 0.24,
    bonusStars: 3,
  },

  loop: {
    maxDtSec: 0.05,
  },
};
