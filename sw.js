// Offline support. Network first, so a new version reaches people on their next visit;
// the cache is only used when the network fails. Bump CACHE to drop old cached files.
const CACHE = 'bagged-1';
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'data/coast.json',
  'data/courses-uk.json',
  'data/curated-es.json',
  'data/curated-fr.json',
  'data/curated-pt.json',
  'data/curated-uk.json',
  'data/name-overrides.json',
  'data/our-top100.json',
  'data/photos.json',
  'data/popular-uk.json',
  'data/sample.json',
  'data/starter-lists.json',
  'js/app.js',
  'js/art.js',
  'js/community.js',
  'js/data.js',
  'js/keys.js',
  'js/logic.js',
  'js/minimap.js',
  'js/photos.js',
  'js/pictures.js',
  'js/route.js',
  'js/screens/course.js',
  'js/screens/dream.js',
  'js/screens/explore.js',
  'js/screens/friend.js',
  'js/screens/groups.js',
  'js/screens/home.js',
  'js/screens/lists.js',
  'js/screens/log.js',
  'js/screens/map.js',
  'js/screens/me.js',
  'js/screens/rate.js',
  'js/screens/score.js',
  'js/screens/top100.js',
  'js/screens/welcome.js',
  'js/screens/whatsnew.js',
  'js/store.js',
  'js/track.js',
  'js/ui.js',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true })
    .then(hit => hit || (req.mode === 'navigate' ? caches.match('./') : Response.error()))));
});
