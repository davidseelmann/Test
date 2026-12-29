// Zero-GC Object-Pooled VFX & Ambient Parallax World Engine ("Toybox VFX").
// Manages two fixed canvases:
//   1. #toybox-bg-canvas : soft parallax sky, cached pattern, drifting clouds/planets, swaying hills, motes
//   2. #toybox-vfx-canvas: particles, shockwave rings, ribbon trails, comic speed lines, arcing popups, hit-flash
// Plus trauma-based camera shake, micro zoom-punch, and micro-hitstop freeze frames.

import { JUICE_CONFIG } from '../config/juice-config.js?v=5';
import { getTheme } from '../config/theme-config.js?v=5';
import { textureCache } from './textures.js?v=5';
import { Spring } from './spring.js?v=5';

const CONFETTI_COLORS = ['#FF5C6C', '#FFB800', '#15B87B', '#3B82F6', '#9B5DE5', '#FF75B5', '#5CE1E6'];

function makeParticlePool(size) {
  const pool = new Array(size);
  for (let i = 0; i < size; i += 1) {
    pool[i] = {
      active: false,
      kind: 'star', // star | sparkle | confetti | bubble | dust
      x: 0, y: 0, vx: 0, vy: 0,
      gravity: 0, drag: 0.98,
      size: 10, rot: 0, vRot: 0,
      flip: 0, vFlip: 0,
      life: 0, maxLife: 1,
      color: '#FFB800',
    };
  }
  return pool;
}

function makeRingPool(size) {
  const pool = new Array(size);
  for (let i = 0; i < size; i += 1) {
    pool[i] = {
      active: false,
      x: 0, y: 0, r: 8, maxR: 90,
      lineWidth: 6, life: 0, maxLife: 0.45,
      color: '#FFB800',
    };
  }
  return pool;
}

function makePopupPool(size) {
  const pool = new Array(size);
  for (let i = 0; i < size; i += 1) {
    pool[i] = {
      active: false,
      text: '',
      x: 0, y: 0, vx: 0, vy: 0,
      color: '#FFB800',
      outline: '#23203A',
      targetScale: 1,
      life: 0, maxLife: 0.85,
    };
  }
  return pool;
}

function makeTrailPool(size) {
  const pool = new Array(size);
  for (let i = 0; i < size; i += 1) {
    pool[i] = { active: false, x: 0, y: 0, life: 0, maxLife: 0.28, color: '#FFB800', hue: 0 };
  }
  return pool;
}

function makeSpeedLines(size) {
  const pool = new Array(size);
  for (let i = 0; i < size; i += 1) {
    pool[i] = {
      angle: (i / size) * Math.PI * 2 + Math.random() * 0.2,
      radiusFrac: 0.42 + Math.random() * 0.22,
      lenFrac: 0.14 + Math.random() * 0.12,
      phase: Math.random() * Math.PI * 2,
      width: 2 + Math.random() * 3,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    };
  }
  return pool;
}

function makeAmbientMotes(count) {
  const motes = new Array(count);
  for (let i = 0; i < count; i += 1) {
    motes[i] = {
      x: Math.random(),
      y: Math.random(),
      r: 3 + Math.random() * 7,
      speedY: 0.008 + Math.random() * 0.018,
      driftPhase: Math.random() * Math.PI * 2,
      driftAmp: 0.012 + Math.random() * 0.02,
      alpha: 0.22 + Math.random() * 0.34,
      colorIdx: i % 5,
    };
  }
  return motes;
}

function makeClouds(count) {
  const clouds = new Array(count);
  for (let i = 0; i < count; i += 1) {
    clouds[i] = {
      x: (i / count) * 1.3 - 0.15,
      y: 0.09 + (i % 3) * 0.12 + Math.random() * 0.05,
      scale: 0.65 + (i % 3) * 0.28,
      speed: 0.007 + (i % 2) * 0.005,
    };
  }
  return clouds;
}

class ToyboxVFXEngine {
  constructor() {
    this.bgCanvas = null;
    this.bgCtx = null;
    this.vfxCanvas = null;
    this.vfxCtx = null;
    this.width = 390;
    this.height = 844;
    this.dpr = 1;

    this.theme = getTheme('toybox');
    this.feverMode = false;
    this.rainbowTrailEnabled = false;
    this.pointerX = 195;
    this.pointerY = 422;
    this.parallaxX = 0;
    this.parallaxY = 0;
    this.time = 0;

    // Pre-allocated pools
    this.particles = makeParticlePool(JUICE_CONFIG.particles.maxPool);
    this.particleCursor = 0;
    this.rings = makeRingPool(JUICE_CONFIG.particles.ringPool);
    this.ringCursor = 0;
    this.popups = makePopupPool(JUICE_CONFIG.particles.popupPool);
    this.popupCursor = 0;
    this.trail = makeTrailPool(JUICE_CONFIG.particles.trailPool);
    this.trailCursor = 0;
    this.speedLines = makeSpeedLines(JUICE_CONFIG.particles.speedLinePool);
    this.motes = makeAmbientMotes(22);
    this.clouds = makeClouds(5);

    // Choreography state
    this.trauma = 0;
    this.shakeDirX = 0;
    this.shakeDirY = 0;
    this.zoomSpring = new Spring(1, 'snappy');
    this.hitstopSec = 0;
    this.hitFlashAlpha = 0;
    this.hueCursor = 0;
    this.shakeTarget = null;
    this.bgDirty = true;
    this.activeCount = 0;

    this.rafId = null;
    this.lastTs = 0;
    this.initialized = false;
    this.reducedMotion = false;
  }

  init() {
    if (this.initialized || typeof document === 'undefined') return;
    this.initialized = true;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;

    this.bgCanvas = document.getElementById('toybox-bg-canvas');
    this.vfxCanvas = document.getElementById('toybox-vfx-canvas');
    if (!this.bgCanvas) {
      this.bgCanvas = document.createElement('canvas');
      this.bgCanvas.id = 'toybox-bg-canvas';
      document.body.prepend(this.bgCanvas);
    }
    if (!this.vfxCanvas) {
      this.vfxCanvas = document.createElement('canvas');
      this.vfxCanvas.id = 'toybox-vfx-canvas';
      document.body.appendChild(this.vfxCanvas);
    }
    this.bgCtx = this.bgCanvas.getContext('2d');
    this.vfxCtx = this.vfxCanvas.getContext('2d');

    this.resize();
    this._onResize = () => this.resize();
    this._onVisibility = () => {
      if (document.hidden) {
        this._stopLoop();
        this._clearShakeTransform();
      } else {
        this.lastTs = performance.now();
        this._startLoop();
      }
    };

    window.addEventListener('resize', this._onResize, { passive: true });
    document.addEventListener('visibilitychange', this._onVisibility);

    this.lastTs = performance.now();
    this._startLoop();
  }

  resize() {
    this.width = window.innerWidth || 390;
    this.height = window.innerHeight || 844;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    for (const [canvas, ctx] of [[this.bgCanvas, this.bgCtx], [this.vfxCanvas, this.vfxCtx]]) {
      if (!canvas || !ctx) continue;
      canvas.width = Math.max(1, Math.round(this.width * this.dpr));
      canvas.height = Math.max(1, Math.round(this.height * this.dpr));
      canvas.style.width = `${this.width}px`;
      canvas.style.height = `${this.height}px`;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }
    this.bgDirty = true;
  }

  setTheme(themeOrId) {
    this.theme = typeof themeOrId === 'string' ? getTheme(themeOrId) : themeOrId;
    this.bgDirty = true;
  }

  setFeverMode(active) {
    this.feverMode = Boolean(active);
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('is-fever', this.feverMode);
    }
  }

  setRainbowTrail(enabled) {
    this.rainbowTrailEnabled = Boolean(enabled);
  }

  setPointer(x, y) {
    this.pointerX = x;
    this.pointerY = y;
  }

  setShakeTarget(el) {
    if (this.shakeTarget && this.shakeTarget !== el) {
      this._clearShakeTransform();
      this.trauma = 0;
      this.zoomSpring.snap(1);
    }
    this.shakeTarget = el || null;
  }

  _clearShakeTransform() {
    if (this.shakeTarget) {
      this.shakeTarget.style.transform = '';
    }
  }

  _startLoop() {
    if (this.rafId !== null) return;
    const tick = (now) => {
      if (document.hidden) {
        this.rafId = null;
        return;
      }
      const rawDt = (now - this.lastTs) / 1000;
      const dt = Math.min(JUICE_CONFIG.loop.maxDtSec, Math.max(0.001, rawDt));
      this.lastTs = now;

      this._update(dt);
      this._drawBackground();
      this._drawVFX();

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  _stopLoop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  // ---- Spawners (Zero-GC ring-buffer pool allocation) ----

  _nextParticle() {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    p.active = true;
    return p;
  }

  burstStars(x, y, count = JUICE_CONFIG.particles.starBurstCount, color = '#FFB800') {
    if (!this.initialized) return;
    const total = this.reducedMotion ? Math.ceil(count * 0.4) : count;
    for (let i = 0; i < total; i += 1) {
      const p = this._nextParticle();
      const angle = (i / total) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const speed = 130 + Math.random() * 240;
      p.kind = i % 3 === 0 ? 'sparkle' : 'star';
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 60;
      p.gravity = 380;
      p.drag = 0.96;
      p.size = 11 + Math.random() * 14;
      p.rot = Math.random() * Math.PI * 2;
      p.vRot = (Math.random() - 0.5) * 12;
      p.flip = 0;
      p.vFlip = 0;
      p.life = 0;
      p.maxLife = 0.48 + Math.random() * 0.34;
      p.color = this.feverMode ? CONFETTI_COLORS[i % CONFETTI_COLORS.length] : (i % 4 === 0 ? '#FFFFFF' : color);
    }
  }

  burstConfetti(x, y, count = JUICE_CONFIG.particles.confettiCount, dirAngle = -Math.PI / 2, spread = Math.PI * 1.4) {
    if (!this.initialized) return;
    const total = this.reducedMotion ? Math.ceil(count * 0.4) : count;
    for (let i = 0; i < total; i += 1) {
      const p = this._nextParticle();
      const a = dirAngle + (Math.random() - 0.5) * spread;
      const speed = 170 + Math.random() * 340;
      p.kind = 'confetti';
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * speed;
      p.vy = Math.sin(a) * speed;
      p.gravity = 480;
      p.drag = 0.975;
      p.size = 7 + Math.random() * 6;
      p.rot = Math.random() * Math.PI * 2;
      p.vRot = (Math.random() - 0.5) * 14;
      p.flip = Math.random() * Math.PI * 2;
      p.vFlip = 7 + Math.random() * 10;
      p.life = 0;
      p.maxLife = 0.9 + Math.random() * 0.8;
      p.color = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    }
  }

  confettiCannon() {
    if (!this.initialized) return;
    this.burstConfetti(20, this.height * 0.82, 32, -Math.PI * 0.32, 0.7);
    this.burstConfetti(this.width - 20, this.height * 0.82, 32, -Math.PI * 0.68, 0.7);
    this.burstStars(this.width * 0.5, this.height * 0.28, 18, '#FFB800');
  }

  spawnDust(x, y, count = JUICE_CONFIG.particles.dustCount) {
    if (!this.initialized) return;
    for (let i = 0; i < count; i += 1) {
      const p = this._nextParticle();
      const angle = Math.PI + (Math.random() - 0.5) * Math.PI * 1.1;
      const speed = 40 + Math.random() * 85;
      p.kind = 'dust';
      p.x = x + (Math.random() - 0.5) * 20;
      p.y = y;
      p.vx = Math.cos(angle) * speed * (Math.random() < 0.5 ? 1 : -1);
      p.vy = -18 - Math.random() * 35;
      p.gravity = 30;
      p.drag = 0.92;
      p.size = 12 + Math.random() * 14;
      p.rot = 0;
      p.vRot = 0;
      p.flip = 0;
      p.vFlip = 0;
      p.life = 0;
      p.maxLife = 0.36 + Math.random() * 0.2;
      p.color = this.theme.isDark ? 'rgba(200,210,255,0.45)' : 'rgba(255,255,255,0.85)';
    }
  }

  spawnRing(x, y, color = '#FFB800', maxR = 95) {
    if (!this.initialized) return;
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    r.active = true;
    r.x = x;
    r.y = y;
    r.r = 12;
    r.maxR = maxR;
    r.lineWidth = 8;
    r.life = 0;
    r.maxLife = 0.44;
    r.color = color;
  }

  spawnPopup(x, y, text, color = '#FFB800', targetScale = 1) {
    if (!this.initialized) return;
    const pop = this.popups[this.popupCursor];
    this.popupCursor = (this.popupCursor + 1) % this.popups.length;
    pop.active = true;
    pop.text = String(text);
    pop.x = Math.max(54, Math.min(this.width - 54, x));
    pop.y = Math.max(60, Math.min(this.height - 60, y));
    pop.vx = (Math.random() - 0.5) * 44;
    pop.vy = -125 - Math.random() * 35;
    pop.color = color;
    pop.outline = this.theme.tokens['--outline'] || '#23203A';
    pop.targetScale = targetScale;
    pop.life = 0;
    pop.maxLife = 0.88;
  }

  addTrailPoint(x, y, color = null) {
    if (!this.initialized) return;
    const pt = this.trail[this.trailCursor];
    this.trailCursor = (this.trailCursor + 1) % this.trail.length;
    pt.active = true;
    pt.x = x;
    pt.y = y;
    pt.life = 0;
    pt.maxLife = this.feverMode || this.rainbowTrailEnabled ? 0.36 : 0.24;
    this.hueCursor = (this.hueCursor + 14) % 360;
    pt.hue = this.hueCursor;
    pt.color = color || this.theme.tokens['--accent'] || '#15B87B';
  }

  triggerHitFlash(alpha = 0.22) {
    if (this.reducedMotion) return;
    this.hitFlashAlpha = Math.max(this.hitFlashAlpha, alpha);
  }

  triggerHitstop(ms = JUICE_CONFIG.hitstop.minorMs) {
    if (this.reducedMotion) return;
    this.hitstopSec = Math.max(this.hitstopSec, ms / 1000);
  }

  addTrauma(amount = JUICE_CONFIG.shake.traumaHit, dirX = 0, dirY = 0) {
    if (this.reducedMotion) return;
    this.trauma = Math.min(1, this.trauma + amount);
    this.shakeDirX = dirX;
    this.shakeDirY = dirY;
  }

  zoomPunch(amount = JUICE_CONFIG.shake.zoomPunchScale) {
    if (this.reducedMotion) return;
    this.zoomSpring.value = Math.max(this.zoomSpring.value, 1 + amount);
    this.zoomSpring.velocity += amount * 2.5;
  }

  // Convenience choreographed hit burst
  celebrateImpact(x, y, { color = '#FFB800', label = '', isMajor = false, isMystery = false } = {}) {
    this.burstStars(x, y, isMystery ? 24 : (isMajor ? 18 : 11), isMystery ? '#FFE066' : color);
    this.spawnRing(x, y, isMystery ? '#FFE066' : color, isMajor ? 120 : 84);
    if (label) {
      this.spawnPopup(x, y - 16, label, isMystery ? '#FFE066' : color, isMystery ? 1.28 : (isMajor ? 1.12 : 1));
    }
    this.triggerHitFlash(isMystery ? 0.26 : (isMajor ? 0.16 : 0.08));
    this.triggerHitstop(isMystery ? JUICE_CONFIG.hitstop.majorMs : (isMajor ? JUICE_CONFIG.hitstop.minorMs : 0));
    this.addTrauma(isMystery ? JUICE_CONFIG.shake.traumaCombo : (isMajor ? JUICE_CONFIG.shake.traumaHit : JUICE_CONFIG.shake.traumaTap));
    this.zoomPunch(isMystery ? 0.036 : (isMajor ? 0.022 : 0.01));
  }

  // ---- Simulation ----

  _update(dt) {
    this.time += dt;

    // Gentle parallax drift toward pointer
    const tx = ((this.pointerX / this.width) - 0.5) * 28;
    const ty = ((this.pointerY / this.height) - 0.5) * 18;
    this.parallaxX += (tx - this.parallaxX) * Math.min(1, dt * 4);
    this.parallaxY += (ty - this.parallaxY) * Math.min(1, dt * 4);

    // Hit-flash fades smoothly
    if (this.hitFlashAlpha > 0) {
      this.hitFlashAlpha = Math.max(0, this.hitFlashAlpha - dt * 3.8);
    }

    // Trauma shake & zoom punch
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - dt * JUICE_CONFIG.shake.decayPerSec);
    }
    const zScale = this.zoomSpring.step(dt);
    const target = this.shakeTarget;
    if (target) {
      const shake = this.trauma * this.trauma;
      if (shake > 0.002 || Math.abs(zScale - 1) > 0.001) {
        const ox = ((Math.random() * 2 - 1) * JUICE_CONFIG.shake.maxOffsetPx * shake) + this.shakeDirX * shake * 5;
        const oy = ((Math.random() * 2 - 1) * JUICE_CONFIG.shake.maxOffsetPx * shake) + this.shakeDirY * shake * 5;
        const rot = (Math.random() * 2 - 1) * JUICE_CONFIG.shake.maxAngleRad * shake;
        target.style.transform = `translate3d(${ox.toFixed(2)}px, ${oy.toFixed(2)}px, 0) rotate(${rot.toFixed(4)}rad) scale(${zScale.toFixed(4)})`;
      } else if (target.style.transform) {
        target.style.transform = '';
      }
    }

    // Freeze VFX physics briefly during hitstop so impacts register powerfully
    if (this.hitstopSec > 0) {
      this.hitstopSec = Math.max(0, this.hitstopSec - dt);
      return;
    }

    // Ambient world clouds & motes
    for (let i = 0; i < this.clouds.length; i += 1) {
      const c = this.clouds[i];
      c.x += c.speed * dt;
      if (c.x > 1.25) c.x = -0.25;
    }
    for (let i = 0; i < this.motes.length; i += 1) {
      const m = this.motes[i];
      m.y -= m.speedY * (this.feverMode ? 2.4 : 1) * dt;
      if (m.y < -0.05) {
        m.y = 1.05;
        m.x = Math.random();
      }
    }

    // Particles
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      const dragPow = Math.pow(p.drag, dt * 60);
      p.vx *= dragPow;
      p.vy *= dragPow;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vRot * dt;
      p.flip += p.vFlip * dt;
    }

    // Rings
    for (let i = 0; i < this.rings.length; i += 1) {
      const r = this.rings[i];
      if (!r.active) continue;
      r.life += dt;
      if (r.life >= r.maxLife) {
        r.active = false;
        continue;
      }
      const t = r.life / r.maxLife;
      const easeOut = 1 - Math.pow(1 - t, 3);
      r.r = 12 + (r.maxR - 12) * easeOut;
    }

    // Popups
    for (let i = 0; i < this.popups.length; i += 1) {
      const pop = this.popups[i];
      if (!pop.active) continue;
      pop.life += dt;
      if (pop.life >= pop.maxLife) {
        pop.active = false;
        continue;
      }
      pop.vy += 170 * dt;
      pop.x += pop.vx * dt;
      pop.y += pop.vy * dt;
    }

    // Trail
    for (let i = 0; i < this.trail.length; i += 1) {
      const pt = this.trail[i];
      if (!pt.active) continue;
      pt.life += dt;
      if (pt.life >= pt.maxLife) pt.active = false;
    }
  }

  // ---- Background World Layer ----

  _drawBackground() {
    const ctx = this.bgCtx;
    if (!ctx) return;
    const w = this.width;
    const h = this.height;
    const theme = this.theme;

    // 1. Sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, theme.skyTop);
    sky.addColorStop(1, theme.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // 2. Cached tileable procedural surface pattern
    const pat = textureCache.getPattern(ctx, theme.pattern, theme.patternColor);
    if (pat) {
      ctx.save();
      ctx.translate(-(this.parallaxX * 0.2), -(this.parallaxY * 0.2));
      ctx.fillStyle = pat;
      ctx.fillRect(-40, -40, w + 80, h + 80);
      ctx.restore();
    }

    // 3. Drifting clouds (or cozy glowing moons/nebulas in space)
    for (let i = 0; i < this.clouds.length; i += 1) {
      const c = this.clouds[i];
      const cx = c.x * w - this.parallaxX * (0.25 + c.scale * 0.2);
      const cy = c.y * h - this.parallaxY * 0.2;
      const r = 24 * c.scale;
      ctx.fillStyle = theme.cloudColor;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.arc(cx - r * 0.9, cy + r * 0.25, r * 0.72, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.95, cy + r * 0.22, r * 0.78, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle ringed toy planet in Space theme
    if (theme.isDark) {
      const px = w * 0.82 - this.parallaxX * 0.25;
      const py = h * 0.16 - this.parallaxY * 0.18;
      ctx.save();
      ctx.translate(px, py);
      ctx.fillStyle = 'rgba(255, 224, 102, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(92, 225, 230, 0.28)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.ellipse(0, 2, 54, 12, -0.25, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Floating ambient motes
    for (let i = 0; i < this.motes.length; i += 1) {
      const m = this.motes[i];
      const mx = (m.x + Math.sin(this.time * 0.9 + m.driftPhase) * m.driftAmp) * w - this.parallaxX * 0.4;
      const my = m.y * h;
      ctx.globalAlpha = this.feverMode ? Math.min(0.75, m.alpha * 1.6) : m.alpha;
      ctx.fillStyle = theme.moteColors[m.colorIdx % theme.moteColors.length];
      ctx.beginPath();
      ctx.arc(mx, my, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 5. Layered storybook rolling hills (subtle bottom silhouettes)
    const layers = theme.hillColors;
    for (let l = 0; l < layers.length; l += 1) {
      const baseY = h * (0.76 + l * 0.068);
      const amp = 18 + l * 8;
      const speed = 0.25 + l * 0.15;
      const pShift = this.parallaxX * (0.3 + l * 0.28);
      ctx.fillStyle = layers[l];
      ctx.globalAlpha = theme.isDark ? 0.55 : 0.42;
      ctx.beginPath();
      ctx.moveTo(-40, h + 40);
      for (let x = -40; x <= w + 60; x += 48) {
        const wave = Math.sin((x + pShift) * 0.006 + l * 1.7 + this.time * speed) * amp;
        ctx.lineTo(x, baseY + wave);
      }
      ctx.lineTo(w + 60, h + 40);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 6. Cached soft vignette
    const vig = textureCache.getVignette(w, h, theme.isDark);
    ctx.drawImage(vig, 0, 0, w, h);
  }

  // ---- Foreground VFX Layer ----

  _drawVFX() {
    const ctx = this.vfxCtx;
    if (!ctx) return;
    const w = this.width;
    const h = this.height;
    ctx.clearRect(0, 0, w, h);

    // 1. Comic radial speed lines in Fever Mode
    if (this.feverMode && !this.reducedMotion) {
      const cx = w * 0.5;
      const cy = h * 0.5;
      const maxR = Math.hypot(cx, cy);
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < this.speedLines.length; i += 1) {
        const sl = this.speedLines[i];
        const pulse = (Math.sin(this.time * 12 + sl.phase) + 1) * 0.5;
        const r0 = maxR * (0.58 + pulse * 0.14);
        const r1 = maxR * (0.98 + pulse * 0.08);
        ctx.strokeStyle = sl.color;
        ctx.globalAlpha = 0.16 + pulse * 0.18;
        ctx.lineWidth = sl.width;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(sl.angle) * r0, cy + Math.sin(sl.angle) * r0);
        ctx.lineTo(cx + Math.cos(sl.angle) * r1, cy + Math.sin(sl.angle) * r1);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Glowing motion ribbon trail
    const useRainbow = this.feverMode || this.rainbowTrailEnabled;
    for (let i = 0; i < this.trail.length; i += 1) {
      const pt = this.trail[i];
      if (!pt.active) continue;
      const ratio = 1 - pt.life / pt.maxLife;
      const radius = 3 + ratio * (useRainbow ? 11 : 7);
      ctx.globalAlpha = ratio * (useRainbow ? 0.65 : 0.4);
      ctx.fillStyle = useRainbow ? `hsl(${(pt.hue + this.time * 120) % 360}, 95%, 60%)` : pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 3. Expanding shockwave rings
    for (let i = 0; i < this.rings.length; i += 1) {
      const r = this.rings[i];
      if (!r.active) continue;
      const t = r.life / r.maxLife;
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1.5, r.lineWidth * (1 - t));
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 4. Object-pooled particles (fast cached stamps + spinning confetti ribbons)
    const outline = this.theme.tokens['--outline'] || '#23203A';
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      if (!p.active) continue;
      const t = p.life / p.maxLife;
      const alpha = t < 0.7 ? 1 : (1 - t) / 0.3;
      ctx.globalAlpha = Math.max(0, alpha);

      if (p.kind === 'confetti') {
        const flipScale = Math.cos(p.flip);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.abs(flipScale) < 0.15 ? 0.15 : flipScale);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.6, -p.size * 0.36, p.size * 1.2, p.size * 0.72);
        ctx.strokeStyle = 'rgba(0,0,0,0.18)';
        ctx.lineWidth = 1;
        ctx.strokeRect(-p.size * 0.6, -p.size * 0.36, p.size * 1.2, p.size * 0.72);
        ctx.restore();
      } else {
        const stamp = textureCache.getStamp(p.kind, p.color, outline);
        const s = p.size * (p.kind === 'dust' ? (0.8 + t * 0.9) : (1 - t * 0.35));
        ctx.save();
        ctx.translate(p.x, p.y);
        if (p.rot !== 0) ctx.rotate(p.rot);
        ctx.drawImage(stamp, -s, -s, s * 2, s * 2);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;

    // 5. Floating arcing score/callout popups with spring pop
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < this.popups.length; i += 1) {
      const pop = this.popups[i];
      if (!pop.active) continue;
      const t = pop.life / pop.maxLife;
      // Overshoot scale pop on entry
      let popScale = 1;
      if (t < 0.18) {
        const u = t / 0.18;
        popScale = 0.4 + Math.sin(u * Math.PI * 0.68) * 0.88;
      } else if (t > 0.72) {
        popScale = 1 - ((t - 0.72) / 0.28) * 0.35;
      }
      const alpha = t < 0.68 ? 1 : (1 - t) / 0.32;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(pop.x, pop.y);
      ctx.scale(popScale * pop.targetScale, popScale * pop.targetScale);
      ctx.font = '800 22px "Fredoka", "Nunito", system-ui, sans-serif';
      ctx.lineWidth = 6;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = pop.outline;
      ctx.strokeText(pop.text, 0, 0);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, 0, 0);
      ctx.restore();
    }

    // 6. Crisp white hit-flash
    if (this.hitFlashAlpha > 0.005) {
      ctx.fillStyle = `rgba(255, 255, 255, ${this.hitFlashAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }
}

export const vfx = new ToyboxVFXEngine();
