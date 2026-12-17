// Pure functions: search, ranking placement, stats. No DOM, no storage. Tested with node --test.

export function normalise(s) {
  return String(s ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const byName = (a, b) => a.name.localeCompare(b.name, 'en');

export function searchCourses(courses, query, { country, nation } = {}) {
  const q = normalise(query);
  let list = courses.filter(c => (!country || c.country === country) && (!nation || c.nation === nation));
  if (!q) return [...list].sort(byName);
  const prefix = [], other = [];
  for (const c of list) {
    const name = c._n ?? normalise(c.name);
    if (name.startsWith(q)) prefix.push(c);
    else if (name.includes(q) || (c._t ?? normalise(c.town)).includes(q) || (c._r ?? normalise(c.region)).includes(q)) other.push(c);
  }
  return [...prefix.sort(byName), ...other.sort(byName)];
}

/* ---- Lists ---- */

/** After reordering the ids we could see, put back any stored ids the edit didn't include (courses whose data
 *  failed to load, or ids added meanwhile), each right after the id that preceded it in the stored order. */
export function mergeRanking(placed, stored) {
  const out = [...placed];
  const seen = new Set(placed);
  let prev = null;
  for (const id of stored) {
    if (!seen.has(id)) {
      out.splice(prev == null ? 0 : out.indexOf(prev) + 1, 0, id);
      seen.add(id);
    }
    prev = id;
  }
  return out;
}


/* ---- v2 ratings: tier + optional categories give a score out of 10 ---- */

export const TIERS = [
  { id: 'loved', label: 'Loved it', min: 8, max: 10 },
  { id: 'liked', label: 'Liked it', min: 6, max: 7.9 },
  { id: 'fine', label: 'It was fine', min: 4, max: 5.9 },
  { id: 'not', label: 'Not for me', min: 1, max: 3.9 },
];
export const CATEGORIES = [
  { id: 'layout', label: 'Layout' }, { id: 'condition', label: 'Condition' }, { id: 'value', label: 'Value' },
  { id: 'scenery', label: 'Scenery' }, { id: 'nineteenth', label: '19th hole' },
];
const TIER = Object.fromEntries(TIERS.map(t => [t.id, t]));
const TIE_GAP = 0.05;

/** min + (catAvg − 1) / 4 × (max − min), averaging only the categories that were set; no categories = middle. */
export function ratingScore(tier, cats = {}) {
  const t = TIER[tier];
  const set = Object.values(cats || {}).filter(v => typeof v === 'number' && v >= 1 && v <= 5);
  if (!set.length) return (t.min + t.max) / 2;
  const avg = set.reduce((a, b) => a + b, 0) / set.length;
  return t.min + ((avg - 1) / 4) * (t.max - t.min);
}

export const fmtScore = n => (Math.round(n * 10 + 1e-9) / 10).toFixed(1);

const tied = (a, b) => a.tier === b.tier && Math.abs(a.score - b.score) < TIE_GAP;
const newestFirst = (a, b) => (b.ratedAt || '').localeCompare(a.ratedAt || '');

/** Groups of tied ratings, best group first; each group in its tie order. Ratings gain a computed `score`. */
function tieGroups(ratings) {
  const scored = ratings.map(r => ({ ...r, score: ratingScore(r.tier, r.cats) })).sort((a, b) => b.score - a.score);
  const groups = [];
  for (const r of scored) {
    const g = groups[groups.length - 1];
    if (g && tied(g[0], r)) g.push(r); else groups.push([r]);
  }
  for (const g of groups) g.sort((a, b) => (a.tieRank ?? 0) - (b.tieRank ?? 0) || newestFirst(a, b));
  return groups;
}
const strip = ({ score, ...r }) => r;

/** My ranking: by score, then the tie-check order, then most recently rated. */
export function rankRatings(ratings) {
  return tieGroups(ratings).flat().map(strip);
}

/** The course to compare against when saving `draft`: the most recently rated other course it ties with. */
export function tieCandidate(ratings, draft) {
  const d = { ...draft, score: ratingScore(draft.tier, draft.cats) };
  const hits = ratings.filter(r => r.courseId !== draft.courseId)
    .map(r => ({ ...r, score: ratingScore(r.tier, r.cats) })).filter(r => tied(r, d)).sort(newestFirst);
  return hits[0]?.courseId ?? null;
}

/** Insert `draft` directly above (newIsBetter) or below `otherId` in their tie group; renumber that group 0..n-1. */
export function placeInTie(ratings, draft, otherId, newIsBetter) {
  const rest = ratings.filter(r => r.courseId !== draft.courseId);
  const d = { ...draft, score: ratingScore(draft.tier, draft.cats) };
  const inGroup = r => tied({ ...r, score: ratingScore(r.tier, r.cats) }, d);
  const group = rankRatings(rest.filter(inGroup));
  const at = group.findIndex(r => r.courseId === otherId);
  group.splice(at === -1 ? group.length : at + (newIsBetter ? 0 : 1), 0, strip(d));
  group.forEach((r, i) => { r.tieRank = i; });
  return [...rest.filter(r => !inGroup(r)), ...group];
}

/** Compact tieRank to 0..n-1 inside every tie group, keeping the current order. */
export function renumberTies(ratings) {
  return tieGroups(ratings).flatMap(g => g.map((r, i) => ({ ...strip(r), tieRank: i })));
}

/** A golfer's vote: their top n, keeping only courses they loved or liked. */
export function ballot(ranked, n = 10) {
  return ranked.slice(0, n).filter(r => r.tier === 'loved' || r.tier === 'liked').map(r => r.courseId);
}

/** Golfers' Top 100 points: #1 = 10 … #10 = 1. Ties go to more voters, then the name. */
export function pointsTable(ballots, nameOf) {
  const t = new Map();
  for (const b of ballots) {
    b.courseIds.slice(0, 10).forEach((id, i) => {
      const row = t.get(id) || { courseId: id, points: 0, voters: 0 };
      row.points += 10 - i; row.voters += 1; t.set(id, row);
    });
  }
  return [...t.values()].sort((a, b) => b.points - a.points || b.voters - a.voters || String(nameOf(a.courseId)).localeCompare(String(nameOf(b.courseId)), 'en'));
}

/** My course ranking with migrated, not-yet-rated courses shown at their old place: each one goes after the
 *  rated courses that were above it in the v1 ranking. Rows: { courseId, rating|null, unrated }. */
export function rankingWithUnrated(ranked, unratedIds, oldRanking) {
  const rows = ranked.map(r => ({ courseId: r.courseId, rating: r, unrated: false }));
  const oldPos = id => { const i = oldRanking.indexOf(id); return i === -1 ? Infinity : i; };
  for (const id of [...unratedIds].sort((a, b) => oldPos(a) - oldPos(b))) {
    const p = oldPos(id);
    let at = rows.length;
    if (p !== Infinity) {
      at = 0;
      rows.forEach((row, i) => { if (oldPos(row.courseId) < p) at = i + 1; });
    }
    rows.splice(at, 0, { courseId: id, rating: null, unrated: true });
  }
  return rows;
}

/* ---- v2 scorecard ---- */

/** A fresh card: strokes start at par, but no hole counts until it is confirmed (scored). */
export function newCard({ id, course, holes = 18, pars, parsConfirmed = false, tee = '', startedAt = new Date().toISOString() }) {
  const p = (pars && pars.length === holes) ? [...pars] : Array(holes).fill(4);
  return { id, courseId: course.id, courseName: course.name, holes, pars: p, parsConfirmed, tee,
    strokes: [...p], putts: Array(holes).fill(null), fairways: Array(holes).fill(null), scored: Array(holes).fill(false), startedAt };
}

export function cardTotals(card) {
  let scoredCount = 0, strokes = 0, par = 0, putts = 0, fairwaysHit = 0, fairwayHoles = 0;
  for (let i = 0; i < card.holes; i++) {
    if (!card.scored[i]) continue;
    scoredCount++; strokes += card.strokes[i]; par += card.pars[i];
    if (card.putts[i] != null) putts += card.putts[i];
    if (card.fairways[i] && card.fairways[i] !== 'na') { fairwayHoles++; if (card.fairways[i] === 'H') fairwaysHit++; }
  }
  return { scoredCount, strokes, vsPar: strokes - par, putts, fairwaysHit, fairwayHoles, partial: scoredCount < card.holes };
}

export const fmtVsPar = n => (n === 0 ? 'E' : n > 0 ? `+${n}` : `−${-n}`);

/** Me stats. Best round and average against par use complete 18-hole cards with confirmed pars only. */
export function scoreStats(rounds) {
  const cards = rounds.filter(r => r.scorecard).map(r => ({ roundId: r.id, card: r.scorecard, t: cardTotals(r.scorecard) }));
  const honest = cards.filter(c => c.card.holes === 18 && c.card.parsConfirmed && !c.t.partial);
  const best = honest.reduce((b, c) => (!b || c.t.vsPar < b.vsPar ? { roundId: c.roundId, strokes: c.t.strokes, vsPar: c.t.vsPar } : b), null);
  const avg = honest.length ? Math.round((honest.reduce((a, c) => a + c.t.vsPar, 0) / honest.length) * 10) / 10 : null;
  return { roundsScored: cards.length, best, avgVsPar: avg };
}

/* ---- Stats ---- */

export function profileStats({ played, rounds, bucket, coursesById }) {
  const countries = new Set(played.map(p => coursesById[p.courseId]?.country).filter(Boolean));
  return { courses: played.length, countries: countries.size, rounds: rounds.length, bucket: bucket.length };
}

const mean = xs => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

export function averages(rounds) {
  return {
    rating: mean(rounds.map(r => r.rating).filter(x => x != null)),
    value: mean(rounds.map(r => r.value).filter(x => x != null)),
    count: rounds.length,
  };
}


export const VALUE_WORDS = ['Poor', 'Fair', 'Good', 'Great', 'Steal'];
export const valueWord = v => (v >= 1 && v <= 5 ? VALUE_WORDS[Math.round(v) - 1] : '');

/* ---- Curated course data ---- */

/** Hide every fact the founder hasn't checked yet (fields named in `verify`). */
export function visibleFacts(course) {
  if (!course.verify?.length) return course;
  const c = { ...course };
  for (const f of course.verify) delete c[f];
  return c;
}

/** Curated UK records replace their OSM record (keeping the OSM id); other curated records are added. */
export function mergeCourses(osm, curated) {
  const byOsm = new Map(curated.filter(c => c.osmId).map(c => [c.osmId, c]));
  const merged = osm.map(o => {
    const c = byOsm.get(o.id);
    if (!c) return o;
    const { osmId, ...rest } = c;
    return { ...o, ...rest, id: o.id, nation: o.nation, lat: o.lat, lon: o.lon, curatedId: c.id, curated: true };
  });
  for (const c of curated) if (!c.osmId) merged.push({ ...c, curated: true });
  return merged;
}

/* ---- Sample community data (Stage 3; replaced by real data in the beta) ---- */

/** Community score for a course page: sample ratings plus yours. { score (unrounded) | null, count, cats: averages,
 *  bagged, dreaming, sample }. */
export function communityScore(courseId, sample, myRating) {
  const c = sample?.community?.[courseId];
  const ratings = [...(c?.ratings || []), ...(myRating ? [myRating] : [])];
  const cats = {};
  for (const cat of CATEGORIES) {
    const vals = ratings.map(r => r.cats?.[cat.id]).filter(v => typeof v === 'number');
    if (vals.length) cats[cat.id] = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
  }
  return {
    score: ratings.length ? ratings.reduce((a, r) => a + ratingScore(r.tier, r.cats), 0) / ratings.length : null,
    count: ratings.length,
    cats,
    bagged: (c?.bagged || 0) + (myRating ? 1 : 0),
    dreaming: c?.dreaming || 0,
    sample: !!c,
  };
}

/** A sample golfer's vote: their own ranking, Loved and Liked only. */
export const golferBallot = g => ballot(rankRatings(g.ratings.map((r, i) => ({ tieRank: i, ...r }))));

/** Golfers' Top 100 (or a group's top courses): every golfer's ballot plus yours. */
export function topCourses(golfers, myBallot, nameOf, limit = 100) {
  const ballots = golfers.map(g => ({ voterId: g.id, courseIds: golferBallot(g) }));
  if (myBallot?.length) ballots.push({ voterId: 'me', courseIds: myBallot });
  return pointsTable(ballots, nameOf).slice(0, limit);
}

export function friendActivity(sample, following, limit = 10) {
  const follow = new Set(following);
  return (sample?.friends || [])
    .filter(f => follow.has(f.id))
    .flatMap(f => f.rounds.map(r => ({ friendId: f.id, name: f.name, courseId: r.courseId, date: r.date, tier: r.tier ?? null, review: r.review || '' })))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
}

/** Same featured course all of one local day; the next day moves on. */
export function todaysFeatured(courses, date = new Date()) {
  if (!courses.length) return null;
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5);
  return courses[day % courses.length];
}

/** Only http(s) links; bare domains get https://. Anything else (javascript:, ftp:, junk) becomes null. */
export function safeUrl(s) {
  if (!s || typeof s !== 'string') return null;
  const t = s.trim();
  // "example.com:8080" is a host and port, not a scheme: only treat it as a scheme with // or a known non-web scheme.
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(t) || /^(javascript|data|vbscript|mailto|tel|file|blob|about):/i.test(t);
  const withScheme = hasScheme ? t : 'https://' + t;
  try {
    const u = new URL(withScheme);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch (e) { return null; }
}

/** What the scorecard route does. courseId 'new' always opens the course picker (even with a card in progress). */
export function scoreStart(draft, courseId) {
  if (courseId === 'new' || (!courseId && !draft)) return 'pick';
  if (!courseId || draft?.courseId === courseId) return 'resume';
  return draft ? 'discard-then-setup' : 'setup';
}

/** After a round is saved: 'rate' an unrated course, or 'ask' "Has your view changed?" for a rated one. */
export function afterRoundRating(ratings, courseId) {
  return ratings.some(r => r.courseId === courseId) ? 'ask' : 'rate';
}

/** #rate queue: bagged, known, unrated courses; migrated favourites first in their old order; `first` ahead of all. */
export function rateQueue({ played, ratings, meta, known, first = null }) {
  const rated = new Set(ratings.map(r => r.courseId));
  const bagged = played.map(p => p.courseId).filter(id => known(id) && !rated.has(id));
  const old = (meta.unratedQueue || []).filter(id => bagged.includes(id));
  const queue = [...old, ...bagged.filter(id => !old.includes(id))];
  return first && queue.includes(first) ? [first, ...queue.filter(id => id !== first)] : queue;
}
