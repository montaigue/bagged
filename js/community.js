// Sample community data for the demo (friends, ratings, tips). Everything shown from here carries a "Sample" badge.
import { communityScore, fmtScore, CATEGORIES } from './logic.js';
import { store } from './store.js';
import { h, raw, fmtDate, tierChip } from './ui.js';
import { link } from './route.js';
import { extendCoursePage } from './screens/course.js';

let samplePromise;
export function loadSample() {
  if (!samplePromise) samplePromise = fetch('data/sample.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
  return samplePromise;
}

export const SAMPLE = raw('<span class="badge sample" title="Invented example data for the demo">Sample</span>');
const k = n => (n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(n));

extendCoursePage(async (course, ctx) => {
  const sample = await loadSample();
  if (!sample) return '';
  const mine = (await store.getRatings()).find(r => r.courseId === course.id) || null;
  const s = communityScore(course.id, sample, mine);
  const reviews = sample.friends.flatMap(f => f.rounds.filter(r => r.courseId === course.id).map(r => ({ ...r, name: f.name, friendId: f.id })));
  const tips = sample.tips?.[course.id] || [];
  let out = '';
  if (!s.sample && !s.count) out += h`<div class="section"><div class="sh"><h2>Golfers say</h2></div><p class="muted">Not rated yet.</p></div>`;
  if (s.sample || s.count) {
    const cats = CATEGORIES.filter(c => s.cats[c.id] != null);
    out += h`<div class="section"><div class="sh"><h2>Golfers say</h2>${s.sample ? SAMPLE : ''}</div>
      <div class="stats" style="margin:0">
        <div class="stat"><b>${s.score != null ? fmtScore(s.score) : '–'}</b><span>${s.count === 0 ? 'Not rated yet' : s.count < 5 ? `from ${s.count} rating${s.count === 1 ? '' : 's'}` : 'out of 10'}</span></div>
        <div class="stat"><b>${k(s.bagged)}</b><span>bagged it</span></div>
        <div class="stat"><b>${k(s.dreaming)}</b><span>dream of it</span></div>
      </div>
      ${cats.length ? raw(h`<dl class="facts catavg">${cats.map(c => raw(h`<dt>${c.label}</dt><dd class="tnum">${s.cats[c.id].toFixed(1)} / 5</dd>`))}</dl>`) : ''}</div>`;
  }
  if (reviews.length) {
    out += h`<div class="section"><div class="sh"><h2>Reviews</h2>${SAMPLE}</div><div class="rows">${reviews.map(r => raw(h`<a href="${link('friend', r.friendId)}">
      <span class="avatar" aria-hidden="true">${r.name[0]}</span><span class="grow"><b>${r.name}</b> ${raw(tierChip(r.tier))}
      ${r.review ? raw(h`<span style="display:block;color:var(--ink2)">${r.review}</span>`) : ''}<span class="small muted" style="display:block">${fmtDate(r.date)}</span></span></a>`))}</div></div>`;
  }
  if (tips.length) {
    out += h`<div class="section"><div class="sh"><h2>Tips from golfers</h2>${SAMPLE}</div>${tips.map(t => raw(h`<p class="notice" style="margin-bottom:8px">${t}</p>`))}</div>`;
  }
  return out;
}, 10);
