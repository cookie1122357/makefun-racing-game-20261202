// Cinder Circuit GP — weather.js
// Sky, light and surface mood per weather preset: dusk glow, rain sheen,
// night darkness with headlight cones. Rain grip is applied once, in physics.

import { PX_PER_M } from './config.js';

export class WeatherFx {
  constructor(preset) {
    this.preset = preset;
  }

  // Darkness overlay for night/dusk (drawn after the world, before HUD).
  // Headlight cones are cut out with destination-out so the road ahead glows.
  // The overlay + cones live on a separate offscreen canvas: destination-out
  // on the main canvas would punch holes through the world itself and show
  // the dark page background (that was the black wedge in the first shots).
  drawLight(ctx, w, h, cam, cars, playerCar) {
    const p = this.preset;
    if (p.ambient >= 0.95) return;
    if (!this.light || this.light.width !== w || this.light.height !== h) {
      this.light = document.createElement('canvas');
      this.light.width = w; this.light.height = h;
    }
    const l = this.light.getContext('2d');
    l.clearRect(0, 0, w, h);
    l.fillStyle = `rgba(4,6,18,${(1 - p.ambient) * 0.82})`;
    l.fillRect(0, 0, w, h);
    l.globalCompositeOperation = 'destination-out';
    const drawCone = (car) => {
      const M = PX_PER_M * cam.zoom;
      const sx = (car.x - cam.x) * PX_PER_M * cam.zoom + w / 2;
      const sy = (car.y - cam.y) * PX_PER_M * cam.zoom + h / 2;
      const len = 26 * M;
      const spread = 0.42;
      const grad = l.createRadialGradient(sx, sy, 4, sx, sy, len);
      grad.addColorStop(0, 'rgba(255,255,255,0.85)');
      grad.addColorStop(0.55, 'rgba(255,255,255,0.28)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      l.fillStyle = grad;
      l.beginPath();
      l.moveTo(sx, sy);
      l.arc(sx, sy, len, car.ang - spread, car.ang + spread);
      l.closePath();
      l.fill();
    };
    // Player cone is brightest; nearby rivals get smaller cones.
    if (playerCar) drawCone(playerCar);
    for (const c of cars) {
      if (c === playerCar) continue;
      const dx = (c.x - cam.x) * PX_PER_M * cam.zoom, dy = (c.y - cam.y) * PX_PER_M * cam.zoom;
      if (Math.abs(dx) < w * 0.7 && Math.abs(dy) < h * 0.7) drawCone(c);
    }
    l.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.light, 0, 0);
  }

  // Wet-road sheen: a subtle moving highlight band across the asphalt.
  drawWetSheen(ctx, w, h, time) {
    if (!this.preset.wet) return;
    const g = ctx.createLinearGradient(0, 0, w, h);
    const a = 0.05 + 0.02 * Math.sin(time * 0.7);
    g.addColorStop(0, `rgba(160,200,240,${a})`);
    g.addColorStop(0.5, 'rgba(160,200,240,0)');
    g.addColorStop(1, `rgba(160,200,240,${a})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
}
