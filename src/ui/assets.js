// Art lookup with graceful fallback: a vector placeholder renders immediately and is swapped
// for the real sprite once it loads. Missing files never produce broken-image icons.
// When ART agents drop new files into assets/, the next load picks them up automatically.

const ALIASES = {
  // towers
  cryo: ['cryo', 'cryo_jet'],
  cryo_jet: ['cryo_jet', 'cryo'],
  bolt: ['bolt', 'bolt_array'],
  bolt_array: ['bolt_array', 'bolt'],
  mortar: ['mortar', 'seismic_mortar'],
  seismic_mortar: ['seismic_mortar', 'mortar'],
  // creatures
  skitter: ['skitter'],
  hull_crawler: ['crawler', 'hull_crawler'],
  crawler: ['crawler', 'hull_crawler'],
  splitjaw: ['splitjaw'],
  splitjaw_offspring: ['splitjaw_offspring', 'offspring', 'splitjaw_spawn'],
  offspring: ['offspring', 'splitjaw_offspring'],
  breach_titan: ['titan_closed', 'breach_titan', 'titan'],
  titan: ['titan_closed', 'breach_titan'],
  breach_titan_open: ['titan_open'],
};

const DIRS = {
  tower: ['assets/towers/'],
  creature: ['assets/creatures/'],
  portrait: ['assets/creatures/'],
};

const resolved = new Map(); // key -> Promise<string|null>

function probe(url) {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => res(img.naturalWidth > 0 ? url : null);
    img.onerror = () => res(null);
    img.src = url;
  });
}

export async function firstAvailable(urls) {
  for (const u of urls) {
    // eslint-disable-next-line no-await-in-loop
    if (await probe(u)) return u;
  }
  return null;
}

const HERO = { breach_titan: 'titan', hull_crawler: 'crawler' };

function candidates(kind, id, variant) {
  const names = ALIASES[id] || [id];
  const out = [];
  for (const ext of ['png', 'webp']) {
    for (const dir of DIRS[kind] || [`assets/${kind}/`]) {
      if (variant) {
        for (const n of names) out.push(`${dir}${n}_${variant}.${ext}`);
      } else if (kind === 'portrait') {
        out.push(`${dir}${HERO[id] || id}_hero.${ext}`);
      } else {
        for (const n of names) out.push(`${dir}${n}.${ext}`);
      }
    }
  }
  return out;
}

/** Equipped cosmetic id ('cryo_glacier_finish') -> sprite variant suffix ('glacier_finish'). */
const COSMETIC_FILE = { bolt_arc_finish: 'bolt_ember_finish', mortar_tremor_finish: 'mortar_void_finish' };
export function cosmeticVariant(towerId, cosmeticId) {
  return cosmeticId ? String(COSMETIC_FILE[cosmeticId] || cosmeticId).replace(`${towerId}_`, '') : undefined;
}

export function resolveArt(kind, id, variant) {
  const key = `${kind}:${id}:${variant || ''}`;
  if (!resolved.has(key)) {
    let p;
    if (variant) {
      // variant falls back to the base sprite (with a CSS tint) so equipping never blanks the preview
      p = firstAvailable(candidates(kind, id, variant));
    } else if (kind === 'portrait') {
      p = firstAvailable(candidates('portrait', id)).then((u) => u || firstAvailable(candidates('creature', id)));
    } else {
      p = firstAvailable(candidates(kind, id)).then((u) => u || (kind === 'tower' ? firstAvailable(rawTower(id)) : null));
    }
    resolved.set(key, p);
  }
  return resolved.get(key);
}

// Early reference renders live in assets/raw/test (style-bible examples); use them until curated art lands.
function rawTower(id) {
  const base = { cryo_jet: 'cryo', bolt_array: 'bolt', seismic_mortar: 'mortar' }[id] || id;
  return [`assets/raw/test/${base}.png`];
}

/**
 * sprite('creature', 'splitjaw', {variant, cls, alt}) -> <span class="spr"> with placeholder, upgraded to <img> on load.
 */
export function sprite(kind, id, opts = {}) {
  const wrap = document.createElement('span');
  wrap.className = `spr spr-${kind} ${opts.cls || ''}`;
  wrap.dataset.art = `${kind}:${id}${opts.variant ? ':' + opts.variant : ''}`;
  wrap.innerHTML = placeholderSvg(kind === 'portrait' ? 'creature' : kind, id);
  wrap.setAttribute('role', 'img');
  wrap.setAttribute('aria-label', opts.alt || id.replace(/_/g, ' '));
  resolveArt(kind, id, opts.variant).then((url) => {
    if (!url && opts.variant) {
      // no dedicated variant art yet: show base sprite with the variant tint class
      wrap.classList.add(`variant-${opts.variant}`);
      return resolveArt(kind, id).then((u) => u && swap(wrap, u));
    }
    if (url) swap(wrap, url);
    return null;
  });
  return wrap;
}

function swap(wrap, url) {
  const img = new Image();
  img.className = 'sprite';
  img.alt = '';
  img.decoding = 'async';
  img.draggable = false;
  img.src = url;
  wrap.replaceChildren(img);
  wrap.classList.add('loaded');
}

/** Apply a scene background (webp/png) to an element via --scene; CSS fallback stays otherwise. */
export function applyScene(el, name) {
  const key = `scene:${name}`;
  if (!resolved.has(key)) {
    resolved.set(key, firstAvailable([`assets/scenes/${name}.webp`, `assets/scenes/${name}.png`, `assets/scenes/${name}.jpg`]));
  }
  resolved.get(key).then((url) => {
    if (url) {
      el.style.setProperty('--scene', `url("${new URL(url, document.baseURI).href}")`);
      el.classList.add('has-art');
    }
  });
  return el;
}

// ---------- vector placeholders (silhouette-correct, palette-correct) ----------
const OUT = '#0B1420';
function placeholderSvg(kind, id) {
  const base = String(id).replace(/^(cryo_jet)$/, 'cryo').replace(/^(bolt_array)$/, 'bolt').replace(/^(seismic_mortar)$/, 'mortar');
  const body = SHAPES[base] || (kind === 'tower' ? SHAPES.tower : SHAPES.unknown);
  return `<svg class="sprite-ph" viewBox="0 0 100 100" aria-hidden="true">${body}</svg>`;
}

const pad = `<path d="M14 78l14-10h44l14 10-14 10H28z" fill="#2A3A4D" stroke="${OUT}" stroke-width="3"/><path d="M22 78l8-6h40l8 6-8 6H30z" fill="none" stroke="#FFBA49" stroke-width="2.4" stroke-dasharray="5 4"/>`;
const SHAPES = {
  cryo: `${pad}<rect x="32" y="40" width="30" height="32" rx="3" fill="#5E7690" stroke="${OUT}" stroke-width="3"/><rect x="56" y="44" width="30" height="14" rx="4" fill="#43576D" stroke="${OUT}" stroke-width="3"/><circle cx="86" cy="51" r="6" fill="#54E4FF" stroke="${OUT}" stroke-width="2.5"/><rect x="22" y="46" width="9" height="22" rx="4" fill="#54E4FF" stroke="${OUT}" stroke-width="2.5"/><path d="M47 49v14M41 52l12 8M41 60l12-8" stroke="#54E4FF" stroke-width="2.4"/>`,
  bolt: `${pad}<rect x="34" y="50" width="32" height="22" rx="3" fill="#43576D" stroke="${OUT}" stroke-width="3"/><g fill="#5E7690" stroke="${OUT}" stroke-width="2.5"><rect x="38" y="34" width="40" height="8" rx="3"/><rect x="38" y="43" width="40" height="8" rx="3"/><rect x="30" y="38" width="10" height="16" rx="2"/></g><g fill="#54E4FF"><circle cx="78" cy="38" r="2.6"/><circle cx="78" cy="47" r="2.6"/></g>`,
  mortar: `${pad}<path d="M32 74V52l8-6h20l8 6v22z" fill="#5E7690" stroke="${OUT}" stroke-width="3"/><path d="M40 52l6-30h16l-2 30z" fill="#43576D" stroke="${OUT}" stroke-width="3"/><ellipse cx="54" cy="22" rx="9" ry="4" fill="#0B1420" stroke="#7F90A3" stroke-width="2"/><rect x="44" y="60" width="12" height="7" fill="#FFBA49" stroke="${OUT}" stroke-width="2"/>`,
  tower: `${pad}<rect x="34" y="40" width="32" height="32" fill="#43576D" stroke="${OUT}" stroke-width="3"/>`,
  skitter: `<ellipse cx="50" cy="82" rx="28" ry="5" fill="rgba(0,0,0,.35)"/><g stroke="${OUT}" stroke-width="3.5" fill="none" stroke-linecap="round"><path d="M40 62L22 52 12 74M44 66L28 66 20 84M58 62l18-10 10 22M56 66h16l8 18"/></g><g stroke="#1B2230" stroke-width="2" fill="none"><path d="M40 62L22 52 12 74M58 62l18-10 10 22"/></g><ellipse cx="50" cy="62" rx="15" ry="11" fill="#1B2230" stroke="${OUT}" stroke-width="3"/><path d="M38 56l-6-18 12 14zM48 52l2-20 6 20zM58 54l12-14-6 18z" fill="#B5F23D" stroke="${OUT}" stroke-width="2.4"/>`,
  splitjaw: `<ellipse cx="50" cy="84" rx="38" ry="5" fill="rgba(0,0,0,.35)"/><path d="M8 66c10 0 18-4 26-10 10-8 24-10 36-6l14-4 8 6-6 4 6 4-10 2-8 6 2 14h-6l-4-12-14 2 2 12h-6l-4-14C26 70 16 72 8 66z" fill="#9B6BE8" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/><path d="M34 54c4-14 14-22 30-24-8 6-14 14-16 22zM50 50c6-12 16-18 30-18-8 6-14 12-18 20z" fill="#B5F23D" stroke="${OUT}" stroke-width="2.6" stroke-linejoin="round"/><circle cx="82" cy="52" r="1.8" fill="#FFBA49"/>`,
  splitjaw_offspring: `<ellipse cx="50" cy="80" rx="26" ry="4" fill="rgba(0,0,0,.35)"/><path d="M20 66c8 0 12-3 18-7 8-5 17-6 25-4l9-3 6 4-4 3 4 3-7 1-5 4 1 9h-4l-3-8-10 1 1 8h-4l-3-9c-9 2-17 1-24-2z" fill="#9B6BE8" stroke="${OUT}" stroke-width="3"/><path d="M40 57c3-9 9-14 19-16-5 4-9 9-10 14z" fill="#B5F23D" stroke="${OUT}" stroke-width="2.2"/>`,
  hull_crawler: `<ellipse cx="50" cy="84" rx="40" ry="6" fill="rgba(0,0,0,.35)"/><g stroke="${OUT}" stroke-width="4" fill="none" stroke-linecap="round"><path d="M26 66L12 76l-2 10M34 70l-8 16M66 70l8 16M74 66l14 10 2 10M22 60L8 64M78 60l14 4"/></g><g fill="#FF8A2A"><circle cx="12" cy="76" r="2.8"/><circle cx="88" cy="76" r="2.8"/><circle cx="26" cy="86" r="2.4"/><circle cx="74" cy="86" r="2.4"/></g><path d="M16 64c2-20 16-32 34-32s32 12 34 32c-10 6-22 8-34 8s-24-2-34-8z" fill="#5C6878" stroke="${OUT}" stroke-width="3"/><path d="M28 46l12 6 10-12 10 12 12-6M22 58l14 2 14-6 14 6 14-2" fill="none" stroke="${OUT}" stroke-width="2.2"/><path d="M42 36l8-4 8 4" stroke="#8C99AA" stroke-width="2" fill="none"/>`,
  breach_titan: `<ellipse cx="50" cy="88" rx="44" ry="6" fill="rgba(0,0,0,.4)"/><path d="M10 74c0-24 14-48 40-50 22-2 38 12 42 30l-4 10 4 12-14 2-2 10h-10l-2-10H38l-2 10H26l-2-10c-8 0-14-2-14-4z" fill="#6A4AA6" stroke="${OUT}" stroke-width="3"/><path d="M20 44l6-16 8 12 6-18 8 14 8-16 6 16 10-10-2 18" fill="#4E3780" stroke="${OUT}" stroke-width="2.6" stroke-linejoin="round"/><circle cx="62" cy="60" r="9" fill="#FFBA49" stroke="${OUT}" stroke-width="2.6"/><circle cx="62" cy="60" r="4" fill="#FFF1C9"/><circle cx="84" cy="48" r="2" fill="#FFBA49"/>`,
  unknown: `<ellipse cx="50" cy="84" rx="34" ry="5" fill="rgba(0,0,0,.35)"/><path d="M14 72c4-24 18-36 36-36s32 12 36 36z" fill="#1B2533" stroke="#43576D" stroke-width="3"/><text x="50" y="68" text-anchor="middle" font-size="26" font-weight="700" fill="#43576D" font-family="sans-serif">?</text>`,
};
SHAPES.offspring = SHAPES.splitjaw_offspring;
SHAPES.crawler = SHAPES.hull_crawler;
SHAPES.titan = SHAPES.breach_titan;
