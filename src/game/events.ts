import type { World } from './world';
import type { Obstacle } from './map';
import { explode } from './combat';
import { Rng } from '../util/rng';

/** Caisse de ravitaillement qui descend en parachute avant de se poser. */
export interface SupplyDrop {
  id: number;
  x: number;
  y: number;
  /** Secondes avant l'atterrissage (0 : posée). */
  fall: number;
  crate: Obstacle | null;
}

/** Frappe aérienne : zone annoncée, puis pluie d'explosions. */
export interface AirStrike {
  id: number;
  x: number;
  y: number;
  r: number;
  /** Temps d'alerte restant avant les premières explosions. */
  warn: number;
  /** Durée du bombardement restante. */
  left: number;
  next: number;
}

export const SUPPLY_FALL = 9;
export const STRIKE_WARN = 6;
export const STRIKE_TIME = 5;
export const STRIKE_RADIUS = 210;

/**
 * Évènements aléatoires d'une partie : ravitaillements largués (matériel rare)
 * et frappes aériennes. Tout est tiré au sort avec la graine du monde (parties reproductibles).
 */
export class EventDirector {
  drops: SupplyDrop[] = [];
  strikes: AirStrike[] = [];
  private schedule: { at: number; kind: 'supply' | 'strike' }[];

  /** scheduled = false : aucun évènement automatique (tests), seuls ceux ajoutés à la main se déroulent. */
  constructor(private w: World, private rng: Rng, scheduled = true) {
    this.schedule = !scheduled ? [] : [
      { at: rng.range(70, 95), kind: 'supply' as const },
      { at: rng.range(115, 170), kind: 'strike' as const },
      { at: rng.range(160, 190), kind: 'supply' as const },
      { at: rng.range(215, 260), kind: 'strike' as const },
      { at: rng.range(250, 290), kind: 'supply' as const },
    ].sort((a, b) => a.at - b.at);
  }

  update(dt: number): void {
    const w = this.w;
    while (this.schedule.length && w.time >= this.schedule[0].at) {
      const ev = this.schedule.shift()!;
      if (w.aliveCount() < 3) continue;
      if (w.plane.active) {
        // trop tôt : reporté de quelques secondes
        this.schedule.push({ at: w.time + 10, kind: ev.kind });
        this.schedule.sort((a, b) => a.at - b.at);
        continue;
      }
      if (ev.kind === 'supply') this.launchSupply();
      else this.launchStrike();
    }

    for (const d of this.drops) {
      if (d.fall <= 0) continue;
      d.fall -= dt;
      if (d.fall <= 0) {
        d.fall = 0;
        d.crate = w.map.addSupplyCrate(d.x, d.y);
        w.emit({ type: 'supplyLanded', x: d.x, y: d.y });
        // écrase ce qui se trouve dessous
        for (const p of w.players) {
          if (p.state === 'alive' && Math.hypot(p.x - d.x, p.y - d.y) < 34) w.damagePlayer(p, 60, null, 'Ravitaillement', p.x, p.y, true);
        }
      }
    }
    this.drops = this.drops.filter((d) => d.fall > 0 || (d.crate !== null && d.crate.alive));

    for (const s of this.strikes) {
      if (s.warn > 0) {
        s.warn -= dt;
        continue;
      }
      s.left -= dt;
      s.next -= dt;
      while (s.next <= 0 && s.left > 0) {
        s.next += 0.42;
        const a = this.rng.range(0, Math.PI * 2);
        const d = Math.sqrt(this.rng.next()) * s.r;
        explode(w, null, s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, 95, 55, 'Frappe aérienne');
      }
    }
    this.strikes = this.strikes.filter((s) => s.warn > 0 || s.left > 0);
  }

  /** Point au sol, hors de l'eau, dans le cercle donné. */
  private groundPoint(cx: number, cy: number, r: number): { x: number; y: number } | null {
    const map = this.w.map;
    for (let i = 0; i < 60; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      const d = Math.sqrt(this.rng.next()) * r;
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d;
      if (x < 200 || y < 200 || x > map.size - 200 || y > map.size - 200) continue;
      if (map.isWater(x, y) || map.buildingAt(x, y)) continue;
      if (!map.circleHitsObstacle(x, y, 44)) return { x, y };
    }
    return null;
  }

  private launchSupply(): void {
    const z = this.w.zone;
    const pt = this.groundPoint(z.nx, z.ny, Math.max(120, z.nr * 0.75));
    if (!pt) return;
    this.drops.push({ id: this.w.id(), x: pt.x, y: pt.y, fall: SUPPLY_FALL, crate: null });
    this.w.emit({ type: 'banner', text: 'Ravitaillement largué ! Matériel rare à la clé' });
  }

  private launchStrike(): void {
    const w = this.w;
    const z = w.zone;
    // vise un groupe de joueurs encore dans la zone
    const live = w.players.filter((p) => p.state === 'alive' && z.contains(p.x, p.y));
    if (!live.length) return;
    const t = live[Math.floor(this.rng.next() * live.length)];
    const x = t.x + this.rng.range(-120, 120);
    const y = t.y + this.rng.range(-120, 120);
    this.strikes.push({ id: w.id(), x, y, r: STRIKE_RADIUS, warn: STRIKE_WARN, left: STRIKE_TIME, next: 0 });
    w.emit({ type: 'banner', text: 'Frappe aérienne annoncée ! Quittez la zone rouge' });
  }

  /** Frappe en cours ou annoncée qui couvre ce point. */
  dangerAt(x: number, y: number, margin = 40): AirStrike | null {
    for (const s of this.strikes) if (Math.hypot(x - s.x, y - s.y) < s.r + margin) return s;
    return null;
  }

  /** Caisse de ravitaillement posée la plus proche (dans le rayon). */
  nearestCrate(x: number, y: number, range: number): Obstacle | null {
    let best: Obstacle | null = null;
    let bd = range;
    for (const d of this.drops) {
      if (!d.crate || !d.crate.alive) continue;
      const v = Math.hypot(d.x - x, d.y - y);
      if (v < bd) {
        bd = v;
        best = d.crate;
      }
    }
    return best;
  }
}
