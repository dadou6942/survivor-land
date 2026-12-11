/** Constantes d'équilibrage et de monde. Tout est en pixels / secondes. */
export const CFG = {
  WORLD_SIZE: 3200,
  /** Bordure océan infranchissable. */
  OCEAN_MARGIN: 70,
  PLAYER_COUNT: 30,

  PLAYER_RADIUS: 16,
  PLAYER_SPEED: 235,
  PLAYER_ACCEL: 16,
  WATER_SLOW: 0.55,
  USE_SLOW: 0.6,
  MAX_HP: 100,
  MAX_SHIELD: 100,

  PICKUP_RANGE: 56,
  /** Distance à laquelle munitions et consommables se ramassent seuls, en marchant dessus. */
  AUTO_PICKUP_RANGE: 34,

  // Avion et parachute
  PLANE_SPEED: 330,
  FALL_TIME: 3.4,
  FALL_SPEED: 270,

  // Zone
  ZONE_START_RADIUS: 1650,
  ZONE_FIRST_DELAY: 55,

  GRENADE_RADIUS: 150,
  GRENADE_DAMAGE: 95,
  GRENADE_FUSE: 2.2,
  GRENADE_MAX_THROW: 520,
  SMOKE_RADIUS: 150,
  SMOKE_TIME: 11,
  TRAP_ARM_TIME: 1.0,
  TRAP_DAMAGE: 35,
  TRAP_ROOT: 2.4,
} as const;

export const SKIN_COLORS = ['#ffd9b3', '#f5c18c', '#d9a066', '#b97a4b', '#8a5a37', '#6b4226', '#f9e0c7', '#c8e6a0'];
export const CLOTH_COLORS = ['#e74c3c', '#e67e22', '#f1c40f', '#2ecc71', '#1abc9c', '#3498db', '#9b59b6', '#ff6fa8', '#34495e', '#ecf0f1'];

export const BOT_NAMES = [
  'Baguette', 'Croissant', 'Camembert', 'Raclette', 'Pastis', 'Tartiflette', 'Cassoulet', 'Ratatouille',
  'Brioche', 'Madeleine', 'Fondue', 'Crêpe', 'Macaron', 'Éclair', 'Roquefort', 'Béret',
  'Escargot', 'Poulpe', 'Moustache', 'Gaston', 'Pépito', 'Chouquette', 'Kouign', 'Galette',
  'Cornichon', 'Nougat', 'Praline', 'Cantal', 'Mimolette', 'Bretzel', 'Quenelle', 'Clafoutis',
];
