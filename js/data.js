// Loads course data from the app's own files, once.
import { mergeCourses, visibleFacts, normalise } from './logic.js';

let courses = null;
let byId = null;
let loading = null;

async function getJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Could not load ${path} (${res.status})`);
  return res.json();
}

export function loadCourses() {
  if (courses) return Promise.resolve(courses);
  if (!loading) {
    const curatedFiles = ['uk', 'fr', 'es', 'pt'].map(k => getJson(`data/curated-${k}.json`).catch(() => []));
    loading = Promise.all([getJson('data/courses-uk.json'), getJson('data/name-overrides.json').catch(() => ({})), ...curatedFiles]).then(([list, names, ...curated]) => {
      const osm = list.map(c => (names[c.id] ? { ...c, name: names[c.id] } : c));
      if (curated.some(c => !c.length)) console.warn('Some curated course files failed to load; those courses are hidden this visit.');
      // Pre-normalise searchable text once, so typing in search stays fast on phones.
      courses = mergeCourses(osm, curated.flat()).map(visibleFacts).map(c => ({ ...c, _n: normalise(c.name), _t: normalise(c.town), _r: normalise(c.region) }));
      byId = new Map(courses.map(c => [c.id, c]));
      return courses;
    }).catch(e => { loading = null; throw e; }); // let the next screen try again (bad signal on the course)
  }
  return loading;
}

export const courseById = id => byId?.get(id);
export const coursesById = () => Object.fromEntries(byId || []);

export const NATION_SHORT = { England: 'England', Scotland: 'Scotland', Wales: 'Wales', 'Northern Ireland': 'N. Ireland' };
export const COUNTRY_NAME = { UK: 'United Kingdom', FR: 'France', ES: 'Spain', PT: 'Portugal' };
export const place = c => [c.town || c.region, c.nation ? NATION_SHORT[c.nation] : COUNTRY_NAME[c.country]].filter(Boolean).join(', ');
