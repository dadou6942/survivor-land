import { describe, expect, it } from 'vitest';
import { applyResult, emptyStats } from '../src/ui/stats';
import { World } from '../src/game/world';

describe('statistiques locales', () => {
  it('cumule les parties et détecte les records', () => {
    const s = emptyStats();
    expect(applyResult(s, { rank: 12, total: 30, kills: 1, damage: 80, time: 90, win: false })).toEqual([]);
    const rec = applyResult(s, { rank: 1, total: 30, kills: 5, damage: 400, time: 260, win: true });
    expect(rec).toEqual(['éliminations', 'dégâts', 'classement', 'survie']);
    expect(s.games).toBe(2);
    expect(s.wins).toBe(1);
    expect(s.top5).toBe(1);
    expect(s.kills).toBe(6);
    expect(s.bestRank).toBe(1);
    expect(s.history[0].win).toBe(true);
  });

  it('ne garde que les 10 dernières parties', () => {
    const s = emptyStats();
    for (let i = 0; i < 15; i++) applyResult(s, { rank: 20, total: 30, kills: 0, damage: 0, time: 30, win: false });
    expect(s.history.length).toBe(10);
  });
});

describe('difficulté', () => {
  const avgSkill = (difficulty: 'easy' | 'normal' | 'hard'): number => {
    const w = new World({ seed: 5, withHuman: false, difficulty });
    return w.brains.reduce((a, b) => a + b.skill, 0) / w.brains.length;
  };
  it('les bots faciles visent moins bien que les difficiles', () => {
    expect(avgSkill('easy')).toBeLessThan(avgSkill('normal'));
    expect(avgSkill('normal')).toBeLessThan(avgSkill('hard'));
  });

  it('au plus 4 bots visent le même village', () => {
    const w = new World({ seed: 9, withHuman: false });
    for (const n of w.townDrops.values()) expect(n).toBeLessThanOrEqual(4);
  });

  it('la taille de partie est réglable', () => {
    const w = new World({ seed: 3, withHuman: true, playerCount: 15 });
    expect(w.players.length).toBe(15);
  });
});
