// Purposes, master-plan land use and target areas. Pure functions, so every rule here can be tested.
import { decodeLand, lookupCell } from '../homes.js';
import { lifeAt } from './life.js';

/** The two plans use 24 land uses. These six groups are what a buyer needs to tell apart. */
export const USES = {
  home: { name: 'Homes allowed', color: '#d99a1c' }, shop: { name: 'Shops, offices', color: '#3d6fb0' }, work: { name: 'Industry', color: '#8a5aa8' },
  farm: { name: 'Farm, green belt', color: '#7f9f3f' }, public: { name: 'Public, institutes', color: '#b8566a' }, open: { name: 'Parks, water', color: '#3f979c' },
};
const Z41 = { 1: 'home', 2: 'home', 3: 'home', 11: 'home', 4: 'shop', 5: 'work', 6: 'public', 7: 'public', 10: 'farm', 8: 'open', 9: 'open' };
const Z31 = { 1: 'home', 2: 'home', 3: 'shop', 4: 'work', 5: 'public', 7: 'farm', 8: 'farm', 6: 'open', 9: 'open', 10: 'open' };
/** Land use at one spot. The 2041 draft first, else the 2031 valley plan. Null when neither can be read there. */
export const useAt = (f) => (f.z41 ? Z41[f.z41] : f.rough ? null : Z31[f.z31]) || null;
/** The uses a place mostly has: at least half of the planned land around it. 'none' when no plan covers it. */
export const usesOf = (h) => (!h.around ? [] : !h.around.use ? ['none'] : Object.keys(h.around.use).filter((k) => h.around.use[k] >= 50));

const ramp = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)));
export const far = (m) => (m < 950 ? `${Math.max(50, Math.round(m / 50) * 50)} m` : `${(m / 1000).toFixed(m < 9500 ? 1 : 0)} km`);
export const kmApart = (a, b, c, d) => Math.hypot((a - c) * 110.9, (b - d) * 111.3 * Math.cos((a * Math.PI) / 180));
const CENTRE = [30.3165, 78.0322], ACRE = 4046.86;

// Each part: [0 to 1, plain sentence], or null when nobody can tell. m holds the average facts of an area.
const PARTS = {
  road: (m) => [1 - ramp(m.road, 300, 3000), `Main road about ${far(m.road)} away`],
  building: (m) => [1 - ramp(m.building, 500, 4000), `Road being built about ${far(m.building)} away`],
  planned: (m) => [0.6 * (1 - ramp(m.planned, 500, 4000)), m.planned > 6000 ? 'No waiting or disputed road near' : `Road waiting or disputed about ${far(m.planned)} away`],
  hospital: (m) => [1 - ramp(m.hospital, 1000, 6000), `Hospital about ${far(m.hospital)} away`],
  school: (m) => [1 - ramp(m.school, 500, 4000), `School or college about ${far(m.school)} away`],
  power: (m) => [ramp(m.power, 200, 1200), `High-voltage line about ${far(m.power)} away`],
  price: (m, mid) => (m.rate ? [1 - ramp(m.rate, mid * 0.5, mid * 1.8), `Plots ask about ₹${Math.round(m.rate).toLocaleString('en-IN')} a gaj`] : null),
  hills: (m) => [ramp(m.hills, 5, 14), `Hills stand ${Math.round(m.hills)}° above the horizon`],
  river: (m) => [m.river < 100 ? 0.2 : 1 - ramp(m.river, 400, 1600), `River about ${far(m.river)} away`],
  high: (m) => [ramp(m.elev, 600, 1000), `${Math.round(m.elev).toLocaleString('en-IN')} m high`],
  city: (m) => [1 - ramp(m.km, 3, 14), `${Math.round(m.km)} km from the centre`],
  away: (m) => [ramp(m.km, 5, 15), `${Math.round(m.km)} km from the centre`],
  market: (m) => (m.life ? [1 - ramp(m.life.near.market?.[0] ?? 1e9, 700, 5000), m.life.near.market ? `Market about ${far(m.life.near.market[0])} away` : 'No market on the map'] : null),
  student: (m) => (m.life ? [Math.min(1, m.life.student / 10), `${m.life.student >= 5 ? 'Student area' : 'Few students'}: ${m.life.student} points for colleges, institutes and hostels`] : null),
  jam: (m) => (m.life ? [ramp(m.life.jam[0], 200, 1500), `Reported jam spot about ${far(m.life.jam[0])} away`] : null),
  flat: (m) => [1 - ramp(m.steep, 0, 40), m.steep < 3 ? 'Almost no steep ground' : `${Math.round(m.steep)}% steep ground`],
};

/** filters: what it sets on the left. weight: how it ranks homes. land: which land counts. need: what a 500 m square must have. parts: how areas are ranked. */
export const PURPOSES = {
  any: { name: 'Just looking', tip: 'No purpose set. Every filter is yours to choose.' },
  live: { name: 'Live in the city', tip: 'Ready homes within 10 km, on safe land, near schools and hospitals.', filters: { kinds: ['house', 'flat', 'floor'], km: 10, avoid: ['low', 'green'] }, weight: { daily: 2, safe: 2, known: 2, city: 1, fresh: 1 },
    land: 'home', need: (m) => m.home >= 40 && m.road <= 2000 && m.hospital <= 4000 && m.school <= 3000 && m.power >= 100 && m.km <= 12, parts: ['school', 'hospital', 'market', 'road', 'city', 'jam', 'price'] },
  build: { name: 'Build a house', tip: 'Plots where the master plan allows homes, off steep and river ground.', filters: { kinds: ['plot'], plan: ['home'], avoid: ['low', 'green', 'steep'] }, weight: { safe: 2, known: 2, price: 2, fresh: 1 },
    land: 'home', need: (m) => m.home >= 50 && m.power >= 250 && m.waste >= 1000 && m.industry >= 500 && m.steep <= 20, parts: ['price', 'road', 'school', 'hospital', 'flat'] },
  roads: { name: 'Land near new roads', tip: 'Plots within 3 km of a road being built or planned. Roads can be late, moved or dropped.', filters: { kinds: ['plot'], plan: ['home'], newRoad: 3, avoid: ['low', 'green'] }, weight: { safe: 2, price: 2, newRoad: 2, known: 1 },
    land: 'home', need: (m) => m.home >= 40 && Math.min(m.building, m.planned) <= 3000 && Math.min(m.building, m.planned) >= 150 && m.power >= 150, parts: ['building', 'building', 'planned', 'price', 'road'] },
  retreat: { name: 'Hill or river retreat', tip: 'Houses, plots and land with a hill or river setting, away from the centre.', filters: { kinds: ['house', 'plot', 'farm'], setting: ['hills', 'river', 'high'], avoid: ['low'] }, weight: { hills: 2, river: 1, away: 2, safe: 2 },
    land: 'safe', need: (m) => m.safe >= 50 && m.km >= 8 && m.elev >= 550 && m.power >= 500 && m.road <= 6000 && (m.hills >= 9 || (m.river >= 100 && m.river <= 700)), parts: ['hills', 'river', 'high', 'away', 'price'] },
  farm: { name: 'Farm or large land', tip: 'Land of 1,000 gaj or more. Farm land needs permission before you build a house.', filters: { kinds: ['farm', 'plot'], minGaj: 1000, avoid: ['steep'] }, weight: { price: 2, known: 2, away: 1 },
    land: 'farm', need: (m) => m.farm >= 50 && m.steep <= 15 && m.road <= 5000, parts: ['price', 'road', 'flat', 'power'] },
  rent: { name: 'Buy to rent out', tip: 'Homes within 10 km, ranked by what similar homes nearby rent for.', filters: { kinds: ['flat', 'floor', 'house'], km: 10, avoid: ['low'] }, weight: { rent: 2, known: 2, student: 1, safe: 1 },
    land: 'home', need: (m) => m.home >= 40 && m.road <= 1500 && m.km <= 12 && Math.min(m.school, m.hospital) <= 1500 && m.power >= 100, parts: ['student', 'student', 'market', 'road', 'city'] },
};

const FACTS = ['elev', 'steep', 'low', 'green', 'safe', 'known', 'home', 'farm', 'shop', 'work', 'river', 'road', 'building', 'planned', 'power', 'hospital', 'school', 'waste', 'industry', 'hills'];
const mid = (l) => { const s = [...l].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

/** One object per 500 m square. */
export function squares(g, life) {
  return g.lat.map((lat, i) => { const o = { i, lat, lng: g.lng[i], row: g.row[i], col: g.col[i], name: g.name[i], rate: g.rate[i], plots: g.plots[i] }; for (const k of FACTS) o[k] = g[k][i]; o.km = kmApart(lat, o.lng, ...CENTRE); if (life) o.life = lifeAt(life, lat, o.lng); return o; });
}

/**
 * Areas that suit a purpose, best first. With no purpose, a chosen land use alone picks them.
 * c: the filters (price, size, distance and land use also limit areas). acres: the least land wanted.
 */
export function targets(sq, names, purpose, c, acres = 25) {
  const p = PURPOSES[purpose], use = (c.plan || []).filter((k) => ['home', 'shop', 'work', 'farm'].includes(k));
  if (!p?.need && !use.length) return [];
  const land = use.length ? (m) => use.reduce((s, k) => s + m[k], 0) : (m) => m[p.land], usual = mid(sq.filter((m) => m.rate).map((m) => m.rate)), by = new Map();
  const wants = !c.kinds?.length || c.kinds.some((k) => k === 'plot' || k === 'farm');
  for (const m of sq) {
    if (m.name < 0 || (p.need && !p.need(m)) || (use.length && land(m) < 40)) continue;
    if (c.km && m.km > c.km) continue;
    if (c.near?.length && !c.near.every((k) => m.life?.near[k]?.[0] <= c.nearKm * 1000)) continue;
    if (c.student && !(m.life?.student >= 5)) continue;
    if (c.newRoad && Math.min(m.building, m.planned) > c.newRoad * 1000) continue;
    if (wants && c.max && m.rate && m.rate * (c.minGaj || 100) > c.max) continue;   // even the smallest plot wanted costs more than the budget
    (by.get(m.name) || by.set(m.name, []).get(m.name)).push(m);
  }
  const out = [];
  for (const [n, l] of by) {
    const a = l.reduce((s, m) => s + (land(m) / 100) * (250000 / ACRE), 0);
    if (a < acres) continue;
    const avg = {}; for (const k of [...FACTS, 'km', 'lat', 'lng']) avg[k] = l.reduce((s, m) => s + m[k], 0) / l.length;
    const rates = l.filter((m) => m.rate).map((m) => m.rate); avg.rate = mid(rates);
    const at = l.reduce((b, m) => (kmApart(m.lat, m.lng, avg.lat, avg.lng) < kmApart(b.lat, b.lng, avg.lat, avg.lng) ? m : b));
    avg.life = at.life;
    const parts = (p.parts || ['price', 'road', 'power', 'flat']).map((k) => PARTS[k](avg, usual)), known = parts.filter(Boolean), said = [...new Map(known.map((x) => [x[1], x])).values()];
    out.push({ key: n, name: names[n][0], lat: at.lat, lng: at.lng, squares: l, acres: Math.round(a), rate: avg.rate, facts: avg,
      fit: Math.round(100 * (parts.reduce((s, x) => s + (x ? x[0] : 0.3), 0) / parts.length)), good: said.filter((x) => x[0] >= 0.5).map((x) => x[1]), bad: said.filter((x) => x[0] < 0.5).map((x) => x[1]) });
  }
  return out.sort((a, b) => b.fit - a.fit || b.acres - a.acres);
}

const LAT = 0.25 / 110.9, LNG = (lat) => 0.25 / (111.3 * Math.cos((lat * Math.PI) / 180));
export const inside = (t, lat, lng) => t.squares.some((m) => Math.abs(m.lat - lat) <= LAT * 1.05 && Math.abs(m.lng - lng) <= LNG(lat) * 1.05);
/** An area's squares as map shapes: the fill, and only the outer edges as lines. */
export function shapes(t) {
  const has = new Set(t.squares.map((m) => `${m.row},${m.col}`)), box = [], edge = [];
  for (const m of t.squares) {
    const x = LNG(m.lat) * 1.01, y = LAT * 1.01, w = m.lng - x, e = m.lng + x, s = m.lat - y, n = m.lat + y;
    box.push([[[w, s], [e, s], [e, n], [w, n], [w, s]]]);
    for (const [r, c, line] of [[-1, 0, [[w, n], [e, n]]], [1, 0, [[w, s], [e, s]]], [0, -1, [[w, s], [w, n]]], [0, 1, [[e, s], [e, n]]]]) if (!has.has(`${m.row + r},${m.col + c}`)) edge.push(line);
  }
  return { box, edge };
}

/** Land inside a circle, measured on the 50 m plan grid. look: { a, b } pixel bytes, box: { bbox, size }. */
export function landIn(look, box, lat, lng, r) {
  const [s, w, n, e] = box.bbox, [W, H] = box.size, at = lookupCell(lng, lat, box);
  if (!at) return null;
  const px = ((e - w) / W) * 111300 * Math.cos((lat * Math.PI) / 180), k = Math.ceil(r / px), out = { all: 0, use: {}, planned: 0, safe: 0, low: 0, steep: 0, green: 0, elev: [1e9, 0] };
  for (let y = -k; y <= k; y++) for (let x = -k; x <= k; x++) {
    const c = at[0] + x, q = at[1] + y;
    if (Math.hypot(x, y) * px > r || c < 0 || q < 0 || c >= W || q >= H) continue;
    const i = (q * W + c) * 4, f = decodeLand(look.a.subarray(i, i + 3), look.b.subarray(i, i + 3)), u = useAt(f), low = f.flood >= 2, green = f.wood || f.protected || f.reserved;
    out.all++; out.low += low; out.steep += f.slope >= 15; out.green += green;
    if (!low && !green && f.slope < 15) out.safe++;
    if (u) { out.planned++; out.use[u] = (out.use[u] || 0) + 1; }
    out.elev = [Math.min(out.elev[0], f.elev), Math.max(out.elev[1], f.elev)];
  }
  const acre = (px * px) / ACRE, pc = (v) => Math.round((100 * v) / out.all);
  return { acres: Math.round(out.all * acre), safe: Math.round(out.safe * acre), low: pc(out.low), steep: pc(out.steep), green: pc(out.green), elev: out.elev, covered: pc(out.planned), use: Object.fromEntries(Object.entries(out.use).sort((a, b) => b[1] - a[1]).map(([u, v]) => [u, Math.round(v * acre)])) };
}

/** Paints the chosen land uses, so the map shows where they are and nothing else. data: RGBA bytes to fill. */
export const YES = '#2f9e5c', NO = '#d98a7c';
/** With yesNo, the chosen uses are green and every other planned use is a soft red. */
export function paintUses(look, data, uses, yesNo = false) {
  const rgb = Object.fromEntries((yesNo ? Object.keys(USES) : uses).filter((u) => USES[u]).map((u) => [u, [1, 3, 5].map((i) => parseInt((yesNo ? (uses.includes(u) ? YES : NO) : USES[u].color).slice(i, i + 2), 16))]));
  let n = 0;
  for (let i = 0; i < data.length; i += 4) { const u = useAt(decodeLand(look.a.subarray(i, i + 3), look.b.subarray(i, i + 3))), c = rgb[u]; if (c) { data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 150; n++; } }
  return n;
}

/** What similar homes nearby rent for: same bedrooms and kind, within 2 km, at least 4 of them. */
export function addRents(items) {
  const group = (h) => (h.kind === 'house' ? 'house' : 'flat'), ok = (h) => h.bhk && ['house', 'flat', 'floor'].includes(h.kind) && h.lat && !h.wide && h.price && !h.odd, by = new Map(), seen = new Map();
  for (const h of items) if (h.deal === 'rent' && ok(h)) { const k = `${group(h)}${h.bhk}`; (by.get(k) || by.set(k, []).get(k)).push(h); }
  for (const h of items) {
    if (h.deal !== 'buy' || !ok(h)) continue;
    const g = `${group(h)}${h.bhk}`, k = `${g}|${h.lat}|${h.lng}`;
    if (!seen.has(k)) { const l = (by.get(g) || []).filter((r) => kmApart(h.lat, h.lng, r.lat, r.lng) <= 2).map((r) => r.price); seen.set(k, l.length >= 4 ? [l.length, mid(l)] : null); }
    const r = seen.get(k);
    if (r) h.rent = { n: r[0], month: r[1], pct: Math.round((r[1] * 12 * 1000) / h.price) / 10 };
  }
}
