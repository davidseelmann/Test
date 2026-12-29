// Offscreen procedural texture & particle sprite stamp cache.
// Pre-renders tileable patterns, soft vignettes, and glossy particle stamps once
// on startup / theme change so per-frame rendering uses fast blits.

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function drawStarPath(ctx, cx, cy, outerR, innerR, points) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawSparklePath(ctx, cx, cy, r) {
  const inner = r * 0.28;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx + inner * 0.5, cy - inner * 0.5, cx + r, cy);
  ctx.quadraticCurveTo(cx + inner * 0.5, cy + inner * 0.5, cx, cy + r);
  ctx.quadraticCurveTo(cx - inner * 0.5, cy + inner * 0.5, cx - r, cy);
  ctx.quadraticCurveTo(cx - inner * 0.5, cy - inner * 0.5, cx, cy - r);
  ctx.closePath();
}

export class TextureCache {
  constructor() {
    this.patterns = new Map();
    this.stamps = new Map();
    this.vignetteCanvas = null;
    this.vignetteKey = '';
  }

  getPattern(targetCtx, kind = 'polka', color = 'rgba(255,255,255,0.35)') {
    const key = `${kind}|${color}`;
    let tile = this.patterns.get(key);
    if (!tile) {
      tile = this._buildPatternTile(kind, color);
      this.patterns.set(key, tile);
    }
    return targetCtx.createPattern(tile, 'repeat');
  }

  _buildPatternTile(kind, color) {
    if (kind === 'stripes') {
      const c = makeCanvas(64, 64);
      const g = c.getContext('2d');
      g.strokeStyle = color;
      g.lineWidth = 10;
      g.beginPath();
      g.moveTo(-16, 64); g.lineTo(64, -16);
      g.moveTo(16, 80); g.lineTo(80, 16);
      g.moveTo(-16, 32); g.lineTo(32, -16);
      g.stroke();
      return c;
    }

    if (kind === 'stars') {
      const c = makeCanvas(128, 128);
      const g = c.getContext('2d');
      g.fillStyle = color;
      const pts = [
        [20, 24, 3.2], [74, 16, 2.0], [108, 44, 3.8],
        [44, 68, 2.2], [92, 96, 2.8], [18, 102, 2.0],
        [62, 114, 1.8], [116, 112, 1.6],
      ];
      for (const [x, y, r] of pts) {
        drawSparklePath(g, x, y, r * 2.2);
        g.fill();
      }
      return c;
    }

    if (kind === 'bubbles') {
      const c = makeCanvas(120, 120);
      const g = c.getContext('2d');
      const bubbles = [
        [26, 28, 14], [88, 24, 8], [62, 68, 18], [22, 98, 10], [100, 96, 12],
      ];
      for (const [x, y, r] of bubbles) {
        g.strokeStyle = color;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.stroke();
        g.fillStyle = color;
        g.beginPath();
        g.ellipse(x - r * 0.34, y - r * 0.34, r * 0.28, r * 0.14, -Math.PI / 4, 0, Math.PI * 2);
        g.fill();
      }
      return c;
    }

    if (kind === 'halftone') {
      const c = makeCanvas(32, 32);
      const g = c.getContext('2d');
      g.fillStyle = color;
      g.beginPath();
      g.arc(8, 8, 2.5, 0, Math.PI * 2);
      g.arc(24, 24, 2.5, 0, Math.PI * 2);
      g.fill();
      return c;
    }

    // Default: playful polka dots
    const c = makeCanvas(72, 72);
    const g = c.getContext('2d');
    g.fillStyle = color;
    g.beginPath();
    g.arc(18, 18, 6, 0, Math.PI * 2);
    g.arc(54, 54, 6, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(54, 18, 3, 0, Math.PI * 2);
    g.arc(18, 54, 3, 0, Math.PI * 2);
    g.fill();
    return c;
  }

  getVignette(w, h, isDark = false) {
    const bw = Math.max(120, Math.min(360, Math.round(w * 0.35)));
    const bh = Math.max(120, Math.min(360, Math.round(h * 0.35)));
    const key = `${bw}x${bh}|${isDark ? 1 : 0}`;
    if (this.vignetteCanvas && this.vignetteKey === key) return this.vignetteCanvas;

    const c = makeCanvas(bw, bh);
    const g = c.getContext('2d');
    const r = Math.max(bw, bh) * 0.72;
    const grad = g.createRadialGradient(bw / 2, bh / 2, r * 0.38, bw / 2, bh / 2, r);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, isDark ? 'rgba(6, 6, 22, 0.36)' : 'rgba(40, 32, 68, 0.08)');
    g.fillStyle = grad;
    g.fillRect(0, 0, bw, bh);

    this.vignetteCanvas = c;
    this.vignetteKey = key;
    return c;
  }

  getStamp(type, color = '#FFB800', outline = '#23203A') {
    const key = `${type}|${color}|${outline}`;
    let c = this.stamps.get(key);
    if (c) return c;

    const size = 40;
    const half = size / 2;
    c = makeCanvas(size, size);
    const g = c.getContext('2d');

    if (type === 'star') {
      drawStarPath(g, half, half, 14, 6.8, 5);
      g.fillStyle = color;
      g.fill();
      g.lineWidth = 2.6;
      g.lineJoin = 'round';
      g.strokeStyle = outline;
      g.stroke();
      // Glossy top-left pill highlight
      g.fillStyle = 'rgba(255,255,255,0.75)';
      g.beginPath();
      g.ellipse(half - 3.5, half - 4.5, 4.2, 2.0, -0.5, 0, Math.PI * 2);
      g.fill();
    } else if (type === 'sparkle') {
      drawSparklePath(g, half, half, 16);
      g.fillStyle = color;
      g.fill();
      drawSparklePath(g, half, half, 8);
      g.fillStyle = 'rgba(255,255,255,0.88)';
      g.fill();
    } else if (type === 'bubble') {
      g.beginPath();
      g.arc(half, half, 13, 0, Math.PI * 2);
      const grad = g.createRadialGradient(half - 4, half - 4, 2, half, half, 13);
      grad.addColorStop(0, 'rgba(255,255,255,0.85)');
      grad.addColorStop(0.5, color);
      grad.addColorStop(1, color);
      g.fillStyle = grad;
      g.globalAlpha = 0.85;
      g.fill();
      g.globalAlpha = 1;
      g.strokeStyle = 'rgba(255,255,255,0.9)';
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.95)';
      g.beginPath();
      g.ellipse(half - 4.5, half - 5, 4, 2.1, -0.65, 0, Math.PI * 2);
      g.fill();
    } else {
      // soft circle dust puff
      const grad = g.createRadialGradient(half, half, 1, half, half, 15);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(half, half, 15, 0, Math.PI * 2);
      g.fill();
    }

    if (this.stamps.size > 80) {
      const firstKey = this.stamps.keys().next().value;
      this.stamps.delete(firstKey);
    }
    this.stamps.set(key, c);
    return c;
  }
}

export const textureCache = new TextureCache();
