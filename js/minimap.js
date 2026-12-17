// Small static location map for a course page: an inline SVG cut from data/coast.json.

const r1 = n => Math.round(n * 10) / 10;

export function miniMap(coast, course, { w = 600, h = 260, spanLon = 6 } = {}) {
  const kx = Math.cos((course.lat * Math.PI) / 180);        // shrink longitude with latitude
  const spanLat = (spanLon * kx * h) / w;
  const x = lon => r1(((lon - course.lon) / spanLon + 0.5) * w);
  const y = lat => r1((0.5 - (lat - course.lat) / spanLat) * h);
  const paths = [];
  for (const f of coast.features) {
    let d = '';
    for (const poly of f.geometry.coordinates) {
      for (const ring of poly) {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const [lo, la] of ring) { x0 = Math.min(x0, lo); x1 = Math.max(x1, lo); y0 = Math.min(y0, la); y1 = Math.max(y1, la); }
        const overlaps = x1 >= course.lon - spanLon && x0 <= course.lon + spanLon && y1 >= course.lat - spanLat && y0 <= course.lat + spanLat;
        if (!overlaps) continue;
        d += 'M' + ring.map(([lo, la]) => `${x(lo)} ${y(la)}`).join('L') + 'Z';
      }
    }
    if (d) paths.push(`<path d="${d}" fill="${f.properties.ctx ? '#ece5d2' : '#ddd2b4'}" stroke="#b3a684" stroke-width="0.6"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Map showing where the course is"><rect width="${w}" height="${h}" fill="#cfe0e6"/>${paths.join('')}<circle cx="${r1(w / 2)}" cy="${r1(h / 2)}" r="7" fill="#d9a21b" stroke="#1f3327" stroke-width="2"/></svg>`;
}

let coastPromise;
export function loadCoast() {
  if (!coastPromise) coastPromise = fetch('data/coast.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
  return coastPromise;
}
