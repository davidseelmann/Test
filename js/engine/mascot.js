// Expressive living procedural mascot ("Pip").
// 100% Canvas 2D geometry: glossy toy shading, pill specular highlights, thick comic outline,
// randomized blinking, smooth pupil tracking, spring-driven squash & stretch, and
// secondary-motion unlockable accessories (crown, star shades, sparkle halo).

import { Spring, SquashRig } from './spring.js?v=5';
import { getTheme } from '../config/theme-config.js?v=5';

function roundedBodyPath(ctx, rx, ry) {
  // Chubby super-cute marshmallow/bean silhouette
  ctx.beginPath();
  ctx.moveTo(0, -ry);
  ctx.bezierCurveTo(rx * 0.72, -ry, rx * 1.05, -ry * 0.45, rx, ry * 0.16);
  ctx.bezierCurveTo(rx * 0.96, ry * 0.78, rx * 0.56, ry, 0, ry);
  ctx.bezierCurveTo(-rx * 0.56, ry, -rx * 0.96, ry * 0.78, -rx, ry * 0.16);
  ctx.bezierCurveTo(-rx * 1.05, -ry * 0.45, -rx * 0.72, -ry, 0, -ry);
  ctx.closePath();
}

function drawStar(ctx, cx, cy, outerR, innerR, pts = 5) {
  ctx.beginPath();
  for (let i = 0; i < pts * 2; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / pts - Math.PI / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export class MascotController {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.theme = getTheme(options.themeId || 'toybox');
    this.accessories = new Set(options.accessories || []);
    this.mood = options.mood || 'idle'; // idle | anticipation | surprised | happy | fever | oops
    this.moodTimer = 0;

    this.rig = new SquashRig('character');
    this.jumpSpring = new Spring(0, 'bouncy');
    this.tiltSpring = new Spring(0, 'bouncy');
    this.accLagSpring = new Spring(0, 'character');

    this.blinkTimer = 1.6 + Math.random() * 2.6;
    this.blinkAmount = 0; // 0 open, 1 closed
    this.blinking = false;
    this.blinkPhase = 0;

    this.lookX = 0;
    this.lookY = 0;
    this.targetLookX = 0;
    this.targetLookY = 0;
    this.time = Math.random() * 10;

    this.rafId = null;
    this.lastTs = 0;
    this.destroyed = false;

    this._onVisibility = () => {
      if (document.hidden) {
        this._stopLoop();
      } else if (!this.destroyed) {
        this.lastTs = performance.now();
        this._startLoop();
      }
    };
    document.addEventListener('visibilitychange', this._onVisibility);

    this.resize();
    this.lastTs = performance.now();
    this._startLoop();
  }

  resize() {
    if (!this.canvas || this.destroyed) return;
    const rect = this.canvas.getBoundingClientRect();
    const cssW = rect.width || Number(this.canvas.dataset.size) || 96;
    const cssH = rect.height || Number(this.canvas.dataset.size) || 96;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = cssW;
    this.height = cssH;
    this.canvas.width = Math.max(1, Math.round(cssW * dpr));
    this.canvas.height = Math.max(1, Math.round(cssH * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setTheme(themeOrId) {
    this.theme = typeof themeOrId === 'string' ? getTheme(themeOrId) : themeOrId;
  }

  setAccessories(list) {
    this.accessories = new Set(Array.isArray(list) ? list : []);
  }

  setMood(mood, durationSec = 0) {
    this.mood = mood;
    this.moodTimer = durationSec;
    if (mood === 'anticipation') this.rig.anticipate(0.16);
    else this.rig.release();
  }

  bounce(power = 1) {
    this.rig.stretch(0.2 * Math.min(1.4, power));
    this.jumpSpring.impulse(-290 * Math.min(1.35, power));
    this.tiltSpring.impulse((Math.random() - 0.5) * 2.8);
    this.accLagSpring.impulse(-60 * power);
  }

  squash(power = 1) {
    this.rig.squash(0.24 * Math.min(1.4, power));
    this.accLagSpring.impulse(45 * power);
  }

  celebrate() {
    this.setMood('happy', 1.6);
    this.bounce(1.25);
  }

  oops() {
    this.setMood('oops', 0.9);
    this.rig.squash(0.22);
    this.tiltSpring.impulse((Math.random() < 0.5 ? -1 : 1) * 4.5);
  }

  lookAtClient(clientX, clientY) {
    if (!this.canvas || this.destroyed) return;
    const rect = this.canvas.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy) || 1;
    const mag = Math.min(1, dist / 220);
    this.targetLookX = (dx / dist) * mag;
    this.targetLookY = (dy / dist) * mag;
  }

  _startLoop() {
    if (this.rafId !== null || this.destroyed) return;
    const tick = (now) => {
      if (this.destroyed || document.hidden) {
        this.rafId = null;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
      this.lastTs = now;
      this._update(dt);
      this._draw();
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

  _update(dt) {
    this.time += dt;
    if (this.moodTimer > 0) {
      this.moodTimer -= dt;
      if (this.moodTimer <= 0) {
        this.mood = 'idle';
        this.rig.release();
      }
    }

    // Randomized natural blinking
    if (!this.blinking) {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.blinking = true;
        this.blinkPhase = 0;
        this.blinkTimer = 2.1 + Math.random() * 2.9;
      }
    } else {
      this.blinkPhase += dt / 0.13;
      if (this.blinkPhase >= 1) {
        this.blinking = false;
        this.blinkAmount = 0;
      } else {
        this.blinkAmount = Math.sin(this.blinkPhase * Math.PI);
      }
    }

    // Smooth eye tracking lerp
    const trackRate = Math.min(1, dt * 10);
    this.lookX += (this.targetLookX - this.lookX) * trackRate;
    this.lookY += (this.targetLookY - this.lookY) * trackRate;

    this.rig.breathSpeed = this.mood === 'fever' ? 5.2 : 2.6;
    this.rig.breathAmp = this.mood === 'fever' ? 0.055 : 0.035;
    this.rig.step(dt);

    // Jump spring (negative = up)
    const prevJump = this.jumpSpring.value;
    this.jumpSpring.step(dt);
    // Landing squash trigger
    if (prevJump < -1.5 && this.jumpSpring.value >= -0.3 && this.jumpSpring.velocity > 40) {
      this.rig.squash(0.18);
    }

    this.tiltSpring.step(dt);
    this.accLagSpring.target = this.jumpSpring.value * 0.25;
    this.accLagSpring.step(dt);
  }

  _draw() {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    ctx.clearRect(0, 0, w, h);

    const baseR = Math.min(w, h) * 0.31;
    const cx = w * 0.5;
    const groundY = h * 0.8;
    const feverBob = this.mood === 'fever' ? -Math.abs(Math.sin(this.time * 7.5)) * baseR * 0.22 : 0;
    const jumpY = Math.min(baseR * 0.12, this.jumpSpring.value * (baseR / 56)) + feverBob;
    const outlineColor = this.theme.tokens['--outline'] || '#23203A';
    const outlineW = Math.max(2, baseR * 0.12);

    // 1. Grounded elliptical contact shadow (shrinks when Pip jumps)
    const liftRatio = Math.max(0.42, 1 - Math.abs(jumpY) / (baseR * 1.4));
    ctx.save();
    ctx.translate(cx, groundY);
    ctx.scale(liftRatio, liftRatio);
    ctx.fillStyle = this.theme.isDark ? 'rgba(0, 0, 0, 0.35)' : 'rgba(35, 32, 58, 0.16)';
    ctx.beginPath();
    ctx.ellipse(0, 0, baseR * 0.92, baseR * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Fever aura halo behind Pip
    if (this.mood === 'fever') {
      ctx.save();
      ctx.translate(cx, groundY - baseR * 0.92 + jumpY);
      const pulse = 1 + Math.sin(this.time * 10) * 0.08;
      const grad = ctx.createRadialGradient(0, 0, baseR * 0.4, 0, 0, baseR * 1.55 * pulse);
      const hue = (this.time * 180) % 360;
      grad.addColorStop(0, `hsla(${hue}, 100%, 66%, 0.55)`);
      grad.addColorStop(0.55, `hsla(${(hue + 70) % 360}, 100%, 62%, 0.25)`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 1.55 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. Body transform (anchored near feet for authentic squash & stretch)
    ctx.save();
    ctx.translate(cx, groundY + jumpY);
    ctx.rotate(this.tiltSpring.value * 0.14);
    ctx.scale(this.rig.scaleX, this.rig.scaleY);
    ctx.translate(0, -baseR * 0.92);

    // Optional halo accessory behind head
    if (this.accessories.has('halo')) {
      this._drawHalo(ctx, baseR, outlineColor);
    }

    // Cute tiny rounded ears / antenna nubs
    const earColor = this.mood === 'fever'
      ? `hsl(${(this.time * 160 + 25) % 360}, 90%, 64%)`
      : this.theme.pipBody;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * baseR * 0.68, -baseR * 0.72);
      ctx.rotate(side * (0.45 + Math.sin(this.time * 3 + side) * 0.06));
      ctx.fillStyle = earColor;
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = outlineW;
      ctx.beginPath();
      ctx.ellipse(0, 0, baseR * 0.24, baseR * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Body candy gradient
    const bodyGrad = ctx.createLinearGradient(-baseR * 0.3, -baseR, baseR * 0.3, baseR);
    if (this.mood === 'fever') {
      const hue = (this.time * 160) % 360;
      bodyGrad.addColorStop(0, `hsl(${hue}, 96%, 68%)`);
      bodyGrad.addColorStop(0.55, `hsl(${(hue + 48) % 360}, 92%, 58%)`);
      bodyGrad.addColorStop(1, `hsl(${(hue + 96) % 360}, 88%, 50%)`);
    } else if (this.mood === 'oops') {
      bodyGrad.addColorStop(0, '#FFA3AE');
      bodyGrad.addColorStop(1, '#F25C70');
    } else {
      bodyGrad.addColorStop(0, this.theme.pipBody);
      bodyGrad.addColorStop(1, this.theme.pipBodyDark);
    }

    roundedBodyPath(ctx, baseR * 1.02, baseR * 0.96);
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    // Soft belly patch
    ctx.save();
    roundedBodyPath(ctx, baseR * 1.02, baseR * 0.96);
    ctx.clip();
    ctx.fillStyle = this.mood === 'fever' ? 'rgba(255,255,255,0.45)' : this.theme.pipBelly;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.ellipse(0, baseR * 0.44, baseR * 0.68, baseR * 0.56, 0, 0, Math.PI * 2);
    ctx.fill();

    // Warm rim light bottom-right
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = baseR * 0.16;
    ctx.beginPath();
    ctx.arc(0, 0, baseR * 0.96, 0.25, 1.3);
    ctx.stroke();

    // Top-left glossy curved pill specular highlight
    ctx.globalAlpha = 0.62;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(-baseR * 0.42, -baseR * 0.52, baseR * 0.3, baseR * 0.13, -0.58, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-baseR * 0.12, -baseR * 0.69, baseR * 0.065, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Thick comic ink outline
    roundedBodyPath(ctx, baseR * 1.02, baseR * 0.96);
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = outlineW;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Rosy cheeks
    ctx.fillStyle = this.theme.pipCheek;
    ctx.globalAlpha = this.mood === 'happy' || this.mood === 'fever' ? 0.78 : 0.48;
    ctx.beginPath();
    ctx.ellipse(-baseR * 0.54, baseR * 0.12, baseR * 0.18, baseR * 0.11, 0, 0, Math.PI * 2);
    ctx.ellipse(baseR * 0.54, baseR * 0.12, baseR * 0.18, baseR * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // 4. Eyes & expression
    this._drawFace(ctx, baseR, outlineColor);

    // 5. Optional Star Shades
    if (this.accessories.has('shades')) {
      this._drawShades(ctx, baseR, outlineColor);
    }

    // 6. Optional Tiny Crown (with subtle lag spring)
    if (this.accessories.has('crown')) {
      this._drawCrown(ctx, baseR, outlineColor);
    }

    ctx.restore();
  }

  _drawFace(ctx, r, outlineColor) {
    const eyeY = -r * 0.12;
    const eyeOffX = r * 0.36;
    const lw = Math.max(1.8, r * 0.095);

    if (this.mood === 'happy') {
      // Joyful crescent eyes
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(side * eyeOffX, eyeY + r * 0.04, r * 0.17, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
      }
      // Big open smile
      ctx.fillStyle = '#FF5C6C';
      ctx.beginPath();
      ctx.arc(0, r * 0.12, r * 0.22, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      return;
    }

    if (this.mood === 'oops') {
      // Cute > < eyes + gentle wobble mouth (never scary)
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        const ex = side * eyeOffX;
        const s = r * 0.12;
        ctx.beginPath();
        ctx.moveTo(ex - side * s, eyeY - s * 0.8);
        ctx.lineTo(ex + side * s * 0.8, eyeY);
        ctx.lineTo(ex - side * s, eyeY + s * 0.8);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(-r * 0.16, r * 0.22);
      ctx.quadraticCurveTo(-r * 0.08, r * 0.14, 0, r * 0.22);
      ctx.quadraticCurveTo(r * 0.08, r * 0.3, r * 0.16, r * 0.22);
      ctx.stroke();
      return;
    }

    // Standard expressive eyes (with blink + pupil tracking + surprised/fever styles)
    const wide = this.mood === 'surprised' || this.mood === 'fever' ? 1.24 : 1;
    const eyeR = r * 0.2 * wide;
    const pxOff = this.lookX * eyeR * 0.34;
    const pyOff = this.lookY * eyeR * 0.3;

    for (const side of [-1, 1]) {
      const ex = side * eyeOffX;
      if (this.blinkAmount > 0.65 && this.mood !== 'surprised') {
        ctx.strokeStyle = outlineColor;
        ctx.lineWidth = lw;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ex - eyeR * 0.85, eyeY);
        ctx.lineTo(ex + eyeR * 0.85, eyeY);
        ctx.stroke();
        continue;
      }

      const ryScale = this.mood === 'surprised' ? 1 : Math.max(0.18, 1 - this.blinkAmount * 0.85);
      ctx.save();
      ctx.translate(ex, eyeY);
      ctx.scale(1, ryScale);

      // Sclera
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = Math.max(1.4, r * 0.075);
      ctx.beginPath();
      ctx.arc(0, 0, eyeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (this.mood === 'fever') {
        // Sparkling star pupils in Fever mode
        ctx.save();
        ctx.translate(pxOff, pyOff);
        ctx.rotate(this.time * 4 * side);
        drawStar(ctx, 0, 0, eyeR * 0.68, eyeR * 0.3, 5);
        ctx.fillStyle = '#FFB800';
        ctx.fill();
        ctx.strokeStyle = outlineColor;
        ctx.lineWidth = Math.max(1, r * 0.04);
        ctx.stroke();
        ctx.restore();
      } else {
        // Dark pupil
        ctx.fillStyle = outlineColor;
        ctx.beginPath();
        ctx.arc(pxOff, pyOff, eyeR * (this.mood === 'surprised' ? 0.48 : 0.58), 0, Math.PI * 2);
        ctx.fill();
        // Specular catchlight
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(pxOff - eyeR * 0.22, pyOff - eyeR * 0.24, eyeR * 0.23, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Mouth
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = lw * 0.9;
    ctx.lineCap = 'round';
    if (this.mood === 'surprised') {
      ctx.fillStyle = '#FF5C6C';
      ctx.beginPath();
      ctx.ellipse(0, r * 0.2, r * 0.14, r * 0.17, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (this.mood === 'anticipation') {
      ctx.beginPath();
      ctx.moveTo(-r * 0.12, r * 0.22);
      ctx.quadraticCurveTo(0, r * 0.16, r * 0.12, r * 0.22);
      ctx.stroke();
    } else if (this.mood === 'fever') {
      ctx.fillStyle = '#FF5C6C';
      ctx.beginPath();
      ctx.arc(0, r * 0.13, r * 0.2, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(0, r * 0.08, r * 0.18, 0.25 * Math.PI, 0.75 * Math.PI);
      ctx.stroke();
    }
  }

  _drawCrown(ctx, r, outlineColor) {
    const lagY = this.accLagSpring.value * 0.08 * (r / 30);
    ctx.save();
    ctx.translate(0, -r * 0.92 + lagY);
    ctx.rotate(Math.sin(this.time * 2.4) * 0.04);
    const w = r * 0.88;
    const h = r * 0.52;
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, 0);
    ctx.lineTo(-w * 0.58, -h * 0.95);
    ctx.lineTo(-w * 0.18, -h * 0.45);
    ctx.lineTo(0, -h * 1.15);
    ctx.lineTo(w * 0.18, -h * 0.45);
    ctx.lineTo(w * 0.58, -h * 0.95);
    ctx.lineTo(w * 0.5, 0);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, -h, 0, 0);
    grad.addColorStop(0, '#FFE45E');
    grad.addColorStop(1, '#FFA800');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = Math.max(1.8, r * 0.09);
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Gems
    const gems = [[-w * 0.24, -h * 0.25, '#FF5C6C'], [0, -h * 0.34, '#3B82F6'], [w * 0.24, -h * 0.25, '#15B87B']];
    for (const [gx, gy, c] of gems) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(gx, gy, r * 0.075, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawShades(ctx, r, outlineColor) {
    const eyeY = -r * 0.12;
    const eyeOffX = r * 0.36;
    ctx.save();
    ctx.translate(0, eyeY);
    // Bridge
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = Math.max(2, r * 0.1);
    ctx.beginPath();
    ctx.moveTo(-eyeOffX * 0.4, 0);
    ctx.lineTo(eyeOffX * 0.4, 0);
    ctx.stroke();
    // Star lenses
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * eyeOffX, 0);
      drawStar(ctx, 0, 0, r * 0.33, r * 0.17, 5);
      const grad = ctx.createLinearGradient(-r * 0.2, -r * 0.2, r * 0.2, r * 0.2);
      grad.addColorStop(0, '#FF6B9A');
      grad.addColorStop(1, '#5D2487');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = Math.max(1.6, r * 0.08);
      ctx.lineJoin = 'round';
      ctx.stroke();
      // Lens gloss
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.08, -r * 0.09, r * 0.09, r * 0.04, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawHalo(ctx, r, outlineColor) {
    ctx.save();
    const bob = Math.sin(this.time * 3.8) * r * 0.06;
    ctx.translate(0, -r * 1.38 + bob);
    for (let i = 0; i < 4; i += 1) {
      const a = this.time * 2.1 + (i * Math.PI) / 2;
      const ox = Math.cos(a) * r * 0.78;
      const oy = Math.sin(a) * r * 0.2;
      drawStar(ctx, ox, oy, r * 0.14, r * 0.065, 4);
      ctx.fillStyle = i % 2 === 0 ? '#FFE45E' : '#5CE1E6';
      ctx.fill();
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = Math.max(1, r * 0.045);
      ctx.stroke();
    }
    ctx.restore();
  }

  destroy() {
    this.destroyed = true;
    this._stopLoop();
    document.removeEventListener('visibilitychange', this._onVisibility);
  }
}
