// Single call site for background music (AUDIO lane: audio.setMusicMode('menu'|'battle'|'boss'|'off')).
// Repeated calls with the same mode are skipped; every distinct request is logged on window.SZ.musicLog
// so e2e tests can assert the mode sequence.
let current = null;
let audioP = null;

function audio() {
  if (!audioP) audioP = import('../render/index.js').then((m) => m.getAudio?.() || null).catch(() => null);
  return audioP;
}

export function setMusic(mode) {
  if (mode === current) return;
  current = mode;
  window.SZ = window.SZ || {};
  (window.SZ.musicLog ||= []).push(mode);
  audio().then((a) => { try { a?.setMusicMode?.(mode)?.catch?.(() => {}); } catch { /* audio optional */ } });
}

export const MENU_SCREENS = new Set(['deck', 'sectors', 'loadout', 'log', 'mastery', 'settings', 'debrief']);
