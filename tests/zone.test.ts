import { describe, expect, it } from 'vitest';
import { Zone, ZONE_PHASES } from '../src/game/zone';
import { Rng } from '../src/util/rng';
import { World } from '../src/game/world';
import { run } from './helpers';

describe('tempête', () => {
  it('attend, annonce un cercle inclus dans le précédent, puis se referme', () => {
    const z = new Zone(new Rng(3), 3200);
    expect(z.state).toBe('wait');
    const r0 = z.r;
    expect(z.nr).toBeLessThan(r0);
    // le prochain cercle est contenu dans le cercle courant
    expect(Math.hypot(z.nx - z.x, z.ny - z.y) + z.nr).toBeLessThanOrEqual(z.r + 1e-6);
    const events: string[] = [];
    z.update(ZONE_PHASES[0].wait + 0.1, (e) => events.push(e.type));
    expect(z.state).toBe('shrink');
    expect(events).toContain('banner');
    z.update(ZONE_PHASES[0].shrink / 2, () => {});
    expect(z.r).toBeLessThan(r0);
    expect(z.r).toBeGreaterThan(z.nr);
    z.update(ZONE_PHASES[0].shrink, () => {});
    expect(z.phase).toBe(1);
    expect(z.state).toBe('wait');
    expect(z.r).toBeCloseTo(ZONE_PHASES[0].radius, 3);
  });

  it('se réduit à zéro après la dernière phase et ne contient alors plus personne', () => {
    const z = new Zone(new Rng(9), 3200);
    for (let i = 0; i < 2000 && z.state !== 'done'; i++) z.update(1, () => {});
    expect(z.state).toBe('done');
    expect(z.r).toBe(0);
    expect(z.contains(z.x, z.y)).toBe(false);
  });

  it('le rayon ne croît jamais', () => {
    const z = new Zone(new Rng(4), 3200);
    let prev = z.r;
    for (let i = 0; i < 1200; i++) {
      z.update(0.5, () => {});
      expect(z.r).toBeLessThanOrEqual(prev + 1e-9);
      prev = z.r;
    }
  });

  it('inflige des dégâts hors zone et épargne les joueurs à l\'intérieur', () => {
    const w = new World({ seed: 8, playerCount: 2, withHuman: false, skipPlane: true });
    w.brains = [];
    w.loot.length = 0;
    const [a, b] = w.players;
    a.x = w.zone.x;
    a.y = w.zone.y;
    b.x = w.zone.x + w.zone.r + 200;
    b.y = w.zone.y;
    b.x = Math.min(b.x, 3000);
    // force b hors du cercle même près du bord
    if (w.zone.contains(b.x, b.y)) {
      b.x = w.zone.x - w.zone.r - 100;
      b.x = Math.max(b.x, 150);
    }
    const out = !w.zone.contains(b.x, b.y);
    run(w, 3);
    expect(a.hp).toBe(100);
    if (out) expect(b.hp).toBeLessThan(100);
  });
});
