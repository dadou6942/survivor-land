import { CFG } from './config';
import { Rng } from '../util/rng';
import { lerp } from '../util/math';
import type { GameEvent } from './types';

export interface ZonePhase {
  /** Attente avant le rétrécissement (s). */
  wait: number;
  /** Durée du rétrécissement (s). */
  shrink: number;
  /** Rayon cible. */
  radius: number;
  /** Dégâts par seconde hors de la zone pendant cette phase. */
  dmg: number;
}

export const ZONE_PHASES: readonly ZonePhase[] = [
  { wait: 55, shrink: 45, radius: 1100, dmg: 1 },
  { wait: 40, shrink: 35, radius: 700, dmg: 2 },
  { wait: 35, shrink: 30, radius: 420, dmg: 4 },
  { wait: 30, shrink: 25, radius: 220, dmg: 6 },
  { wait: 25, shrink: 20, radius: 100, dmg: 9 },
  { wait: 20, shrink: 18, radius: 0, dmg: 14 },
];

export type ZoneState = 'wait' | 'shrink' | 'done';

/** Tempête : un cercle sûr qui rétrécit par phases (annonce → rétrécissement → nouvelle annonce). */
export class Zone {
  x: number;
  y: number;
  r: number;
  /** Prochain cercle (annoncé pendant l'attente, atteint à la fin du rétrécissement). */
  nx = 0;
  ny = 0;
  nr = 0;
  phase = 0;
  state: ZoneState = 'wait';
  t = 0;
  private sx = 0;
  private sy = 0;
  private sr = 0;

  constructor(private rng: Rng, size: number, private phases: readonly ZonePhase[] = ZONE_PHASES, startRadius: number = CFG.ZONE_START_RADIUS) {
    this.x = size / 2 + rng.range(-200, 200);
    this.y = size / 2 + rng.range(-200, 200);
    this.r = startRadius;
    this.pickNext();
  }

  private pickNext(): void {
    const ph = this.phases[Math.min(this.phase, this.phases.length - 1)];
    this.nr = ph.radius;
    const a = this.rng.range(0, Math.PI * 2);
    const d = Math.sqrt(this.rng.next()) * Math.max(0, this.r - this.nr) * 0.85;
    this.nx = this.x + Math.cos(a) * d;
    this.ny = this.y + Math.sin(a) * d;
  }

  get shrinking(): boolean {
    return this.state === 'shrink';
  }

  /** Dégâts par seconde pour qui est hors zone. */
  get dmg(): number {
    return this.phases[Math.min(this.phase, this.phases.length - 1)].dmg;
  }

  /** Temps restant avant la prochaine étape (début ou fin du rétrécissement). */
  get timeLeft(): number {
    if (this.state === 'done') return 0;
    const ph = this.phases[this.phase];
    return (this.state === 'wait' ? ph.wait : ph.shrink) - this.t;
  }

  contains(x: number, y: number, margin = 0): boolean {
    const dx = x - this.x;
    const dy = y - this.y;
    const r = this.r - margin;
    return r > 0 && dx * dx + dy * dy <= r * r;
  }

  update(dt: number, emit: (e: GameEvent) => void): void {
    if (this.state === 'done') return;
    this.t += dt;
    const ph = this.phases[this.phase];
    if (this.state === 'wait') {
      if (this.t >= ph.wait) {
        this.state = 'shrink';
        this.t = 0;
        this.sx = this.x;
        this.sy = this.y;
        this.sr = this.r;
        emit({ type: 'banner', text: 'La tempête se referme !' });
      }
      return;
    }
    const f = Math.min(1, this.t / ph.shrink);
    this.x = lerp(this.sx, this.nx, f);
    this.y = lerp(this.sy, this.ny, f);
    this.r = lerp(this.sr, this.nr, f);
    if (f >= 1) {
      this.phase++;
      this.t = 0;
      if (this.phase >= this.phases.length) {
        this.state = 'done';
        this.r = 0;
        return;
      }
      this.state = 'wait';
      this.pickNext();
      emit({ type: 'banner', text: 'Nouvelle zone annoncée — filez vers le cercle bleu' });
    }
  }
}
