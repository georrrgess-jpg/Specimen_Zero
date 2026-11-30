// Procedural WebAudio synth — no asset files. Never throws: if WebAudio is unavailable every
// call is a no-op. AudioContext is created lazily and resumed on the first user gesture.
//
//   const audio = createAudio({ sfx: 0.8, music: 0.4 });
//   audio.play('place');  audio.handleEvent(ev);  audio.setVolumes({ sfx, music });
//   audio.startAmbient(); audio.stopAmbient();          // procedural drone (fallback / legacy)
//   audio.setMusicMode('menu'|'battle'|'boss'|'off');   // recorded loops (assets/audio), crossfaded.
//     While a recorded loop is playing the drone is suppressed; if the files are missing or
//     fail to decode the drone is used instead (when startAmbient() was requested).

const LIMITS = { // min seconds between plays + max simultaneous voices per sound
  place: [0.05, 2], hiss: [0.12, 2], crack: [0.06, 3], zap: [0.05, 4], thud: [0.08, 3], boom: [0.1, 3],
  squelch: [0.08, 3], leak: [0.15, 2], horn: [1, 1], contract: [0.3, 1], upgrade: [0.2, 1], tick: [0.03, 3],
  coreOpen: [0.6, 1], footstep: [0.25, 2], win: [2, 1], lose: [2, 1], frostBurst: [0.1, 2], deny: [0.15, 1],
};

import { MusicPlayer } from './music.js';

export function createAudio(opts = {}) {
  return new SynthAudio(opts);
}

class SynthAudio {
  constructor({ sfx = 0.8, music = 0.35, autoUnlock = true } = {}) {
    this.vol = { sfx, music };
    this.ctx = null;
    this.ok = typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);
    this.last = {}; this.voices = {};
    this.ambient = null; this.wantAmbient = false;
    this.noiseBuf = null;
    this.musicMode = 'off'; this.music = null; this.musicOn = false; this.unlocked = false;
    if (this.ok && autoUnlock) {
      const unlock = () => { this.unlock(); };
      for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, unlock, { capture: true, passive: true });
      // don't keep playing when the app/tab is backgrounded (mobile WebView / PWA)
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
        try {
          if (!this.ctx || !this.unlocked) return;
          if (document.hidden) this.ctx.suspend().catch(() => {});
          else this.ctx.resume().catch(() => {});
        } catch { /* ignore */ }
      });
    }
  }

  _ensure() {
    if (!this.ok) return null;
    if (this.ctx) return this.ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC({ latencyHint: 'interactive' });
      this.master = this.ctx.createGain();
      // soft limiter so dense waves don't clip
      this.comp = this.ctx.createDynamicsCompressor();
      this.comp.threshold.value = -14; this.comp.knee.value = 10; this.comp.ratio.value = 6;
      this.comp.attack.value = 0.003; this.comp.release.value = 0.15;
      this.sfxBus = this.ctx.createGain(); this.musicBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.vol.sfx; this.musicBus.gain.value = this.vol.music * 0.5;
      this.sfxBus.connect(this.comp); this.musicBus.connect(this.comp);
      this.comp.connect(this.master); this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch { this.ok = false; this.ctx = null; }
    return this.ctx;
  }

  unlock() {
    try {
      const c = this._ensure();
      if (c && c.state === 'suspended') c.resume().catch(() => {});
      if (c) this.unlocked = true;
      if (this.musicMode !== 'off') this._applyMusic();
      else if (this.wantAmbient && !this.ambient) this.startAmbient();
    } catch { /* ignore */ }
  }

  setVolumes({ sfx, music } = {}) {
    if (sfx !== undefined) this.vol.sfx = Math.max(0, Math.min(1, sfx));
    if (music !== undefined) this.vol.music = Math.max(0, Math.min(1, music));
    try {
      if (this.ctx) {
        const t = this.ctx.currentTime;
        this.sfxBus.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
        this.musicBus.gain.setTargetAtTime(this.vol.music * 0.5, t, 0.2);
      }
    } catch { /* ignore */ }
  }

  // ---- primitives ---------------------------------------------------------------------------
  _env(g, t, a, peak, d, end = 0.0001) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(end, t + a + d);
  }
  _osc(type, f0, f1, t, a, d, peak, out, detune = 0) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    o.detune.value = detune;
    this._env(g, t, a, peak, d);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + a + d + 0.05);
    return o;
  }
  _noise(t, a, d, peak, out, { type = 'bandpass', f0 = 2000, f1, q = 1 } = {}) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; s.loop = true;
    f.type = type; f.frequency.setValueAtTime(f0, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + a + d); f.Q.value = q;
    this._env(g, t, a, peak, d);
    s.connect(f); f.connect(g); g.connect(out);
    s.start(t, Math.random() * 0.5); s.stop(t + a + d + 0.05);
  }

  /** Play a named sound. opts: { gain=1, pitch=1 } */
  play(name, opts = {}) {
    try {
      const c = this._ensure();
      if (!c || c.state !== 'running' || this.vol.sfx <= 0) return false;
      const now = c.currentTime;
      const [gap, maxV] = LIMITS[name] || [0.05, 2];
      if (now - (this.last[name] ?? -9) < gap) return false;
      const v = (this.voices[name] || []).filter((e) => e > now);
      if (v.length >= maxV) return false;
      this.last[name] = now;
      const g = c.createGain(); g.gain.value = opts.gain ?? 1; g.connect(this.sfxBus);
      const p = opts.pitch ?? 1, t = now + 0.005;
      const dur = this._voice(name, t, g, p);
      v.push(now + (dur || 0.3)); this.voices[name] = v;
      setTimeout(() => { try { g.disconnect(); } catch { /* */ } }, ((dur || 0.3) + 0.3) * 1000);
      return true;
    } catch { return false; }
  }

  _voice(name, t, out, p) {
    switch (name) {
      case 'place': // metallic snap: two short inharmonic pings + click
        this._osc('square', 1800 * p, 900 * p, t, 0.002, 0.05, 0.18, out);
        this._osc('triangle', 2650 * p, 2600 * p, t, 0.001, 0.12, 0.12, out);
        this._osc('sine', 140 * p, 70, t, 0.002, 0.09, 0.35, out);
        this._noise(t, 0.001, 0.03, 0.25, out, { type: 'highpass', f0: 4000 });
        return 0.15;
      case 'hiss': // cryo: short filtered noise burst
        this._noise(t, 0.02, 0.22, 0.22, out, { type: 'bandpass', f0: 6000 * p, f1: 3500, q: 0.8 });
        this._noise(t, 0.01, 0.12, 0.08, out, { type: 'highpass', f0: 9000 });
        return 0.25;
      case 'crack': // ice crack: high crisp crunch
        for (let i = 0; i < 4; i++) this._noise(t + i * 0.018, 0.001, 0.035, 0.35 - i * 0.05, out, { type: 'highpass', f0: 5000 + i * 1200 });
        this._osc('square', 3400 * p, 2200, t, 0.001, 0.04, 0.06, out);
        return 0.12;
      case 'frostBurst': // signature: crack + glassy shimmer
        for (let i = 0; i < 5; i++) this._noise(t + i * 0.022, 0.001, 0.04, 0.4 - i * 0.06, out, { type: 'highpass', f0: 4500 + i * 900 });
        for (const f of [2093, 2637, 3136]) this._osc('sine', f * p, f * 1.01, t + 0.03, 0.005, 0.35, 0.06, out);
        this._osc('sine', 220, 90, t, 0.002, 0.12, 0.25, out);
        return 0.45;
      case 'zap': // bolt: quick saw sweep
        this._osc('sawtooth', 2400 * p, 500, t, 0.001, 0.06, 0.09, out);
        this._noise(t, 0.001, 0.025, 0.08, out, { type: 'highpass', f0: 6000 });
        return 0.08;
      case 'thud': // mortar launch
        this._osc('sine', 120 * p, 50, t, 0.003, 0.18, 0.5, out);
        this._noise(t, 0.002, 0.08, 0.2, out, { type: 'lowpass', f0: 900 });
        return 0.22;
      case 'boom': // mortar impact
        this._osc('sine', 90 * p, 35, t, 0.004, 0.35, 0.6, out);
        this._noise(t, 0.003, 0.35, 0.45, out, { type: 'lowpass', f0: 1800, f1: 200 });
        return 0.4;
      case 'squelch': // split
        this._osc('sawtooth', 420 * p, 120, t, 0.004, 0.14, 0.12, out);
        this._noise(t, 0.005, 0.12, 0.15, out, { type: 'bandpass', f0: 900, f1: 300, q: 3 });
        return 0.18;
      case 'leak': // alarm blip
        this._osc('square', 880, 880, t, 0.003, 0.09, 0.12, out);
        this._osc('square', 660, 660, t + 0.12, 0.003, 0.11, 0.12, out);
        return 0.25;
      case 'horn': // wave start
        for (const [f, d] of [[110, 0], [165, 6], [220, -5]]) this._osc('sawtooth', f, f, t, 0.08, 0.7, 0.07, out, d);
        this._noise(t, 0.1, 0.6, 0.04, out, { type: 'lowpass', f0: 600 });
        return 0.85;
      case 'contract':
        [784, 988, 1175].forEach((f, i) => this._osc('triangle', f, f, t + i * 0.07, 0.004, 0.25, 0.12, out));
        return 0.45;
      case 'upgrade':
        [523, 659, 784, 1047].forEach((f, i) => this._osc('triangle', f * p, f * p, t + i * 0.05, 0.004, 0.22, 0.11, out));
        this._noise(t, 0.01, 0.2, 0.05, out, { type: 'highpass', f0: 7000 });
        return 0.45;
      case 'tick':
        this._osc('square', 2200 * p, 2000, t, 0.001, 0.015, 0.06, out);
        return 0.03;
      case 'deny':
        this._osc('square', 220, 180, t, 0.002, 0.12, 0.08, out);
        return 0.15;
      case 'coreOpen': // distinct: low bass thud + rising metallic tone
        this._osc('sine', 70, 38, t, 0.004, 0.5, 0.75, out);
        this._noise(t, 0.003, 0.2, 0.3, out, { type: 'lowpass', f0: 400 });
        this._osc('sawtooth', 320, 1280, t + 0.12, 0.05, 0.6, 0.07, out, 0);
        this._osc('triangle', 640, 2560, t + 0.12, 0.05, 0.6, 0.05, out, 7);
        return 0.85;
      case 'footstep': // titan: one heavy bass thud
        this._osc('sine', 58 * p, 32, t, 0.004, 0.28, 0.6, out);
        this._noise(t, 0.002, 0.07, 0.12, out, { type: 'lowpass', f0: 300 });
        return 0.32;
      case 'win':
        [523, 659, 784, 1047, 1319].forEach((f, i) => this._osc('triangle', f, f, t + i * 0.09, 0.01, 0.5, 0.1, out));
        return 1;
      case 'lose':
        [392, 330, 262, 196].forEach((f, i) => this._osc('sawtooth', f, f * 0.97, t + i * 0.16, 0.01, 0.45, 0.07, out));
        return 1.1;
      default: return 0;
    }
  }

  /** Quiet ambient drone loop (music bus). */
  startAmbient() {
    this.wantAmbient = true;
    try {
      if (this.musicOn) return; // recorded music is playing; the drone stays off
      const c = this._ensure();
      if (!c || this.ambient || c.state !== 'running') return;
      const g = c.createGain(); g.gain.value = 0.0001; g.connect(this.musicBus);
      g.gain.setTargetAtTime(0.22, c.currentTime, 2);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 2; lp.connect(g);
      const lfo = c.createOscillator(), lfoG = c.createGain(); lfo.frequency.value = 0.07; lfoG.gain.value = 180; lfo.connect(lfoG); lfoG.connect(lp.frequency);
      const oscs = [[55, 0], [82.4, 4], [110, -6], [164.8, 3]].map(([f, d]) => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d; const og = c.createGain(); og.gain.value = 0.22; o.connect(og); og.connect(lp); o.start(); return o; });
      lfo.start();
      this.ambient = { g, oscs: [...oscs, lfo] };
    } catch { /* ignore */ }
  }

  stopAmbient() {
    this.wantAmbient = false;
    this._killDrone();
  }

  _killDrone() {
    try {
      if (!this.ambient || !this.ctx) return;
      const { g, oscs } = this.ambient; this.ambient = null;
      g.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.4);
      setTimeout(() => { for (const o of oscs) try { o.stop(); } catch { /* */ } }, 2000);
    } catch { /* ignore */ }
  }

  /**
   * Select the recorded music loop: 'menu' | 'battle' | 'boss' | 'off'. Crossfades; safe to call
   * repeatedly and before the first user gesture (it starts on unlock). Independent of
   * startAmbient/stopAmbient. Returns a Promise<boolean> (true = a recorded loop is playing).
   */
  setMusicMode(mode) {
    this.musicMode = ['menu', 'battle', 'boss'].includes(mode) ? mode : 'off';
    if (!this.ok) return Promise.resolve(false);
    if (!this.ctx) return Promise.resolve(false); // no gesture yet: unlock() applies it
    return this._applyMusic();
  }

  _applyMusic() {
    try {
      if (!this.music) this.music = new MusicPlayer({ getCtx: () => this.ctx, getDest: () => this.musicBus });
      const mode = this.musicMode;
      return this.music.setMode(mode).then((ok) => {
        if (mode !== this.musicMode) return ok; // superseded
        this.musicOn = ok;
        if (ok) this._killDrone();
        else if (this.wantAmbient && !this.ambient) this.startAmbient(); // fallback / 'off'
        return ok;
      });
    } catch { return Promise.resolve(false); }
  }

  /** Map sim events → sounds. `board` filters to the player's board (default 0). */
  handleEvent(ev, board = 0) {
    if (!ev) return;
    if (ev.board !== undefined && ev.board !== board && !['waveStarted', 'outcome'].includes(ev.type)) return;
    switch (ev.type) {
      case 'towerPlaced': return this.play('place');
      case 'towerUpgraded': return this.play('upgrade');
      case 'chillStart': return this.play('hiss', { gain: 0.8 });
      case 'frozen': return this.play('crack', { gain: 0.7, pitch: 1.1 });
      case 'shotFired': return this.play('zap', { gain: 0.55 });
      case 'mortarLaunched': return this.play('thud', { gain: 0.7 });
      case 'mortarImpact': return this.play('boom', { gain: ev.quake ? 0.9 : 0.75 });
      case 'split': return this.play('squelch');
      case 'enemyDied': return (ev.frozen && ev.splitSuppressed) ? this.play('frostBurst') : ev.frozen ? this.play('crack', { gain: 0.6 }) : undefined;
      case 'leak': return this.play('leak');
      case 'waveStarted': return this.play('horn');
      case 'contractCompleted': return this.play('contract');
      case 'contractAccepted': return this.play('tick', { pitch: 1.4 });
      case 'coreOpened': return this.play('coreOpen');
      case 'outcome': return this.play(ev.result === 'won' || (ev.winner === board) ? 'win' : ev.result === 'draw' ? 'tick' : 'lose');
      default: return undefined;
    }
  }
}
