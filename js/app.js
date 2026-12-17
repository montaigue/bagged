// Bagged: router and tab bar.
// Routes (plain hash names, as the claude.ai sandbox requires):
// #welcome #home #explore #dream #map #log #log-<courseId> #lists #list-<id> #me #course-<id> #friend-<id>
// v2: #score #score-<courseId> #rate #top100 #groups #group-<id>  (#rank redirects to #rate)
import { store } from './store.js';
import { loadCourses } from './data.js';
import { h, revokeUrls, closeOverlay, sheet } from './ui.js';
import { parseHash } from './route.js';

const screens = new Map();
export function register(name, render) { screens.set(name, render); }

const TAB_FOR = { home: 'home', explore: 'explore', dream: 'explore', map: 'explore', course: null, log: 'log', score: 'log', lists: 'explore', list: 'explore', me: 'me', rate: 'me', friend: 'home', top100: 'home', groups: 'groups', group: 'groups' };

export function go(name) { location.hash = name; }

const view = document.getElementById('view');
let renderSeq = 0;

async function route() {
  const seq = ++renderSeq;
  window.baggedNavs = (window.baggedNavs || 0) + 1;
  let { name, param } = parseHash(location.hash);
  const profile = await store.getProfile();
  if (!screens.has(name)) {
    name = profile?.onboarded ? 'home' : 'welcome';
    history.replaceState(null, '', '#' + name);
  }
  closeOverlay();
  revokeUrls();
  view.onclick = null; // screen-level click handlers (scorecard) never outlive their screen
  document.body.classList.toggle('no-tabs', name === 'welcome' || name === 'rate'); // score adds it while a card is open
  const tab = TAB_FOR[name];
  for (const a of document.querySelectorAll('#tabbar a')) {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  // A slow screen (bad signal) shows a loading line instead of the previous screen.
  const slow = setTimeout(() => { if (seq === renderSeq) view.innerHTML = '<p class="loading" role="status">Loading…</p>'; }, 250);
  try {
    await screens.get(name)(view, param, () => seq === renderSeq);
  } catch (e) {
    console.error(e);
    if (seq === renderSeq) view.innerHTML = h`<div class="empty"><p>Something went wrong loading this screen.</p><a class="btn" href="#home">Go home</a></div>`;
  }
  clearTimeout(slow);
  if (seq === renderSeq) {
    window.scrollTo(0, 0);
    view.focus({ preventScroll: true });
  }
}

async function start() {
  const modules = ['home', 'explore', 'course', 'log', 'rate', 'score', 'top100', 'groups', 'welcome', 'me', 'lists', 'dream', 'map', 'friend'];
  await Promise.all(modules.map(m => import(`./screens/${m}.js`).then(mod => mod.default && register(m, mod.default)).catch(e => console.warn('screen', m, e.message))));
  if (screens.has('lists')) register('list', screens.get('lists'));
  if (screens.has('groups')) register('group', screens.get('groups'));
  await import('./community.js').catch(e => console.warn('community', e.message));
  try { await loadCourses(); } catch (e) {
    // No course list (bad signal). A round in progress must still open: its card carries the course name and pars.
    if (await store.getDraft()) location.replace('#score');
    else {
      view.innerHTML = h`<div class="empty"><p>Couldn't load the course list.</p><p class="small muted">${e.message}</p><a class="btn" href="">Try again</a></div>`;
      return;
    }
  }
  // "+" opens a choice instead of jumping straight to the log form.
  document.querySelector('#tabbar .logtab')?.addEventListener('click', async e => {
    e.preventDefault();
    const draft = await store.getDraft();
    const choice = await sheet({ title: 'Add', buttons: [
      ...(draft ? [{ label: `Resume round · ${draft.courseName}`, value: '#score', kind: 'primary' }] : []),
      { label: 'Score a round', value: draft ? '#score-new' : '#score', kind: draft ? 'ghost' : 'primary' },
      { label: 'Log a past round', value: '#log' },
    ] });
    if (choice) location.hash = choice;
  });
  window.addEventListener('hashchange', route);
  await route();
  import('./screens/whatsnew.js').then(m => m.maybeShowWhatsNew()).catch(e => console.warn('whatsnew', e.message));
}

start();
