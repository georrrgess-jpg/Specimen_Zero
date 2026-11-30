// Shared Playwright helpers for the e2e suites and tools/compare.mjs.
// Every game action goes through a real touch tap (page.touchscreen.tap) on a DOM control or a canvas pad;
// page.evaluate is only used to READ state (window.SZ.ctl.match.view(), renderer layout, localStorage).
import { createRequire } from 'node:module';

const require = createRequire('/opt/node22/lib/node_modules/');
export const { chromium } = require('playwright');

export const SAVE_KEY = 'sz.save.v1';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Open a touch-emulating landscape page. `notch` adds simulated safe-area insets (html.notch-sim). */
export async function openPage(browser, { width, height, dpr = 1, storageState, errors = [] } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: true, isMobile: false, storageState });
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const url = m.location()?.url || '';
    if (/Failed to load resource/.test(m.text()) && /\/assets\//.test(url)) return; // optional art probes
    errors.push(`[${width}x${height}] console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`[${width}x${height}] pageerror: ${e.message}`));
  return { context, page };
}

export async function boot(page, base, query = '') {
  await page.goto(`${base}/index.html${query}`);
  await page.waitForSelector('body[data-ready="1"]', { timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
}

/** Real touch tap on the centre of a visible element. Returns false if the element is missing. */
export async function tap(page, selector, { timeout = 4000, nth = 0 } = {}) {
  const loc = page.locator(selector).nth(nth);
  const until = Date.now() + timeout;
  for (let i = 0; i < 4; i++) {
    try { await loc.waitFor({ state: 'visible', timeout: Math.max(50, until - Date.now()) }); } catch (e) { if (process.env.SZ_DEBUG) console.log('tap wait failed', selector, e.message.split('\n')[0]); return false; }
    const box = await loc.boundingBox({ timeout: 1000 }).catch(() => null); // element may be re-rendered between the two calls
    if (box) { await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2); return true; }
  }
  return false;
}

export async function mustTap(page, selector, opts) {
  if (await tap(page, selector, opts)) return;
  const info = await page.evaluate(async (s) => {
    let muts = 0; const mo = new MutationObserver((l) => { muts += l.length; }); mo.observe(document.querySelector('#app'), { childList: true, subtree: true });
    await new Promise((r) => setTimeout(r, 500)); mo.disconnect();
    const e = document.querySelector(s); const b = e?.getBoundingClientRect();
    return { screen: document.documentElement.dataset.screen, n: document.querySelectorAll(s).length, muts, box: b && [b.x, b.y, b.width, b.height], modal: document.querySelector('.modal')?.innerText };
  }, selector).catch((e) => ({ err: e.message }));
  await page.screenshot({ path: 'shots/gameplay/_failure.png' }).catch(() => {});
  throw new Error(`no tappable ${selector} ${JSON.stringify(info)}`);
}

export async function screen(page) { return page.evaluate(() => document.documentElement.dataset.screen); }
export async function waitScreen(page, id, timeout = 15000) {
  await page.waitForFunction((s) => document.documentElement.dataset.screen === s && document.querySelector(`.screen-${s}`), id, { timeout });
}

/** Wait until the match controller + renderer are live. */
export async function waitMatch(page, timeout = 15000) {
  await page.waitForFunction(() => window.SZ?.ctl?.renderer?.layout && window.SZ.ctl.view, null, { timeout });
}

export async function view(page) {
  return page.evaluate(() => {
    const c = window.SZ?.ctl;
    if (!c) return null;
    const v = c.match.view();
    const b = v.boards[0];
    return {
      mode: v.mode, phase: v.phase, wave: v.wave, outcome: v.outcome, missionId: v.missionId,
      credits: b.credits, lives: b.lives, maxLives: b.maxLives,
      towers: b.towers.map((t) => ({ uid: t.uid, towerId: t.towerId, padId: t.padId, branch: t.branch })),
      pads: b.pads.map((p) => ({ id: p.id, towerUid: p.towerUid })),
      enemies: b.enemies.length, offer: b.contract?.offer && !b.contract.offer.answered ? b.contract.offer : null,
      active: b.contract?.active || null, pane: document.querySelector('#match-layout')?.dataset.pane,
      ui: { selectedCard: c.ui.selectedCard, pendingPad: c.ui.pendingPad, selectedTower: c.ui.selectedTower },
    };
  });
}

/** Viewport css px of a pad centre (or of a tower body, which rises above its pad). */
export async function padPoint(page, padId, { tower = false } = {}) {
  return page.evaluate(({ padId, tower }) => {
    const r = window.SZ.ctl.renderer;
    const p = r.padScreen(padId);
    const cr = r.canvas.getBoundingClientRect();
    return { x: cr.left + p.x, y: cr.top + p.y - (tower ? 0.45 * r.layout.scale : 0) };
  }, { padId, tower });
}

export async function tapPad(page, padId, opts) {
  const p = await padPoint(page, padId, opts);
  await page.touchscreen.tap(p.x, p.y);
}

export async function lastToast(page) {
  return page.evaluate(() => [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | '));
}

export async function readSave(page) { return page.evaluate((k) => localStorage.getItem(k), SAVE_KEY); }

export function pct(arr, p) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
}
