// A health check of one place: ten checks, a score out of 10, and plain pros and cons. Our own estimate from map data, not a valuation.
import { quality } from './life.js';
import { far } from './plan.js';

const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
const BASE = { 'Allowed use': 2, 'Safe ground': 2, 'Calm and safe': 1.5, 'Getting around': 1.5, 'Daily needs': 1.5, Papers: 1.25, Health: 0.75, Study: 0.75, 'Nature and views': 0.75, Price: 1 };
/** Who the score is for. A check at 0 is left out completely: no points, no good or bad point. The weights are our own choice. */
export const BUYERS = {
  all: { name: 'Everyone', why: 'A balanced score, not for one kind of buyer.', w: BASE },
  family: { name: 'Family with kids', why: 'Schools, safe ground, quiet and daily needs count most.', w: { ...BASE, Study: 2, Health: 1.25, 'Nature and views': 0.5, Price: 0.75 } },
  couple: { name: 'Couple or retired', why: 'Hospital, quiet and daily needs count most. Schools do not count.', w: { ...BASE, Health: 2, 'Calm and safe': 2, 'Daily needs': 1.75, 'Nature and views': 1.25, Study: 0, Price: 0.75 } },
  invest: { name: 'Investor', why: 'Papers, allowed use, price and projects nearby count most. Schools, hospitals and views do not count.', w: { 'Allowed use': 2.5, Papers: 2.5, Price: 2, 'Growth nearby': 2, 'Getting around': 1.5, 'Safe ground': 1.5, 'Daily needs': 0.5, 'Calm and safe': 0.5 } },
  rent: { name: 'Rent it out', why: 'Rent against price, tenants and daily needs count most.', w: { 'Rent return': 2.5, 'Tenant demand': 1.5, 'Daily needs': 1.5, 'Getting around': 1.5, 'Allowed use': 1, 'Safe ground': 1, Papers: 1, Price: 1, Health: 0.5, 'Calm and safe': 0.5 } },
  weekend: { name: 'Weekend home', why: 'Views, quiet and safe ground count most. Schools and markets do not count.', w: { 'Nature and views': 2.5, 'Calm and safe': 2, 'Safe ground': 2, 'Allowed use': 1.5, Papers: 1.25, Price: 0.75, Health: 0.5, 'Getting around': 0.5 } },
};
const STEP = { building: 1, waiting: 0.5, planned: 0.25, disputed: 0.1 };
const USE = { home: [100, 'The land plan allows homes'], shop: [75, 'The land plan shows shops and offices'], work: [35, 'The land plan shows industry, not homes'], public: [20, 'The land plan keeps this for public use, not homes'], farm: [20, 'The land plan shows farm land or green belt: no colony without a land-use change'], open: [5, 'The land plan shows open land: no building'] };
const WORD = { work: 'industry', public: 'public use', farm: 'farm land', open: 'open land' };
const GOOD = { 'Calm and safe': 'Quiet: no jam spot, railway, dump, industry or high-voltage line near', 'Getting around': 'Easy to reach', 'Daily needs': 'Daily needs are close', Health: 'Hospital and clinic are close', Study: 'Schools and colleges are close', 'Nature and views': 'Good nature and views' };
const BAD = { 'Calm and safe': 'Something noisy or unpleasant is near', 'Getting around': 'Hard to reach', 'Daily needs': 'Daily needs are far', Health: 'Hospital or clinic is far', Study: 'Schools and colleges are far', 'Nature and views': 'Few hills, river or parks near' };
export const gradeOf = (s) => (s >= 8 ? 'Very good' : s >= 6.5 ? 'Good' : s >= 5 ? 'Fair' : s >= 3.5 ? 'Weak' : 'Serious problems');
export const gradeColor = (s) => (s >= 6.5 ? '#1b7a4b' : s >= 5 ? '#9a6a00' : '#9b1c3c');

/**
 * x: { here: the plan's use at the spot, use: { home: % } around it, low, green, steep (% of land), hills, river, near: { road, power, ... }, onRiver, life, km, cases,
 *      rent: { pct, month }, upcoming: [{ name, status, km }], official: on a government list, claim: only the seller says so, gap: % above (+) or below (-) the usual rate, upcoming: [{ name, status, km }] }
 */
export function health(x, buyer = 'all') {
  const W = (BUYERS[buyer] || BUYERS.all).w, kids = buyer === 'family';
  const parts = [], pros = [], cons = [], unknown = []; let cap = 10;
  const put = (name, score, facts) => W[name] && parts.push({ name, score: score == null ? null : clamp(score), facts: facts.filter(Boolean) });
  const main = x.here || Object.entries(x.use || {}).sort((a, b) => b[1] - a[1]).find(([, v]) => v >= 50)?.[0];
  if (x.official) { put('Allowed use', 90, ['on an official approved list', main && main !== 'home' && `the plan itself shows ${main === 'farm' ? 'farm land' : main}: ask for the land-use change order`]); }
  else if (x.here && USE[x.here][0] < 50 && (x.use?.home || 0) + (x.use?.shop || 0) >= 55) {   // the sheets sit 60 to 140 m off in places, so one odd pixel is a question, not a verdict
    put('Allowed use', 60, [`this exact spot shows ${WORD[x.here]}, but ${Math.round((x.use.home || 0) + (x.use.shop || 0))}% of the land around allows homes or shops`]);
    cons.push(`The plan shows ${WORD[x.here]} at this exact spot, though most land around allows homes. Plan edges can be 60 to 140 m off: ask MDDA for the land use of the plot`); cap = Math.min(cap, 7);
  } else if (main) { put('Allowed use', USE[main][0], [USE[main][1].toLowerCase()]); (USE[main][0] >= 70 ? pros : cons).push(USE[main][1]); if (USE[main][0] <= 20) cap = Math.min(cap, 5); else if (USE[main][0] < 50) cap = Math.min(cap, 6); }
  else { put('Allowed use', null, ['no plan we can read here']); unknown.push('what the land plan allows'); }

  if (x.low == null) { put('Safe ground', null, ['not measured here']); unknown.push('flood, forest and slope'); }
  else {
    put('Safe ground', x.onRiver ? 0 : 100 - 1.6 * x.low - 1.6 * x.green - 1.2 * Math.max(0, x.steep - 5), [`${Math.round(x.low)}% low ground by a river`, `${Math.round(x.green)}% forest, park or military`, `${Math.round(x.steep)}% steep`]);
    if (x.onRiver) { cons.push(x.onRiver); cap = Math.min(cap, 3); }
    if (x.low > 25) cap = Math.min(cap, 6);
    if (x.low > 15) cons.push(`Flood risk: ${Math.round(x.low)}% of the land around is low ground by a river`);
    if (x.green > 15) cons.push(`${Math.round(x.green)}% of the land around is forest, park or military`);
    if (x.steep > 30) cons.push(`${Math.round(x.steep)}% of the land around is steep: building costs more`);
    if (!x.onRiver && x.low <= 5 && x.green <= 5 && x.steep <= 10) pros.push('Ground looks safe: no river bank, forest or steep slope');
  }
  if (x.life) for (const q of quality(x.life, x, x.km).filter((q) => W[q.name]).sort((a, b) => W[b.name] - W[a.name])) {
    const school = x.life.near.school?.[0], own = kids && q.name === 'Study';
    if (own) { q.score = clamp(school == null ? 0 : (100 * (4000 - school)) / 3300); q.facts = [school == null ? 'no school mapped near' : `school ${far(school)}`]; }   // for children the school counts, not the college
    parts.push(q); const f = q.facts.slice(0, 3).join(', ');
    if (q.score >= 70) pros.push(`${own ? 'A school is close' : GOOD[q.name]}${f && q.name !== 'Calm and safe' ? ` (${f})` : ''}`);
    if (q.score < 40) cons.push(`${own ? 'Schools are far for children' : BAD[q.name]}${f ? ` (${f})` : ''}`);
  } else unknown.push('shops, schools and hospitals');
  if (W['Tenant demand']) {
    const n = x.life?.student; put('Tenant demand', n == null ? null : 30 + 7 * n, [n == null ? 'not measured here' : `${n} points for colleges, institutes and hostels around`]);
    if (n >= 5) pros.push('Student area: more people look for rooms and flats'); else if (n != null && n < 1) cons.push('No college, institute or hostel near: fewer student tenants');
  }
  if (W['Rent return']) {
    const y = x.rent; put('Rent return', y ? 30 + 28 * (y.pct - 2) : null, [y ? `about ${y.pct}% of the price a year, from ${y.n} similar homes to rent` : 'too few similar homes to rent, or not a home']);
    if (!y) unknown.push('what it could rent for'); else (y.pct >= 3 ? pros : y.pct < 2.2 ? cons : unknown).push(`Rent could bring about ${y.pct}% of the price a year, before costs`);
  }
  if (W['Growth nearby']) {
    const u = x.upcoming, sum = (u || []).reduce((t, p) => t + (STEP[p.status] || 0) * (1 - p.km / 6), 0);
    put('Growth nearby', u ? 35 + 45 * sum : null, [u ? (u.length ? `${u.length} project${u.length > 1 ? 's' : ''} within 3 km, ${u.filter((p) => p.status === 'building').length} being built` : 'no project we know within 3 km') : 'project news not loaded']);
    if (u && !u.length) cons.push('No upcoming road, mall or other project we know within 3 km');
  }
  if (x.near?.power <= 300) cons.push(`High-voltage line ${far(x.near.power)} away: ask PTCUL for the clear width`);

  const k = x.cases || 0;
  if (x.official || x.claim || k) put('Papers', (x.official ? 95 : x.claim ? 55 : 50) - 12 * Math.min(3, k), [x.official && 'on a government list', !x.official && x.claim && 'the seller claims approval, not checked', k && `${k} illegal plotting case${k > 1 ? 's' : ''} within 1.2 km`]);
  else { put('Papers', null, ['nothing found for or against']); unknown.push('approval papers'); }
  if (!x.official) cap = Math.min(cap, W.Papers >= 2 ? 7.5 : 8.5);   // no top score while the papers are not proven
  if (x.vague) { cap = Math.min(cap, 8); unknown.push('the exact place: this is the score of the area'); }
  if (x.official) pros.push('On an official MDDA or RERA list');
  if (k) { cons.push(`${k} illegal plotting case${k > 1 ? 's' : ''} within 1.2 km: check the exact plot in MDDA’s list`); if (k >= 3 && !x.official) cap = Math.min(cap, 6.5); }

  if (x.gap != null) {
    put('Price', x.gap < -40 ? 45 : 100 - 1.6 * Math.max(0, x.gap + 15), [`${Math.abs(x.gap)}% ${x.gap < 0 ? 'below' : 'above'} the usual asking rate`]);
    if (x.gap < -40) cons.push(`Asking rate is ${-x.gap}% below usual: ask why`); else if (x.gap <= -10) pros.push(`Asking rate is ${-x.gap}% below usual`); else if (x.gap >= 25) cons.push(`Asking rate is ${x.gap}% above usual`);
  }
  for (const u of (x.upcoming || []).filter((u) => u.km <= 2).slice(0, 3)) if (u.status === 'building') pros.push(`Being built ${u.km < 0.3 ? 'here' : `${u.km.toFixed(1)} km away`}: ${u.name}`); else if (['waiting', 'disputed', 'planned'].includes(u.status)) unknown.push(`${u.name} (${u.status === 'planned' ? 'only proposed' : u.status})`);

  if (x.gap == null && W.Price >= 2) { put('Price', null, ['no usual rate to compare with here']); unknown.push('if the price is fair: we have no rate to compare it with'); }
  if (parts.some((p) => p.score == null && ['Price', 'Rent return'].includes(p.name))) cap = Math.min(cap, 8);   // money is the point for this buyer, so no top score without it
  const known = parts.filter((p) => p.score != null), w = known.reduce((s, p) => s + W[p.name], 0);
  const raw = w ? known.reduce((s, p) => s + W[p.name] * p.score, 0) / w / 10 : 0, score = known.length < 4 ? null : Math.round(10 * Math.min(cap, raw)) / 10;
  return { score, raw, grade: score == null ? 'Too little data' : gradeOf(score), capped: cap < raw, parts, pros, cons, unknown, checked: known.length, of: parts.length };
}
