// Inline SVG icon set. All icons use currentColor so they follow text color.
const P = {
  heart: '<path d="M12 21s-7.5-4.6-9.6-9.3C1 8.4 3 4.5 6.7 4.5c2.2 0 3.6 1.2 4.3 2.4h2c.7-1.2 2.1-2.4 4.3-2.4 3.7 0 5.7 3.9 4.3 7.2C19.5 16.4 12 21 12 21z" fill="currentColor"/>',
  shield: '<path d="M12 2l8 3v6c0 5.2-3.4 9.4-8 11-4.6-1.6-8-5.8-8-11V5z" fill="currentColor"/>',
  coin: '<path d="M7 3h10l5 9-5 9H7l-5-9z" fill="currentColor"/><path d="M9 7h6l2.6 5L15 17H9l-2.6-5z" fill="rgba(0,0,0,.28)"/>',
  snow: '<g stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"><path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7"/><path d="M9 4l3 2.5L15 4M9 20l3-2.5 3 2.5M3.6 10.6l3.8-.6-1.2-3.6M20.4 13.4l-3.8.6 1.2 3.6M3.6 13.4l3.8.6-1.2 3.6M20.4 10.6l-3.8-.6 1.2-3.6"/></g>',
  target: '<g stroke="currentColor" stroke-width="2.2" fill="none"><circle cx="12" cy="12" r="7"/><path d="M12 1v6M12 17v6M1 12h6M17 12h6"/></g><circle cx="12" cy="12" r="1.8" fill="currentColor"/>',
  blast: '<path d="M2 20l3-8 2 4 2-9 3 7 2-11 2 10 3-5 1 6 2-3-1 9z" fill="currentColor"/>',
  lock: '<path d="M7 10V7a5 5 0 0110 0v3h1.5v11h-13V10zm2.5 0h5V7a2.5 2.5 0 00-5 0z" fill="currentColor"/><rect x="11" y="13.5" width="2" height="4" fill="rgba(0,0,0,.45)"/>',
  star: '<path d="M12 2.5l2.9 6.2 6.6.8-4.9 4.6 1.3 6.6L12 17.4l-5.9 3.3 1.3-6.6L2.5 9.5l6.6-.8z" fill="currentColor"/>',
  starOutline: '<path d="M12 3.6l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 17l-5.3 3 1.2-6-4.5-4.1 6-.7z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  gear: '<path d="M10.3 2h3.4l.5 2.6 1.9.8 2.2-1.5 2.4 2.4-1.5 2.2.8 1.9 2.6.5v3.4l-2.6.5-.8 1.9 1.5 2.2-2.4 2.4-2.2-1.5-1.9.8-.5 2.6h-3.4l-.5-2.6-1.9-.8-2.2 1.5-2.4-2.4 1.5-2.2-.8-1.9L2 13.7v-3.4l2.6-.5.8-1.9-1.5-2.2 2.4-2.4 2.2 1.5 1.9-.8z" fill="currentColor"/><circle cx="12" cy="12" r="3.4" fill="rgba(0,0,0,.55)"/>',
  log: '<path d="M4 3h11l5 5v13H4z" fill="currentColor"/><path d="M7 10h10M7 13.5h10M7 17h6" stroke="rgba(0,0,0,.5)" stroke-width="1.8"/>',
  trophy: '<path d="M6 3h12v3h3v2a5 5 0 01-4.6 5A6 6 0 0113 16.4V19h3v2H8v-2h3v-2.6A6 6 0 017.6 13 5 5 0 013 8V6h3zm0 5V8H5a3 3 0 001.3 2.4A8 8 0 016 8zm12 0a8 8 0 01-.3 2.4A3 3 0 0019 8z" fill="currentColor"/>',
  back: '<path d="M10 5l-7 7 7 7v-4.5h11v-5H10z" fill="currentColor"/>',
  flag: '<path d="M5 2h2v20H5z" fill="currentColor"/><path d="M8 3h12l-3 4.5L20 12H8z" fill="currentColor"/>',
  warn: '<path d="M12 2L1 21h22z" fill="currentColor"/><path d="M11 9h2v6h-2zM11 16.5h2v2h-2z" fill="rgba(0,0,0,.7)"/>',
  check: '<path d="M4 3h16l2 2v14l-2 2H4l-2-2V5z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6.5 12l3.5 3.5 7.5-7.5" fill="none" stroke="currentColor" stroke-width="2.6"/>',
  retry: '<path d="M12 4a8 8 0 107.4 11h-3.3A5 5 0 1112 7v3.5l5-5-5-5z" fill="currentColor"/>',
  play: '<path d="M6 3l15 9-15 9z" fill="currentColor"/>',
  edit: '<path d="M3 3h11v2H5v14h14v-9h2v11H3z" fill="currentColor"/><path d="M16.5 2.5l5 5-9 9H7.5v-5z" fill="currentColor"/>',
  close: '<path d="M5 3l7 7 7-7 2 2-7 7 7 7-2 2-7-7-7 7-2-2 7-7-7-7z" fill="currentColor"/>',
  pause: '<path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor"/>',
  plus: '<path d="M10.5 3h3v7.5H21v3h-7.5V21h-3v-7.5H3v-3h7.5z" fill="currentColor"/>',
  minus: '<path d="M3 10.5h18v3H3z" fill="currentColor"/>',
  biohazard: '<g fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="2.4"/><path d="M12 9.6a5 5 0 01-3-8.4M12 9.6a5 5 0 003-8.4M9.9 13.2a5 5 0 01-8.2 3.2M9.9 13.2a5 5 0 00-4.1 7M14.1 13.2a5 5 0 008.2 3.2M14.1 13.2a5 5 0 014.1 7"/></g>',
  chevrons: '<path d="M3 5l6 7-6 7h4l6-7-6-7zM11 5l6 7-6 7h4l6-7-6-7z" fill="currentColor"/>',
  bolt: '<path d="M13 2L4 14h6l-1 8 9-12h-6z" fill="currentColor"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/><path d="M15 8.5a5 5 0 010 7M17.5 6a8.5 8.5 0 010 12" stroke="currentColor" stroke-width="2" fill="none"/>',
  music: '<path d="M9 4l11-2v13.5a3 3 0 11-2-2.8V6.3L11 7.6v10a3 3 0 11-2-2.8z" fill="currentColor"/>',
  flash: '<path d="M12 2l2.2 6.8H21l-5.5 4 2.1 6.8L12 15.4l-5.6 4.2 2.1-6.8-5.5-4h6.8z" fill="currentColor"/>',
  trash: '<path d="M8 2h8v2h5v2H3V4h5zM5 8h14l-1.2 14H6.2z" fill="currentColor"/>',
};

export function icon(name, cls = '') {
  const span = document.createElement('span');
  span.innerHTML = `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[name] || ''}</svg>`;
  return span.firstChild;
}

export function slashes(n = 3) {
  const s = document.createElement('span');
  s.className = 'slashes';
  s.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < n; i++) s.append(document.createElement('i'));
  return s;
}
