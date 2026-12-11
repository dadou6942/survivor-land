import { Rng } from '../util/rng';

export type WeaponKind =
  | 'pistol' | 'smg' | 'ar' | 'sniper' | 'shotgun' | 'revolver' | 'lmg' | 'crossbow' | 'rocket'
  | 'bat' | 'knife' | 'pan' | 'katana';
export type AmmoType = 'light' | 'medium' | 'heavy' | 'shell' | 'rocket';
export type ConsumableKind = 'bandage' | 'medkit' | 'shieldS' | 'shieldL' | 'soda' | 'grenade' | 'smoke' | 'trap';
export type Rarity = 0 | 1 | 2 | 3 | 4;

export const RARITY_NAMES = ['Commun', 'Peu commun', 'Rare', 'Épique', 'Légendaire'] as const;
export const RARITY_COLORS = ['#a9b0b7', '#4cd964', '#3b9bff', '#b05cff', '#ff9f1a'] as const;
/** Lettre de rareté : la rareté ne repose pas uniquement sur la couleur. */
export const RARITY_SHORT = ['C', 'PC', 'R', 'É', 'L'] as const;
/** Multiplicateur de dégâts par rareté. */
export const RARITY_DMG = [1, 1.12, 1.25, 1.4, 1.6] as const;

export interface WeaponDef {
  kind: WeaponKind;
  name: string;
  melee: boolean;
  ammo: AmmoType | null;
  /** Dégâts par projectile (ou par coup en mêlée). */
  dmg: number;
  /** Coups par seconde. */
  rate: number;
  mag: number;
  reload: number;
  /** Vitesse du projectile (px/s). */
  speed: number;
  /** Portée max (px) ; en mêlée : portée du coup. */
  range: number;
  /** Dispersion totale en degrés. */
  spread: number;
  pellets: number;
  auto: boolean;
  /** Multiplicateur de vitesse de déplacement quand l'arme est en main. */
  moveMul: number;
  /** Intensité du tremblement caméra / recul visuel. */
  kick: number;
  /** Ouverture de l'arc de frappe en degrés (mêlée). */
  arc: number;
  /** Longueur visuelle de l'arme. */
  length: number;
  color: string;
  /** Distance de combat que préfèrent les bots. */
  ideal: number;
  /** Rayon d'explosion à l'impact (lance-roquettes). */
  explode?: number;
  /** Tir silencieux : ne trahit pas la position (arbalète). */
  silent?: boolean;
}

export const WEAPONS: Record<WeaponKind, WeaponDef> = {
  pistol: {
    kind: 'pistol', name: 'Pistolet', melee: false, ammo: 'light', dmg: 11, rate: 4.2, mag: 12, reload: 1.2,
    speed: 1150, range: 620, spread: 2.5, pellets: 1, auto: false, moveMul: 1, kick: 1.2, arc: 0, length: 20, color: '#8a9099', ideal: 300,
  },
  smg: {
    kind: 'smg', name: 'Mitraillette', melee: false, ammo: 'light', dmg: 6.5, rate: 13, mag: 30, reload: 1.7,
    speed: 1100, range: 500, spread: 6, pellets: 1, auto: true, moveMul: 0.98, kick: 1.1, arc: 0, length: 26, color: '#5d6770', ideal: 230,
  },
  ar: {
    kind: 'ar', name: "Fusil d'assaut", melee: false, ammo: 'medium', dmg: 12, rate: 7, mag: 30, reload: 2.1,
    speed: 1400, range: 820, spread: 3.2, pellets: 1, auto: true, moveMul: 0.95, kick: 1.8, arc: 0, length: 34, color: '#4a5a3c', ideal: 380,
  },
  sniper: {
    kind: 'sniper', name: 'Sniper', melee: false, ammo: 'heavy', dmg: 70, rate: 0.85, mag: 5, reload: 2.8,
    speed: 2600, range: 1500, spread: 0.4, pellets: 1, auto: false, moveMul: 0.9, kick: 6, arc: 0, length: 44, color: '#2f3a44', ideal: 700,
  },
  shotgun: {
    kind: 'shotgun', name: 'Fusil à pompe', melee: false, ammo: 'shell', dmg: 8, rate: 1.15, mag: 6, reload: 2.3,
    speed: 1000, range: 340, spread: 16, pellets: 8, auto: false, moveMul: 0.95, kick: 4.5, arc: 0, length: 32, color: '#7a4b2a', ideal: 140,
  },
  revolver: {
    kind: 'revolver', name: 'Revolver', melee: false, ammo: 'medium', dmg: 30, rate: 1.7, mag: 6, reload: 2.2,
    speed: 1500, range: 760, spread: 1.4, pellets: 1, auto: false, moveMul: 1, kick: 3.4, arc: 0, length: 24, color: '#9aa3ad', ideal: 360,
  },
  lmg: {
    kind: 'lmg', name: 'Mitrailleuse lourde', melee: false, ammo: 'medium', dmg: 8, rate: 10, mag: 60, reload: 4,
    speed: 1300, range: 720, spread: 9, pellets: 1, auto: true, moveMul: 0.84, kick: 1.6, arc: 0, length: 40, color: '#3d4436', ideal: 340,
  },
  crossbow: {
    kind: 'crossbow', name: 'Arbalète', melee: false, ammo: 'heavy', dmg: 58, rate: 0.9, mag: 1, reload: 1.5,
    speed: 1150, range: 1000, spread: 0.5, pellets: 1, auto: false, moveMul: 0.97, kick: 2.2, arc: 0, length: 30, color: '#7a5230', ideal: 520,
    silent: true,
  },
  rocket: {
    kind: 'rocket', name: 'Lance-roquettes', melee: false, ammo: 'rocket', dmg: 80, rate: 0.55, mag: 1, reload: 2.8,
    speed: 720, range: 900, spread: 1, pellets: 1, auto: false, moveMul: 0.86, kick: 7, arc: 0, length: 42, color: '#4f6b3a', ideal: 430,
    explode: 125,
  },
  bat: {
    kind: 'bat', name: 'Batte', melee: true, ammo: null, dmg: 30, rate: 1.7, mag: 0, reload: 0,
    speed: 0, range: 70, spread: 0, pellets: 1, auto: true, moveMul: 1.02, kick: 2.2, arc: 110, length: 34, color: '#c8964f', ideal: 48,
  },
  knife: {
    kind: 'knife', name: 'Couteau', melee: true, ammo: null, dmg: 18, rate: 3.2, mag: 0, reload: 0,
    speed: 0, range: 56, spread: 0, pellets: 1, auto: true, moveMul: 1.08, kick: 1.2, arc: 90, length: 20, color: '#cfd8dc', ideal: 40,
  },
  pan: {
    kind: 'pan', name: 'Poêle', melee: true, ammo: null, dmg: 38, rate: 1.25, mag: 0, reload: 0,
    speed: 0, range: 62, spread: 0, pellets: 1, auto: true, moveMul: 1, kick: 3, arc: 100, length: 30, color: '#3b3f44', ideal: 46,
  },
  katana: {
    kind: 'katana', name: 'Katana', melee: true, ammo: null, dmg: 32, rate: 2.1, mag: 0, reload: 0,
    speed: 0, range: 80, spread: 0, pellets: 1, auto: true, moveMul: 1.06, kick: 2, arc: 120, length: 40, color: '#dfe6ea', ideal: 56,
  },
};

export const FISTS: WeaponDef = {
  kind: 'knife', name: 'Poings', melee: true, ammo: null, dmg: 5, rate: 2.4, mag: 0, reload: 0,
  speed: 0, range: 44, spread: 0, pellets: 1, auto: true, moveMul: 1.06, kick: 0.6, arc: 80, length: 0, color: '#ffd9b3', ideal: 34,
};

export const AMMO_INFO: Record<AmmoType, { name: string; color: string; max: number }> = {
  light: { name: 'Munitions légères', color: '#f4d03f', max: 180 },
  medium: { name: 'Munitions moyennes', color: '#58d68d', max: 150 },
  heavy: { name: 'Munitions lourdes', color: '#ec7063', max: 40 },
  shell: { name: 'Cartouches', color: '#e67e22', max: 36 },
  rocket: { name: 'Roquettes', color: '#ff7b54', max: 6 },
};

export interface ConsumableDef {
  kind: ConsumableKind;
  name: string;
  /** Durée d'utilisation (s). */
  time: number;
  max: number;
  color: string;
  icon: string;
}

export const CONSUMABLES: Record<ConsumableKind, ConsumableDef> = {
  bandage: { kind: 'bandage', name: 'Bandage', time: 2.0, max: 10, color: '#f5f5f5', icon: '✚' },
  medkit: { kind: 'medkit', name: 'Kit de soin', time: 4.5, max: 3, color: '#ff5d5d', icon: '✚' },
  shieldS: { kind: 'shieldS', name: 'Petit bouclier', time: 2.0, max: 5, color: '#6cb8ff', icon: '◆' },
  shieldL: { kind: 'shieldL', name: 'Grand bouclier', time: 3.5, max: 3, color: '#2f7bff', icon: '◆' },
  soda: { kind: 'soda', name: 'Boisson énergisante', time: 1.2, max: 3, color: '#ffcf3a', icon: '⚡' },
  grenade: { kind: 'grenade', name: 'Grenade', time: 0, max: 6, color: '#9bc24f', icon: '●' },
  smoke: { kind: 'smoke', name: 'Fumigène', time: 0, max: 4, color: '#c9d1d9', icon: '☁' },
  trap: { kind: 'trap', name: 'Piège', time: 0, max: 4, color: '#e0a860', icon: '✸' },
};

/** Durée de l'effet de la boisson énergisante (vitesse + régénération). */
export const SODA_TIME = 8;

export const ARMOR_REDUCTION = [0, 0.12, 0.22, 0.32] as const;
export const ARMOR_NAMES = ['Aucune', 'Gilet léger', 'Gilet renforcé', 'Gilet lourd'] as const;

export interface WeaponItem {
  kind: WeaponKind;
  rarity: Rarity;
  mag: number;
}

export type LootItem =
  | { type: 'weapon'; weapon: WeaponItem }
  | { type: 'ammo'; ammo: AmmoType; amount: number }
  | { type: 'consumable'; kind: ConsumableKind; count: number }
  | { type: 'armor'; level: 1 | 2 | 3 };

export interface LootPile {
  id: number;
  x: number;
  y: number;
  item: LootItem;
  age: number;
}

export function weaponDamage(w: WeaponItem): number {
  return WEAPONS[w.kind].dmg * RARITY_DMG[w.rarity];
}

export function lootName(item: LootItem): string {
  switch (item.type) {
    case 'weapon': return `${WEAPONS[item.weapon.kind].name} (${RARITY_NAMES[item.weapon.rarity].toLowerCase()})`;
    case 'ammo': return `${AMMO_INFO[item.ammo].name} ×${item.amount}`;
    case 'consumable': return item.count > 1 ? `${CONSUMABLES[item.kind].name} ×${item.count}` : CONSUMABLES[item.kind].name;
    case 'armor': return ARMOR_NAMES[item.level];
  }
}

export function lootColor(item: LootItem): string {
  switch (item.type) {
    case 'weapon': return RARITY_COLORS[item.weapon.rarity];
    case 'ammo': return AMMO_INFO[item.ammo].color;
    case 'consumable': return CONSUMABLES[item.kind].color;
    case 'armor': return item.level === 3 ? RARITY_COLORS[3] : item.level === 2 ? RARITY_COLORS[2] : RARITY_COLORS[1];
  }
}

const RARITY_WEIGHTS: Record<number, number[]> = {
  0: [60, 28, 10, 2, 0],
  1: [48, 30, 16, 5, 1],
  2: [34, 32, 22, 9, 3],
  3: [22, 30, 28, 14, 6],
};

function rollRarity(rng: Rng, tier: number): Rarity {
  const w = RARITY_WEIGHTS[Math.min(3, Math.max(0, tier))];
  let total = 0;
  for (const v of w) total += v;
  let r = rng.next() * total;
  for (let i = 0; i < w.length; i++) {
    r -= w[i];
    if (r < 0) return i as Rarity;
  }
  return 0;
}

const WEAPON_WEIGHTS: Record<WeaponKind, number> = {
  pistol: 13, smg: 13, ar: 13, shotgun: 13, sniper: 5, revolver: 7, lmg: 3, crossbow: 4, rocket: 2,
  bat: 7, knife: 7, pan: 5, katana: 4,
};

export function makeWeapon(kind: WeaponKind, rarity: Rarity): WeaponItem {
  return { kind, rarity, mag: WEAPONS[kind].mag };
}

function rollAmmo(rng: Rng): LootItem {
  const ammo = rng.weighted<AmmoType>({ light: 33, medium: 34, shell: 19, heavy: 12, rocket: 2 });
  const base: Record<AmmoType, number> = { light: 30, medium: 30, heavy: 8, shell: 8, rocket: 2 };
  return { type: 'ammo', ammo, amount: Math.max(1, Math.round(base[ammo] * rng.range(0.7, 1.4))) };
}

/** Tire un objet de butin. `tier` 0 = extérieur, 3 = grande bâtisse. */
export function generateLoot(rng: Rng, tier: number, source: 'floor' | 'crate' | 'barrel' = 'floor'): LootItem {
  const weights =
    source === 'barrel'
      ? { weapon: 4, ammo: 40, heal: 28, shield: 8, armor: 2, throwable: 18 }
      : { weapon: 32, ammo: 24, heal: 16, shield: 10, armor: 5, throwable: 13 };
  const cat = rng.weighted(weights);
  switch (cat) {
    case 'weapon': {
      const kind = rng.weighted<WeaponKind>(WEAPON_WEIGHTS);
      return { type: 'weapon', weapon: makeWeapon(kind, rollRarity(rng, tier + (source === 'crate' ? 1 : 0))) };
    }
    case 'ammo':
      return rollAmmo(rng);
    case 'heal':
      if (rng.chance(0.16)) return { type: 'consumable', kind: 'soda', count: 1 };
      return rng.chance(0.28 + tier * 0.05)
        ? { type: 'consumable', kind: 'medkit', count: 1 }
        : { type: 'consumable', kind: 'bandage', count: rng.int(2, 4) };
    case 'shield':
      return rng.chance(0.25 + tier * 0.06)
        ? { type: 'consumable', kind: 'shieldL', count: 1 }
        : { type: 'consumable', kind: 'shieldS', count: rng.int(1, 2) };
    case 'armor': {
      const r = rollRarity(rng, tier);
      const level = (r >= 3 ? 3 : r >= 1 ? 2 : 1) as 1 | 2 | 3;
      return { type: 'armor', level };
    }
    default: {
      const kind = rng.weighted<'grenade' | 'smoke' | 'trap'>({ grenade: 52, smoke: 22, trap: 26 });
      return { type: 'consumable', kind, count: rng.int(1, 2) };
    }
  }
}

/** Contenu d'une caisse de ravitaillement : du matériel rare. */
export function supplyLoot(rng: Rng): LootItem[] {
  const kinds: WeaponKind[] = ['ar', 'sniper', 'lmg', 'rocket', 'shotgun', 'revolver', 'crossbow'];
  const kind = kinds[Math.floor(rng.next() * kinds.length)];
  const out: LootItem[] = [
    { type: 'weapon', weapon: makeWeapon(kind, rng.chance(0.4) ? 4 : 3) },
    { type: 'consumable', kind: 'shieldL', count: 1 },
    { type: 'consumable', kind: rng.chance(0.5) ? 'medkit' : 'soda', count: 1 },
  ];
  const ammo = WEAPONS[kind].ammo;
  if (ammo) out.push({ type: 'ammo', ammo, amount: ammo === 'rocket' ? 4 : ammo === 'heavy' || ammo === 'shell' ? 12 : 60 });
  if (rng.chance(0.45)) out.push({ type: 'armor', level: 3 });
  return out;
}
