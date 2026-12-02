// Cinder Circuit GP — particles.js
// Skid marks (persistent, capped), tyre smoke, wall sparks, rain streaks and
// speed lines. Skid marks live on an offscreen canvas in world space so they
// survive camera moves; everything else is transient per frame.

import { PX_PER_M } from './config.js';

export class Particles {
  constructor() {
    this.smoke = [];
    this.sparks = [];
    this.rain = [];
    this.speedLines = [];
    this.skid = null; // offscreen canvas (world space, track bounds)
    this.skidCtx = null;
    this.skidMarks = 0;
  }

  initSkid(worldWm, worldHm, offsetXm, offsetYm) {
    // Canvas covers the track bounding box in world metres; 1 m = 8 px.
    this.skid = document.createElement('canvas');
    this.skid.width = Math.min(4096, Math.ceil(worldWm * PX_PER_M));
    this.skid.height = Math.min(4096, Math.ceil(worldHm * PX_PER_M));
    this.skidCtx = this.skid.getContext('2d');
    this.skidOX = offsetXm; this.skidOY = offsetYm; // metres
    this.skidScale = this.skid.width / (worldWm * PX_PER_M); // canvas px per world px
    this.skidWm = worldWm; this.skidHm = worldHm;
    this.skidMarks = 0;
  }

  // Two dark arcs where a drifting car's rear wheels were (x, y in metres).
  addSkid(x, y, ang, len) {
    if (!this.skidCtx || this.skidMarks > 9000) return;
    const M = PX_PER_M * this.skidScale;
    const ctx = this.skidCtx;
    ctx.save();
    ctx.translate((x - this.skidOX) * PX_PER_M * this.skidScale, (y - this.skidOY) * PX_PER_M * this.skidScale);
    ctx.rotate(ang);
    ctx.strokeStyle = 'rgba(12,12,14,0.55)';
    ctx.lineWidth = 0.55 * M;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-2.1 * M, -0.85 * M);
    ctx.lineTo((-2.1 - len) * M, -0.85 * M);
    ctx.moveTo(-2.1 * M, 0.85 * M);
    ctx.lineTo((-2.1 - len) * M, 0.85 * M);
    ctx.stroke();
    ctx.restore();
    this.skidMarks++;
  }

  addSmoke(x, y, n = 1) {
    for (let i = 0; i < n; i++) {
      this.smoke.push({
        x: x + (Math.random() - 0.5) * 2, y: y + (Math.random() - 0.5) * 2,
        vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 3,
        r: 0.5 + Math.random() * 0.7, life: 0.6 + Math.random() * 0.5, age: 0,
      });
    }
    if (this.smoke.length > 220) this.smoke.splice(0, this.smoke.length - 220);
  }

  addSparks(x, y, ang, n = 8) {
    for (let i = 0; i < n; i++) {
      const a = ang + Math.PI + (Math.random() - 0.5) * 1.6;
      const sp = 6 + Math.random() * 14;
      this.sparks.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.25 + Math.random() * 0.3, age: 0,
      });
    }
    if (this.sparks.length > 160) this.sparks.splice(0, this.sparks.length - 160);
  }

  // Rain: screen-space streaks, count scales with intensity.
  updateRain(dt, w, h, intensity) {
    const want = Math.floor(intensity * 130);
    while (this.rain.length < want) {
      this.rain.push({ x: Math.random() * w, y: Math.random() * h, l: 10 + Math.random() * 14, v: 520 + Math.random() * 260 });
    }
    if (this.rain.length > want) this.rain.length = want;
    for (const r of this.rain) {
      r.y += r.v * dt;
      r.x -= r.v * 0.18 * dt;
      if (r.y > h + 20) { r.y = -20; r.x = Math.random() * (w + 100); }
    }
  }

  update(dt) {
    for (const s of this.smoke) {
      s.age += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.r += dt * 1.6;
    }
    this.smoke = this.smoke.filter((s) => s.age < s.life);
    for (const s of this.sparks) {
      s.age += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.94; s.vy *= 0.94;
    }
    this.sparks = this.sparks.filter((s) => s.age < s.life);
  }

  // Draw the skid layer under the cars. cam.toScreen maps world metres.
  drawSkid(ctx, cam) {
    if (!this.skid) return;
    const [sx, sy] = cam.toScreen(this.skidOX, this.skidOY);
    ctx.drawImage(
      this.skid, sx, sy,
      this.skidWm * PX_PER_M * cam.zoom,
      this.skidHm * PX_PER_M * cam.zoom,
    );
  }

  drawWorld(ctx, cam) {
    const M = PX_PER_M * cam.zoom;
    for (const s of this.smoke) {
      const a = Math.max(0, 0.28 * (1 - s.age / s.life));
      ctx.fillStyle = `rgba(210,210,215,${a})`;
      ctx.beginPath();
      ctx.arc((s.x - cam.x) * cam.zoom + cam.w / 2, (s.y - cam.y) * cam.zoom + cam.h / 2, s.r * M, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const s of this.sparks) {
      const a = Math.max(0, 1 - s.age / s.life);
      ctx.fillStyle = `rgba(255,190,60,${a})`;
      ctx.fillRect((s.x - cam.x) * cam.zoom + cam.w / 2 - 1.5, (s.y - cam.y) * cam.zoom + cam.h / 2 - 1.5, 3, 3);
    }
  }

  drawRain(ctx, w, h) {
    if (this.rain.length === 0) return;
    ctx.strokeStyle = 'rgba(180,205,230,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const r of this.rain) {
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x - r.l * 0.18, r.y + r.l);
    }
    ctx.stroke();
  }

  // Speed lines at the screen edges when the car is flat out.
  drawSpeedLines(ctx, w, h, speed01) {
    if (speed01 < 0.55) return;
    const n = Math.floor((speed01 - 0.55) * 26);
    ctx.strokeStyle = `rgba(255,255,255,${0.10 + speed01 * 0.12})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const edge = Math.floor(Math.random() * 4);
      const t = Math.random();
      let x1, y1, x2, y2;
      const len = 30 + Math.random() * 60;
      if (edge === 0) { x1 = t * w; y1 = -10; x2 = x1; y2 = y1 + len; }
      else if (edge === 1) { x1 = t * w; y1 = h + 10; x2 = x1; y2 = y1 - len; }
      else if (edge === 2) { x1 = -10; y1 = t * h; x2 = x1 + len; y2 = y1; }
      else { x1 = w + 10; y1 = t * h; x2 = x1 - len; y2 = y1; }
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();
  }
}
