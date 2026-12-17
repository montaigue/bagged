// Hash routes use plain names (the claude.ai sandbox only passes #name through).
// A parameter route is "#name-<id>": build it with link() so the id is encoded once, and parseHash decodes it once.
const PARAM_ROUTES = ['course', 'log', 'list', 'friend', 'map', 'group', 'score', 'me', 'rate'];
const RETIRED = { rank: 'rate' }; // old links keep working

export const link = (name, id) => `#${name}-${encodeURIComponent(id)}`;

export function parseHash(hash) {
  const raw = (hash || '').replace(/^#/, '');
  const decode = s => { try { return decodeURIComponent(s); } catch (e) { return s; } }; // badly encoded: use as typed
  for (const p of PARAM_ROUTES) {
    if (raw.startsWith(p + '-')) return { name: p, param: decode(raw.slice(p.length + 1)) };
  }
  const name = decode(raw);
  return { name: RETIRED[name] || name, param: null };
}
