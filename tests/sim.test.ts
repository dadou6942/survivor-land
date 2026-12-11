import { describe, expect, it } from 'vitest';
import { World } from '../src/game/world';
import { Rng } from '../src/util/rng';
import { generateLoot } from '../src/game/items';

function simulate(seed: number): { w: World; time: number } {
  const w = new World({ seed, withHuman: false });
  const dt = 1 / 30;
  let t = 0;
  while (!w.over && t < 900) {
    w.update(dt);
    w.events.length = 0;
    t += dt;
    for (const p of w.players) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.hp)) throw new Error(`NaN pour ${p.name} à t=${t}`);
      if (p.state === 'alive' || p.state === 'falling') {
        if (p.x < 0 || p.y < 0 || p.x > w.map.size || p.y > w.map.size) throw new Error(`${p.name} hors carte`);
      }
    }
  }
  return { w, time: t };
}

describe('simulation complète (30 bots)', () => {
  for (const seed of [1, 2, 3, 4]) {
    it(`la partie ${seed} se termine avec un seul vainqueur`, () => {
      const { w, time } = simulate(seed);
      expect(w.over).toBe(true);
      expect(w.winner).not.toBeNull();
      expect(w.aliveCount()).toBe(1);
      expect(w.winner!.placement).toBe(1);
      expect(time).toBeGreaterThan(40);
      // les classements sont une permutation de 1..N
      const ranks = w.players.map((p) => p.placement).sort((a, b) => a - b);
      expect(ranks).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
      // il y a eu de vrais combats et de la tempête
      expect(w.players.reduce((a, p) => a + p.kills, 0)).toBeGreaterThan(5);
      expect(w.players.reduce((a, p) => a + p.damageDealt, 0)).toBeGreaterThan(500);
    });
  }
});

describe('fins de partie', () => {
  it('la tempête ne décide pas des parties : les bots rentrent dans la zone', () => {
    let deaths = 0;
    let storm = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const w = new World({ seed, withHuman: false });
      for (let t = 0; !w.over && t < 900; t += 1 / 30) {
        w.update(1 / 30);
        for (const e of w.events) {
          if (e.type !== 'kill') continue;
          deaths++;
          if (e.weapon === 'Tempête') storm++;
        }
        w.events.length = 0;
      }
    }
    // avant correction : 28 % des morts, des bots bloqués dans les portes pendant une minute
    expect(storm / deaths).toBeLessThan(0.1);
  });
});

describe('table de butin', () => {
  it('les grandes bâtisses donnent de meilleures raretés que l\'extérieur', () => {
    const avg = (tier: number): number => {
      const rng = new Rng(77);
      let sum = 0;
      let n = 0;
      for (let i = 0; i < 4000; i++) {
        const it = generateLoot(rng, tier);
        if (it.type === 'weapon') {
          sum += it.weapon.rarity;
          n++;
        }
      }
      return sum / n;
    };
    expect(avg(3)).toBeGreaterThan(avg(0) + 0.4);
  });
});
