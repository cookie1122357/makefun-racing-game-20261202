// Cinder Circuit GP — config.js
// All tuning data in one place: cars, tracks, weather, points, physics constants.
// Units are SI (metres, seconds) inside the sim; 1 m = 8 px on screen.

export const PX_PER_M = 8;
export const FIXED_DT = 1 / 120; // physics step, rendered with interpolation
export const MAX_DT_CLAMP = 0.1; // tab-away guard: never step more than this per frame

// ---- cars: 6 machines, each a different silhouette + handling personality ----
export const CARS = [
  {
    id: 'comet', name: 'Comet GT', color: '#e63946', accent: '#ffd166',
    topSpeed: 55, accel: 9.0, brake: 18, grip: 12, driftGrip: 3.0,
    steer: 2.4, mass: 1.0, offroad: 0.60, body: 'gt',
    blurb: 'Balanced grand tourer. Does everything well, excels at nothing.',
  },
  {
    id: 'falcon', name: 'Falcon F1', color: '#4361ee', accent: '#90e0ef',
    topSpeed: 61, accel: 10.5, brake: 22, grip: 13, driftGrip: 2.6,
    steer: 2.7, mass: 0.82, offroad: 0.45, body: 'formula',
    blurb: 'Open-wheel rocket. Fastest on straights, twitchy in the wet.',
  },
  {
    id: 'bison', name: 'Bison Hauler', color: '#f48c06', accent: '#ffea00',
    topSpeed: 48, accel: 7.0, brake: 15, grip: 14, driftGrip: 3.6,
    steer: 2.0, mass: 1.45, offroad: 0.85, body: 'truck',
    blurb: 'Heavy pickup. Slow to launch, unstoppable once rolling, loves dirt.',
  },
  {
    id: 'dart', name: 'Dart Kart', color: '#06d6a0', accent: '#073b4c',
    topSpeed: 46, accel: 12.0, brake: 20, grip: 11, driftGrip: 2.8,
    steer: 3.0, mass: 0.62, offroad: 0.50, body: 'kart',
    blurb: 'Tiny kart, huge launch. Corners like it is on rails, tops out early.',
  },
  {
    id: 'vintage', name: 'Vintage 66', color: '#9b5de5', accent: '#f15bb5',
    topSpeed: 52, accel: 8.2, brake: 14, grip: 9, driftGrip: 4.2,
    steer: 2.2, mass: 1.1, offroad: 0.55, body: 'classic',
    blurb: '1966 coupe. Slides everywhere — drift charges nitro twice as fast.',
  },
  {
    id: 'storm', name: 'Storm Rally', color: '#118ab2', accent: '#ef476f',
    topSpeed: 53, accel: 9.4, brake: 17, grip: 12.5, driftGrip: 3.4,
    steer: 2.5, mass: 1.05, offroad: 0.95, body: 'rally',
    blurb: 'Rally car. Rain specialist: barely loses grip when the track is wet.',
  },
  {
    id: 'ember', name: 'Ember RS', color: '#ff5400', accent: '#ffea00',
    topSpeed: 56, accel: 9.8, brake: 19, grip: 11.5, driftGrip: 3.1,
    steer: 2.6, mass: 0.95, offroad: 0.55, body: 'gt',
    blurb: 'Red-hot coupe. High top speed, knife-edge braking.',
  },
  {
    id: 'nova', name: 'Nova Sprint', color: '#80ed99', accent: '#22577a',
    topSpeed: 50, accel: 11.0, brake: 18, grip: 12, driftGrip: 3.0,
    steer: 2.8, mass: 0.78, offroad: 0.6, body: 'kart',
    blurb: 'Featherweight sprinter. Launches hard, darts through gaps.',
  },
];

// ---- tracks: 3 circuits with different shapes, surfaces and weather ----
export const TRACKS = [
  {
    id: 'sunset', name: 'Sunset Oval', sub: 'High-speed oval · dusk',
    lengthM: 2100, widthM: 16, laps: 3, weather: 'dusk', seed: 101,
    // closed loop of control points (metres, y down); Catmull-Rom smooths them
    points: [
      [0, -260], [180, -240], [300, -160], [330, 0], [300, 160], [180, 240],
      [0, 260], [-180, 240], [-300, 160], [-330, 0], [-300, -160], [-180, -240],
    ],
    blurb: 'Flat-out oval. Draft, brake late, win on the last straight.',
  },
  {
    id: 'ridge', name: 'Ridge Serpent', sub: 'Twisty mountain · rain',
    lengthM: 3400, widthM: 13, laps: 3, weather: 'rain', seed: 202,
    points: [
      [0, -300], [220, -280], [380, -180], [360, -20], [220, 60], [260, 200],
      [120, 320], [-60, 260], [-140, 120], [-300, 140], [-380, 0], [-320, -160],
      [-160, -240],
    ],
    blurb: 'Snake through the ridge in the rain. Drift is the fast line here.',
  },
  {
    id: 'harbor', name: 'Harbor Streets', sub: 'Street circuit · night',
    lengthM: 2800, widthM: 12, laps: 3, weather: 'night', seed: 303,
    points: [
      [0, -240], [240, -240], [300, -180], [300, 60], [180, 120], [180, 240],
      [60, 240], [0, 120], [-140, 120], [-200, 240], [-300, 240], [-300, -60],
      [-180, -120], [-120, -240],
    ],
    blurb: 'Ninety-degree walls under the lamps. One mistake is the wall.',
  },
];

export const FIELD_SIZE = 8; // player + 7 AI
export const POINTS_TABLE = [10, 8, 6, 5, 4, 3, 2, 1]; // 1st..8th, DNF = 0

// ---- weather presets: how the sky, grip and light change ----
export const WEATHER = {
  dusk: { sky: '#2b1d3a', ambient: 0.85, rain: 0, wet: 0, gripMul: 1.0, fog: 0.05, sun: '#ff9e5e' },
  rain: { sky: '#1c2733', ambient: 0.7, rain: 1, wet: 1, gripMul: 0.82, fog: 0.18, sun: '#9db4c6' },
  night: { sky: '#0b1026', ambient: 0.45, rain: 0, wet: 0, gripMul: 0.95, fog: 0.1, sun: '#ffd166' },
};

// ---- boost / drift economy ----
export const NITRO = {
  accelMul: 1.8, topMul: 1.35, duration: 1.2, fadeIn: 0.1, fadeOut: 0.3,
  // drift charges the meter; three tiers of mini-boost out of a corner
  tiers: [{ t: 0.6, boost: 0.5 }, { t: 1.4, boost: 0.9 }, { t: 2.4, boost: 1.4 }],
  padBoost: 0.8, padCooldown: 1.5,
};

// ---- physics constants (Qwen's model, tuned for feel) ----
export const PHYS = {
  rollDrag: 0.05, // /s — Qwen's 0.4 capped the car at ~20 m/s; 0.05 lets it reach vmax
  reverseMax: 12, // m/s
  steerLowSpeed: 8, // v/(v+8) shaping
  steerHighSpeed: 40, // 1/(1+v/40) shaping
  omegaTau: 0.08, // steering response time constant
  recenterTau: 0.05,
  driftEnterAngle: 0.22, // rad of slip angle
  driftExitAngle: 0.10,
  driftSpinLimit: 1.05, // rad, forced slowdown beyond this
  wallBounce: 0.2, wallTangentKeep: 0.85,
  offroadRollMul: 3, offroadGripMul: 0.45, offroadTopMul: 0.6,
  rainDoubleDiscountGuard: true, // never apply wet twice
};

// ---- race rules ----
export const RACE = {
  countdownSec: 3, // 3-2-1-GO lights
  falseStartLockSec: 1, // throttle locked during countdown
  stuckSpeed: 6, stuckTime: 1.2, // AI unstuck trigger — must sit BELOW corner
  // speeds (~14 m/s in hairpins); Qwen's 20 fired in every hairpin.
  offTrackResetSec: 2.5,
  finishGraceLaps: true, // after P1..P3 finish, the rest keep racing / get estimated places
  rubberBandMax: 0.12, rubberBandPerM: 1 / 1500,
  aiSkillSpread: 0.05, // per-car inherent skill +-5%
};

// ---- HUD / presentation ----
export const VIEW = {
  width: 1280, height: 720,
  zoomMin: 0.55, zoomMax: 1.0, // zoom out with speed
  lookahead: 0.25, // camera looks ahead 0.25 * speed
  lerp: 0.12,
  nitroZoomOut: 0.06,
};

// ---- audio ----
export const AUDIO = {
  engineBase: 55, engineTop: 220, // Hz by speed
  masterVolume: 0.5,
};
