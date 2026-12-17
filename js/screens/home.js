// Home, in two states (spec amendment 10).
// Playing: wordmark, course + "Hole 8 · +3", one full-width "Resume round". Idle: wordmark, Score a round,
// Log a past round, course of the day, short ranked lists, friends. At most 5 sections; no swipe rails.
import { loadCourses, courseById, place } from '../data.js';
import { communityScore, friendActivity, todaysFeatured, valueWord, cardTotals, fmtVsPar, topCourses, ballot, rankRatings } from '../logic.js';
import { pickPicture, pictureHtml, loadLicensed } from '../pictures.js';
import { store } from '../store.js';
import { h, raw, fmtDate, tierChip } from '../ui.js';
import { loadSample, SAMPLE } from '../community.js';
import { starterLists } from './lists.js';
import { link } from '../route.js';

const k = n => (n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(n));
const WORDMARK = '<a class="wordmark" href="#home" aria-label="Bagged home">Bagged</a>';

function playing(draft) {
  const t = cardTotals(draft);
  const hole = (draft.current ?? 0) + 1;
  return h`<div class="homeplay">${raw(WORDMARK)}
    <p class="small muted" style="margin-top:18px">Round in progress</p>
    <h1 style="margin-top:4px">${draft.courseName}</h1>
    <p class="playline tnum">Hole ${hole}${t.scoredCount ? ` · ${fmtVsPar(t.vsPar)}` : ''}<span class="small muted"> · ${t.scoredCount} of ${draft.holes} scored</span></p>
    <a class="btn primary block resume" href="#score">Resume round</a></div>`;
}

const rankRow = (i, c, right) => h`<a href="${link('course', c.id)}"><span class="row-rank">${i + 1}</span><span class="grow"><span class="t">${c.name}</span><span class="s" style="display:block">${place(c)}</span></span><span class="row-right">${right}</span></a>`;

export default async function home(view, _p, isCurrent) {
  const draft = await store.getDraft();
  if (draft && !isCurrent()) return;
  let courses = null;
  try { courses = await loadCourses(); } catch (e) {
    if (draft) { view.innerHTML = playing(draft); return; } // Resume works without the course list
    throw e;
  }
  const [profile, following, sample, picks, rounds, licensed, ratings] = await Promise.all([
    store.getProfile(), store.getFollowing(), loadSample(), starterLists(), store.getRounds(), loadLicensed(), store.getRatings()]);
  if (!isCurrent()) return;
  const curated = courses.filter(c => c.curated);
  const dreamPool = curated.filter(c => c.dream || c.country !== 'UK').sort((a, b) => a.id.localeCompare(b.id));
  const dreamIds = picks.find(l => l.id === 'starter-continental-dreams')?.courseIds || [];
  const featuredPool = dreamIds.map(courseById).filter(Boolean);
  const featured = todaysFeatured(featuredPool.length ? featuredPool : dreamPool);
  const myRating = id => ratings.find(r => r.courseId === id) || null;
  const stat = c => communityScore(c.id, sample, myRating(c.id));
  const top3 = sample?.golfers ? topCourses(sample.golfers, ballot(rankRatings(ratings)), id => courseById(id)?.name || id, 3).filter(r => courseById(r.courseId)) : [];
  const popular = curated.filter(c => c.country === 'UK').map(c => ({ c, s: stat(c) })).sort((a, b) => b.s.bagged - a.s.bagged).slice(0, 5);
  const value = curated.map(c => ({ c, s: stat(c) })).filter(x => x.s.cats.value != null && x.s.count >= 3).sort((a, b) => b.s.cats.value - a.s.cats.value || b.s.score - a.s.score).slice(0, 5);
  const activity = friendActivity(sample, following, 5).filter(a => courseById(a.courseId));
  const suggestions = (sample?.friends || []).filter(f => !following.includes(f.id));
  const fs = featured ? stat(featured) : null;
  const own = featured ? (await store.newestPhotoByCourse([featured.id])).get(featured.id) : null;
  const pic = featured ? pickPicture(featured, { ownPhoto: own, licensed: licensed[featured.curatedId || featured.id] }, 'full') : null;
  if (!isCurrent()) return;

  view.innerHTML = h`
    ${draft ? raw(playing(draft)) : raw(h`<div class="homeidle">${raw(WORDMARK)}
      <a class="btn primary block" href="#score" style="margin-top:16px">${rounds.length ? 'Score a round' : 'Score your first round'}</a>
      <a class="btn block" href="#log" style="margin-top:10px">Log a past round</a></div>`)}

    ${featured ? raw(h`<div class="section"><div class="sh"><h2>Course of the day</h2>${fs?.sample ? SAMPLE : ''}</div>
      <a class="daycard" href="${link('course', featured.id)}"><span class="pic">${raw(pictureHtml(featured, pic, { w: 600, h: 300 }))}</span>
      <span class="caption"><span class="t">${featured.name}</span><span class="s">${place(featured)}${fs?.sample ? ` · ${k(fs.dreaming)} dream of it` : ''}</span></span></a>
      <a href="#dream" class="small" style="display:inline-block;margin-top:8px;min-height:32px">All dream courses ›</a></div>`) : ''}

    ${top3.length ? raw(h`<div class="section"><div class="sh"><h2>Golfers’ Top 100</h2><a href="#top100">See all</a></div>
      <div class="divrows">${top3.map((r, i) => raw(rankRow(i, courseById(r.courseId), `${r.points} pts`)))}</div></div>`) : ''}

    <div class="section"><div class="sh"><h2>Popular in the UK</h2>${SAMPLE}</div>
      <div class="divrows">${popular.map(({ c, s }, i) => raw(rankRow(i, c, `${k(s.bagged)} bagged`)))}</div></div>

    <div class="section"><div class="sh"><h2>Best value</h2>${SAMPLE}</div>
      <div class="divrows">${value.map(({ c, s }, i) => raw(rankRow(i, c, valueWord(s.cats.value))))}</div></div>

    <div class="section"><div class="sh"><h2>Friends this week</h2>${SAMPLE}</div>
      ${activity.length ? raw(h`<div class="divrows">${activity.map(a => { const c = courseById(a.courseId); return raw(h`<a href="${link('course', c.id)}"><span class="avatar" aria-hidden="true">${a.name[0]}</span>
        <span class="grow"><b>${a.name}</b> bagged <b>${c.name}</b> ${raw(tierChip(a.tier))}${a.review ? raw(h`<span class="small" style="display:block;color:var(--ink2)">“${a.review}”</span>`) : ''}<span class="small muted" style="display:block">${fmtDate(a.date)}</span></span></a>`); })}</div>`)
        : raw(h`<div class="empty">Follow golfers to see where they play. Real friends arrive with the beta; for now, try these sample golfers.</div>`)}
      ${suggestions.length ? raw(h`<div class="chips" style="margin-top:10px">${suggestions.map(f => raw(h`<a class="chip" href="${link('friend', f.id)}" style="text-decoration:none;display:inline-flex;align-items:center">${f.name} · follow</a>`))}</div>`) : ''}
    </div>
    <p class="small muted section" style="text-align:center">Hi ${profile?.name || 'there'}. Sample data is invented to show how the app will feel with friends and ratings.</p>`;
}
