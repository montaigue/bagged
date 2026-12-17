// Generated course illustrations: no photos needed, no copyright issues.
// Each course gets a stable landscape drawn from its id and type.

export function seeded(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  let s = (h >>> 0) % 2147483646 + 1;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

const TYPES = ['links', 'heathland', 'parkland', 'clifftop', 'desert'];
const WEIGHTS = {
  UK: ['parkland', 'parkland', 'parkland', 'heathland', 'links', 'links', 'clifftop'],
  FR: ['parkland', 'parkland', 'heathland', 'links'],
  ES: ['parkland', 'desert', 'desert', 'clifftop'],
  PT: ['parkland', 'clifftop', 'clifftop', 'desert', 'links'],
};

export function courseType(course) {
  if (TYPES.includes(course.type)) return course.type;
  const pool = WEIGHTS[course.country] || WEIGHTS.UK;
  return pool[Math.floor(seeded(course.id + ':type')() * pool.length)];
}

const PAL = {
  links:     { sky: ['#cfdde0', '#f1e9d2'], far: '#9fb39a', mid: '#b9a76d', near: '#6f8f4e', fair: '#8fb35e', sea: '#5f8fa0' },
  heathland: { sky: ['#d9d3e6', '#f3ead6'], far: '#8c7fa3', mid: '#7a5f86', near: '#3f6a3a', fair: '#79a85a', tree: '#24452a' },
  parkland:  { sky: ['#cfe0d6', '#f3ecdc'], far: '#7fa585', mid: '#4f7f4f', near: '#3a6b3c', fair: '#83b663', tree: '#1f4a2c' },
  clifftop:  { sky: ['#bcd6e3', '#efe7d3'], far: '#6b9fb5', mid: '#a89a78', near: '#4f7d45', fair: '#86b45f', sea: '#3f7f9a' },
  desert:    { sky: ['#f0d9b5', '#f6eddc'], far: '#c9a77a', mid: '#b98a5a', near: '#6f8a48', fair: '#9cc068', tree: '#4c5e2a' },
};

const r1 = n => Math.round(n * 10) / 10;

/* Variation so neighbouring cards don't look alike: time of day × season × sky (4 × 4 × 3 = 48). */
const TIMES = {
  dawn:   ['#f3d9c4', '#f6ecdc'],
  day:    null, // the course type's own sky
  golden: ['#f2d58f', '#f7ecd2'],
  dusk:   ['#c9bfdc', '#f0dcc8'],
};
const SEASONS = { spring: 1.08, summer: 1, autumn: 0.92, winter: 0.84 }; // greens get lighter or duller
const SKIES = ['clear', 'haze', 'cloud'];

export function artVariant(course) {
  const rnd = seeded(course.id + ':variant');
  const pick = arr => arr[Math.floor(rnd() * arr.length)];
  return { time: pick(Object.keys(TIMES)), season: pick(Object.keys(SEASONS)), sky: pick(SKIES) };
}

function shade(hex, k) {
  const n = [1, 3, 5].map(i => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))));
  return '#' + n.map(x => x.toString(16).padStart(2, '0')).join('');
}
const tint = (hex, season) => shade(hex, SEASONS[season]);

export function courseArt(course, { w = 400, h = 240 } = {}) {
  const type = courseType(course);
  const v = artVariant(course);
  const base = PAL[type];
  const p = { ...base, sky: TIMES[v.time] || base.sky };
  for (const k of ['near', 'fair', 'tree', 'mid']) if (p[k]) p[k] = tint(p[k], v.season);
  const rnd = seeded(course.id);
  const uid = 'a' + Math.floor(rnd() * 1e9).toString(36);
  const hill = (base, amp, color) => {
    const a = rnd() * Math.PI * 2, f = 1 + rnd() * 1.5;
    let d = `M0 ${h} L0 ${r1(base)}`;
    for (let x = 0; x <= w; x += w / 8) d += ` L${r1(x)} ${r1(base + Math.sin(a + (x / w) * Math.PI * f) * amp)}`;
    return `<path d="${d} L${w} ${h}Z" fill="${color}"/>`;
  };
  const parts = [];
  parts.push(`<defs><linearGradient id="${uid}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sky[0]}"/><stop offset="1" stop-color="${p.sky[1]}"/></linearGradient></defs>`);
  parts.push(`<rect width="${w}" height="${h}" fill="url(#${uid}s)"/>`);
  if (p.sea) parts.push(`<rect y="${r1(h * 0.42)}" width="${w}" height="${r1(h * 0.2)}" fill="${p.sea}"/>`);
  if (v.sky === 'haze') parts.push(`<rect width="${w}" height="${r1(h * 0.5)}" fill="#ffffff" opacity=".25"/>`);
  if (v.sky === 'cloud') for (let i = 0; i < 3; i++) parts.push(`<ellipse cx="${r1(rnd() * w)}" cy="${r1(h * (0.1 + rnd() * 0.18))}" rx="${r1(w * (0.08 + rnd() * 0.08))}" ry="${r1(h * 0.035)}" fill="#ffffff" opacity=".75"/>`);
  parts.push(hill(h * 0.48, h * 0.05, p.far));
  if (type === 'clifftop') parts.push(`<path d="M${r1(w * 0.55)} ${h} L${r1(w * 0.62)} ${r1(h * 0.56)} L${w} ${r1(h * 0.5)} L${w} ${h}Z" fill="${p.mid}"/>`);
  else parts.push(hill(h * 0.6, h * 0.06, p.mid));
  parts.push(hill(h * 0.74, h * 0.04, p.near));
  // fairway sweeping to the green
  const gx = r1(w * (0.55 + rnd() * 0.3)), gy = r1(h * 0.66);
  parts.push(`<path d="M${r1(w * 0.05)} ${h} C${r1(w * 0.25)} ${r1(h * 0.8)} ${r1(gx - w * 0.2)} ${r1(gy + h * 0.06)} ${gx} ${gy} L${r1(gx + w * 0.08)} ${r1(gy + 2)} C${r1(gx - w * 0.05)} ${r1(gy + h * 0.15)} ${r1(w * 0.45)} ${r1(h * 0.9)} ${r1(w * 0.4)} ${h}Z" fill="${p.fair}"/>`);
  parts.push(`<ellipse cx="${r1(gx + w * 0.03)}" cy="${gy}" rx="${r1(w * 0.05)}" ry="${r1(h * 0.018)}" fill="#a9d27a"/>`);
  if (type === 'links' || type === 'desert') parts.push(`<ellipse cx="${r1(gx - w * 0.09)}" cy="${r1(gy + h * 0.06)}" rx="${r1(w * 0.03)}" ry="${r1(h * 0.016)}" fill="#e8d8a8"/>`);
  // trees
  if (p.tree) {
    const n = type === 'parkland' ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const tx = r1(rnd() * w), ty = r1(h * (0.6 + rnd() * 0.12)), s = 6 + rnd() * 10;
      parts.push(type === 'heathland'
        ? `<path d="M${tx} ${r1(ty - s * 2.2)} L${r1(tx + s * 0.7)} ${ty} L${r1(tx - s * 0.7)} ${ty}Z" fill="${p.tree}"/>`
        : `<circle cx="${tx}" cy="${r1(ty - s)}" r="${r1(s)}" fill="${p.tree}"/>`);
    }
  }
  // flag
  const fx = r1(gx + w * 0.03);
  parts.push(`<line x1="${fx}" y1="${gy}" x2="${fx}" y2="${r1(gy - h * 0.12)}" stroke="#fbf8f0" stroke-width="1.5"/>`);
  parts.push(`<path d="M${fx} ${r1(gy - h * 0.12)} l${r1(w * 0.035)} ${r1(h * 0.02)} l${r1(-w * 0.035)} ${r1(h * 0.02)}Z" fill="#d9a21b"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Illustration of a ${type} course">${parts.join('')}</svg>`;
}
