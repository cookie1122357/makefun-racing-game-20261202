// Cinder Circuit GP — ai.js
// AI driver (Qwen's model): pure pursuit of a point ahead on the centreline,
// target speed from the curvature ahead, overtaking with hysteresis, a simple
// defensive move, rubber-banding that only tunes parameters (never teleports),
// and an unstuck state machine so no car ever parks against a wall.

import { clamp, angDiff } from './random.js';
import { RACE } from './config.js';

const LAT_ACCEL = 13.7; // mu*g (1.4 * 9.81): corner speed v = sqrt(mu*g*R).
// Qwen's 900 was not a lateral acceleration in SI units and let the AI take
// every corner flat out, straight into the wall.

export class AIDriver {
  constructor(car, track, skill = 1) {
    this.car = car;
    this.track = track;
    this.skill = skill; // 0.95..1.05 inherent skill spread
    this.laneOffset = (Math.random() - 0.5) * 0.5; // preferred lateral offset (-0.25w..0.25w)
    this.overtakeSide = 0;
    this.overtakeUntil = 0;
    this.defendUntil = 0;
    this.defendSide = 0;
    this.stuckTimer = 0;
    this.reverseTimer = 0;
    this.mode = 'race'; // race | reverse | rejoin
    this.rejoinUntil = 0;
    // Progress watchdog: a car that gains < 8 m in 6 s is beached (usually
    // wedged against a wall at low speed, where the wall pushback keeps it
    // technically "on track" so the off-track reset never fires). Respawning
    // at its own s is the reliable escape hatch.
    this.watchS = 0;
    this.watchTime = 0;
    this.respawnGraceUntil = 0;
  }

  // rivals: other cars with their progress (for overtaking/defence/rubber-band).
  // leaderS: progress of the race leader. time: race clock seconds.
  drive(dt, rivals, leaderS, time) {
    const car = this.car;
    const track = this.track;
    const n = car.nearest || track.nearest(car.x, car.y, car.segHint);

    // --- progress watchdog: respawn at own s if beached ---
    const totalS = car.progress ? car.progress.totalS : 0;
    if (this.watchTime === 0) { this.watchTime = time; this.watchS = totalS; }
    if (time - this.watchTime >= 6) {
      if (totalS - this.watchS < 8 && time > this.respawnGraceUntil) {
        const p = track.pointAt(n.s);
        car.place(p.x, p.y, track.angleAt(n.s));
        if (car.progress) {
          car.progress.s = n.s;
          car.progress.lastS = n.s;
        }
        this.mode = 'race';
        this.stuckTimer = 0;
        // After 3 respawns the grace stretches to 20 s: a car that keeps
        // beaching at the same corner should not respawn-loop (review #20).
        this.respawns = (this.respawns || 0) + 1;
        this.respawnGraceUntil = time + (this.respawns > 3 ? 20 : 8);
      }
      this.watchTime = time;
      this.watchS = totalS;
    }

    // --- unstuck state machine ---
    if (this.mode === 'reverse') {
      this.reverseTimer -= dt;
      car.throttle = -0.8; car.brake = 0; car.handbrake = false;
      car.steer = -this.steerToward(car, n.s - 30);
      if (this.reverseTimer <= 0) { this.mode = 'rejoin'; this.rejoinUntil = time + 1.5; }
      return;
    }
    if (this.mode === 'rejoin') {
      // Aim at the road just ahead of the car, not far down the track: a
      // beached car must first get back ON the road, facing the right way.
      car.throttle = 0.6; car.brake = 0; car.handbrake = false;
      car.steer = clamp(this.steerToward(car, n.s + 15) * 1.4, -1, 1);
      if (time > this.rejoinUntil) this.mode = 'race';
      return;
    }
    if (car.speed < RACE.stuckSpeed) {
      this.stuckTimer += dt;
      if (this.stuckTimer > RACE.stuckTime) {
        this.mode = 'reverse'; this.reverseTimer = 0.9; this.stuckTimer = 0;
        return;
      }
    } else {
      this.stuckTimer = 0;
    }
    // Off-track too long: snap back to the nearest centreline point (+0.5 s).
    if (car.offTrackTime > RACE.offTrackResetSec) {
      const p = track.pointAt(n.s);
      car.place(p.x, p.y, track.angleAt(n.s));
      car.offTrackTime = 0;
    }

    // --- rubber band: tune A and vmax by gap to the leader (params only) ---
    const gap = leaderS - (car.progress ? car.progress.totalS : 0);
    const k = clamp(gap / 1500, -RACE.rubberBandMax, RACE.rubberBandMax);
    // Last 20% of the final lap: rubber band off, let the race be decided.
    const finalStretch = car.progress && car.progress.lap >= track.laps &&
      n.s > track.length * 0.8;
    const rb = finalStretch ? 0 : k;

    // --- lookahead target on the racing line ---
    const L = clamp(0.35 * car.speed, 60, 220);
    const aheadS = n.s + L;
    // Curvature ahead sets the target speed.
    let kappa = 0;
    for (let d = 20; d <= 120; d += 20) {
      kappa = Math.max(kappa, Math.abs(track.pointAt(n.s + d).curvature));
    }
    const vTarget = Math.sqrt(LAT_ACCEL / Math.max(kappa, 0.001)) * this.skill * (1 + rb);
    // Lane: preferred offset, plus overtaking / defence adjustments.
    let lane = this.laneOffset * n.halfWidth;
    const ahead = this.carAhead(rivals, n.s);
    if (ahead && ahead.gap < 90 && time > this.overtakeUntil) {
      // Pick the side with more room; hold it 1.2 s (hysteresis, no flicker).
      const side = ahead.side >= 0 ? -1 : 1;
      this.overtakeSide = side;
      this.overtakeUntil = time + 1.2;
    }
    if (time < this.overtakeUntil) lane = this.overtakeSide * n.halfWidth * 0.6;
    const behind = this.carBehind(rivals, n.s);
    if (behind && behind.gap < 70 && time > this.defendUntil) {
      this.defendSide = behind.side;
      this.defendUntil = time + 2.0; // one defensive move per 2 s
    }
    if (time < this.defendUntil) lane += this.defendSide * 0.3 * n.halfWidth;

    const tp = track.pointAt(aheadS);
    const nx = Math.cos(tp.ang + Math.PI / 2), ny = Math.sin(tp.ang + Math.PI / 2);
    const tx = tp.x + nx * clamp(lane, -n.halfWidth * 0.8, n.halfWidth * 0.8);
    const ty = tp.y + ny * clamp(lane, -n.halfWidth * 0.8, n.halfWidth * 0.8);
    const wantAng = Math.atan2(ty - car.y, tx - car.x);
    const err = angDiff(wantAng, car.ang);
    // PD steering: proportional on angle error, damped by yaw rate.
    const steer = clamp(err * 1.6 - car.omega * 0.25, -1, 1);
    car.steer = steer;

    // --- throttle / brake by target speed ---
    const vmax = car.def.topSpeed * (1 + rb) * this.skill;
    if (car.speed > Math.min(vTarget, vmax) * 1.05) {
      car.throttle = 0; car.brake = 0.9;
    } else {
      car.throttle = 1; car.brake = 0;
    }
    // Handbrake into hairpins when the target speed is very low.
    car.handbrake = vTarget < 14 && Math.abs(err) > 0.5 && car.speed > 18;
    // Use nitro on long straights when the meter is full.
    if (car.nitro >= 0.99 && kappa < 0.0004 && car.speed > 25) car.useNitro();
  }

  steerToward(car, s) {
    const p = this.track.pointAt(s);
    const want = Math.atan2(p.y - car.y, p.x - car.x);
    return clamp(angDiff(want, car.ang) * 1.6, -1, 1);
  }

  carAhead(rivals, s) {
    let best = null;
    for (const r of rivals) {
      if (!r.progress) continue;
      const ds = r.progress.totalS - (this.car.progress ? this.car.progress.totalS : 0);
      if (ds > 0 && ds < 120 && (!best || ds < best.gap)) {
        best = { gap: ds, side: Math.sign((r.car.nearest?.side ?? 1)) };
      }
    }
    return best;
  }

  carBehind(rivals, s) {
    let best = null;
    for (const r of rivals) {
      if (!r.progress) continue;
      const ds = (this.car.progress ? this.car.progress.totalS : 0) - r.progress.totalS;
      if (ds > 0 && ds < 120 && (!best || ds < best.gap)) {
        best = { gap: ds, side: Math.sign((r.car.nearest?.side ?? 1)) };
      }
    }
    return best;
  }
}
