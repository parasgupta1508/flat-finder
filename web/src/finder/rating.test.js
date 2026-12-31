import { describe, expect, it } from 'vitest';
import { BUYERS, rate, ratesBook, reachOf, redFlags, typical, unitRate } from './rating.js';

const life = { near: { market: [500, 'M'], bank: [500], clinic: [400], hospital: [900, 'H'], school: [500], university: [1200] }, student: 0, food: 20, jam: [5000, 'J'], rail: 5000 };
const km = { clock: 4, isbt: 5, rail: 4, airport: 25, rishikesh: 40, haridwar: 50, roorkee: 70, mussoorie: 30 };
const good = { kind: 'plot', deal: 'buy', here: 'home', low: 0, green: 0, steep: 0, hills: 10, over: 30, river: 900, elev: 700, near: { road: 200, power: 3000, waste: 9000, industry: 5000 }, life, km: 4, cases: 0, upcoming: [], gap: 0, reach: { km } };
const part = (x, k, b) => rate(x, b).parts.find((p) => p.key === k);

describe('ratings', () => {
  it('gives each side its own mark and its reasons', () => {
    const r = rate({ ...good, official: true });
    expect(r.parts.map((p) => p.key)).toEqual(['approval', 'safe', 'connect', 'growth', 'living', 'hills', 'price']);
    expect(r.score).toBeGreaterThan(7.5); for (const p of r.parts) { expect(p.score).toBeGreaterThanOrEqual(0); expect(p.score).toBeLessThanOrEqual(10); expect(p.facts.length).toBeGreaterThan(0); }
  });
  it('marks missing papers low and never skips them', () => {
    const none = rate(good), yes = rate({ ...good, official: true }), says = rate({ ...good, claim: true });
    expect(part(good, 'approval').score).toBeLessThan(5); expect(none.score).toBeLessThan(says.score); expect(says.score).toBeLessThan(yes.score); expect(none.score).toBeLessThan(6.5); expect(none.pulled).toBe('Government approval');
    expect(part({ ...good, cases: 3 }, 'approval').score).toBeLessThan(part(good, 'approval').score);
  });
  it('never lets good shops hide a river bed or farm land', () => {
    for (const b of Object.keys(BUYERS)) expect(rate({ ...good, official: true, onRiver: 'Stands on a river bed' }, b).score).toBeLessThanOrEqual(3);
    expect(rate({ ...good, here: 'farm' }).score).toBeLessThan(5.5); expect(part({ ...good, here: 'farm' }, 'approval').facts.join()).toMatch(/farm land/);
  });
  it('counts growth for everyone, by how far each project is', () => {
    const up = (status) => part({ ...good, upcoming: [{ name: 'Road', status, km: 1 }] }, 'growth').score;
    expect(up('building')).toBeGreaterThan(up('planned')); expect(up('planned')).toBeGreaterThan(part(good, 'growth').score);
    expect(part({ ...good, here: 'farm', cases: 3, upcoming: [{ name: 'Road', status: 'building', km: 0 }] }, 'growth').score).toBeLessThanOrEqual(4.5);
  });
  it('says not known in place of guessing', () => {
    const south = rate({ kind: 'flat', deal: 'buy', south: true, reach: { km } });
    expect(south.score).toBeNull(); expect(south.parts.find((p) => p.key === 'living').score).toBeNull(); expect(south.parts.find((p) => p.key === 'connect').score).toBeGreaterThan(0);
    expect(part({ ...good, gap: null }, 'price').score).toBeNull(); expect(rate({ kind: 'plot', deal: 'buy' }).score).toBeNull();
  });
  it('lets far schools hurt a family but not an investor', () => {
    const far = { ...good, life: { ...life, near: { ...life.near, school: [9000], university: [15000] } } }, drop = (b) => rate(good, b).score - rate(far, b).score;
    expect(drop('family')).toBeGreaterThan(0.5); for (const b of ['invest', 'couple']) expect(drop(b)).toBe(0);
  });
  it('gives hills to the hill town and to land under the hills', () => { expect(part({ ...good, elev: 1900, hills: 1 }, 'hills').score).toBeGreaterThan(8); expect(part({ ...good, hills: 1, over: 0 }, 'hills').score).toBe(0); });
  it('does not ask a tenant for approval papers', () => { expect(rate({ ...good, deal: 'rent' }).score).toBeGreaterThan(rate(good).score); });
  it('treats a very low price as a warning', () => { expect(part({ ...good, gap: -55 }, 'price').score).toBeLessThan(5); expect(part({ ...good, gap: -10 }, 'price').score).toBeGreaterThan(8); expect(part({ ...good, gap: 80 }, 'price').score).toBeLessThan(2); });
});

describe('red flags', () => {
  const h = { kind: 'plot', deal: 'buy', cases: 0, around: { use: { home: 90, farm: 10 }, low: 0, green: 0, steep: 0 } }, names = (x, o) => redFlags({ ...h, ...x }, o).map((f) => f.t).join('|');
  it('says what was not found and does not call it illegal', () => { const f = redFlags(h); expect(f).toHaveLength(1); expect(f[0].t).toBe('No MDDA/RERA found'); expect(f[0].why).toMatch(/not proof/); });
  it('is clean for a colony on the list and for a home on rent', () => { expect(redFlags({ ...h, ap: [{}], cases: 3 })).toEqual([]); expect(redFlags({ ...h, deal: 'rent', cases: 2 })).toEqual([]); });
  it('shows cases, plan, disputes, papers and price, worst first', () => {
    const o = { projects: [{ name: 'Ring', status: 'disputed', km: 1 }, { name: 'Far', status: 'disputed', km: 2 }], gap: -50, today: '2026-12-31' }, x = { cases: 2, own: 'Power Of Attorney', date: '2026-01-01', around: { use: { home: 20, farm: 80 }, low: 40, green: 0, steep: 0 } };
    const l = redFlags({ ...h, ...x }, o); expect(l.map((f) => f.lvl)).toEqual([...l.map((f) => f.lvl)].sort((a, b) => b - a));
    for (const t of ['2 illegal plotting cases near', 'Farm land in plan', 'Disputed project near', 'Power of attorney', 'Low land by river', 'Too cheap', 'Old advert']) expect(names(x, o)).toContain(t);
    expect(l.filter((f) => /Disputed/.test(f.t))).toHaveLength(1);
  });
  it('still asks about farm land in the plan when the colony is on the list', () => { const l = redFlags({ ...h, ap: [{}], around: { ...h.around, use: { home: 10, farm: 90 } } }); expect(l).toHaveLength(1); expect(l[0].why).toMatch(/land-use change order/); });
  it('says when only the seller claims approval', () => expect(names({ appr: ['saysM'] })).toBe('Approval: seller’s word only'));
});

describe('rates and distances', () => {
  const flat = (price, o = {}) => ({ kind: 'flat', deal: 'buy', price, built: 1000, area: 'Jakhan, Rajpur Road', lat: 30.36, lng: 78.06, dealer: `d${price}`, ...o });
  it('uses gaj for land and square feet for homes', () => { expect(unitRate({ kind: 'plot', deal: 'buy', rate: 30000 })).toEqual({ v: 30000, unit: 'gaj' }); expect(unitRate(flat(6e6))).toEqual({ v: 6000, unit: 'sq ft' }); expect(unitRate({ kind: 'house', deal: 'buy', price: 9e6, plot: 900 })).toEqual({ v: 90000, unit: 'gaj of land' }); });
  it('counts one offer once and needs three', () => { expect(typical([flat(5e6), flat(5e6), flat(6e6)])).toEqual([]); expect(typical([flat(5e6), flat(6e6), flat(7e6)])[0]).toMatchObject({ key: 'flat', n: 3, mid: 6000 }); });
  const six = [5, 5.5, 6, 6.2, 6.5, 7].map((v) => flat(v * 1e6));
  it('compares with the same locality', () => { const r = ratesBook(six)(flat(9.3e6)); expect(r.label).toBe('in Jakhan'); expect(r.from).toBe(6); expect(r.gap).toBe(50); });
  it('looks 2 km around when the locality has too few, and does not judge a long road by its name', () => {
    expect(ratesBook(six)(flat(6.2e6, { area: 'New Place' }))).toMatchObject({ label: 'within 2 km', gap: 0 });
    expect(ratesBook(six, ['Jakhan'])(flat(9e6, { loc: 'area' }))).toMatchObject({ long: true, gap: null });
  });
  it('gives no verdict when rates lie too far apart', () => expect(ratesBook([2, 2.1, 6, 9, 15, 16].map((v) => flat(v * 1e6)))(flat(6e6)).gap).toBeNull());
  it('takes road km where measured and says when it is a straight line', () => {
    const reach = { places: [['clock', 'Clock Tower', 30.3243, 78.0419]], at: { '30.36,78.06': [6.1] } };
    expect(reachOf(reach, 30.36, 78.06)).toEqual({ km: { clock: 6.1 }, line: false }); expect(reachOf(reach, 30.361, 78.06)).toMatchObject({ line: true }); expect(reachOf(null, 1, 2)).toBeNull();
  });
});
