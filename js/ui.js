// Small DOM helpers shared by every screen.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** HTML template tag that escapes every value. Wrap trusted markup with raw(). */
export function h(strings, ...vals) {
  return strings.reduce((out, s, i) => out + s + (i < vals.length ? toHtml(vals[i]) : ''), '');
}
const RAW = Symbol('raw');
export const raw = html => ({ [RAW]: String(html) });
function toHtml(v) {
  if (v == null || v === false) return '';
  if (Array.isArray(v)) return v.map(toHtml).join('');
  if (typeof v === 'object' && RAW in v) return v[RAW];
  return esc(v);
}

export const $ = (sel, root = document) => root.querySelector(sel);

/* One overlay at a time (sheet, photo viewer, ranking flow). The router closes it on every navigation,
   so nothing from the old screen stays on top of the new one. */
let activeClose = null;
export function setOverlayCloser(fn) { activeClose = fn; }
export function closeOverlay() {
  const fn = activeClose;
  activeClose = null;
  if (fn) fn(); else document.getElementById('overlay').innerHTML = '';
}

/** Star rating with a spoken label for screen readers. */
/** A small label for a tier ("Loved it"), used where v1 showed stars. */
export function tierChip(tier) {
  const label = { loved: 'Loved it', liked: 'Liked it', fine: 'It was fine', not: 'Not for me' }[tier];
  return label ? h`<span class="tierchip tier-${tier}">${label}</span>` : '';
}

let toastTimer;
export function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 2600);
}

/** Bottom sheet with buttons. Resolves with the chosen button's value, or null when dismissed. */
export function sheet({ title, body = '', buttons = [], content = '', collect = false, onOpen }) {
  closeOverlay();
  return new Promise(resolve => {
    const overlay = document.getElementById('overlay');
    const prevFocus = document.activeElement;
    overlay.innerHTML = h`<div class="scrim"><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <h2 id="sheet-title">${title}</h2>${body ? raw(h`<p>${body}</p>`) : ''}${raw(content)}
      <div class="stack">${buttons.map((b, i) => raw(h`<button class="btn block ${b.kind || 'ghost'}" data-i="${i}">${b.label}</button>`))}</div>
    </div></div>`;
    const scrim = overlay.firstElementChild;
    const close = val => {
      if (collect) {
        const fields = {};
        for (const el of scrim.querySelectorAll('input[id], textarea[id], select[id]')) fields[el.id] = el.value;
        val = { value: val, fields };
      }
      if (activeClose === dismiss) activeClose = null;
      overlay.innerHTML = '';
      document.removeEventListener('keydown', onKey);
      prevFocus?.focus?.();
      resolve(val);
    };
    const dismiss = () => close(null);
    setOverlayCloser(dismiss);
    const onKey = e => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    scrim.addEventListener('click', e => {
      if (e.target === scrim) return close(null);
      const b = e.target.closest('button[data-i]');
      if (b) close(buttons[+b.dataset.i].value);
    });
    onOpen?.(scrim);
    (scrim.querySelector('input, textarea') || scrim.querySelector('button[data-i]') || scrim).focus();
  });
}

export async function confirmSheet({ title, body, confirmLabel = 'Confirm' }) {
  return (await sheet({ title, body, buttons: [
    { label: confirmLabel, value: true, kind: 'danger' },
    { label: 'Cancel', value: false },
  ] })) === true;
}

/** Full-screen photo viewer. With onDelete, shows a Delete button that calls it. */
export function viewPhoto(url, alt = 'Photo', { onDelete } = {}) {
  closeOverlay();
  const overlay = document.getElementById('overlay');
  overlay.innerHTML = h`<div class="viewer" role="dialog" aria-modal="true" aria-label="Photo"><img src="${url}" alt="${alt}">
    <div class="viewer-bar">${onDelete ? raw('<button class="btn danger" data-act="delete">Delete photo</button>') : ''}<button class="btn ghost" data-act="close">Close</button></div></div>`;
  const v = overlay.firstElementChild;
  const close = () => { if (activeClose === close) activeClose = null; overlay.innerHTML = ''; document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  setOverlayCloser(close);
  document.addEventListener('keydown', onKey);
  v.addEventListener('click', async e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (e.target === v || act === 'close') close();
    if (act === 'delete') { close(); await onDelete(); }
  });
  v.querySelector('[data-act="close"]').focus();
}

/** Today's local date as YYYY-MM-DD (never toISOString, which is UTC). */
export function localToday(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Object URLs for photo blobs, revoked when the screen changes. */
const urls = new Set();
export function blobUrl(blob) {
  if (typeof blob === 'string') return blob;
  const u = URL.createObjectURL(blob);
  urls.add(u);
  return u;
}
export function revokeUrls() { for (const u of urls) URL.revokeObjectURL(u); urls.clear(); }
