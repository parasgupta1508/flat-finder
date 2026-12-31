// Ratings side by side, each out of 10 with its reasons, the red flags of an advert, distances by road and the usual rates of a locality. No page access here.
import { quality } from './life.js';
import { far, kmApart } from './plan.js';
import { GAJ } from '../homes.js';

const clamp = (v, a = 0, b = 10) => Math.max(a, Math.min(b, v)), ramp = (v, a, b) => clamp((v - a) / (b - a), 0, 1), close = (v, a, b) => 1 - ramp(v ?? 1e9, a, b), one = (v) => Math.round(v * 10) / 10;
const n0 = (v) => Math.round(v).toLocaleString('en-IN');

export const PARTS = {
  approval: { name: 'Government approval', short: 'Approval' }, safe: { name: 'Safe land', short: 'Safe land' }, connect: { name: 'Connectivity', short: 'Connected' }, growth: { name: 'Growth chances', short: 'Growth' },
  living: { name: 'Quality of living', short: 'Living' }, hills: { name: 'Hills view', short: 'Hills' }, price: { name: 'Fair price', short: 'Price' }, rent: { name: 'Rent return', short: 'Rent' },
};
/** Who the overall number is for. The ratings themselves stay the same, only how much each counts. The weights are our own choice. */
export const BUYERS = {
  all: { name: 'Everyone', why: 'Papers count most, the rest about equally.', w: { approval: 2, safe: 1.5, connect: 1.5, living: 1.5, growth: 1, hills: 0.5, price: 1 } },
  family: { name: 'Family with kids', why: 'Quality of living, safe land and papers count most. Schools count double.', w: { approval: 2, safe: 2, connect: 1.5, living: 3, growth: 0.5, hills: 0.5, price: 1 } },
  couple: { name: 'Couple or retired', why: 'Hospital, quiet, safe land and papers count most. Schools do not count.', w: { approval: 2, safe: 2, connect: 1, living: 2.5, growth: 0.25, hills: 1, price: 1 } },
  invest: { name: 'Investor', why: 'Papers, growth and price count most. Living and views do not count.', w: { approval: 3, safe: 1.5, connect: 1.5, living: 0, growth: 3, hills: 0, price: 2, rent: 0.5 } },
  rent: { name: 'Rent it out', why: 'Rent against price, living and connectivity count most.', w: { approval: 1.5, safe: 1, connect: 2, living: 2, growth: 0.5, hills: 0.25, price: 1, rent: 2.5 } },
  weekend: { name: 'Weekend home', why: 'Hills view, safe land and papers count most.', w: { approval: 2, safe: 2, connect: 0.5, living: 0.5, growth: 0.25, hills: 3, price: 1 } },
};
export const gradeOf = (s) => (s >= 8 ? 'Very good' : s >= 6.5 ? 'Good' : s >= 5 ? 'Fair' : s >= 3.5 ? 'Weak' : 'Poor');
export const gradeColor = (s) => (s >= 6.5 ? '#1b7a4b' : s >= 5 ? '#9a6a00' : '#9b1c3c');

const STEP = { building: 1, waiting: 0.5, planned: 0.25, disputed: 0.1 }, STAGE = { building: 'being built', waiting: 'approved, not started', planned: 'only planned', disputed: 'disputed' };
const CHEAP = -45;   // percent below the usual rate: more a warning than a bargain
const NOT_HOMES = { farm: 'farm land or green belt', open: 'open land', public: 'land for public use', work: 'industry' };
const topUse = (use) => (use ? Object.entries(use).sort((a, b) => b[1] - a[1])[0]?.[0] : null);

/**
 * x: { kind, deal, spot, here, use: { home: 81, … }, low, green, steep, hills, over, elev, river, near, onRiver, life, cases, official, flag, claim, gap, gapFrom, rent, upcoming, reach, said, vague, south }.
 * reach: { km: { clock: 5.7, … }, line }. A side nobody can judge has score null and says why.
 */
export function rate(x, buyer = 'all') {
  const parts = [], put = (key, score, facts) => parts.push({ key, name: PARTS[key].name, score: score == null ? null : one(clamp(score)), facts: facts.filter(Boolean) });
  const top = x.here || topUse(x.use), homes = x.here ? (x.here === 'home' ? 100 : 0) : x.use?.home, bad = homes != null && homes < 50 && NOT_HOMES[top], rented = x.deal === 'rent';

  // papers: nothing found is a low mark, never a skipped one
  const plan = bad ? `land plan mostly shows ${bad}` : homes >= 60 ? 'land plan allows homes' : top ? 'land plan is mixed here' : 'no land plan we can read here';
  if (x.official) put('approval', (x.flag ? 7 : 9.5) - (bad ? 1 : 0), ['a colony of this name is on the official RERA or MDDA list', x.flag && 'RERA still asks it for documents', plan]);
  else put('approval', Math.max(0.5, (x.claim ? 5.5 : x.spot ? 5 : ['plot', 'farm'].includes(x.kind) ? 3 : 3.5) + (homes >= 60 ? 1 : bad ? -1.5 : 0) - 0.7 * Math.min(3, x.cases || 0)),
    [x.claim ? 'only the seller says it is approved' : x.spot ? 'no approved colony known here' : 'not found on the RERA or MDDA lists', plan, x.cases && `${x.cases} illegal plotting case${x.cases > 1 ? 's' : ''} within 1.2 km`]);

  if (x.onRiver) put('safe', 0, [x.onRiver.toLowerCase()]);
  else if (x.low == null) put('safe', null, ['no height or flood data here']);
  else put('safe', (100 - 1.6 * x.low - 1.6 * (x.green || 0) - 1.2 * Math.max(0, (x.steep || 0) - 5)) / 10, [x.low > 0 ? `${Math.round(x.low)}% low ground by a river` : 'no low ground by a river', x.green > 0 && `${Math.round(x.green)}% forest, park or military land`, x.steep > 5 && `${Math.round(x.steep)}% steep`, x.river != null && `river ${far(x.river)}`]);

  const r = x.reach?.km, k = x.reach?.line ? 1.35 : 1, mid = r && Math.min(...['clock', 'rishikesh', 'haridwar', 'roorkee', 'mussoorie'].map((p) => r[p] ?? 1e9)) * k, stop = r && Math.min(r.isbt ?? 1e9, r.rail ?? 1e9, r.rishikesh ?? 1e9, r.haridwar ?? 1e9, r.roorkee ?? 1e9) * k;
  if (!r) put('connect', null, ['the exact place is not known']);
  else {
    const q = [[0.35, close(mid, 3, 25)], [0.2, close(stop, 3, 25)], [0.15, close(r.airport * k, 8, 50)]], jam = x.life?.jam?.[0];
    if (x.near?.road != null) q.push([0.3, close(x.near.road, 200, 2500)]);
    const w = q.reduce((s, [a]) => s + a, 0);
    put('connect', (10 * q.reduce((s, [a, b]) => s + a * b, 0)) / w - (jam < 400 ? 1 : 0), [x.near?.road != null && `main road ${far(x.near.road)}`, `town centre ${one(mid)} km`, `bus or train station ${one(stop)} km`, `airport ${one(r.airport * k)} km`, jam < 400 && `traffic jams at ${x.life.jam[1]}`]);
  }

  if (!x.upcoming || x.south || mid == null) put('growth', null, [x.south ? 'we have no project news for this side' : 'the exact place is not known']);
  else {
    const s = x.upcoming.reduce((t, p) => t + (STEP[p.status] || 0) * (1 - p.km / 6), 0), papers = parts[0].score < 3 && !rented;
    const v = 2.5 + 4.5 * (1 - Math.exp(-s)) + 2 * close(mid, 4, 22) + (homes >= 60 || top === 'shop' ? 1 : 0);
    put('growth', papers ? Math.min(v, 4.5) : v, [...x.upcoming.slice(0, 3).map((p) => `${p.name}, ${STAGE[p.status]}, ${far(p.km * 1000)}`), !x.upcoming.length && 'no public project known within 3 km', papers && 'weak papers make a later sale hard']);
  }

  if (!x.life || x.south) put('living', null, [x.south ? 'we have no map of schools, shops and hospitals for this side' : 'the exact place is not known']);
  else {
    const q = Object.fromEntries(quality(x.life, x, x.km).map((p) => [p.name, p])), w = { 'Daily needs': 1, Health: buyer === 'couple' ? 2 : 1, Study: buyer === 'family' ? 2 : buyer === 'couple' ? 0 : 1, 'Calm and safe': 1 }, keys = Object.keys(w), near = (p, t) => x.life.near[p] && `${t} ${far(x.life.near[p][0])}`;
    put('living', keys.reduce((s, p) => s + w[p] * q[p].score, 0) / keys.reduce((s, p) => s + w[p], 0) / 10, [near('market', 'market'), near('school', 'school'), near('hospital', 'hospital'), x.life.food ? `${x.life.food} places to eat near` : 'no place to eat on the map near', x.near?.power <= 300 && `high-voltage line ${far(x.near.power)}`, Math.min(x.near?.waste ?? 1e9, x.near?.industry ?? 1e9) <= 500 && 'dump, quarry or industry within 500 m', x.life.rail <= 200 && `railway line ${far(x.life.rail)}`]);
  }

  if (x.hills == null) put('hills', x.said ? 6 : null, [x.said ? 'only the seller says so' : 'no height data here']);
  else put('hills', Math.max(x.elev >= 1200 ? 8.5 : 0, 7.5 * ramp(x.hills, 2, 12) + 2.5 * ramp(x.over ?? 0, 10, 80)) + (x.said ? 1.5 : 0), [x.elev >= 1200 ? `in the hills, ${n0(x.elev)} m high` : `hills rise ${Math.round(x.hills)}° above the horizon`, x.over >= 40 && x.elev < 1200 && `${n0(x.over)} m above the low land`, x.said && 'the seller says so', 'buildings near can block it']);

  if (x.gap == null) put('price', null, ['too few similar adverts to compare']);
  else { const a = Math.abs(x.gap); put('price', x.gap < CHEAP ? 3 : Math.max(0.5, 10 - 0.16 * Math.max(0, x.gap + 15)), [`${a < 3 ? 'about the usual rate' : `${a}% ${x.gap > 0 ? 'above' : 'below'} the usual rate`}${x.gapFrom ? `, from ${x.gapFrom} adverts` : ''}`, x.gap < CHEAP && 'so cheap that you should ask why']); }

  if (x.rent) put('rent', 3 + 2.8 * (x.rent.pct - 2), [`about ${x.rent.pct}% of the price a year, from ${x.rent.n} homes near`]);

  const w = { ...BUYERS[buyer].w, ...(rented ? { approval: 0.25, growth: 0 } : {}) }, got = parts.filter((p) => p.score != null && w[p.key]), of = parts.filter((p) => w[p.key]).length;
  if (got.length < 4) return { score: null, raw: 0, grade: 'Too little is known', parts, known: got.length, of };
  const mean = got.reduce((s, p) => s + w[p.key] * p.score, 0) / got.reduce((s, p) => s + w[p.key], 0);
  // good shops cannot make up for weak papers or a river bed: the weaker of the two pulls the total down
  const weak = got.filter((p) => p.key === 'safe' || (p.key === 'approval' && !rented)).sort((a, b) => a.score - b.score)[0];
  let raw = weak ? 0.65 * mean + 0.35 * Math.min(mean, weak.score) : mean;
  if (x.onRiver) raw = Math.min(raw, 3);
  return { score: one(raw), raw, grade: gradeOf(one(raw)), parts, known: got.length, of, pulled: weak && weak.score < mean - 1.5 ? weak.name : '' };
}

/**
 * What to be careful about, worst first. lvl 2: a warning. lvl 1: ask about it. Each says what we saw, never more than that:
 * a name missing on a list is not proof that a colony is illegal.
 */
export function redFlags(h, { projects = [], gap = null, today = '' } = {}) {
  const out = [], add = (lvl, t, why) => out.push({ lvl, t, why }), g = h.around, buy = h.deal === 'buy', land = ['plot', 'farm', 'house'].includes(h.kind), top = topUse(g?.use);
  if (buy && !h.ap?.length) add(h.appr?.length || !['plot', 'farm'].includes(h.kind) ? 1 : 2, h.appr?.length ? 'Approval: seller’s word only' : 'No MDDA/RERA found', h.appr?.length ? 'The seller says it is approved. We found no colony of this name on the official lists.' : 'We found no colony of this name on the MDDA or RERA lists. That is not proof that it is illegal. Ask for the approval number.');
  if (buy && h.ap?.some((r) => r.flag)) add(2, 'RERA wants documents', 'RERA still asks this project for documents.');
  if (buy && h.cases && !h.ap?.length) add(land ? 2 : 1, `${h.cases} illegal plotting case${h.cases > 1 ? 's' : ''} near`, `MDDA has ${h.cases} illegal plotting case${h.cases > 1 ? 's' : ''} within 1.2 km. It may not be this property. Check MDDA’s list.`);
  if (buy && land && h.kind !== 'farm' && NOT_HOMES[top] && g.use.home < 50) add(h.ap?.length ? 1 : 2, `${{ farm: 'Farm land', open: 'Open land', public: 'Public land', work: 'Industry' }[top]} in plan`, `The land plan mostly shows ${NOT_HOMES[top]} around it. ${h.ap?.length ? 'A colony of this name is on an official list, so ask for its land-use change order.' : 'Homes may not be allowed.'}`);
  for (const p of projects.filter((q) => q.status === 'disputed' && q.km <= 1.5)) add(1, 'Disputed project near', `${p.name} is disputed or stopped, ${far(p.km * 1000)} away. Land may be taken or frozen.`);
  if (/power of attorney/i.test(h.own || '')) add(2, 'Power of attorney', 'Sold on a power of attorney, not by a normal sale deed. Ask a lawyer first.');
  if (buy && /leasehold/i.test(h.own || '')) add(1, 'Leasehold', 'The land is on lease. Ask how many years are left and who owns it.');
  if (g?.low > 15) add(g.low > 25 ? 2 : 1, 'Low land by river', `${Math.round(g.low)}% of the land around is low ground by a river.`);
  if (g?.green > 15) add(1, 'Forest or army land near', `${Math.round(g.green)}% of the land around is forest, park, military or airport land.`);
  if (g?.steep > 30) add(1, 'Steep', `${Math.round(g.steep)}% of the land around is steep.`);
  if (h.odd) add(2, 'Price or size looks wrong', 'The price or size looks like a typing mistake.');
  else if (gap != null && gap < CHEAP) add(2, 'Too cheap', `${-gap}% below the usual rate. Ask why.`);
  else if (gap != null && gap > 60) add(1, 'Costly', `${gap}% above the usual rate here.`);
  if (h.bulk) add(1, 'Same rate, many plots', `${h.bulk} plots here are advertised at this same rate, probably by one dealer.`);
  if (h.date && today && (new Date(today) - new Date(h.date)) / 864e5 > 180) add(1, 'Old advert', 'Posted more than six months ago. It may be sold.');
  return out.sort((a, b) => b.lvl - a.lvl);
}

/** Km by road to each known place. A point nobody measured (one you added) gets straight lines, and says so. */
export function reachOf(reach, lat, lng) {
  if (!reach || !lat) return null;
  const at = reach.at[`${lat},${lng}`], km = {};
  reach.places.forEach(([k, , a, b], i) => { km[k] = at ? at[i] : one(kmApart(lat, lng, a, b)); });
  return { km, line: !at };
}

/** The asking rate people compare: a gaj for land, a square foot for what is built. */
export function unitRate(h) {
  if (['plot', 'farm'].includes(h.kind) || (h.kind === 'commercial' && !h.built)) return h.rate ? { v: h.rate, unit: 'gaj' } : null;
  if (h.deal !== 'buy' || !h.price) return null;
  if (h.built) { const v = h.price / h.built; return v >= 500 && v <= 100000 ? { v: Math.round(v), unit: 'sq ft' } : null; }
  return h.plot ? { v: Math.round(h.price / (h.plot / GAJ)), unit: 'gaj of land' } : null;
}
const GROUP = { plot: 'Plots', flat: 'Flats', floor: 'Builder floors', house: 'Houses' };
/** Usual asking rates in a set of adverts, by type. The same offer posted twice counts once. */
export function typical(items) {
  const by = {}, seen = new Set();
  for (const h of items) {
    if (!GROUP[h.kind] || h.odd) continue;
    let key, v, unit;
    if (h.deal === 'rent') { if (!h.bhk || !h.price) continue; key = `rent${h.bhk}`; v = h.price; unit = 'a month'; }
    else { const u = unitRate(h); if (!u || u.unit !== (h.kind === 'plot' ? 'gaj' : 'sq ft')) continue; key = h.kind; v = u.v; unit = `a ${u.unit}`; }
    const same = `${key}|${h.price || h.rate}|${h.built || h.plot || ''}|${h.dealer || h.by || ''}`; if (seen.has(same)) continue; seen.add(same);
    (by[key] ||= { unit, v: [] }).v.push(v);
  }
  const at = (l, f) => l[Math.min(l.length - 1, Math.floor(l.length * f))], order = Object.keys(GROUP);
  return Object.entries(by).filter(([, b]) => b.v.length >= 3).map(([key, b]) => { const l = b.v.sort((p, q) => p - q); return { key, name: GROUP[key] || `${key.slice(4)} BHK on rent`, unit: b.unit, n: l.length, mid: at(l, 0.5), lo: at(l, 0.25), hi: at(l, 0.75) }; })
    .sort((a, b) => (order.indexOf(a.key) + 9) % 9 - (order.indexOf(b.key) + 9) % 9 || a.key.localeCompare(b.key));
}
const townPart = (h) => (h.area ? h.area.split(', ')[0] : '');
/**
 * Usual rates for one advert: its own locality, or all adverts within 2 km when the locality has too few or is a road many km long.
 * gap: how far its own rate is from the usual one, in percent. No gap when fewer than 6 offers, or when their rates lie too far apart to judge by.
 */
export function ratesBook(items, wide = []) {
  const long = new Set(wide), byName = new Map(), local = new Map(), round = new Map(), pts = items.filter((h) => h.lat && !h.wide);
  for (const h of items) { const a = townPart(h); if (a) (byName.get(a) || byName.set(a, []).get(a)).push(h); }
  const inPlace = (a) => local.get(a) || local.set(a, typical(byName.get(a) || [])).get(a);
  const within = (h) => { const k = `${h.lat},${h.lng}`; if (!round.has(k)) round.set(k, typical(pts.filter((o) => Math.abs(o.lat - h.lat) < 0.019 && Math.abs(o.lng - h.lng) < 0.022 && kmApart(o.lat, o.lng, h.lat, h.lng) <= 2))); return round.get(k); };
  return (h) => {
    const a = townPart(h), mine = a ? inPlace(a) : [], isLong = long.has(a), exact = h.lat && !h.wide && !(isLong && (h.loc === 'area' || h.loc === 'named')), key = h.deal === 'rent' ? `rent${h.bhk}` : h.kind;
    const enough = (l) => l.find((r) => r.key === key && r.n >= 6), near = exact && (isLong || !enough(mine)) ? within(h) : null, use = near && (isLong || enough(near) || near.length > mine.length) ? near : mine;
    const row = use === mine && isLong ? null : enough(use), u = h.deal === 'rent' ? h.price && { v: h.price, unit: 'month' } : unitRate(h);
    const fits = row && u && !h.odd && (row.unit === `a ${u.unit}`) && row.hi <= row.lo * 2.5;
    return { label: use === near ? 'within 2 km' : `in ${a}`, long: use === mine && isLong, rows: use, key, gap: fits ? Math.round((u.v / row.mid - 1) * 100) : null, from: fits ? row.n : 0 };
  };
}
