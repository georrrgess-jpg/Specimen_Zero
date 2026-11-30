// Streaming-style music loops for the three game moods, played through the WebAudio graph owned by
// audio.js. Never throws; if files are missing / undecodable / WebAudio is absent, setMode() just
// resolves `false` and the caller keeps using the procedural drone.
//
//   const music = new MusicPlayer({ getCtx: () => ctx, getDest: () => musicBus });
//   await music.setMode('battle');   // crossfades from whatever is playing (true = playing)
//   music.setMode('off');            // fades out
//
// Files: assets/audio/{menu,battle,boss}.{ogg,mp3}. Both formats are shipped; Ogg Vorbis is preferred
// (gapless loops), MP3 is the fallback for WebViews without Vorbis. Loops are pre-crossfaded at the
// seam, so a plain `loop = true` AudioBufferSourceNode is seamless.

export const MUSIC_MODES = ['menu', 'battle', 'boss'];
const TRACK_GAIN = 2.0;      // music bus is scaled by 0.5 in audio.js; this restores unity at music=1
const KEEP_DECODED = 2;      // decoded PCM is large (~20 MB/track): keep current + one more

export class MusicPlayer {
  constructor({ getCtx, getDest, base, fade = 1.6 } = {}) {
    this.getCtx = getCtx; this.getDest = getDest; this.fade = fade;
    this.base = base || new URL('../../assets/audio/', import.meta.url).href;
    this.mode = 'off';          // requested mode
    this.active = null;         // { mode, src, gain }
    this.cache = new Map();     // mode -> Promise<AudioBuffer|null> (insertion order = LRU)
    this.failed = new Set();    // modes that could not be loaded (no retry in this session)
    this.token = 0;
    this.exts = this._formats();
  }

  _formats() {
    try {
      const a = new Audio();
      const ogg = !!a.canPlayType('audio/ogg; codecs="vorbis"');
      return ogg ? ['ogg', 'mp3'] : ['mp3', 'ogg'];
    } catch { return ['mp3', 'ogg']; }
  }

  /** Is a music track currently audible (or fading in)? */
  get playing() { return !!this.active && this.mode !== 'off'; }

  _load(mode) {
    let p = this.cache.get(mode);
    if (p) { this.cache.delete(mode); this.cache.set(mode, p); return p; } // refresh LRU
    const ctx = this.getCtx();
    p = (async () => {
      for (const ext of this.exts) {
        try {
          const res = await fetch(`${this.base}${mode}.${ext}`);
          if (!res.ok) continue;
          const data = await res.arrayBuffer();
          // callback form for old Safari; promise form elsewhere
          return await new Promise((ok, no) => {
            const r = ctx.decodeAudioData(data, ok, no);
            if (r && r.then) r.then(ok, no);
          });
        } catch { /* try next format */ }
      }
      return null;
    })();
    this.cache.set(mode, p);
    while (this.cache.size > KEEP_DECODED) this.cache.delete(this.cache.keys().next().value);
    return p;
  }

  /**
   * Switch mood. Resolves true if that mood is playing (or already was), false for 'off' or on failure.
   * Safe to call repeatedly with the same mode.
   */
  async setMode(mode, { fade } = {}) {
    const f = fade ?? this.fade;
    try {
      if (!MUSIC_MODES.includes(mode)) mode = 'off';
      if (mode === this.mode && (mode === 'off' || this.active?.mode === mode)) return mode !== 'off';
      this.mode = mode;
      const tok = ++this.token;
      const ctx = this.getCtx();
      if (!ctx) return false;
      if (mode === 'off') { this._fadeOutActive(f); return false; }
      if (this.failed.has(mode)) { this._fadeOutActive(f); return false; }
      const buf = await this._load(mode);
      if (tok !== this.token) return this.active?.mode === mode; // superseded by a newer request
      if (!buf) {
        this.failed.add(mode); this.cache.delete(mode);
        this._fadeOutActive(f);
        return false;
      }
      const dest = this.getDest();
      if (!dest) return false;
      this._fadeOutActive(f);
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const gain = ctx.createGain(); gain.gain.value = 0;
      src.connect(gain); gain.connect(dest);
      const t = ctx.currentTime;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(TRACK_GAIN, t + f);
      src.start(t);
      this.active = { mode, src, gain };
      return true;
    } catch {
      return false;
    }
  }

  _fadeOutActive(f) {
    const a = this.active; this.active = null;
    if (!a) return;
    try {
      const ctx = this.getCtx(), t = ctx.currentTime;
      a.gain.gain.cancelScheduledValues(t);
      a.gain.gain.setValueAtTime(a.gain.gain.value, t);
      a.gain.gain.linearRampToValueAtTime(0, t + f);
      // ctx may be suspended (no gesture yet): stop via ctx time, not wall-clock, but guard with a timeout too
      a.src.stop(t + f + 0.1);
      setTimeout(() => { try { a.src.disconnect(); a.gain.disconnect(); } catch { /* */ } }, (f + 0.5) * 1000);
    } catch { /* ignore */ }
  }

  stop() { return this.setMode('off', { fade: 0.4 }); }
}
