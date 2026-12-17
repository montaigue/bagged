// Dream courses: 5 to 10 per country (curated `dream: true`), as large picture cards (spec §7).
import { loadCourses, COUNTRY_NAME } from '../data.js';
import { pickPicture, pictureHtml, loadLicensed } from '../pictures.js';
import { store } from '../store.js';
import { link } from '../route.js';
import { h, raw, $ } from '../ui.js';
import { markSets } from './explore.js';

const ORDER = ['UK', 'FR', 'ES', 'PT'];
let current = 'FR';

export default async function dream(view) {
  const courses = (await loadCourses()).filter(c => c.dream);
  const [marks, licensed] = await Promise.all([markSets(), loadLicensed()]);
  const ownPhotos = await store.newestPhotoByCourse(courses.map(c => c.id));
  view.innerHTML = h`<div class="head"><div><h1>Dream courses</h1><p class="muted small" style="margin-top:4px">A short list of the great courses in each country, in no particular order. The other curated courses are in Explore.</p></div></div>
    <div class="chips" id="dc">${ORDER.map(k => raw(h`<button class="chip" data-k="${k}" aria-pressed="${current === k}">${COUNTRY_NAME[k] === 'United Kingdom' ? 'UK' : COUNTRY_NAME[k]}</button>`))}</div>
    <div id="dl"></div>`;
  const dl = $('#dl', view);
  function render() {
    const cs = courses.filter(c => c.country === current).sort((a, b) => a.name.localeCompare(b.name, 'en'));
    dl.innerHTML = h`<div class="dreamgrid" style="margin-top:16px">${cs.map(c => { const pic = pickPicture(c, { ownPhoto: ownPhotos.get(c.id), licensed: licensed[c.curatedId || c.id] }, 'full'); return raw(h`<a class="dream" href="${link('course', c.id)}">
        <span class="pic">${raw(pictureHtml(c, pic, { w: 400, h: 240, lazy: true }))}${marks.played.has(c.id) ? raw('<span class="flag">✓ Bagged</span>') : marks.bucket.has(c.id) ? raw('<span class="flag">♥ Bucket list</span>') : ''}</span>
        <span class="t">${c.name}</span>
        <span class="small muted" style="padding:0 14px 4px">${c.region || ''}</span>
        ${c.blurb ? raw(h`<span class="b">${c.blurb}</span>`) : ''}
        ${c.fee || c.access ? raw(h`<span class="s">${[c.fee, c.access].filter(Boolean).join(' · ')}</span>`) : ''}
      </a>`); })}</div>`;
  }
  $('#dc', view).addEventListener('click', e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    current = b.dataset.k;
    for (const x of b.parentElement.children) x.setAttribute('aria-pressed', x === b);
    render();
  });
  render();
}
