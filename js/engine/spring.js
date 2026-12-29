// Second-order damped spring physics & volume-preserving squash-and-stretch rig.
// Zero heap allocations per step() so 60-120fps loops stay GC-free.

import { JUICE_CONFIG } from '../config/juice-config.js?v=5';

function resolvePreset(preset) {
  if (!preset) return JUICE_CONFIG.spring.bouncy;
  if (typeof preset === 'string') return JUICE_CONFIG.spring[preset] || JUICE_CONFIG.spring.bouncy;
  return preset;
}

export class Spring {
  constructor(initial = 0, preset = 'bouncy') {
    const p = resolvePreset(preset);
    this.value = initial;
    this.target = initial;
    this.velocity = 0;
    this.stiffness = p.stiffness;
    this.damping = p.damping;
  }

  configure(preset) {
    const p = resolvePreset(preset);
    this.stiffness = p.stiffness;
    this.damping = p.damping;
  }

  setTarget(target) {
    this.target = target;
  }

  impulse(vel) {
    this.velocity += vel;
  }

  snap(value) {
    this.value = value;
    this.target = value;
    this.velocity = 0;
  }

  step(dt) {
    const clampedDt = dt > 0.05 ? 0.05 : (dt < 0 ? 0 : dt);
    // Semi-implicit Euler sub-stepped twice for rock-solid stability across 60-120Hz
    const h = clampedDt * 0.5;
    for (let i = 0; i < 2; i += 1) {
      const force = -this.stiffness * (this.value - this.target);
      const damper = -this.damping * this.velocity;
      this.velocity += (force + damper) * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }

  isResting(eps = 0.002) {
    return Math.abs(this.value - this.target) < eps && Math.abs(this.velocity) < eps;
  }
}

export class SquashRig {
  constructor(preset = 'bouncy') {
    this.scaleXSpring = new Spring(1, preset);
    this.breathPhase = Math.random() * Math.PI * 2;
    this.breathSpeed = 2.6;
    this.breathAmp = 0.032;
    this.scaleX = 1;
    this.scaleY = 1;
  }

  squash(amount = 0.24) {
    const next = Math.min(1.42, 1 + amount);
    this.scaleXSpring.value = Math.max(this.scaleXSpring.value, next);
    this.scaleXSpring.velocity += amount * 4.5;
    this.scaleXSpring.target = 1;
  }

  stretch(amount = 0.22) {
    const next = Math.max(0.7, 1 - amount);
    this.scaleXSpring.value = Math.min(this.scaleXSpring.value, next);
    this.scaleXSpring.velocity -= amount * 4.5;
    this.scaleXSpring.target = 1;
  }

  anticipate(amount = 0.16) {
    this.scaleXSpring.target = Math.min(1.3, 1 + amount);
  }

  release() {
    this.scaleXSpring.target = 1;
  }

  step(dt) {
    this.breathPhase += dt * this.breathSpeed;
    const breath = Math.sin(this.breathPhase) * this.breathAmp;
    const rawX = this.scaleXSpring.step(dt) + breath;
    const clampedX = rawX < 0.65 ? 0.65 : (rawX > 1.45 ? 1.45 : rawX);
    this.scaleX = clampedX;
    // Volume-preserving squash & stretch: scaleX * scaleY ≈ 1
    this.scaleY = 1 / clampedX;
    return this;
  }
}
