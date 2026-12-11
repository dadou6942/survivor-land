import { AmmoType, ConsumableKind, WeaponItem } from './items';

export type PlayerState = 'plane' | 'falling' | 'alive' | 'dead';

/** Intention d'un joueur pour la frame (remplie par le clavier/souris ou par l'IA). */
export interface PlayerInput {
  moveX: number;
  moveY: number;
  /** Angle de visée (radians). */
  aim: number;
  /** Distance au curseur dans le monde (portée des grenades). */
  aimDist: number;
  /** Gâchette maintenue. */
  fire: boolean;
  /** Actions ponctuelles : consommées par le monde. */
  pickup: boolean;
  reload: boolean;
  /** Emplacement d'arme à sélectionner (0-2) ou -1. */
  slot: number;
  use: ConsumableKind | null;
  jump: boolean;
}

export const newInput = (): PlayerInput => ({
  moveX: 0, moveY: 0, aim: 0, aimDist: 300, fire: false,
  pickup: false, reload: false, slot: -1, use: null, jump: false,
});

export interface Player {
  id: number;
  name: string;
  isBot: boolean;
  skin: string;
  cloth: string;
  /** Accessoire de tête (voir cosmetics.ts). */
  hat: string;
  /** Motif de la tenue. */
  outfit: string;

  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;

  hp: number;
  shield: number;
  armor: number;

  state: PlayerState;
  /** Temps écoulé en chute libre / parachute. */
  fallT: number;
  /** Vitesse de chute (px/s) envoyée par l'avion à l'instant du saut. */
  jumpX: number;
  jumpY: number;

  slots: (WeaponItem | null)[];
  sel: number;
  ammo: Record<AmmoType, number>;
  items: Record<ConsumableKind, number>;

  cooldown: number;
  reloadT: number;
  using: { kind: ConsumableKind; t: number; dur: number } | null;
  rootT: number;
  fireLatch: boolean;
  /** Effet de la boisson énergisante (s restantes). */
  boostT: number;

  // Animation / retour visuel
  swingT: number;
  recoilT: number;
  muzzleT: number;
  hitFlash: number;
  stepPhase: number;
  inWater: boolean;
  inBush: boolean;
  lastShotAt: number;

  // Statistiques
  kills: number;
  damageDealt: number;
  placement: number;
  diedAt: number;
  killedBy: string;
  zoneTickT: number;

  input: PlayerInput;
}

export interface Bullet {
  id: number;
  owner: Player;
  x: number;
  y: number;
  /** Position précédente (pour le balayage et la traînée). */
  px: number;
  py: number;
  vx: number;
  vy: number;
  dmg: number;
  /** Distance restante. */
  range: number;
  weapon: string;
  color: string;
  alive: boolean;
  width: number;
  /** Rayon d'explosion à l'impact (roquette). */
  explode?: number;
  /** Apparence du projectile. */
  look?: 'bullet' | 'bolt' | 'rocket';
}

export interface Grenade {
  id: number;
  owner: Player;
  x: number;
  y: number;
  /** Position de départ et de destination : vol en arc. */
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  flight: number;
  flightDur: number;
  fuse: number;
  alive: boolean;
  /** Grenade explosive ou fumigène. */
  kind: 'frag' | 'smoke';
}

/** Nuage de fumée : cache les joueurs et bloque la vue des bots. */
export interface Smoke {
  id: number;
  x: number;
  y: number;
  r: number;
  t: number;
  life: number;
}

export interface Trap {
  id: number;
  owner: Player;
  x: number;
  y: number;
  arm: number;
  alive: boolean;
}

/** Évènements émis par la simulation et consommés par le rendu / l'UI. */
export type GameEvent =
  | { type: 'shot'; p: Player; x: number; y: number; angle: number; kick: number; melee: boolean; weapon: string }
  | { type: 'hit'; x: number; y: number; dmg: number; target: Player; attacker: Player | null; shieldHit: boolean }
  | { type: 'obstacleHit'; x: number; y: number; kind: string; angle: number }
  | { type: 'destroy'; x: number; y: number; kind: string }
  | { type: 'explosion'; x: number; y: number; radius: number }
  | { type: 'kill'; victim: Player; killer: Player | null; weapon: string }
  | { type: 'death'; p: Player }
  | { type: 'land'; p: Player }
  | { type: 'jump'; p: Player }
  | { type: 'pickup'; p: Player; text: string }
  | { type: 'heal'; p: Player }
  | { type: 'reloadDone'; p: Player }
  | { type: 'trapTriggered'; x: number; y: number; victim: Player }
  | { type: 'zoneTick'; p: Player; dmg: number }
  | { type: 'banner'; text: string }
  | { type: 'supplyLanded'; x: number; y: number }
  | { type: 'win'; p: Player };
