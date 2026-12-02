// Cinder Circuit GP — game.js
// Race orchestration: menus, countdown, racing, results; championship over
// 3 tracks; car-to-car collisions; boost pads; lap timing; positions by
// lap*L + s; finish handling (leaders finish, the rest keep racing).

import { Track, Progress } from './track.js';
import { Car } from './physics.js';
import { AIDriver } from './ai.js';
import { CARS, TRACKS, FIELD_SIZE, POINTS_TABLE, RACE, WEATHER, NITRO } from './config.js';
import { mulberry32, clamp } from './random.js';

export class Game {
  constructor() {
    this.screen = 'title'; // title | cars | tracks | help | settings | race | results | pause
    this.menuSel = 0;
    this.carSel = 0;
    this.trackSel = 0;
    this.mode = 'champ'; // champ | quick
    this.champIndex = 0;
    this.standings = []; // {name, points, isPlayer}
    this.time = 0;
    this.raceTime = 0;
    this.countdown = 0;
    this.message = '';
    this.messageUntil = 0;
    this.entries = [];
    this.track = null;
    this.weather = WEATHER.dusk;
    this.pads = [];
    this.bestLap = 0;
    this.lastLap = 0;
    this.lapStart = 0;
    this.results = null;
    this.finishedCount = 0;
    this.settings = { muted: false, volume: 0.5, quality: 'high' };
    this.onRaceEvent = null; // (type, data) — audio hooks
  }

  // ---- setup ----
  newChampionship(carId) {
    this.mode = 'champ';
    this.champIndex = 0;
    this.standings = CARS.slice(0, FIELD_SIZE).map((c, i) => ({
      name: c.name, points: 0, isPlayer: c.id === carId,
    }));
    this.startRace(TRACKS[0], carId);
  }

  newQuickRace(trackDef, carId) {
    this.mode = 'quick';
    this.standings = null;
    this.startRace(trackDef, carId);
  }

  startRace(trackDef, carId) {
    this.track = new Track(trackDef);
    this.weather = WEATHER[trackDef.weather];
    this.raceTime = 0;
    this.countdown = RACE.countdownSec;
    this.message = '';
    this.finishedCount = 0;
    this.lapStart = 0;
    this.bestLap = 0;
    this.lastLap = 0;
    // Boost pads on the straights: 3 per track, spaced along the loop.
    this.pads = [0.12, 0.45, 0.78].map((f) => ({ s: f * this.track.length, hit: new Set() }));
    // Field: player car + 7 AI, shuffled grid (player starts 6th for drama).
    const rng = mulberry32(trackDef.seed * 7 + 13);
    const carIds = CARS.map((c) => c.id);
    // Rotate so the player's car is in the field; rivals fill the rest.
    const grid = [];
    const playerDef = CARS.find((c) => c.id === carId) || CARS[0];
    const rivals = CARS.filter((c) => c.id !== carId);
    // Shuffle rivals, take 7, then insert the player at slot 5 (6th).
    for (let i = rivals.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [rivals[i], rivals[j]] = [rivals[j], rivals[i]];
    }
    const field = rivals.slice(0, FIELD_SIZE - 1);
    field.splice(5, 0, playerDef);
    this.entries = field.map((def, i) => {
      const car = new Car(def, this.track);
      const pose = this.track.gridPose(i);
      car.place(pose.x, pose.y, pose.ang);
      const isPlayer = def.id === carId;
      const entry = {
        def, car, isPlayer,
        progress: new Progress(this.track),
        driver: isPlayer ? null : new AIDriver(car, this.track, 0.95 + rng() * 0.1),
        finished: false, finishTime: 0, place: 0,
      };
      entry.progress.reset(this.track.length - 14 - Math.floor(i / 2) * 9);
      car.progress = entry.progress;
      return entry;
    });
    this.screen = 'race';
    this.emit('race-start');
  }

  // ---- per-frame update (dt in seconds, already clamped by the loop) ----
  update(dt, input) {
    this.time += dt;
    if (this.screen !== 'race') return;
    if (this.countdown > 0) {
      const prev = Math.ceil(this.countdown);
      this.countdown -= dt;
      const now = Math.ceil(this.countdown);
      if (now !== prev && now > 0) this.emit('beep', { final: false });
      if (this.countdown <= 0) {
        this.countdown = 0;
        this.emit('beep', { final: true });
        this.showMessage('GO!', 1.0);
      }
      return; // cars hold still during the lights
    }
    this.raceTime += dt;
    const locked = this.raceTime < 0.05;
    // Player input (skipped in shot fast-forward: the AI drives instead).
    const p = this.entries.find((e) => e.isPlayer);
    if (p && !p.finished && this.humanControl !== false) {
      const c = p.car;
      c.throttle = input.up ? 1 : input.down ? -0.7 : 0;
      c.brake = input.down ? 1 : 0;
      c.steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
      c.handbrake = input.handbrake;
      if (input.nitro) c.useNitro();
    }
    // AI input.
    const leaderS = Math.max(...this.entries.map((e) => e.progress.totalS));
    for (const e of this.entries) {
      if (e.isPlayer || e.finished) continue;
      const rivals = this.entries.filter((o) => o !== e).map((o) => ({ car: o.car, progress: o.progress }));
      e.driver.drive(dt, rivals, leaderS, this.raceTime);
    }
    // Fixed-step physics (accumulator lives in main.js; here dt is one step).
    for (const e of this.entries) {
      if (e.finished) continue;
      e.car.step(dt, this.weather);
      const n = e.car.nearest;
      const fwd = e.car.forwardAlongTrack();
      const ev = e.progress.update(n ? n.s : 0, fwd, this.raceTime);
      if (ev === 'lap') {
        const lapTime = this.raceTime - this.lapStart;
        this.lapStart = this.raceTime;
        if (e.isPlayer) {
          this.lastLap = lapTime;
          if (!this.bestLap || lapTime < this.bestLap) this.bestLap = lapTime;
          this.showMessage(`LAP ${e.progress.lap}`, 1.2);
          this.emit('lap', { lap: e.progress.lap });
        }
      } else if (ev === 'finish') {
        e.finished = true;
        e.finishTime = this.raceTime;
        this.finishedCount++;
        if (e.isPlayer) {
          this.showMessage('FINISH!', 2.0);
          this.emit('finish', {});
        }
      }
      // Boost pads.
      for (const pad of this.pads) {
        const ds = Math.abs(((n ? n.s : 0) - pad.s + this.track.length / 2) % this.track.length - this.track.length / 2);
        if (ds < 6 && !pad.hit.has(e)) {
          pad.hit.add(e);
          if (e.car.hitPad()) {
            if (e.isPlayer) this.emit('boost', {});
          }
          setTimeout(() => pad.hit.delete(e), 1500);
        }
      }
      // Skid smoke + marks while drifting.
      if (e.car.drifting && e.car.speed > 10) {
        this.emit('drift-fx', { entry: e });
      }
    }
    // Car-to-car collisions: soft circle push, both lose a little speed.
    for (let i = 0; i < this.entries.length; i++) {
      for (let j = i + 1; j < this.entries.length; j++) {
        const a = this.entries[i].car, b = this.entries[j].car;
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const minD = 2.3; // metres between centres
        if (d > 0.001 && d < minD) {
          const nx = dx / d, ny = dy / d;
          const push = (minD - d) / 2;
          a.x -= nx * push; a.y -= ny * push;
          b.x += nx * push; b.y += ny * push;
          const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rel < 0) {
            const imp = -rel * 0.4;
            a.vx -= nx * imp; a.vy -= ny * imp;
            b.vx += nx * imp; b.vy += ny * imp;
            if (Math.abs(rel) > 4) this.emit('thud', { strength: Math.min(1, Math.abs(rel) / 12) });
          }
        }
      }
    }
    // Positions by progress (lap*L + s).
    const order = [...this.entries].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress.totalS - a.progress.totalS;
    });
    order.forEach((e, i) => { e.place = i + 1; });
    this.playerPos = p ? p.place : 1;
    // Race over: player finished and everyone else finished or estimated.
    // Backmarkers get a full minute after the winner before places are estimated.
    if (p.finished) {
      const done = this.entries.filter((e) => e.finished).length;
      if (done >= this.entries.length || this.raceTime - p.finishTime > 60) {
        this.endRace(order);
      }
    }
    if (this.messageUntil && this.time > this.messageUntil) this.message = '';
  }

  endRace(order) {
    // Unfinished cars keep their running order; DNF only if they never moved.
    const fastestFinish = Math.min(...this.entries.filter((e) => e.finished).map((e) => e.finishTime));
    const results = order.map((e, i) => ({
      name: e.def.name,
      isPlayer: e.isPlayer,
      time: e.finished
        ? this.fmtTime(e.finishTime)
        : `+${(this.raceTime - fastestFinish).toFixed(1)}s`,
      points: POINTS_TABLE[i] ?? 0,
    }));
    if (this.mode === 'champ' && this.standings) {
      for (const r of results) {
        const row = this.standings.find((s) => s.name === r.name);
        if (row) row.points += r.points;
      }
      this.standings.sort((a, b) => b.points - a.points);
    }
    const playerPlace = results.findIndex((r) => r.isPlayer) + 1;
    this.results = {
      title: playerPlace === 1 ? 'YOU WIN!' : playerPlace <= 3 ? 'PODIUM!' : 'RACE OVER',
      subtitle: `${this.track.name} · ${this.mode === 'champ' ? `Race ${this.champIndex + 1} of 3` : 'Quick race'}`,
      order: results,
    };
    this.screen = 'results';
    this.emit('fanfare', { won: playerPlace === 1 });
  }

  nextAfterResults() {
    if (this.mode === 'champ' && this.champIndex < 2) {
      this.champIndex++;
      const carId = this.entries.find((e) => e.isPlayer).def.id;
      this.startRace(TRACKS[this.champIndex], carId);
    } else {
      this.screen = 'title';
      this.menuSel = 0;
    }
  }

  showMessage(text, dur) {
    this.message = text;
    this.messageUntil = this.time + dur;
  }

  fmtTime(t) {
    const m = Math.floor(t / 60);
    const s = t - m * 60;
    return `${m}:${s.toFixed(3).padStart(6, '0')}`;
  }

  emit(type, data = {}) {
    if (this.onRaceEvent) this.onRaceEvent(type, data);
  }
}
