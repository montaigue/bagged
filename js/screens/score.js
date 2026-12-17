// Hole-by-hole scorecard: #score (resume the draft, or pick a course), #score-<courseId> (set up a new card),
// #score-new (pick a course even with a card in progress; picking another course asks to discard it).
// The draft carries the course name and pars, so a reload can resume it without the course list (spec amendment 5).
import { newCard, cardTotals, fmtVsPar, searchCourses, scoreStart } from '../logic.js';
import { loadCourses, courseById, place } from '../data.js';
import { store } from '../store.js';
import { track } from '../track.js';
import { h, raw, $, confirmSheet, toast } from '../ui.js';
import { link } from '../route.js';

const FAIRWAY = [['L', 'Left'], ['H', 'Hit'], ['R', 'Right'], ['na', 'n/a']];
let wakeLock = null;
async function setWake(on) {
  try {
    if (on && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
    return true;
  } catch (e) { wakeLock = null; return false; }
}

export default async function scoreScreen(view, courseId, isCurrent) {
  const draft = await store.getDraft();
  const start = scoreStart(draft, courseId);
  if (start === 'resume') return play(view, draft, isCurrent);
  if (start === 'discard-then-setup') {
    if (!await confirmSheet({ title: 'Discard the round in progress?', body: `You have an unfinished card at ${draft.courseName}.`, confirmLabel: 'Discard it' })) {
      if (isCurrent()) location.replace('#score');
      return;
    }
    await store.discardDraft();
  }
  let courses;
  try { courses = await loadCourses(); } catch (e) {
    view.innerHTML = h`<div class="empty" style="margin-top:40px"><p>Couldn't load the course list. Check your signal and try again.</p></div>`;
    return;
  }
  if (!isCurrent()) return;
  const course = start === 'setup' || start === 'discard-then-setup' ? courseById(courseId) : null;
  return course ? setup(view, course, isCurrent) : pickCourse(view, courses);
}

function pickCourse(view, courses) {
  view.innerHTML = h`<div class="head"><h1>Score a round</h1></div>
    <div class="search"><input id="q" type="search" placeholder="Which course?" aria-label="Which course?" autocomplete="off"></div>
    <div id="res" class="divrows" style="margin-top:12px"></div>`;
  const res = $('#res', view);
  $('#q', view).addEventListener('input', e => {
    const list = searchCourses(courses, e.target.value).slice(0, 30);
    res.innerHTML = e.target.value.trim()
      ? (list.length ? list.map(c => h`<a href="${link('score', c.id)}"><span class="grow"><span class="t">${c.name}</span><span class="s" style="display:block">${place(c)}</span></span></a>`).join('')
        : h`<div class="empty">No courses match “${e.target.value}”.</div>`)
      : '';
  });
  $('#q', view).focus();
}

async function setup(view, course, isCurrent) {
  const last = await store.lastPars(course.id);
  const st = { holes: course.holes === 9 ? 9 : (last?.holes || 18), tee: '', edited: false };
  const parsFor = n => (last && last.holes === n ? [...last.pars] : Array(n).fill(4));
  st.pars = parsFor(st.holes);
  st.confirmed = !!(last && last.holes === st.holes);
  if (!isCurrent()) return;
  const draw = () => {
    view.innerHTML = h`<div class="head"><a class="back" href="${link('course', course.id)}">‹ ${course.name}</a></div>
      <h1>Score a round</h1><p class="muted" style="margin:6px 0 18px">${course.name} · ${place(course)}</p>
      <div class="field"><span id="holes-l">Holes</span><div class="seg" style="grid-template-columns:1fr 1fr" role="radiogroup" aria-labelledby="holes-l">
        ${[9, 18].map(n => raw(h`<button type="button" role="radio" data-holes="${n}" aria-checked="${st.holes === n}" aria-pressed="${st.holes === n}">${n} holes</button>`))}</div></div>
      <div class="field"><span>Pars <span class="small muted">${st.confirmed ? '· from your last card here' : '· every hole is 4 until you edit'}</span></span>
        <button type="button" class="btn ghost" id="editpars" aria-expanded="false">Edit pars (total ${st.pars.reduce((a, b) => a + b, 0)})</button>
        <div class="pargrid" id="pargrid" hidden>${st.pars.map((p, i) => raw(h`<div class="parcell"><span>${i + 1}</span>
          <button type="button" class="iconbtn" data-par="${i}" data-d="-1" aria-label="Hole ${i + 1} par down">−</button><b class="tnum" aria-live="polite" aria-label="Hole ${i + 1} par ${p}">${p}</b>
          <button type="button" class="iconbtn" data-par="${i}" data-d="1" aria-label="Hole ${i + 1} par up">+</button></div>`))}</div></div>
      <label class="field"><span>Tee (optional)</span><input id="tee" value="${st.tee}" maxlength="30" placeholder="e.g. White"></label>
      <button class="btn primary block" id="start">Start on hole 1</button>`;
  };
  draw();
  view.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.holes) { st.holes = +b.dataset.holes; st.pars = parsFor(st.holes); st.confirmed = !!(last && last.holes === st.holes); st.tee = $('#tee', view).value; draw(); }
    if (b.id === 'editpars') { const g = $('#pargrid', view); g.hidden = !g.hidden; b.setAttribute('aria-expanded', !g.hidden); }
    if (b.dataset.par) {
      const i = +b.dataset.par; st.pars[i] = Math.min(6, Math.max(3, st.pars[i] + +b.dataset.d)); st.confirmed = true;
      b.parentElement.querySelector('b').textContent = st.pars[i];
      b.parentElement.querySelector('b').setAttribute('aria-label', `Hole ${i + 1} par ${st.pars[i]}`);
      $('#editpars', view).textContent = `Edit pars (total ${st.pars.reduce((a, c) => a + c, 0)})`;
    }
    if (b.id === 'start') {
      const card = { ...newCard({ id: globalThis.crypto.randomUUID(), course, holes: st.holes, pars: st.pars, parsConfirmed: st.confirmed, tee: $('#tee', view).value.trim() }), current: 0 };
      const saved = await store.saveDraft(card);
      track('scorecard_started');
      play(view, card, () => true, saved);
    }
  };
}

/** One hole per screen. Every change is saved to the draft at once. */
function play(view, card, isCurrent, lastSave = true) {
  document.body.classList.add('no-tabs');
  const st = { card, detail: false, grid: false, persisted: lastSave, finishing: false };
  const save = async () => { st.persisted = await store.saveDraft(st.card); };
  const i = () => st.card.current ?? 0;

  function holeScreen() {
    const c = st.card, n = i(), par = c.pars[n], t = cardTotals(c), strokes = c.strokes[n];
    const last = n === c.holes - 1;
    view.innerHTML = h`<div class="playhead"><button class="linkbtn" id="exit">‹ ${c.courseName}</button>
        <span class="small muted tnum" aria-live="polite">${t.scoredCount} of ${c.holes} scored${t.scoredCount ? ' · ' + fmtVsPar(t.vsPar) : ''}</span></div>
      ${st.persisted ? '' : raw('<p class="banner" role="alert">This phone isn’t saving. Keep this tab open.</p>')}
      <h1 class="holeh">Hole ${n + 1} <span>· Par ${par}</span></h1>
      ${c.scored[n] ? raw('<p class="small muted">Scored. Change it below if you need to.</p>') : ''}
      <div class="counter" role="group" aria-label="Strokes on hole ${n + 1}">
        <button type="button" class="big" data-k="s" data-d="-1" aria-label="One fewer stroke" ${strokes <= 1 ? 'disabled' : ''}>−</button>
        <b class="tnum" aria-live="polite" aria-label="Strokes, ${strokes}, par ${par}">${strokes}</b>
        <button type="button" class="big" data-k="s" data-d="1" aria-label="One more stroke" ${strokes >= 15 ? 'disabled' : ''}>+</button>
      </div>
      <button type="button" class="linkbtn" id="detail" aria-expanded="${st.detail}">${st.detail ? 'Hide hole details' : 'Add hole details'}</button>
      <div ${st.detail ? '' : 'hidden'}>
        <div class="detailrow"><span id="putts-l">Putts</span><div class="mini" role="group" aria-labelledby="putts-l">
          <button type="button" class="iconbtn" data-k="p" data-d="-1" aria-label="One fewer putt">−</button>
          <b class="tnum" aria-live="polite">${c.putts[n] ?? '–'}</b>
          <button type="button" class="iconbtn" data-k="p" data-d="1" aria-label="One more putt">+</button></div></div>
        ${par === 3 ? '' : raw(h`<div class="detailrow"><span id="fw-l">Fairway</span><div class="seg" style="grid-template-columns:repeat(4,1fr)" role="radiogroup" aria-labelledby="fw-l">
          ${FAIRWAY.map(([v, l]) => raw(h`<button type="button" role="radio" data-fw="${v}" aria-checked="${c.fairways[n] === v}" aria-pressed="${c.fairways[n] === v}">${l}</button>`))}</div></div>`)}
      </div>
      <div class="playnav">
        <button class="btn ghost" id="prev" ${n === 0 ? 'disabled' : ''}>‹ Back</button>
        <button class="btn ghost" id="grid" aria-expanded="${st.grid}">All holes</button>
        ${'wakeLock' in navigator ? raw(h`<button class="btn ghost" id="wake" aria-pressed="${!!wakeLock}">${wakeLock ? 'Screen stays on' : 'Keep screen on'}</button>`) : ''}
      </div>
      ${st.grid ? raw(h`<div class="holegrid" role="list">${c.pars.map((p, k) => raw(h`<button type="button" role="listitem" data-go="${k}" class="${k === n ? 'cur' : ''} ${c.scored[k] ? 'done' : ''}" aria-label="Hole ${k + 1}, ${c.scored[k] ? c.strokes[k] + ' strokes' : 'unplayed'}${k === n ? ', current' : ''}"><span>${k + 1}</span><b class="tnum">${c.scored[k] ? c.strokes[k] : ''}</b></button>`))}</div>`) : ''}
      <div class="savebar"><button class="btn primary block" id="savehole">Save ${strokes} · ${last ? 'Finish' : 'Next hole'}</button></div>`;
  }

  function summary() {
    const c = st.card, t = cardTotals(c);
    const unplayed = c.holes - t.scoredCount;
    view.innerHTML = h`<div class="playhead"><button class="linkbtn" id="back2">‹ Back to the card</button></div>
      <h1>${c.courseName}</h1>
      <div class="stats">
        <div class="stat"><b>${t.strokes}</b><span>strokes</span></div>
        <div class="stat"><b>${t.scoredCount ? fmtVsPar(t.vsPar) : '–'}</b><span>against par</span></div>
        <div class="stat"><b>${t.putts || '–'}</b><span>putts</span></div>
        <div class="stat"><b>${t.fairwayHoles ? `${t.fairwaysHit}/${t.fairwayHoles}` : '–'}</b><span>fairways</span></div>
      </div>
      ${raw(scorecardTable(c))}
      ${unplayed ? raw(h`<p class="notice" style="margin-top:14px">${unplayed} ${unplayed === 1 ? 'hole' : 'holes'} not scored. Save as a partial round? Partial rounds don't count toward your best round or average.</p>`) : ''}
      <button class="btn primary block" id="saveround" style="margin-top:16px">${unplayed ? 'Save as partial' : 'Save round'}</button>
      <button class="btn danger block" id="discard" style="margin-top:10px">Discard</button>`;
  }

  const draw = () => (st.finishing ? summary() : holeScreen());
  draw();

  view.onclick = async e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const c = st.card, n = i();
    if (b.dataset.k === 's') { c.strokes[n] = Math.min(15, Math.max(1, c.strokes[n] + +b.dataset.d)); await save(); draw(); focus(`[data-k="s"][data-d="${b.dataset.d}"]`); return; }
    if (b.dataset.k === 'p') { c.putts[n] = Math.min(9, Math.max(0, (c.putts[n] ?? 2) + (c.putts[n] == null ? 0 : +b.dataset.d))); await save(); draw(); focus(`[data-k="p"][data-d="${b.dataset.d}"]`); return; }
    if (b.dataset.fw) { c.fairways[n] = c.fairways[n] === b.dataset.fw ? null : b.dataset.fw; await save(); draw(); focus(`[data-fw="${b.dataset.fw}"]`); return; }
    if (b.dataset.go) { c.current = +b.dataset.go; st.grid = false; await save(); draw(); return; } // navigating never confirms a hole
    switch (b.id) {
      case 'detail': st.detail = !st.detail; draw(); focus('#detail'); break;
      case 'grid': st.grid = !st.grid; draw(); focus('#grid'); break;
      case 'prev': c.current = Math.max(0, n - 1); await save(); draw(); break;
      case 'wake': { const ok = await setWake(!wakeLock); if (!ok) { toast('This browser won’t keep the screen on here.'); b.remove(); } else draw(); break; }
      case 'savehole':
        c.scored[n] = true; // Save confirms the shown score, par included
        if (n === c.holes - 1) st.finishing = true; else c.current = n + 1;
        await save(); draw(); window.scrollTo(0, 0); break;
      case 'exit': location.hash = '#home'; break; // the draft stays; Home offers Resume
      case 'back2': st.finishing = false; draw(); break;
      case 'discard':
        if (await confirmSheet({ title: 'Discard this round?', body: 'The scorecard is deleted.', confirmLabel: 'Discard' })) {
          await store.discardDraft(); await setWake(false); document.body.classList.remove('no-tabs'); location.replace('#home');
        }
        break;
      case 'saveround': {
        b.disabled = true;
        const round = await store.finishDraft(); // idempotent: a double tap or a reload can't make two rounds
        await setWake(false);
        track('round_logged');
        document.body.classList.remove('no-tabs');
        if (round) {
          const { rateAfterRound } = await import('./rate.js');
          await rateAfterRound(round.courseId); // unrated: the sheet; rated: "Has your view changed?" (spec §2)
          toast('Round saved');
          location.replace(link('course', round.courseId));
        }
        break;
      }
    }
  };
  const focus = sel => view.querySelector(sel)?.focus();
}

/** Front nine / back nine table used by the finish summary and the round detail view. */
export function scorecardTable(c) {
  const nines = c.holes === 18 ? [[0, 9], [9, 18]] : [[0, 9]];
  return nines.map(([a, b]) => h`<table class="sctable"><thead><tr><th scope="row">Hole</th>${c.pars.slice(a, b).map((_, k) => raw(h`<th scope="col">${a + k + 1}</th>`))}</tr></thead>
    <tbody><tr><th scope="row">Par</th>${c.pars.slice(a, b).map(p => raw(h`<td>${p}</td>`))}</tr>
    <tr><th scope="row">Score</th>${c.strokes.slice(a, b).map((s, k) => raw(h`<td class="${c.scored[a + k] ? (s < c.pars[a + k] ? 'under' : s > c.pars[a + k] ? 'over' : '') : 'unp'}">${c.scored[a + k] ? s : '–'}</td>`))}</tr></tbody></table>`).join('');
}
