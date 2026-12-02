// Cinder Circuit GP — hud.js
// All interface: race HUD (lap, speed, position, minimap, nitro, timer),
// countdown lights, menus (title / car / track select), results + championship
// standings, pause and settings. Drawn on the same canvas as the game.

import { PX_PER_M } from './config.js';

function panel(ctx, x, y, w, h, alpha = 0.72) {
  ctx.fillStyle = `rgba(10,14,20,${alpha})`;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

export class Hud {
  drawRace(ctx, w, h, state) {
    const p = state.playerEntry;
    const car = p.car;
    const prog = p.progress;
    ctx.textBaseline = 'alphabetic';

    // Top-left: LAP + position (big, readable at a glance).
    panel(ctx, 16, 14, 210, 86);
    ctx.fillStyle = '#fff';
    ctx.font = '700 30px system-ui, sans-serif';
    ctx.fillText(`LAP ${Math.min(prog.lap, state.track.laps)}/${state.track.laps}`, 30, 48);
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.fillStyle = '#ffd166';
    ctx.fillText(`${this.ordinal(state.playerPos)}  /  ${state.entries.length}`, 30, 78);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText(state.track.name, 30, 96 - 4);

    // Top-right: race timer + best lap.
    panel(ctx, w - 226, 14, 210, 86);
    ctx.fillStyle = '#fff';
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.fillText(this.fmtTime(state.raceTime), w - 206, 46);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText(`Best lap ${state.bestLap ? this.fmtTime(state.bestLap) : '--:--.---'}`, w - 206, 70);
    ctx.fillText(`Last lap ${state.lastLap ? this.fmtTime(state.lastLap) : '--:--.---'}`, w - 206, 90 - 4);

    // Bottom-right: speedometer.
    panel(ctx, w - 226, h - 116, 210, 100);
    const kmh = Math.round(car.speed * 3.6);
    ctx.fillStyle = '#fff';
    ctx.font = '700 46px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${kmh}`, w - 56, h - 52);
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText('km/h', w - 30, h - 52);
    ctx.textAlign = 'left';
    // Speed bar.
    const frac = Math.min(1, car.speed / car.def.topSpeed);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(w - 206, h - 40, 170, 8);
    ctx.fillStyle = frac > 0.85 ? '#e63946' : '#06d6a0';
    ctx.fillRect(w - 206, h - 40, 170 * frac, 8);

    // Bottom-left: nitro meter + drift tier.
    panel(ctx, 16, h - 116, 210, 100);
    ctx.fillStyle = '#fff';
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillText('NITRO', 30, h - 86);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(30, h - 76, 182, 12);
    const grad = ctx.createLinearGradient(30, 0, 212, 0);
    grad.addColorStop(0, '#00e5ff');
    grad.addColorStop(1, '#4361ee');
    ctx.fillStyle = grad;
    ctx.fillRect(30, h - 76, 182 * car.nitro, 12);
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = car.nitro >= 0.99 ? '#00e5ff' : 'rgba(255,255,255,0.6)';
    ctx.fillText(car.nitro >= 0.99 ? 'READY — press SHIFT!' : 'Drift to charge', 30, h - 48);
    if (car.drifting) {
      ctx.fillStyle = '#ffd166';
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.fillText(`DRIFT ${car.driftTime.toFixed(1)}s`, 30, h - 28);
    }

    // Minimap: track outline + 8 dots (player gold, rivals white).
    this.drawMinimap(ctx, w, h, state);

    // Centre messages (countdown, lap flash, finish).
    if (state.countdown > 0) {
      const n = Math.ceil(state.countdown);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(0, 0, w, h);
      // Start lights: 3 red circles, then green GO.
      for (let i = 0; i < 3; i++) {
        const lit = i < 3 - n + 1 || state.countdown <= 0.05;
        ctx.fillStyle = lit ? '#ff2a2a' : 'rgba(255,255,255,0.25)';
        ctx.beginPath();
        ctx.arc(w / 2 - 70 + i * 70, h / 2 - 40, 26, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#fff';
      ctx.font = '700 64px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(n > 0 ? `${n}` : 'GO!', w / 2, h / 2 + 70);
      ctx.textAlign = 'left';
    }
    if (state.message) {
      ctx.fillStyle = '#fff';
      ctx.font = '700 40px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = 12;
      ctx.fillText(state.message, w / 2, 150);
      ctx.shadowBlur = 0;
      ctx.textAlign = 'left';
    }
    // Off-track warning.
    if (car.offTrack) {
      ctx.fillStyle = '#ffb703';
      ctx.font = '700 18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('OFF TRACK — get back on the road!', w / 2, h - 140);
      ctx.textAlign = 'left';
    }
  }

  drawMinimap(ctx, w, h, state) {
    const S = state.track.samples;
    const mw = 190, mh = 120;
    const mx = w - mw - 16, my = h - mh - 132;
    panel(ctx, mx - 8, my - 8, mw + 16, mh + 16, 0.6);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of S) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    const sc = Math.min(mw / (maxX - minX), mh / (maxY - minY)) * 0.92;
    const ox = mx + mw / 2 - ((minX + maxX) / 2) * sc;
    const oy = my + mh / 2 - ((minY + maxY) / 2) * sc;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    S.forEach((p, i) => {
      const x = p.x * sc + ox, y = p.y * sc + oy;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
    for (const e of state.entries) {
      const x = e.car.x * sc + ox, y = e.car.y * sc + oy;
      ctx.fillStyle = e.isPlayer ? '#ffd166' : '#ff5964';
      ctx.beginPath();
      ctx.arc(x, y, e.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (e.isPlayer) {
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  ordinal(n) {
    return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
  }

  fmtTime(t) {
    const m = Math.floor(t / 60);
    const s = t - m * 60;
    return `${m}:${s.toFixed(3).padStart(6, '0')}`;
  }
}

// ---- menus: plain canvas screens, mouse + keyboard ----
export function drawMenu(ctx, w, h, screen, sel, data) {
  ctx.fillStyle = '#0d1526';
  ctx.fillRect(0, 0, w, h);
  // Subtle animated background: a track outline drifting.
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 26;
  ctx.beginPath();
  const t = performance.now() / 9000;
  for (let i = 0; i <= 60; i++) {
    const a = (i / 60) * Math.PI * 2 + t;
    const x = w / 2 + Math.cos(a) * (w * 0.36) + Math.sin(a * 3) * 30;
    const y = h / 2 + Math.sin(a) * (h * 0.30) + Math.cos(a * 2) * 20;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = '900 64px system-ui, sans-serif';
  ctx.fillText('CINDER CIRCUIT GP', w / 2, 110);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('8 cars · 3 laps · 3 tracks · one champion', w / 2, 146);

  if (screen === 'title') {
    const items = ['CHAMPIONSHIP (3 races)', 'QUICK RACE', 'HOW TO PLAY', 'SETTINGS'];
    items.forEach((it, i) => {
      const y = 250 + i * 62;
      ctx.font = '700 30px system-ui, sans-serif';
      ctx.fillStyle = sel === i ? '#ffd166' : '#fff';
      if (sel === i) {
        ctx.fillStyle = 'rgba(255,209,102,0.14)';
        ctx.beginPath();
        ctx.roundRect(w / 2 - 260, y - 34, 520, 48, 10);
        ctx.fill();
        ctx.fillStyle = '#ffd166';
      }
      ctx.fillText(it, w / 2, y);
    });
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText('Arrows / WASD to drive · SPACE handbrake · SHIFT nitro · P pause · M mute', w / 2, 560);
    ctx.fillText('A complete original arcade racer — no assets, all code and sound synthesized.', w / 2, 586);
  } else if (screen === 'cars') {
    ctx.font = '700 26px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('PICK YOUR CAR', w / 2, 200);
    data.cars.forEach((c, i) => {
      const y = 250 + i * 58;
      ctx.font = '700 24px system-ui, sans-serif';
      ctx.fillStyle = sel === i ? '#ffd166' : '#fff';
      if (sel === i) {
        ctx.fillStyle = 'rgba(255,209,102,0.14)';
        ctx.beginPath();
        ctx.roundRect(w / 2 - 330, y - 30, 660, 46, 10);
        ctx.fill();
        ctx.fillStyle = '#ffd166';
      }
      ctx.fillText(`${c.name}  —  ${c.blurb}`, w / 2, y);
    });
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText('ENTER to confirm · ESC back', w / 2, 620);
  } else if (screen === 'tracks') {
    ctx.font = '700 26px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('PICK A TRACK', w / 2, 200);
    data.tracks.forEach((tr, i) => {
      const y = 250 + i * 72;
      ctx.font = '700 26px system-ui, sans-serif';
      ctx.fillStyle = sel === i ? '#ffd166' : '#fff';
      if (sel === i) {
        ctx.fillStyle = 'rgba(255,209,102,0.14)';
        ctx.beginPath();
        ctx.roundRect(w / 2 - 330, y - 32, 660, 56, 10);
        ctx.fill();
        ctx.fillStyle = '#ffd166';
      }
      ctx.fillText(`${tr.name} — ${tr.sub}`, w / 2, y);
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillText(tr.blurb, w / 2, y + 24);
      ctx.font = '700 26px system-ui, sans-serif';
    });
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText('ENTER to race · ESC back', w / 2, 620);
  } else if (screen === 'help') {
    ctx.font = '700 26px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('HOW TO PLAY', w / 2, 200);
    const lines = [
      'Drive: ↑ / W accelerate · ↓ / S brake & reverse · ← → steer',
      'SPACE: handbrake drift — drifting charges your NITRO meter',
      'SHIFT: fire nitro when the meter is full (blue bar, bottom left)',
      'Glowing chevrons on the road are boost pads — free speed, 1.5 s cooldown',
      'Off the road you lose grip and top speed; walls bounce you back',
      '3 laps, 8 cars, points 10-8-6-5-4-3-2-1. Win the championship over 3 tracks.',
      'Brake EARLY for corners — the racing line is the fast line.',
    ];
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    lines.forEach((l, i) => ctx.fillText(l, w / 2, 260 + i * 42));
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText('ESC back', w / 2, 620);
  } else if (screen === 'settings') {
    ctx.font = '700 26px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('SETTINGS', w / 2, 200);
    const items = [
      `SOUND: ${data.muted ? 'OFF (M)' : 'ON (M)'}`,
      `VOLUME: ${Math.round(data.volume * 100)}%  ( - / + )`,
      `QUALITY: ${data.quality}  (Q toggles)`,
    ];
    items.forEach((it, i) => {
      const y = 280 + i * 56;
      ctx.font = '700 24px system-ui, sans-serif';
      ctx.fillStyle = sel === i ? '#ffd166' : '#fff';
      ctx.fillText(it, w / 2, y);
    });
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText('ESC back', w / 2, 620);
  }
  ctx.textAlign = 'left';
}

export function drawResults(ctx, w, h, results, championship) {
  ctx.fillStyle = 'rgba(6,10,18,0.88)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = '900 52px system-ui, sans-serif';
  ctx.fillText(results.title, w / 2, 96);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText(results.subtitle, w / 2, 132);
  // Two columns: race order left, championship right (8 rows each fit).
  const lx = w / 2 - 300, rx = w / 2 + 300;
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillStyle = '#fff';
  ctx.fillText('RACE RESULT', lx, 180);
  ctx.font = '20px system-ui, sans-serif';
  results.order.forEach((row, i) => {
    const y = 214 + i * 40;
    ctx.fillStyle = row.isPlayer ? '#ffd166' : 'rgba(255,255,255,0.9)';
    ctx.fillText(`${i + 1}.  ${row.name}   ${row.time}   +${row.points}`, lx, y);
  });
  if (championship) {
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('CHAMPIONSHIP', rx, 180);
    ctx.font = '20px system-ui, sans-serif';
    championship.forEach((row, i) => {
      const y = 214 + i * 40;
      ctx.fillStyle = row.isPlayer ? '#ffd166' : 'rgba(255,255,255,0.85)';
      ctx.fillText(`${i + 1}.  ${row.name}   ${row.points} pts`, rx, y);
    });
  }
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillText('ENTER: next race / menu · R: restart race', w / 2, h - 48);
  ctx.textAlign = 'left';
}

export function drawPause(ctx, w, h) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = '900 52px system-ui, sans-serif';
  ctx.fillText('PAUSED', w / 2, h / 2 - 20);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText('P resume · R restart · ESC quit to menu', w / 2, h / 2 + 30);
  ctx.textAlign = 'left';
}
