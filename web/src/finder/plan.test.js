import { describe, expect, it } from 'vitest';
import { addRents, far, inside, landIn, paintUses, PURPOSES, shapes, targets, useAt, usesOf } from './plan.js';

const good = { elev: 700, steep: 0, low: 0, green: 0, safe: 100, known: 100, home: 80, farm: 0, shop: 0, work: 0, river: 900, road: 400, building: 9000, planned: 9000, power: 3000, hospital: 1500, school: 900, waste: 5000, industry: 5000, hills: 3, km: 6, rate: 20000, plots: 9 };
const sq = (o = {}, i = 0) => ({ i, lat: 30.3 + i * 0.0045, lng: 78, row: 100 - i, col: 5, name: 0, ...good, ...o });
const names = [['Thano', 30.3, 78], ['Doiwala', 30.2, 78.1]], run = (l, p, c = {}, a = 0) => targets(l, names, p, { plan: [], kinds: [], ...c }, a);

describe('land use', () => {
  it('reads the 2041 draft first and ignores a roughly placed 2031 sheet', () => {
    expect(useAt({ z41: 2, z31: 4 })).toBe('home');
    expect(useAt({ z41: 0, z31: 7 })).toBe('farm');
    expect(useAt({ z41: 0, z31: 1, rough: true })).toBe(null);
    expect(useAt({ z41: 0, z31: 11 })).toBe(null);
  });
  it('gives a home the uses that cover half its surroundings, and says when no plan covers it', () => {
    expect(usesOf({ around: { use: { home: 60, farm: 40 } } })).toEqual(['home']);
    expect(usesOf({ around: { elev: 1 } })).toEqual(['none']);
    expect(usesOf({})).toEqual([]);
  });
});
describe('target areas', () => {
  it('needs a purpose or a chosen land use', () => {
    expect(run([sq()], 'any')).toEqual([]);
    expect(run([sq()], 'any', { plan: ['home'] })).toHaveLength(1);
    expect(run([sq()], 'any', { plan: ['farm'] })).toEqual([]);
  });
  it('leaves out squares that fail the purpose', () => {
    expect(run([sq()], 'build')).toHaveLength(1);
    expect(run([sq({ power: 100 })], 'build')).toEqual([]);
    expect(run([sq({ home: 20 })], 'build')).toEqual([]);
    expect(run([sq()], 'roads')).toEqual([]);
    expect(run([sq({ building: 1000 })], 'roads')).toHaveLength(1);
  });
  it('joins squares of one place and measures the fitting land', () => {
    const [t] = run([sq(), sq({}, 1)], 'build');
    expect([t.name, t.squares.length, t.acres]).toEqual(['Thano', 2, 99]);   // 2 squares of 25 ha, 80% usable
    expect(run([sq()], 'build', {}, 100)).toEqual([]);
  });
  it('follows the budget, distance and size filters', () => {
    expect(run([sq()], 'build', { max: 1.5e6 })).toEqual([]);   // 100 gaj already costs 20 lakh
    expect(run([sq()], 'build', { max: 2.5e6 })).toHaveLength(1);
    expect(run([sq()], 'build', { max: 2.5e6, minGaj: 200 })).toEqual([]);
    expect(run([sq({ km: 12 })], 'build', { km: 10 })).toEqual([]);
  });
  it('ranks a road being built above one that is only planned', () => {
    const l = run([sq({ building: 1000 }), sq({ planned: 1000, building: 30000, name: 1 }, 3)], 'roads');
    expect(l.map((t) => t.name)).toEqual(['Thano', 'Doiwala']);
    expect([...l[1].bad, ...l[1].good].join()).toMatch(/waiting or disputed/);
  });
  it('draws only the outer edge and knows what is inside', () => {
    const [t] = run([sq(), sq({}, 1)], 'build');
    expect(shapes(t).edge).toHaveLength(6);
    expect([inside(t, 30.301, 78.001), inside(t, 30.32, 78)]).toEqual([true, false]);
  });
  it('gives every purpose a plain tip, and areas to every one but the first', () => {
    for (const [k, p] of Object.entries(PURPOSES)) { expect(p.tip).toBeTruthy(); if (k !== 'any') expect([typeof p.need, p.parts.length > 2, !!p.filters]).toEqual(['function', true, true]); }
  });
});
describe('measuring land', () => {
  const W = 40, box = { bbox: [30.3, 78, 30.318, 78.0208], size: [W, W] }, px = (a, b) => { const o = new Uint8ClampedArray(W * W * 4); for (let i = 0; i < W * W; i++) o.set([...(i % W < W / 2 ? a : b), 255], i * 4); return o; };
  const look = { a: px([2, 188, 2], [2, 188, 10]), b: px([50, 0, 0], [50, 0, 2]) };   // left: homes, dry. right: farm, low by a river. 700 m high
  it('measures a circle in acres and shares', () => {
    const m = landIn(look, box, 30.309, 78.0104, 500);
    expect(m.acres).toBeGreaterThan(185); expect(m.acres).toBeLessThan(203);   // a 500 m circle is 194 acres
    expect(Object.keys(m.use).sort()).toEqual(['farm', 'home']);
    expect(m.low).toBeGreaterThan(40); expect(m.low).toBeLessThan(60);
    expect(m.elev).toEqual([700, 700]);
    expect(landIn(look, box, 31, 78, 500)).toBe(null);
  });
  it('paints only the uses chosen', () => expect(paintUses(look, new Uint8ClampedArray(W * W * 4), ['home'])).toBe((W * W) / 2));
  it('writes distances plainly', () => expect([far(20), far(420), far(1240), far(12400)]).toEqual(['50 m', '400 m', '1.2 km', '12 km']));
});
describe('rent', () => {
  const r = (price, o = {}) => ({ deal: 'rent', kind: 'flat', bhk: 2, lat: 30.3, lng: 78, price, ...o }), buy = () => ({ deal: 'buy', kind: 'floor', bhk: 2, lat: 30.3, lng: 78, price: 5e6 });
  it('compares with at least four similar homes nearby', () => {
    const h = buy(), few = buy();
    addRents([h, r(18000), r(20000), r(21000), r(22000), r(90000, { bhk: 4 }), r(90000, { lat: 30.4 })]); expect(h.rent).toEqual({ n: 4, month: 21000, pct: 5 });
    addRents([few, r(18000), r(20000), r(21000)]); expect(few.rent).toBeUndefined();
  });
});
