// Cinder Circuit GP — render.js
// Camera + world renderer: grass with texture, asphalt with curbs, start line,
// boost pads, trees / stands / lamps / tyre stacks, skid marks, cars, weather.
// The world is drawn in metres * PX_PER_M, transformed by the camera.

import { PX_PER_M, VIEW } from './config.js';
import { drawCar } from './cars.js';
import { clamp, lerp } from './random.js';

export class Camera {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.x = 0; this.y = 0; // world metres at screen centre
    this.zoom = 0.9;
    this.shake = 0;
  }

  follow(car, dt, nitroBurning) {
    const fx = Math.cos(car.ang), fy = Math.sin(car.ang);
    const look = VIEW.lookahead * car.speed;
    const tx = car.x + fx * look, ty = car.y + fy * look;
    this.x = lerp(this.x, tx, VIEW.lerp);
    this.y = lerp(this.y, ty, VIEW.lerp);
    const speed01 = clamp(car.speed / 55, 0, 1);
    const targetZoom = lerp(VIEW.zoomMax, VIEW.zoomMin, speed01) * (nitroBurning ? 1 - VIEW.nitroZoomOut : 1);
    this.zoom = lerp(this.zoom, targetZoom, 0.06);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 3);
  }

  snap(x, y) {
    this.x = x; this.y = y;
  }

  // World (metres) -> screen (px).
  toScreen(wx, wy) {
    const shx = (Math.random() - 0.5) * this.shake * 8;
    const shy = (Math.random() - 0.5) * this.shake * 8;
    return [
      (wx - this.x) * PX_PER_M * this.zoom + this.w / 2 + shx,
      (wy - this.y) * PX_PER_M * this.zoom + this.h / 2 + shy,
    ];
  }
}

export class Renderer {
  constructor(track) {
    this.track = track;
    this.grass = this.makeGrass();
  }

  makeGrass() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#3d7a3a';
    g.fillRect(0, 0, 256, 256);
    // Deterministic speckle so the grass is not a flat colour.
    let a = 1234567;
    const rng = () => {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = 0; i < 900; i++) {
      const v = rng();
      g.fillStyle = v < 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,220,0.06)';
      g.fillRect(rng() * 256, rng() * 256, 2 + rng() * 3, 2 + rng() * 3);
    }
    // A few darker patches.
    for (let i = 0; i < 12; i++) {
      g.fillStyle = 'rgba(0,0,0,0.07)';
      g.beginPath();
      g.ellipse(rng() * 256, rng() * 256, 20 + rng() * 30, 12 + rng() * 18, rng() * 3, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  }

  trackPath(ctx, cam) {
    const S = this.track.samples;
    ctx.beginPath();
    const [sx, sy] = cam.toScreen(S[0].x, S[0].y);
    ctx.moveTo(sx, sy);
    for (let i = 1; i < S.length; i++) {
      const [x, y] = cam.toScreen(S[i].x, S[i].y);
      ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  draw(ctx, cam, state) {
    const { track } = this;
    const W = cam.w, H = cam.h;
    // Grass background (tiled pattern, offset by camera).
    const pat = ctx.createPattern(this.grass, 'repeat');
    ctx.save();
    const ox = (-cam.x * PX_PER_M * cam.zoom + W / 2) % 256;
    const oy = (-cam.y * PX_PER_M * cam.zoom + H / 2) % 256;
    ctx.translate(ox, oy);
    ctx.fillStyle = pat;
    ctx.fillRect(-256, -256, W + 512, H + 512);
    ctx.restore();

    // Asphalt: wide dark stroke, then a lighter inner stroke.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const roadW = track.halfWidth * 2 * PX_PER_M * cam.zoom;
    this.trackPath(ctx, cam);
    ctx.strokeStyle = '#33383f';
    ctx.lineWidth = roadW;
    ctx.stroke();
    this.trackPath(ctx, cam);
    ctx.strokeStyle = '#41474f';
    ctx.lineWidth = Math.max(2, roadW - 6 * cam.zoom);
    ctx.stroke();
    // Centre dashed line.
    this.trackPath(ctx, cam);
    ctx.strokeStyle = 'rgba(240,240,220,0.55)';
    ctx.lineWidth = Math.max(1, 2.5 * cam.zoom);
    ctx.setLineDash([14 * cam.zoom, 18 * cam.zoom]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Skid marks sit on the asphalt, under the cars.
    if (state.particles) state.particles.drawSkid(ctx, cam);

    // Red/white curbs on the corners: alternating blocks along the edge.
    const S = track.samples;
    for (let i = 0; i < S.length; i += 2) {
      const p = S[i];
      const k = Math.abs(p.curvature);
      if (k < 0.0012) continue; // straights get no curbs
      const a = S[(i + 1) % S.length], b = S[(i - 1 + S.length) % S.length];
      const ang = Math.atan2(a.y - b.y, a.x - b.x);
      const nx = Math.cos(ang + Math.PI / 2), ny = Math.sin(ang + Math.PI / 2);
      const block = Math.floor(i / 2) % 2 === 0 ? '#d62828' : '#f1faee';
      for (const side of [-1, 1]) {
        const [cx, cy] = cam.toScreen(p.x + nx * side * p.halfWidth, p.y + ny * side * p.halfWidth);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        ctx.fillStyle = block;
        ctx.fillRect(-3 * cam.zoom, -2.2 * cam.zoom, 6 * cam.zoom, 4.4 * cam.zoom);
        ctx.restore();
      }
    }

    // Start / finish line: checkered band across the road.
    const start = track.pointAt(0);
    const sAng = start.ang;
    const snx = Math.cos(sAng + Math.PI / 2), sny = Math.sin(sAng + Math.PI / 2);
    const cell = 1.1 * PX_PER_M * cam.zoom;
    for (let r = -1; r <= 1; r++) {
      for (let cI = 0; cI < Math.ceil(start.halfWidth * 2 / 1.1); cI++) {
        const off = -start.halfWidth + cI * 1.1 + 0.55;
        const [cx, cy] = cam.toScreen(start.x + snx * off, start.y + sny * off);
        ctx.fillStyle = (r + cI) % 2 === 0 ? '#f1faee' : '#111';
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(sAng);
        ctx.fillRect(-cell / 2, -cell / 2 + r * cell, cell, cell);
        ctx.restore();
      }
    }

    // Boost pads: glowing chevrons on the straights.
    for (const pad of state.pads) {
      const p = track.pointAt(pad.s);
      const [px, py] = cam.toScreen(p.x, p.y);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(p.ang);
      const pulse = 0.6 + 0.4 * Math.sin(state.time * 6 + pad.s);
      ctx.fillStyle = `rgba(0,229,255,${0.55 * pulse})`;
      ctx.beginPath();
      ctx.moveTo(10 * cam.zoom, 0);
      ctx.lineTo(-6 * cam.zoom, -8 * cam.zoom);
      ctx.lineTo(-6 * cam.zoom, 8 * cam.zoom);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Scenery: stands, trees, lamps, tyre stacks.
    for (const st of track.stands) {
      const [x, y] = cam.toScreen(st.x, st.y);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(st.ang);
      ctx.fillStyle = '#8d99ae';
      ctx.fillRect(-26 * cam.zoom, -12 * cam.zoom, 52 * cam.zoom, 24 * cam.zoom);
      ctx.fillStyle = '#e63946';
      ctx.fillRect(-26 * cam.zoom, -12 * cam.zoom, 52 * cam.zoom, 5 * cam.zoom);
      // Crowd dots.
      ctx.fillStyle = '#ffd166';
      for (let i = 0; i < 10; i++) {
        ctx.fillRect((-22 + i * 4.6) * cam.zoom, (-6 + (i % 3) * 4) * cam.zoom, 2.4 * cam.zoom, 2.4 * cam.zoom);
      }
      ctx.restore();
    }
    for (const t of track.trees) {
      const [x, y] = cam.toScreen(t.x, t.y);
      const r = 7 * t.s * cam.zoom;
      ctx.fillStyle = '#2d6a2e';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#40916c';
      ctx.beginPath();
      ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const l of track.lamps) {
      const [x, y] = cam.toScreen(l.x, l.y);
      ctx.fillStyle = '#6c757d';
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
      ctx.fillStyle = 'rgba(255,209,102,0.9)';
      ctx.beginPath();
      ctx.arc(x, y, 3.5 * cam.zoom, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const t of track.tyreStacks) {
      const [x, y] = cam.toScreen(t.x, t.y);
      ctx.fillStyle = '#212529';
      ctx.beginPath();
      ctx.arc(x, y, 5 * cam.zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#adb5bd';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Cars (rivals first, player last so the player draws on top).
    // drawCar works in world metres * PX_PER_M, so set the camera transform
    // (world -> screen) instead of drawing in raw screen pixels.
    ctx.save();
    ctx.translate(W / 2 - cam.x * PX_PER_M * cam.zoom, H / 2 - cam.y * PX_PER_M * cam.zoom);
    ctx.scale(cam.zoom, cam.zoom);
    for (const e of state.entries) {
      if (e.isPlayer) continue;
      drawCar(ctx, e.car, e.def, {});
    }
    const player = state.entries.find((e) => e.isPlayer);
    if (player) drawCar(ctx, player.car, player.def, { player: true });
    ctx.restore();
  }
}
