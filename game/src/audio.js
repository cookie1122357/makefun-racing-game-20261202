// Cinder Circuit GP — audio.js
// All sound is synthesized with WebAudio (no audio files, no network):
// engine hum pitched by speed, skid noise, collision thud, countdown beeps,
// nitro whoosh, and a short finish fanfare. Unlocks on first user gesture.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.skidSrc = null;
    this.skidGain = null;
    this.muted = false;
    this.volume = 0.5;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      // Engine: sawtooth + lowpass, pitch follows speed.
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass'; filt.frequency.value = 900;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(filt).connect(this.engineGain).connect(this.master);
      this.engineOsc.start();
      // Skid: looped noise buffer through a bandpass.
      const len = this.ctx.sampleRate * 0.5;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.skidSrc = this.ctx.createBufferSource();
      this.skidSrc.buffer = buf; this.skidSrc.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.8;
      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;
      this.skidSrc.connect(bp).connect(this.skidGain).connect(this.master);
      this.skidSrc.start();
    } catch (e) {
      this.ctx = null; // audio unavailable: the game still plays
    }
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this.volume;
  }

  setVolume(v) {
    this.volume = v;
    if (this.master && !this.muted) this.master.gain.value = v;
  }

  // Per-frame: engine pitch by speed, skid level by slip.
  update(speed, topSpeed, drifting, slip) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const f = 55 + (speed / Math.max(topSpeed, 1)) * 165;
    this.engineOsc.frequency.setTargetAtTime(f, t, 0.05);
    this.engineGain.gain.setTargetAtTime(0.05 + (speed / Math.max(topSpeed, 1)) * 0.06, t, 0.1);
    const skid = drifting ? Math.min(0.16, Math.abs(slip) * 0.25) : 0;
    this.skidGain.gain.setTargetAtTime(skid, t, 0.08);
  }

  beep(freq, dur = 0.12, type = 'square', vol = 0.25) {
    if (!this.ctx || this.muted) return;
    const o = this.ctx.createOscillator();
    o.type = type; o.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    o.connect(g).connect(this.master);
    o.start();
    o.stop(this.ctx.currentTime + dur);
  }

  countdown(final) {
    this.beep(final ? 880 : 440, final ? 0.35 : 0.15);
  }

  thud(strength = 1) {
    if (!this.ctx || this.muted) return;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, this.ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(45, this.ctx.currentTime + 0.18);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.4 * strength, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.2);
    o.connect(g).connect(this.master);
    o.start();
    o.stop(this.ctx.currentTime + 0.22);
  }

  whoosh() {
    if (!this.ctx || this.muted) return;
    const len = this.ctx.sampleRate * 0.6;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(400, this.ctx.currentTime);
    bp.frequency.exponentialRampToValueAtTime(3200, this.ctx.currentTime + 0.5);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.3, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.6);
    src.connect(bp).connect(g).connect(this.master);
    src.start();
  }

  fanfare() {
    if (!this.ctx || this.muted) return;
    [523, 659, 784, 1047].forEach((f, i) => {
      setTimeout(() => this.beep(f, 0.3, 'triangle', 0.3), i * 130);
    });
  }
}
