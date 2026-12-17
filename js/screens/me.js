// Me, ranking first (spec amendment 11): header with picture and 4 stats; "Rate your N courses"; My four favourites;
// My course ranking (top 10, then See all); one row of links to #me-diary, #me-bucket, #lists, #me-scores, #me-data.
import { loadCourses, courseById, coursesById, place } from '../data.js';
import { profileStats, normalise, rankRatings, ratingScore, fmtScore, rankingWithUnrated, scoreStats, fmtVsPar } from '../logic.js';
import { courseArt } from '../art.js';
import { resizeAvatar, PHOTO_ERROR } from '../photos.js';
import { store } from '../store.js';
import { h, raw, $, sheet, toast, fmtDate, blobUrl } from '../ui.js';
import { courseCard } from './explore.js';
import { PHOTO_COPY } from './log.js';
import { scorecardTable } from './score.js';
import { link } from '../route.js';

export const VOTE_NOTE = 'Only courses you loved or liked count toward the Golfers’ Top 100.';
const monthLabel = iso => { const [y, m] = iso.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }); };
const initials = name => (String(name || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2) || '?').toUpperCase();

export async function avatarHtml(profile, size = 64) {
  const photo = profile?.avatarPhotoId ? await store.getPhoto(profile.avatarPhotoId) : null;
  return photo
    ? h`<img class="avatar-img" src="${blobUrl(photo.blob)}" alt="" width="${size}" height="${size}" style="width:${size}px;height:${size}px">`
    : h`<span class="avatar avatar-lg" aria-hidden="true" style="width:${size}px;height:${size}px">${initials(profile?.name)}</span>`;
}

const SUBS = { diary: 'Diary', bucket: 'Bucket list', scores: 'Scorecard stats', data: 'Your data' };

export default async function me(view, sub, isCurrent) {
  await loadCourses();
  const profile = await store.getProfile();
  if (!isCurrent()) return;
  if (!profile?.onboarded) { location.hash = 'welcome'; return; }
  if (sub && SUBS[sub]) return subScreen(view, sub, profile, isCurrent);
  const [played, rounds, bucket, ratings, meta] = await Promise.all([
    store.getPlayed(), store.getRounds(), store.getBucket(), store.getRatings(), store.getMeta()]);
  const avatar = await avatarHtml(profile);
  if (!isCurrent()) return;
  const known = id => !!courseById(id);
  const playedIds = played.map(p => p.courseId).filter(known);
  const playedSet = new Set(playedIds);
  const stats = profileStats({ played: played.filter(p => known(p.courseId)), rounds, bucket, coursesById: coursesById() });
  const ranked = rankRatings(ratings.filter(r => playedSet.has(r.courseId)));
  const ratedSet = new Set(ranked.map(r => r.courseId));
  const unrated = playedIds.filter(id => !ratedSet.has(id));
  const migratedUnrated = (meta.unratedQueue || []).filter(id => unrated.includes(id));
  const rows = rankingWithUnrated(ranked, migratedUnrated, meta.oldRanking || []);
  const home = profile.homeCourseId && courseById(profile.homeCourseId);
  const top4 = [0, 1, 2, 3].map(i => profile.top4?.[i] && courseById(profile.top4[i]));
  let showAll = false;

  const rowHtml = (row, i, ratedIndex) => {
    const c = courseById(row.courseId);
    if (row.unrated) return h`<div class="unrated"><span class="row-rank" aria-hidden="true">·</span><a class="grow" href="${link('course', c.id)}"><span class="t">${c.name}</span><span class="s" style="display:block">Rated in v1 · not scored yet</span></a><a class="btn ghost" href="${link('rate', c.id)}" style="min-height:40px;padding:6px 12px">Rate</a></div>`;
    const voting = row.rating.tier === 'loved' || row.rating.tier === 'liked';
    return h`<a href="${link('course', c.id)}"><span class="row-rank">${ratedIndex + 1}</span><span class="grow"><span class="t">${c.name}</span><span class="s" style="display:block">${place(c)}${!voting && ratedIndex < 10 ? ' · not voting' : ''}</span></span><span class="row-right">${fmtScore(ratingScore(row.rating.tier, row.rating.cats))}</span></a>`;
  };
  const rankingHtml = () => {
    let n = -1;
    const shown = [];
    for (const row of rows) {
      if (!row.unrated) n++;
      if (!showAll && !row.unrated && n >= 10) break;
      shown.push(rowHtml(row, shown.length, n));
    }
    return shown.join('');
  };

  view.innerHTML = h`
    <div class="mehead">${raw(avatar)}<div class="grow"><h1>${profile.name}</h1>
      <p class="muted small" style="margin-top:4px">${[profile.handicap != null ? `Handicap ${profile.handicap}` : '', home ? `Home: ${home.name}` : ''].filter(Boolean).join(' · ') || 'Add your handicap and home course'}</p></div>
      <button class="btn ghost" id="edit">Edit</button></div>
    <div class="stats">
      <div class="stat"><b>${stats.courses}</b><span>courses</span></div>
      <div class="stat"><b>${stats.countries}</b><span>${stats.countries === 1 ? 'country' : 'countries'}</span></div>
      <div class="stat"><b>${stats.rounds}</b><span>rounds</span></div>
      <div class="stat"><b>${ranked.length}</b><span>rated</span></div>
    </div>

    ${unrated.length ? raw(h`<a class="notice" href="#rate" style="display:flex;justify-content:space-between;align-items:center;text-decoration:none;gap:12px"><span><b>Rate your ${unrated.length} course${unrated.length === 1 ? '' : 's'}</b><br><span class="small muted">One tap each, more if you like.</span></span><span class="btn primary" style="flex:none">Start</span></a>`) : ''}

    <div class="section"><div class="sh"><h2>My four favourites</h2></div>
      <div class="top4" id="top4">${top4.map((c, i) => c
        ? raw(h`<a href="#" data-slot="${i}">${raw(courseArt(c, { w: 150, h: 200 }))}<span>${c.name}</span></a>`)
        : raw(h`<button data-slot="${i}" aria-label="Choose favourite ${i + 1}">+</button>`))}</div></div>

    <div class="section"><div class="sh"><h2>My course ranking</h2>${rows.length > 10 ? raw('<button class="linkbtn" id="seeall">See all</button>') : ''}</div>
      ${rows.length ? raw(h`<div class="divrows" id="ranking">${raw(rankingHtml())}</div><p class="small muted" style="margin-top:8px">${VOTE_NOTE}</p>`)
        : raw(h`<div class="empty">${playedIds.length ? 'Rate your courses to build your ranking.' : 'Bag your first course to start your ranking.'}${playedIds.length ? '' : raw('<br><a class="btn" href="#explore">Find a course</a>')}</div>`)}</div>

    <nav class="melinks" aria-label="More of your stuff">
      <a href="#me-diary">Diary</a><a href="#me-bucket">Bucket list</a><a href="#lists">Lists</a><a href="#me-scores">Scorecard stats</a><a href="#me-data">Backup</a>
    </nav>`;

  $('#seeall', view)?.addEventListener('click', e => { showAll = !showAll; $('#ranking', view).innerHTML = rankingHtml(); e.target.textContent = showAll ? 'Top 10' : 'See all'; });

  $('#edit', view).addEventListener('click', async () => {
    const r = await sheet({ title: 'Edit profile', collect: true,
      content: h`<div class="field"><span>Profile picture</span><div style="display:flex;gap:12px;align-items:center">${raw(avatar)}
          <button type="button" class="btn ghost" id="e-photo">${profile.avatarPhotoId ? 'Change photo' : 'Add photo'}</button>
          ${profile.avatarPhotoId ? raw('<button type="button" class="linkbtn" id="e-nophoto">Remove</button>') : ''}</div>
          <input type="file" id="e-file" accept="image/*" hidden><span class="small muted">${PHOTO_COPY}</span></div>
        <label class="field"><span>Name</span><input id="e-name" maxlength="40" value="${profile.name}"></label>
        <label class="field"><span>Handicap</span><input id="e-hcp" type="number" inputmode="decimal" min="0" max="54" step="0.1" value="${profile.handicap ?? ''}"></label>
        ${home ? raw(h`<p class="small muted" style="margin-bottom:14px">Home course: ${home.name}. To change it, open a course and choose “Make this my home course”.</p>`) : raw('<p class="small muted" style="margin-bottom:14px">To set a home course, open it and choose “Make this my home course” from the ✓ Bagged menu.</p>')}`,
      onOpen: el => {
        el.querySelector('#e-photo').addEventListener('click', () => el.querySelector('#e-file').click());
        el.querySelector('#e-nophoto')?.addEventListener('click', async () => {
          const old = profile.avatarPhotoId;
          await store.saveProfile({ ...(await store.getProfile()), avatarPhotoId: null });
          if (old && !await store.deletePhoto(old)) toast('Couldn’t delete the old photo from this device.');
          toast('Photo removed');
        });
        el.querySelector('#e-file').addEventListener('change', async ev => {
          const f = ev.target.files[0]; if (!f) return;
          let blob;
          try { blob = await resizeAvatar(f); } catch (e) { toast(PHOTO_ERROR); return; }
          const meta = await store.addPhoto({ kind: 'avatar', blob });
          const old = (await store.getProfile()).avatarPhotoId;
          await store.saveProfile({ ...(await store.getProfile()), avatarPhotoId: meta.id });
          if (old && !await store.deletePhoto(old)) toast('Couldn’t delete the old photo from this device.');
          toast(store.photosPersistent ? 'Photo added' : 'Photo added for now. It is kept until you close this tab (storage is blocked or full).');
        });
      },
      buttons: [{ label: 'Save', value: 'save', kind: 'primary' }, { label: 'Close', value: null }] });
    const fresh = await store.getProfile();
    if (r.value === 'save') {
      const name = r.fields['e-name'].trim() || fresh.name;
      const hn = r.fields['e-hcp'].trim() === '' ? null : Number(r.fields['e-hcp']);
      const handicap = hn == null || (Number.isFinite(hn) && hn >= 0 && hn <= 54) ? hn : fresh.handicap;
      if (handicap !== hn) toast('Handicap should be between 0 and 54.');
      await store.saveProfile({ ...fresh, name, handicap });
    }
    if (isCurrent()) me(view, null, isCurrent);
  });

  $('#top4', view).addEventListener('click', async e => {
    const slot = e.target.closest('[data-slot]'); if (!slot) return;
    e.preventDefault();
    const i = +slot.dataset.slot;
    // Rated courses first (best first), then the rest, newest bagged first; a search box filters the list.
    const options = [...ranked.map(r => r.courseId), ...unrated.slice().reverse()].map(courseById);
    if (!options.length) { toast('Bag some courses first'); return; }
    const choice = await sheet({ title: `Favourite ${i + 1}`, body: 'Choose from the courses you’ve bagged.',
      content: h`<label class="search" style="margin-bottom:12px"><input id="t4q" type="search" placeholder="Search your courses" autocomplete="off" aria-label="Search your courses"></label>`,
      onOpen: el => el.querySelector('#t4q').addEventListener('input', ev => {
        const q = normalise(ev.target.value);
        for (const b of el.querySelectorAll('button[data-i]')) {
          const o = options[+b.dataset.i];
          b.hidden = !!q && !!o && !normalise(o.name).includes(q);
        }
      }),
      buttons: [...options.map(c => ({ label: c.name, value: c.id })), ...(top4[i] ? [{ label: 'Clear this slot', value: '__clear', kind: 'danger' }] : []), { label: 'Cancel', value: null }] });
    if (!choice) return;
    const t = [0, 1, 2, 3].map(j => profile.top4?.[j] || null).map(x => (x === choice ? null : x));
    t[i] = choice === '__clear' ? null : choice;
    await store.saveProfile({ ...profile, top4: t });
    me(view, null, isCurrent);
  });
}

async function subScreen(view, sub, profile, isCurrent) {
  const known = id => !!courseById(id);
  const head = h`<div class="head"><a class="back" href="#me">‹ ${profile.name}</a></div><h1>${SUBS[sub]}</h1>`;
  if (sub === 'diary') {
    const rounds = await store.getRounds();
    if (!isCurrent()) return;
    const byMonth = new Map();
    for (const r of rounds) { if (!known(r.courseId)) continue; const k = (r.date || '').slice(0, 7); if (!byMonth.has(k)) byMonth.set(k, []); byMonth.get(k).push(r); }
    view.innerHTML = head + (byMonth.size ? [...byMonth].map(([k, rs]) => h`<p class="label" style="margin:16px 0 6px">${k ? monthLabel(k) : 'Undated'}</p><div class="divrows">${rs.map(r => raw(h`<a href="${link('log', `${r.courseId}--r-${r.id}`)}"><span class="grow"><span class="t">${courseById(r.courseId).name}</span><span class="s" style="display:block">${fmtDate(r.date)}${r.scorecard ? ` · scorecard` : ''}${r.photoIds?.length ? ` · ${r.photoIds.length} photo${r.photoIds.length === 1 ? '' : 's'}` : ''}</span></span>›</a>`))}</div>`).join('')
      : h`<div class="empty" style="margin-top:16px">No rounds logged yet.<br><a class="btn" href="#log">Log a round</a></div>`);
  }
  if (sub === 'bucket') {
    const [bucket, played] = await Promise.all([store.getBucket(), store.getPlayed()]);
    if (!isCurrent()) return;
    const playedSet = new Set(played.map(p => p.courseId));
    const list = bucket.filter(b => known(b.courseId));
    view.innerHTML = head + (list.length ? h`<div class="cards" style="margin-top:14px">${list.map(b => raw(courseCard(courseById(b.courseId), { played: playedSet.has(b.courseId), bucketed: true })))}</div>`
      : h`<div class="empty" style="margin-top:16px">Courses you dream of playing go here. Tap “+ Bucket list” on any course.</div>`);
  }
  if (sub === 'scores') {
    const rounds = (await store.getRounds()).filter(r => r.scorecard && known(r.courseId));
    if (!isCurrent()) return;
    const s = scoreStats(rounds);
    view.innerHTML = head + h`<div class="stats">
        <div class="stat"><b>${s.roundsScored}</b><span>rounds scored</span></div>
        <div class="stat"><b>${s.best ? s.best.strokes : '–'}</b><span>best round${s.best ? ` (${fmtVsPar(s.best.vsPar)})` : ''}</span></div>
        <div class="stat"><b>${s.avgVsPar != null ? fmtVsPar(Math.round(s.avgVsPar)) : '–'}</b><span>average v par</span></div></div>
      <p class="small muted">Best round and average use complete 18-hole cards with checked pars.</p>
      ${rounds.length ? raw(rounds.map(r => raw(h`<div class="section"><div class="sh"><h2 style="font-size:18px">${courseById(r.courseId).name}</h2><span class="small muted">${fmtDate(r.date)}</span></div>${raw(scorecardTable(r.scorecard))}</div>`)).join(''))
        : raw(h`<div class="empty" style="margin-top:16px">No scorecards yet.<br><a class="btn" href="#score">Score a round</a></div>`)}`;
  }
  if (sub === 'data') dataScreen(view, head);
}

function dataScreen(view, head) {
  view.innerHTML = head + h`<p class="notice" style="margin-top:14px">Demo: your data is saved on this device only.${store.recordsPersistent ? '' : ' This browser is blocking storage (or it is full), so everything here will be lost when you close the tab. Copy a backup now.'}</p>
    <div class="row" style="margin-top:12px"><button class="btn ghost" id="backup">Copy backup</button><button class="btn ghost" id="restore">Restore</button></div>
    <p class="small muted" style="margin-top:8px">The backup covers your courses, rounds, ratings, scorecards, groups and lists (not photos). Keep it somewhere safe; the beta will be able to import it.</p>`;

  $('#backup', view).addEventListener('click', async () => {
    const text = await store.exportData();
    try { await navigator.clipboard.writeText(text); toast('Backup copied. Paste it into a note or email to yourself.'); }
    catch (e) {
      await sheet({ title: 'Your backup', body: 'Copying was blocked. Select all of this text and copy it.',
        content: h`<textarea id="b-text" readonly style="min-height:180px;font-size:12px">${text}</textarea>`,
        buttons: [{ label: 'Done', value: true }],
        onOpen: el => { const t = el.querySelector('#b-text'); t.focus(); t.select(); } });
    }
  });

  $('#restore', view).addEventListener('click', async () => {
    const r = await sheet({ title: 'Restore a backup', collect: true,
      body: 'Paste your backup text, or choose the file. This replaces the data on this device. Photos on this device are kept.',
      content: h`<label class="field"><span>Backup text</span><textarea id="r-text" placeholder="Paste backup here" style="min-height:140px"></textarea></label>
        <label class="field" style="margin-top:10px"><span>Or choose a file</span><input type="file" id="r-file" accept=".json,.txt,application/json,text/plain"></label>`,
      onOpen: el => {
        let reading = 0; // only the latest chosen file wins; Restore waits while it is read (Codex)
        const go = el.querySelector('button[data-i="0"]');
        el.querySelector('#r-file').addEventListener('change', async ev => {
          const f = ev.target.files[0]; if (!f) return;
          const mine = ++reading;
          go.disabled = true; go.textContent = 'Reading file…';
          try { const text = await f.text(); if (mine === reading) el.querySelector('#r-text').value = text; }
          catch (e) { if (mine === reading) toast('Couldn’t read that file.'); }
          finally { if (mine === reading) { go.disabled = false; go.textContent = 'Restore'; } }
        });
      },
      buttons: [{ label: 'Restore', value: 'go', kind: 'primary' }, { label: 'Cancel', value: null }] });
    if (r.value !== 'go') return;
    const res = await store.importData(r.fields['r-text'] || '');
    toast(res.ok ? 'Backup restored' : res.error);
  });
}
