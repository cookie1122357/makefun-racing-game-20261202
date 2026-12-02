// Cinder Circuit GP — main.js
// Bootstrap: canvas, fixed-step loop (1/120 s physics, render interpolation
// via the latest state), menu navigation, audio unlock, screenshot-shot mode
// (?shot=cover|grid|drift|finish&seed=N renders one staged frame and stops).

import { Game } from './game.js';
import { Camera, Renderer } from './render.js';
import { Hud, drawMenu, drawResults, drawPause } from './hud.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { Particles } from './particles.js';
import { WeatherFx } from './weather.js';
import { Records } from './records.js';
import { CARS, TRACKS, FIXED_DT, MAX_DT_CLAMP, VIEW } from './config.js';
import { runShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = VIEW.width, H = VIEW.height;
canvas.width = W;
canvas.height = H;

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const shotSeed = parseInt(params.get('seed') || '1', 10);

const game = new Game();
const input = new Input();
const audio = new AudioEngine();
const particles = new Particles();
const hud = new Hud();
const records = new Records();
const cam = new Camera(W, H);
let renderer = null;
let weatherFx = null;
let skidReady = false;

game.settings.muted = false;
audio.setVolume(game.settings.volume);

// Race events -> audio + particles.
game.onRaceEvent = (type, data) => {
  if (type === 'beep') audio.countdown(data.final);
  else if (type === 'thud') { audio.thud(data.strength); cam.shake = Math.max(cam.shake, 0.6); }
  else if (type === 'boost') audio.whoosh();
  else if (type === 'finish') audio.fanfare();
  else if (type === 'lap') audio.beep(660, 0.12, 'triangle', 0.2);
  else if (type === 'drift-fx') {
    const e = data.entry;
    const bx = e.car.x - Math.cos(e.car.ang) * 2.1;
    const by = e.car.y - Math.sin(e.car.ang) * 2.1;
    particles.addSkid(bx, by, e.car.ang, 0.9);
    if (Math.random() < 0.5) particles.addSmoke(bx, by, 1);
  }
};

// ---- menus ----
function menuAction() {
  audio.unlock();
  if (game.screen === 'title') {
    if (game.menuSel === 0) { game.lastMenuWasQuick = false; game.screen = 'cars'; game.menuSel = 0; game._returnTo = 'title'; }
    else if (game.menuSel === 1) { game.lastMenuWasQuick = true; game.screen = 'tracks'; game.menuSel = 0; game._returnTo = 'title'; }
    else if (game.menuSel === 2) { game.screen = 'help'; }
    else if (game.menuSel === 3) { game.screen = 'settings'; game.menuSel = 0; }
  } else if (game.screen === 'cars') {
    game.carSel = game.menuSel;
    game.screen = 'tracks';
    game.menuSel = 0;
  } else if (game.screen === 'tracks') {
    game.trackSel = game.menuSel;
    const carId = CARS[game.carSel].id;
    if (game.lastMenuWasQuick) game.newQuickRace(TRACKS[game.trackSel], carId);
    else game.newChampionship(carId);
    startRaceRender();
  } else if (game.screen === 'results') {
    game.nextAfterResults();
  }
}

input.onKey = (code) => {
  audio.unlock();
  const up = code === 'ArrowUp' || code === 'KeyW';
  const down = code === 'ArrowDown' || code === 'KeyS';
  const enter = code === 'Enter' || code === 'Space';
  const esc = code === 'Escape';
  if (game.screen === 'title' || game.screen === 'cars' || game.screen === 'tracks' || game.screen === 'help' || game.screen === 'settings') {
    const count = game.screen === 'title' ? 4 : game.screen === 'cars' ? CARS.length : game.screen === 'tracks' ? TRACKS.length : game.screen === 'settings' ? 3 : 1;
    if (up) game.menuSel = (game.menuSel - 1 + count) % count;
    if (down) game.menuSel = (game.menuSel + 1) % count;
    if (enter && game.screen !== 'help') menuAction();
    if (esc) {
      if (game.screen === 'cars' || game.screen === 'help' || game.screen === 'settings') { game.screen = 'title'; game.menuSel = 0; }
      else if (game.screen === 'tracks') { game.screen = 'cars'; game.menuSel = game.carSel; }
    }
    if (game.screen === 'settings') {
      if (code === 'KeyM') { game.settings.muted = !game.settings.muted; audio.setMuted(game.settings.muted); }
      if (code === 'Minus' || code === 'Equal') {
        game.settings.volume = Math.max(0, Math.min(1, game.settings.volume + (code === 'Equal' ? 0.1 : -0.1)));
        audio.setVolume(game.settings.volume);
      }
      if (code === 'KeyQ') game.settings.quality = game.settings.quality === 'high' ? 'low' : 'high';
    }
    return;
  }
  if (game.screen === 'race') {
    if (code === 'KeyP' || esc) game.screen = 'pause';
    if (code === 'KeyM') { game.settings.muted = !game.settings.muted; audio.setMuted(game.settings.muted); }
    if (code === 'KeyR') {
      const carId = game.entries.find((e) => e.isPlayer).def.id;
      game.startRace(game.track.def, carId);
      startRaceRender();
    }
    return;
  }
  if (game.screen === 'pause') {
    if (code === 'KeyP' || esc) game.screen = 'race';
    if (code === 'KeyR') {
      const carId = game.entries.find((e) => e.isPlayer).def.id;
      game.startRace(game.track.def, carId);
      startRaceRender();
    }
    return;
  }
  if (game.screen === 'results' && enter) game.nextAfterResults();
};

// Title menu: item 0 = championship, item 1 = quick race. The wrapper is gone:
// menuAction itself sets lastMenuWasQuick on the title screen (see above).

function startRaceRender() {
  renderer = new Renderer(game.track);
  weatherFx = new WeatherFx(game.weather);
  // Skid canvas covers the whole track bounding box.
  const S = game.track.samples;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of S) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const pad = 60;
  particles.initSkid((maxX - minX + pad * 2) * 8, (maxY - minY + pad * 2) * 8, (minX - pad) * 8, (minY - pad) * 8);
  skidReady = true;
  const player = game.entries.find((e) => e.isPlayer);
  if (player) cam.snap(player.car.x, player.car.y);
  game.bestLap = records.bestLap(game.track.def.id) || 0;
}

// ---- shot mode: one staged frame, then stop (headless screenshot) ----
let shotDone = false;
if (shotName) {
  runShot(game, shotName, shotSeed);
  if (game.screen === 'race' || game.screen === 'results') {
    startRaceRender();
    // A few settle frames so smoke/skids exist before the capture.
    for (let i = 0; i < 5; i++) particles.update(1 / 60);
  }
  renderFrame(0);
  window.__shotReady = true;
  shotDone = true;
}

// ---- main loop ----
let last = performance.now();
let acc = 0;

function frame(now) {
  if (shotDone) return;
  requestAnimationFrame(frame);
  let dt = Math.min((now - last) / 1000, MAX_DT_CLAMP);
  last = now;
  if (game.screen === 'pause') { renderFrame(dt); return; }
  acc += dt;
  let steps = 0;
  while (acc >= FIXED_DT && steps < 12) {
    const inp = {
      up: input.up, down: input.down, left: input.left, right: input.right,
      handbrake: input.handbrake, nitro: input.consumeNitro(),
    };
    game.update(FIXED_DT, inp);
    acc -= FIXED_DT;
    steps++;
  }
  if (steps >= 12) acc = 0; // drop backlog rather than spiral
  // Audio follows the player.
  const player = game.entries.find((e) => e.isPlayer);
  if (player && game.screen === 'race') {
    audio.update(player.car.speed, player.car.def.topSpeed, player.car.drifting, player.car.slipAngle);
  }
  particles.update(dt);
  if (game.weather && game.weather.rain) particles.updateRain(dt, W, H, game.weather.rain);
  renderFrame(dt);
}

function renderFrame(dt) {
  if (game.screen === 'title' || game.screen === 'cars' || game.screen === 'tracks' || game.screen === 'help' || game.screen === 'settings') {
    const data = { cars: CARS, tracks: TRACKS, muted: game.settings.muted, volume: game.settings.volume, quality: game.settings.quality };
    drawMenu(ctx, W, H, game.screen, game.menuSel, data);
    return;
  }
  if (game.screen === 'results' && game.results) {
    // Draw the track behind the results for context.
    if (renderer) drawWorld();
    drawResults(ctx, W, H, game.results, game.mode === 'champ' ? game.standings : null);
    return;
  }
  if (game.screen === 'pause') {
    if (renderer) drawWorld();
    drawPause(ctx, W, H);
    return;
  }
  if (game.screen === 'race' && renderer) {
    drawWorld();
    return;
  }
  // Fallback: title.
  drawMenu(ctx, W, H, 'title', 0, { cars: CARS, tracks: TRACKS, muted: false, volume: 0.5, quality: 'high' });
}

function drawWorld() {
  const player = game.entries.find((e) => e.isPlayer);
  if (player && game.screen === 'race') {
    cam.follow(player.car, 1 / 60, player.car.nitroActive > 0);
  }
  // World state for the renderer.
  const state = {
    track: game.track,
    entries: game.entries,
    pads: game.pads,
    particles,
    time: game.time,
    countdown: game.countdown,
    message: game.message,
    raceTime: game.raceTime,
    bestLap: game.bestLap,
    lastLap: game.lastLap,
    playerEntry: player,
    playerPos: game.playerPos || 1,
  };
  renderer.draw(ctx, cam, state);
  particles.drawWorld(ctx, cam);
  if (weatherFx) {
    weatherFx.drawLight(ctx, W, H, cam, game.entries.map((e) => e.car), player ? player.car : null);
    weatherFx.drawWetSheen(ctx, W, H, game.time);
  }
  if (game.screen === 'race') {
    hud.drawRace(ctx, W, H, state);
  }
  if (game.weather && game.weather.rain) particles.drawRain(ctx, W, H);
  const speed01 = player ? Math.min(1, player.car.speed / player.car.def.topSpeed) : 0;
  particles.drawSpeedLines(ctx, W, H, speed01);
}

if (!shotDone) requestAnimationFrame(frame);

// Surface errors visibly (helps headless debugging).
window.addEventListener('error', (e) => {
  document.title = `ERROR: ${e.message}`;
  const div = document.createElement('div');
  div.style.cssText = 'position:fixed;left:0;top:0;background:#f00;color:#fff;padding:8px;z-index:99;font:14px monospace';
  div.textContent = `ERROR: ${e.message} @ ${e.filename}:${e.lineno}`;
  document.body.appendChild(div);
});
