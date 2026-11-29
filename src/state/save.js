// Persistent player progress. Versioned key, forward-compatible (unknown keys are kept),
// localStorage with try/catch and an in-memory fallback. All mutators are pure: they return a new save.
//
// Shape:
// { v:1,
//   missions: { [missionId]: { cleared:bool, stars:[bool,bool,bool] } },
//   log: { [creatureId]: true },
//   mastery: { [featId]: int },
//   cosmetics: { unlocked:[cosmeticId], equipped:{ [towerId]: cosmeticId|null } },
//   settings: { sfx:1, music:0.6, reducedFlash:false, speed:1 },
//   lastMission: missionId|null,
//   appliedResults: [resultId]   // idempotency ledger (most recent 200)
// }

import { MISSIONS, SECTORS, FIRST_MISSION } from '../content/missions.js';
import { FEATS, COSMETICS } from '../content/mastery.js';

export const SAVE_KEY = 'sz.save.v1';
export const SAVE_VERSION = 1;
const MAX_APPLIED = 200;

const clone = (o) => JSON.parse(JSON.stringify(o));

export function defaultSave() {
  return {
    v: SAVE_VERSION,
    missions: {},
    log: {},
    mastery: {},
    cosmetics: { unlocked: [], equipped: {} },
    settings: { sfx: 1, music: 0.6, reducedFlash: false, speed: 1 },
    lastMission: null,
    appliedResults: [],
  };
}

/** Merge a loaded object over defaults, keeping unknown keys. */
export function normalizeSave(raw) {
  const d = defaultSave();
  if (!raw || typeof raw !== 'object') return d;
  const out = { ...d, ...raw };
  out.v = SAVE_VERSION;
  out.missions = { ...(raw.missions || {}) };
  for (const [id, m] of Object.entries(out.missions)) {
    const stars = Array.isArray(m && m.stars) ? m.stars : [];
    out.missions[id] = { ...m, cleared: !!(m && m.cleared), stars: [0, 1, 2].map((i) => !!stars[i]) };
  }
  out.log = { ...(raw.log || {}) };
  out.mastery = { ...(raw.mastery || {}) };
  out.cosmetics = {
    ...d.cosmetics,
    ...(raw.cosmetics || {}),
    unlocked: Array.isArray(raw.cosmetics && raw.cosmetics.unlocked) ? [...raw.cosmetics.unlocked] : [],
    equipped: { ...((raw.cosmetics && raw.cosmetics.equipped) || {}) },
  };
  out.settings = { ...d.settings, ...(raw.settings || {}) };
  out.appliedResults = Array.isArray(raw.appliedResults) ? [...raw.appliedResults] : [];
  return out;
}

// ---------------------------------------------------------------- storage

const memory = new Map();

function defaultStorage() {
  try {
    if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
  } catch { /* access can throw (privacy mode) */ }
  return null;
}

/** Load the save. `storage` = any { getItem, setItem } (defaults to localStorage, then memory). */
export function loadSave(storage = defaultStorage()) {
  let text = null;
  try {
    text = storage ? storage.getItem(SAVE_KEY) : null;
  } catch { text = null; }
  if (text === null || text === undefined) text = memory.get(SAVE_KEY) ?? null;
  if (!text) return defaultSave();
  try {
    return normalizeSave(JSON.parse(text));
  } catch {
    return defaultSave();
  }
}

/** Persist. Returns true when written to `storage`, false when only kept in memory. */
export function writeSave(save, storage = defaultStorage()) {
  const text = JSON.stringify(save);
  memory.set(SAVE_KEY, text);
  try {
    if (!storage) return false;
    storage.setItem(SAVE_KEY, text);
    return true;
  } catch {
    return false;
  }
}

/** Test helper: clear the in-memory fallback. */
export function _resetMemoryStore() {
  memory.clear();
}

// ---------------------------------------------------------------- progression

/** Record species on first encounter (safe to call repeatedly, even mid-match / on loss). */
export function recordSpecies(save, creatureIds) {
  const out = normalizeSave(clone(save));
  for (const id of creatureIds || []) out.log[id] = true;
  return out;
}

/**
 * Apply a finished real-match result (Match#result()). Idempotent by `result.resultId`.
 * Returns { save, applied:bool, newStars:[i], newlyCleared:bool, unlockedCosmetics:[id] }.
 * Practice / Test Bay results never change the save.
 */
export function applyMatchResult(save, result) {
  const base = normalizeSave(clone(save));
  const none = { save: base, applied: false, newStars: [], newlyCleared: false, unlockedCosmetics: [] };
  if (!result || result.practice) return none;
  // Species are logged on first encounter, even for a loss or an unfinished match.
  for (const id of result.species || []) base.log[id] = true;
  if (!result.complete || !result.resultId) return { ...none, save: base };
  if (base.appliedResults.includes(result.resultId)) return { ...none, save: base };

  const out = base;
  out.appliedResults.push(result.resultId);
  if (out.appliedResults.length > MAX_APPLIED) out.appliedResults.splice(0, out.appliedResults.length - MAX_APPLIED);

  let newlyCleared = false;
  const newStars = [];
  if (result.missionId && MISSIONS[result.missionId]) {
    const prev = out.missions[result.missionId] || { cleared: false, stars: [false, false, false] };
    const stars = prev.stars.map((s, i) => {
      const now = s || !!(result.stars && result.stars[i]);
      if (now && !s) newStars.push(i);
      return now;
    });
    const cleared = prev.cleared || !!result.won;
    newlyCleared = cleared && !prev.cleared;
    out.missions[result.missionId] = { ...prev, cleared, stars };
    out.lastMission = result.missionId;
  }

  const unlockedCosmetics = [];
  for (const [featId, n] of Object.entries(result.feats || {})) {
    if (!(n > 0)) continue;
    out.mastery[featId] = (out.mastery[featId] || 0) + n;
    const feat = FEATS[featId];
    if (feat && out.mastery[featId] >= feat.target && feat.reward && !out.cosmetics.unlocked.includes(feat.reward)) {
      out.cosmetics.unlocked.push(feat.reward);
      unlockedCosmetics.push(feat.reward);
    }
  }
  return { save: out, applied: true, newStars, newlyCleared, unlockedCosmetics };
}

function sectorList() {
  return Object.values(SECTORS).sort((a, b) => a.order - b.order);
}

export function isSectorUnlocked(save, sectorId) {
  const sector = SECTORS[sectorId];
  if (!sector) return false;
  if (sector.missions.includes(FIRST_MISSION)) return true;
  const prev = sectorList().find((s) => s.next === sectorId);
  if (!prev) return sectorList()[0].id === sectorId;
  return !!(prev.finale && save.missions[prev.finale] && save.missions[prev.finale].cleared);
}

export function isMissionUnlocked(save, missionId) {
  const m = MISSIONS[missionId];
  if (!m) return false;
  if (missionId === FIRST_MISSION) return true;
  if (!isSectorUnlocked(save, m.sector)) return false;
  const list = SECTORS[m.sector].missions;
  const i = list.indexOf(missionId);
  if (i <= 0) return true;
  const prev = save.missions[list[i - 1]];
  return !!(prev && prev.cleared);
}

export function equipCosmetic(save, towerId, cosmeticId) {
  const out = normalizeSave(clone(save));
  if (cosmeticId !== null) {
    const c = COSMETICS[cosmeticId];
    if (!c || c.tower !== towerId || !out.cosmetics.unlocked.includes(cosmeticId)) return { ok: false, save: out };
  }
  out.cosmetics.equipped[towerId] = cosmeticId;
  return { ok: true, save: out };
}

export function updateSettings(save, patch) {
  const out = normalizeSave(clone(save));
  out.settings = { ...out.settings, ...patch };
  return out;
}
