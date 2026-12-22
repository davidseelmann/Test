// Lightweight haptic feedback wrapper for Android/mobile devices.
// Safe no-op on browsers or devices without navigator.vibrate.

let enabled = true;

export function setHapticsEnabled(value) {
  enabled = Boolean(value);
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
  pulse(8);
}

export function hapticGo() {
  pulse(18);
}

export function hapticSuccess() {
  pulse([10, 35, 14]);
}

export function hapticError() {
  pulse([20, 30, 20]);
}

export function hapticComplete() {
  pulse([12, 40, 18]);
}
