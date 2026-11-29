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
// Mock/gallery progress lives in memory; real progress comes from src/state/save.js.

function emptyProgress() {
  return { missions: {}, species: [], feats: {}, equipped: {}, settings: { sfx: 0.8, music: 0.6, reducedFlash: false } };
}

const UI_KEY = 'sz.ui.v1'; // fallback store for settings/equips until save.js exposes them

function readLocal() {
  try { return JSON.parse(localStorage.getItem(UI_KEY) || 'null'); } catch { return null; }
}
function writeLocal(p) {
  try { localStorage.setItem(UI_KEY, JSON.stringify({ settings: p.settings, equipped: p.equipped })); } catch { /* private mode */ }
}

/** Normalized progress: { missions:{[id]:{cleared, stars:[b,b,b]}}, species:[ids], feats:{[id]:n}, equipped:{[tower]:cosmeticId|null}, settings } */
export function progress() {
  if (Data._progress) return Data._progress;
  if (Data.mock) {
    Data._progress = mock.mockProgress();
    return Data._progress;
  }
  const p = emptyProgress();
  const s = Data.save;
  let raw = null;
  try { raw = s?.loadSave?.() || s?.load?.() || s?.getSave?.() || null; } catch { raw = null; }
  if (raw) {
    const ms = raw.missions || raw.campaign?.missions || {};
    for (const [id, v] of Object.entries(ms)) {
      const stars = Array.isArray(v.stars) ? v.stars.map(Boolean) : [false, false, false];
      p.missions[id] = { cleared: !!(v.cleared ?? v.clears ?? stars[0]), stars };
    }
    p.species = raw.species ? (Array.isArray(raw.species) ? raw.species : Object.keys(raw.species).filter((k) => raw.species[k])) : (raw.log?.seen || []);
    p.feats = raw.feats || raw.mastery?.feats || {};
    if (raw.equipped || raw.cosmetics?.equipped) p.equipped = { ...(raw.equipped || raw.cosmetics.equipped) };
    if (raw.settings) p.settings = { ...p.settings, ...raw.settings };
    p._raw = raw;
  }
  const local = readLocal();
  if (local?.settings) p.settings = { ...p.settings, ...local.settings };
  if (local?.equipped) p.equipped = { ...local.equipped, ...p.equipped };
  Data._progress = p;
  return p;
}

export function invalidateProgress() { Data._progress = null; }

export function missionUnlocked(id) {
  const order = Data.sectors.flatMap((s) => s.missions);
  const i = order.indexOf(id);
  if (i <= 0) return i === 0;
  return !!progress().missions[order[i - 1]]?.cleared;
}
export function sectorUnlocked(sector) { return missionUnlocked(sector.missions[0]); }

export function nextMissionId() {
  const order = Data.sectors.flatMap((s) => s.missions);
  return order.find((id) => missionUnlocked(id) && !progress().missions[id]?.cleared) || order.filter(missionUnlocked).pop() || order[0];
}

export function featProgress(featId) {
  const f = Data.feats[featId];
  const n = progress().feats[featId];
  return { have: Math.min(f?.target ?? 0, typeof n === 'number' ? n : (n?.count ?? 0)), need: f?.target ?? 0 };
}

export function setSetting(key, value) {
  const p = progress();
  p.settings = { ...p.settings, [key]: value };
  if (!Data.mock) {
    try { Data.save?.setSetting?.(key, value); } catch { /* keep local */ }
    writeLocal(p);
  }
  applySettings(p.settings);
}

export function setEquipped(towerId, cosmeticId) {
  const p = progress();
  p.equipped = { ...p.equipped, [towerId]: cosmeticId };
  if (!Data.mock) {
    try { (Data.save?.equipCosmetic || Data.save?.setEquipped)?.(towerId, cosmeticId); } catch { /* keep local */ }
    writeLocal(p);
  }
}

export function resetSave() {
  if (!Data.mock) {
    try { (Data.save?.resetSave || Data.save?.reset || Data.save?.clearSave)?.(); } catch { /* ignore */ }
    try { localStorage.removeItem('sz.save.v1'); localStorage.removeItem(UI_KEY); } catch { /* ignore */ }
  }
  Data._progress = Data.mock ? { ...emptyProgress() } : null;
  applySettings(progress().settings);
}

export function applySettings(s) {
  document.documentElement.classList.toggle('reduced-flash', !!s.reducedFlash);
  window.dispatchEvent(new CustomEvent('sz:settings', { detail: { ...s } }));
}

/** Persist a finished real match once (save.js dedupes by resultId). Practice/Test Bay results are ignored. */
export function applyMatchResult(result) {
  if (Data.mock || !result || result.practice) return null;
  let out = null;
  try { out = (Data.save?.applyMatchResult || Data.save?.applyResult)?.(result) ?? null; } catch (e) { console.warn('save failed', e); }
  invalidateProgress();
  return out;
}
