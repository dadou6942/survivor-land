/** Réglages du joueur, gardés dans le navigateur. */
export type Quality = 'auto' | 'low' | 'medium' | 'high';
export type AimMode = 'assist' | 'auto';
export type Difficulty = 'easy' | 'normal' | 'hard';
export type MinimapSize = 'small' | 'medium' | 'large';

export interface Settings {
  /** Qualité graphique ; « auto » s'adapte à la fluidité mesurée. */
  quality: Quality;
  /** Économie de batterie : 30 images/s. */
  battery: boolean;
  /** Visée tactile : joystick + aide à la visée, ou tir automatique. */
  aimMode: AimMode;
  /** Multiplicateur de zoom de la caméra. */
  zoom: number;
  difficulty: Difficulty;
  players: number;
  /** Moins de tremblements et de flashs. */
  reduceFx: boolean;
  /** Interface agrandie. */
  bigUi: boolean;
  minimap: MinimapSize;
  /** Plein écran automatique au lancement d'une partie (mobile). */
  fullscreen: boolean;
  tutorialDone: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  quality: 'auto',
  battery: false,
  aimMode: 'assist',
  zoom: 1,
  difficulty: 'normal',
  players: 30,
  reduceFx: false,
  bigUi: false,
  minimap: 'medium',
  fullscreen: true,
  tutorialDone: false,
};

export const PLAYER_COUNTS = [15, 20, 30] as const;

const KEY = 'survivor-land:settings';

function pick<T extends string>(v: unknown, allowed: readonly T[], def: T): T {
  return allowed.includes(v as T) ? (v as T) : def;
}

export function loadSettings(): Settings {
  const s: Settings = { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return s;
    const o = JSON.parse(raw) as Partial<Settings>;
    s.quality = pick(o.quality, ['auto', 'low', 'medium', 'high'], s.quality);
    s.aimMode = pick(o.aimMode, ['assist', 'auto'], s.aimMode);
    s.difficulty = pick(o.difficulty, ['easy', 'normal', 'hard'], s.difficulty);
    s.minimap = pick(o.minimap, ['small', 'medium', 'large'], s.minimap);
    if (typeof o.zoom === 'number' && o.zoom >= 0.7 && o.zoom <= 1.4) s.zoom = o.zoom;
    if (typeof o.players === 'number' && (PLAYER_COUNTS as readonly number[]).includes(o.players)) s.players = o.players;
    for (const k of ['battery', 'reduceFx', 'bigUi', 'fullscreen', 'tutorialDone'] as const) {
      if (typeof o[k] === 'boolean') s[k] = o[k];
    }
  } catch {
    /* stockage indisponible : valeurs par défaut */
  }
  return s;
}

/** Réglages partagés par toute l'application. */
export const settings: Settings = loadSettings();

export function saveSettings(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* ignoré */
  }
}
