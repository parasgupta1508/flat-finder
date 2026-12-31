// Houses, plots and flats from listings and dealers' videos: pure filter and label logic (no page access), so it can be tested.
export const HOME_KINDS = { house: 'House or villa', plot: 'Plot', flat: 'Flat', floor: 'Builder floor', farm: 'Farm land', commercial: 'Commercial' };
export const HOME_DEFAULTS = { kinds: ['house', 'plot'], mode: 'buy', maxPrice: null, minGaj: null, maxGaj: null, bhk: [], src: '', days: 0, dry: false, clear: false, zoned: false, q: '' };
export const GAJ = 9; // 1 gaj = 1 square yard = 9 sq ft

const has = (v) => v != null;
export const gajOf = (h) => (has(h.plot) ? h.plot / GAJ : has(h.built) ? h.built / GAJ : null);

// zones where a home is normally allowed: residential, affordable housing, mixed use
const HOME_ZONES = { z41: [1, 2, 3, 11], z31: [1, 2] };
export function zoneVerdict(h) {
  if (h.z41) return HOME_ZONES.z41.includes(h.z41) ? 'yes' : 'no';
  if (h.z31 && h.z31 < 11 && !h.rough) return HOME_ZONES.z31.includes(h.z31) ? 'yes' : 'no';
  return 'unknown';
}

// Things to check at one exact spot (the land report). Each is a plain sentence.
export function warnings(h) {
  const w = [];
  if (h.flood === 3) w.push('This spot is in or at the edge of a river bed.');
  else if (h.flood === 2) w.push('Close to a river and on low ground.');
  if (h.protected) w.push('Inside a national park or protected area on the map.');
  else if (h.wood) w.push('The map shows forest or trees here. Check that it is not forest land.');
  if (h.reserved) w.push('Inside military or airport land on the map.');
  if (zoneVerdict(h) === 'no') w.push('The plan does not show this spot as residential.');
  if (h.slope >= 15) w.push(`Steep ground, about ${h.slope}°.`);
  return w;
}

// Things to ask about a listing. Its exact spot is not public, so these speak about the 700 m around the area's centre.
export const LIMITS = { low: 15, green: 15, home: 50 };
export function questions(h, usual) {
  const w = [], a = h.around;
  if (h.odd) w.push('The price or size looks like a typing mistake.');
  else if (h.kind === 'plot' && h.rate && usual && h.rate > usual * 4) w.push(`The rate is about ${Math.round(h.rate / usual)} times what plots usually ask in this area. Check the size and price.`);
  else if (h.kind === 'plot' && h.rate && usual && h.rate < usual / 4) w.push('The rate is far below what plots usually ask in this area. Check the size, the papers and the road.');
  if (!a) return w;
  if (a.low > LIMITS.low) w.push(`${a.low}% of this area is low ground close to a river. Ask how far the river is.`);
  if (a.green > LIMITS.green) w.push(`${a.green}% of this area is forest, park, military or airport land on the map.`);
  if (['plot', 'house', 'farm'].includes(h.kind) && has(a.home) && a.home < LIMITS.home) w.push(`Only ${a.home}% of this area is residential in the ${a.plan} plan. Ask for the land-use certificate.`);
  if (a.steep > 30) w.push(`${a.steep}% of this area is steep.`);
  return w;
}

export function matchHome(h, c, today = new Date()) {
  if (h.deal !== c.mode || (c.kinds.length && !c.kinds.includes(h.kind))) return false;
  if (c.src && h.src !== c.src) return false;
  if (c.maxPrice && !(h.price <= c.maxPrice)) return false; // no stated price cannot be shown to fit a budget
  const g = gajOf(h);
  if (c.minGaj && !(g >= c.minGaj)) return false;
  if (c.maxGaj && !(g <= c.maxGaj)) return false;
  if (c.bhk.length && ['house', 'flat', 'floor'].includes(h.kind) && !c.bhk.some((b) => (b === 5 ? h.bhk >= 5 : h.bhk === b))) return false;
  if (c.days && !(h.date && (today - new Date(h.date)) / 864e5 <= c.days)) return false;
  // about the area, not the plot; an area we know nothing about never passes
  const a = h.around;
  if (c.dry && !(a && a.low <= LIMITS.low)) return false;
  if (c.clear && !(a && a.green <= LIMITS.green)) return false;
  if (c.zoned && !(a && a.home >= LIMITS.home)) return false;
  if (c.q) {
    const t = `${h.society || ''} ${h.area || ''} ${h.city || ''} ${h.title || ''} ${h.dealer || ''}`.toLowerCase();
    if (!c.q.toLowerCase().split(/\s+/).every((w) => t.includes(w))) return false;
  }
  return true;
}

export const HOME_SORTS = {
  new: (a, b) => (b.date || '').localeCompare(a.date || ''),
  price: (a, b) => (a.price ?? 1e15) - (b.price ?? 1e15),
  rate: (a, b) => (a.rate ?? 1e15) - (b.rate ?? 1e15),
  size: (a, b) => (gajOf(b) ?? 0) - (gajOf(a) ?? 0),
};

export function sizeLabel(h) {
  const n = (v) => Math.round(v).toLocaleString('en-IN');
  const land = ['plot', 'farm', 'commercial'].includes(h.kind);
  if (h.raw) return h.raw;
  if (land) return has(h.plot) ? `${n(h.plot / GAJ)} gaj` : null;
  return [has(h.built) && `${n(h.built)} sq ft`, has(h.plot) && `${n(h.plot / GAJ)} gaj plot`].filter(Boolean).join(' · ') || null;
}

export function homeTitle(h) {
  const k = { house: 'House', plot: 'Plot', flat: 'Flat', floor: 'Builder floor', farm: 'Farm land', commercial: 'Commercial property' }[h.kind];
  return `${h.bhk ? `${h.bhk} BHK ` : ''}${h.bhk ? k.toLowerCase() : k}${h.society || h.area ? ` in ${h.society || h.area.split(', ')[0]}` : ''}`;
}

// Consonants only, so "Mothorowala" finds "Mothrowala". Same rule as skeleton() in pipeline/circle_rates.py.
export const skeleton = (t) => t.toLowerCase().replace(/[^a-z]/g, '').replace(/w/g, 'v').replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/q/g, 'k').replace(/chh/g, 'ch').replace(/[aeiouyh]/g, '').replace(/(.)\1+/g, '$1');
export function rateSearch(rows, q) {
  const low = q.toLowerCase(), k = skeleton(q);
  const exact = rows.filter((r) => r[0].includes(q) || r[1].toLowerCase().includes(low));
  if (exact.length || k.length < 3) return exact;
  return rows.filter((r) => skeleton(r[1]).includes(k));
}

// ---------- the land under any point, read from two small pictures ----------
// a: red*256+green = height in m, blue = 2031 zone*16 + 2041 zone
// b: red*20 = metres to the nearest river, green/4 = slope, blue = flood hint + flags
const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
export function lookupCell(lng, lat, { bbox: [s, w, n, e], size: [W, H] }) {
  const c = Math.floor(((lng - w) / (e - w)) * W), r = Math.floor(((merc(n) - merc(lat)) / (merc(n) - merc(s))) * H);
  return c >= 0 && r >= 0 && c < W && r < H ? [c, r] : null;
}
export function decodeLand(a, b) {
  const f = b[2];
  return { elev: a[0] * 256 + a[1], z31: a[2] >> 4, z41: a[2] & 15, river: b[0] * 20, far: b[0] === 255, slope: Math.round(b[1] / 4), flood: f & 3, wood: !!(f & 4), protected: !!(f & 8), reserved: !!(f & 16), sheet: !!(f & 32), rough: !!(f & 64) };
}

// ---------- projects, notices and MDDA cases ----------
export const STATUS = { open: ['Open', '#5fd08a'], building: ['Being built', '#ffb454'], waiting: ['Waiting for approval', '#7fb6ff'], planned: ['Planned only', '#b79bff'], disputed: ['Disputed', '#ff8f8f'], registered: ['Registered with RERA', '#0b6e99'], dropped: ['No plan', '#9a9a9a'] };
const kmApart = (a, b, c, d) => Math.hypot((a - c) * 110.9, (b - d) * 111.3 * Math.cos((a * Math.PI) / 180));
/** Cases gathered by place, because MDDA gives an address and not a point. */
export function casePlaces(cases) {
  const by = new Map();
  for (const c of cases) if (c.lat) by.set(c.area, [...(by.get(c.area) || []), c]);
  return [...by].map(([area, list]) => ({ area, lat: list[0].lat, lng: list[0].lng, list }));
}
export const casesNear = (cases, lat, lng, km = 1.2) => cases.filter((c) => c.lat && kmApart(lat, lng, c.lat, c.lng) <= km);
/** Projects whose pin or line passes within km of a point, nearest first. */
export function projectsNear(projects, lat, lng, km = 1.5) {
  const far = (p) => Math.min(...[p.at, p.to].filter(Boolean).map(([y, x]) => kmApart(lat, lng, y, x)), ...(p.line || []).flat().map(([x, y]) => kmApart(lat, lng, y, x)));
  return projects.map((p) => [far(p), p]).filter(([d]) => d <= km).sort((a, b) => a[0] - b[0]).map(([, p]) => p);
}
