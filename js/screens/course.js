// Course page: #course-<id>
import { loadCourses, courseById, place, COUNTRY_NAME } from '../data.js';
import { safeUrl, ratingScore, fmtScore, rankRatings, TIERS } from '../logic.js';
import { pickPicture, pictureHtml, loadLicensed } from '../pictures.js';
import { store } from '../store.js';
import { h, raw, $, sheet, confirmSheet, toast, viewPhoto, blobUrl, fmtDate } from '../ui.js';
import { OSM_CREDIT } from './explore.js';
import { PHOTO_COPY } from './log.js';
import { miniMap, loadCoast } from '../minimap.js';
import { link } from '../route.js';

/** Extra sections other tasks add to the course page: (course, ctx) => html string or ''. */
const extensions = [];
/** order: lower runs first (community 10, lists 80). */
export function extendCoursePage(fn, order = 50) { extensions.push({ fn, order }); extensions.sort((a, b) => a.order - b.order); }

export default async function coursePage(view, id, isCurrent) {
  await loadCourses();
  const course = courseById(id);
  if (!course) {
    view.innerHTML = h`<div class="empty" style="margin-top:40px"><h2>Course not found</h2><p class="muted" style="margin:8px 0">It may have been removed from the map data.</p><a class="btn" href="#explore">Back to Explore</a></div>`;
    return;
  }
  const [rounds, played, bucket, photos, ratings] = await Promise.all([
    store.getRounds(id), store.getPlayed(), store.getBucket(), store.getPhotos(id), store.getRatings()]);
  if (!isCurrent()) return;
  const isPlayed = played.some(p => p.courseId === id);
  const inBucket = bucket.some(b => b.courseId === id);
  const myRating = ratings.find(r => r.courseId === id);
  const myRank = myRating ? rankRatings(ratings).findIndex(r => r.courseId === id) + 1 : 0;
  const licensed = (await loadLicensed())[course.curatedId || course.id];
  const pic = pickPicture(course, { ownPhoto: photos[0], licensed }, 'full');
  const ctx = { rounds, photos, isPlayed, inBucket };
  const extra = (await Promise.all(extensions.map(e => e.fn(course, ctx)))).filter(Boolean).join('');
  if (!isCurrent()) return;

  const hasFacts = course.architect || course.year || course.holes || course.fee || course.access;
  const website = safeUrl(course.website);

  view.innerHTML = h`
    <div class="cphoto">
      ${raw(pictureHtml(course, pic, { w: 600, h: 320 }))}
      <a class="back" href="#explore" id="back">‹ Back</a>
    </div>
    <div class="caption"><h1>${course.name}</h1><p>${place(course)}</p>
      ${pic.credit ? raw(h`<p class="photo-credit"><a href="${licensed.source}" target="_blank" rel="noopener">${pic.credit}</a></p>`) : ''}</div>
    <div class="row" style="margin-top:16px">
      <button class="btn ${isPlayed ? '' : 'primary'}" id="bag">${isPlayed ? '✓ Bagged' : 'Bagged it'}</button>
      <button class="btn ${inBucket ? 'primary' : ''}" id="bucket" aria-pressed="${inBucket}">${inBucket ? '♥ On bucket list' : '+ Bucket list'}</button>
    </div>
    ${course.blurb ? raw(h`<p style="margin-top:14px;color:var(--ink2)">${course.blurb}</p>`) : ''}
    ${hasFacts ? raw(h`<dl class="facts">
      ${course.architect ? raw(h`<dt>Architect</dt><dd>${course.architect}</dd>`) : ''}
      ${course.year ? raw(h`<dt>Opened</dt><dd>${course.year}</dd>`) : ''}
      ${course.holes ? raw(h`<dt>Holes</dt><dd>${course.holes}</dd>`) : ''}
      ${course.fee ? raw(h`<dt>Green fee</dt><dd>${course.fee} <span class="small muted">approx.</span></dd>`) : ''}
      ${course.access ? raw(h`<dt>Visitors</dt><dd>${course.access}</dd>`) : ''}</dl>`) : ''}
    ${course.tip ? raw(h`<div class="section"><div class="sh"><h2>How to get on</h2></div><p class="notice">${course.tip}</p></div>`) : ''}

    <div class="stats">
      <div class="stat"><b>${myRating ? fmtScore(ratingScore(myRating.tier, myRating.cats)) : '–'}</b><span>your score</span></div>
      <div class="stat"><b>${myRank ? '#' + myRank : '–'}</b><span>your ranking</span></div>
      <div class="stat"><b>${rounds.length}</b><span>${rounds.length === 1 ? 'round' : 'rounds'}</span></div>
    </div>
    <a class="btn block" href="${link('score', course.id)}" style="margin-bottom:10px">Score a round</a>
    ${isPlayed ? raw(h`<button class="btn block" id="rate">${myRating ? `Re-rate · ${TIERS.find(t => t.id === myRating.tier).label}` : 'Rate it'}</button>`) : ''}
    ${raw(extra)}

    <div class="section"><div class="sh"><h2>Your rounds</h2><a href="${link('log', course.id)}">+ Log a round</a></div>
      ${rounds.length ? raw(h`<div class="rows">${rounds.map(r => raw(h`<a href="${link('log', `${course.id}--r-${r.id}`)}">
        <span class="grow"><b>${fmtDate(r.date)}</b>${r.review ? raw(h`<span class="small muted" style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${r.review}</span>`) : ''}</span>
        ${r.scorecard ? raw(h`<span class="small muted tnum">${r.scorecard.holes} holes</span>`) : ''}</a>`))}</div>`)
        : raw(h`<div class="empty">${isPlayed ? 'Bagged, but no rounds logged yet.' : 'Played here? Log your round to rate it.'}</div>`)}
    </div>

    <div class="section"><div class="sh"><h2>Photos</h2><a href="#" id="addphoto">+ Add photo</a></div>
      ${photos.length ? raw(h`<div class="photos">${photos.map(p => raw(h`<button data-photo="${p.id}" aria-label="View photo"><img src="${blobUrl(p.blob)}" alt="Photo of ${course.name}" loading="lazy"></button>`))}</div>`)
        : raw('<div class="empty">No photos yet. Add the first one.</div>')}
      <input type="file" id="photoinput" accept="image/*" multiple hidden>
      <p class="small muted" style="margin-top:8px">${PHOTO_COPY}</p>
    </div>

    <div class="section"><div class="sh"><h2>Where</h2><a href="${link('map', course.id)}">Open map</a></div>
      <a class="minimap" href="${link('map', course.id)}" id="minimap" aria-label="Open the map"></a></div>
    <div class="section">
      <button class="btn block" disabled>Plan a trip here · Coming soon</button>
      ${website ? raw(h`<p style="margin-top:12px;text-align:center"><a href="${website}" target="_blank" rel="noopener noreferrer">Course website ↗</a></p>`) : ''}
    </div>
    ${course.country === 'UK' || course.osmId ? raw(OSM_CREDIT) : raw(h`<p class="credit">${COUNTRY_NAME[course.country] || ''}</p>`)}`;

  loadCoast().then(coast => { const m = view.querySelector('#minimap'); if (coast && m && isCurrent()) m.innerHTML = miniMap(coast, course); });
  $('#back', view).addEventListener('click', e => {
    if ((window.baggedNavs || 0) > 1) { e.preventDefault(); history.back(); }
  });
  $('#bag', view).addEventListener('click', async () => {
    if (!isPlayed) {
      await store.markPlayed(id);
      toast(`Bagged ${course.name}`);
      const choice = await sheet({ title: 'Add details?', body: 'Rate it now, or log the round to add a review and photos.',
        buttons: [{ label: 'Rate it', value: 'rate', kind: 'primary' }, { label: 'Log a round', value: 'log' }, { label: 'Not now', value: 'no' }] });
      if (choice === 'log') location.hash = link('log', id);
      else if (choice === 'rate') { const { openRatingSheet } = await import('./rate.js'); await openRatingSheet(id, { after: 'page' }); if (isCurrent()) coursePage(view, id, isCurrent); }
      else coursePage(view, id, isCurrent);
      return;
    }
    const choice = await sheet({ title: course.name, buttons: [
      { label: 'Log another round', value: 'log', kind: 'primary' },
      { label: 'Make this my home course', value: 'home' },
      { label: 'Remove from bagged', value: 'remove', kind: 'danger' },
      { label: 'Cancel', value: null }] });
    if (choice === 'log') location.hash = link('log', id);
    if (choice === 'home') {
      const profile = await store.getProfile();
      await store.saveProfile({ ...(profile || { name: 'Golfer', handicap: null, top4: [], onboarded: false }), homeCourseId: id });
      toast(`${course.name} is now your home course`);
    }
    if (choice === 'remove' && await confirmSheet({ title: 'Remove from bagged?',
      body: rounds.length ? 'Your logged rounds stay in your diary. The course leaves your bagged list and ranking.' : 'The course leaves your bagged list and ranking.',
      confirmLabel: 'Remove' })) {
      await store.unmarkPlayed(id);
      toast('Removed');
      coursePage(view, id, isCurrent);
    }
  });
  $('#rate', view)?.addEventListener('click', async () => {
    const { openRatingSheet } = await import('./rate.js');
    if (await openRatingSheet(id, { after: 'page' }) === 'saved' && isCurrent()) coursePage(view, id, isCurrent);
  });
  $('#bucket', view).addEventListener('click', async () => {
    const added = await store.toggleBucket(id);
    toast(added ? 'Added to your bucket list' : 'Removed from your bucket list');
    coursePage(view, id, isCurrent);
  });
  view.querySelector('.photos')?.addEventListener('click', e => {
    const b = e.target.closest('[data-photo]'); if (!b) return;
    viewPhoto(b.querySelector('img').src, `Photo of ${course.name}`, { onDelete: async () => {
      if (!await confirmSheet({ title: 'Delete this photo?', body: 'It is removed from this device.', confirmLabel: 'Delete photo' })) return;
      if (!await store.deletePhoto(b.dataset.photo)) { toast('Couldn’t delete this photo from the device. Try again.'); return; }
      const r = rounds.find(x => x.photoIds?.includes(b.dataset.photo));
      if (r) await store.updateRound(r.id, { photoIds: r.photoIds.filter(x => x !== b.dataset.photo) });
      toast('Photo deleted');
      coursePage(view, id, isCurrent);
    } });
  });
  $('#addphoto', view).addEventListener('click', e => { e.preventDefault(); $('#photoinput', view).click(); });
  $('#photoinput', view).addEventListener('change', async e => {
    const { addCoursePhotos } = await import('./log.js');
    if (await addCoursePhotos(id, [...e.target.files])) coursePage(view, id, isCurrent);
  });
}
