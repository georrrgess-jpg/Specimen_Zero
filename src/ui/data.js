// UI data adapter. Loads the SIM lane's content registries (src/content/*) and save (src/state/save.js)
// when present, and fills anything missing with mock data so every screen renders.
// Everything the screens read goes through `Data`, so swapping mock -> real needs no screen changes.

import * as mock from './mockData.js';

const tryImport = async (path) => {
  try { return await import(path); } catch { return null; }
};

export const Data = {
  ready: false,
  mock: false,
  towers: {}, kit: [], creatures: {}, routes: {}, sends: {}, log: {}, feats: {}, cosmetics: {}, presets: {},
  waveSets: {}, missions: {}, sectors: [], offers: {},
  save: null,     // module (or null)
  _progress: null,
};

/** Display names in the art book's uppercase style. */
export const UPPER = (s) => String(s || '').toUpperCase();
export const TOWER_ROLE = { cryo: { role: 'FREEZE', icon: 'snow' }, bolt: { role: 'FOCUS', icon: 'target' }, mortar: { role: 'BLAST', icon: 'blast' } };
export const BRANCH_SHORT = {
  'cryo.deep_freeze': 'LONGER FREEZE', 'cryo.wide_spray': 'MORE TARGETS',
  'bolt.piercing': 'HALF ARMOR', 'bolt.rapid': 'FASTER FIRE',
  'mortar.heavy_shell': 'BIGGER BLAST', 'mortar.quake_shell': 'SLOWS SURVIVORS',
};

export async function loadData({ useMock = false } = {}) {
  Data.mock = useMock;
  const [towers, creatures, routes, sends, log, mastery, testbay, waves, contracts, missions, save] = await Promise.all([
    tryImport('../content/towers.js'), tryImport('../content/creatures.js'), tryImport('../content/routes.js'),
    tryImport('../content/sends.js'), tryImport('../content/speciesLog.js'), tryImport('../content/mastery.js'),
    tryImport('../content/testbay.js'), tryImport('../content/waves.js'), tryImport('../content/contracts.js'),
    tryImport('../content/missions.js'), useMock ? null : tryImport('../state/save.js'),
  ]);
  Data.towers = towers?.TOWERS || mock.TOWERS;
  Data.kit = towers?.STARTER_KIT || ['cryo', 'bolt', 'mortar'];
  Data.creatures = creatures?.CREATURES || mock.CREATURES;
  Data.routes = { ...mock.ROUTES, ...(routes?.ROUTES || {}) };
  Data.sends = sends?.SENDS || mock.SENDS;
  Data.log = log?.SPECIES_LOG || mock.SPECIES_LOG;
  Data.feats = mastery?.FEATS || mock.FEATS;
  Data.cosmetics = mastery?.COSMETICS || mock.COSMETICS;
  Data.presets = testbay?.TESTBAY_PRESETS || mock.PRESETS;
  Data.waveSets = waves?.WAVE_SETS || mock.WAVE_SETS;
  Data.offers = contracts?.CONTRACT_OFFERS || {};
  const ms = missions?.MISSIONS || null;
  Data.missions = ms || mock.MISSIONS;
  Data.sectors = normalizeSectors(missions?.SECTORS, Data.missions);
  Data.save = save;
  Data.ready = true;
  return Data;
}

function normalizeSectors(sectors, missions) {
  const list = sectors ? (Array.isArray(sectors) ? sectors : Object.values(sectors)) : mock.SECTORS;
  return list.map((s) => ({
    id: s.id,
    name: s.name,
    routeId: s.routeId || s.route || missions[s.missions?.[0]]?.routeId || missions[s.missions?.[0]]?.route || s.id,
    missions: s.missions || Object.values(missions).filter((m) => (m.sector || m.sectorId) === s.id).map((m) => m.id),
  }));
}

export const tower = (id) => Data.towers[id] || mock.TOWERS[id];
export const creature = (id) => Data.creatures[id] || mock.CREATURES[id] || { id, name: id };
export const mission = (id) => Data.missions[id] || null;
export const missionRoute = (id) => {
  const m = mission(id);
  return Data.routes[m?.routeId || m?.route] || Data.routes.specimen_bay;
};
export const sectorRoute = (s) => Data.routes[s.routeId] || missionRoute(s.missions[0]);
export function missionWaves(id) {
  const m = mission(id);
  const set = m?.waves && typeof m.waves === 'string' ? Data.waveSets[m.waves] : (m?.waveSet ? Data.waveSets[m.waveSet] : m?.waves);
  return Array.isArray(set) ? set : Data.waveSets.bay_full || [];
}

// ---------------- progress (save) ----------------
// Real progress is src/state/save.js (key sz.save.v1, pure mutators + writeSave). Mock/gallery progress
// lives in memory only. `progress()` is a normalized read-model for the screens; every write goes through
// save.js and re-reads it, so the screens never hold a stale copy.

function emptyProgress() {
  return { missions: {}, species: [], feats: {}, equipped: {}, unlocked: [], settings: { sfx: 1, music: 0.6, reducedFlash: false } };
}

const LEGACY_UI_KEY = 'sz.ui.v1'; // pre-save.js fallback store; migrated once, then removed

function rawSave() {
  const S = Data.save;
  if (!S?.loadSave) return null;
  let raw = S.loadSave();
  // one-time migration of settings/equips the UI stored before save.js existed
  try {
    const legacy = JSON.parse(localStorage.getItem(LEGACY_UI_KEY) || 'null');
    if (legacy) {
      if (legacy.settings) raw = S.updateSettings(raw, legacy.settings);
      localStorage.removeItem(LEGACY_UI_KEY);
      S.writeSave(raw);
    }
  } catch { /* storage blocked */ }
  return raw;
}

function writeRaw(raw) {
  try { Data.save.writeSave(raw); } catch (e) { console.warn('save failed', e); }
  Data._progress = null;
  return raw;
}

/** Normalized progress: { missions:{[id]:{cleared, stars:[b,b,b]}}, species:[ids], feats:{[id]:n},
 *  equipped:{[tower]:cosmeticId|null}, unlocked:[cosmeticId], settings } */
export function progress() {
  if (Data._progress) return Data._progress;
  if (Data.mock || !Data.save) {
    Data._progress = Data.mock ? mock.mockProgress() : emptyProgress();
    Data._progress.unlocked ||= [];
    return Data._progress;
  }
  const raw = rawSave();
  const p = emptyProgress();
  for (const [id, v] of Object.entries(raw.missions || {})) p.missions[id] = { cleared: !!v.cleared, stars: (v.stars || []).map(Boolean) };
  p.species = Object.keys(raw.log || {}).filter((k) => raw.log[k]);
  p.feats = { ...(raw.mastery || {}) };
  p.equipped = { ...(raw.cosmetics?.equipped || {}) };
  p.unlocked = [...(raw.cosmetics?.unlocked || [])];
  p.settings = { ...p.settings, ...(raw.settings || {}) };
  p.lastMission = raw.lastMission || null;
  p._raw = raw;
  Data._progress = p;
  return p;
}

export function invalidateProgress() { Data._progress = null; }

const missionOrder = () => Data.sectors.flatMap((s) => s.missions);

export function missionUnlocked(id) {
  if (!id || !Data.missions[id]) return false;
  const p = progress();
  if (p._raw && Data.save?.isMissionUnlocked) return Data.save.isMissionUnlocked(p._raw, id);
  const order = missionOrder();
  const i = order.indexOf(id);
  if (i <= 0) return i === 0;
  return !!p.missions[order[i - 1]]?.cleared;
}
export function sectorUnlocked(sector) {
  const p = progress();
  if (p._raw && Data.save?.isSectorUnlocked) return Data.save.isSectorUnlocked(p._raw, sector.id);
  return missionUnlocked(sector.missions[0]);
}

export function nextMissionId() {
  const order = missionOrder();
  return order.find((id) => missionUnlocked(id) && !progress().missions[id]?.cleared) || order.filter(missionUnlocked).pop() || order[0];
}

export function featProgress(featId) {
  const f = Data.feats[featId];
  const n = progress().feats[featId];
  const have = typeof n === 'number' ? n : (n?.count ?? 0);
  const unlocked = !!(f?.reward && progress().unlocked?.includes(f.reward)) || have >= (f?.target ?? Infinity);
  return { have: Math.min(f?.target ?? 0, have), need: f?.target ?? 0, unlocked };
}

export function setSetting(key, value) {
  if (Data.mock || !Data.save) {
    const p = progress();
    p.settings = { ...p.settings, [key]: value };
  } else {
    writeRaw(Data.save.updateSettings(rawSave(), { [key]: value }));
  }
  applySettings(progress().settings);
}

/** Equip (or unequip with null) a cosmetic. Only unlocked cosmetics can be equipped. Returns true on success. */
export function setEquipped(towerId, cosmeticId) {
  if (Data.mock || !Data.save) {
    const p = progress();
    p.equipped = { ...p.equipped, [towerId]: cosmeticId };
    return true;
  }
  const r = Data.save.equipCosmetic(rawSave(), towerId, cosmeticId);
  if (r.ok) writeRaw(r.save);
  return !!r.ok;
}

/** Record species seen during a real match right away (survives quitting or losing). */
export function recordSpecies(ids) {
  if (Data.mock || !Data.save || !ids?.length) return;
  const raw = rawSave();
  if (ids.every((id) => raw.log?.[id])) return;
  writeRaw(Data.save.recordSpecies(raw, ids));
}

export function resetSave() {
  if (!Data.mock) {
    try { localStorage.removeItem(Data.save?.SAVE_KEY || 'sz.save.v1'); localStorage.removeItem(LEGACY_UI_KEY); } catch { /* ignore */ }
    try { Data.save?._resetMemoryStore?.(); } catch { /* ignore */ }
  }
  Data._progress = Data.mock ? { ...emptyProgress() } : null;
  applySettings(progress().settings);
}

export function applySettings(s) {
  document.documentElement.classList.toggle('reduced-flash', !!s.reducedFlash);
  window.dispatchEvent(new CustomEvent('sz:settings', { detail: { ...s } }));
}

const appliedThisSession = new Set();
/** Persist a finished real match once per resultId (save.js also dedupes). Practice/Test Bay results are ignored.
 *  Returns save.js' { applied, newStars, newlyCleared, unlockedCosmetics } or null. */
export function applyMatchResult(result) {
  if (Data.mock || !Data.save || !result || result.practice || !result.complete) return null;
  if (appliedThisSession.has(result.resultId)) return { applied: false, newStars: [], newlyCleared: false, unlockedCosmetics: [] };
  appliedThisSession.add(result.resultId);
  let out = null;
  try {
    out = Data.save.applyMatchResult(rawSave(), result);
    if (out.applied || result.species?.length) writeRaw(out.save);
  } catch (e) { console.warn('save failed', e); }
  invalidateProgress();
  return out && { applied: out.applied, newStars: out.newStars, newlyCleared: out.newlyCleared, unlockedCosmetics: out.unlockedCosmetics };
}
