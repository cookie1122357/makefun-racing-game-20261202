// Cinder Circuit GP — physics.js
// Car simulation in SI units, fixed 1/120 s steps (Qwen's model):
// longitudinal drive/brake/drag, lateral grip with drift, friction circle,
// wall pushback, off-track penalties, nitro and boost pads.

import { clamp } from './random.js';
import { PHYS, NITRO } from './config.js';

export class Car {
  constructor(def, track) {
    this.def = def;
    this.track = track;
    // Pose + velocity (world space).
    this.x = 0; this.y = 0; this.ang = 0;
    this.vx = 0; this.vy = 0;
    this.omega = 0;
    // Inputs (set by player or AI each step): -1..1.
    this.throttle = 0; this.brake = 0; this.steer = 0; this.handbrake = false;
    // State.
    this.speed = 0; // |v| m/s
    this.vLong = 0; this.vLat = 0; // along / across the car
    this.slipAngle = 0;
    this.drifting = false;
    this.driftTime = 0;
    this.nitro = 0; // 0..1 meter
    this.nitroActive = 0; // seconds remaining of a nitro burn
    this.miniBoost = 0; // seconds remaining of drift-tier boost
    this.padCooldown = 0;
    this.offTrack = false;
    this.offTrackTime = 0;
    this.crashed = 0; // seconds of crash slowdown left
    this.nearest = null; // cached track lookup
    this.segHint = 0;
    this.lapFlash = 0;
  }

  place(x, y, ang) {
    this.x = x; this.y = y; this.ang = ang;
    this.vx = 0; this.vy = 0; this.omega = 0;
    this.nearest = this.track.nearest(x, y, 0);
    this.segHint = this.nearest.index;
  }

  step(dt, weather) {
    const d = this.def;
    const wet = weather.wet ? 1 : 0;
    const gripMul = (weather.gripMul ?? 1) * (d.id === 'storm' && wet ? 1.12 : 1);
    // Rain grip is applied exactly once (Qwen's bug #9: never double-discount).
    const fx = Math.cos(this.ang), fy = Math.sin(this.ang);
    const rx = -fy, ry = fx; // right vector
    this.vLong = this.vx * fx + this.vy * fy;
    this.vLat = this.vx * rx + this.vy * ry;
    this.speed = Math.hypot(this.vx, this.vy);
    this.slipAngle = Math.atan2(this.vLat, Math.abs(this.vLong) + 1e-6);

    // --- drift state machine (hysteresis so it does not flicker) ---
    const wantDrift = this.handbrake || Math.abs(this.slipAngle) > PHYS.driftEnterAngle;
    if (!this.drifting && wantDrift && this.speed > 8) {
      this.drifting = true; this.driftTime = 0;
    } else if (this.drifting && Math.abs(this.slipAngle) < PHYS.driftExitAngle && !this.handbrake) {
      this.drifting = false;
      // Drift-tier mini-boost out of the corner (only if the drift earned it).
      const t = this.driftTime;
      for (let i = NITRO.tiers.length - 1; i >= 0; i--) {
        if (t >= NITRO.tiers[i].t) { this.miniBoost = NITRO.tiers[i].boost; break; }
      }
      this.driftTime = 0;
    }
    if (this.drifting) {
      this.driftTime += dt;
      // Drifting charges the nitro meter (Vintage 66 charges double).
      const rate = Math.abs(this.slipAngle) * this.speed * 0.028 * (d.id === 'vintage' ? 2 : 1);
      this.nitro = clamp(this.nitro + rate * dt, 0, 1);
      if (Math.abs(this.slipAngle) > PHYS.driftSpinLimit) {
        // Spun too far: forced slowdown, no free lunch.
        this.vx *= 1 - 1.6 * dt; this.vy *= 1 - 1.6 * dt;
      }
    }

    // --- nitro burn (fade in/out, never a step) ---
    let accelMul = 1, topMul = 1;
    if (this.nitroActive > 0) {
      this.nitroActive -= dt;
      const ramp = this.nitroActive > NITRO.duration - NITRO.fadeIn
        ? (NITRO.duration - this.nitroActive) / NITRO.fadeIn
        : Math.min(1, this.nitroActive / NITRO.fadeOut);
      const k = clamp(ramp, 0, 1);
      accelMul = 1 + (NITRO.accelMul - 1) * k;
      topMul = 1 + (NITRO.topMul - 1) * k;
    }
    if (this.miniBoost > 0) {
      this.miniBoost -= dt;
      accelMul = Math.max(accelMul, 1.35);
      topMul = Math.max(topMul, 1.12);
    }
    if (this.padCooldown > 0) this.padCooldown -= dt;

    // --- longitudinal ---
    const vmax = d.topSpeed * topMul * (this.offTrack ? PHYS.offroadTopMul : 1);
    const a = d.accel * accelMul;
    // Drag is sized so the car converges exactly to its top speed: at vmax
    // the drag cancels the drive force (Qwen's a/vmax^2 alone left roll drag
    // dominating and capped the car near 20 m/s).
    const cAir = Math.max(0.0005, (a - PHYS.rollDrag * d.topSpeed) / (d.topSpeed * d.topSpeed));
    let aLong = this.throttle * a - this.brake * d.brake
      - PHYS.rollDrag * this.vLong * (this.offTrack ? PHYS.offroadRollMul : 1)
      - cAir * this.vLong * Math.abs(this.vLong);
    if (this.crashed > 0) { this.crashed -= dt; aLong -= 14; }
    // Reverse is capped and slow.
    if (this.throttle < 0 && this.vLong < -PHYS.reverseMax) aLong = Math.max(aLong, 0);
    this.vLong += aLong * dt;
    if (this.throttle < 0) this.vLong = Math.max(this.vLong, -PHYS.reverseMax);

    // --- steering (Qwen: light at low speed, heavy at high speed) ---
    const vAbs = Math.abs(this.vLong);
    const steerTarget = d.steer * this.steer * (vAbs / (vAbs + PHYS.steerLowSpeed))
      * (1 / (1 + vAbs / PHYS.steerHighSpeed))
      * (this.drifting ? 1.35 : 1) * Math.sign(this.vLong || 1);
    // Friction circle: |omega * v| <= mu*g caps yaw at speed.
    const mu = this.drifting ? 0.7 : this.offTrack ? 0.5 : 1.4;
    const omegaCap = (mu * 9.81) / Math.max(vAbs, 5);
    // A stationary car cannot spin in place (review #9).
    const still = vAbs < 0.5 ? vAbs / 0.5 : 1;
    const omegaWant = clamp(steerTarget, -omegaCap, omegaCap) * still;
    const tau = this.steer === 0 ? PHYS.recenterTau : PHYS.omegaTau;
    this.omega += (omegaWant - this.omega) * (1 - Math.exp(-dt / tau));
    this.ang += this.omega * dt;

    // --- lateral grip: velocity follows the car, with slip ---
    const kGrip = (this.drifting ? d.driftGrip : d.grip)
      * gripMul * (this.offTrack ? PHYS.offroadGripMul : 1);
    this.vLat *= Math.exp(-kGrip * dt);
    // Recompose world velocity from the new heading.
    const nfx = Math.cos(this.ang), nfy = Math.sin(this.ang);
    const nrx = -nfy, nry = nfx;
    this.vx = nfx * this.vLong + nrx * this.vLat;
    this.vy = nfy * this.vLong + nry * this.vLat;

    // --- integrate with substeps at nitro speed (no tunnelling through walls) ---
    // Substep count uses the CURRENT speed, not the frame-start value.
    const curSpeed = Math.hypot(this.vx, this.vy);
    const sub = curSpeed > 40 ? 2 : 1;
    for (let i = 0; i < sub; i++) {
      this.x += (this.vx * dt) / sub;
      this.y += (this.vy * dt) / sub;
      this.constrainToTrack(dt / sub);
    }
    this.speed = Math.hypot(this.vx, this.vy);
  }

  constrainToTrack(stepDt) {
    const n = this.track.nearest(this.x, this.y, this.segHint);
    this.nearest = n;
    this.segHint = n.index;
    const r = 1.2; // car radius in metres
    this.offTrack = n.d + r > n.halfWidth;
    // Off-track time accrues in real seconds, not per substep call.
    if (this.offTrack) this.offTrackTime += stepDt; else this.offTrackTime = 0;
    if (n.d > n.halfWidth - r && n.d > 0.001) {
      // Wall: push back along the normal, kill normal velocity, keep tangent.
      const nx = (this.x - n.qx) / n.d, ny = (this.y - n.qy) / n.d;
      const push = n.d - (n.halfWidth - r);
      this.x -= nx * push; this.y -= ny * push;
      const vn = this.vx * nx + this.vy * ny;
      if (vn > 0) {
        this.vx -= nx * vn * (1 + PHYS.wallBounce);
        this.vy -= ny * vn * (1 + PHYS.wallBounce);
        const tx = -ny, ty = nx;
        const vt = this.vx * tx + this.vy * ty;
        this.vx = tx * vt * PHYS.wallTangentKeep + nx * (-vn * PHYS.wallBounce);
        this.vy = ty * vt * PHYS.wallTangentKeep + ny * (-vn * PHYS.wallBounce);
        if (Math.abs(vn) > 6) this.crashed = Math.max(this.crashed, 0.25);
      }
    }
  }

  // Boost pads: called by the race when the car crosses a pad.
  hitPad() {
    if (this.padCooldown > 0) return false;
    this.padCooldown = NITRO.padCooldown;
    this.miniBoost = Math.max(this.miniBoost, NITRO.padBoost);
    return true;
  }

  useNitro() {
    if (this.nitro >= 0.99 && this.nitroActive <= 0) {
      this.nitro = 0;
      this.nitroActive = NITRO.duration;
      return true;
    }
    return false;
  }

  // Forward speed along the track tangent (for lap logic + AI).
  forwardAlongTrack() {
    if (!this.nearest) return 0;
    const a = this.track.samples[this.nearest.index];
    const b = this.track.samples[(this.nearest.index + 1) % this.track.samples.length];
    const tx = b.x - a.x, ty = b.y - a.y;
    const l = Math.hypot(tx, ty) || 1;
    return (this.vx * tx + this.vy * ty) / l;
  }
}
