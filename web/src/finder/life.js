// What daily life is like around a point: distances to everyday places, student areas, reported jams, and a plain quality summary.
import { far, kmApart } from './plan.js';

export const NEAR = { school: 'School', hospital: 'Hospital', market: 'Market', mall: 'Mall', cinema: 'Cinema', university: 'University, college', institute: 'Institute, coaching', office: 'Government office', park: 'Park', bus: 'Bus stop' };
const KINDS = [...Object.keys(NEAR), 'hostel', 'clinic', 'bank', 'police', 'sport', 'food', 'library'], STUDENT = { university: 2, institute: 1, hostel: 1 };

/** Metres from a point to the nearest point of a line. */
export function toLine(lat, lng, line) {
  const k = 111300 * Math.cos((lat * Math.PI) / 180); let best = Infinity;
  for (let i = 0; i < line.length; i++) {
    const [x1, y1] = [(line[i][0] - lng) * k, (line[i][1] - lat) * 110900], b = line[i + 1] || line[i], [x2, y2] = [(b[0] - lng) * k, (b[1] - lat) * 110900], dx = x2 - x1, dy = y2 - y1;
    const t = dx || dy ? Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / (dx * dx + dy * dy))) : 0;
    best = Math.min(best, Math.hypot(x1 + t * dx, y1 + t * dy));
  }
  return best;
}
/** near: { kind: [metres, name] }. student: how many colleges (counted twice), institutes and hostels lie within 1.5 km. */
export function lifeAt(life, lat, lng) {
  const near = {}; let student = 0, food = 0;
  for (const k of KINDS) for (const [a, b, name] of life.places[k] || []) {
    const d = kmApart(lat, lng, a, b) * 1000;
    if (!near[k] || d < near[k][0]) near[k] = [d, name];
    if (STUDENT[k] && d <= 1500) student += STUDENT[k];
    if (k === 'food' && d <= 1500) food++;
  }
  let jam = [Infinity, ''];
  for (const j of life.jams) { const d = toLine(lat, lng, j.line || [[j.at[1], j.at[0]]]); if (d < jam[0]) jam = [d, j.name]; }
  return { near, student, food, jam, rail: Math.min(Infinity, ...life.rail.map((l) => toLine(lat, lng, l))) };
}
export const isStudentArea = (l) => !!l && l.student >= 5;

const ramp = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a))), close = (v, a, b) => 1 - ramp(v ?? 1e9, a, b);
/**
 * Six sides of living at a place, each 0 to 100 with the facts behind it. Our own estimate.
 * l: lifeAt. g: land facts of a place ({ low, hills, river, near: {...} }) or a planning square (same names, flat).
 */
export function quality(l, g, km) {
  const n = g?.near || g || {}, d = (k) => l.near[k]?.[0], say = (k, w) => (l.near[k] ? `${w} ${far(d(k))}` : null), out = [];
  const put = (name, score, facts) => out.push({ name, score: Math.round(100 * score), facts: facts.filter(Boolean) });
  put('Daily needs', (close(d('market'), 700, 5000) + close(d('bank'), 700, 5000) + close(d('clinic'), 700, 5000) + Math.min(1, l.food / 15)) / 4, [say('market', 'market'), say('mall', 'mall'), say('bank', 'bank'), say('cinema', 'cinema'), `${l.food} places to eat within 1.5 km`]);
  put('Health', 0.7 * close(d('hospital'), 1000, 7000) + 0.3 * close(d('clinic'), 700, 4000), [say('hospital', 'hospital'), say('clinic', 'clinic or chemist')]);
  put('Study', 0.6 * close(d('school'), 700, 4000) + 0.4 * close(Math.min(d('university') ?? 1e9, d('institute') ?? 1e9), 1500, 8000), [say('school', 'school'), say('university', 'university or college'), say('institute', 'institute'), isStudentArea(l) && 'student area']);
  put('Getting around', 0.45 * close(n.road, 300, 4000) + 0.35 * close(km, 3, 20) + 0.2 * ramp(l.jam[0], 200, 1200), [n.road != null && `main road ${far(n.road)}`, km != null && `${Math.round(km)} km from the centre`, l.jam[0] < 1200 && `jam spot ${far(l.jam[0])}: ${l.jam[1]}`]);
  const calm = [[l.jam[0], 200, 800, 'jam spot'], [l.rail, 100, 400, 'railway line'], [n.power, 100, 400, 'high-voltage line'], [n.waste, 500, 2000, 'dump or quarry'], [n.industry, 200, 1000, 'industry']];
  const risky = (g?.low ?? 0) > 15;
  put('Calm and safe', calm.reduce((s, [v, a, b]) => s + (v == null ? 0.7 : ramp(v, a, b)), 0) / calm.length - (risky ? 0.3 : 0), [...calm.filter(([v, , b]) => v < b).map(([v, , , w]) => `${w} ${far(v)}`), risky && `${Math.round(g.low)}% low ground by a river`]);
  put('Nature and views', 0.5 * ramp(g?.hills ?? 0, 3, 12) + 0.25 * close(g?.river, 300, 2000) + 0.25 * Math.max(close(d('park'), 500, 2500), close(g?.trees, 200, 1500)), [g?.hills != null && `hills ${Math.round(g.hills)}° above the horizon`, g?.river != null && `river ${far(g.river)}`, say('park', 'park')]);
  for (const x of out) x.score = Math.max(0, x.score);
  return out;
}
