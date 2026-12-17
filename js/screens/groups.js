// Groups (spec §9; tab renamed from "Clubs"): #groups (your groups, discover, create) and #group-<id> (feed, top courses).
// Demo: sample groups come from data/sample.json; groups you create, your memberships and posts live on this device.
import { loadCourses, courseById, place } from '../data.js';
import { topCourses, ballot, rankRatings, normalise, searchCourses } from '../logic.js';
import { store } from '../store.js';
import { h, raw, $, sheet, toast, fmtDate } from '../ui.js';
import { loadSample } from '../community.js';
import { avatarHtml } from './me.js';
import { link } from '../route.js';

const RULES = 'Be kind. No selling. Photos are reviewed.';
const SAMPLE_LINE = 'Sample groups, members and posts are invented for the demo. Groups you create stay on this device until the beta.';
const COVERS = { dawn: ['#f3d9c4', '#9fb39a', '#5b7b45'], day: ['#cfe0e6', '#7fa585', '#3a6b3c'], golden: ['#f2d58f', '#b9a76d', '#6f8f4e'], dusk: ['#c9bfdc', '#8c7fa3', '#3f6a3a'] };
const k = n => (n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(n));

function cover(style, w = 600, ht = 160) {
  const [sky, far, near] = COVERS[style] || COVERS.day;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${ht}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="${w}" height="${ht}" fill="${sky}"/><path d="M0 ${ht * 0.62} Q${w * 0.3} ${ht * 0.45} ${w * 0.6} ${ht * 0.6} T${w} ${ht * 0.55} V${ht} H0Z" fill="${far}"/><path d="M0 ${ht * 0.8} Q${w * 0.4} ${ht * 0.66} ${w} ${ht * 0.78} V${ht} H0Z" fill="${near}"/></svg>`;
}

async function loadAll() {
  const [sample, mine, memberships] = await Promise.all([loadSample(), store.getGroups(), store.getMemberships()]);
  const sampleGroups = (sample?.groups || []).map(g => ({ ...g, sample: true }));
  return { sample, groups: [...sampleGroups, ...mine], memberships: new Set(memberships) };
}

export default async function groups(view, id, isCurrent) {
  await loadCourses();
  const data = await loadAll();
  if (!isCurrent()) return;
  if (id) return groupPage(view, id, data, isCurrent);

  const yours = data.groups.filter(g => data.memberships.has(g.id));
  const groupRow = g => h`<a href="${link('group', g.id)}"><span class="gcover">${raw(cover(g.cover, 96, 72))}</span><span class="grow"><span class="t">${g.name}</span><span class="s" style="display:block">${g.area || 'Anywhere'} · ${g.sample ? `${k(g.memberCount + (data.memberships.has(g.id) ? 1 : 0))} members` : 'your group'}</span></span>›</a>`;
  view.innerHTML = h`<div class="head"><h1>Groups</h1><button class="btn ghost" id="create">Create a group</button></div>
    <p class="sample-line">${SAMPLE_LINE}</p>
    <div class="section" style="margin-top:12px"><div class="sh"><h2>Your groups</h2></div>
      ${yours.length ? raw(h`<div class="divrows">${yours.map(g => raw(groupRow(g)))}</div>`)
        : raw(h`<div class="empty">You haven’t joined a group yet.<br><a class="btn" href="#discover" id="todiscover">Discover groups</a></div>`)}</div>
    <div class="section" id="discover"><div class="sh"><h2>Discover</h2></div>
      <label class="search"><input id="gq" type="search" placeholder="Search groups or areas" aria-label="Search groups" autocomplete="off"></label>
      <div class="divrows" id="glist" style="margin-top:10px"></div></div>`;

  const list = $('#glist', view);
  const draw = q => {
    const n = normalise(q);
    const hits = data.groups.filter(g => !n || normalise(g.name).includes(n) || normalise(g.area).includes(n));
    list.innerHTML = hits.length ? hits.map(groupRow).join('') : h`<div class="empty">No groups match “${q}”.</div>`;
  };
  draw('');
  $('#gq', view).addEventListener('input', e => draw(e.target.value));
  $('#todiscover', view)?.addEventListener('click', e => { e.preventDefault(); $('#gq', view).focus(); });

  $('#create', view).addEventListener('click', async () => {
    let style = 'dawn';
    const r = await sheet({ title: 'Create a group', collect: true,
      content: h`<label class="field"><span>Name (3 to 40 characters)</span><input id="g-name" maxlength="40" placeholder="e.g. Kent Hackers"></label>
        <label class="field"><span>Area</span><input id="g-area" maxlength="40" placeholder="e.g. Kent"></label>
        <label class="field"><span>Description (up to 300 characters)</span><textarea id="g-desc" maxlength="300"></textarea></label>
        <div class="field"><span id="cov-l">Cover</span><div class="covers" role="radiogroup" aria-labelledby="cov-l">${Object.keys(COVERS).map(s => raw(h`<button type="button" role="radio" data-cover="${s}" aria-checked="${s === style}" aria-label="${s}">${raw(cover(s, 120, 60))}</button>`))}</div></div>
        <p class="small muted" id="g-err" role="alert"></p>`,
      onOpen: el => el.querySelector('.covers').addEventListener('click', e => {
        const b = e.target.closest('[data-cover]'); if (!b) return;
        style = b.dataset.cover;
        for (const x of b.parentElement.children) x.setAttribute('aria-checked', x === b);
      }),
      buttons: [{ label: 'Create group', value: 'go', kind: 'primary' }, { label: 'Cancel', value: null }] });
    if (r.value !== 'go') return;
    const g = await store.createGroup({ name: r.fields['g-name'], area: r.fields['g-area'], description: r.fields['g-desc'], cover: style },
      { taken: (data.sample?.groups || []).map(x => x.name) });
    if (g.error) { toast(g.error); return; }
    toast(`${g.name} created. You’re its admin.`);
    location.hash = link('group', g.id).slice(1);
  });
}

async function groupPage(view, id, data, isCurrent) {
  const g = data.groups.find(x => x.id === id);
  if (!g) { view.innerHTML = h`<div class="empty" style="margin-top:40px"><h2>Group not found</h2><a class="btn" href="#groups">Back to Groups</a></div>`; return; }
  const [profile, myPosts, ratings] = await Promise.all([store.getProfile(), store.getPosts(id), store.getRatings()]);
  const me = await avatarHtml(profile, 34);
  if (!isCurrent()) return;
  const member = data.memberships.has(id);
  const golfers = data.sample?.golfers || [];
  const byId = new Map(golfers.map(x => [x.id, x]));
  const members = golfers.filter(x => x.groups.includes(id));
  const top = topCourses(members, member ? ballot(rankRatings(ratings)) : [], cid => courseById(cid)?.name || cid, 10).filter(r => courseById(r.courseId));
  const posts = [...(data.sample?.posts || []).filter(p => p.groupId === id).map(p => ({ ...p, sample: true })), ...myPosts]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const st = { courseId: null };

  const postHtml = p => {
    const author = p.sample ? byId.get(p.authorId) : null;
    const c = p.courseId && courseById(p.courseId);
    return h`<div class="post">${p.sample ? raw(h`<span class="avatar" aria-hidden="true">${(author?.name || '?')[0]}</span>`) : raw(me)}
      <div class="grow"><p><b>${p.sample ? author?.name || 'Golfer' : profile.name}</b>${p.sample ? raw(' <span class="badge sample">Sample</span>') : ''} <span class="small muted">${fmtDate(p.createdAt.slice(0, 10))}</span></p>
      <p style="margin-top:4px;overflow-wrap:anywhere">${p.text}</p>${c ? raw(h`<a class="small" href="${link('course', c.id)}">⛳ ${c.name}</a>`) : ''}</div></div>`;
  };

  view.innerHTML = h`<div class="head"><a class="back" href="#groups">‹ Groups</a></div>
    <div class="gcoverlg">${raw(cover(g.cover))}</div>
    <div class="caption"><h1>${g.name}</h1><p>${g.area || 'Anywhere'} · ${g.sample ? `${k(g.memberCount + (member ? 1 : 0))} members` : g.admin ? 'You’re the admin' : 'Your group'}</p></div>
    ${g.description ? raw(h`<p style="margin-top:10px;color:var(--ink2)">${g.description}</p>`) : ''}
    <button class="btn ${member ? '' : 'primary'} block" id="join" style="margin-top:14px" aria-pressed="${member}">${member ? 'Leave group' : 'Join group'}</button>
    <p class="small muted" style="margin-top:8px">${RULES}</p>
    ${g.sample ? raw(h`<p class="sample-line">${SAMPLE_LINE}</p>`) : ''}

    ${member ? raw(h`<div class="section"><div class="sh"><h2>Post</h2></div>
      <label class="field" style="margin:0"><span class="visually-hidden">Write a post</span><textarea id="ptext" maxlength="600" placeholder="Share a round, ask for a tee time…" aria-describedby="pcnt"></textarea></label>
      <div class="row" style="align-items:center;margin-top:8px"><button type="button" class="btn ghost" id="tag">⛳ Tag a course</button><span class="small muted tnum" id="pcnt" aria-live="polite">0/500</span></div>
      <p class="small" id="tagged"></p>
      <button class="btn primary block" id="post" disabled style="margin-top:8px">Post</button></div>`) : ''}

    <div class="section"><div class="sh"><h2>Posts</h2></div>
      ${posts.length ? raw(h`<div class="feed">${posts.map(p => raw(postHtml(p)))}</div>`) : raw(h`<div class="empty">Be the first to post.</div>`)}</div>

    <div class="section"><div class="sh"><h2>Top courses</h2>${g.sample ? raw('<span class="badge sample">Sample</span>') : ''}</div>
      ${top.length ? raw(h`<div class="divrows">${top.map((r, i) => { const c = courseById(r.courseId); return raw(h`<a href="${link('course', c.id)}"><span class="row-rank">${i + 1}</span><span class="grow"><span class="t">${c.name}</span><span class="s" style="display:block">${place(c)}</span></span><span class="row-right">${r.points} pts</span></a>`); })}</div>
        <p class="small muted" style="margin-top:8px">From members’ top 10s: #1 earns 10 points, down to 1 for #10. Only courses they loved or liked count.</p>`)
        : raw(h`<div class="empty">No member ballots yet. Rate some courses you loved and join to add yours.</div>`)}</div>`;

  $('#join', view).addEventListener('click', async () => {
    const joined = await store.toggleMembership(id);
    toast(joined ? `You joined ${g.name}` : `You left ${g.name}`);
    if (isCurrent()) groups(view, id, isCurrent);
  });
  if (!member) return;
  const text = $('#ptext', view), cnt = $('#pcnt', view), postBtn = $('#post', view);
  const count = () => { const n = text.value.trim().length; cnt.textContent = `${text.value.length}/500`; postBtn.disabled = n === 0 || text.value.length > 500; cnt.style.color = text.value.length > 500 ? 'var(--danger)' : ''; };
  text.addEventListener('input', count);
  $('#tag', view).addEventListener('click', async () => {
    const courses = await loadCourses();
    let hits = [];
    const choice = await sheet({ title: 'Tag a course',
      content: h`<label class="search" style="margin-bottom:12px"><input id="tq" type="search" placeholder="Search courses" aria-label="Search courses" autocomplete="off"></label><div id="tres" class="stack"></div>`,
      onOpen: el => el.querySelector('#tq').addEventListener('input', e => {
        hits = searchCourses(courses, e.target.value).slice(0, 8);
        el.querySelector('#tres').innerHTML = hits.map((c, i) => h`<button class="btn ghost block" data-hit="${i}">${c.name}</button>`).join('');
        for (const b of el.querySelectorAll('[data-hit]')) b.addEventListener('click', () => { st.courseId = hits[+b.dataset.hit].id; el.querySelector('button[data-i="0"]').click(); });
      }),
      buttons: [{ label: 'Done', value: true }, { label: 'Remove tag', value: 'clear' }] });
    if (choice === 'clear') st.courseId = null;
    $('#tagged', view).textContent = st.courseId ? `Tagged: ${courseById(st.courseId).name}` : '';
  });
  postBtn.addEventListener('click', async () => {
    postBtn.disabled = true;
    const p = await store.addPost({ groupId: id, text: text.value, courseId: st.courseId });
    if (p.error) { toast(p.error); count(); return; }
    toast('Posted');
    if (isCurrent()) groups(view, id, isCurrent);
  });
}
