// Sample golfer profile: #friend-<id>
import { loadCourses, courseById, coursesById, place } from '../data.js';
import { store } from '../store.js';
import { h, raw, $, toast, fmtDate, tierChip } from '../ui.js';
import { loadSample, SAMPLE } from '../community.js';
import { link } from '../route.js';

export default async function friend(view, id, isCurrent) {
  await loadCourses();
  const [sample, following] = await Promise.all([loadSample(), store.getFollowing()]);
  if (!isCurrent()) return;
  const f = sample?.friends.find(x => x.id === id);
  if (!f) {
    view.innerHTML = h`<div class="empty" style="margin-top:40px"><h2>Golfer not found</h2><a class="btn" href="#home">Home</a></div>`;
    return;
  }
  const rounds = f.rounds.filter(r => courseById(r.courseId)).sort((a, b) => b.date.localeCompare(a.date));
  const byId = coursesById();
  const countries = new Set(rounds.map(r => byId[r.courseId]?.country)).size;
  const home = f.homeCourseId && courseById(f.homeCourseId);
  const isFollowing = following.includes(f.id);
  view.innerHTML = h`<div class="head"><a class="back" href="#home">‹ Home</a>${SAMPLE}</div>
    <div class="head"><div style="display:flex;gap:12px;align-items:center"><span class="avatar" style="width:52px;height:52px;font-size:22px">${f.name[0]}</span>
      <div><h1>${f.name}</h1><p class="small muted">Handicap ${f.handicap}${home ? ` · Home: ${home.name}` : ''}</p></div></div></div>
    <button class="btn ${isFollowing ? '' : 'primary'} block" id="follow" aria-pressed="${isFollowing}">${isFollowing ? 'Following' : 'Follow'}</button>
    <div class="stats"><div class="stat"><b>${rounds.length}</b><span>courses</span></div><div class="stat"><b>${countries}</b><span>countries</span></div></div>
    <div class="section"><div class="sh"><h2>Recent rounds</h2></div><div class="rows">${rounds.map(r => { const c = courseById(r.courseId); return raw(h`<a href="${link('course', c.id)}"><span class="grow"><b>${c.name}</b><span class="small muted" style="display:block">${place(c)} · ${fmtDate(r.date)}</span>${r.review ? raw(h`<span class="small" style="display:block;color:var(--ink2)">“${r.review}”</span>`) : ''}</span>${raw(tierChip(r.tier))}</a>`); })}</div></div>
    <p class="small muted section">${f.name} is an invented sample golfer. Real friends arrive with the beta.</p>`;
  $('#follow', view).addEventListener('click', async () => {
    const now = await store.toggleFollow(f.id);
    toast(now ? `Following ${f.name}` : `Unfollowed ${f.name}`);
    friend(view, id, isCurrent);
  });
}
