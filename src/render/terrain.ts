import { GameMap } from '../game/map';
import { Rng } from '../util/rng';

const GROUND_SCALE = 0.5;

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export interface Ground {
  canvas: HTMLCanvasElement;
  scale: number;
}

/** Pré-rend le sol statique (océan, plage, herbe, lacs, chemins, sols des bâtiments). */
export function renderGround(map: GameMap): Ground {
  const size = map.size;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(size * GROUND_SCALE);
  canvas.height = Math.ceil(size * GROUND_SCALE);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(GROUND_SCALE, GROUND_SCALE);
  const rng = new Rng(map.seed ^ 0xabcdef);

  // Océan
  const og = ctx.createLinearGradient(0, 0, size, size);
  og.addColorStop(0, '#2c88c4');
  og.addColorStop(1, '#236fa6');
  ctx.fillStyle = og;
  ctx.fillRect(0, 0, size, size);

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
  // Texture d'herbe : grosses taches douces
  const greens = ['#74be5b', '#88d06c', '#6fb556', '#92d674', '#7cc263'];
  for (let i = 0; i < 2600; i++) {
    ctx.globalAlpha = rng.range(0.1, 0.22);
    ctx.fillStyle = rng.pick(greens);
    ctx.beginPath();
    ctx.arc(rng.range(0, size), rng.range(0, size), rng.range(18, 70), 0, Math.PI * 2);
    ctx.fill();
  }
  // Forêts plus sombres, zones sableuses
  for (let x = 0; x < size; x += 55) {
    for (let y = 0; y < size; y += 55) {
      const f = map.forest(x / 420, y / 420);
      if (f > 0.5) {
        ctx.globalAlpha = Math.min(0.5, (f - 0.5) * 1.2);
        ctx.fillStyle = '#4c9a4a';
        ctx.beginPath();
        ctx.arc(x + rng.range(-12, 12), y + rng.range(-12, 12), 52, 0, Math.PI * 2);
        ctx.fill();
      }
      const s = map.sandNoise(x / 520 + 9, y / 520 + 4);
      if (s > 0.72) {
        ctx.globalAlpha = Math.min(0.85, (s - 0.72) * 5);
        ctx.fillStyle = '#e6d79b';
        ctx.beginPath();
        ctx.arc(x, y, 48, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
  ctx.globalAlpha = 1;

  // Chemins vers le centre de la ville la plus proche
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#d2bd86';
  ctx.lineWidth = 34;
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
    if (best && bd < 520) {
      ctx.beginPath();
      ctx.moveTo(door.outX, door.outY);
      ctx.lineTo(best.x, best.y);
      ctx.stroke();
    }
  }

  // Lacs : sable, eau peu profonde, eau profonde
  for (const l of map.lakes) {
    ctx.fillStyle = '#ecdca0';
    ctx.beginPath();
    ctx.arc(l.x, l.y, l.r + 52, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const l of map.lakes) {
    ctx.fillStyle = '#86d6ee';
    ctx.beginPath();
    ctx.arc(l.x, l.y, l.r + 14, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const l of map.lakes) {
    ctx.fillStyle = '#46a8da';
    ctx.beginPath();
    ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const l of map.lakes) {
    ctx.fillStyle = 'rgba(30,110,180,0.45)';
    ctx.beginPath();
    ctx.arc(l.x, l.y, l.r * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sols des bâtiments
  for (const b of map.buildings) {
    ctx.fillStyle = b.floorColor;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = 'rgba(0,0,0,0.08)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = b.x + 24; x < b.x + b.w; x += 24) {
      ctx.moveTo(x, b.y);
      ctx.lineTo(x, b.y + b.h);
    }
    ctx.stroke();
  }
  return { canvas, scale: GROUND_SCALE };
}

/** Fond de mini-carte : sol réduit + toits des bâtiments + noms des villes. */
export function renderMinimapBase(map: GameMap, ground: Ground, px = 640): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = px;
  c.height = px;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(ground.canvas, 0, 0, px, px);
  const k = px / map.size;
  for (const b of map.buildings) {
    ctx.fillStyle = b.roofColor;
    ctx.fillRect(b.x * k, b.y * k, Math.max(3, b.w * k), Math.max(3, b.h * k));
  }
  return c;
}
