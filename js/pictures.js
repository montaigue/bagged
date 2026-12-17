// Which picture a course shows, everywhere: your newest photo, then a freely licensed photo, then artwork.
import { h, blobUrl } from './ui.js';
import { courseArt } from './art.js';

let licensedPromise;
/** data/photos.json: { [courseId]: { full, thumb, author, licence, source } } (Wikimedia Commons, checked by hand). */
export function loadLicensed() {
  if (!licensedPromise) licensedPromise = fetch('data/photos.json').then(r => (r.ok ? r.json() : {})).catch(() => ({}));
  return licensedPromise;
}

/** size: 'full' (heroes, tie pick) or 'thumb' (list rows). */
export function pickPicture(course, { ownPhoto, licensed } = {}, size = 'full') {
  if (ownPhoto) return { kind: 'own', blob: ownPhoto.blob };
  if (licensed) return { kind: 'licensed', src: licensed[size] || licensed.full, credit: `Photo: ${licensed.author}, ${licensed.licence}, Wikimedia Commons` };
  return { kind: 'art' };
}

/** The <img> or <svg> for a picked picture. Thumbs load lazily at a fixed size, on a sand placeholder. */
export function pictureHtml(course, pic, { w = 600, h: ht = 320, lazy = false } = {}) {
  const loading = lazy ? 'lazy' : 'eager';
  if (pic.kind === 'own') return h`<img src="${blobUrl(pic.blob)}" alt="Your photo of ${course.name}" width="${w}" height="${ht}" loading="${loading}">`;
  if (pic.kind === 'licensed') return h`<img src="${pic.src}" alt="${course.name}" width="${w}" height="${ht}" loading="${loading}">`;
  return courseArt(course, { w, h: ht });
}
