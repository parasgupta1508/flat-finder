import { describe, expect, it } from 'vitest';
import { isStudentArea, lifeAt, quality, toLine } from './life.js';

const life = { places: { school: [[30.31, 78, 'Far School'], [30.301, 78, 'Near School']], university: [[30.302, 78, 'U'], [30.303, 78, 'V']], hostel: [[30.301, 78, '']], food: [[30.3, 78, 'Cafe'], [30.5, 78, 'Far']] }, jams: [{ name: 'Chowk', at: [30.3, 78.01] }, { name: 'Road', at: [30.4, 78], line: [[78, 30.305], [78.02, 30.305]] }], rail: [] };
describe('daily life', () => {
  it('finds the nearest of each kind', () => { const l = lifeAt(life, 30.3, 78); expect(l.near.school[1]).toBe('Near School'); expect(Math.round(l.near.school[0])).toBe(111); expect(l.near.mall).toBeUndefined(); expect(l.food).toBe(1); });
  it('counts colleges twice to spot a student area', () => { const l = lifeAt(life, 30.3, 78); expect(l.student).toBe(5); expect(isStudentArea(l)).toBe(true); expect(isStudentArea(lifeAt(life, 30.4, 78))).toBe(false); });
  it('measures a jam along its road, not only at its start', () => { expect(Math.round(lifeAt(life, 30.3, 78.005).jam[0] / 10)).toBe(48); expect(Math.round(toLine(30.305, 78.01, life.jams[1].line))).toBe(0); });
  it('scores six sides, each with its facts, and drops calm by a jam or a power line', () => {
    const l = lifeAt(life, 30.3, 78), q = quality(l, { hills: 12, river: 200, low: 0, near: { road: 200, power: 3000, waste: 9000, industry: 9000 } }, 3), side = (x, n) => x.find((s) => s.name === n).score;
    expect(q.map((x) => x.name)).toEqual(['Daily needs', 'Health', 'Study', 'Getting around', 'Calm and safe', 'Nature and views']);
    expect(q.every((x) => x.score >= 0 && x.score <= 100)).toBe(true);
    const bad = quality(l, { hills: 12, river: 200, low: 40, near: { road: 200, power: 50, waste: 9000, industry: 9000 } }, 3);
    expect(side(bad, 'Calm and safe')).toBeLessThan(side(q, 'Calm and safe'));
    expect(bad[4].facts.join()).toMatch(/high-voltage line 50 m/);
  });
});
