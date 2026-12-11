import { describe, expect, it } from 'vitest';
import { arm, duel, run } from './helpers';
import { CFG } from '../src/game/config';
import { CONSUMABLES, SODA_TIME, WEAPONS, supplyLoot } from '../src/game/items';
import { createPlayer } from '../src/game/player';
import { BotBrain } from '../src/game/bot';
import { HATS, OUTFITS, isUnlocked } from '../src/game/cosmetics';
import { STRIKE_RADIUS } from '../src/game/events';
import type { GameEvent, Player } from '../src/game/types';
import { World } from '../src/game/world';
import { Rng } from '../src/util/rng';

/** Comme run(), mais garde les évènements émis. */
function runCollect(w: World, seconds: number, dt = 1 / 60): GameEvent[] {
  const out: GameEvent[] = [];
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) {
    w.update(dt);
    out.push(...w.events);
    w.events.length = 0;
  }
  return out;
}

/** Ajoute un troisième joueur immobile au monde. */
function addPlayer(w: World, x: number, y: number): Player {
  const p = createPlayer(w.id(), 'Témoin', true, '#f1c27d', '#3a86ff');
  p.state = 'alive';
  p.x = x;
  p.y = y;
  w.players.push(p);
  return p;
}

const fireOnce = (w: World, p: Player): void => {
  p.input.fire = true;
  run(w, 0.05);
  p.input.fire = false;
};

describe('nouvelles armes', () => {
  it('la roquette explose au contact et blesse aussi autour', () => {
    const { w, a, b } = duel(320);
    arm(a, 'rocket');
    const c = addPlayer(w, b.x + 10, b.y + 70);
    a.input.fire = true;
    const ev = runCollect(w, 0.05);
    a.input.fire = false;
    ev.push(...runCollect(w, 0.8));
    expect(ev.some((e) => e.type === 'explosion')).toBe(true);
    expect(b.hp).toBeLessThan(100 - WEAPONS.rocket.dmg * 0.5);
    expect(c.hp).toBeLessThan(100);
    expect(a.hp).toBe(100);
    expect(a.ammo.rocket).toBe(100);
    expect(a.slots[0]!.mag).toBe(0);
  });

  it("l'arbalète est silencieuse (le tireur ne se dévoile pas)", () => {
    const { w, a, b } = duel(300);
    arm(a, 'crossbow');
    fireOnce(w, a);
    run(w, 0.5);
    expect(b.hp).toBeCloseTo(100 - WEAPONS.crossbow.dmg, 0);
    expect(a.lastShotAt).toBe(-99);
    expect(a.muzzleT).toBe(0);
    // une arme normale, elle, se fait repérer
    const d2 = duel(300);
    arm(d2.a, 'revolver');
    fireOnce(d2.w, d2.a);
    expect(d2.a.lastShotAt).toBeGreaterThan(0);
  });

  it('le katana frappe au corps à corps', () => {
    const { w, a, b } = duel(60);
    arm(a, 'katana');
    fireOnce(w, a);
    run(w, 0.2);
    expect(b.hp).toBeCloseTo(100 - WEAPONS.katana.dmg, 0);
  });

  it('la mitrailleuse lourde a un grand chargeur et ralentit', () => {
    expect(WEAPONS.lmg.mag).toBeGreaterThanOrEqual(50);
    expect(WEAPONS.lmg.moveMul).toBeLessThan(WEAPONS.ar.moveMul);
    const { w, a, b } = duel(250);
    arm(a, 'lmg');
    a.input.fire = true;
    run(w, 1);
    a.input.fire = false;
    run(w, 0.4);
    expect(a.slots[0]!.mag).toBeLessThan(WEAPONS.lmg.mag - 5);
    expect(b.hp).toBeLessThan(100);
  });
});

describe('fumigène', () => {
  it('crée un nuage qui coupe la vue puis se dissipe', () => {
    const { w, a, b } = duel(400);
    a.items.smoke = 1;
    a.input.aimDist = 200;
    a.input.use = 'smoke';
    run(w, 1.5);
    expect(a.items.smoke).toBe(0);
    expect(w.smokes.length).toBe(1);
    expect(w.smokeBlocks(a.x, a.y, b.x, b.y)).toBe(true);
    expect(w.inSmoke(a.x + 200, a.y)).toBe(true);
    expect(w.inSmoke(b.x, b.y)).toBe(false);
    expect(b.hp).toBe(100); // ne blesse personne
    run(w, CFG.SMOKE_TIME);
    expect(w.smokes.length).toBe(0);
    expect(w.smokeBlocks(a.x, a.y, b.x, b.y)).toBe(false);
  });

  it("un bot ne repère pas un joueur caché derrière la fumée", () => {
    const see = (smoke: boolean): Player | null => {
      const { w, a, b } = duel(420);
      arm(b, 'ar');
      const brain = new BotBrain(b, w, new Rng(3));
      w.brains = [brain];
      if (smoke) w.smokes.push({ id: w.id(), x: (a.x + b.x) / 2, y: a.y, r: CFG.SMOKE_RADIUS, t: 2, life: 30 });
      run(w, 0.3);
      return (brain as unknown as { target: Player | null }).target;
    };
    expect(see(false)).not.toBeNull();
    expect(see(true)).toBeNull();
  });
});

describe('boisson énergisante', () => {
  it('accélère et régénère la santé pendant quelques secondes', () => {
    const { w, b } = duel(300);
    b.items.soda = 1;
    b.hp = 50;
    b.input.use = 'soda';
    run(w, CONSUMABLES.soda.time + 0.05);
    expect(b.items.soda).toBe(0);
    expect(b.boostT).toBeGreaterThan(SODA_TIME - 0.2);
    const hp0 = b.hp;
    run(w, 2);
    expect(b.hp).toBeGreaterThan(hp0 + 3.5);
    // plus rapide qu'un joueur normal sur la même durée
    const speed = (boost: boolean): number => {
      const d = duel(300);
      d.a.boostT = boost ? 5 : 0;
      d.a.input.moveY = 1;
      const y0 = d.a.y;
      run(d.w, 0.5);
      return Math.abs(d.a.y - y0);
    };
    expect(speed(true)).toBeGreaterThan(speed(false) * 1.15);
  });

  it("ne se boit pas quand l'effet est déjà actif", () => {
    const { w, b } = duel(300);
    b.items.soda = 2;
    b.boostT = 5;
    expect(w.canUse(b, 'soda')).toBe(false);
    b.boostT = 1;
    expect(w.canUse(b, 'soda')).toBe(true);
  });
});

describe('évènements aléatoires', () => {
  it('le ravitaillement atterrit, écrase ce qui est dessous et contient du matériel rare', () => {
    const { w, a, b } = duel(300);
    const x = b.x;
    const y = b.y;
    w.director.drops.push({ id: w.id(), x, y, fall: 0.3, crate: null });
    const ev = runCollect(w, 0.5);
    const drop = w.director.drops[0];
    expect(drop.crate).not.toBeNull();
    expect(drop.crate!.kind).toBe('supply');
    expect(ev.some((e) => e.type === 'supplyLanded')).toBe(true);
    expect(b.hp).toBe(40); // écrasé (60 dégâts)
    expect(a.hp).toBe(100);
    expect(w.director.nearestCrate(a.x, a.y, 900)).toBe(drop.crate);

    const before = w.loot.length;
    w.damageObstacle(drop.crate!, 999, x, y);
    run(w, 0.1);
    const dropped = w.loot.slice(before).map((l) => l.item);
    expect(dropped.length).toBeGreaterThanOrEqual(3);
    expect(dropped.some((it) => it.type === 'weapon' && it.weapon.rarity >= 3)).toBe(true);
    expect(w.director.drops.length).toBe(0);
  });

  it('la frappe aérienne prévient puis bombarde la zone', () => {
    const { w, a, b } = duel(560);
    w.director.strikes.push({ id: w.id(), x: b.x, y: b.y, r: STRIKE_RADIUS, warn: 0.5, left: 4, next: 0 });
    expect(w.director.dangerAt(b.x, b.y)).not.toBeNull();
    expect(w.director.dangerAt(a.x, a.y)).toBeNull();
    run(w, 0.4);
    expect(b.hp).toBe(100); // pendant l'alerte, rien ne tombe
    const ev = runCollect(w, 4.5);
    expect(ev.filter((e) => e.type === 'explosion').length).toBeGreaterThanOrEqual(6);
    expect(b.hp + b.shield).toBeLessThan(100);
    expect(a.hp).toBe(100);
    expect(w.director.strikes.length).toBe(0);
  });

  it('un ravitaillement est largué au cours de la partie (et jamais en mode test)', () => {
    const w = new World({ seed: 21, playerCount: 20, withHuman: false, skipPlane: true });
    w.brains = [];
    const ev = runCollect(w, 100, 1 / 30);
    const banners = ev.filter((e) => e.type === 'banner' && e.text.startsWith('Ravitaillement'));
    expect(banners.length).toBe(1);
    expect(w.director.drops.length).toBe(1);
    const quiet = duel(300).w;
    run(quiet, 100, 1 / 30);
    expect(quiet.director.drops.length + quiet.director.strikes.length).toBe(0);
  });

  it('le butin de ravitaillement est toujours épique ou légendaire', () => {
    const rng = new Rng(9);
    for (let i = 0; i < 40; i++) {
      const items = supplyLoot(rng);
      const weapons = items.filter((it) => it.type === 'weapon');
      expect(weapons.length).toBe(1);
      expect(weapons[0].type === 'weapon' && weapons[0].weapon.rarity >= 3).toBe(true);
    }
  });
});

describe('accessoires', () => {
  const zero = { games: 0, wins: 0, top5: 0, kills: 0, bestKills: 0 };

  it('les accessoires de base sont disponibles dès le départ', () => {
    expect(HATS.filter((h) => isUnlocked(h, zero)).map((h) => h.id)).toEqual(['none', 'cap', 'beanie', 'bandana']);
    expect(OUTFITS.filter((o) => isUnlocked(o, zero)).map((o) => o.id)).toEqual(['plain', 'stripes']);
  });

  it('les statistiques débloquent les autres', () => {
    const crown = HATS.find((h) => h.id === 'crown')!;
    const viking = HATS.find((h) => h.id === 'viking')!;
    expect(isUnlocked(crown, { ...zero, wins: 1 })).toBe(true);
    expect(isUnlocked(viking, { ...zero, bestKills: 4 })).toBe(false);
    expect(isUnlocked(viking, { ...zero, bestKills: 5 })).toBe(true);
    for (const c of [...HATS, ...OUTFITS]) if (c.need) expect(c.hint).toBeTruthy();
  });
});
