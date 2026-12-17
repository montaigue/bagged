// The only module that reads or writes the user's data. Every method is async so the
// beta can swap this file for a Supabase version without touching the screens.
// Records live in localStorage (keys "bagged:v1:<name>"); photos live in IndexedDB.
// If either is blocked (private mode), data is kept in memory for this visit.

// STORAGE_VERSION names the key prefix and never changes (renaming it would hide every user's data).
// FORMAT_VERSION is the shape of the data inside those keys; v1 data is migrated to it on first load.
export const STORAGE_VERSION = 1;
export const FORMAT_VERSION = 2;
const PREFIX = `bagged:v${STORAGE_VERSION}:`;
const V1_KEYS = ['profile', 'played', 'rounds', 'ranking', 'bucket', 'lists', 'following'];
const V2_KEYS = ['ratings', 'scorecardDraft', 'groups', 'memberships', 'posts', 'meta']; // meta last: it marks a finished migration
const KEYS = [...V1_KEYS, ...V2_KEYS];
const EMPTY = { profile: null, scorecardDraft: null, meta: null };
const emptyOf = k => (k in EMPTY ? EMPTY[k] : []);
import { placeInTie, renumberTies } from './logic.js';

const uuid = () => globalThis.crypto.randomUUID();
/** Today as YYYY-MM-DD in local time (store keeps its own copy so it never imports the DOM module ui.js). */
const localToday = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const nowIso = () => new Date().toISOString();
const byNewestDate = (a, b) => str(b.date).localeCompare(str(a.date)) || str(b.createdAt).localeCompare(str(a.createdAt));

function recordStore(storage) {
  const memory = new Map();
  const unsaved = new Set(); // keys whose last write didn't reach storage: memory is newer
  let persistent = false;
  try { storage.setItem(PREFIX + 'probe', '1'); storage.removeItem(PREFIX + 'probe'); persistent = true; } catch (e) { persistent = false; }
  return {
    get writable() { return persistent; },
    get persistent() { return persistent && unsaved.size === 0; },
    get(key, fallback) {
      if (unsaved.has(key)) return structuredClone(memory.get(key));
      try {
        const raw = storage?.getItem(PREFIX + key);
        if (raw != null) return JSON.parse(raw);
      } catch (e) { /* use memory */ }
      return memory.has(key) ? structuredClone(memory.get(key)) : fallback;
    },
    /** Returns false when the value only reached memory (storage blocked or full). */
    set(key, value) {
      memory.set(key, structuredClone(value));
      try {
        if (!storage) throw new Error('no storage');
        storage.setItem(PREFIX + key, JSON.stringify(value));
        unsaved.delete(key);
        return true;
      } catch (e) { unsaved.add(key); return false; }
    },
    /** Everything needed to put a key back exactly: what's stored, and a newer memory-only value if any. */
    snapshot(key) {
      let raw = null;
      try { raw = storage?.getItem(PREFIX + key) ?? null; } catch (e) { raw = null; }
      return { raw, unsaved: unsaved.has(key), mem: memory.has(key) ? structuredClone(memory.get(key)) : undefined };
    },
    restore(key, snap) {
      try { if (snap.raw == null) storage?.removeItem(PREFIX + key); else storage?.setItem(PREFIX + key, snap.raw); } catch (e) { /* keep memory below */ }
      if (snap.mem === undefined) memory.delete(key); else memory.set(key, snap.mem);
      if (snap.unsaved) unsaved.add(key); else unsaved.delete(key);
    },
    remove(key) { try { storage?.removeItem(PREFIX + key); } catch (e) { /* ignore */ } },
  };
}

function photoStore(idb, timeoutMs = 3000) {
  const memory = new Map();
  let db = null, opening = null, timedOut = false;
  const state = { persistent: !!idb };
  function open() {
    if (db) return Promise.resolve(db);
    if (!idb || timedOut) return Promise.resolve(null); // a stuck open is waited for once; a late success is used next time
    if (!opening) {
      opening = new Promise(resolve => {
        // If the browser never answers (e.g. a pending delete in another tab), use memory instead of hanging.
        const giveUp = setTimeout(() => { timedOut = true; state.persistent = false; resolve(null); }, timeoutMs);
        try {
          const req = idb.open('bagged', 1);
          req.onupgradeneeded = () => {
            const os = req.result.createObjectStore('photos', { keyPath: 'id' });
            os.createIndex('courseId', 'courseId');
          };
          req.onsuccess = () => { clearTimeout(giveUp); db = req.result; state.persistent = true; resolve(db); };
          req.onerror = () => { clearTimeout(giveUp); state.persistent = false; resolve(null); };
        } catch (e) { clearTimeout(giveUp); state.persistent = false; resolve(null); }
      });
    }
    return opening;
  }
  const tx = (db, mode, fn) => new Promise((resolve, reject) => {
    const t = db.transaction('photos', mode);
    const result = fn(t.objectStore('photos'));
    t.oncomplete = () => resolve(result.result ?? result);
    t.onerror = () => reject(t.error || new Error('photo storage error'));
    t.onabort = () => reject(t.error || new Error('photo storage aborted (storage full?)'));
  });
  return {
    state,
    async put(photo) {
      const db = await open();
      if (!db) { memory.set(photo.id, photo); return; }
      try { await tx(db, 'readwrite', os => os.put(photo)); } catch (e) { state.persistent = false; memory.set(photo.id, photo); }
    },
    async all() {
      const db = await open();
      const mem = [...memory.values()];
      if (!db) return mem;
      try { return [...await tx(db, 'readonly', os => os.getAll()), ...mem]; } catch (e) { return mem; }
    },
    async byCourse(courseId) {
      return (await this.all()).filter(p => p.courseId === courseId);
    },
    /** False when the browser refused the delete (the photo is still there). */
    async remove(id) {
      memory.delete(id);
      const db = await open();
      if (!db) return true;
      try { await tx(db, 'readwrite', os => os.delete(id)); return true; } catch (e) { return false; }
    },
    async removeByRound(roundId, courseId) {
      for (const p of await this.byCourse(courseId)) if (p.roundId === roundId) await this.remove(p.id);
    },
  };
}

const isArr = Array.isArray;
const isStr = x => typeof x === 'string';
const isNumOrNull = x => x == null || (typeof x === 'number' && Number.isFinite(x));
const isStrOrNull = x => x == null || isStr(x);
function validBackup(d) {
  if (!d || typeof d !== 'object') return 'This isn’t a Bagged backup.';
  if (d.version > FORMAT_VERSION) return 'This backup is from a newer version of Bagged.';
  if (d.version !== 1 && d.version !== FORMAT_VERSION) return 'This isn’t a Bagged backup.';
  for (const k of ['played', 'rounds', 'ranking', 'bucket', 'lists', 'following', 'ratings', 'groups', 'memberships', 'posts']) {
    if (d[k] !== undefined && !isArr(d[k])) return `The backup's "${k}" section is damaged.`;
  }
  if (!isArr(d.played) || !isArr(d.rounds)) return 'This backup is missing its courses.';
  if (d.played.some(p => !p || !isStr(p.courseId) || !isStrOrNull(p.firstPlayed) || !isStrOrNull(p.addedAt))) return 'The backup has damaged course entries.';
  if (d.rounds.some(r => !r || !isStr(r.id) || !isStr(r.courseId) || !isStrOrNull(r.date) || !isStrOrNull(r.createdAt)
    || !isNumOrNull(r.rating) || !isNumOrNull(r.value) || (r.review != null && !isStr(r.review))
    || (r.photoIds != null && (!isArr(r.photoIds) || !r.photoIds.every(isStr))))) return 'The backup has damaged rounds.';
  if ((d.ranking || []).some(x => !isStr(x)) || (d.following || []).some(x => !isStr(x))) return 'The backup has a damaged ranking.';
  if ((d.bucket || []).some(b => !b || !isStr(b.courseId) || !isStrOrNull(b.addedAt))) return 'The backup has a damaged bucket list.';
  if ((d.lists || []).some(l => !l || !isStr(l.id) || !isStr(l.title ?? '') || !isArr(l.courseIds) || !l.courseIds.every(isStr))) return 'The backup has damaged lists.';
  if (d.profile != null && (typeof d.profile !== 'object' || isArr(d.profile) || (d.profile.top4 != null && !isArr(d.profile.top4)))) return 'The backup profile is damaged.';
  if ((d.ratings || []).some(r => !r || !isStr(r.courseId) || !TIER_IDS.includes(r.tier) || typeof r.cats !== 'object' || !isStrOrNull(r.ratedAt))) return 'The backup has damaged ratings.';
  if ((d.groups || []).some(g => !g || !isStr(g.id) || !isStr(g.name)) || (d.memberships || []).some(x => !isStr(x))
    || (d.posts || []).some(x => !x || !isStr(x.id) || !isStr(x.groupId) || !isStr(x.text) || !isStrOrNull(x.createdAt))) return 'The backup has damaged groups.';
  return null;
}

const TIER_IDS = ['loved', 'liked', 'fine', 'not'];

/** v1 data (or a v1 backup) in, v2 data out. v2 data is returned unchanged. Pure: never touches storage. */
export function migrateData(d) {
  if ((d.version ?? 1) >= FORMAT_VERSION) return d;
  const out = { ...d, version: FORMAT_VERSION };
  for (const k of KEYS) if (out[k] === undefined) out[k] = emptyOf(k);
  const played = new Map(out.played.map(p => [p.courseId, p])); // only courses still bagged get a rating, place or vote
  const newestFirst = [...out.rounds].sort((x, y) => str(y.date).localeCompare(str(x.date)) || str(y.createdAt).localeCompare(str(x.createdAt)));
  const oldRanking = out.ranking.filter(id => played.has(id));
  const rankOf = id => { const i = oldRanking.indexOf(id); return i === -1 ? Infinity : i; };
  const ratings = [], prefill = {}, unrated = [];
  for (const [courseId, p] of played) {
    const rated = newestFirst.find(r => r.courseId === courseId && r.rating != null);
    const valued = newestFirst.find(r => r.courseId === courseId && r.value != null);
    const cats = valued ? { value: Math.min(5, Math.max(1, Math.round(valued.value))) } : {};
    if (rated) ratings.push({ courseId, tier: tierFromStars(rated.rating), cats, tieRank: 0, ratedAt: rated.createdAt || null, migratedRank: rankOf(courseId) });
    else { unrated.push(p); if (valued) prefill[courseId] = cats; }
  }
  // Ties keep the old order: tieRank follows the old ranking (unranked last, newest first). rankRatings sorts by
  // score first, so a whole-list order is enough; renumberTies later compacts it to 0..n-1 within each tie group.
  ratings.sort((x, y) => x.migratedRank - y.migratedRank || str(y.ratedAt).localeCompare(str(x.ratedAt)));
  ratings.forEach((r, i) => { r.tieRank = i; if (r.migratedRank === Infinity) delete r.migratedRank; });
  unrated.sort((x, y) => rankOf(x.courseId) - rankOf(y.courseId) || str(x.addedAt).localeCompare(str(y.addedAt)));
  out.ratings = ratings;
  out.meta = { formatVersion: FORMAT_VERSION, unratedQueue: unrated.map(p => p.courseId), oldRanking, prefill };
  return out;
}

const str = v => (typeof v === 'string' ? v : '');
const tierFromStars = n => (n >= 4.5 ? 'loved' : n >= 3.5 ? 'liked' : n >= 2.5 ? 'fine' : 'not');

export function createStore({ storage, idb, idbTimeoutMs } = {}) {
  const rec = recordStore(storage);
  const photos = photoStore(idb, idbTimeoutMs);
  const get = (k, f) => rec.get(k, f);
  const set = (k, v) => rec.set(k, v);

  // First load: migrate v1 records. Only new keys are written, so v1 keys can't be damaged; meta goes last.
  let readyResult = { migrated: false, unrated: 0 };
  const meta = get('meta', null);
  const hasV2Data = ['ratings', 'groups', 'memberships', 'posts'].some(k => (get(k, []) || []).length > 0) || get('scorecardDraft', null) != null;
  if ((!meta || (meta.formatVersion ?? 1) < FORMAT_VERSION) && hasV2Data) {
    // Meta lost or damaged after a finished migration: rebuild it from current data. Re-running the v1
    // migration here would overwrite ratings, groups, posts and the round in progress.
    const played = get('played', []).map(p => p?.courseId).filter(Boolean);
    const rated = new Set(get('ratings', []).map(r => r?.courseId));
    const rebuilt = { formatVersion: FORMAT_VERSION, unratedQueue: played.filter(id => !rated.has(id)), oldRanking: get('ranking', []).filter(id => played.includes(id)), prefill: {} };
    set('meta', rebuilt);
    readyResult = { migrated: false, unrated: rebuilt.unratedQueue.length };
  } else if (!meta || (meta.formatVersion ?? 1) < FORMAT_VERSION) {
    const v1 = { version: 1 };
    for (const k of V1_KEYS) v1[k] = get(k, emptyOf(k));
    const v2 = migrateData(v1);
    const hadData = v1.played.length > 0 || v1.rounds.length > 0;
    let ok = true;
    for (const k of V2_KEYS) ok = set(k, v2[k]) && ok;
    if (!ok && rec.writable) {
      // Storage full: take the new keys back off the device (memory keeps them for this visit). v1 keys were never touched.
      for (const k of V2_KEYS) rec.remove(k);
      readyResult = { migrated: false, unrated: v2.meta.unratedQueue.length, error: 'Not enough space to update. Your v1 data is safe.' };
    } else {
      readyResult = { migrated: hadData && ok, unrated: v2.meta.unratedQueue.length };
    }
  }

  const api = {
    ready: Promise.resolve(readyResult),
    get photosPersistent() { return photos.state.persistent; },
    /** False when records only live in memory (storage blocked or full): data is lost when the tab closes. */
    get recordsPersistent() { return rec.persistent; },

    async getProfile() { return get('profile', null); },
    async saveProfile(p) { set('profile', p); return p; },

    async getPlayed() { return get('played', []); },
    async markPlayed(courseId, firstPlayed = null) {
      const played = get('played', []);
      const existing = played.find(p => p.courseId === courseId);
      if (existing) {
        if (firstPlayed && (!existing.firstPlayed || firstPlayed < existing.firstPlayed)) {
          existing.firstPlayed = firstPlayed;
          set('played', played);
        }
        return existing;
      }
      const p = { courseId, firstPlayed, addedAt: nowIso() };
      played.push(p);
      set('played', played);
      return p;
    },
    async unmarkPlayed(courseId) {
      set('played', get('played', []).filter(p => p.courseId !== courseId));
      set('ranking', get('ranking', []).filter(id => id !== courseId));
      set('ratings', renumberTies(get('ratings', []).filter(r => r.courseId !== courseId)));
    },

    async getRounds(courseId) {
      const rounds = get('rounds', []);
      return (courseId ? rounds.filter(r => r.courseId === courseId) : rounds).sort(byNewestDate);
    },
    async addRound(input) {
      const r = { id: uuid(), courseId: input.courseId, date: input.date, rating: input.rating ?? null,
        value: input.value ?? null, review: input.review || '', photoIds: input.photoIds || [], createdAt: nowIso() };
      set('rounds', [...get('rounds', []), r]);
      await api.markPlayed(r.courseId, r.date);
      return r;
    },
    async updateRound(id, patch) {
      const rounds = get('rounds', []);
      const i = rounds.findIndex(r => r.id === id);
      if (i === -1) return null;
      const dateChanged = patch.date && patch.date !== rounds[i].date;
      rounds[i] = { ...rounds[i], ...patch, id };
      set('rounds', rounds);
      // Only a real date change touches the played record (an unchanged date must not re-bag a removed course).
      if (dateChanged) await api.markPlayed(rounds[i].courseId, patch.date);
      return rounds[i];
    },
    async deleteRound(id) {
      const rounds = get('rounds', []);
      const r = rounds.find(x => x.id === id);
      if (!r) return;
      set('rounds', rounds.filter(x => x.id !== id));
      await photos.removeByRound(id, r.courseId);
    },

    async getRanking() { return get('ranking', []); },
    async setRanking(ids) { set('ranking', [...new Set(ids)]); },

    async getBucket() { return get('bucket', []); },
    async toggleBucket(courseId) {
      const bucket = get('bucket', []);
      const has = bucket.some(b => b.courseId === courseId);
      set('bucket', has ? bucket.filter(b => b.courseId !== courseId) : [...bucket, { courseId, addedAt: nowIso() }]);
      return !has;
    },

    async getLists() { return get('lists', []); },
    async saveList(list) {
      const lists = get('lists', []);
      const saved = { id: list.id || uuid(), title: list.title || 'Untitled list', description: list.description || '', courseIds: list.courseIds || [] };
      const i = lists.findIndex(l => l.id === saved.id);
      if (i === -1) lists.push(saved); else lists[i] = saved;
      set('lists', lists);
      return saved;
    },
    async deleteList(id) { set('lists', get('lists', []).filter(l => l.id !== id)); },

    async addPhoto({ courseId = null, roundId = null, kind = 'course', blob }) {
      const meta = { id: uuid(), courseId: kind === 'avatar' ? null : courseId, roundId, kind, createdAt: nowIso() };
      await photos.put({ ...meta, blob });
      return meta;
    },
    async getPhotos(courseId) {
      return (await photos.byCourse(courseId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    /** False when the delete failed, so the screen can say so. */
    async deletePhoto(id) { return photos.remove(id); },
    async getPhoto(id) { return (await photos.all()).find(p => p.id === id) || null; },
    /** Newest photo of each course in `ids`, from one read of the photo store. */
    async newestPhotoByCourse(ids) {
      const want = new Set(ids), out = new Map();
      for (const p of await photos.all()) {
        if (!want.has(p.courseId)) continue;
        const cur = out.get(p.courseId);
        if (!cur || p.createdAt > cur.createdAt) out.set(p.courseId, p);
      }
      return out;
    },

    /* ---- v2 ratings ---- */
    async getRatings() { return get('ratings', []); },
    /** Save one course's rating against the latest stored ratings. With tieWith, place it directly above
     *  (better) or below that course in their tie group; otherwise just renumber. */
    async saveRating(r, { tieWith = null, better = true } = {}) {
      const rating = { courseId: r.courseId, tier: r.tier, cats: { ...(r.cats || {}) }, tieRank: r.tieRank ?? 0, ratedAt: r.ratedAt || nowIso() };
      const latest = get('ratings', []).filter(x => x.courseId !== rating.courseId);
      const next = tieWith ? placeInTie(latest, rating, tieWith, better) : renumberTies([...latest, { ...rating, tieRank: Infinity }]);
      set('ratings', next);
      const meta = get('meta', null);
      if (meta && (meta.unratedQueue?.includes(rating.courseId) || meta.prefill?.[rating.courseId])) {
        const prefill = { ...(meta.prefill || {}) };
        delete prefill[rating.courseId];
        set('meta', { ...meta, unratedQueue: (meta.unratedQueue || []).filter(id => id !== rating.courseId), prefill });
      }
      return next.find(x => x.courseId === rating.courseId);
    },
    async getMeta() { return get('meta', null) || { formatVersion: FORMAT_VERSION, unratedQueue: [], prefill: {} }; },
    async setMeta(patch) { set('meta', { formatVersion: FORMAT_VERSION, unratedQueue: [], prefill: {}, ...get('meta', null), ...patch }); },
    async deleteRating(courseId) { set('ratings', renumberTies(get('ratings', []).filter(r => r.courseId !== courseId))); },

    /* ---- v2 scorecard: one draft at a time; finishing is idempotent ---- */
    async getDraft() { return get('scorecardDraft', null); },
    /** False when the draft only reached memory (storage blocked or full). */
    async saveDraft(card) { return set('scorecardDraft', card); },
    async discardDraft() { set('scorecardDraft', null); },
    async finishDraft() {
      const card = get('scorecardDraft', null);
      if (!card) return null;
      const rounds = get('rounds', []);
      let round = rounds.find(r => r.id === card.id);
      if (!round) {
        round = { id: card.id, courseId: card.courseId, date: localToday(), rating: null, value: null, review: '', photoIds: [], scorecard: card, createdAt: nowIso() };
        set('rounds', [...rounds, round]);
        await api.markPlayed(card.courseId, round.date);
      }
      set('scorecardDraft', null);
      return round;
    },
    async lastPars(courseId) {
      const r = get('rounds', []).filter(x => x.courseId === courseId && x.scorecard?.parsConfirmed).sort(byNewestDate)[0];
      return r ? { holes: r.scorecard.holes, pars: [...r.scorecard.pars] } : null;
    },

    /* ---- v2 groups (demo: yours live on this device) ---- */
    async getGroups() { return get('groups', []); },
    async createGroup({ name = '', area = '', description = '', cover = 'dawn' }, { taken = [] } = {}) {
      const n = String(name).trim().replace(/\s+/g, ' ');
      if (n.length < 3 || n.length > 40) return { error: 'Give the group a name of 3 to 40 characters.' };
      if (String(description).length > 300) return { error: 'Keep the description to 300 characters.' };
      const key = n.toLowerCase();
      if ([...taken, ...get('groups', []).map(g => g.name)].some(t => String(t).trim().toLowerCase() === key)) return { error: 'A group with that name already exists.' };
      const g = { id: uuid(), name: n, area: String(area).trim(), description: String(description).trim(), cover, createdAt: nowIso(), mine: true, admin: true };
      set('groups', [...get('groups', []), g]);
      if (!get('memberships', []).includes(g.id)) set('memberships', [...get('memberships', []), g.id]);
      return g;
    },
    async getMemberships() { return get('memberships', []); },
    async toggleMembership(groupId) {
      const m = get('memberships', []);
      const has = m.includes(groupId);
      set('memberships', has ? m.filter(x => x !== groupId) : [...m, groupId]);
      return !has;
    },
    async getPosts(groupId) { return get('posts', []).filter(p => p.groupId === groupId).sort((a, b) => str(b.createdAt).localeCompare(str(a.createdAt))); },
    async addPost({ groupId, text, courseId = null }) {
      const t = String(text ?? '').trim();
      if (!t || t.length > 500) return { error: 'Posts are 1 to 500 characters.' };
      const post = { id: uuid(), groupId, text: t, courseId, createdAt: nowIso() };
      set('posts', [...get('posts', []), post]);
      return post;
    },

    async getFollowing() { return get('following', []); },
    async toggleFollow(friendId) {
      const f = get('following', []);
      const has = f.includes(friendId);
      set('following', has ? f.filter(x => x !== friendId) : [...f, friendId]);
      return !has;
    },

    async exportData() {
      const data = { version: FORMAT_VERSION, exportedAt: nowIso() };
      for (const k of KEYS) data[k] = get(k, emptyOf(k));
      return JSON.stringify(data);
    },
    async importData(json) {
      let d;
      try { d = JSON.parse(json); } catch (e) { return { ok: false, error: 'This isn’t a Bagged backup.' }; }
      const error = validBackup(d);
      if (error) return { ok: false, error };
      d = migrateData(d);
      const value = k => d[k] ?? emptyOf(k);
      if (!rec.writable) {
        // Storage is blocked (private mode, sandbox): restore into memory for this visit, as before.
        for (const k of KEYS) set(k, value(k));
      } else {
        // All or nothing: free the old keys first, write the new ones, and put everything back on failure.
        const before = Object.fromEntries(KEYS.map(k => [k, rec.snapshot(k)]));
        for (const k of KEYS) rec.remove(k);
        if (!KEYS.every(k => set(k, value(k)))) {
          for (const k of KEYS) rec.remove(k);
          for (const k of KEYS) rec.restore(k, before[k]);
          return { ok: false, error: 'Not enough storage space on this device to restore. Nothing was changed.' };
        }
      }
      // Photos are never deleted by a restore: a backup holds no photos, so they may still be wanted.
      return { ok: true };
    },
  };
  return api;
}

let ls, idb;
try { ls = globalThis.localStorage; } catch (e) { ls = undefined; }
try { idb = globalThis.indexedDB; } catch (e) { idb = undefined; }
export const store = createStore({ storage: ls, idb });
