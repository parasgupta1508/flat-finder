// What matches, how sure we are where it is, and how results are grouped. No page access here.
import { NEAR, isStudentArea, lifeAt } from './life.js';
import { USES, usesOf } from './plan.js';
import { HOME_KINDS, gajOf, questions, casesNear } from '../homes.js';

export const LOC = {
  building: { name: 'Building or society known', short: 'Society known', tip: 'Its own map point', color: '#0b7a4b' },
  pin: { name: 'Seller’s own map pin', short: 'Seller’s pin', tip: 'A point of its own, unchecked', color: '#1769c2' },
  named: { name: 'Society named, not on our map', short: 'Name only', tip: 'Search the name', color: '#b3690a' },
  area: { name: 'Only the area is known', short: 'Area only', tip: 'Exact place not known', color: '#7b6a9c' },
  none: { name: 'No usable location', short: 'No location', tip: 'Not on the map', color: '#7d8590' },
};
export const SOURCES = {
  mb: { name: 'Magicbricks', group: 'sites', color: '#c0392b' }, sy: { name: 'Square Yards', group: 'sites', color: '#a8670a' }, rei: { name: 'RealEstateIndia', group: 'sites', color: '#2867a8' },
  yt: { name: 'YouTube dealers', group: 'social', color: '#d11f1f' }, fb: { name: 'Facebook (added by you)', group: 'social', color: '#2b5fc4' }, ig: { name: 'Instagram (added by you)', group: 'social', color: '#a83a87' },
  my: { name: 'Added by you', group: 'mine', color: '#4d5a66' },
};
export const GROUPS = { sites: 'Property sites', social: 'Social media', mine: 'Your own finds' };
export const SETTINGS = {
  river: { name: 'River', land: (g) => g.river <= 400, why: (g) => `river about ${g.river} m away` },
  hills: { name: 'Hills', land: (g) => g.hills >= 8, why: (g) => `hills rise ${Math.round(g.hills)}° above the horizon` },
  forest: { name: 'Forest edge', land: (g) => g.trees <= 250 && g.green < 50, why: (g) => `trees about ${g.trees} m away` },
  high: { name: 'High ground', land: (g) => g.over >= 40, why: (g) => `about ${g.over} m above the low land nearby` },
  cool: { name: 'Above 900 m', land: (g) => g.elev >= 900, why: (g) => `${g.elev.toLocaleString('en-IN')} m high` },
  park: { name: 'Park or garden', land: null },
};
export const CHECKS = {
  low: { name: 'Low ground by a river', src: 'our estimate', bad: (g) => g.low > 15 },
  green: { name: 'Forest, park or military land', src: 'OpenStreetMap', bad: (g) => g.green > 15 },
  steep: { name: 'Steep ground', src: 'Copernicus', bad: (g) => g.steep > 30 },
  plan: { name: 'Mostly not residential in the plan', src: 'MDDA', bad: (g) => g.home != null && g.home < 50 },
  power: { name: 'High-voltage line within 300 m', src: 'OpenStreetMap', bad: (g) => g.near?.power <= 300 },
  dirty: { name: 'Dump, quarry or industry within 500 m', src: 'OpenStreetMap', bad: (g) => Math.min(g.near?.waste ?? 1e9, g.near?.industry ?? 1e9) <= 500 },
  jam: { name: 'Reported traffic jam within 400 m', src: 'traffic police, in the press', bad: (g, l) => l?.jam[0] <= 400 },
  rail: { name: 'Railway line within 200 m', src: 'OpenStreetMap', bad: (g, l) => l?.rail <= 200 },
};
/** Approval: what an official list shows, apart from what a seller claims. */
export const APPROVAL = { rera: { name: 'RERA registered', short: 'RERA registered' }, mdda: { name: 'MDDA approved', short: 'MDDA approved' }, saysR: { name: 'Only the seller says RERA', short: 'says RERA', claim: 1 }, saysM: { name: 'Only the seller says MDDA', short: 'says MDDA', claim: 1 } };
export function approvalOf(rows, says = '') {
  return [...(rows.some((r) => r.rera) ? ['rera'] : []), ...(rows.some((r) => r.mdda) ? ['mdda'] : []), ...(says.includes('r') ? ['saysR'] : []), ...(says.includes('m') ? ['saysM'] : [])];
}
/** The channel an advert came by. What you added yourself is yours, whatever site it links to. */
export const FROM = { portal: 'Portals', yt: 'YouTube', mine: 'Added by me' };
/** The towns of the map, each with where to look. */
export const TOWNS = { dehradun: { name: 'Dehradun', at: [78.03, 30.32], zoom: 10.8 }, rishikesh: { name: 'Rishikesh', at: [78.28, 30.1], zoom: 12 }, haridwar: { name: 'Haridwar', at: [78.1, 29.94], zoom: 11.3 }, roorkee: { name: 'Roorkee', at: [77.91, 29.88], zoom: 11.5 }, mussoorie: { name: 'Mussoorie', at: [78.07, 30.455], zoom: 12.5 }, narendranagar: { name: 'Narendra Nagar', at: [78.29, 30.16], zoom: 13 } };
/** Which of them a home belongs to: what the portal says, then its point. */
export function townOf(h) {
  const c = (h.city || '').toLowerCase().replace(/[^a-z]/g, ''), a = h.area || '';
  if (c !== 'dehradun' && TOWNS[c]) return c;
  if (h.lat && h.lat < 30.155 && h.lng > 78.2 || /rishikesh|tapovan(?! enclave)|muni ki reti/i.test(a)) return 'rishikesh';
  if (h.lat && h.lat > 30.435 && h.lng > 77.98 && h.lng < 78.2 || /mussoorie(?! (road|diversion))/i.test(a)) return 'mussoorie';
  return 'dehradun';
}
export const cameBy = (h) => (h.mine ? 'mine' : h.src === 'yt' ? 'yt' : 'portal');
export const DEFAULTS = { appr: [], from: '', mode: 'buy', kinds: [], bhk: [], min: null, max: null, minGaj: null, maxGaj: null, km: 0, plan: [], newRoad: 0, near: [], nearKm: 3, student: false, loc: ['building', 'pin', 'named', 'area', 'none'], src: Object.keys(SOURCES), channelsOff: [], by: '', days: 0, town: '', setting: [], said: false, avoid: [], cases: false, odd: false, q: '' };

/** Evidence for a view or setting: what the seller wrote, and what the ground suggests. */
export function evidence(h) {
  const out = [];
  for (const [k, s] of Object.entries(SETTINGS)) {
    const said = !!h.says?.includes(k) || (k === 'river' && !!h.says?.includes('lake')), land = !!(h.around && s.land?.(h.around));
    if (said || land) out.push({ k, name: s.name, said, land, why: land ? s.why(h.around) : '' });
  }
  return out;
}
/** What the plan mostly shows around land sold to build on, when that is not housing. Farm land sold as farm land is fine. */
const NO_HOMES = { farm: 'farm or green-belt land', open: 'park, river or open land', public: 'land for public use', work: 'industrial land' };
export const noHomes = (h) => (['plot', 'house'].includes(h.kind) && h.deal === 'buy' && !h.ap?.length && NO_HOMES[h.uses?.[0]]) || null;
export const problems = (h) => (h.around ? Object.keys(CHECKS).filter((k) => CHECKS[k].bad(h.around, h.life)) : []);

/** Facts worked out once per home, so filtering stays quick. */
export function prepare(h, D, cases = [], life = null) {
  h.around = h.g ? D.places[h.g] : null;
  if (life && h.lat && !h.wide) { const k = `${h.lat},${h.lng}`; h.life = (life.seen ||= {})[k] ||= lifeAt(life, h.lat, h.lng); }
  h.town = townOf(h);
  h.uses = usesOf(h);
  h.ev = evidence(h);
  h.prob = problems(h);
  const m = h.deal === 'buy' && h.area && D.plot_rates[h.area.split(', ')[0]];
  // too few different offers, or a road many km long, give no fair idea of the usual rate
  h.usual = m && m[0] >= 6 && !D.wide?.includes(h.area.split(', ')[0]) ? m[1] : null;
  h.ask = questions(h, h.usual);
  if (h.bulk) h.ask.push(`${h.bulk} plots here are advertised at this same rate, probably by one dealer. Ask if this exact plot exists and is still free.`);
  const cr = h.kind === 'plot' && h.deal === 'buy' && h.rate && h.area && D.circle[h.area.split(', ')[0]];
  if (cr && h.rate < cr[0] * 0.9) h.ask.unshift(`The rate is below the government’s lowest circle rate here (₹${cr[0].toLocaleString('en-IN')} a gaj). Is the plot really in ${h.area.split(', ')[0]}?`);
  if (h.ap?.length && noHomes({ ...h, ap: null })) h.ask.unshift(`The land plan mostly shows ${noHomes({ ...h, ap: null })} around here, but a colony of this name is on an official list. Ask for its number and the land-use change order.`);
  if (noHomes(h)) h.ask.unshift(`The land plan mostly shows ${noHomes(h)} around here. Ask for the land-use certificate and the approved layout before you pay anything.`);
  h.cases = h.lat && !h.wide ? casesNear(cases, h.lat, h.lng).length : 0;
  h.hay = [h.society, h.area, h.city, h.title, h.text, h.dealer, h.note, ...(h.ap || []).map((r) => r.name)].filter(Boolean).join(' ').toLowerCase();
  return h;
}

const TESTS = {
  mode: (h, c) => h.deal === c.mode,
  kinds: (h, c) => (c.kinds.length ? c.kinds.includes(h.kind) : h.kind !== 'commercial'),
  bhk: (h, c) => !c.bhk.length || (!['house', 'flat', 'floor'].includes(h.kind) && c.kinds.includes(h.kind)) || c.bhk.some((n) => (n === 5 ? h.bhk >= 5 : h.bhk === n)),
  price: (h, c) => (!c.min && !c.max) || (!!h.price && (!c.min || h.price >= c.min) && (!c.max || h.price <= c.max)),
  size: (h, c) => { if (!c.minGaj && !c.maxGaj) return true; const g = gajOf(h); return !!g && (!c.minGaj || g >= c.minGaj) && (!c.maxGaj || g <= c.maxGaj); },
  town: (h, c) => !c.town || h.town === c.town,
  km: (h, c) => !c.km || (h.km != null && h.km <= c.km),
  plan: (h, c) => !c.plan.length || c.plan.some((k) => h.uses.includes(k)),
  newRoad: (h, c) => !c.newRoad || Math.min(h.around?.near?.building ?? 1e9, h.around?.near?.planned ?? 1e9) <= c.newRoad * 1000,
  near: (h, c) => c.near.every((k) => h.life?.near[k]?.[0] <= c.nearKm * 1000),
  student: (h, c) => !c.student || isStudentArea(h.life),
  loc: (h, c) => c.loc.includes(h.loc),
  src: (h, c) => [h.src, ...Object.keys(h.also || {})].some((s) => c.src.includes(s)),
  from: (h, c) => !c.from || cameBy(h) === c.from,
  appr: (h, c) => !c.appr.length || c.appr.some((k) => h.appr?.includes(k)),
  channel: (h, c) => h.src !== 'yt' || !c.channelsOff.includes(h.dealer),
  by: (h, c) => !c.by || h.by === c.by,
  days: (h, c, now) => !c.days || (!!h.date && (now - new Date(h.date)) / 864e5 <= c.days),
  setting: (h, c) => !c.setting.length || c.setting.some((k) => h.ev.some((e) => e.k === k && (e.said || !c.said))),
  avoid: (h, c) => !c.avoid.some((k) => h.prob.includes(k)),
  cases: (h, c) => !c.cases || !h.cases,
  odd: (h, c) => !c.odd || !h.odd,
  q: (h, c) => !c.q || c.q.toLowerCase().split(/\s+/).every((w) => h.hay.includes(w)),
};
/** Names of the filters a home fails. Empty means it matches. */
export const fails = (h, c, now = Date.now()) => Object.keys(TESTS).filter((k) => !TESTS[k](h, c, now));

/** The filters in use, in plain words, each with the change that removes it. */
export function inUse(c, money = String) {
  const out = [], put = (label, patch) => out.push({ label, patch }), D = DEFAULTS;
  const span = (a, b, f, unit = '') => (a && b ? `${f(a)} to ${f(b)}` : a ? `From ${f(a)}` : `Up to ${f(b)}`) + unit;
  if (c.q) put(`“${c.q}”`, { q: '' });
  for (const k of c.kinds) put(HOME_KINDS[k], { kinds: c.kinds.filter((x) => x !== k) });
  if (c.min || c.max) put(span(c.min, c.max, money), { min: null, max: null });
  if (c.minGaj || c.maxGaj) put(span(c.minGaj, c.maxGaj, String, ' gaj'), { minGaj: null, maxGaj: null });
  if (c.bhk.length) put(`${[...c.bhk].sort().map((b) => (b === 5 ? '5+' : b)).join(', ')} BHK`, { bhk: [] });
  for (const k of c.plan) put(`Plan: ${(USES[k]?.name || 'no plan data').toLowerCase()}`, { plan: c.plan.filter((x) => x !== k) });
  if (c.newRoad) put(`New road within ${c.newRoad} km`, { newRoad: 0 });
  for (const k of c.near) put(`${NEAR[k]} within ${c.nearKm} km`, { near: c.near.filter((x) => x !== k) });
  for (const k of c.appr) put(APPROVAL[k].name, { appr: c.appr.filter((x) => x !== k) });
  if (c.from) put(`From: ${FROM[c.from].toLowerCase()}`, { from: '' });
  if (c.student) put('Student area', { student: false });
  if (c.town) put(TOWNS[c.town].name, { town: '' });
  if (c.km) put(`Within ${c.km} km of Dehradun`, { km: 0 });
  if (c.loc.length < D.loc.length) put(c.loc.length === 1 ? LOC[c.loc[0]].short : `${c.loc.length} of ${D.loc.length} location types`, { loc: D.loc });
  for (const k of c.setting) put(`${SETTINGS[k].name}${c.said ? ', seller says so' : ''}`, { setting: c.setting.filter((x) => x !== k) });
  for (const k of c.avoid) put(`No ${CHECKS[k].name.toLowerCase()}`, { avoid: c.avoid.filter((x) => x !== k) });
  if (c.cases) put('No illegal plotting nearby', { cases: false });
  if (c.odd) put('No odd prices', { odd: false });
  if (c.by) put(`Seller: ${c.by}`, { by: '' });
  if (c.days) put(`Last ${c.days} days`, { days: 0 });
  if (D.src.some((s) => !c.src.includes(s)) || c.channelsOff.length) put('Some websites or channels off', { src: D.src, channelsOff: [] });
  return out;
}

/** Matching homes, plus for each choice how many homes it would show if ticked. */
export function search(items, c, hidden = new Set(), now = Date.now()) {
  const list = [], n = { kinds: {}, plan: {}, loc: {}, src: {}, setting: {}, avoid: {}, channel: {}, from: {}, appr: {} }, add = (o, k) => (o[k] = (o[k] || 0) + 1);
  for (const h of items) {
    if (hidden.has(h.id)) continue;
    const f = fails(h, c, now), only = (k) => !f.length || (f.length === 1 && f[0] === k);
    if (!f.length) list.push(h);
    if (f.every((k) => k === 'kinds')) add(n.kinds, h.kind);
    if (only('plan')) for (const u of h.uses) add(n.plan, u);
    if (only('loc')) add(n.loc, h.loc);
    if (only('from')) add(n.from, cameBy(h));
    if (only('appr')) for (const k of h.appr || []) add(n.appr, k);
    if (only('src')) for (const s of [h.src, ...Object.keys(h.also || {})]) add(n.src, s);
    if (only('setting')) for (const e of h.ev) if (e.said || !c.said) add(n.setting, e.k);
    if (only('avoid')) for (const p of h.prob) add(n.avoid, p);
    if (h.src === 'yt' && h.dealer && f.every((k) => k === 'channel')) add(n.channel, h.dealer);
  }
  return { list, n };
}

const last = (v) => v ?? 1e15, sure = Object.keys(LOC);
export const SORTS = {
  new: ['Newest first', (a, b) => (b.date || '').localeCompare(a.date || '')],
  rated: ['Highest score first', (a, b) => (b.hc?.score ?? -1) - (a.hc?.score ?? -1) || (b.hc?.raw ?? 0) - (a.hc?.raw ?? 0)],
  sure: ['Surest location first', (a, b) => sure.indexOf(a.loc) - sure.indexOf(b.loc) || (b.date || '').localeCompare(a.date || '')],
  price: ['Price, low to high', (a, b) => last(a.price) - last(b.price)],
  rate: ['Rate per gaj, low to high', (a, b) => last(a.rate) - last(b.rate)],
  size: ['Size, large to small', (a, b) => (gajOf(b) || 0) - (gajOf(a) || 0)],
};
/** Results in named groups: by where listed, by how sure the place is, or by area. */
export function grouped(list, by) {
  if (by === 'none') return [{ key: 'all', name: '', items: list }];
  const key = { src: (h) => h.src, loc: (h) => h.loc, area: (h) => h.area?.split(', ')[0] || 'Area not stated' }[by];
  const m = new Map();
  for (const h of list) (m.get(key(h)) || m.set(key(h), []).get(key(h))).push(h);
  const g = [...m].map(([k, items]) => ({ key: k, items, name: by === 'src' ? SOURCES[k].name : by === 'loc' ? LOC[k].name : k, under: by === 'src' ? GROUPS[SOURCES[k].group] : '' }));
  const order = by === 'src' ? Object.keys(SOURCES) : by === 'loc' ? sure : null;
  return g.sort((a, b) => (order ? order.indexOf(a.key) - order.indexOf(b.key) : b.items.length - a.items.length));
}

/** Known places become dots; the rest share one circle per area, as wide as the doubt. */
export function spots(list) {
  const dots = new Map(), areas = new Map();
  for (const h of list) {
    if (!h.lat) continue;
    const exact = h.loc === 'building' || h.loc === 'pin', m = exact ? dots : areas, k = `${h.lat},${h.lng}`;
    const s = m.get(k) || m.set(k, { key: k, lat: h.lat, lng: h.lng, r: h.wide || 700, loc: h.loc, name: h.loc === 'building' ? h.society : h.area?.split(', ')[0], ids: [] }).get(k);
    s.ids.push(h.id);
  }
  return { dots: [...dots.values()], areas: [...areas.values()] };
}
export function ring(lat, lng, r, n = 40) {
  const a = r / 110900, b = r / (111300 * Math.cos((lat * Math.PI) / 180));
  return Array.from({ length: n + 1 }, (_, i) => { const t = (2 * Math.PI * (i % n)) / n; return [+(lng + b * Math.sin(t)).toFixed(5), +(lat + a * Math.cos(t)).toFixed(5)]; });
}
/** A pasted link becomes a listing. Only http(s) links; the place comes from a map link, "lat, lng" or an area we know. */
/** A saved entry read back from a file: only known fields, right types and web links, or null. */
export function cleanFind(x) {
  const n = (v) => (Number.isFinite(+v) && +v > 0 ? +v : null), t = (v, len) => (typeof v === 'string' && v ? v.slice(0, len) : null), pin = x?.lat > 29.5 && x.lat < 31 && x.lng > 77.3 && x.lng < 79;
  if (!x || !/^u\d+$/.test(x.id) || !['plot', 'house', 'flat', 'floor', 'farm', 'commercial'].includes(x.kind)) return null;
  return { id: x.id, src: ['fb', 'ig', 'yt'].includes(x.src) ? x.src : 'my', mine: 1, kind: x.kind, deal: 'buy', price: n(x.price), calc: x.calc ? 1 : undefined, plot: n(x.plot), rate: n(x.rate), area: t(x.area, 80), note: t(x.note, 200), url: /^https?:\/\//i.test(x.url) ? x.url : null,
    by: ['owner', 'builder', 'agent'].includes(x.by) ? x.by : 'you', dealer: t(x.dealer, 60), phone: (t(x.phone, 20) || '').replace(/[^\d+ -]/g, '') || null, date: /^\d{4}-\d\d-\d\d$/.test(x.date) ? x.date : new Date().toISOString().slice(0, 10),
    ...(pin ? { loc: x.loc === 'pin' ? 'pin' : 'area', lat: +x.lat, lng: +x.lng, acc: n(x.acc), ...(x.wide ? { wide: 1 } : {}) } : { loc: 'none' }) };
}
export function ownFind(f, places, now = new Date()) {
  const raw = (f.url || '').trim(), bad = { error: 'The link should look like https://www.example.com/…' }; let u = null;
  if (raw) { try { u = new URL(/^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`); } catch { return bad; } if (!/^https?:$/.test(u.protocol)) return bad; }
  const host = u ? u.hostname.replace(/^www\./, '') : '', is = (d) => host === d || host.endsWith(`.${d}`);
  const src = is('facebook.com') || is('fb.watch') || is('fb.com') ? 'fb' : is('instagram.com') ? 'ig' : is('youtube.com') || is('youtu.be') ? 'yt' : 'my';
  const m = (f.at || '').match(/(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{2,3}\.\d{3,})/), p = m ? [+m[1], +m[2]] : null;
  if (p && !(p[0] > 29.5 && p[0] < 31 && p[1] > 77.3 && p[1] < 79)) return { error: 'That map point is not near Dehradun.' };
  const phone = (f.phone || '').replace(/[^\d+ -]/g, '').trim();
  if (f.phone && phone.replace(/\D/g, '').length < 7) return { error: 'The phone number looks too short.' };
  const plot = f.gaj ? +f.gaj * 9 : f.size ? +f.size * ({ sqft: 1, sqm: 10.7639 }[f.unit] || 9) : null, gaj = plot && plot / 9, land = ['plot', 'farm', 'commercial'].includes(f.kind);
  const calc = !f.lakh && +f.rate > 0 && gaj ? 1 : undefined, price = f.lakh ? Math.round(+f.lakh * 1e5) : calc ? Math.round(+f.rate * gaj) : null, a = places[f.area];
  return { home: { id: `u${now.getTime()}`, src, mine: 1, kind: f.kind, deal: 'buy', price, calc, plot: plot && Math.round(plot), rate: +f.rate > 0 ? +f.rate : price && gaj && land ? Math.round(price / gaj) : null, area: f.area || null, note: f.note || null, url: u?.href || null, by: f.who || 'you', dealer: f.name || null, phone: phone || null, date: now.toISOString().slice(0, 10),
    ...(p ? { loc: 'pin', lat: p[0], lng: p[1], acc: f.acc || null } : a ? { loc: 'area', ...a } : { loc: 'none' }) } };
}

// ---------- the shortlist ----------
const ramp = (v, from, to) => Math.max(0, Math.min(1, (v - from) / (to - from)));
const view = (k) => (h) => { const e = h.ev.find((x) => x.k === k); return e ? [e.said ? 1 : 0.6, e.said ? `${SETTINGS[k].name}: the seller says so` : `${SETTINGS[k].name} likely: ${e.why}`] : h.around ? [0, `No sign of ${k === 'hills' ? 'a hill view' : 'a river'}`] : null; };
/** Each priority gives [0 to 1, reason], or null when nobody can tell. */
export const PRIORITIES = {
  rating: { name: 'Overall rating', test: (h) => (h.hc?.score == null ? null : [ramp(h.hc.score, 3, 9), `Rated ${h.hc.score.toFixed(1)} of 10`]) },
  safe: { name: 'Safe, simple land', test: (h) => { if (!h.around) return null; const no = noHomes({ ...h, ap: null }), bad = [...(no ? [`plan shows ${no}`] : []), ...h.prob.map((k) => CHECKS[k].name.toLowerCase()), ...(h.cases ? ['illegal plotting cases nearby'] : [])]; return bad.length ? [bad.length > 1 ? 0 : 0.25, `Land: ${bad.join(', ')}`] : [h.around.home == null ? 0.8 : 1, h.around.home == null ? 'No land problem found nearby, but no plan data' : 'No land problem found nearby']; } },
  known: { name: 'Exact place known', test: (h) => [{ building: 1, pin: 0.8, named: 0.6, area: h.wide ? 0 : 0.2, none: 0 }[h.loc], { building: 'Society on the map', pin: 'Has the seller’s own pin', named: 'Society named', area: 'Only the area is known', none: 'No location' }[h.loc]] },
  price: { name: 'Fair price', test: (h) => { if (!h.rate || !h.usual || h.kind !== 'plot') return null; const r = h.rate / h.usual, pc = Math.round(Math.abs(1 - r) * 100); return r < 0.5 ? [0, `${pc}% under the usual rate, too low to trust`] : [r <= 0.9 ? 1 : r <= 1.05 ? 0.7 : r <= 1.25 ? 0.3 : 0, pc <= 5 ? 'About the usual rate here' : `${pc}% ${r < 1 ? 'under' : 'over'} the usual rate here`]; } },
  hills: { name: 'Hill view', test: view('hills') },
  river: { name: 'River nearby', test: view('river') },
  city: { name: 'Close to the city', test: (h) => (h.km == null ? null : [1 - ramp(h.km, 4, 20), `${h.km} km from the centre`]) },
  away: { name: 'Away from the city', test: (h) => (h.km == null ? null : [ramp(h.km, 7, 16), `${h.km} km from the centre`]) },
  cool: { name: 'Higher and cooler', test: (h) => (h.around ? [ramp(h.around.elev, 650, 1000), `${h.around.elev.toLocaleString('en-IN')} m high`] : null) },
  daily: { name: 'Daily needs nearby', test: (h) => { if (!h.life) return null; const d = (k) => h.life.near[k]?.[0] ?? 1e9; return [(1 - ramp(d('market'), 700, 5000) + 1 - ramp(d('hospital'), 1000, 6000) + 1 - ramp(d('school'), 700, 4000)) / 3, `Market ${d('market') < 1e9 ? `${(d('market') / 1000).toFixed(1)} km` : 'not on the map'}, hospital ${(d('hospital') / 1000).toFixed(1)} km, school ${(d('school') / 1000).toFixed(1)} km`]; } },
  rent: { name: 'Rent for the price', test: (h) => (h.rent ? [ramp(h.rent.pct, 1.5, 4), `Similar homes rent for ${h.rent.pct}% of the price a year`] : null) },
  student: { name: 'Student area', test: (h) => (h.life ? [Math.min(1, h.life.student / 8), isStudentArea(h.life) ? 'In a student area' : 'Not a student area'] : null) },
  newRoad: { name: 'New road nearby', test: (h) => { const n = h.around?.near; if (!n) return null; const b = 1 - ramp(n.building, 500, 4000), p = 0.6 * (1 - ramp(n.planned, 500, 4000)); return b >= p ? [b, `Road being built ${(n.building / 1000).toFixed(1)} km away`] : [p, `Road waiting or disputed ${(n.planned / 1000).toFixed(1)} km away`]; } },
  owner: { name: 'Direct from owner', test: (h) => (h.by ? [h.by === 'owner' ? 1 : 0, h.by === 'owner' ? 'Owner is selling' : `Seller is ${h.by === 'agent' || h.by === 'you' ? `${h.by === 'agent' ? 'an agent' : 'not recorded'}` : `a ${h.by}`}`] : null) },
  fresh: { name: 'Posted recently', test: (h, now) => { if (!h.date) return null; const d = Math.max(0, Math.round((now - new Date(h.date)) / 864e5)); return [1 - ramp(d, 15, 60), d < 2 ? 'Posted in the last two days' : `Posted ${d} days ago`]; } },
};
export const PREFS = { weight: { rating: 2, safe: 2, known: 2, price: 1, fresh: 1 }, size: 20 };   // 1 = some, 2 = a lot
const UNKNOWN = 0.3;   // not knowing is worse than an average answer, better than a bad one

/** The best homes for these priorities, best first, each with its reasons. No more than three from one area, two from one society. */
export function shortlist(list, prefs, now = Date.now()) {
  const asked = Object.entries(prefs.weight).filter(([k, w]) => w > 0 && PRIORITIES[k]), out = [];
  for (const h of list) {
    if (h.loc === 'none' || h.odd || (!h.price && !h.rate)) continue;
    let sum = 0, of = 0; const good = [], bad = [], unknown = [];
    for (const [k, w] of asked) {
      const r = PRIORITIES[k].test(h, now), v = r ? r[0] : UNKNOWN;
      sum += v * w; of += w;
      if (!r) unknown.push(PRIORITIES[k].name); else (v >= 0.5 ? good : bad).push(r[1]);
    }
    out.push({ h, score: Math.round((100 * sum) / (of || 1)), good, bad, unknown });
  }
  out.sort((a, b) => b.score - a.score || a.h.ask.length - b.h.ask.length || (b.h.date || '').localeCompare(a.h.date || ''));
  const per = new Map(), pick = [];
  for (const x of out) {
    const a = x.h.area?.split(', ')[0] || '', n = per.get(a) || 0;
    const s = x.h.society && `@${x.h.society.toLowerCase()}`, m = per.get(s) || 0;
    if (n >= 3 || (s && m >= 2)) continue;
    per.set(a, n + 1); if (s) per.set(s, m + 1);
    pick.push(x);
    if (pick.length >= prefs.size) break;
  }
  return { pick, fit: out.length };
}

/** Suggestions for the search box. index: [{ t: text, k: kind, n }]. Whole starts first, then word starts, then the rest; more adverts first. */
export function suggest(index, q, max = 9) {
  const t = q.trim().toLowerCase(); if (t.length < 2) return [];
  const rank = (x) => { const v = x.t.toLowerCase(); return v.startsWith(t) ? 0 : v.includes(` ${t}`) ? 1 : t.length > 2 && v.includes(t) ? 2 : 9; };
  return index.map((x) => [rank(x), x]).filter(([k]) => k < 9).sort((a, b) => a[0] - b[0] || (b[1].n || 0) - (a[1].n || 0)).slice(0, max).map(([, x]) => x);
}
