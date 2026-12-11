import type { World } from '../game/world';
import type { Player } from '../game/types';

export interface MinimapOpts {
  big: boolean;
}

/** Dessine la mini-carte (ou la carte plein écran) dans un canvas carré. */
export function drawMinimap(canvas: HTMLCanvasElement, world: World, base: HTMLCanvasElement, viewer: Player, opts: MinimapOpts, time: number): void {
  const ctx = canvas.getContext('2d')!;
  const px = canvas.width;
  const k = px / world.map.size;
  ctx.clearRect(0, 0, px, px);
  ctx.drawImage(base, 0, 0, px, px);

  if (opts.big) {
    ctx.font = `800 ${Math.round(px * 0.026)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.fillStyle = '#fff';
    for (const t of world.map.towns) {
      ctx.strokeText(t.name, t.x * k, t.y * k - t.r * k * 0.5);
      ctx.fillText(t.name, t.x * k, t.y * k - t.r * k * 0.5);
    }
  }

  drawZoneAndPlane(ctx, world, k, opts.big, time);

  // Frappes aériennes et ravitaillements
  for (const st of world.director.strikes) {
    ctx.fillStyle = `rgba(255,60,50,${st.warn > 0 ? 0.35 + 0.25 * Math.sin(time * 10) : 0.5})`;
    ctx.beginPath();
    ctx.arc(st.x * k, st.y * k, Math.max(4, st.r * k), 0, Math.PI * 2);
    ctx.fill();
  }
  const s = opts.big ? 11 : 7;
  for (const d of world.director.drops) {
    const x = d.x * k;
    const y = d.y * k;
    ctx.fillStyle = '#2f6fd6';
    ctx.strokeStyle = '#ffd93d';
    ctx.lineWidth = 2;
    ctx.fillRect(x - s / 2, y - s / 2, s, s);
    ctx.strokeRect(x - s / 2, y - s / 2, s, s);
    if (d.fall > 0) {
      ctx.strokeStyle = `rgba(255,217,61,${0.8 - 0.8 * ((time * 1.5) % 1)})`;
      ctx.beginPath();
      ctx.arc(x, y, s + ((time * 1.5) % 1) * 12, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Joueur
  if (viewer.state !== 'dead') {
    const x = viewer.x * k;
    const y = viewer.y * k;
    const s = opts.big ? 9 : 6;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(viewer.angle);
    ctx.fillStyle = '#ffd93d';
    ctx.strokeStyle = '#1b1b25';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(s * 1.3, 0);
    ctx.lineTo(-s, s * 0.9);
    ctx.lineTo(-s * 0.5, 0);
    ctx.lineTo(-s, -s * 0.9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    // pulsation
    ctx.strokeStyle = `rgba(255,217,61,${0.6 - 0.6 * ((time * 1.2) % 1)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, s + ((time * 1.2) % 1) * 14, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** Surcharge : cercles de zone et trajectoire de l'avion. */
function drawZoneAndPlane(ctx: CanvasRenderingContext2D, world: World, k: number, big: boolean, time: number): void {
  const z = world.zone;
  {
    // Tempête : tout ce qui est hors de la zone actuelle
    ctx.save();
    ctx.fillStyle = 'rgba(150,40,200,0.32)';
    ctx.beginPath();
    ctx.rect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.arc(z.x * k, z.y * k, Math.max(0, z.r * k), 0, Math.PI * 2, true);
    ctx.fill('evenodd');
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = big ? 3 : 2;
    ctx.beginPath();
    ctx.arc(z.x * k, z.y * k, Math.max(0, z.r * k), 0, Math.PI * 2);
    ctx.stroke();
    if (z.state !== 'done' && z.nr < z.r - 1) {
      ctx.strokeStyle = z.shrinking ? '#ff6b6b' : '#7cc7ff';
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(z.nx * k, z.ny * k, Math.max(0, z.nr * k), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  const pl = world.plane;
  if (pl.active) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -time * 20;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pl.sx * k, pl.sy * k);
    ctx.lineTo(pl.ex * k, pl.ey * k);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.translate(pl.x * k, pl.y * k);
    ctx.rotate(pl.angle);
    const s = big ? 12 : 8;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#1b1b25';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(s, 0);
    ctx.lineTo(-s, s * 0.9);
    ctx.lineTo(-s * 0.4, 0);
    ctx.lineTo(-s, -s * 0.9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
