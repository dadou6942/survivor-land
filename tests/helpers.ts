import { World } from '../src/game/world';
import type { Player } from '../src/game/types';
import { makeWeapon, WeaponKind, Rarity, AmmoType } from '../src/game/items';

/** Monde minimal : 2 joueurs au sol, sans IA, face à face en terrain dégagé. */
export function duel(gap = 300, seed = 11): { w: World; a: Player; b: Player } {
  const w = new World({ seed, playerCount: 2, withHuman: false, skipPlane: true, noEvents: true });
  w.brains = [];
  const [a, b] = w.players;
  for (let i = 0; i < 4000; i++) {
    const p = w.map.randomLandPoint(w.rng, 400);
    if (w.map.isWater(p.x, p.y) || w.map.isWater(p.x + gap, p.y)) continue;
    // les deux joueurs dans la zone sûre (sinon la tempête fausse les points de vie)
    if (!w.zone.contains(p.x - 60, p.y) || !w.zone.contains(p.x + gap + 60, p.y)) continue;
    if (!w.map.hasLineOfSight(p.x - 40, p.y, p.x + gap + 40, p.y)) continue;
    let bush = false;
    for (const bu of w.map.bushes) if (Math.hypot(bu.x - p.x, bu.y - p.y) < 120 || Math.hypot(bu.x - p.x - gap, bu.y - p.y) < 120) bush = true;
    if (bush) continue;
    a.x = p.x; a.y = p.y; b.x = p.x + gap; b.y = p.y;
    a.input.aim = 0; b.input.aim = Math.PI;
    a.angle = 0; b.angle = Math.PI;
    break;
  }
  // pas de butin autour (évite les ramassages automatiques de munitions)
  w.loot.length = 0;
  return { w, a, b };
}

export function arm(p: Player, kind: WeaponKind, rarity: Rarity = 0, reserve = 100): void {
  p.slots[0] = makeWeapon(kind, rarity);
  p.sel = 0;
  const ammoType: Partial<Record<WeaponKind, AmmoType>> = {
    pistol: 'light', smg: 'light', ar: 'medium', revolver: 'medium', lmg: 'medium',
    sniper: 'heavy', crossbow: 'heavy', shotgun: 'shell', rocket: 'rocket',
  };
  if (ammoType[kind]) p.ammo[ammoType[kind]] = reserve;
}

export function run(w: World, seconds: number, dt = 1 / 60): void {
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) {
    w.update(dt);
    w.events.length = 0;
  }
}
