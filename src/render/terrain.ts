import { GameMap } from '../game/map';
import { Rng } from '../util/rng';

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

interface Blob {
  x: number;
  y: number;
  r: number;
  color: string;
  alpha: number;
}

interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * Primitives du sol (océan, plage, herbe, lacs, chemins, sols des bâtiments).
 * Le hasard et le bruit ne sont tirés qu'une fois : on peut ensuite repeindre
 * n'importe quel morceau de la carte, à n'importe quelle résolution, à l'identique.
 */
class GroundScene {
  private grass: Blob[] = [];
  private patches: Blob[] = [];
  private paths: Segment[] = [];

  constructor(private map: GameMap) {
    const size = map.size;
    const rng = new Rng(map.seed ^ 0xabcdef);
    // Texture d'herbe : grosses taches douces
    const greens = ['#74be5b', '#88d06c', '#6fb556', '#92d674', '#7cc263'];
    for (let i = 0; i < 2600; i++) {
      const alpha = rng.range(0.1, 0.22);
      const color = rng.pick(greens);
      const x = rng.range(0, size);
      const y = rng.range(0, size);
      this.grass.push({ alpha, color, x, y, r: rng.range(18, 70) });
    }
    // Forêts plus sombres, zones sableuses
    for (let x = 0; x < size; x += 55) {
      for (let y = 0; y < size; y += 55) {
        const f = map.forest(x / 420, y / 420);
        if (f > 0.5) {
          const jx = rng.range(-12, 12);
          const jy = rng.range(-12, 12);
          this.patches.push({ alpha: Math.min(0.5, (f - 0.5) * 1.2), color: '#4c9a4a', x: x + jx, y: y + jy, r: 52 });
        }
        const sn = map.sandNoise(x / 520 + 9, y / 520 + 4);
        if (sn > 0.72) this.patches.push({ alpha: Math.min(0.85, (sn - 0.72) * 5), color: '#e6d79b', x, y, r: 48 });
      }
    }
    // Chemins vers le centre de la ville la plus proche
    for (const b of map.buildings) {
      const door = b.doors[0];
      let best = map.towns[0];
      let bd = Infinity;
      for (const t of map.towns) {
        const d = Math.hypot(t.x - door.outX, t.y - door.outY);
        if (d < bd) {
          bd = d;
          best = t;
        }
      }
      if (best && bd < 520) this.paths.push({ x1: door.outX, y1: door.outY, x2: best.x, y2: best.y });
    }
  }

  /** Peint la zone [l, r] × [t, b] (unités monde) avec la transformation courante du contexte. */
  paint(ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number): void {
    const map = this.map;
    const size = map.size;
    const hit = (x: number, y: number, rad: number): boolean => x + rad > l && x - rad < r && y + rad > t && y - rad < b;

    // Océan
    const og = ctx.createLinearGradient(0, 0, size, size);
    og.addColorStop(0, '#2c88c4');
    og.addColorStop(1, '#236fa6');
    ctx.fillStyle = og;
    ctx.fillRect(l, t, r - l, b - t);

    // Plage + herbe
    roundRectPath(ctx, 40, 40, size - 80, size - 80, 280);
    ctx.fillStyle = '#ecdca0';
    ctx.fill();
    ctx.lineWidth = 14;
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.stroke();

    roundRectPath(ctx, 140, 140, size - 280, size - 280, 230);
    ctx.fillStyle = '#7ec864';
    ctx.fill();

    ctx.save();
    roundRectPath(ctx, 140, 140, size - 280, size - 280, 230);
    ctx.clip();
    for (const list of [this.grass, this.patches]) {
      for (const o of list) {
        if (!hit(o.x, o.y, o.r)) continue;
        ctx.globalAlpha = o.alpha;
        ctx.fillStyle = o.color;
        ctx.beginPath();
        ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    ctx.lineCap = 'round';
    ctx.strokeStyle = '#d2bd86';
    ctx.lineWidth = 34;
    ctx.beginPath();
    for (const s of this.paths) {
      if (Math.max(s.x1, s.x2) + 17 < l || Math.min(s.x1, s.x2) - 17 > r) continue;
      if (Math.max(s.y1, s.y2) + 17 < t || Math.min(s.y1, s.y2) - 17 > b) continue;
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
    }
    ctx.stroke();

    // Lacs : sable, eau peu profonde, eau profonde
    const lakes = map.lakes.filter((lk) => hit(lk.x, lk.y, lk.r + 52));
    const disc = (color: string, rad: (r: number) => number): void => {
      ctx.fillStyle = color;
      for (const lk of lakes) {
        ctx.beginPath();
        ctx.arc(lk.x, lk.y, rad(lk.r), 0, Math.PI * 2);
        ctx.fill();
      }
    };
    disc('#ecdca0', (rr) => rr + 52);
    disc('#86d6ee', (rr) => rr + 14);
    disc('#46a8da', (rr) => rr);
    disc('rgba(30,110,180,0.45)', (rr) => rr * 0.62);

    // Sols des bâtiments
    for (const bd of map.buildings) {
      if (bd.x > r || bd.x + bd.w < l || bd.y > b || bd.y + bd.h < t) continue;
      ctx.fillStyle = bd.floorColor;
      ctx.fillRect(bd.x, bd.y, bd.w, bd.h);
      ctx.strokeStyle = 'rgba(0,0,0,0.08)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = bd.x + 24; x < bd.x + bd.w; x += 24) {
        ctx.moveTo(x, bd.y);
        ctx.lineTo(x, bd.y + bd.h);
      }
      ctx.stroke();
    }
  }
}

/** Texture de secours : toute la carte en basse définition (aussi utilisée par la mini-carte). */
const BASE_SCALE = 0.5;
/** Côté d'une tuile haute définition, en unités monde. */
export const TILE = 320;
/** Marge peinte autour de chaque tuile (évite les jointures visibles). */
const PAD = 2;
/** Nombre de tuiles gardées en mémoire (~1 Mo chacune en 1,5×). */
const MAX_TILES = 40;

interface Tile {
  canvas: HTMLCanvasElement;
  used: number;
}

/**
 * Sol de la carte : une image basse définition de secours, plus des tuiles nettes
 * peintes à la résolution réelle de l'écran, générées à la demande quelques-unes par image.
 */
export class Ground {
  readonly base: HTMLCanvasElement;
  private scene: GroundScene;
  private tiles = new Map<number, Tile>();
  /** Pixels de tuile par unité monde (0 : tuiles désactivées). */
  private hd = 0;
  private frame = 0;

  constructor(private map: GameMap) {
    this.scene = new GroundScene(map);
    const size = map.size;
    this.base = document.createElement('canvas');
    this.base.width = Math.ceil(size * BASE_SCALE);
    this.base.height = Math.ceil(size * BASE_SCALE);
    const ctx = this.base.getContext('2d')!;
    ctx.scale(BASE_SCALE, BASE_SCALE);
    this.scene.paint(ctx, 0, 0, size, size);
  }

  /** Résolution voulue (pixels réels par unité monde), arrondie au quart pour ne pas tout repeindre sans cesse. */
  setResolution(pxPerUnit: number): void {
    const s = pxPerUnit < 0.75 ? 0 : Math.min(1.5, Math.round(pxPerUnit * 4) / 4);
    if (s === this.hd) return;
    this.hd = s;
    this.tiles.clear();
  }

  /** Résolution des tuiles (0 : texture de secours seule). */
  get resolution(): number {
    return this.hd;
  }

  /** Nombre de tuiles nettes en mémoire. */
  get tileCount(): number {
    return this.tiles.size;
  }

  /** Dessine la zone visible ; budgetMs limite le temps passé à peindre de nouvelles tuiles. */
  draw(ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number, budgetMs = 5): void {
    const size = this.map.size;
    const x0 = Math.max(0, l);
    const y0 = Math.max(0, t);
    const x1 = Math.min(size, r);
    const y1 = Math.min(size, b);
    if (x1 <= x0 || y1 <= y0) return;
    if (!this.hd) {
      this.drawBase(ctx, x0, y0, x1, y1);
      return;
    }
    this.frame++;
    const start = performance.now();
    const cols = Math.ceil(size / TILE);
    const o = 0.5; // recouvrement entre tuiles voisines
    const k = this.hd;
    for (let ty = Math.floor(y0 / TILE); ty * TILE < y1; ty++) {
      for (let tx = Math.floor(x0 / TILE); tx * TILE < x1; tx++) {
        const key = ty * cols + tx;
        let tile = this.tiles.get(key);
        if (!tile && performance.now() - start < budgetMs) {
          tile = { canvas: this.paintTile(tx, ty), used: 0 };
          this.tiles.set(key, tile);
        }
        const wx = tx * TILE;
        const wy = ty * TILE;
        if (tile) {
          tile.used = this.frame;
          const src = (PAD - o) * k;
          const span = TILE + 2 * o;
          ctx.drawImage(tile.canvas, src, src, span * k, span * k, wx - o, wy - o, span, span);
        } else {
          this.drawBase(ctx, wx, wy, Math.min(size, wx + TILE), Math.min(size, wy + TILE));
        }
      }
    }
    if (this.tiles.size > MAX_TILES) {
      const old = [...this.tiles.entries()].filter(([, v]) => v.used !== this.frame).sort((a, b2) => a[1].used - b2[1].used);
      for (let i = 0; i < old.length && this.tiles.size > MAX_TILES; i++) this.tiles.delete(old[i][0]);
    }
  }

  private drawBase(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
    const k = BASE_SCALE;
    ctx.drawImage(this.base, x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k, x0, y0, x1 - x0, y1 - y0);
  }

  private paintTile(tx: number, ty: number): HTMLCanvasElement {
    const k = this.hd;
    const c = document.createElement('canvas');
    c.width = c.height = Math.ceil((TILE + 2 * PAD) * k);
    const ctx = c.getContext('2d')!;
    const l = tx * TILE - PAD;
    const t = ty * TILE - PAD;
    ctx.setTransform(k, 0, 0, k, -l * k, -t * k);
    this.scene.paint(ctx, l, t, l + TILE + 2 * PAD, t + TILE + 2 * PAD);
    return c;
  }
}

/** Fond de mini-carte : sol réduit + toits des bâtiments + noms des villes. */
export function renderMinimapBase(map: GameMap, ground: Ground, px = 640): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = px;
  c.height = px;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(ground.base, 0, 0, px, px);
  const k = px / map.size;
  for (const b of map.buildings) {
    ctx.fillStyle = b.roofColor;
    ctx.fillRect(b.x * k, b.y * k, Math.max(3, b.w * k), Math.max(3, b.h * k));
  }
  return c;
}
