// Cinder Circuit GP — input.js
// Keyboard (arrows/WASD, Space handbrake, Shift nitro, P pause, M mute,
// R restart, Q quality) + click zones for menus. No pointer lock, no gamepad
// dependency: keyboard and mouse only, as the bounty requires.

export class Input {
  constructor() {
    this.up = false; this.down = false;
    this.left = false; this.right = false;
    this.handbrake = false;
    this.nitro = false; // edge-triggered: consumed once per press
    this._nitroQueued = false;
    this.keys = new Set();
    this.click = null; // {x, y} of the latest click, consumed by the loop
    this.onKey = null; // (code) — menu navigation hook
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.sync();
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this._nitroQueued = true;
      if (this.onKey) this.onKey(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.sync();
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.sync();
    });
    window.addEventListener('mousedown', (e) => {
      this.click = { x: e.clientX, y: e.clientY };
    });
  }

  sync() {
    const k = this.keys;
    this.up = k.has('ArrowUp') || k.has('KeyW');
    this.down = k.has('ArrowDown') || k.has('KeyS');
    this.left = k.has('ArrowLeft') || k.has('KeyA');
    this.right = k.has('ArrowRight') || k.has('KeyD');
    this.handbrake = k.has('Space');
  }

  consumeNitro() {
    const v = this._nitroQueued;
    this._nitroQueued = false;
    return v;
  }

  consumeClick() {
    const c = this.click;
    this.click = null;
    return c;
  }
}
