// Lightweight synced haptic feedback wrapper for mobile devices.
// Safe no-op on browsers or devices without navigator.vibrate.

let enabled = true;

export function setHapticsEnabled(value) {
  enabled = Boolean(value);
}

export function isHapticsEnabled() {
  return enabled;
}

function pulse(pattern) {
  if (!enabled) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore permission or browser errors
  }
}

export function hapticTap() {
  pulse(10);
}

export function hapticButton() {
  pulse(6);
}

export function hapticGo() {
  pulse(20);
}

export function hapticSuccess() {
  pulse([10, 30, 16]);
}

export function hapticCombo(streak = 1) {
  const len = Math.min(26, 10 + streak * 2);
  pulse([len, 22, Math.min(20, len)]);
}

export function hapticFever() {
  pulse([14, 24, 18, 24, 30]);
}

export function hapticMystery() {
  pulse([12, 20, 24, 20, 16]);
}

export function hapticStar() {
  pulse([12, 28, 18]);
}

export function hapticError() {
  pulse([18, 32, 18]);
}

export function hapticComplete() {
  pulse([14, 36, 20, 32, 26]);
}
