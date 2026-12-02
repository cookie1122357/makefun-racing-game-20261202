// Cinder Circuit GP — records.js
// Best laps + championship wins in localStorage. Nothing leaves the machine.

const KEY = 'cinder-circuit-gp-v1';

export class Records {
  constructor() {
    try {
      this.data = JSON.parse(localStorage.getItem(KEY) || '{}');
    } catch (e) {
      this.data = {};
    }
    this.data.bestLaps = this.data.bestLaps || {};
    this.data.champWins = this.data.champWins || 0;
    this.data.races = this.data.races || 0;
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch (e) { /* storage unavailable: records just do not persist */ }
  }

  bestLap(trackId) {
    return this.data.bestLaps[trackId] || 0;
  }

  recordLap(trackId, seconds) {
    const prev = this.data.bestLaps[trackId] || 0;
    if (!prev || seconds < prev) {
      this.data.bestLaps[trackId] = seconds;
      this.save();
      return true;
    }
    return false;
  }

  recordRace(wonChamp) {
    this.data.races++;
    if (wonChamp) this.data.champWins++;
    this.save();
  }
}
