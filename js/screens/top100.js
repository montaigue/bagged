// #top100: Golfers' Top 100 (default tab) and Our Top 100 (empty until the founder supplies data/our-top100.json).
import { loadCourses, courseById, place } from '../data.js';
import { topCourses, ballot, rankRatings } from '../logic.js';
import { store } from '../store.js';
import { h, raw, $ } from '../ui.js';
import { loadSample } from '../community.js';
import { rowPictures } from './explore.js';
import { pictureHtml } from '../pictures.js';
import { VOTE_NOTE } from './me.js';
import { link } from '../route.js';

let tab = 'golfers';
const SAMPLE_LINE = 'Demo: built from sample golfers and you. Real rankings start with the beta.';

export default async function top100(view, _p, isCurrent) {
  view.innerHTML = h`<div class="head"><h1>Top 100</h1></div>
    <div class="chips" role="tablist" id="tabs">
      <button class="chip" role="tab" data-tab="golfers" aria-selected="${tab === 'golfers'}" aria-pressed="${tab === 'golfers'}">Golfers’ Top 100</button>
      <button class="chip" role="tab" data-tab="ours" aria-selected="${tab === 'ours'}" aria-pressed="${tab === 'ours'}">Our Top 100</button></div>
    <div id="panel" role="tabpanel" style="margin-top:12px"><div class="divrows">${raw(Array.from({ length: 10 }, () => '<div class="skel"><span></span></div>').join(''))}</div></div>`;
  $('#tabs', view).addEventListener('click', e => {
    const b = e.target.closest('[data-tab]'); if (!b) return;
    tab = b.dataset.tab;
    for (const x of b.parentElement.children) { x.setAttribute('aria-selected', x === b); x.setAttribute('aria-pressed', x === b); }
    render();
  });
  let courses, sample, ratings, ours;
  try {
    [courses, sample, ratings, ours] = await Promise.all([loadCourses(), loadSample(), store.getRatings(), fetch('data/our-top100.json').then(r => (r.ok ? r.json() : [])).catch(() => [])]);
  } catch (e) { sample = null; }
  if (!isCurrent()) return;

  async function render() {
    const panel = $('#panel', view);
    if (tab === 'ours') {
      panel.innerHTML = ours?.length
        ? h`<div class="divrows">${ours.map((id, i) => courseById(id)).filter(Boolean).map((c, i) => raw(h`<a href="${link('course', c.id)}"><span class="row-rank">${i + 1}</span><span class="grow"><span class="t">${c.name}</span><span class="s" style="display:block">${place(c)}</span></span></a>`))}</div>`
        : h`<div class="empty"><b>Editor’s Top 100 · Coming soon</b><p class="small" style="margin-top:6px">Our own pick of the hundred best courses in the UK and nearby Europe, with why each one made it.</p></div>`;
      return;
    }
    if (!sample?.golfers || !courses) { panel.innerHTML = h`<div class="empty">Top 100 unavailable right now. Check your signal and try again.</div>`; return; }
    const mine = new Set(ballot(rankRatings(ratings)));
    const rows = topCourses(sample.golfers, [...mine], id => courseById(id)?.name || id, 100).filter(r => courseById(r.courseId));
    const pics = await rowPictures(rows.map(r => courseById(r.courseId)));
    if (!isCurrent() || tab !== 'golfers') return;
    panel.innerHTML = h`<p class="sample-line">${SAMPLE_LINE}</p>
      <div class="divrows">${rows.map((r, i) => { const c = courseById(r.courseId); return raw(h`<a href="${link('course', c.id)}">
        <span class="row-rank">${i + 1}</span><span class="t100pic">${raw(pictureHtml(c, pics.get(c.id), { w: 96, h: 72, lazy: true }))}</span>
        <span class="grow"><span class="t">${c.name}${mine.has(c.id) ? raw(' <span class="tierchip">Yours</span>') : ''}</span><span class="s" style="display:block">${place(c)} · in ${r.voters} golfer${r.voters === 1 ? '’s' : 's’'} top 10${r.voters === 1 ? '' : 's'}</span></span>
        <span class="row-right">${r.points}<span class="small muted" style="display:block">pts</span></span></a>`); })}</div>
      <p class="small muted" style="margin-top:10px">${VOTE_NOTE} A golfer’s #1 earns 10 points, down to 1 point for #10.</p>`;
  }
  render();
}
