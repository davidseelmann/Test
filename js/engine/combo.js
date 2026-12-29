// Combo Meter, Rainbow Fever Mode & Gameplay-Earned Toybox Progression Store.
// All stars & unlockables are 100% earned through play and persisted locally.

import { JUICE_CONFIG } from '../config/juice-config.js?v=5';
import { THEME_LIST, COSMETICS_CATALOG, getTheme } from '../config/theme-config.js?v=5';
import { TEST_MAP } from '../tests/catalog.js?v=5';
import {
  playComboChime,
  playPickup,
  playFeverStart,
  playError,
  startFeverPulse,
  stopFeverPulse,
} from '../audio.js?v=5';
import {
  hapticCombo,
  hapticFever,
  hapticMystery,
  hapticError,
} from '../haptics.js?v=5';

const LS_PROGRESSION_KEY = 'cadence_toybox_v1';

const DEFAULT_PROGRESSION = {
  starsBalance: 0,
  totalStarsEarned: 0,
  unlockedIds: ['toybox'],
  equippedTheme: 'toybox',
  equippedAccessories: [],
  seenHints: {},
  bestStarsByTest: {},
};

export function loadProgression() {
  try {
    const raw = localStorage.getItem(LS_PROGRESSION_KEY);
    if (!raw) return { ...DEFAULT_PROGRESSION, unlockedIds: ['toybox'], equippedAccessories: [], seenHints: {}, bestStarsByTest: {} };
    const parsed = JSON.parse(raw);
    const unlockedIds = Array.isArray(parsed.unlockedIds) ? [...new Set(['toybox', ...parsed.unlockedIds])] : ['toybox'];
    return {
      starsBalance: Math.max(0, Number(parsed.starsBalance) || 0),
      totalStarsEarned: Math.max(0, Number(parsed.totalStarsEarned) || 0),
      unlockedIds,
      equippedTheme: unlockedIds.includes(parsed.equippedTheme) ? parsed.equippedTheme : 'toybox',
      equippedAccessories: Array.isArray(parsed.equippedAccessories)
        ? parsed.equippedAccessories.filter((id) => unlockedIds.includes(id))
        : [],
      seenHints: parsed.seenHints && typeof parsed.seenHints === 'object' ? { ...parsed.seenHints } : {},
      bestStarsByTest: parsed.bestStarsByTest && typeof parsed.bestStarsByTest === 'object' ? { ...parsed.bestStarsByTest } : {},
    };
  } catch {
    return { ...DEFAULT_PROGRESSION, unlockedIds: ['toybox'], equippedAccessories: [], seenHints: {}, bestStarsByTest: {} };
  }
}

export function saveProgression(prog) {
  try {
    localStorage.setItem(LS_PROGRESSION_KEY, JSON.stringify(prog));
  } catch { /* ignore storage quota */ }
  return prog;
}

export function awardStars(amount, testId = null, roundStars = 0) {
  const prog = loadProgression();
  const gain = Math.max(0, Math.round(amount));
  prog.starsBalance += gain;
  prog.totalStarsEarned += gain;
  if (testId && roundStars > (prog.bestStarsByTest[testId] || 0)) {
    prog.bestStarsByTest[testId] = Math.min(3, roundStars);
  }
  return saveProgression(prog);
}

export function unlockItem(id) {
  const prog = loadProgression();
  if (prog.unlockedIds.includes(id)) return { ok: true, already: true, prog };
  const theme = THEME_LIST.find((t) => t.id === id);
  const cosmetic = COSMETICS_CATALOG.find((c) => c.id === id);
  const item = theme || cosmetic;
  if (!item || prog.starsBalance < item.cost) {
    return { ok: false, reason: 'insufficient', prog };
  }
  prog.starsBalance -= item.cost;
  prog.unlockedIds.push(id);
  if (theme) {
    prog.equippedTheme = theme.id;
  } else if (cosmetic && !prog.equippedAccessories.includes(cosmetic.id)) {
    prog.equippedAccessories.push(cosmetic.id);
  }
  saveProgression(prog);
  return { ok: true, already: false, item, prog };
}

export function equipTheme(themeId) {
  const prog = loadProgression();
  if (!prog.unlockedIds.includes(themeId)) return prog;
  prog.equippedTheme = getTheme(themeId).id;
  return saveProgression(prog);
}

export function toggleAccessory(cosmeticId) {
  const prog = loadProgression();
  if (!prog.unlockedIds.includes(cosmeticId)) return prog;
  if (prog.equippedAccessories.includes(cosmeticId)) {
    prog.equippedAccessories = prog.equippedAccessories.filter((id) => id !== cosmeticId);
  } else {
    prog.equippedAccessories.push(cosmeticId);
  }
  return saveProgression(prog);
}

export function hasAffordableUnlock(prog = loadProgression()) {
  const all = [...THEME_LIST, ...COSMETICS_CATALOG];
  return all.some((item) => item.cost > 0 && !prog.unlockedIds.includes(item.id) && prog.starsBalance >= item.cost);
}

export function isHintSeen(testId) {
  const prog = loadProgression();
  return Boolean(prog.seenHints[testId]);
}

export function markHintSeen(testId) {
  const prog = loadProgression();
  if (!prog.seenHints[testId]) {
    prog.seenHints[testId] = true;
    saveProgression(prog);
  }
}

// Compute generous, joyful 1-3 round stars + New Best + bonus stars earned
export function computeRoundStars(testId, primaryMetric, metrics, prevSessions, comboStats) {
  const test = TEST_MAP[testId];
  const prevRuns = (prevSessions || []).filter((s) => s && s.testId === testId && Number.isFinite(Number(s.primaryMetric)));
  const higherIsBetter = test?.higherIsBetter ?? true;

  let isNewBest = false;
  if (prevRuns.length > 0 && Number.isFinite(Number(primaryMetric))) {
    const prevVals = prevRuns.map((s) => Number(s.primaryMetric));
    const bestPrev = higherIsBetter ? Math.max(...prevVals) : Math.min(...prevVals);
    isNewBest = higherIsBetter ? primaryMetric > bestPrev : primaryMetric < bestPrev;
  } else if (prevRuns.length === 0) {
    isNewBest = true;
  }

  let stars = 1;
  if (testId === 'pvt') {
    if (primaryMetric > 0 && primaryMetric <= 400) stars = 2;
    if (primaryMetric > 0 && primaryMetric <= 300) stars = 3;
    if (isNewBest && stars < 3) stars = Math.min(3, stars + 1);
  } else if (testId === 'stroop') {
    const acc = Number(metrics?.accuracy || 0);
    if (acc >= 75) stars = 2;
    if (acc >= 90) stars = 3;
  } else if (testId === 'spatial') {
    const span = Number(primaryMetric || 0);
    if (span >= 4) stars = 2;
    if (span >= 6) stars = 3;
  } else if (testId === 'nback') {
    const acc = Number(primaryMetric || 0);
    if (acc >= 68) stars = 2;
    if (acc >= 82) stars = 3;
  } else if (testId === 'trail') {
    const errs = Number(metrics?.errors || 0);
    if (primaryMetric > 0 && primaryMetric <= 42 && errs <= 2) stars = 2;
    if (primaryMetric > 0 && primaryMetric <= 28 && errs <= 1) stars = 3;
  }

  if (comboStats?.maxStreak >= JUICE_CONFIG.combo.feverThreshold && stars < 3) {
    stars += 1;
  }

  const feverBonus = comboStats?.enteredFever ? 2 : 0;
  const mysteryBonus = (comboStats?.mysteryHits || 0) * JUICE_CONFIG.mystery.bonusStars;
  const newBestBonus = isNewBest && prevRuns.length > 0 ? 2 : 0;
  const totalEarned = stars + feverBonus + mysteryBonus + newBestBonus;

  return {
    stars,
    isNewBest,
    feverBonus,
    mysteryBonus,
    newBestBonus,
    totalEarned,
  };
}

// Live per-round Combo & Rainbow Fever controller
export class ComboSession {
  constructor({ vfx, mascot, onUpdate } = {}) {
    this.vfx = vfx || null;
    this.mascot = mascot || null;
    this.onUpdate = onUpdate || null;

    this.streak = 0;
    this.maxStreak = 0;
    this.charge = 0; // 0..1
    this.feverActive = false;
    this.feverRemaining = 0;
    this.enteredFever = false;
    this.mysteryHits = 0;
    this.liveBonusStars = 0;
    this.timerId = null;
    this.paused = false;
    this.destroyed = false;

    this.emit();
  }

  setMascot(mascot) {
    this.mascot = mascot;
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    if (this.paused) stopFeverPulse();
    else if (this.feverActive && !this.destroyed) startFeverPulse();
  }

  _startFeverTick() {
    if (this.timerId !== null) clearInterval(this.timerId);
    const stepMs = 80;
    this.timerId = window.setInterval(() => {
      if (this.destroyed || this.paused || !this.feverActive) return;
      this.feverRemaining = Math.max(0, this.feverRemaining - stepMs / 1000);
      this.charge = this.feverRemaining / JUICE_CONFIG.combo.feverDurationSec;
      if (this.feverRemaining <= 0) {
        this.endFever();
      } else {
        this.emit();
      }
    }, stepMs);
  }

  startFever(x, y) {
    this.feverActive = true;
    this.enteredFever = true;
    this.feverRemaining = JUICE_CONFIG.combo.feverDurationSec;
    this.charge = 1;
    this.vfx?.setFeverMode(true);
    this.vfx?.burstConfetti(x, y, 28);
    this.vfx?.spawnRing(x, y, '#FFE066', 160);
    this.vfx?.spawnPopup(x, y - 34, 'RAINBOW FEVER! x3', '#FFE066', 1.32);
    this.vfx?.triggerHitFlash(0.28);
    this.vfx?.triggerHitstop(JUICE_CONFIG.hitstop.feverMs);
    this.vfx?.addTrauma(JUICE_CONFIG.shake.traumaFever);
    this.vfx?.zoomPunch(0.042);
    this.mascot?.setMood('fever');
    this.mascot?.bounce(1.3);
    playFeverStart();
    hapticFever();
    startFeverPulse();
    this._startFeverTick();
    this.emit();
  }

  endFever() {
    this.feverActive = false;
    this.feverRemaining = 0;
    this.charge = 0;
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this.vfx?.setFeverMode(false);
    stopFeverPulse();
    this.mascot?.setMood('idle');
    this.emit();
  }

  registerHit({ x = window.innerWidth / 2, y = window.innerHeight / 2, label = '', color = '#15B87B', isMystery = false, skipSound = false } = {}) {
    if (this.destroyed) return;
    this.streak += 1;
    if (this.streak > this.maxStreak) this.maxStreak = this.streak;

    if (isMystery) {
      this.mysteryHits += 1;
      this.liveBonusStars += JUICE_CONFIG.mystery.bonusStars;
      playPickup(true);
      hapticMystery();
    } else if (!skipSound) {
      playComboChime(this.streak - 1, this.feverActive);
      hapticCombo(this.streak);
    }

    const callouts = JUICE_CONFIG.combo.callouts;
    const autoCallout = this.streak >= 2 ? callouts[Math.min(callouts.length - 1, this.streak - 2)] : '';
    const popupText = isMystery
      ? `MYSTERY +${JUICE_CONFIG.mystery.bonusStars}★!`
      : (label || (this.feverActive ? `${autoCallout} x3` : autoCallout));

    const prevFever = this.feverActive;
    if (!this.feverActive) {
      this.charge = Math.min(1, this.streak / JUICE_CONFIG.combo.feverThreshold);
      if (this.streak >= JUICE_CONFIG.combo.feverThreshold) {
        this.startFever(x, y);
        return;
      }
    } else {
      // Slightly top up fever timer on hits
      this.feverRemaining = Math.min(JUICE_CONFIG.combo.feverDurationSec, this.feverRemaining + 0.65);
      this.charge = this.feverRemaining / JUICE_CONFIG.combo.feverDurationSec;
      this.liveBonusStars += 1;
    }

    this.vfx?.celebrateImpact(x, y, {
      color: this.feverActive ? '#FFE066' : color,
      label: popupText,
      isMajor: this.streak >= 3 || prevFever,
      isMystery,
    });
    if (isMystery) {
      this.vfx?.burstConfetti(x, y, 18);
    }

    this.mascot?.setMood(this.feverActive ? 'fever' : 'happy', this.feverActive ? 0 : 0.45);
    this.mascot?.bounce(isMystery ? 1.25 : 0.85);
    this.emit();
  }

  registerMiss({ x = window.innerWidth / 2, y = window.innerHeight / 2, label = 'OOPS!' } = {}) {
    if (this.destroyed) return;
    this.streak = 0;
    if (this.feverActive) {
      this.endFever();
    } else {
      this.charge = Math.max(0, this.charge - 0.5);
    }
    playError();
    hapticError();
    this.vfx?.addTrauma(JUICE_CONFIG.shake.traumaError, 1, 0);
    this.vfx?.spawnPopup(x, y - 12, label, '#FF5C6C', 0.96);
    this.mascot?.oops();
    this.emit();
  }

  getStats() {
    return {
      streak: this.streak,
      maxStreak: this.maxStreak,
      enteredFever: this.enteredFever,
      mysteryHits: this.mysteryHits,
      liveBonusStars: this.liveBonusStars,
    };
  }

  emit() {
    this.onUpdate?.({
      streak: this.streak,
      charge: this.charge,
      feverActive: this.feverActive,
      multiplier: this.feverActive ? JUICE_CONFIG.combo.multiplierFever : JUICE_CONFIG.combo.multiplierBase,
      liveBonusStars: this.liveBonusStars,
    });
  }

  destroy() {
    this.destroyed = true;
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this.vfx?.setFeverMode(false);
    stopFeverPulse();
  }
}
