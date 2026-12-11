import { CFG } from './config';
import { Rng, makeValueNoise } from '../util/rng';
import { clamp, dist2 } from '../util/math';
import { distPointRect, pushCircleOutOfRect, segCircleT, segRectT, Vec2Out } from '../util/geom';

export type ObstacleKind = 'wall' | 'tree' | 'rock' | 'crate' | 'barrel' | 'supply';

/** Obstacle statique. Cercle : (x,y) = centre, r. Rectangle : (x,y) = coin haut-gauche, w, h. */
export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  round: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  destructible: boolean;
  buildingId: number;
  /** Anime un petit tremblement quand l'obstacle est touché. */
  hitT: number;
  stamp: number;
}

export interface Bush { x: number; y: number; r: number }
export interface LakeCircle { x: number; y: number; r: number }
export interface Town { name: string; x: number; y: number; r: number }
export interface LootPoint { x: number; y: number; tier: number }

export type Side = 'n' | 's' | 'e' | 'w';
export interface Door {
  side: Side;
  /** Centre de l'ouverture. */
  x: number;
  y: number;
  /** Point juste à l'extérieur / à l'intérieur de la porte (pour la navigation). */
  outX: number;
  outY: number;
  inX: number;
  inY: number;
}

export interface Building {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  doors: Door[];
  roofColor: string;
  floorColor: string;
  wallColor: string;
  lootPoints: LootPoint[];
}

export const WALL_T = 14;
const DOOR_W = 66;
const TOWN_NAMES = ['Port-Sable', 'Mont-Croûton', 'Val-Tartine', 'Fort-Caillou', 'Bourg-Fromage', 'Lac-Perdu', 'Clairefontaine'];
const ROOF_COLORS = ['#c0392b', '#d35400', '#8e44ad', '#2980b9', '#16a085', '#c0873a', '#b9770e', '#a04060', '#3d8f6a'];

const CELL = 160;

export class GameMap {
  readonly size: number;
  readonly seed: number;
  lakes: LakeCircle[] = [];
  buildings: Building[] = [];
  towns: Town[] = [];
  obstacles: Obstacle[] = [];
  bushes: Bush[] = [];
  lootPoints: LootPoint[] = [];
  /** Densité de forêt, réutilisée par le rendu pour teinter le sol. */
  forest: (x: number, y: number) => number;
  sandNoise: (x: number, y: number) => number;

  private cols: number;
  private grid: Obstacle[][];
  private stampCounter = 0;
  private nextId = 1;
  private rng: Rng;

  constructor(seed: number, size: number = CFG.WORLD_SIZE) {
    this.seed = seed;
    this.size = size;
    this.rng = new Rng(seed * 7919 + 17);
    this.cols = Math.ceil(size / CELL);
    this.grid = Array.from({ length: this.cols * this.cols }, () => []);
    this.forest = makeValueNoise(seed ^ 0x51ed);
    this.sandNoise = makeValueNoise(seed ^ 0xa11ce);
    this.generate();
  }

  // ───────────────────────── Génération ─────────────────────────

  private generate(): void {
    this.makeLakes();
    this.makeTowns();
    this.makeBuildings();
    this.makeTrees();
    this.makeRocks();
    this.makeBushes();
    this.makeLooseCrates();
    this.makeOutdoorLoot();
  }

  private makeLakes(): void {
    const { rng, size } = this;
    const centers: { x: number; y: number }[] = [];
    let guard = 0;
    while (centers.length < 3 && guard++ < 200) {
      const x = rng.range(0.2, 0.8) * size;
      const y = rng.range(0.2, 0.8) * size;
      if (centers.every((c) => dist2(c.x, c.y, x, y) > 800 * 800)) centers.push({ x, y });
    }
    for (const c of centers) {
      const n = rng.int(4, 6);
      for (let i = 0; i < n; i++) {
        this.lakes.push({ x: c.x + rng.range(-170, 170), y: c.y + rng.range(-170, 170), r: rng.range(110, 210) });
      }
    }
  }

  private makeTowns(): void {
    const { rng, size } = this;
    const names = rng.shuffle([...TOWN_NAMES]);
    let guard = 0;
    while (this.towns.length < 5 && guard++ < 500) {
      const x = rng.range(450, size - 450);
      const y = rng.range(450, size - 450);
      if (this.nearWater(x, y, 260)) continue;
      if (this.towns.some((t) => dist2(t.x, t.y, x, y) < 750 * 750)) continue;
      this.towns.push({ name: names[this.towns.length], x, y, r: 330 });
    }
  }

  /** Vrai si (x,y) est à moins de `margin` d'un lac. */
  nearWater(x: number, y: number, margin = 0): boolean {
    for (const l of this.lakes) {
      const r = l.r + margin;
      if (dist2(x, y, l.x, l.y) < r * r) return true;
    }
    return false;
  }

  isWater(x: number, y: number): boolean {
    for (const l of this.lakes) {
      if (dist2(x, y, l.x, l.y) < l.r * l.r) return true;
    }
    return false;
  }

  private rectNearWater(x: number, y: number, w: number, h: number, margin: number): boolean {
    for (const l of this.lakes) {
      if (distPointRect(l.x, l.y, x, y, w, h) < l.r + margin) return true;
    }
    return false;
  }

  private canPlaceBuilding(x: number, y: number, w: number, h: number, gap: number): boolean {
    const m = 170;
    if (x < m || y < m || x + w > this.size - m || y + h > this.size - m) return false;
    if (this.rectNearWater(x, y, w, h, 60)) return false;
    for (const b of this.buildings) {
      if (x < b.x + b.w + gap && x + w + gap > b.x && y < b.y + b.h + gap && y + h + gap > b.y) return false;
    }
    return true;
  }

  private makeBuildings(): void {
    const { rng } = this;
    const tryPlace = (cx: number, cy: number, spread: number, tries: number, gap: number): boolean => {
      for (let i = 0; i < tries; i++) {
        const big = rng.chance(0.22);
        const w = Math.round(big ? rng.range(320, 420) : rng.range(200, 300));
        const h = Math.round(big ? rng.range(260, 340) : rng.range(190, 270));
        const x = Math.round(cx + rng.range(-spread, spread) - w / 2);
        const y = Math.round(cy + rng.range(-spread, spread) - h / 2);
        if (this.canPlaceBuilding(x, y, w, h, gap)) {
          this.addBuilding(x, y, w, h);
          return true;
        }
      }
      return false;
    };
    for (const t of this.towns) {
      const n = rng.int(5, 7);
      for (let i = 0; i < n; i++) tryPlace(t.x, t.y, t.r, 60, 70);
    }
    let scattered = 0;
    let guard = 0;
    while (scattered < 10 && guard++ < 200) {
      if (tryPlace(rng.range(0, this.size), rng.range(0, this.size), 1, 6, 150)) scattered++;
    }
  }

  private addBuilding(x: number, y: number, w: number, h: number): void {
    const { rng } = this;
    const id = this.buildings.length;
    const sides: Side[] = rng.shuffle<Side>(['n', 's', 'e', 'w']);
    const doorCount = w * h > 70000 ? 2 : rng.chance(0.3) ? 2 : 1;
    const doors: Door[] = [];
    const t = WALL_T;
    const gapsBySide: Partial<Record<Side, number>> = {};
    for (let i = 0; i < doorCount; i++) {
      const side = sides[i];
      const horizontal = side === 'n' || side === 's';
      const len = horizontal ? w : h;
      const along = rng.range(DOOR_W / 2 + 40, len - DOOR_W / 2 - 40);
      gapsBySide[side] = along;
      let dx = 0;
      let dy = 0;
      let nx = 0;
      let ny = 0;
      if (side === 'n') { dx = x + along; dy = y + t / 2; ny = -1; }
      else if (side === 's') { dx = x + along; dy = y + h - t / 2; ny = 1; }
      else if (side === 'w') { dx = x + t / 2; dy = y + along; nx = -1; }
      else { dx = x + w - t / 2; dy = y + along; nx = 1; }
      doors.push({
        side, x: dx, y: dy,
        outX: dx + nx * 36, outY: dy + ny * 36,
        inX: dx - nx * 40, inY: dy - ny * 40,
      });
    }

    const addWall = (rx: number, ry: number, rw: number, rh: number): void => {
      if (rw <= 0 || rh <= 0) return;
      this.addRect('wall', rx, ry, rw, rh, id);
    };
    // Côtés nord / sud (pleine largeur), côtés ouest / est (entre les murs nord / sud).
    const hSide = (side: 'n' | 's'): void => {
      const wy = side === 'n' ? y : y + h - t;
      const g = gapsBySide[side];
      if (g === undefined) addWall(x, wy, w, t);
      else {
        addWall(x, wy, g - DOOR_W / 2, t);
        addWall(x + g + DOOR_W / 2, wy, w - g - DOOR_W / 2, t);
      }
    };
    const vSide = (side: 'w' | 'e'): void => {
      const wx = side === 'w' ? x : x + w - t;
      const g = gapsBySide[side];
      const y0 = y + t;
      const len = h - 2 * t;
      if (g === undefined) addWall(wx, y0, t, len);
      else {
        addWall(wx, y0, t, g - DOOR_W / 2 - t);
        const ya = y + g + DOOR_W / 2;
        addWall(wx, ya, t, y + h - t - ya);
      }
    };
    hSide('n'); hSide('s'); vSide('w'); vSide('e');

    // Butin : plus la bâtisse est grande, plus il y en a et meilleur il est.
    const area = w * h;
    const tier = area > 90000 ? 3 : area > 55000 ? 2 : 1;
    const lootPoints: LootPoint[] = [];
    const n = Math.min(7, Math.ceil(area / 22000) + 1);
    for (let i = 0; i < n; i++) {
      const p = this.interiorPoint(x, y, w, h, doors, 40);
      lootPoints.push({ x: p.x, y: p.y, tier });
    }
    // Caisses intérieures
    const crates = rng.int(1, 3);
    for (let i = 0; i < crates; i++) {
      const p = this.interiorPoint(x, y, w, h, doors, 34);
      this.addRect('crate', p.x - 17, p.y - 17, 34, 34, id);
    }
    if (rng.chance(0.5)) {
      const p = this.interiorPoint(x, y, w, h, doors, 30);
      this.addCircle('barrel', p.x, p.y, 19, id);
    }
    this.lootPoints.push(...lootPoints);

    this.buildings.push({
      id, x, y, w, h, doors, lootPoints,
      roofColor: rng.pick(ROOF_COLORS),
      floorColor: rng.pick(['#d9c7a3', '#cdb892', '#c9d3c4', '#d4c1b0', '#bfc7d1']),
      wallColor: '#5b4636',
    });
  }

  /** Point à l'intérieur d'une bâtisse, loin des portes. */
  private interiorPoint(x: number, y: number, w: number, h: number, doors: Door[], inset: number): { x: number; y: number } {
    const { rng } = this;
    let px = x + w / 2;
    let py = y + h / 2;
    for (let i = 0; i < 20; i++) {
      px = rng.range(x + WALL_T + inset, x + w - WALL_T - inset);
      py = rng.range(y + WALL_T + inset, y + h - WALL_T - inset);
      if (doors.every((d) => dist2(d.inX, d.inY, px, py) > 90 * 90)) break;
    }
    return { x: px, y: py };
  }

  private freeSpot(x: number, y: number, r: number, buildingMargin: number, waterMargin: number): boolean {
    const m = CFG.OCEAN_MARGIN + 30;
    if (x < m || y < m || x > this.size - m || y > this.size - m) return false;
    if (this.nearWater(x, y, waterMargin)) return false;
    for (const b of this.buildings) {
      if (distPointRect(x, y, b.x, b.y, b.w, b.h) < r + buildingMargin) return false;
    }
    return true;
  }

  private makeTrees(): void {
    const { rng } = this;
    const placed: { x: number; y: number }[] = [];
    const cell = 70;
    const hash = new Map<number, { x: number; y: number }[]>();
    const key = (cx: number, cy: number): number => cx * 100000 + cy;
    for (let i = 0; i < 3600; i++) {
      const x = rng.range(0, this.size);
      const y = rng.range(0, this.size);
      const d = clamp((this.forest(x / 420, y / 420) - 0.42) * 2.4, 0.04, 1);
      if (!rng.chance(d * 0.85)) continue;
      if (!this.freeSpot(x, y, 20, 40, 30)) continue;
      const cx = Math.floor(x / cell);
      const cy = Math.floor(y / cell);
      let ok = true;
      for (let ax = cx - 1; ax <= cx + 1 && ok; ax++) {
        for (let ay = cy - 1; ay <= cy + 1 && ok; ay++) {
          const arr = hash.get(key(ax, ay));
          if (arr && arr.some((p) => dist2(p.x, p.y, x, y) < 62 * 62)) ok = false;
        }
      }
      if (!ok) continue;
      const k = key(cx, cy);
      const arr = hash.get(k) ?? [];
      arr.push({ x, y });
      hash.set(k, arr);
      placed.push({ x, y });
      const o = this.addCircle('tree', x, y, 17, -1);
      o.hp = o.maxHp = 150;
      o.destructible = true;
    }
  }

  private makeRocks(): void {
    const { rng } = this;
    let count = 0;
    let guard = 0;
    while (count < 55 && guard++ < 600) {
      const r = rng.range(22, 38);
      const x = rng.range(0, this.size);
      const y = rng.range(0, this.size);
      if (!this.freeSpot(x, y, r, 40, 30)) continue;
      if (this.circleHitsObstacle(x, y, r + 36)) continue;
      this.addCircle('rock', x, y, r, -1);
      count++;
    }
  }

  private makeBushes(): void {
    const { rng } = this;
    let clusters = 0;
    let guard = 0;
    while (clusters < 34 && guard++ < 400) {
      const cx = rng.range(0, this.size);
      const cy = rng.range(0, this.size);
      if (!this.freeSpot(cx, cy, 30, 20, 20)) continue;
      const n = rng.int(2, 5);
      for (let i = 0; i < n; i++) {
        const x = cx + rng.range(-60, 60);
        const y = cy + rng.range(-60, 60);
        if (!this.freeSpot(x, y, 30, 20, 20)) continue;
        this.bushes.push({ x, y, r: rng.range(30, 44) });
      }
      clusters++;
    }
  }

  private makeLooseCrates(): void {
    const { rng } = this;
    let count = 0;
    let guard = 0;
    while (count < 70 && guard++ < 900) {
      const b = rng.pick(this.buildings);
      const x = b.x + rng.range(-120, b.w + 120);
      const y = b.y + rng.range(-120, b.h + 120);
      if (!this.freeSpot(x, y, 26, 24, 20)) continue;
      if (this.circleHitsObstacle(x, y, 40)) continue;
      if (rng.chance(0.55)) this.addRect('crate', x - 17, y - 17, 34, 34, -1);
      else this.addCircle('barrel', x, y, 19, -1);
      count++;
    }
  }

  private makeOutdoorLoot(): void {
    const { rng } = this;
    let count = 0;
    let guard = 0;
    while (count < 45 && guard++ < 500) {
      const x = rng.range(0, this.size);
      const y = rng.range(0, this.size);
      if (!this.freeSpot(x, y, 20, 10, 10)) continue;
      if (this.circleHitsObstacle(x, y, 24)) continue;
      this.lootPoints.push({ x, y, tier: 0 });
      count++;
    }
  }

  // ───────────────────────── Obstacles & grille ─────────────────────────

  /** Caisse de ravitaillement posée en cours de partie. */
  addSupplyCrate(cx: number, cy: number): Obstacle {
    return this.addRect('supply', cx - 23, cy - 23, 46, 46, -1);
  }

  private addCircle(kind: ObstacleKind, x: number, y: number, r: number, buildingId: number): Obstacle {
    const stats = obstacleStats(kind);
    const o: Obstacle = {
      id: this.nextId++, kind, round: true, x, y, w: 0, h: 0, r,
      hp: stats.hp, maxHp: stats.hp, alive: true, destructible: stats.destructible,
      buildingId, hitT: 0, stamp: 0,
    };
    this.insert(o, x - r, y - r, x + r, y + r);
    return o;
  }

  private addRect(kind: ObstacleKind, x: number, y: number, w: number, h: number, buildingId: number): Obstacle {
    const stats = obstacleStats(kind);
    const o: Obstacle = {
      id: this.nextId++, kind, round: false, x, y, w, h, r: 0,
      hp: stats.hp, maxHp: stats.hp, alive: true, destructible: stats.destructible,
      buildingId, hitT: 0, stamp: 0,
    };
    this.insert(o, x, y, x + w, y + h);
    return o;
  }

  private insert(o: Obstacle, minX: number, minY: number, maxX: number, maxY: number): void {
    this.obstacles.push(o);
    const c0 = clamp(Math.floor(minX / CELL), 0, this.cols - 1);
    const c1 = clamp(Math.floor(maxX / CELL), 0, this.cols - 1);
    const r0 = clamp(Math.floor(minY / CELL), 0, this.cols - 1);
    const r1 = clamp(Math.floor(maxY / CELL), 0, this.cols - 1);
    for (let cy = r0; cy <= r1; cy++) {
      for (let cx = c0; cx <= c1; cx++) this.grid[cy * this.cols + cx].push(o);
    }
  }

  /** Appelle `fn` pour chaque obstacle vivant dont la boîte touche la zone (sans doublon). */
  queryObstacles(minX: number, minY: number, maxX: number, maxY: number, fn: (o: Obstacle) => void): void {
    const stamp = ++this.stampCounter;
    const c0 = clamp(Math.floor(minX / CELL), 0, this.cols - 1);
    const c1 = clamp(Math.floor(maxX / CELL), 0, this.cols - 1);
    const r0 = clamp(Math.floor(minY / CELL), 0, this.cols - 1);
    const r1 = clamp(Math.floor(maxY / CELL), 0, this.cols - 1);
    for (let cy = r0; cy <= r1; cy++) {
      for (let cx = c0; cx <= c1; cx++) {
        const cell = this.grid[cy * this.cols + cx];
        for (let i = 0; i < cell.length; i++) {
          const o = cell[i];
          if (o.stamp === stamp || !o.alive) continue;
          o.stamp = stamp;
          fn(o);
        }
      }
    }
  }

  /** Un cercle de rayon r posé ici toucherait-il un obstacle ? */
  circleHitsObstacle(x: number, y: number, r: number): boolean {
    let hit = false;
    this.queryObstacles(x - r, y - r, x + r, y + r, (o) => {
      if (hit) return;
      if (o.round) {
        const rr = o.r + r;
        if (dist2(o.x, o.y, x, y) < rr * rr) hit = true;
      } else if (distPointRect(x, y, o.x, o.y, o.w, o.h) < r) hit = true;
    });
    return hit;
  }

  private readonly tmp: Vec2Out = { x: 0, y: 0 };

  /** Repousse un cercle hors des obstacles et de la bordure. Retourne la position corrigée dans `out`. */
  resolveCircle(x: number, y: number, r: number, out: Vec2Out): void {
    let px = x;
    let py = y;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      this.queryObstacles(px - r, py - r, px + r, py + r, (o) => {
        if (o.round) {
          const dx = px - o.x;
          const dy = py - o.y;
          const rr = r + o.r;
          const d2 = dx * dx + dy * dy;
          if (d2 < rr * rr) {
            const d = Math.sqrt(d2) || 0.0001;
            const k = (rr - d) / d;
            px += (d2 === 0 ? 1 : dx) * k;
            py += (d2 === 0 ? 0 : dy) * k;
            moved = true;
          }
        } else if (pushCircleOutOfRect(px, py, r, o.x, o.y, o.w, o.h, this.tmp)) {
          px = this.tmp.x;
          py = this.tmp.y;
          moved = true;
        }
      });
      if (!moved) break;
    }
    const lim = CFG.OCEAN_MARGIN + r;
    out.x = clamp(px, lim, this.size - lim);
    out.y = clamp(py, lim, this.size - lim);
  }

  /**
   * Lancer de rayon contre les obstacles. Retourne le premier obstacle touché (et t) ou null.
   * `filter` permet d'ignorer certains obstacles.
   */
  raycast(x1: number, y1: number, x2: number, y2: number, filter?: (o: Obstacle) => boolean): { t: number; obstacle: Obstacle } | null {
    let best: { t: number; obstacle: Obstacle } | null = null;
    this.queryObstacles(Math.min(x1, x2) - 2, Math.min(y1, y2) - 2, Math.max(x1, x2) + 2, Math.max(y1, y2) + 2, (o) => {
      if (filter && !filter(o)) return;
      const t = o.round ? segCircleT(x1, y1, x2, y2, o.x, o.y, o.r) : segRectT(x1, y1, x2, y2, o.x, o.y, o.w, o.h);
      if (t >= 0 && (!best || t < best.t)) best = { t, obstacle: o };
    });
    return best;
  }

  hasLineOfSight(x1: number, y1: number, x2: number, y2: number): boolean {
    return this.raycast(x1, y1, x2, y2) === null;
  }

  /** Bâtisse dont l'intérieur contient (x,y), ou null. */
  buildingAt(x: number, y: number): Building | null {
    for (const b of this.buildings) {
      if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) return b;
    }
    return null;
  }

  /** Un point aléatoire sur la terre ferme, hors bâtiment. */
  randomLandPoint(rng: Rng, margin = 200): { x: number; y: number } {
    for (let i = 0; i < 200; i++) {
      const x = rng.range(margin, this.size - margin);
      const y = rng.range(margin, this.size - margin);
      if (!this.isWater(x, y) && !this.buildingAt(x, y) && !this.circleHitsObstacle(x, y, 24)) return { x, y };
    }
    return { x: this.size / 2, y: this.size / 2 };
  }
}

function obstacleStats(kind: ObstacleKind): { hp: number; destructible: boolean } {
  switch (kind) {
    case 'wall': return { hp: Infinity, destructible: false };
    case 'rock': return { hp: Infinity, destructible: false };
    case 'tree': return { hp: 150, destructible: true };
    case 'crate': return { hp: 45, destructible: true };
    case 'barrel': return { hp: 30, destructible: true };
    case 'supply': return { hp: 120, destructible: true };
  }
}
