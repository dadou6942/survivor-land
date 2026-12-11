import { CFG } from './config';
import { FISTS, WEAPONS, WeaponDef, WeaponItem } from './items';
import { Player, newInput } from './types';

export function createPlayer(id: number, name: string, isBot: boolean, skin: string, cloth: string, hat = 'none', outfit = 'plain'): Player {
  return {
    id, name, isBot, skin, cloth, hat, outfit,
    x: 0, y: 0, vx: 0, vy: 0, angle: 0, radius: CFG.PLAYER_RADIUS,
    hp: CFG.MAX_HP, shield: 0, armor: 0,
    state: 'alive', fallT: 0, jumpX: 0, jumpY: 0,
    slots: [null, null, null], sel: 0,
    ammo: { light: 0, medium: 0, heavy: 0, shell: 0, rocket: 0 },
    items: { bandage: 0, medkit: 0, shieldS: 0, shieldL: 0, soda: 0, grenade: 0, smoke: 0, trap: 0 },
    cooldown: 0, reloadT: 0, using: null, rootT: 0, fireLatch: false, boostT: 0,
    swingT: 0, recoilT: 0, muzzleT: 0, hitFlash: 0, stepPhase: 0,
    inWater: false, inBush: false, lastShotAt: -99,
    kills: 0, damageDealt: 0, placement: 0, diedAt: 0, killedBy: '', zoneTickT: 0,
    input: newInput(),
  };
}

export const isLive = (p: Player): boolean => p.state !== 'dead';

export function currentItem(p: Player): WeaponItem | null {
  return p.slots[p.sel];
}

export function currentDef(p: Player): WeaponDef {
  const it = p.slots[p.sel];
  return it ? WEAPONS[it.kind] : FISTS;
}

/** Poids visuel / utilitaire d'une arme, pour que les bots choisissent la meilleure. */
export function weaponScore(it: WeaponItem): number {
  const d = WEAPONS[it.kind];
  const dps = d.dmg * d.pellets * d.rate * (1 + it.rarity * 0.14);
  const reach = d.melee ? 0.35 : 1 + d.range / 1500;
  return dps * reach;
}
