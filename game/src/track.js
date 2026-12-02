// Cinder Circuit GP — track.js
// A track is a closed Catmull-Rom spline through control points, resampled by
// arc length into {x, y, s, halfWidth, curvature} samples. Cars ask the track
// "where am I": nearest segment (cached-index window first, spatial-hash
// fallback), distance from the centreline, progress s, and lap/sector events.

import { clamp, loopDiff } from './random.js';

// Closed Catmull-Rom point at parameter t (0..1 across one segment).
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export class Track {
  constructor(def) {
    this.def = def;
    this.name = def.name;
    this.laps = def.laps;
    this.weather = def.weather;
    this.halfWidth = def.widthM / 2;
    this.samples = this.buildSamples(def.points, def.widthM);
    this.length = this.samples[this.samples.length - 1].s +
      this.dist(this.samples[this.samples.length - 1], this.samples[0]);
    // Sectors: 4 gates around the loop for lap validation + minimap.
    this.sectors = [0.0, 0.25, 0.5, 0.75].map((f) => f * this.length);
    this.buildHash();
    this.buildScenery(def.seed);
  }

  dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  buildSamples(points, widthM) {
    const n = points.length;
    const raw = [];
    const SEG = 24; // subdivisions per control segment
    for (let i = 0; i < n; i++) {
      const p0 = points[(i - 1 + n) % n], p1 = points[i];
      const p2 = points[(i + 1) % n], p3 = points[(i + 2) % n];
      for (let j = 0; j < SEG; j++) {
        const [x, y] = catmullRom(p0, p1, p2, p3, j / SEG);
        raw.push({ x, y });
      }
    }
    // Arc-length resample at ~3 m spacing (Qwen: 2-4 m, <= halfWidth/1.5).
    const spacing = Math.min(3, (widthM / 2) / 1.5);
    const out = [];
    let s = 0;
    let carry = 0;
    out.push({ x: raw[0].x, y: raw[0].y, s: 0, halfWidth: widthM / 2, curvature: 0 });
    for (let i = 1; i <= raw.length; i++) {
      const a = raw[i - 1], b = raw[i % raw.length];
      let segLen = Math.max(this.dist(a, b), 1e-6); // degenerate segment guard
      carry += segLen;
      while (carry >= spacing) {
        const t = 1 - (carry - spacing) / segLen;
        const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
        s += spacing;
        out.push({ x, y, s, halfWidth: widthM / 2, curvature: 0 });
        carry -= spacing;
      }
      s = out[out.length - 1].s + carry;
    }
    // Curvature per sample (from neighbours): drives AI target speed + racing line.
    // kappa = turn angle / chord length (true 1/R in 1/m).
    const m = out.length;
    for (let i = 0; i < m; i++) {
      const a = out[(i - 2 + m) % m], b = out[i], c = out[(i + 2) % m];
      const v1x = b.x - a.x, v1y = b.y - a.y;
      const v2x = c.x - b.x, v2y = c.y - b.y;
      const cross = v1x * v2y - v1y * v2x;
      const dot = v1x * v2x + v1y * v2y;
      const theta = Math.atan2(cross, dot);
      const chord = Math.hypot(c.x - a.x, c.y - a.y) || 1;
      b.curvature = theta / chord;
      // Widen the road slightly on fast corners so the racing line fits.
      const k = Math.abs(b.curvature);
      b.halfWidth = widthM / 2 + Math.min(2.5, k * 900);
    }
    return out;
  }

  // Spatial hash for lost-car / respawn fallback (cell ~ 2x max road width).
  buildHash() {
    this.cell = this.halfWidth * 4 + 8;
    this.hash = new Map();
    this.samples.forEach((p, i) => {
      const key = `${Math.floor(p.x / this.cell)},${Math.floor(p.y / this.cell)}`;
      if (!this.hash.has(key)) this.hash.set(key, []);
      this.hash.get(key).push(i);
    });
  }

  // Nearest segment to (x, y). hint = last known sample index (window +-12).
  // Returns {index, t, qx, qy, d, side, s, halfWidth, curvature}.
  nearest(x, y, hint = -1) {
    const S = this.samples, n = S.length;
    let best = null;
    const consider = (i) => {
      const a = S[i], b = S[(i + 1) % n];
      const abx = b.x - a.x, aby = b.y - a.y;
      const len2 = abx * abx + aby * aby || 1;
      const t = clamp(((x - a.x) * abx + (y - a.y) * aby) / len2, 0, 1);
      const qx = a.x + abx * t, qy = a.y + aby * t;
      const dx = x - qx, dy = y - qy;
      const d2 = dx * dx + dy * dy;
      if (!best || d2 < best.d2) {
        const segLen = Math.sqrt(len2);
        best = {
          index: i, t, qx, qy, d: Math.sqrt(d2), d2,
          side: Math.sign(abx * dy - aby * dx) || 1,
          s: (a.s + t * segLen) % this.length,
          halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * t,
          curvature: a.curvature,
        };
      }
    };
    if (hint >= 0) {
      for (let k = -12; k <= 12; k++) consider((hint + k + n) % n);
      // If the window's best is far away, the car jumped — fall through to hash.
      if (best.d < this.halfWidth * 3) return best;
    }
    // Spatial-hash fallback: 3x3 cells around the car.
    const cx = Math.floor(x / this.cell), cy = Math.floor(y / this.cell);
    let found = false;
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gy = cy - 1; gy <= cy + 1; gy++) {
        const list = this.hash.get(`${gx},${gy}`);
        if (list) { found = true; list.forEach(consider); }
      }
    }
    if (!found || !best) { // last resort: full scan (rare, only on spawn bugs)
      for (let i = 0; i < n; i++) consider(i);
    }
    return best;
  }

  pointAt(s) {
    const L = this.length;
    s = ((s % L) + L) % L;
    const last = this.samples[this.samples.length - 1];
    if (s >= last.s) {
      // Wrap segment: last sample -> first sample (closed loop).
      const a = last, b = this.samples[0];
      const segLen = this.dist(a, b) || 1;
      const t = clamp((s - a.s) / segLen, 0, 1);
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      return { x, y, ang, halfWidth: a.halfWidth, curvature: a.curvature };
    }
    // Binary search on the resampled arc lengths.
    let lo = 0, hi = this.samples.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.samples[mid].s < s) lo = mid + 1; else hi = mid;
    }
    const i = Math.max(0, lo - 1);
    const a = this.samples[i], b = this.samples[(i + 1) % this.samples.length];
    const segLen = this.dist(a, b) || 1;
    const t = clamp((s - a.s) / segLen, 0, 1);
    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    return { x, y, ang, halfWidth: a.halfWidth, curvature: a.curvature };
  }

  // Tangent angle at progress s.
  angleAt(s) {
    return this.pointAt(s).ang;
  }

  // Start-line pose for grid slot k (staggered 2-wide, behind the line).
  gridPose(slot) {
    const row = Math.floor(slot / 2);
    const side = slot % 2 === 0 ? -1 : 1;
    const s = this.length - 14 - row * 9;
    const p = this.pointAt(s);
    const nx = Math.cos(p.ang + Math.PI / 2), ny = Math.sin(p.ang + Math.PI / 2);
    return {
      x: p.x + nx * side * this.halfWidth * 0.45,
      y: p.y + ny * side * this.halfWidth * 0.45,
      ang: p.ang,
    };
  }

  // Decorative scenery: trees, grandstands, tyre stacks, lamp posts.
  // Seeded, so every run of the same track looks the same.
  buildScenery(seed) {
    let a = seed >>> 0;
    const rng = () => {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    this.trees = [];
    this.stands = [];
    this.lamps = [];
    this.tyreStacks = [];
    const n = this.samples.length;
    for (let i = 0; i < n; i += 3) {
      const p = this.samples[i];
      const ang = Math.atan2(
        this.samples[(i + 1) % n].y - p.y, this.samples[(i + 1) % n].x - p.x);
      const nx = Math.cos(ang + Math.PI / 2), ny = Math.sin(ang + Math.PI / 2);
      const r = rng();
      const off = (p.halfWidth + 14 + rng() * 90) * (r < 0.5 ? -1 : 1);
      const x = p.x + nx * off, y = p.y + ny * off;
      if (r < 0.62) this.trees.push({ x, y, s: rng() * 0.7 + 0.6 });
      else if (r < 0.72) this.tyreStacks.push({ x, y });
      else if (r < 0.78) this.lamps.push({ x, y });
    }
    // Grandstands near the start/finish straight, both sides.
    for (let k = 0; k < 5; k++) {
      const s = this.length - 60 - k * 26;
      const p = this.pointAt(s);
      const nx = Math.cos(p.ang + Math.PI / 2), ny = Math.sin(p.ang + Math.PI / 2);
      this.stands.push({ x: p.x + nx * (p.halfWidth + 26), y: p.y + ny * (p.halfWidth + 26), ang: p.ang });
      this.stands.push({ x: p.x - nx * (p.halfWidth + 26), y: p.y - ny * (p.halfWidth + 26), ang: p.ang });
    }
  }
}

// ---- race progress tracker: laps, sectors, anti-cheat ----
export class Progress {
  constructor(track) {
    this.track = track;
    this.s = 0; // metres along the loop this lap
    this.totalS = 0; // lap * L + s, for ranking
    this.lap = 1;
    this.sectorsHit = [false, false, false, false];
    this.lastS = 0;
    this.finished = false;
    this.finishTime = 0;
  }

  reset(startS) {
    this.s = startS;
    this.lastS = startS;
    this.totalS = startS;
    this.lap = 1;
    this.sectorsHit = [false, false, false, false];
    this.finished = false;
    this.finishTime = 0;
  }

  // Call every physics step with the car's current s and forward speed along
  // the track tangent. Returns 'lap' | 'finish' | null.
  update(s, forwardSpeed, time) {
    const L = this.track.length;
    const ds = loopDiff(s, this.lastS, L);
    // Illegal jump guard: more than vmax*dt*2 in one step is a teleport.
    if (Math.abs(ds) > 140 * (1 / 120) * 2 + 4) {
      // Resync instead of freezing: a respawn/snap moves the car on purpose,
      // and refusing to accept it would lock lap counting forever (review #28).
      this.lastS = s;
      this.s = s;
      return null;
    }
    // Only count forward motion (prevents reverse lap farming).
    if (ds > 0) {
      this.s = s;
      this.totalS += ds;
      // Sector gates must light in order before a lap counts.
      for (let i = 0; i < 4; i++) {
        if (!this.sectorsHit[i] && this.s >= this.track.sectors[i]) this.sectorsHit[i] = true;
      }
      // Crossed the start line forward with all sectors lit?
      // (ds > 0 already gates this branch; no separate forwardSpeed check.)
      if (this.lastS > L * 0.9 && this.s < L * 0.1) {
        if (this.sectorsHit.every(Boolean)) {
          this.sectorsHit = [false, false, false, false];
          this.lap++;
          if (this.lap > this.track.laps) {
            this.finished = true;
            this.finishTime = time;
            return 'finish';
          }
          return 'lap';
        }
        // Crossed without all sectors: missed a gate — no lap, keep going.
        this.sectorsHit = [false, false, false, false];
      }
    }
    this.lastS = s;
    return null;
  }
}
