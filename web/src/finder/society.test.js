import { describe, expect, it } from 'vitest';
import { buildSocieties, cleanContacts, dealersNear, socKey, NO_FACETS, passes, firmRows, sortDealers } from './society.js';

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
