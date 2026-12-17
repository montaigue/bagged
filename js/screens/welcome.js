// First run: name and handicap → home course → tap the courses you've played.
import { loadCourses, courseById, place } from '../data.js';
import { searchCourses } from '../logic.js';
import { courseArt } from '../art.js';
import { store } from '../store.js';
import { track } from '../track.js';
import { h, raw, $, toast } from '../ui.js';

const st = { step: 1, name: '', handicap: '', home: null, picked: new Set() };

async function popular() {
  try { return (await (await fetch('data/popular-uk.json')).json()).map(courseById).filter(Boolean); }
  catch (e) { return []; }
}

export default async function welcome(view, _param, isCurrent = () => true) {
  const courses = await loadCourses();
  const profile = await store.getProfile();
  if (profile && !st.name) { st.name = profile.name || ''; st.handicap = profile.handicap ?? ''; st.home = profile.homeCourseId; }
  for (const p of await store.getPlayed()) st.picked.add(p.courseId);
  if (!isCurrent()) return; // the user moved on while data loaded (Codex)
  if (st.step === 1) return step1(view);
  if (st.step === 2) return step2(view, courses);
  const pop = await popular();
  if (!isCurrent()) return;
  return step3(view, courses, pop);
}

const dots = n => h`<p class="small muted" style="margin-bottom:12px">Step ${n} of 3</p>`;

function step1(view) {
  view.innerHTML = h`
    <div class="hero" style="height:230px">${raw(courseArt({ id: 'welcome-hero', type: 'links', country: 'UK' }, { w: 600, h: 300 }))}
      <div class="htext"><h1>Bagged</h1><p>Every course you play, rated and ranked.</p></div></div>
    <div style="margin-top:20px">${raw(dots(1))}
      <label class="field"><span>Your name</span><input id="name" autocomplete="given-name" maxlength="40" value="${st.name}" placeholder="First name is fine"></label>
      <label class="field"><span>Handicap (optional)</span><input id="hcp" type="number" inputmode="decimal" min="0" max="54" step="0.1" value="${st.handicap}" placeholder="e.g. 14.2"></label>
      <p class="small" id="err" style="color:var(--danger);min-height:22px"></p>
      <button class="btn primary block" id="next">Next</button>
      <p class="small muted" style="margin-top:14px">Demo: everything you add is saved on this device only. No sign-up needed.</p>
    </div>`;
  $('#next', view).addEventListener('click', () => {
    const name = $('#name', view).value.trim();
    const hcpRaw = $('#hcp', view).value.trim();
    const hcp = hcpRaw === '' ? '' : Number(hcpRaw);
    if (!name) { $('#err', view).textContent = 'Add your name so your profile has one.'; return $('#name', view).focus(); }
    if (hcp !== '' && (!Number.isFinite(hcp) || hcp < 0 || hcp > 54)) { $('#err', view).textContent = 'Handicap should be between 0 and 54.'; return $('#hcp', view).focus(); }
    st.name = name; st.handicap = hcp; st.step = 2;
    welcome(view);
  });
}

function step2(view, courses) {
  const home = st.home && courseById(st.home);
  view.innerHTML = h`${raw(dots(2))}<h1>Where’s home?</h1>
    <p class="muted" style="margin:8px 0 16px">Your home course or the one you play most.</p>
    <label class="search"><input id="q" type="search" placeholder="Search courses or towns" autocomplete="off" aria-label="Search courses"></label>
    <div id="chosen" style="margin-top:12px">${home ? raw(h`<div class="notice">Home: <b>${home.name}</b></div>`) : ''}</div>
    <div class="cards" id="res" style="margin-top:12px"></div>
    <div class="row" style="margin-top:20px"><button class="btn ghost" id="skip">Skip</button><button class="btn primary" id="next">Next</button></div>`;
  const res = $('#res', view);
  let t;
  $('#q', view).addEventListener('input', e => {
    clearTimeout(t);
    t = setTimeout(() => {
      const q = e.target.value.trim();
      res.innerHTML = q ? searchCourses(courses, q).slice(0, 8).map(c => h`<button class="pick" data-id="${c.id}" aria-pressed="${st.home === c.id}"><span class="tick">✓</span><span>${c.name}<span class="small muted" style="display:block">${place(c)}</span></span></button>`).join('') : '';
    }, 150);
  });
  res.addEventListener('click', e => {
    const b = e.target.closest('[data-id]'); if (!b) return;
    st.home = b.dataset.id;
    for (const x of res.children) x.setAttribute('aria-pressed', x === b);
    $('#chosen', view).innerHTML = h`<div class="notice">Home: <b>${courseById(st.home).name}</b></div>`;
  });
  $('#skip', view).addEventListener('click', () => { st.home = null; st.step = 3; welcome(view); });
  $('#next', view).addEventListener('click', () => { st.step = 3; welcome(view); });
}

function step3(view, courses, popularCourses) {
  const pickBtn = c => h`<button class="pick" data-id="${c.id}" aria-pressed="${st.picked.has(c.id)}"><span class="tick">✓</span><span>${c.name}</span></button>`;
  view.innerHTML = h`${raw(dots(3))}<h1>Tap the courses you’ve played</h1>
    <p class="muted" style="margin:8px 0 16px">Start your collection. You can rate and rank them later.</p>
    <p class="label" id="cnt" style="margin-bottom:10px"></p>
    <div class="pickgrid" id="grid">${popularCourses.map(c => raw(pickBtn(c)))}</div>
    <div class="section"><h2 style="margin-bottom:10px">Played somewhere else?</h2>
      <label class="search"><input id="q" type="search" placeholder="Search all UK courses" autocomplete="off" aria-label="Search courses"></label>
      <div class="pickgrid" id="res" style="margin-top:10px"></div></div>
    <div class="row" style="margin-top:24px"><button class="btn ghost" id="skip">Skip</button><button class="btn primary" id="done">Finish</button></div>`;
  const cnt = $('#cnt', view);
  const count = () => { cnt.textContent = st.picked.size ? `${st.picked.size} bagged` : ''; };
  count();
  const toggle = e => {
    const b = e.target.closest('[data-id]'); if (!b) return;
    const id = b.dataset.id;
    if (st.picked.has(id)) st.picked.delete(id); else st.picked.add(id);
    for (const x of view.querySelectorAll(`[data-id="${CSS.escape(id)}"]`)) x.setAttribute('aria-pressed', st.picked.has(id));
    count();
  };
  $('#grid', view).addEventListener('click', toggle);
  $('#res', view).addEventListener('click', toggle);
  let t;
  $('#q', view).addEventListener('input', e => {
    clearTimeout(t);
    t = setTimeout(() => {
      const q = e.target.value.trim();
      $('#res', view).innerHTML = q ? searchCourses(courses, q).slice(0, 12).map(pickBtn).join('') : '';
    }, 150);
  });
  const finish = async withPicks => {
    const existing = new Set((await store.getPlayed()).map(p => p.courseId));
    if (withPicks) for (const id of st.picked) if (!existing.has(id)) await store.markPlayed(id);
    const old = await store.getProfile();
    await store.saveProfile({ name: st.name, handicap: st.handicap === '' ? null : st.handicap, homeCourseId: st.home,
      top4: old?.top4 || [], onboarded: true });
    if (st.home && withPicks && !st.picked.has(st.home) && !existing.has(st.home)) await store.markPlayed(st.home);
    track('onboarding_done');
    toast(`Welcome, ${st.name}`);
    st.step = 1;
    location.hash = 'me';
  };
  $('#skip', view).addEventListener('click', () => finish(false));
  $('#done', view).addEventListener('click', () => finish(true));
}
