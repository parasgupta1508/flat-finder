import { describe, expect, it } from 'vitest';
import { HOME_DEFAULTS, STATUS, casePlaces, casesNear, projectsNear, decodeLand, homeTitle, lookupCell, matchHome, questions, rateSearch, sizeLabel, warnings, zoneVerdict } from './homes.js';

const c = (o) => ({ ...HOME_DEFAULTS, ...o });
const plot = { kind: 'plot', deal: 'buy', src: 'mb', price: 5e6, plot: 1800, rate: 25000, area: 'Thano', date: '2026-12-20' };

describe('matchHome', () => {
  it('filters by kind, deal, budget and size in gaj', () => {
    expect(matchHome(plot, c({}))).toBe(true);
    expect(matchHome(plot, c({ mode: 'rent' }))).toBe(false);
    expect(matchHome(plot, c({ kinds: ['flat'] }))).toBe(false);
    expect(matchHome(plot, c({ maxPrice: 4e6 }))).toBe(false);
    expect(matchHome(plot, c({ minGaj: 200 }))).toBe(true);
    expect(matchHome(plot, c({ minGaj: 201 }))).toBe(false);
    expect(matchHome(plot, c({ maxGaj: 150 }))).toBe(false);
  });
  it('a budget leaves out homes with no price, and a size leaves out homes with no size', () => {
    expect(matchHome({ ...plot, price: undefined }, c({ maxPrice: 9e9 }))).toBe(false);
    expect(matchHome({ ...plot, plot: undefined }, c({ minGaj: 1 }))).toBe(false);
  });
  it('BHK applies to homes, not to plots', () => {
    expect(matchHome(plot, c({ bhk: [3] }))).toBe(true);
    expect(matchHome({ ...plot, kind: 'house', bhk: 2 }, c({ bhk: [3] }))).toBe(false);
    expect(matchHome({ ...plot, kind: 'house', bhk: 7 }, c({ bhk: [5] }))).toBe(true);
  });
  it('land filters look at the area, and an unknown area never passes', () => {
    for (const k of ['dry', 'clear', 'zoned']) expect(matchHome(plot, c({ [k]: true }))).toBe(false);
    const good = { ...plot, around: { low: 3, green: 0, home: 80, plan: 2031 } };
    expect(matchHome(good, c({ dry: true, clear: true, zoned: true }))).toBe(true);
    expect(matchHome({ ...good, around: { ...good.around, low: 40 } }, c({ dry: true }))).toBe(false);
    expect(matchHome({ ...good, around: { low: 0, green: 0 } }, c({ zoned: true }))).toBe(false);
  });
  it('searches area, title and dealer; and limits by days', () => {
    expect(matchHome(plot, c({ q: 'thano' }))).toBe(true);
    expect(matchHome(plot, c({ q: 'doiwala' }))).toBe(false);
    expect(matchHome(plot, c({ days: 7 }), new Date('2026-12-31'))).toBe(false);
    expect(matchHome(plot, c({ days: 45 }), new Date('2026-12-31'))).toBe(true);
  });
});

describe('land', () => {
  it('uses the 2041 draft first, then 2031, and says unknown outside both', () => {
    expect(zoneVerdict({ z41: 2, z31: 7 })).toBe('yes');
    expect(zoneVerdict({ z41: 10, z31: 1 })).toBe('no');
    expect(zoneVerdict({ z31: 1 })).toBe('yes');
    expect(zoneVerdict({ z31: 11 })).toBe('unknown');
    expect(zoneVerdict({})).toBe('unknown');
    expect(zoneVerdict({ z31: 7, rough: 1 })).toBe('unknown');
  });
  it('warns about river bed, forest and steep ground', () => {
    expect(warnings({ flood: 3, wood: 1, slope: 20, z31: 9 })).toHaveLength(4);
    expect(warnings({ flood: 0, z41: 2 })).toHaveLength(0);
  });
  it('questions name the area and stay quiet when nothing is known', () => {
    expect(questions(plot)).toEqual([]);
    expect(questions({ ...plot, odd: true, around: { low: 20, green: 30, home: 10, plan: 2041, steep: 0 } })).toHaveLength(4);
    expect(questions({ ...plot, kind: 'flat', around: { low: 0, green: 0, home: 10, plan: 2041, steep: 0 } })).toEqual([]);
  });
  it('reads the packed pictures', () => {
    expect(decodeLand([2, 88, 0x72], [10, 12, 2 + 4 + 32])).toEqual({ elev: 600, z31: 7, z41: 2, river: 200, far: false, slope: 3, flood: 2, wood: true, protected: false, reserved: false, sheet: true, rough: false });
    const box = { bbox: [30, 78, 31, 79], size: [100, 100] };
    expect(lookupCell(78, 30.9999, box)).toEqual([0, 0]);
    expect(lookupCell(78.505, 30.0001, box)).toEqual([50, 99]);
    expect(lookupCell(77.9, 30.5, box)).toBe(null);
  });
});

describe('circle rate search', () => {
  const rows = [['मोथरोवाला', 'Mothrowala'], ['थानो', 'Thano']];
  it('finds by Hindi, by English, and by a different spelling', () => {
    expect(rateSearch(rows, 'थानो')).toHaveLength(1);
    expect(rateSearch(rows, 'thano')).toHaveLength(1);
    expect(rateSearch(rows, 'Mothorowala')).toEqual([rows[0]]);
    expect(rateSearch(rows, 'zz')).toHaveLength(0);
  });
});

describe('labels', () => {
  it('sizes and titles', () => {
    expect(sizeLabel(plot)).toBe('200 gaj');
    expect(sizeLabel({ kind: 'house', built: 1500, plot: 900 })).toBe('1,500 sq ft · 100 gaj plot');
    expect(sizeLabel({ kind: 'farm', raw: '3 bigha' })).toBe('3 bigha');
    expect(homeTitle({ kind: 'house', bhk: 3, area: 'Doiwala, Thano' })).toBe('3 BHK house in Doiwala');
    expect(homeTitle({ kind: 'plot' })).toBe('Plot');
    expect(homeTitle({ kind: 'flat', bhk: 4, area: 'Kulhan', society: 'Pacific Golf Estate' })).toBe('4 BHK flat in Pacific Golf Estate');
    expect(matchHome({ ...plot, society: 'Pacific Golf Estate' }, c({ q: 'pacific golf' }))).toBe(true);
  });
});

describe('projects and MDDA cases', () => {
  const cases = [{ case: 'L/1', area: 'Dhaulas', lat: 30.374, lng: 77.995 }, { case: 'L/2', area: 'Dhaulas', lat: 30.374, lng: 77.995 }, { case: 'L/3', address: 'Dehradun' }];
  it('gathers cases by place and leaves out those without one', () => {
    expect(casePlaces(cases).map((g) => [g.area, g.list.length])).toEqual([['Dhaulas', 2]]);
    expect(casesNear(cases, 30.375, 77.996).length).toBe(2);
    expect(casesNear(cases, 30.30, 77.996).length).toBe(0);
  });
  it('finds a project by its line or its far end, nearest first', () => {
    const line = { id: 'line', status: 'waiting', at: [30.5, 78.5], line: [[[78.06, 30.3], [78.07, 30.33]]] }, ends = { id: 'ends', status: 'building', at: [30.5, 77.7], to: [30.301, 78.06] }, none = { id: 'none', status: 'planned', at: null };
    expect(projectsNear([ends, line, none], 30.3, 78.06).map((p) => p.id)).toEqual(['line', 'ends']);
    expect(projectsNear([none], 30.3, 78.06)).toEqual([]);
  });
  it('has a label and colour for every status used', () => {
    for (const s of ['open', 'building', 'waiting', 'planned', 'disputed', 'dropped']) expect(STATUS[s]).toHaveLength(2);
  });
});

describe('a price far from the usual', () => {
  it('is questioned only when it is several times off', () => {
    const q = (rate) => questions({ kind: 'plot', deal: 'buy', rate }, 30000).length;
    expect([q(30000), q(100000), q(200000), q(5000)]).toEqual([0, 0, 1, 1]);
    expect(questions({ kind: 'plot', deal: 'buy', rate: 5000 })).toEqual([]);
  });
});
