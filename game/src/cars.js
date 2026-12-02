// Cinder Circuit GP — cars.js
// Six cars, each a different silhouette drawn in vector shapes (no assets):
// GT coupe, open-wheel formula, pickup truck, kart, 1966 classic, rally car.
// A car is ~4.6 m long, ~2 m wide; drawn pointing +x, rotated by heading.

import { PX_PER_M } from './config.js';

function body(ctx, w, h, color, accent, shape) {
  const M = PX_PER_M;
  ctx.save();
  ctx.scale(M, M);
  ctx.lineJoin = 'round';
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0.2, 0.25, w / 2 + 0.15, h / 2 + 0.15, 0, 0, Math.PI * 2);
  ctx.fill();
  // Main hull.
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 0.12;
  ctx.beginPath();
  if (shape === 'formula') {
    // Long nose, wide rear wing, exposed wheels.
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w * 0.28, -h * 0.42);
    ctx.lineTo(-w * 0.32, -h * 0.5);
    ctx.lineTo(-w / 2, -h * 0.42);
    ctx.lineTo(-w / 2, h * 0.42);
    ctx.lineTo(-w * 0.32, h * 0.5);
    ctx.lineTo(w * 0.28, h * 0.42);
    ctx.closePath();
  } else if (shape === 'truck') {
    ctx.moveTo(w / 2, -h * 0.32);
    ctx.lineTo(w * 0.18, -h * 0.5);
    ctx.lineTo(-w * 0.18, -h * 0.5);
    ctx.lineTo(-w / 2, -h * 0.42);
    ctx.lineTo(-w / 2, h * 0.42);
    ctx.lineTo(w * 0.18, h * 0.5);
    ctx.lineTo(w / 2, h * 0.32);
    ctx.closePath();
  } else if (shape === 'kart') {
    ctx.moveTo(w / 2, -h * 0.3);
    ctx.lineTo(w * 0.1, -h * 0.5);
    ctx.lineTo(-w * 0.3, -h * 0.5);
    ctx.lineTo(-w / 2, -h * 0.3);
    ctx.lineTo(-w / 2, h * 0.3);
    ctx.lineTo(-w * 0.3, h * 0.5);
    ctx.lineTo(w * 0.1, h * 0.5);
    ctx.lineTo(w / 2, h * 0.3);
    ctx.closePath();
  } else {
    // Coupe / classic / rally: sleek body with tapered nose.
    ctx.moveTo(w / 2, 0);
    ctx.quadraticCurveTo(w * 0.32, -h * 0.48, w * 0.05, -h * 0.5);
    ctx.lineTo(-w * 0.32, -h * 0.46);
    ctx.quadraticCurveTo(-w / 2, -h * 0.3, -w / 2, 0);
    ctx.quadraticCurveTo(-w / 2, h * 0.3, -w * 0.32, h * 0.46);
    ctx.lineTo(w * 0.05, h * 0.5);
    ctx.quadraticCurveTo(w * 0.32, h * 0.48, w / 2, 0);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();
  // Cabin / windshield.
  ctx.fillStyle = 'rgba(20,28,38,0.9)';
  ctx.beginPath();
  if (shape === 'formula') {
    ctx.ellipse(0.05, 0, 0.5, 0.34, 0, 0, Math.PI * 2);
  } else if (shape === 'truck') {
    ctx.rect(0.55, -0.62, 1.0, 1.24);
  } else if (shape === 'kart') {
    ctx.ellipse(-0.1, 0, 0.55, 0.5, 0, 0, Math.PI * 2);
  } else {
    ctx.ellipse(0.15, 0, 0.95, 0.62, 0, 0, Math.PI * 2);
  }
  ctx.fill();
  // Racing stripe.
  ctx.fillStyle = accent;
  ctx.fillRect(-w / 2 + 0.15, -0.14, w - 0.5, 0.28);
  // Rear wing for formula / rally spoiler.
  if (shape === 'formula' || shape === 'rally') {
    ctx.fillStyle = '#141c26';
    ctx.fillRect(-w / 2 - 0.28, -0.95, 0.3, 1.9);
    ctx.fillStyle = accent;
    ctx.fillRect(-w / 2 - 0.28, -0.95, 0.08, 1.9);
  }
  // Headlights (also the night headlight cone origin).
  ctx.fillStyle = '#fff8c9';
  ctx.beginPath();
  ctx.arc(w / 2 - 0.08, -h * 0.28, 0.14, 0, Math.PI * 2);
  ctx.arc(w / 2 - 0.08, h * 0.28, 0.14, 0, Math.PI * 2);
  ctx.fill();
  // Brake lights.
  ctx.fillStyle = '#ff2a2a';
  ctx.fillRect(-w / 2 - 0.02, -h * 0.3, 0.1, 0.22);
  ctx.fillRect(-w / 2 - 0.02, h * 0.08, 0.1, 0.22);
  ctx.restore();
}

function wheels(ctx, w, h, shape) {
  const M = PX_PER_M;
  ctx.save();
  ctx.scale(M, M);
  ctx.fillStyle = '#101418';
  const ww = shape === 'formula' ? 0.62 : 0.5;
  const wh = shape === 'formula' ? 0.42 : 0.34;
  const xs = shape === 'formula' ? [w * 0.34, -w * 0.34] : [w * 0.3, -w * 0.3];
  const ys = [-h / 2 - 0.08, h / 2 + 0.08];
  for (const x of xs) for (const y of ys) {
    ctx.beginPath();
    ctx.roundRect(x - ww / 2, y - wh / 2, ww, wh, 0.12);
    ctx.fill();
  }
  ctx.restore();
}

export function drawCar(ctx, car, def, opts = {}) {
  const M = PX_PER_M;
  ctx.save();
  ctx.translate(car.x * M, car.y * M);
  ctx.rotate(car.ang);
  const dims = { gt: [4.6, 2.0], formula: [5.0, 2.0], truck: [5.2, 2.2], kart: [3.4, 1.8], classic: [4.8, 2.0], rally: [4.6, 2.0] };
  const [w, h] = dims[def.body] || dims.gt;
  wheels(ctx, w, h, def.body);
  body(ctx, w, h, def.color, def.accent, def.body);
  // Nitro flame when burning.
  if (car.nitroActive > 0 && opts.flame !== false) {
    ctx.save();
    ctx.scale(M, M);
    const f = 0.6 + Math.random() * 0.5;
    ctx.fillStyle = 'rgba(90,200,255,0.9)';
    ctx.beginPath();
    ctx.moveTo(-w / 2 - 0.2, -0.5);
    ctx.lineTo(-w / 2 - 0.2 - 1.6 * f, 0);
    ctx.lineTo(-w / 2 - 0.2, 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(-w / 2 - 0.2, -0.25);
    ctx.lineTo(-w / 2 - 0.2 - 0.9 * f, 0);
    ctx.lineTo(-w / 2 - 0.2, 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // Player marker: small chevron above the player's car.
  if (opts.player) {
    ctx.fillStyle = '#ffd166';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -h * M * 0.5 - 26);
    ctx.lineTo(-9, -h * M * 0.5 - 40);
    ctx.lineTo(9, -h * M * 0.5 - 40);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}
