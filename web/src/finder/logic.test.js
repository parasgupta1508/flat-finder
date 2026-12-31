import { describe, expect, it } from 'vitest';
import { townOf, approvalOf, cameBy, cleanFind, DEFAULTS, evidence, fails, grouped, inUse, ownFind, prepare, ring, search, shortlist, spots, suggest } from './logic.js';

const D = { places: { a: { elev: 950, steep: 2, low: 40, green: 0, river: 200, trees: 900, slope: 2, hills: 9, over: 10 } }, plot_rates: {}, circle: {} };
const home = (o) => prepare({ id: 'x', src: 'mb', kind: 'plot', deal: 'buy', loc: 'area', lat: 30.3, lng: 78, price: 2e6, plot: 900, area: 'Thano', date: '2026-12-20', ...o }, D);
const now = new Date('2026-12-31').getTime(), miss = (h, c) => fails(h, { ...DEFAULTS, ...c }, now);

describe('matching', () => {
  it('passes a plain plot and fails a home with no price once a budget is set', () => {
    expect(miss(home())).toEqual([]);
    expect(miss(home({ price: null }), { max: 3e6 })).toEqual(['price']);
  });
  it('shows a home when any site that lists it is ticked', () => {
    const h = home({ also: { rei: 'https://x' } });
    expect(miss(h, { src: ['rei'] })).toEqual([]);
    expect(miss(h, { src: ['yt'] })).toEqual(['src']);
  });
  it('hides one YouTube channel only', () => {
    expect(miss(home({ src: 'yt', dealer: 'A' }), { channelsOff: ['A'] })).toEqual(['channel']);
    expect(miss(home({ src: 'yt', dealer: 'B' }), { channelsOff: ['A'] })).toEqual([]);
  });
  it('hides known problems but keeps homes nobody could check', () => {
    expect(miss(home({ g: 'a' }), { avoid: ['low'] })).toEqual(['avoid']);
    expect(miss(home(), { avoid: ['low'] })).toEqual([]);
  });
  it('drops undated homes when an age is set', () => expect(miss(home({ date: undefined }), { days: 45 })).toEqual(['days']));
});
describe('price checks', () => {
  it('questions a plot cheaper than the government’s lowest rate, and only then', () => {
    const d = { ...D, circle: { Thano: [23000, 30000, 2] } }, at = (rate) => prepare({ id: 'x', src: 'mb', kind: 'plot', deal: 'buy', loc: 'area', area: 'Thano', rate }, d).ask;
    expect(at(17000)[0]).toMatch(/circle rate/);
    expect(at(23000)).toEqual([]);
  });
});
describe('views', () => {
  it('keeps the seller’s words apart from what the ground suggests', () => {
    const e = evidence({ says: ['river'], around: D.places.a });
    expect(e.find((x) => x.k === 'river')).toMatchObject({ said: true, land: true });
    expect(e.find((x) => x.k === 'hills')).toMatchObject({ said: false, land: true });
  });
  it('can ask for the seller’s word only', () => {
    expect(miss(home({ g: 'a' }), { setting: ['river'], said: true })).toEqual(['setting']);
    expect(miss(home({ g: 'a' }), { setting: ['river'] })).toEqual([]);
  });
});
describe('counts, groups and map', () => {
  const items = [home({ id: '1' }), home({ id: '2', loc: 'pin', lat: 30.31 }), home({ id: '3', src: 'yt', dealer: 'A' }), home({ id: '4', loc: 'none', lat: undefined })];
  it('counts what a choice would show, even while it is off', () => {
    const { list, n } = search(items, { ...DEFAULTS, loc: ['pin'] }, new Set(), now);
    expect(list.map((h) => h.id)).toEqual(['2']);
    expect(n.loc).toEqual({ area: 2, pin: 1, none: 1 });
  });
  it('leaves out homes you hid', () => expect(search(items, DEFAULTS, new Set(['1']), now).list).toHaveLength(3));
  it('groups by source with social media named', () => expect(grouped(items, 'src').map((g) => [g.key, g.under])).toEqual([['mb', 'Property sites'], ['yt', 'Social media']]));
  it('draws dots only where the place is known', () => {
    const s = spots(items);
    expect(s.dots).toHaveLength(1);
    expect(s.areas[0].ids).toEqual(['1', '3']);
  });
  it('closes the circle', () => { const r = ring(30.3, 78, 700); expect(r[0]).toEqual(r.at(-1)); });
});
describe('land plan', () => {
  it('warns about a plot on farm land, but not about farm land sold as such', () => {
    const E = { ...D, places: { a: { ...D.places.a, use: { farm: 80, home: 20 } } } }, at = (kind) => prepare({ id: 'x', src: 'mb', kind, deal: 'buy', loc: 'area', lat: 30.3, lng: 78, g: 'a', price: 2e6, plot: 900, area: 'Thano', date: '2026-12-20' }, E);
    expect(at('plot').ask[0]).toMatch(/farm or green-belt/);
    expect(at('farm').ask.join(' ')).not.toMatch(/farm or green-belt/);
    const p = shortlist([at('plot')], { weight: { safe: 2 }, size: 20 }, now).pick;
    expect(p[0]?.bad.join(' ') ?? '').toMatch(/plan shows farm/);
  });
});

describe('your own finds', () => {
  it('sorts links by site and reads a map point', () => expect(ownFind({ url: 'https://www.facebook.com/marketplace/item/1', at: '30.2385, 78.2089', kind: 'plot', lakh: '20', gaj: '100' }, {}).home).toMatchObject({ src: 'fb', loc: 'pin', price: 2e6, rate: 20000 }));
  it('keeps a find made on the spot: no link, a rate, a size in sq m and a phone', () => {
    const { home } = ownFind({ kind: 'plot', at: '30.238500, 78.208900', size: '100', unit: 'sqm', rate: '20000', phone: '98765 43210', who: 'owner', name: 'Test', acc: 8 }, {});
    expect(home).toMatchObject({ src: 'my', loc: 'pin', acc: 8, by: 'owner', phone: '98765 43210', calc: 1, rate: 20000, url: null });
    expect(home.price / 1e5).toBeCloseTo(23.92, 1);
    expect(ownFind({ kind: 'plot', phone: '12' }, {}).error).toBeTruthy();
  });
  it('cleans an entry loaded from a file', () => {
    expect(cleanFind({ id: 'u1', kind: 'plot', src: 'zz', url: 'javascript:alert(1)', phone: '<b>98765 43210', price: '<i>', lat: 30.2, lng: 78.2, loc: 'pin' })).toMatchObject({ src: 'my', url: null, phone: '98765 43210', price: null, loc: 'pin' });
    expect(cleanFind({ id: 'x', kind: 'plot' })).toBeNull();
  });
  it('refuses script links, look-alike hosts and far points', () => {
    expect(ownFind({ url: 'javascript:alert(1)' }, {}).error).toBeTruthy();
    expect(ownFind({ url: 'https://notfacebook.com/x', kind: 'plot' }, {}).home.src).toBe('my');
    expect(ownFind({ url: 'https://a.b', at: '12.97123, 77.59123' }, {}).error).toBeTruthy();
  });
});

describe('shortlist', () => {
  const run = (hs, weight, o = {}) => shortlist(hs, { weight, size: 20, ...o }, now).pick;
  it('puts a known place above an area-only one, with the reason', () => {
    const p = run([home({ id: 'a' }), home({ id: 'b', loc: 'building', society: 'X' })], { known: 2 });
    expect(p.map((x) => x.h.id)).toEqual(['b', 'a']);
    expect(p[0].good).toEqual(['Society on the map']);
    expect(p[1].bad).toEqual(['Only the area is known']);
  });
  it('puts the better rated home first', () => { const p = run([{ ...home({ id: 'a' }), hc: { score: 5.6 } }, { ...home({ id: 'b' }), hc: { score: 8.4 } }, home({ id: 'c' })], { rating: 2 }); expect(p.map((x) => x.h.id)).toEqual(['b', 'a', 'c']); expect(p[0].good).toEqual(['Rated 8.4 of 10']); });
  it('does not call land free of problems when an approved colony stands on farm land in the plan', () => { const h = { ...home(), around: { home: 10 }, uses: ['farm'], prob: [], ap: [{}] }; expect(run([h], { safe: 2 })[0].bad.join()).toMatch(/plan shows farm/); });
  it('orders but never drops a home for a priority', () => expect(run([home({ by: 'agent' }), home(), home({ id: 'o', by: 'owner', area: 'B' })], { owner: 2 }).map((x) => x.score)).toEqual([100, 30, 0]));
  it('says what it could not check instead of guessing', () => expect(run([home()], { safe: 2 })[0].unknown).toEqual(['Safe, simple land']));
  it('never picks homes with no place, no price or an odd price', () => expect(run([home({ loc: 'none' }), home({ price: null }), home({ odd: 1 })], { known: 1 })).toEqual([]));
  it('distrusts a rate far under the usual one', () => {
    const cheap = { ...home({ rate: 9000 }), usual: 25000 }, fair = { ...home({ rate: 22000 }), usual: 25000 };
    expect(run([cheap, fair], { price: 2 }).map((x) => x.score)).toEqual([100, 0]);
  });
  it('takes at most three from one area and keeps to the length asked', () => {
    const many = Array.from({ length: 9 }, (_, i) => home({ id: `${i}`, area: i < 6 ? 'Thano' : `A${i}` }));
    expect(run(many, { known: 1 })).toHaveLength(6);
    expect(run(many, { known: 1 }, { size: 4 })).toHaveLength(4);
  });
  it('takes at most two from one society', () => expect(run([1, 2, 3].map((i) => home({ id: `${i}`, society: 'Green Park' })), { known: 1 })).toHaveLength(2));
  it('judges price only with enough plots and not along a whole road', () => {
    const at = (n, wide) => prepare({ id: 'x', kind: 'plot', deal: 'buy', area: 'Thano', rate: 20000 }, { ...D, plot_rates: { Thano: [n, 25000] }, wide }).usual;
    expect([at(5), at(6), at(6, ['Thano'])]).toEqual([null, 25000, null]);
  });
});

describe('one place for each choice', () => {
  it('shows every home type but commercial until a type is picked', () => {
    expect(miss(home({ kind: 'farm' }))).toEqual([]);
    expect(miss(home({ kind: 'commercial' }))).toEqual(['kinds']);
    expect(miss(home({ kind: 'commercial' }), { kinds: ['commercial'] })).toEqual([]);
  });
  it('leaves plots out when bedrooms are picked, unless plots are picked too', () => {
    expect(miss(home(), { bhk: [3] })).toEqual(['bhk']);
    expect(miss(home(), { bhk: [3], kinds: ['plot', 'flat'] })).toEqual([]);
  });
  it('filters by distance and drops homes with none', () => {
    expect(miss(home({ km: 9 }), { km: 10 })).toEqual([]);
    expect(miss(home({ km: 12 }), { km: 10 })).toEqual(['km']);
    expect(miss(home(), { km: 10 })).toEqual(['km']);
  });
  it('lists each filter in use, and removing them all gives the defaults back', () => {
    expect(inUse(DEFAULTS)).toEqual([]);
    const c = { ...DEFAULTS, q: 'thano', kinds: ['plot'], min: 3e6, minGaj: 100, maxGaj: 200, bhk: [5, 3], km: 10, loc: ['pin'], setting: ['river'], avoid: ['low'], cases: true, odd: true, by: 'owner', days: 7, plan: ['home'], newRoad: 3, near: ['mall'], nearKm: 3, student: true, src: ['mb'], channelsOff: ['A'] };
    const used = inUse(c);
    expect(used.map((x) => x.label)).toEqual(['“thano”', 'Plot', 'From 3000000', '100 to 200 gaj', '3, 5+ BHK', 'Plan: homes allowed', 'New road within 3 km', 'Mall within 3 km', 'Student area', 'Within 10 km of Dehradun', 'Seller’s pin', 'River', 'No low ground by a river', 'No illegal plotting nearby', 'No odd prices', 'Seller: owner', 'Last 7 days', 'Some websites or channels off']);
    expect(used.reduce((a, x) => ({ ...a, ...x.patch }), c)).toEqual(DEFAULTS);
  });
  it('filters by plan use, new road and everyday places, and drops homes nobody can place', () => {
    const P = { ...D, places: { p: { use: { home: 70, farm: 30 }, home: 70, near: { building: 2000, planned: 9000, power: 200 } } } }, life = { places: { mall: [[30.31, 78, 'M']] }, jams: [], rail: [] };
    const h = prepare({ id: 'x', src: 'mb', kind: 'plot', deal: 'buy', loc: 'area', lat: 30.3, lng: 78, price: 1, area: 'T', g: 'p' }, P, [], life);
    expect(miss(h, { plan: ['home'], newRoad: 3, near: ['mall'], nearKm: 2 })).toEqual([]);
    expect(miss(h, { plan: ['farm'], newRoad: 1, near: ['mall', 'cinema'], nearKm: 2, avoid: ['power'], student: true })).toEqual(['plan', 'newRoad', 'near', 'student', 'avoid']);
    expect(miss(home({ lat: undefined }), { near: ['mall'] })).toEqual(['near']);
  });
});

describe('approval, source and search box', () => {
  it('keeps the official list apart from the seller’s claim', () => {
    expect(approvalOf([{ rera: 'UKREP1' }], 'm')).toEqual(['rera', 'saysM']);
    const h = home(); h.appr = ['saysM'];
    expect(miss(h, { appr: ['mdda'] })).toEqual(['appr']);
    expect(miss(h, { appr: ['mdda', 'saysM'] })).toEqual([]);
  });
  it('counts your own YouTube link as yours', () => {
    expect(cameBy({ src: 'yt', mine: 1 })).toBe('mine');
    expect(miss(home(), { from: 'yt' })).toEqual(['from']);
  });
  it('puts a name that starts with the letters first', () => {
    const ix = [{ t: 'New Thano Road', n: 90 }, { t: 'Thano', n: 5 }, { t: 'Raipur', n: 9 }];
    expect(suggest(ix, 'tha').map((x) => x.t)).toEqual(['Thano', 'New Thano Road']);
    expect(suggest(ix, 't')).toEqual([]);
  });
  it('knows the town of a home and filters by it', () => {
    expect([{ city: 'Haridwar' }, { city: 'Narendra Nagar' }, { city: 'Dehradun', lat: 30.1, lng: 78.28 }, { area: 'Mussoorie Road', lat: 30.38, lng: 78.07 }, { area: 'Mussoorie' }].map(townOf)).toEqual(['haridwar', 'narendranagar', 'rishikesh', 'dehradun', 'mussoorie']);
    expect(miss(home(), { town: 'haridwar' })).toEqual(['town']);
    expect(inUse({ ...DEFAULTS, town: 'haridwar' }).map((x) => x.label)).toEqual(['Haridwar']);
  });
});
