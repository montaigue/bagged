// Map: #map (filtered like Explore) and #map-<courseId> (focused on one course).
// No tile servers (the claude.ai sandbox blocks remote images): land comes from data/coast.json.
import { loadCourses, courseById, place } from '../data.js';
import { searchCourses } from '../logic.js';
import { loadCoast } from '../minimap.js';
import { h, raw, $ } from '../ui.js';
import { exploreState, OSM_CREDIT } from './explore.js';
import { link } from '../route.js';

const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/';
const CSS = [`${CDN}leaflet/1.9.4/leaflet.min.css`, `${CDN}leaflet.markercluster/1.5.3/MarkerCluster.min.css`];
const JS = [`${CDN}leaflet/1.9.4/leaflet.min.js`, `${CDN}leaflet.markercluster/1.5.3/leaflet.markercluster.min.js`];

let leafletReady = null;
function loadLeaflet() {
  if (!leafletReady) {
    // A failed load is retried on the next visit instead of being cached forever.
    setTimeout(() => leafletReady?.catch(() => { leafletReady = null; }), 0);
    for (const href of CSS) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.append(l); }
    leafletReady = JS.reduce((p, src) => p.then(() => new Promise((ok, fail) => {
      const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => fail(new Error('Map library failed to load'));
      document.head.append(s);
    })), Promise.resolve());
  }
  return leafletReady;
}

const COUNTRIES = [['', 'All'], ['UK', 'UK'], ['FR', 'France'], ['ES', 'Spain'], ['PT', 'Portugal']];
let map = null;
// Free the map (2,800 markers) as soon as the user leaves the map screen.
window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#map')) { map?.remove(); map = null; } });

export default async function mapScreen(view, focusId, isCurrent) {
  const courses = await loadCourses();
  const focus = focusId ? courseById(focusId) : null;
  const country = focus ? '' : exploreState.country;
  view.innerHTML = h`<div class="head"><a class="back" href="${focus ? '#course-' + focus.id : '#explore'}">‹ ${focus ? focus.name : 'Explore'}</a></div>
    <div class="chips" id="mc">${COUNTRIES.map(([v, l]) => raw(h`<button class="chip" data-c="${v}" aria-pressed="${country === v}">${l}</button>`))}</div>
    <div id="map" class="mapbox" role="region" aria-label="Map of courses"><p class="loading">Loading map…</p></div>
    ${raw(OSM_CREDIT)}`;
  let coast;
  try { [coast] = await Promise.all([loadCoast(), loadLeaflet()]); }
  catch (e) { $('#map', view).innerHTML = h`<div class="empty">The map couldn't load. ${e.message}.</div>`; return; }
  if (!isCurrent()) return;
  const L = window.L;
  $('#map', view).innerHTML = '';
  map?.remove();
  map = L.map($('#map', view), { zoomControl: true, attributionControl: false, minZoom: 4, maxZoom: 14, preferCanvas: true });
  if (coast) L.geoJSON(coast, { interactive: false, style: f => ({ color: '#b3a684', weight: 0.8, fillColor: f.properties.ctx ? '#ece5d2' : '#ddd2b4', fillOpacity: 1 }) }).addTo(map);
  const dot = (gold) => L.divIcon({ className: gold ? 'pin pin-curated' : 'pin', iconSize: gold ? [14, 14] : [10, 10] });
  let layer = null;
  function draw(c) {
    layer?.remove();
    layer = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 48, chunkedLoading: true });
    const list = searchCourses(courses, '', { country: c || undefined });
    for (const course of list) {
      const m = L.marker([course.lat, course.lon], { icon: dot(course.curated), title: course.name, keyboard: false });
      m.bindPopup(() => h`<b>${course.name}</b><br><span>${place(course)}</span><br><a href="${link('course', course.id)}">Open course ›</a>`);
      layer.addLayer(m);
    }
    layer.addTo(map);
    if (focus) map.setView([focus.lat, focus.lon], 11);
    else if (list.length) map.fitBounds(L.latLngBounds(list.map(x => [x.lat, x.lon])), { padding: [20, 20] });
  }
  draw(country);
  if (focus) L.marker([focus.lat, focus.lon], { icon: L.divIcon({ className: 'pin pin-focus', iconSize: [18, 18] }), zIndexOffset: 1000 }).addTo(map).bindPopup(h`<b>${focus.name}</b>`).openPopup();
  $('#mc', view).addEventListener('click', e => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    for (const x of b.parentElement.children) x.setAttribute('aria-pressed', x === b);
    if (b.dataset.c) exploreState.country = b.dataset.c;
    draw(b.dataset.c);
  });
}
