import { describe, expect, it } from 'vitest';
import { BUYERS, health } from './health.js';
import { buildSocieties, cleanContacts, dealersNear, socKey, NO_FACETS, passes, firmRows, sortDealers } from './society.js';

const life = { near: { market: [500, 'M'], bank: [500], clinic: [400], hospital: [900, 'H'], school: [500], university: [1200] }, student: 0, food: 20, jam: [5000, 'J'], rail: 5000 };
const good = { here: 'home', low: 0, green: 0, steep: 0, hills: 10, river: 900, near: { road: 200, power: 3000, waste: 9000, industry: 5000 }, life, km: 4, cases: 0 };

describe('health check', () => {
  it('rates a well placed home site high and says why', () => {
    const r = health(good);
    expect(r.score).toBeGreaterThan(8); expect(r.cons).toEqual([]); expect(r.pros.join()).toMatch(/allows homes/); expect(r.unknown).toContain('approval papers');
  });
  it('never lets good shops hide a river bed or farm land', () => {
    expect(health({ ...good, onRiver: 'Stands on a river bed' }).score).toBeLessThanOrEqual(3);
    const farm = health({ ...good, here: 'farm' }); expect(farm.score).toBeLessThanOrEqual(5); expect(farm.capped).toBe(true);
    expect(health({ ...good, here: 'farm', official: true }).score).toBeGreaterThan(7);
  });
  it('treats one odd plan pixel inside a housing area as a question', () => { const r = health({ ...good, here: 'farm', use: { home: 80, farm: 15 } }); expect(r.score).toBeGreaterThan(6); expect(r.score).toBeLessThanOrEqual(7); expect(r.cons.join()).toMatch(/ask MDDA/); });
  it('lets far schools hurt a family but not an investor', () => {
    const near = { ...good, official: true }, far = { ...near, life: { ...good.life, near: { ...good.life.near, school: [9000], university: [15000], institute: [15000] } } }, drop = (b) => health(near, b).score - health(far, b).score;
    expect(drop('family')).toBeGreaterThan(1); for (const b of ['invest', 'couple', 'weekend', 'rent']) expect(drop(b)).toBe(0);
    expect(health(far, 'family').cons.join()).toMatch(/Schools are far/); expect(health(far, 'invest').cons.join()).not.toMatch(/school/i);
  });
  it('counts projects for an investor and rent for a landlord', () => {
    const up = [{ name: 'Road', status: 'building', km: 1 }];
    expect(health({ ...good, official: true, gap: 0, upcoming: up }, 'invest').score).toBeGreaterThan(health({ ...good, official: true, gap: 0, upcoming: [] }, 'invest').score);
    expect(health({ ...good, rent: { pct: 4, n: 5 } }, 'rent').score).toBeGreaterThan(health({ ...good, rent: { pct: 1.5, n: 5 } }, 'rent').score);
  });
  it('gives an investor no top score while the price is not compared', () => { const r = health({ ...good, official: true, gap: null }, 'invest'); expect(r.score).toBeLessThanOrEqual(8); expect(r.unknown.join()).toMatch(/price is fair/); });
  it('gives no top score to unproven papers or a vague place', () => { expect(health({ ...good, gap: -10 }, 'invest').score).toBeLessThanOrEqual(7.5); expect(health({ ...good, official: true, vague: true }).score).toBeLessThanOrEqual(8); });
  it('keeps a river bed serious for every buyer', () => { for (const b of Object.keys(BUYERS)) expect(health({ ...good, onRiver: 'Stands on a river bed' }, b).score).toBeLessThanOrEqual(3); });
  it('gives no score when little is known', () => { const r = health({ cases: 0 }); expect(r.score).toBeNull(); expect(r.unknown.length).toBeGreaterThan(2); });
  it('treats a very low price as a warning', () => { expect(health({ ...good, gap: -55 }).cons.join()).toMatch(/ask why/); expect(health({ ...good, gap: -20 }).pros.join()).toMatch(/20% below/); });
});
describe('societies', () => {
  it('joins the official row to the society and counts its adverts once', () => {
    const items = [{ id: 'a', society: 'Green Park', ap: [{ id: 'r1' }] }, { id: 'b', society: 'The Green Park' }];
    const s = buildSocieties([{ id: 'greenpark', name: 'Green Park', lat: 30.3, lng: 78, how: 'lanes', entry: 'one' }], [{ id: 'r1', name: 'Green Park Phase 2', mdda: 'L/1' }, { id: 'r2', name: 'Layout in Jakhan', mdda: 'L/2', lat: 30.36, lng: 78.06 }], items);
    expect(s.length).toBe(2); expect(s[0].mdda).toBe(1); expect(s[0].ids).toEqual(['a', 'b']); expect(items[1].soc).toBe('greenpark'); expect(s[1].how).toBe('village');
  });
  it('narrows across groups and widens inside one', () => {
    const S = [{ name: 'A', mdda: 1, entry: 'closed', type: 'plots' }, { name: 'B', rera: 1, entry: 'one', type: 'flats' }, { name: 'C', mdda: 1, entry: 'unknown', type: 'plots', also: ['ATS Glenvale'] }].map((s) => ({ ids: [], aps: [], ...s })), get = (f) => S.filter((s) => passes(s, { ...NO_FACETS, ...f })).map((s) => s.name).join('');
    expect(get({})).toBe('ABC'); expect(get({ ok: ['mdda'] })).toBe('AC'); expect(get({ ok: ['mdda'], gate: ['closed', 'likely'] })).toBe('A'); expect(get({ ok: ['mdda', 'rera'], gate: ['closed', 'likely'] })).toBe('AB'); expect(get({ q: 'glenvale ats' })).toBe('C');
  });
  it('keeps colonies of the same name in Haridwar and Dehradun apart', () => {
    const items = [{ id: 'a', society: 'Krishna Enclave' }, { id: 'b', society: 'Krishna Enclave', dist: 'Haridwar' }, { id: 'c', society: 'Shiv Vihar', dist: 'Haridwar' }];
    const s = buildSocieties([{ id: 'krishnaenclave', name: 'Krishna Enclave' }, { id: 'shivvihar', name: 'Shiv Vihar' }], [{ id: 'r9', rera: 'U9', name: 'Krishna Enclave', dist: 'Haridwar' }], items);
    expect(s.map((x) => [x.id, x.ids, !!x.rera])).toEqual([['krishnaenclave', ['a'], false], ['shivvihar', [], false], ['haridwar-krishnaenclave', ['b'], true]]);
  });
  it('finds a society by its other name', () => { const items = [{ id: 'a', society: 'ATS Glenvale' }]; expect(buildSocieties([{ id: 'atsheavenlyfoothills', name: 'ATS Heavenly Foothills', also: ['ATS Glenvale'], lat: 30.3, lng: 78 }], [], items)[0].ids).toEqual(['a']); });
  it('makes the same key as the pipeline', () => expect(socKey('The Sunrise Apartments Phase 2')).toBe('sunrise'));
  it('ranks dealers by adverts near a point', () => expect(dealersNear([{ id: 1, src: 'yt', dealer: 'A', lat: 30.3, lng: 78 }, { id: 2, src: 'yt', dealer: 'B', lat: 30.3, lng: 78 }, { id: 3, src: 'yt', dealer: 'B', lat: 30.301, lng: 78 }, { id: 4, src: 'yt', dealer: 'C', lat: 30.4, lng: 78 }], 30.3, 78).map((d) => [d.name, d.n])).toEqual([['B', 2], ['A', 1]]));
  it('drops anything that is not a phone number from a contacts file', () => {
    expect(cleanContacts({ kind: 'x' })).toBeNull();
    const c = cleanContacts({ kind: 'dpf-contacts', phones: { A: ['9000000001', 'javascript:1'], B: ['12'] }, video: { y1: '<b>' }, offices: [{ name: 'N', phone: '1' }] });
    expect(c.phones).toEqual({ A: ['9000000001'] }); expect(c.video).toEqual({}); expect(c.offices[0].phone).toBeNull();
  });
});

describe('sortDealers', () => {
  const rows = [{ name: 'B', n: 2, here: 0, date: '2026-12-01', pts: [[30.4, 78]] }, { name: 'A', n: 9, here: 0, date: '2026-11-20', pts: [] }, { name: 'C', n: 1, here: 0, date: '2026-12-30', pts: [[30.5, 78], [30.31, 78]] }];
  const names = (by, at) => sortDealers(rows, by, at).map((d) => d.name).join('');
  it('sorts by properties, date and name', () => { expect(names('n')).toBe('ABC'); expect(names('new')).toBe('CBA'); expect(names('az')).toBe('ABC'); });
  it('uses the closest property, and puts unknown places last', () => { expect(names('me', [30.3, 78])).toBe('CBA'); expect(sortDealers(rows, 'me', [30.3, 78])[0].km).toBeCloseTo(1.1, 1); });
});

describe('firmRows', () => {
  const items = [{ id: 'y1', src: 'yt', dealer: 'A', area: 'Thano, Doiwala', lat: 30.2, lng: 78.2, date: '2026-12-01' }, { id: 'm1', src: 'mb', area: 'Raipur', lat: 30.3, lng: 78.1, date: '2026-12-02' }];
  const book = cleanContacts({ kind: 'dpf-contacts', phones: { A: ['9000000001'] }, firms: [{ name: 'A Homes', kinds: ['dealer', 'builder'], yt: 'A', phones: ['9000000001', '123'], ids: ['m1', 'gone'], proj: ['Green Court'] }, { name: 'B', kinds: ['agent'], phones: [], ids: [] }] });
  it('gives each firm its videos and its website listings, and drops bad numbers', () => { const [a, b] = firmRows(book, [], items); expect([a.n, a.date, a.phones, a.areas.length]).toEqual([2, '2026-12-02', ['9000000001'], 2]); expect(a.text).toContain('green court'); expect(a.text).toMatch(/builder.*dehradun/); expect(b.n).toBe(0); });
  it('falls back to the YouTube dealers without a contacts file', () => expect(firmRows(null, [{ name: 'A', url: 'u' }], items).map((f) => [f.name, f.n, f.phones.length])).toEqual([['A', 1, 0]]));
});
