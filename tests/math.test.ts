import { describe, expect, it } from 'vitest';
import { angleDiff, clamp, formatTime } from '../src/util/math';
import { Rng } from '../src/util/rng';
import { pushCircleOutOfRect, segCircleT, segRectT } from '../src/util/geom';

describe('math', () => {
  it('clamp borne les valeurs', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(2, 0, 3)).toBe(2);
  });

  it('angleDiff retourne le chemin le plus court', () => {
    expect(angleDiff(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2);
    expect(angleDiff(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2);
    expect(angleDiff(-Math.PI + 0.1, Math.PI - 0.1)).toBeCloseTo(-0.2);
  });

  it('formatTime formate en m:ss', () => {
    expect(formatTime(65)).toBe('1:05');
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(9.2)).toBe('0:10');
  });
});

describe('Rng', () => {
  it('est déterministe pour une même graine', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    for (let i = 0; i < 20; i++) expect(a.next()).toBe(b.next());
  });

  it('range et int respectent leurs bornes', () => {
    const r = new Rng(1);
    for (let i = 0; i < 500; i++) {
      const v = r.range(3, 7);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThan(7);
      const n = r.int(2, 4);
      expect([2, 3, 4]).toContain(n);
    }
  });
});

describe('géométrie', () => {
  it('segCircleT détecte une intersection', () => {
    expect(segCircleT(0, 0, 100, 0, 50, 0, 10)).toBeCloseTo(0.4);
    expect(segCircleT(0, 0, 100, 0, 50, 30, 10)).toBe(-1);
    expect(segCircleT(0, 0, 10, 0, 50, 0, 10)).toBe(-1);
  });

  it('segRectT détecte une intersection', () => {
    expect(segRectT(0, 5, 100, 5, 40, 0, 20, 10)).toBeCloseTo(0.4);
    expect(segRectT(0, 50, 100, 50, 40, 0, 20, 10)).toBe(-1);
    expect(segRectT(50, -20, 50, 20, 40, 0, 20, 10)).toBeCloseTo(0.5);
  });

  it('pushCircleOutOfRect repousse le cercle', () => {
    const out = { x: 0, y: 0 };
    expect(pushCircleOutOfRect(48, 5, 10, 50, 0, 20, 20, out)).toBe(true);
    expect(out.x).toBeCloseTo(40);
    expect(pushCircleOutOfRect(0, 0, 10, 50, 0, 20, 20, out)).toBe(false);
  });
});
