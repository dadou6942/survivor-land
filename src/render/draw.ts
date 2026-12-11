import type { Building, Obstacle } from '../game/map';
import type { Player } from '../game/types';
import { CONSUMABLES, LootItem, RARITY_COLORS, RARITY_SHORT, WEAPONS, WeaponKind, lootColor, FISTS } from '../game/items';
import { easeOutCubic, lerp } from '../util/math';

const OUTLINE = 'rgba(20,20,28,0.78)';
const HAIR = ['#2b1d14', '#5a3a1e', '#c9a050', '#8b2f1e', '#1c1c1c', '#7d7d7d'];

export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
  const b = Math.max(0, Math.min(255, (n & 255) + amt));
  return `rgb(${r},${g},${b})`;
}

export function drawShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, alpha = 0.22): void {
  ctx.fillStyle = `rgba(0,0,0,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

// ───────────────────────── Armes ─────────────────────────

/** Dessine une arme pointant vers +x, origine à la poignée. */
export function drawWeaponShape(ctx: CanvasRenderingContext2D, kind: WeaponKind): void {
  const d = WEAPONS[kind];
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = OUTLINE;
  const rect = (x: number, y: number, w: number, h: number, c: string): void => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.fill();
    ctx.stroke();
  };
  switch (kind) {
    case 'pistol':
      rect(-2, -1.5, 5, 7, '#4a4f55');
      rect(-1, -3, d.length - 2, 5, d.color);
      rect(d.length - 6, -3.4, 6, 5.8, '#2b2f33');
      break;
    case 'smg':
      rect(0, 1, 5, 9, '#3a3f44');
      rect(-3, -3, d.length, 6, d.color);
      rect(d.length - 8, -4, 9, 5, '#2b2f33');
      rect(8, 3, 4, 7, '#2b2f33');
      break;
    case 'ar':
      rect(-9, -2.5, 10, 6, '#5d4630');
      rect(0, -3.2, d.length - 2, 6.4, d.color);
      rect(d.length - 12, -2, 14, 4, '#2b2f33');
      rect(10, 3, 5, 8, '#2b2f33');
      rect(6, -5, 8, 2.5, '#222');
      break;
    case 'sniper':
      rect(-10, -2.5, 12, 6, '#4b3a2a');
      rect(0, -2.4, d.length, 5, d.color);
      rect(d.length - 6, -1.6, 10, 3.2, '#1f262c');
      rect(10, -6.4, 14, 4.2, '#15191d');
      ctx.fillStyle = '#7ad7ff';
      ctx.fillRect(22, -5.6, 2, 2.6);
      break;
    case 'shotgun':
      rect(-9, -2.8, 11, 6.4, '#7b4a28');
      rect(0, -2.8, d.length, 5.6, '#3c3f44');
      rect(10, -3.6, 11, 7.2, '#8a5a30');
      break;
    case 'bat':
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.moveTo(-3, -2);
      ctx.lineTo(d.length - 6, -3.8);
      ctx.quadraticCurveTo(d.length + 2, 0, d.length - 6, 3.8);
      ctx.lineTo(-3, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case 'knife':
      rect(-6, -2, 8, 4, '#3d2b1f');
      ctx.fillStyle = '#e8eef2';
      ctx.beginPath();
      ctx.moveTo(2, -2.4);
      ctx.lineTo(d.length, -0.4);
      ctx.lineTo(2, 2.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case 'revolver':
      rect(-3, -1.5, 6, 8, '#5b3a22');
      rect(-1, -3, d.length - 2, 5, d.color);
      ctx.fillStyle = '#6d757e';
      ctx.beginPath();
      ctx.arc(6, -0.5, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    case 'lmg':
      rect(-10, -3, 11, 7, '#2e3329');
      rect(0, -3.8, d.length - 10, 7.6, d.color);
      rect(d.length - 12, -1.8, 14, 3.6, '#22261f');
      rect(8, 3.5, 10, 8, '#5b5f45');
      rect(4, -6, 14, 2.6, '#22261f');
      break;
    case 'crossbow':
      rect(-8, -2.4, 26, 4.8, d.color);
      ctx.strokeStyle = '#3b2a1a';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(14, 0, 11, -1.25, 1.25);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(240,240,240,0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(14 + Math.cos(-1.25) * 11, Math.sin(-1.25) * 11);
      ctx.lineTo(6, 0);
      ctx.lineTo(14 + Math.cos(1.25) * 11, Math.sin(1.25) * 11);
      ctx.stroke();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.6;
      rect(6, -1, d.length - 4, 2, '#c9a36b');
      break;
    case 'rocket':
      rect(-6, 2, 6, 8, '#2b2f33');
      rect(-12, -4.6, d.length + 4, 9.2, d.color);
      rect(-14, -5.4, 5, 10.8, '#2f3b27');
      rect(d.length - 10, -5.4, 6, 10.8, '#2f3b27');
      ctx.fillStyle = '#e0503a';
      ctx.beginPath();
      ctx.moveTo(d.length - 4, -3.6);
      ctx.lineTo(d.length + 4, 0);
      ctx.lineTo(d.length - 4, 3.6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case 'katana':
      rect(-6, -1.8, 12, 3.6, '#2b2233');
      rect(5, -3.6, 2.6, 7.2, '#c9a24a');
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.moveTo(7.6, -1.8);
      ctx.lineTo(d.length - 2, -1.2);
      ctx.quadraticCurveTo(d.length + 3, 0.2, d.length - 2, 1.4);
      ctx.lineTo(7.6, 1.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case 'pan':
      rect(-4, -1.8, 18, 3.6, '#2a2c30');
      ctx.fillStyle = '#44484e';
      ctx.beginPath();
      ctx.arc(d.length - 6, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#5a5f66';
      ctx.beginPath();
      ctx.arc(d.length - 6, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      break;
  }
}

// ───────────────────────── Joueurs ─────────────────────────

export interface PlayerDrawOpts {
  alpha: number;
  time: number;
  local: boolean;
  showLabel: boolean;
}

const ARMOR_COLORS = ['', '#9ec9ef', '#c7a6ff', '#ffbb55'];

export function drawPlayer(ctx: CanvasRenderingContext2D, p: Player, o: PlayerDrawOpts): void {
  const def = p.slots[p.sel] ? WEAPONS[p.slots[p.sel]!.kind] : FISTS;
  const item = p.slots[p.sel];
  ctx.save();
  ctx.globalAlpha = o.alpha;
  drawShadow(ctx, p.x + 3, p.y + 5, 17, 14, 0.2);
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle);

  const speed = Math.hypot(p.vx, p.vy);
  const sw = Math.sin(p.stepPhase * 1.7) * Math.min(1, speed / 120) * 8;

  // Pieds
  ctx.fillStyle = '#3a2d2a';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.8;
  for (const s of [1, -1]) {
    ctx.beginPath();
    ctx.ellipse(sw * s, 8.5 * s, 6, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Sac à dos
  ctx.fillStyle = shade(p.cloth, -55);
  ctx.beginPath();
  ctx.roundRect(-20, -8, 9, 16, 3);
  ctx.fill();
  ctx.stroke();

  // Corps
  ctx.fillStyle = p.cloth;
  ctx.beginPath();
  ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
  ctx.fill();
  if (p.outfit !== 'plain') drawOutfit(ctx, p.outfit, p.cloth);
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = OUTLINE;
  ctx.beginPath();
  ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
  ctx.stroke();
  // reflet
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.arc(-3, -5, 8, 0, Math.PI * 2);
  ctx.fill();
  if (p.armor > 0) {
    ctx.strokeStyle = ARMOR_COLORS[p.armor];
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 12.5, -1.3, 1.3);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 12.5, Math.PI - 1.3, Math.PI + 1.3);
    ctx.stroke();
  }

  // Bras / arme
  const armsBack = item ? !def.melee : false;
  const recoil = (Math.min(1, p.recoilT / 0.12)) * 3.5;
  if (item && armsBack) {
    ctx.save();
    ctx.translate(8 - recoil, 4);
    drawWeaponShape(ctx, item.kind);
    ctx.restore();
    drawHand(ctx, 9 - recoil, 5.5, p.skin);
    drawHand(ctx, 9 + def.length * 0.55 - recoil, 2, p.skin);
    if (p.muzzleT > 0) drawMuzzle(ctx, 8 + def.length + 3 - recoil, 4, p.muzzleT / 0.07, item.kind === 'shotgun' ? 1.5 : 1);
  } else if (item) {
    const prog = p.swingT > 0 ? 1 - p.swingT / 0.22 : 0;
    const ang = p.swingT > 0 ? lerp(-1.25, 1.15, easeOutCubic(prog)) : -0.35;
    ctx.save();
    ctx.translate(9, 9);
    ctx.rotate(ang);
    drawWeaponShape(ctx, item.kind);
    drawHand(ctx, 0, 0, p.skin);
    ctx.restore();
    drawHand(ctx, 8, -9, p.skin);
  } else {
    // poings
    const prog = p.swingT > 0 ? Math.sin((1 - p.swingT / 0.22) * Math.PI) : 0;
    const side = (Math.floor(p.lastShotAt * 10) & 1) === 0 ? 1 : -1;
    drawHand(ctx, 11 + (side === 1 ? prog * 15 : 0), 9, p.skin);
    drawHand(ctx, 11 + (side === -1 ? prog * 15 : 0), -9, p.skin);
  }

  // Tête
  ctx.fillStyle = p.skin;
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = OUTLINE;
  ctx.beginPath();
  ctx.arc(1, 0, 10.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = HAIR[p.id % HAIR.length];
  ctx.beginPath();
  ctx.arc(1, 0, 10.5, Math.PI * 0.5, Math.PI * 1.5);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(1, 0, 10.5, 0, Math.PI * 2);
  ctx.stroke();
  // Yeux
  ctx.fillStyle = '#16161c';
  for (const s of [1, -1]) {
    ctx.beginPath();
    ctx.arc(7, 3.7 * s, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#fff';
  for (const s of [1, -1]) {
    ctx.beginPath();
    ctx.arc(7.6, 3.2 * s, 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  if (p.hat !== 'none') drawHat(ctx, p.hat, p.cloth);
  ctx.restore();

  // Boisson énergisante : traînée d'éclairs
  if (p.boostT > 0 && Math.hypot(p.vx, p.vy) > 60) {
    ctx.save();
    ctx.globalAlpha = o.alpha * 0.5;
    ctx.strokeStyle = '#ffcf3a';
    ctx.lineWidth = 2.4;
    const sp = Math.hypot(p.vx, p.vy);
    const bx = -p.vx / sp;
    const by = -p.vy / sp;
    for (const k of [-7, 7]) {
      ctx.beginPath();
      ctx.moveTo(p.x + bx * 18 - by * k, p.y + by * 18 + bx * k);
      ctx.lineTo(p.x + bx * 34 - by * k * 1.3, p.y + by * 34 + bx * k * 1.3);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Flash de dégâts
  if (p.hitFlash > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.75, p.hitFlash * 5);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Bulle de bouclier
  if (p.shield > 0) {
    ctx.save();
    ctx.globalAlpha = 0.2 + 0.25 * (p.shield / 100);
    ctx.strokeStyle = '#6cc0ff';
    ctx.fillStyle = 'rgba(110,190,255,0.18)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 23, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Jauges d'utilisation / rechargement
  if (p.using) {
    ctx.save();
    ctx.strokeStyle = CONSUMABLES[p.using.kind].color;
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 27, -Math.PI / 2, -Math.PI / 2 + (p.using.t / p.using.dur) * Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (p.reloadT > 0 && item) {
    const d = WEAPONS[item.kind];
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 27, -Math.PI / 2, -Math.PI / 2 + (1 - p.reloadT / d.reload) * Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  if (p.rootT > 0) {
    ctx.save();
    ctx.strokeStyle = '#d4a05a';
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 21, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (o.showLabel) drawLabel(ctx, p, o.local);
}

/** Motif de tenue, dessiné dans le cercle du corps (repère tourné, face vers +x). */
function drawOutfit(ctx: CanvasRenderingContext2D, outfit: string, cloth: string): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
  ctx.clip();
  if (outfit === 'stripes') {
    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    for (const x of [-11, -3, 5]) ctx.fillRect(x, -16, 4, 32);
  } else if (outfit === 'camo') {
    const blobs: [number, number, number, string][] = [
      [-8, -6, 6, shade(cloth, -50)], [4, 8, 5.5, shade(cloth, 40)], [-2, 6, 4, shade(cloth, -70)],
      [6, -9, 4.5, shade(cloth, -35)], [-10, 7, 4, shade(cloth, 30)],
    ];
    for (const [x, y, r, c] of blobs) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (outfit === 'star') {
    ctx.fillStyle = '#ffd93d';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const r = i % 2 === 0 ? 8 : 3.4;
      ctx.lineTo(-9 + Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Accessoire de tête, centré sur la tête (1, 0), rayon 10,5. */
function drawHat(ctx: CanvasRenderingContext2D, hat: string, cloth: string): void {
  ctx.save();
  ctx.translate(1, 0);
  ctx.lineWidth = 2;
  ctx.strokeStyle = OUTLINE;
  const circle = (x: number, y: number, r: number, c: string): void => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };
  switch (hat) {
    case 'cap': {
      ctx.fillStyle = shade(cloth, -20);
      ctx.beginPath();
      ctx.ellipse(8, 0, 7.5, 8.5, 0, -Math.PI / 2, Math.PI / 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = cloth;
      ctx.beginPath();
      ctx.arc(-1, 0, 10, Math.PI * 0.5, Math.PI * 1.5);
      ctx.lineTo(4, -10);
      ctx.lineTo(4, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'beanie':
      ctx.fillStyle = '#c0392b';
      ctx.beginPath();
      ctx.arc(0, 0, 10.5, Math.PI * 0.42, Math.PI * 1.58);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(-3, -9.5, 2.4, 19);
      circle(-6, 0, 3.4, '#f4f4f4');
      break;
    case 'bandana':
      ctx.fillStyle = '#d63031';
      ctx.beginPath();
      ctx.arc(0, 0, 11, Math.PI * 0.62, Math.PI * 1.38);
      ctx.arc(0, 0, 6, Math.PI * 1.38, Math.PI * 0.62, true);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(-17, -4);
      ctx.lineTo(-16, 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case 'cowboy':
      ctx.fillStyle = '#8a5a2b';
      ctx.beginPath();
      ctx.ellipse(-1, 0, 15, 17, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      circle(-1, 0, 8.5, '#a06a35');
      ctx.strokeStyle = '#3b2412';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(-1, 0, 8.5, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'party': {
      ctx.fillStyle = '#ff6fa8';
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#ffd93d';
      ctx.lineWidth = 2;
      for (const r of [3.5, 6.5]) {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = OUTLINE;
      circle(0, 0, 2.4, '#7be07f');
      break;
    }
    case 'helmet':
      circle(0, 0, 12, '#5b6b3a');
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.beginPath();
      ctx.arc(-2, -3, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3b4626';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'viking':
      ctx.fillStyle = '#f1e6c8';
      for (const s of [1, -1]) {
        ctx.beginPath();
        ctx.moveTo(-2, s * 8);
        ctx.quadraticCurveTo(-4, s * 20, 6, s * 21);
        ctx.quadraticCurveTo(0, s * 15, 3, s * 8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      circle(0, 0, 10.8, '#8f979e');
      ctx.fillStyle = '#6b7178';
      ctx.fillRect(-1.5, -10.5, 3, 21);
      break;
    case 'crown': {
      ctx.fillStyle = '#ffcc2e';
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const r = i % 2 === 0 ? 11.5 : 7.5;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      circle(0, 0, 3, '#e74c3c');
      break;
    }
    default:
      break;
  }
  ctx.restore();
}

function drawHand(ctx: CanvasRenderingContext2D, x: number, y: number, skin: string): void {
  ctx.fillStyle = skin;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(x, y, 4.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawMuzzle(ctx: CanvasRenderingContext2D, x: number, y: number, k: number, scale: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.random() * 0.6);
  const s = (6 + 9 * k) * scale;
  ctx.fillStyle = '#fff3b0';
  ctx.strokeStyle = '#ffb347';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const r = i % 2 === 0 ? s : s * 0.42;
    ctx.lineTo(Math.cos(a) * r * (Math.cos(a) > 0 ? 1.5 : 0.7), Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawLabel(ctx: CanvasRenderingContext2D, p: Player, local: boolean): void {
  ctx.save();
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.fillStyle = local ? '#ffe27a' : '#ffffff';
  ctx.strokeText(p.name, p.x, p.y - 33);
  ctx.fillText(p.name, p.x, p.y - 33);
  if (!local && (p.hp < 100 || p.shield > 0)) {
    const w = 34;
    const x = p.x - w / 2;
    const y = p.y - 29;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x - 1, y - 1, w + 2, 6);
    ctx.fillStyle = p.hp > 50 ? '#5fe08a' : p.hp > 25 ? '#ffd24a' : '#ff5d5d';
    ctx.fillRect(x, y, (w * p.hp) / 100, 4);
    if (p.shield > 0) {
      ctx.fillStyle = '#6cc0ff';
      ctx.fillRect(x, y - 3, (w * p.shield) / 100, 2);
    }
  }
  ctx.restore();
}

export function drawCorpse(ctx: CanvasRenderingContext2D, p: Player, alpha: number): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle + 0.4);
  ctx.fillStyle = shade(p.cloth, -40);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = p.skin;
  ctx.beginPath();
  ctx.arc(2, 0, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 1.6;
  for (const s of [1, -1]) {
    ctx.beginPath();
    ctx.moveTo(5, 3 * s - 2);
    ctx.lineTo(9, 3 * s + 2);
    ctx.moveTo(9, 3 * s - 2);
    ctx.lineTo(5, 3 * s + 2);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawParachute(ctx: CanvasRenderingContext2D, p: Player, time: number): void {
  const k = Math.min(1, p.fallT / 0.5);
  const rise = 46 * k;
  drawShadow(ctx, p.x + 24, p.y + 28, 26, 14, 0.18);
  // sangles
  ctx.strokeStyle = 'rgba(40,40,40,0.7)';
  ctx.lineWidth = 1.3;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + i * 14, p.y - rise);
    ctx.stroke();
  }
  // voile
  const r = 36 * Math.min(1, 0.4 + k);
  ctx.save();
  ctx.translate(p.x, p.y - rise);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 === 0 ? p.cloth : '#f4f4f4';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, (i / 6) * Math.PI * 2 + time * 0.05, ((i + 1) / 6) * Math.PI * 2 + time * 0.05);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// ───────────────────────── Décor ─────────────────────────

function wobble(o: Obstacle, time: number): number {
  const s = time - o.hitT;
  return s < 0.2 ? Math.sin(s * 70) * 3.5 * (1 - s / 0.2) : 0;
}

export function drawWallRect(ctx: CanvasRenderingContext2D, o: Obstacle, wallColor: string): void {
  ctx.fillStyle = wallColor;
  ctx.fillRect(o.x, o.y, o.w, o.h);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(o.x, o.y, o.w, Math.min(4, o.h));
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(o.x, o.y, o.w, o.h);
}

export function drawRock(ctx: CanvasRenderingContext2D, o: Obstacle): void {
  drawShadow(ctx, o.x + 5, o.y + 8, o.r * 1.05, o.r * 0.85, 0.22);
  ctx.beginPath();
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 0.86 + 0.18 * Math.sin(o.id * 12.9898 + i * 4.1);
    const x = o.x + Math.cos(a) * o.r * k;
    const y = o.y + Math.sin(a) * o.r * k;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = '#8f979e';
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.ellipse(o.x - o.r * 0.25, o.y - o.r * 0.3, o.r * 0.5, o.r * 0.33, -0.5, 0, Math.PI * 2);
  ctx.fill();
}

export function drawCrate(ctx: CanvasRenderingContext2D, o: Obstacle, time: number): void {
  const ox = wobble(o, time);
  const x = o.x + ox;
  drawShadow(ctx, o.x + o.w / 2 + 4, o.y + o.h / 2 + 6, o.w * 0.6, o.h * 0.5, 0.2);
  ctx.fillStyle = '#c28a4a';
  ctx.fillRect(x, o.y, o.w, o.h);
  ctx.strokeStyle = '#8a5b2b';
  ctx.lineWidth = 3;
  ctx.strokeRect(x + 2, o.y + 2, o.w - 4, o.h - 4);
  ctx.beginPath();
  ctx.moveTo(x + 3, o.y + 3);
  ctx.lineTo(x + o.w - 3, o.y + o.h - 3);
  ctx.moveTo(x + o.w - 3, o.y + 3);
  ctx.lineTo(x + 3, o.y + o.h - 3);
  ctx.stroke();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = OUTLINE;
  ctx.strokeRect(x, o.y, o.w, o.h);
  if (o.hp < o.maxHp * 0.5) {
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x + 6, o.y + 4);
    ctx.lineTo(x + 14, o.y + 15);
    ctx.lineTo(x + 9, o.y + 24);
    ctx.stroke();
  }
}

/** Caisse de ravitaillement (posée), ou en vol si `lift` > 0. */
export function drawSupplyCrate(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, time: number, hitT = -9, damaged = false): void {
  const w = time - hitT < 0.2 ? Math.sin((time - hitT) * 70) * 3 : 0;
  ctx.save();
  ctx.translate(x + w, y);
  ctx.fillStyle = '#2f6fd6';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(-s, -s, s * 2, s * 2, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffd93d';
  ctx.fillRect(-s, -4, s * 2, 8);
  ctx.fillRect(-4, -s, 8, s * 2);
  ctx.strokeRect(-s, -4, s * 2, 8);
  ctx.strokeRect(-4, -s, 8, s * 2);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? 7 : 3;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  if (damaged) {
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-s + 5, -s + 4);
    ctx.lineTo(-s + 13, -s + 14);
    ctx.lineTo(-s + 8, -s + 22);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawBarrel(ctx: CanvasRenderingContext2D, o: Obstacle, time: number): void {
  const ox = wobble(o, time);
  const x = o.x + ox;
  drawShadow(ctx, o.x + 4, o.y + 7, o.r * 1.05, o.r * 0.85, 0.2);
  const base = o.id % 2 === 0 ? '#c0392b' : '#2e7dbf';
  ctx.fillStyle = base;
  ctx.beginPath();
  ctx.arc(x, o.y, o.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.strokeStyle = shade(base, -45);
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(x, o.y, o.r * 0.68, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.beginPath();
  ctx.ellipse(x - o.r * 0.3, o.y - o.r * 0.3, o.r * 0.38, o.r * 0.24, -0.6, 0, Math.PI * 2);
  ctx.fill();
}

export function drawTreeTrunk(ctx: CanvasRenderingContext2D, o: Obstacle): void {
  drawShadow(ctx, o.x + 10, o.y + 16, 34, 22, 0.2);
  ctx.fillStyle = '#7a5130';
  ctx.beginPath();
  ctx.arc(o.x, o.y, 9, 0, Math.PI * 2);
  ctx.fill();
}

const SPRITE_SCALE = 2;
const treeSprites = new Map<number, HTMLCanvasElement>();
const bushSprites = new Map<number, HTMLCanvasElement>();

/** Sprite pré-rendu : une seule copie d'image par frame au lieu d'une dizaine de tracés. */
function sprite(cache: Map<number, HTMLCanvasElement>, key: number, half: number, paint: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  let c = cache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = Math.ceil(half * 2 * SPRITE_SCALE);
    const g = c.getContext('2d')!;
    g.scale(SPRITE_SCALE, SPRITE_SCALE);
    g.translate(half, half);
    paint(g);
    cache.set(key, c);
  }
  return c;
}

export function drawTreeCanopy(ctx: CanvasRenderingContext2D, o: Obstacle, time: number, alpha: number): void {
  const w = wobble(o, time);
  const v = o.id % 5;
  const half = 52;
  const img = sprite(treeSprites, v, half, (g) => paintCanopy(g, 0, 0, 38 + v * 1.6));
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, o.x + w - half, o.y - 4 - half, half * 2, half * 2);
  ctx.globalAlpha = 1;
}

function paintCanopy(ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number): void {
  ctx.save();
  const blobs = [
    [0, 0, 1], [-0.55, -0.1, 0.62], [0.5, -0.25, 0.6], [0.1, 0.55, 0.6], [-0.1, -0.58, 0.55],
  ];
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = 'rgba(15,45,25,0.8)';
  ctx.fillStyle = '#2f8f4c';
  for (const [bx, by, br] of blobs) {
    ctx.beginPath();
    ctx.arc(cx + bx * R * 0.62, cy + by * R * 0.62, R * br * 0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  // les contours internes sont masqués par un second remplissage
  ctx.fillStyle = '#35a156';
  for (const [bx, by, br] of blobs) {
    ctx.beginPath();
    ctx.arc(cx + bx * R * 0.62, cy + by * R * 0.62, R * br * 0.78 - 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(190,255,170,0.28)';
  ctx.beginPath();
  ctx.arc(cx - R * 0.22, cy - R * 0.25, R * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawBush(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number): void {
  const key = Math.round(r / 2) * 2;
  const half = key * 1.12 + 3;
  const img = sprite(bushSprites, key, half, (g) => paintBush(g, 0, 0, key));
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, x - half, y - half, half * 2, half * 2);
  ctx.globalAlpha = 1;
}

function paintBush(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.save();
  ctx.fillStyle = '#3e9a45';
  ctx.strokeStyle = 'rgba(15,50,25,0.8)';
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = '#4fb356';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(210,255,190,0.3)';
  ctx.beginPath();
  ctx.arc(x - r * 0.2, y - r * 0.22, r * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawRoof(ctx: CanvasRenderingContext2D, b: Building, alpha: number): void {
  if (alpha < 0.02) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(b.x + 8, b.y + 10, b.w, b.h);
  ctx.fillStyle = b.roofColor;
  ctx.fillRect(b.x, b.y, b.w, b.h);
  // deux pans
  const horizontal = b.w >= b.h;
  ctx.fillStyle = 'rgba(255,255,255,0.13)';
  if (horizontal) ctx.fillRect(b.x, b.y, b.w, b.h / 2);
  else ctx.fillRect(b.x, b.y, b.w / 2, b.h);
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (horizontal) {
    for (let x = b.x + 22; x < b.x + b.w; x += 22) {
      ctx.moveTo(x, b.y);
      ctx.lineTo(x, b.y + b.h);
    }
    ctx.moveTo(b.x, b.y + b.h / 2);
    ctx.lineTo(b.x + b.w, b.y + b.h / 2);
  } else {
    for (let y = b.y + 22; y < b.y + b.h; y += 22) {
      ctx.moveTo(b.x, y);
      ctx.lineTo(b.x + b.w, y);
    }
    ctx.moveTo(b.x + b.w / 2, b.y);
    ctx.lineTo(b.x + b.w / 2, b.y + b.h);
  }
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(25,20,20,0.75)';
  ctx.strokeRect(b.x, b.y, b.w, b.h);
  // Entrées : une encoche de bois sur le bord du toit avec une flèche vers l'intérieur
  for (const d of b.doors) {
    const horizontal = d.side === 'n' || d.side === 's';
    const w = horizontal ? 66 : 16;
    const h = horizontal ? 16 : 66;
    ctx.fillStyle = '#7a5230';
    ctx.fillRect(d.x - w / 2, d.y - h / 2, w, h);
    ctx.strokeStyle = 'rgba(20,12,8,0.85)';
    ctx.lineWidth = 3;
    ctx.strokeRect(d.x - w / 2, d.y - h / 2, w, h);
    const ix = d.inX - d.x;
    const iy = d.inY - d.y;
    const n = Math.hypot(ix, iy) || 1;
    const ux = ix / n;
    const uy = iy / n;
    ctx.fillStyle = '#ffd93d';
    ctx.beginPath();
    ctx.moveTo(d.x + ux * 7, d.y + uy * 7);
    ctx.lineTo(d.x - ux * 3 - uy * 7, d.y - uy * 3 + ux * 7);
    ctx.lineTo(d.x - ux * 3 + uy * 7, d.y - uy * 3 - ux * 7);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// ───────────────────────── Butin ─────────────────────────

const glowCache = new Map<string, HTMLCanvasElement>();
function glowSprite(color: string): HTMLCanvasElement {
  let c = glowCache.get(color);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    glowCache.set(color, c);
  }
  return c;
}

export function drawLoot(ctx: CanvasRenderingContext2D, item: LootItem, x: number, y: number, time: number, highlight: boolean, glow = true): void {
  const color = lootColor(item);
  const pulse = 0.55 + 0.25 * Math.sin(time * 3 + x * 0.05);
  ctx.save();
  ctx.translate(x, y);
  if (glow || highlight) {
    ctx.globalAlpha = pulse + (highlight ? 0.2 : 0);
    ctx.drawImage(glowSprite(color), -30, -30, 60, 60);
    ctx.globalAlpha = 1;
  }
  const bob = Math.sin(time * 2.4 + x) * 1.2;
  ctx.translate(0, bob);
  ctx.fillStyle = 'rgba(18,22,30,0.82)';
  ctx.strokeStyle = color;
  ctx.lineWidth = highlight ? 3.4 : 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  drawLootIcon(ctx, item);
  ctx.restore();
}

function drawLootIcon(ctx: CanvasRenderingContext2D, item: LootItem): void {
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = OUTLINE;
  switch (item.type) {
    case 'weapon': {
      const d = WEAPONS[item.weapon.kind];
      const k = Math.min(1, 24 / (d.length + 6));
      ctx.save();
      ctx.scale(k, k);
      ctx.translate(-d.length / 2, 0);
      drawWeaponShape(ctx, item.weapon.kind);
      ctx.restore();
      // pastille de rareté avec sa lettre (lisible sans distinguer les couleurs)
      ctx.fillStyle = RARITY_COLORS[item.weapon.rarity];
      ctx.beginPath();
      ctx.arc(13, -13, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#10131a';
      ctx.font = '900 8px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(RARITY_SHORT[item.weapon.rarity], 13, -12.6);
      ctx.textBaseline = 'alphabetic';
      break;
    }
    case 'ammo': {
      ctx.fillStyle = lootColor(item);
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.roundRect(i * 6 - 2, -8, 4.4, 14, 2);
        ctx.fill();
        ctx.stroke();
      }
      break;
    }
    case 'consumable': {
      const kind = item.kind;
      if (kind === 'bandage') {
        ctx.fillStyle = '#f4f4f4';
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        drawCross(ctx, 0, 0, 5, '#e74c3c');
      } else if (kind === 'medkit') {
        ctx.fillStyle = '#f4f4f4';
        ctx.beginPath();
        ctx.roundRect(-10, -7.5, 20, 15, 3);
        ctx.fill();
        ctx.stroke();
        drawCross(ctx, 0, 0, 6, '#e74c3c');
      } else if (kind === 'shieldS' || kind === 'shieldL') {
        const s = kind === 'shieldL' ? 1.25 : 0.95;
        ctx.fillStyle = kind === 'shieldL' ? '#2f7bff' : '#6cb8ff';
        ctx.beginPath();
        ctx.moveTo(0, -9 * s);
        ctx.quadraticCurveTo(9 * s, -2 * s, 0, 9 * s);
        ctx.quadraticCurveTo(-9 * s, -2 * s, 0, -9 * s);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath();
        ctx.ellipse(-2.5, -2, 1.8, 3.2, 0.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'soda') {
        ctx.fillStyle = '#ffcf3a';
        ctx.beginPath();
        ctx.roundRect(-5.5, -9, 11, 18, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#2b2b2b';
        ctx.beginPath();
        ctx.moveTo(1.5, -6);
        ctx.lineTo(-3, 1);
        ctx.lineTo(0, 1);
        ctx.lineTo(-1.5, 6);
        ctx.lineTo(3, -1);
        ctx.lineTo(0, -1);
        ctx.closePath();
        ctx.fill();
      } else if (kind === 'smoke') {
        ctx.fillStyle = '#9aa3ad';
        ctx.beginPath();
        ctx.roundRect(-6, -8, 12, 17, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e8edf2';
        for (const [x, y, r] of [[-4, -10, 4], [2, -12, 5], [6, -8, 3.5]]) {
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (kind === 'grenade') {
        ctx.fillStyle = '#6b7d3a';
        ctx.beginPath();
        ctx.ellipse(0, 1.5, 7.5, 8.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#9aa0a6';
        ctx.fillRect(-2.5, -9, 5, 4);
        ctx.strokeRect(-2.5, -9, 5, 4);
      } else {
        ctx.fillStyle = '#b0793a';
        ctx.beginPath();
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const r = i % 2 === 0 ? 9 : 5.5;
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      break;
    }
    case 'armor': {
      ctx.fillStyle = lootColor(item);
      ctx.beginPath();
      ctx.moveTo(-9, -8);
      ctx.lineTo(-3, -8);
      ctx.lineTo(0, -5);
      ctx.lineTo(3, -8);
      ctx.lineTo(9, -8);
      ctx.lineTo(7, 9);
      ctx.lineTo(-7, 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
  }
}

function drawCross(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x - s, y - s / 3, s * 2, (s * 2) / 3);
  ctx.fillRect(x - s / 3, y - s, (s * 2) / 3, s * 2);
}

/** Avion de transport vu de dessus (nez vers +x). */
export function drawPlaneSprite(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, time: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = OUTLINE;
  // ailes
  ctx.fillStyle = '#e8edf2';
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(-14, -78);
  ctx.lineTo(-34, -78);
  ctx.lineTo(-18, 0);
  ctx.lineTo(-34, 78);
  ctx.lineTo(-14, 78);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // stabilisateurs
  ctx.beginPath();
  ctx.moveTo(-70, 0);
  ctx.lineTo(-96, -28);
  ctx.lineTo(-108, -28);
  ctx.lineTo(-92, 0);
  ctx.lineTo(-108, 28);
  ctx.lineTo(-96, 28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // fuselage
  ctx.fillStyle = '#f7f9fb';
  ctx.beginPath();
  ctx.moveTo(86, 0);
  ctx.quadraticCurveTo(78, -17, 40, -17);
  ctx.lineTo(-88, -11);
  ctx.lineTo(-88, 11);
  ctx.lineTo(40, 17);
  ctx.quadraticCurveTo(78, 17, 86, 0);
  ctx.fill();
  ctx.stroke();
  // bandeau et cockpit
  ctx.fillStyle = '#e74c3c';
  ctx.fillRect(-40, -15, 18, 30);
  ctx.fillStyle = '#6cc0ff';
  ctx.beginPath();
  ctx.ellipse(56, 0, 14, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // hélices
  ctx.fillStyle = 'rgba(30,30,40,0.35)';
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.translate(14, s * 44);
    ctx.rotate(time * 40);
    ctx.fillRect(-2, -20, 4, 40);
    ctx.restore();
  }
  ctx.restore();
}

/** Vantail de porte entrouvert, dessiné côté intérieur de l'ouverture. */
export function drawDoor(ctx: CanvasRenderingContext2D, d: Building['doors'][number]): void {
  const half = 33;
  let hx = d.x;
  let hy = d.y;
  let tx = d.x;
  let ty = d.y;
  if (d.side === 'n' || d.side === 's') {
    const dir = d.side === 'n' ? 1 : -1;
    hx = d.x - half;
    tx = hx + 9;
    ty = hy + dir * 31;
  } else {
    const dir = d.side === 'w' ? 1 : -1;
    hy = d.y - half;
    ty = hy + 9;
    tx = hx + dir * 31;
  }
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(20,12,8,0.85)';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  ctx.strokeStyle = '#a9733a';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.lineTo(tx, ty);
  ctx.stroke();
}
