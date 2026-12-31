// Societies and approved colonies as one list, so every count on the screen comes from the same place.
import { kmApart } from './plan.js';
import { TOWNS, townOf } from './logic.js';

export const socKey = (s) => (s || '').replace(/\b(phase|ph)[\s-]*\w+$|\b(the|society|apartments?|project)\b/gi, '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const ENTRY = { closed: ['Closed', 'Gated: a gate on the map, or adverts say so'], one: ['Probably closed', 'One way in on the street map, so probably closed'], guard: ['Probably closed', 'The portal lists security, so probably closed'], open: ['Open', 'On a through street'], unknown: ['', 'Closed or open: not known'] };
export const HOW = { drawn: 'Outline from OpenStreetMap.', lanes: 'Outline worked out by us: the lanes behind its one entrance. It can be off by a plot or two.', size: 'The circle has the stated size. The real shape is not known.', point: 'Only its point is known, not its outline.', village: 'Only its village or area is known, so the place on the map is rough.', none: 'We could not place it on the map: only its road or village name is known. Ask the seller for the map pin.' };
export const TYPE = { flats: 'Flats', plots: 'Plots', villas: 'Houses, villas' };
/** Filter groups. Ticks in one group widen the result, ticks in different groups narrow it: (MDDA or RERA) and closed. "with" needs every tick. */
export const FACETS = {
  ok: ['Approval', { mdda: ['MDDA approved', (s) => s.mdda], rera: ['RERA registered', (s) => s.rera], none: ['On no list', (s) => !s.mdda && !s.rera] }],
  gate: ['Entry', { closed: ['Closed', (s) => s.entry === 'closed'], likely: ['Probably closed', (s) => s.entry === 'one' || s.entry === 'guard'], open: ['Open', (s) => s.entry === 'open'], unknown: ['Not known', (s) => s.entry === 'unknown'] }],
  type: ['Type', { flats: ['Flats', (s) => s.type === 'flats'], plots: ['Plots', (s) => s.type === 'plots'], villas: ['Houses', (s) => s.type === 'villas'] }],
  with: ['Only with', { sale: ['Adverts', (s) => s.ids.length > 0], shape: ['Area on the map', (s) => !!s.ring || (s.acres > 0 && s.acres < 200 && !!s.lat && s.how !== 'village')] }],
};
export const NO_FACETS = { ok: [], gate: [], type: [], with: [], q: '' };
const words = (s) => (s.words ||= [s.name, ...(s.also || []), s.area, s.by, ...s.aps.flatMap((r) => [r.rera, r.mdda, r.note])].filter(Boolean).join(' ').toLowerCase());
/** Does a society pass the ticks? skip: leave one group out, to count what each of its options would give. */
export function passes(s, f, skip) {
  for (const [g, [, o]] of Object.entries(FACETS)) {
    if (g === skip || !f[g].length) continue;
    if (g === 'with' ? !f[g].every((k) => o[k][1](s)) : !f[g].some((k) => o[k][1](s))) return false;
  }
  return !f.q || f.q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => words(s).includes(w));
}
export const picked = (f) => Object.entries(FACETS).flatMap(([g, [, o]]) => f[g].map((k) => [g, k, o[k][0]]));

/** soc: rows of societies.json. appr: rows of approved.json. items: adverts with h.ap set. Sets h.soc on each advert. */
// Many colonies in Haridwar district carry the name of one in Dehradun, so a name counts only inside its own district.
const own = (x) => (x.dist ? `${x.dist.toLowerCase()}-` : '');
export function buildSocieties(soc, appr, items) {
  const out = soc.map((s) => ({ ...s, acres: s.acres, aps: [], ids: [] })), byId = new Map(out.map((s) => [s.id, s])), at = new Map();
  for (const s of out) for (const n of s.also || []) if (!byId.has(own(s) + socKey(n))) byId.set(own(s) + socKey(n), s);
  for (const r of appr) {
    const k = own(r) + socKey(r.name), plain = !/^layout in/i.test(r.name) && socKey(r.name).length > 3; let s = plain ? byId.get(k) : null;
    if (s && r.lat && s.lat && kmApart(r.lat, r.lng, s.lat, s.lng) > 4) s = null;
    if (!s) { s = { id: plain && !byId.has(k) ? k : `a-${r.id}`, name: r.name, lat: r.lat, lng: r.lng, area: r.area, acres: r.acres, type: { 'Plotted Development': 'plots', 'Residential/Group Housing': 'flats' }[r.type], how: !r.lat ? 'none' : r.exact ? 'point' : 'village', entry: 'unknown', ...(r.dist ? { dist: r.dist } : {}), aps: [], ids: [] }; out.push(s); byId.set(s.id, s); }
    s.aps.push(r); at.set(r.id, s); s.area ||= r.area; s.acres ||= r.acres; if (r.rera) s.rera = 1; if (r.mdda) s.mdda = 1; s.plans ||= r.plans;
  }
  const loose = (n) => socKey((n || '').replace(/\b(colony|enclave)\b/gi, '')), by2 = new Map(); for (const s of out) for (const n of [s.name, ...(s.also || [])]) { const k = own(s) + loose(n); if (loose(n).length > 5) by2.set(k, by2.has(k) && by2.get(k) !== s ? null : s); }
  for (const h of items) { const s = (h.ap || []).map((r) => at.get(r.id)).find(Boolean) || (h.society && (byId.get(own(h) + socKey(h.society)) || by2.get(own(h) + loose(h.society)))); if (s) { s.ids.push(h.id); h.soc = s.id; } }
  return out;
}
/** Dealers with adverts near a point, most adverts first: [{ name, n, ids }]. */
export function dealersNear(items, lat, lng, km = 2.5) {
  const m = new Map();
  for (const h of items) if (h.dealer && h.src === 'yt' && h.lat && !h.wide && kmApart(lat, lng, h.lat, h.lng) <= km) (m.get(h.dealer) || m.set(h.dealer, []).get(h.dealer)).push(h.id);
  return [...m].map(([name, ids]) => ({ name, n: ids.length, ids })).sort((a, b) => b.n - a.n);
}
/** A contacts file the user loads. Anything that is not a plain Indian phone number is dropped. */
export function cleanContacts(d) {
  if (d?.kind !== 'dpf-contacts') return null;
  const ok = (p) => /^[6-9]\d{9}$/.test(p), str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const list = (v, n) => (Array.isArray(v) ? v : []).filter((x) => typeof x === 'string').slice(0, n);
  return { made: str(d.made, 10), phones: Object.fromEntries(Object.entries(d.phones || {}).map(([k, v]) => [k, (Array.isArray(v) ? v : []).filter(ok)]).filter(([, v]) => v.length)), video: Object.fromEntries(Object.entries(d.video || {}).filter(([, v]) => ok(v))),
    news: (Array.isArray(d.news) ? d.news : []).filter((n) => typeof n === 'string'),
    firms: (Array.isArray(d.firms) ? d.firms : []).filter((f) => f && typeof f.name === 'string').map((f) => ({ name: str(f.name, 90), kinds: list(f.kinds, 3), phones: (Array.isArray(f.phones) ? f.phones : []).filter(ok), via: list(f.via, 3), ids: list(f.ids, 4000), pids: list(f.pids, 4000), proj: list(f.proj, 40), also: list(f.also, 6), yt: str(f.yt, 90), ch: str(f.ch, 200), web: str(f.web, 200), page: str(f.page, 300), reg: str(f.reg, 40), year: +f.year || null, addr: str(f.addr, 200), place: str(f.place, 60), ...(Number.isFinite(f.lat) && Number.isFinite(f.lng) ? { lat: f.lat, lng: f.lng } : {}) })),
    offices: (Array.isArray(d.offices) ? d.offices : []).filter((o) => o && typeof o.name === 'string').map((o) => ({ name: str(o.name, 80), kind: o.kind === 'yt' ? 'yt' : 'rera', firm: !!o.firm, address: str(o.address, 200), reg: str(o.reg, 40), year: +o.year || null, near: str(o.near, 60), phone: ok(o.phone) ? o.phone : null, ...(Number.isFinite(o.lat) && Number.isFinite(o.lng) ? { lat: o.lat, lng: o.lng } : {}) })) };
}

// Everyone who sells, each with the properties we hold. Without the contacts file only the YouTube dealers are known.
export function firmRows(book, dealers, items) {
  const byId = new Map(items.map((h) => [h.id, h])), own = new Map();
  for (const h of items) if (h.dealer && h.src === 'yt') own.set(h.dealer, [...(own.get(h.dealer) || []), h]);
  const base = book?.firms?.length ? book.firms : dealers.map((d) => ({ name: d.name, kinds: ['dealer'], phones: book?.phones[d.name] || [], ids: [], proj: [], also: [], yt: d.name, ch: d.url }));
  return base.map((f, i) => {
    const hs = [...new Set([...(own.get(f.yt) || []), ...[...f.ids, ...(f.pids || [])].map((x) => byId.get(x)).filter(Boolean)])], pins = hs.filter((h) => h.lat && !h.wide).map((h) => [h.lat, h.lng]), area = {};
    for (const h of hs) { const a = (h.area || '').split(', ')[0]; if (a) area[a] = (area[a] || 0) + 1; }
    return { ...f, i, hs, n: hs.length, areas: Object.entries(area).sort((a, b) => b[1] - a[1]), date: hs.reduce((m, h) => (h.date > m ? h.date : m), ''), pts: pins.length ? pins : f.lat ? [[f.lat, f.lng]] : [], text: `${f.name} ${f.also.join(' ')} ${f.proj.join(' ')} ${f.place || ''} ${f.addr || ''} ${Object.keys(area).join(' ')} ${f.kinds.join(' ')} ${[...new Set(hs.map((h) => TOWNS[townOf(h)].name))].join(' ')}`.toLowerCase() };
  });
}

// Rows for the dealers panel. at = [lat, lng] or null; a row's distance is to its closest pinned property, or to its office, in whole km because most pins are area centres.
export function sortDealers(rows, by, at) {
  const l = rows.map((d) => { const k = at ? d.pts.map(([a, b]) => kmApart(at[0], at[1], a, b)) : []; return { ...d, km: k.length ? Math.min(...k) : null, close: k.filter((x) => x <= 3).length }; }), step = (d) => (d.km < 1 ? 0 : Math.round(d.km));
  const az = (a, b) => a.name.localeCompare(b.name), n = (a, b) => b.here - a.here || b.n - a.n || (b.proj?.length || 0) - (a.proj?.length || 0);
  if (by === 'az') return l.sort(az);
  if (by === 'new') return l.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || n(a, b) || az(a, b));
  if (at) return l.sort((a, b) => (a.km == null) - (b.km == null) || step(a) - step(b) || b.close - a.close || n(a, b));
  return l.sort((a, b) => n(a, b) || az(a, b));
}
