// Lists: #lists (editor's picks + my lists) and #list-<id> (view; edit your own).
import { loadCourses, courseById, place } from '../data.js';
import { searchCourses, mergeRanking } from '../logic.js';
import { courseArt } from '../art.js';
import { store } from '../store.js';
import { h, raw, $, toast, confirmSheet } from '../ui.js';
import { courseCard, markSets } from './explore.js';
import { extendCoursePage } from './course.js';
import { link } from '../route.js';

let starters = null;
export async function starterLists() {
  if (!starters) starters = await fetch('data/starter-lists.json').then(r => (r.ok ? r.json() : [])).catch(() => []);
  return starters;
}

const cover = ids => {
  const cs = ids.map(courseById).filter(Boolean).slice(0, 3);
  return h`<span class="lcover">${cs.map(c => raw(h`<span>${raw(courseArt(c, { w: 120, h: 120 }))}</span>`))}</span>`;
};
const listRow = l => h`<a class="lrow" href="${link('list', l.id)}">${raw(cover(l.courseIds))}<span class="grow"><b>${l.title}</b>
  <span class="small muted" style="display:block">${l.courseIds.length} course${l.courseIds.length === 1 ? '' : 's'}${l.editorial ? ' · Editor’s pick' : ''}</span></span>›</a>`;

/** "In lists" on course pages. */
extendCoursePage(async course => {
  const [mine, picks] = await Promise.all([store.getLists(), starterLists()]);
  const ins = [...picks, ...mine].filter(l => l.courseIds.includes(course.id));
  if (!ins.length) return '';
  return h`<div class="section"><div class="sh"><h2>In lists</h2></div><div class="lrows">${ins.map(l => raw(listRow(l)))}</div></div>`;
}, 80);

export default async function lists(view, id, isCurrent) {
  await loadCourses();
  if (id) return listDetail(view, id, isCurrent);
  const [mine, picks] = await Promise.all([store.getLists(), starterLists()]);
  if (!isCurrent()) return;
  view.innerHTML = h`<div class="head"><h1>Lists</h1><button class="btn primary" id="new">+ New list</button></div>
    <div class="section" style="margin-top:8px"><div class="sh"><h2>My lists</h2></div>
      ${mine.length ? raw(h`<div class="lrows">${mine.map(l => raw(listRow(l)))}</div>`) : raw('<div class="empty">Make a list: your Scottish trip, best value in Surrey, courses to play with Dad…</div>')}</div>
    <div class="section"><div class="sh"><h2>Editor’s picks</h2></div><div class="lrows">${picks.map(l => raw(listRow(l)))}</div></div>`;
  $('#new', view).addEventListener('click', async () => {
    const l = await store.saveList({ title: 'New list', description: '', courseIds: [] });
    location.hash = `list-${l.id}`;
  });
}

async function listDetail(view, id, isCurrent) {
  const courses = await loadCourses();
  const picks = await starterLists();
  let list = picks.find(l => l.id === id) || (await store.getLists()).find(l => l.id === id);
  if (!isCurrent()) return;
  if (!list) {
    view.innerHTML = h`<div class="empty" style="margin-top:40px"><h2>List not found</h2><p class="muted" style="margin:8px 0">It may have been deleted.</p><a class="btn" href="#lists">All lists</a></div>`;
    return;
  }
  const own = !list.editorial;
  const marks = await markSets();
  const save = async () => { list = await store.saveList(list); };

  function draw() {
    const items = list.courseIds.map(courseById).filter(Boolean);
    view.innerHTML = h`<div class="head"><a class="back" href="#lists">‹ Lists</a>${own ? raw('<button class="btn danger" id="del">Delete</button>') : ''}</div>
      ${own ? raw(h`<label class="field"><span>Title</span><input id="lt" maxlength="80" value="${list.title}"></label>
        <label class="field"><span>Description</span><textarea id="ld" maxlength="300" style="min-height:70px" placeholder="What ties these courses together?">${list.description}</textarea></label>`)
        : raw(h`<h1>${list.title}</h1><p class="muted" style="margin-top:8px">${list.description}</p><p style="margin-top:10px"><span class="badge">Editor’s pick</span></p>`)}
      <div class="section"><div class="sh"><h2>${items.length} course${items.length === 1 ? '' : 's'}</h2></div>
        ${items.length ? raw(own
          ? h`<div class="rows" id="items">${items.map((c, i) => raw(h`<div><span class="num">${i + 1}</span>
              <a class="grow" href="${link('course', c.id)}" style="color:var(--ink);text-decoration:none"><b>${c.name}</b><span class="small muted" style="display:block">${place(c)}</span></a>
              <button class="iconbtn" data-mv="${i}" data-d="-1" aria-label="Move ${c.name} up" ${i === 0 ? 'disabled' : ''}>↑</button>
              <button class="iconbtn" data-mv="${i}" data-d="1" aria-label="Move ${c.name} down" ${i === items.length - 1 ? 'disabled' : ''}>↓</button>
              <button class="iconbtn" data-rm="${c.id}" aria-label="Remove ${c.name}">✕</button></div>`))}</div>`
          : h`<div class="cards">${items.map(c => raw(courseCard(c, { played: marks.played.has(c.id), bucketed: marks.bucket.has(c.id) })))}</div>`)
          : raw('<div class="empty">No courses yet. Add some below.</div>')}
      </div>
      ${own ? raw(h`<div class="section"><div class="sh"><h3>Add a course</h3></div>
        <label class="search"><input id="aq" type="search" placeholder="Search courses" autocomplete="off" aria-label="Search courses to add"></label>
        <div class="pickgrid" id="ar" style="margin-top:10px"></div></div>`) : ''}`;
    if (!own) return;
    $('#lt', view).addEventListener('change', async e => { list.title = e.target.value.trim() || 'Untitled list'; await save(); toast('Saved'); });
    $('#ld', view).addEventListener('change', async e => { list.description = e.target.value.trim(); await save(); toast('Saved'); });
    $('#items', view)?.addEventListener('click', async e => {
      const mv = e.target.closest('[data-mv]'), rm = e.target.closest('[data-rm]');
      if (mv) {
        const i = +mv.dataset.mv, j = i + +mv.dataset.d;
        const ids = list.courseIds.filter(x => courseById(x));
        [ids[i], ids[j]] = [ids[j], ids[i]];
        // Keep courses whose data didn't load this time, instead of dropping them from the saved list.
        list.courseIds = mergeRanking(ids, list.courseIds); await save(); draw();
        view.querySelector(`[data-mv="${j}"][data-d="${mv.dataset.d}"]:not([disabled])`)?.focus();
      }
      if (rm) { list.courseIds = list.courseIds.filter(x => x !== rm.dataset.rm); await save(); draw(); }
    });
    let t;
    $('#aq', view).addEventListener('input', e => {
      clearTimeout(t);
      t = setTimeout(() => {
        const q = e.target.value.trim();
        $('#ar', view).innerHTML = q ? searchCourses(courses, q).slice(0, 10).map(c => h`<button class="pick" data-add="${c.id}" aria-pressed="${list.courseIds.includes(c.id)}"><span class="tick">✓</span><span>${c.name}<span class="small muted" style="display:block">${place(c)}</span></span></button>`).join('') : '';
      }, 150);
    });
    $('#ar', view).addEventListener('click', async e => {
      const b = e.target.closest('[data-add]'); if (!b) return;
      if (list.courseIds.includes(b.dataset.add)) { toast('Already in this list'); return; }
      list.courseIds = [...list.courseIds, b.dataset.add];
      await save(); draw(); toast('Added');
      $('#aq', view).focus();
    });
    $('#del', view).addEventListener('click', async () => {
      if (await confirmSheet({ title: 'Delete this list?', body: 'The courses stay bagged; only the list goes.', confirmLabel: 'Delete list' })) {
        await store.deleteList(list.id); toast('List deleted'); location.hash = 'lists';
      }
    });
  }
  draw();
}
