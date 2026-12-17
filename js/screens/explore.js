// Explore: search and filter every course.
import { loadCourses, place } from '../data.js';
import { searchCourses } from '../logic.js';
import { courseArt } from '../art.js';
import { pickPicture, pictureHtml, loadLicensed } from '../pictures.js';
import { link } from '../route.js';
import { store } from '../store.js';
import { h, raw, $ } from '../ui.js';

export const OSM_CREDIT = '<p class="credit">Course data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL)</p>';

/** One course row (a divided list row, spec amendment 16), reused by Lists, Me, Log and Explore.
 *  picture: a pickPicture() result; without one the row shows the course artwork. Photos load lazily. */
export function courseCard(course, { played = false, bucketed = false, extra = '', picture = null } = {}) {
  return h`<a class="card" href="${link('course', course.id)}">
    <span class="thumb">${raw(picture && picture.kind !== 'art' ? pictureHtml(course, picture, { w: 128, h: 96, lazy: true }) : courseArt(course, { w: 152, h: 112 }))}</span>
    <span><span class="t">${course.name}</span><span class="s" style="display:block">${place(course)}${extra ? ' · ' + extra : ''}</span></span>
    <span class="marks">${played ? raw('<span title="Bagged" aria-label="Bagged">✓</span>') : ''}${bucketed ? raw('<span title="On your bucket list" aria-label="On your bucket list">♥</span>') : ''}</span>
  </a>`;
}

export const courseRow = courseCard;

/** Pictures for a page of rows: one photo-store read and the licensed manifest. */
export async function rowPictures(list) {
  const [own, licensed] = await Promise.all([store.newestPhotoByCourse(list.map(c => c.id)), loadLicensed()]);
  return new Map(list.map(c => [c.id, pickPicture(c, { ownPhoto: own.get(c.id), licensed: licensed[c.curatedId || c.id] }, 'thumb')]));
}

export async function markSets() {
  const [played, bucket] = await Promise.all([store.getPlayed(), store.getBucket()]);
  return { played: new Set(played.map(p => p.courseId)), bucket: new Set(bucket.map(b => b.courseId)) };
}

const NATIONS = [['', 'All'], ['England', 'England'], ['Scotland', 'Scotland'], ['Wales', 'Wales'], ['Northern Ireland', 'N. Ireland']];
const COUNTRIES = [['UK', 'UK'], ['FR', 'France'], ['ES', 'Spain'], ['PT', 'Portugal']];
const PAGE = 50;
const state = { q: '', country: 'UK', nation: '', shown: PAGE };

export default async function explore(view) {
  const courses = await loadCourses();
  const marks = await markSets();
  const hasCountries = new Set(courses.map(c => c.country)).size > 1;

  view.innerHTML = h`
    <div class="head"><h1>Explore</h1>${hasCountries ? raw('<a class="btn ghost" href="#dream">Dream courses</a>') : ''}</div>
    <a class="hubrow" href="#lists"><span class="grow"><b>Lists</b><span class="small muted" style="display:block">Editor’s picks and the lists you make</span></span>›</a>
    <a class="hubrow" href="#top100"><span class="grow"><b>Golfers’ Top 100</b><span class="small muted" style="display:block">The courses golfers love most</span></span>›</a>
    <label class="search">
      <input id="q" type="search" placeholder="Search by course or town" autocomplete="off" value="${state.q}" aria-label="Search courses"></label>
    ${hasCountries ? raw(h`<div class="chips" id="countries" style="margin-top:12px">${COUNTRIES.map(([v, l]) => raw(h`<button class="chip" data-country="${v}" aria-pressed="${state.country === v}">${l}</button>`))}</div>`) : ''}
    <div class="chips" id="nations" style="margin-top:10px">${NATIONS.map(([v, l]) => raw(h`<button class="chip" data-nation="${v}" aria-pressed="${state.nation === v}">${l}</button>`))}</div>
    <div class="row" style="margin:12px 0 10px;align-items:center;justify-content:space-between"><p class="small muted" id="count"></p>${hasCountries ? raw('<a class="small" id="maplink" href="#map">Show on map</a>') : ''}</div>
    <div class="cards" id="results"></div>
    <div id="more" style="margin-top:12px"></div>
    ${raw(OSM_CREDIT)}`;

  const results = $('#results', view), count = $('#count', view), more = $('#more', view), nations = $('#nations', view);

  const rowsHtml = async page => {
    const pics = await rowPictures(page);
    return page.map(c => courseCard(c, { played: marks.played.has(c.id), bucketed: marks.bucket.has(c.id), picture: pics.get(c.id) })).join('');
  };
  let seq = 0;
  async function render() {
    const mine = ++seq;
    nations.hidden = state.country !== 'UK';
    const list = searchCourses(courses, state.q, { country: state.country, nation: state.country === 'UK' ? state.nation : '' });
    const html = list.length ? await rowsHtml(list.slice(0, state.shown)) : '';
    if (mine !== seq) return; // a newer search finished first
    count.textContent = `${list.length.toLocaleString('en-GB')} course${list.length === 1 ? '' : 's'}`;
    results.innerHTML = list.length
      ? html
      : h`<div class="empty">No courses match “${state.q}”. Try the town name, or fewer letters.</div>`;
    more.innerHTML = list.length > state.shown ? h`<button class="btn ghost block">Show more (${list.length - state.shown} left)</button>` : '';
  }

  let timer;
  $('#q', view).addEventListener('input', e => {
    clearTimeout(timer);
    timer = setTimeout(() => { state.q = e.target.value; state.shown = PAGE; render(); }, 150);
  });
  nations.addEventListener('click', e => {
    const b = e.target.closest('[data-nation]'); if (!b) return;
    state.nation = b.dataset.nation; state.shown = PAGE;
    for (const x of nations.children) x.setAttribute('aria-pressed', x === b);
    render();
  });
  $('#countries', view)?.addEventListener('click', e => {
    const b = e.target.closest('[data-country]'); if (!b) return;
    state.country = b.dataset.country; state.nation = ''; state.shown = PAGE;
    for (const x of b.parentElement.children) x.setAttribute('aria-pressed', x === b);
    for (const x of nations.children) x.setAttribute('aria-pressed', x.dataset.nation === '');
    render();
  });
  more.addEventListener('click', async () => {
    // Append only the next page instead of re-rendering everything already shown.
    const list = searchCourses(courses, state.q, { country: state.country, nation: state.country === 'UK' ? state.nation : '' });
    results.insertAdjacentHTML('beforeend', await rowsHtml(list.slice(state.shown, state.shown + PAGE)));
    state.shown += PAGE;
    more.innerHTML = list.length > state.shown ? h`<button class="btn ghost block">Show more (${list.length - state.shown} left)</button>` : '';
  });
  render();
}

export const exploreState = state;
