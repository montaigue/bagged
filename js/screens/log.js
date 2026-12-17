// Log a round: #log (pick a course), #log-<courseId> (new round), #log-<courseId>--r-<roundId> (edit).
import { loadCourses, courseById, place } from '../data.js';
import { searchCourses } from '../logic.js';
import { resizeImage, MAX_PHOTOS, PHOTO_ERROR } from '../photos.js';
import { store } from '../store.js';
import { track } from '../track.js';
import { h, raw, $, toast, sheet, confirmSheet, blobUrl, localToday } from '../ui.js';
import { courseCard } from './explore.js';
import { rateAfterRound } from './rate.js';
import { scorecardTable } from './score.js';
import { link } from '../route.js';

export const PHOTO_COPY = 'In the demo, only you can see your photos. Upload photos you took, with permission from anyone in them. When sharing starts, photos are checked first.';

const REVIEW_MAX = 500;
const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** Resize files; returns { blobs, failed }. */
async function resizeAll(files) {
  const blobs = [];
  let failed = 0;
  for (const f of files) {
    if (f.size > MAX_FILE_BYTES) { failed++; continue; } // a huge file can crash a phone tab while decoding
    try { blobs.push(await resizeImage(f)); } catch (e) { failed++; }
  }
  return { blobs, failed };
}

/** "Add photo" on the course page: photos not tied to a round. Returns true if any were added. */
export async function addCoursePhotos(courseId, files) {
  const { blobs, failed } = await resizeAll(files.slice(0, MAX_PHOTOS));
  for (const blob of blobs) { await store.addPhoto({ courseId, roundId: null, blob }); track('photo_added'); }
  if (failed) toast(PHOTO_ERROR);
  else if (blobs.length) toast(blobs.length === 1 ? 'Photo added' : `${blobs.length} photos added`);
  if (blobs.length && !store.photosPersistent) toast('Photos are kept until you close this tab (storage is blocked or full).');
  return blobs.length > 0;
}

export default async function logScreen(view, param, isCurrent) {
  const courses = await loadCourses();
  if (!param) return pickCourse(view, courses);
  const [courseId, roundId] = param.split('--r-');
  const course = courseById(courseId);
  if (!course) { location.replace('#log'); return; } // stale link: replace, so Back doesn't loop
  const existing = roundId ? (await store.getRounds(courseId)).find(r => r.id === roundId) : null;
  if (roundId && !existing) { location.replace(link('course', courseId)); return; }
  const oldPhotos = existing ? (await store.getPhotos(courseId)).filter(p => p.roundId === existing.id) : [];
  if (!isCurrent()) return;
  form(view, course, existing, oldPhotos);
}

async function pickCourse(view, courses) {
  const played = await store.getPlayed();
  const recent = played.slice(-8).reverse().map(p => courseById(p.courseId)).filter(Boolean);
  view.innerHTML = h`<div class="head"><h1>Log a round</h1></div>
    <label class="search"><input id="q" type="search" placeholder="Which course did you play?" autocomplete="off" aria-label="Search courses"></label>
    <div class="section" style="margin-top:16px" id="res">
      ${recent.length ? raw(h`<div class="sh"><h2>Recently bagged</h2></div><div class="cards">${recent.map(c => raw(courseCard(c, { played: true }).replace('href="#course-', 'href="#log-')))}</div>`)
        : raw('<p class="muted">Search for the course you played.</p>')}
    </div>`;
  const res = $('#res', view);
  let t;
  $('#q', view).addEventListener('input', e => {
    clearTimeout(t);
    t = setTimeout(() => {
      const list = searchCourses(courses, e.target.value).slice(0, 30);
      res.innerHTML = e.target.value.trim()
        ? (list.length ? h`<div class="cards">${list.map(c => raw(courseCard(c).replace('href="#course-', 'href="#log-')))}</div>` : h`<div class="empty">No course called “${e.target.value}”.</div>`)
        : '';
    }, 150);
  });
  $('#q', view).focus();
}

function form(view, course, existing, oldPhotos) {
  const st = {
    date: existing?.date || localToday(),
    review: existing?.review || '',
    keep: oldPhotos.map(p => ({ id: p.id, url: blobUrl(p.blob) })),
    removed: [],
    added: [], // { blob, url }
  };

  view.innerHTML = h`
    <div class="head"><a class="back" href="${link('course', course.id)}">‹ ${course.name}</a></div>
    <h1>${existing ? 'Edit round' : 'You bagged ' + course.name}</h1>
    <p class="muted" style="margin:6px 0 20px">${place(course)}</p>
    ${existing?.scorecard ? raw(h`<div class="field"><span>Scorecard</span>${raw(scorecardTable(existing.scorecard))}</div>`) : ''}
    <label class="field"><span>When</span><input type="date" id="date" value="${st.date}" max="${localToday()}"></label>
    <label class="field"><span>Quick review (optional)</span><textarea id="review" maxlength="${REVIEW_MAX}" placeholder="What made it special, or not?">${st.review}</textarea><span class="small muted" id="cnt" style="text-align:right"></span></label>
    <div class="field"><span>Photos (optional, up to ${MAX_PHOTOS})</span>
      <div class="photos" id="ph"></div>
      <button type="button" class="btn ghost" id="addph" style="margin-top:8px">+ Add photos</button>
      <input type="file" id="phin" accept="image/*" multiple hidden>
      <span class="small muted">${PHOTO_COPY}</span></div>
    <button class="btn primary block" id="save" style="margin-top:8px">${existing ? 'Save changes' : 'Save'}</button>
    ${existing ? raw('<button class="btn danger block" id="del" style="margin-top:10px">Delete this round</button>') : ''}`;

  const review = $('#review', view), cnt = $('#cnt', view);
  const count = () => { cnt.textContent = `${review.value.length}/${REVIEW_MAX}`; };
  review.addEventListener('input', count); count();

  const ph = $('#ph', view);
  const drawPhotos = () => {
    const all = [...st.keep.map(p => ({ ...p, kind: 'keep' })), ...st.added.map((p, i) => ({ ...p, kind: 'add', i }))];
    ph.innerHTML = all.map(p => h`<button type="button" data-kind="${p.kind}" data-id="${p.id || p.i}" aria-label="Remove photo"><img src="${p.url}" alt=""><span class="x" aria-hidden="true">✕</span></button>`).join('');
    $('#addph', view).disabled = all.length >= MAX_PHOTOS;
  };
  drawPhotos();
  ph.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.kind === 'keep') { st.removed.push(b.dataset.id); st.keep = st.keep.filter(p => p.id !== b.dataset.id); }
    else st.added.splice(+b.dataset.id, 1);
    drawPhotos();
  });
  $('#addph', view).addEventListener('click', () => $('#phin', view).click());
  $('#phin', view).addEventListener('change', async e => {
    const files = [...e.target.files];
    e.target.value = '';
    const addBtn = $('#addph', view), saveBtn = $('#save', view);
    addBtn.disabled = true; saveBtn.disabled = true; addBtn.textContent = 'Preparing photos…';
    const { blobs, failed } = await resizeAll(files.slice(0, MAX_PHOTOS));
    addBtn.textContent = '+ Add photos'; saveBtn.disabled = false;
    const room = MAX_PHOTOS - st.keep.length - st.added.length;
    for (const blob of blobs.slice(0, Math.max(0, room))) st.added.push({ blob, url: blobUrl(blob) });
    if (failed) toast(PHOTO_ERROR);
    else if (blobs.length > room) toast(`Only ${MAX_PHOTOS} photos per round.`);
    drawPhotos();
  });

  $('#save', view).addEventListener('click', async e => {
    const here = location.hash; // captured before any await: never redirect a user who has moved on
    e.target.disabled = true;
    const date = $('#date', view).value || localToday();
    const fields = { date, review: review.value.trim().slice(0, REVIEW_MAX) };
    let round;
    if (existing) {
      round = await store.updateRound(existing.id, fields);
      if (!round) { toast('This round was deleted, so it can’t be saved.'); location.replace(link('course', course.id)); return; }
      let failed = 0;
      for (const id of st.removed) if (!await store.deletePhoto(id)) failed++;
      if (failed) toast(`Couldn’t delete ${failed} photo${failed === 1 ? '' : 's'} from this device. ${failed === 1 ? 'It stays' : 'They stay'} on the course page.`);
    } else {
      round = await store.addRound({ courseId: course.id, ...fields, photoIds: [] });
      track('round_logged');
    }
    const ids = st.keep.map(p => p.id);
    for (const p of st.added) {
      const meta = await store.addPhoto({ courseId: course.id, roundId: round.id, blob: p.blob });
      ids.push(meta.id);
      track('photo_added');
    }
    await store.updateRound(round.id, { photoIds: ids });
    if (!store.recordsPersistent) toast('Saved for now, but this device’s storage is blocked or full, so it will be lost when you close the tab.');
    else if (st.added.length && !store.photosPersistent) toast('Round saved. Photos are kept until you close this tab (storage is blocked or full).');
    else toast(existing ? 'Round updated' : 'Round saved');
    if (!existing && location.hash === here) {
      // Rating is per course: a new round opens the sheet if the course has no rating yet, otherwise offers a re-rate.
      await rateAfterRound(course.id);
    }
    // Replace the form in history so Back from the course page doesn't reopen it. Skip if the user already moved on.
    if (location.hash === here) location.replace(link('course', course.id));
  });

  $('#del', view)?.addEventListener('click', async () => {
    if (await confirmSheet({ title: 'Delete this round?', body: 'Its review and photos are removed. The course stays bagged and keeps its rating.', confirmLabel: 'Delete round' })) {
      await store.deleteRound(existing.id);
      toast('Round deleted');
      location.replace(link('course', course.id));
    }
  });
}
