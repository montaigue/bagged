// Rating sheet (one sheet, spec amendment 14) and #rate, which works through the unrated queue.
// openRatingSheet(courseId, { after }) → 'saved' | 'later' | 'stop'
import { TIERS, CATEGORIES, ratingScore, fmtScore, tieCandidate, rankRatings, rateQueue, afterRoundRating } from '../logic.js';
import { radioKeys } from '../keys.js';
import { courseById, loadCourses, place } from '../data.js';
import { pickPicture, pictureHtml, loadLicensed } from '../pictures.js';
import { store } from '../store.js';
import { track } from '../track.js';
import { h, raw, setOverlayCloser, closeOverlay, toast, sheet } from '../ui.js';

async function pictureFor(course) {
  const [own, lic] = await Promise.all([store.newestPhotoByCourse([course.id]), loadLicensed()]);
  return pickPicture(course, { ownPhoto: own.get(course.id), licensed: lic[course.curatedId || course.id] }, 'thumb');
}

/**
 * Full-screen rating sheet. after: 'round' | 'page' | 'queue'. In the queue it offers Skip and "Stop for now".
 * Leaving by Back or any navigation saves nothing ('later').
 */
export async function openRatingSheet(courseId, { after = 'page', queueInfo = '' } = {}) {
  await loadCourses();
  const course = courseById(courseId);
  if (!course) return 'later';
  const [ratings, meta] = await Promise.all([store.getRatings(), store.getMeta()]);
  const existing = ratings.find(r => r.courseId === courseId);
  const st = {
    tier: existing?.tier ?? null,
    cats: { ...(existing?.cats || meta.prefill?.[courseId] || {}) },
    open: !!existing && Object.keys(existing.cats || {}).length > 0,
    tie: null,          // course id we compare against, or null
    better: null,       // true / false once answered
    done: null,         // { score, rank, count } after saving
  };
  const others = ratings.filter(r => r.courseId !== courseId);
  const picCache = new Map();
  const pic = async c => { if (!picCache.has(c.id)) picCache.set(c.id, await pictureFor(c)); return picCache.get(c.id); };
  const myPic = await pic(course);

  closeOverlay();
  const overlay = document.getElementById('overlay');
  return new Promise(resolve => {
    let finished = false;
    const finish = how => {
      if (finished) return;
      finished = true;
      document.removeEventListener('keydown', onEsc);
      overlay.onclick = null;
      overlay.onkeydown = null;
      overlay.innerHTML = '';
      resolve(how);
    };
    setOverlayCloser(() => finish('later'));
    const onEsc = e => { if (e.key === 'Escape') finish(st.done ? 'saved' : 'later'); };
    document.addEventListener('keydown', onEsc);

    const refreshTie = async () => {
      const id = st.tier ? tieCandidate(others, { courseId, tier: st.tier, cats: st.cats }) : null;
      if (id !== st.tie) { st.tie = id; st.better = null; }
      if (id && courseById(id)) await pic(courseById(id));
    };

    function draw() {
      if (st.done) {
        overlay.innerHTML = h`<div class="ratefs" role="dialog" aria-modal="true" aria-labelledby="rt-title">
          <p class="small muted">Saved</p>
          <h1 id="rt-title" style="margin-top:6px">${course.name}</h1>
          <p class="livescore"><b>${fmtScore(st.done.score)}</b> · #${st.done.rank} of your ${st.done.count}</p>
          <a class="btn block" href="#me" data-a="see" style="margin-top:18px">See my ranking</a>
          <button class="btn primary block" data-a="close" style="margin-top:10px">Done</button></div>`;
        overlay.querySelector('[data-a="close"]').focus();
        return;
      }
      const score = st.tier ? ratingScore(st.tier, st.cats) : null;
      const other = st.tie ? courseById(st.tie) : null;
      const canSave = !!st.tier && (!other || st.better !== null);
      overlay.innerHTML = h`<div class="ratefs" role="dialog" aria-modal="true" aria-labelledby="rt-title">
        ${queueInfo ? raw(h`<p class="small muted">${queueInfo}</p>`) : ''}
        <div class="ratehead"><span class="pic">${raw(pictureHtml(course, myPic, { w: 160, h: 100 }))}</span>
          <div><h1 id="rt-title">${course.name}</h1><p class="small muted">${place(course)}</p></div></div>
        <h2 class="rate-q" id="tier-label">How was it?</h2>
        <div class="tiers" role="radiogroup" aria-labelledby="tier-label">
          ${TIERS.map(t => raw(h`<button type="button" role="radio" data-tier="${t.id}" aria-checked="${st.tier === t.id}" tabindex="${st.tier === t.id || (!st.tier && t.id === 'loved') ? 0 : -1}">${t.label}</button>`))}
        </div>
        <p class="livescore" aria-live="polite">${score == null ? 'Pick how it felt to see your score.' : raw(h`<b>${fmtScore(score)}</b> <span>out of 10</span>`)}</p>
        <button type="button" class="linkbtn" data-a="toggle" aria-expanded="${st.open}" aria-controls="cats">${st.open ? 'Hide category scores' : 'Add category scores'}</button>
        <div id="cats" ${st.open ? '' : 'hidden'}>
          ${CATEGORIES.map(c => raw(h`<div class="catrow"><span id="cat-${c.id}">${c.label}</span>
            <div class="dots" role="radiogroup" aria-labelledby="cat-${c.id}">${[1, 2, 3, 4, 5].map(n => raw(h`<button type="button" role="radio" data-cat="${c.id}" data-v="${n}" aria-checked="${st.cats[c.id] === n}" aria-label="${n} of 5" tabindex="${st.cats[c.id] === n || (!st.cats[c.id] && n === 1) ? 0 : -1}"><i class="${st.cats[c.id] >= n ? 'on' : ''}"></i></button>`))}</div>
            <button type="button" class="iconbtn" data-clear="${c.id}" aria-label="Clear ${c.label}" ${st.cats[c.id] ? '' : 'disabled'}>×</button></div>`))}
        </div>
        ${other ? raw(h`<div class="tieask"><h2 id="tie-label">Which was better?</h2>
          <p class="small muted">${course.name} scores the same as ${other.name}.</p>
          <div class="compare" role="radiogroup" aria-labelledby="tie-label">
            <button type="button" role="radio" data-better="true" aria-checked="${st.better === true}"><span class="pic">${raw(pictureHtml(course, myPic, { w: 300, h: 180 }))}</span><span class="t">${course.name}</span></button>
            <button type="button" role="radio" data-better="false" aria-checked="${st.better === false}"><span class="pic">${raw(pictureHtml(other, picCache.get(other.id) || { kind: 'art' }, { w: 300, h: 180 }))}</span><span class="t">${other.name}</span></button>
          </div></div>`) : ''}
        <div class="ratebar">
          <button class="btn primary block" data-a="save" ${canSave ? '' : 'disabled'}>Save</button>
          <div class="row" style="margin-top:10px">
            <button class="btn ghost" data-a="later">${after === 'queue' ? 'Skip' : 'Later'}</button>
            ${after === 'queue' ? raw('<button class="btn ghost" data-a="stop">Stop for now</button>') : ''}
          </div>
        </div></div>`;
    }

    const focusSame = sel => { const el = overlay.querySelector(sel); el?.focus(); };
    const pick = async el => {
      if (el.dataset.tier) { st.tier = el.dataset.tier; await refreshTie(); draw(); focusSame(`[data-tier="${st.tier}"]`); }
      else if (el.dataset.cat) { st.cats[el.dataset.cat] = +el.dataset.v; await refreshTie(); draw(); focusSame(`[data-cat="${el.dataset.cat}"][data-v="${el.dataset.v}"]`); }
      else if (el.dataset.better) { st.better = el.dataset.better === 'true'; draw(); focusSame(`[data-better="${el.dataset.better}"]`); }
    };

    overlay.onclick = async e => {
      const b = e.target.closest('button, a[data-a]');
      if (!b || b.disabled) return;
      if (b.getAttribute('role') === 'radio') return pick(b);
      if (b.dataset.clear) { delete st.cats[b.dataset.clear]; await refreshTie(); draw(); return; }
      const a = b.dataset.a;
      if (a === 'toggle') { st.open = !st.open; draw(); focusSame('[data-a="toggle"]'); }
      if (a === 'later') finish('later');
      if (a === 'stop') finish('stop');
      if (a === 'see' || a === 'close') finish('saved');
      if (a === 'save') {
        // Save against the latest stored ratings (another tab may have changed them).
        const tieWith = st.tie && st.better !== null ? st.tie : null;
        await store.saveRating({ courseId, tier: st.tier, cats: st.cats }, tieWith ? { tieWith, better: st.better } : {});
        track('rating_done');
        if (!store.recordsPersistent) toast('Saved for now, but this device’s storage is blocked or full, so it will be lost when you close the tab.');
        const ranked = rankRatings(await store.getRatings());
        st.done = { score: ratingScore(st.tier, st.cats), rank: ranked.findIndex(r => r.courseId === courseId) + 1, count: ranked.length };
        draw();
      }
    };
    radioKeys(overlay, pick);
    refreshTie().then(() => { draw(); overlay.querySelector('[role=radio][tabindex="0"]')?.focus(); });
  });
}

/** After a round is saved: rate an unrated course, or ask "Has your view changed?" (spec §2). Used by the log form and the scorecard. */
export async function rateAfterRound(courseId) {
  const course = courseById(courseId);
  if (afterRoundRating(await store.getRatings(), courseId) === 'rate') return openRatingSheet(courseId, { after: 'round' });
  if (await sheet({ title: 'Has your view changed?', body: `You've rated ${course?.name || 'this course'} before.`,
    buttons: [{ label: 'Re-rate', value: true, kind: 'primary' }, { label: 'No change', value: false }] })) return openRatingSheet(courseId, { after: 'round' });
}

/** #rate (#rate-<id> starts at that course): courses bagged but not rated, migrated favourites first, one at a time. */
export default async function rateScreen(view, first, isCurrent) {
  await loadCourses();
  const [played, ratings, meta] = await Promise.all([store.getPlayed(), store.getRatings(), store.getMeta()]);
  const queue = rateQueue({ played, ratings, meta, known: id => !!courseById(id), first });
  if (!queue.length) {
    view.innerHTML = h`<div class="empty" style="margin-top:40px"><h2>All rated</h2><p class="muted" style="margin:8px 0">Every course you've bagged has a score.</p><a class="btn" href="#me">Back to profile</a></div>`;
    return;
  }
  view.innerHTML = h`<h1>Rate your courses</h1><p class="muted" style="margin-top:8px">${queue.length} to rate.</p>`;
  for (let i = 0; i < queue.length; i++) {
    if (!isCurrent()) return; // navigated away: stop quietly
    const res = await openRatingSheet(queue[i], { after: 'queue', queueInfo: `Course ${i + 1} of ${queue.length}` });
    if (res === 'stop') break;
  }
  if (isCurrent()) location.replace('#me');
}
