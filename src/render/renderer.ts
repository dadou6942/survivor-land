import { CFG } from '../game/config';
import type { World } from '../game/world';
import type { Building, Obstacle } from '../game/map';
import type { GameEvent, Player } from '../game/types';
import { WEAPONS, FISTS } from '../game/items';
import { currentDef } from '../game/player';
import { Camera } from './camera';
import { Fx } from './fx';
import { Ground, renderMinimapBase } from './terrain';
import {
  drawBarrel, drawBush, drawCorpse, drawCrate, drawDoor, drawLoot, drawParachute, drawPlaneSprite, drawPlayer, drawRock,
  drawRoof, drawShadow, drawSupplyCrate, drawTreeCanopy, drawTreeTrunk, drawWallRect,
} from './draw';
import { SUPPLY_FALL } from '../game/events';
import { damp } from '../util/math';

export interface RenderView {
  viewer: Player;
  /** Position du curseur en pixels écran (null sur mobile). */
  cursor: { x: number; y: number } | null;
  /** Le joueur spectateur n'a pas de crosshair. */
  spectating: boolean;
  /** Ligne de visée tactile. */
  aimLine: { angle: number; firing: boolean } | null;
}

/** 0 = basse, 1 = moyenne, 2 = haute. */
export type QualityLevel = 0 | 1 | 2;

export class Renderer {
  readonly cam = new Camera();
  readonly fx = new Fx();
  readonly ground: Ground;
  readonly minimapBase: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private oceanGrad: CanvasGradient | null = null;
  private time = 0;
  private roofAlpha = new Map<number, number>();
  private canopyAlpha = new Map<number, number>();
  /** Joueurs dessinés cette image (avec leur opacité), pour les barres au-dessus des têtes. */
  private overhead: { p: Player; alpha: number }[] = [];
  private hitMarker = 0;
  private killMarker = 0;
  private dmgFlash = 0;
  private crossKick = 0;
  private stormFlash = 0;
  private lastViewer: Player | null = null;
  /** Directions d'où viennent les tirs reçus (arcs rouges autour du joueur observé). */
  private dmgDirs: { p: Player; x: number; y: number; t: number; k: number }[] = [];

  /** Niveau de détail du rendu. */
  quality: QualityLevel = 2;
  /** Atténuation des flashs (option « effets réduits »). */
  fxMul = 1;
  private vignette: HTMLCanvasElement;

  private visWalls: Obstacle[] = [];
  private visLow: Obstacle[] = [];
  private visTrees: Obstacle[] = [];

  constructor(private canvas: HTMLCanvasElement, private world: World) {
    this.ctx = canvas.getContext('2d')!;
    this.ground = new Ground(world.map);
    this.minimapBase = renderMinimapBase(world.map, this.ground);
    // Vignette pré-rendue en basse résolution (dégradé doux : l'étirement est invisible).
    this.vignette = document.createElement('canvas');
    this.vignette.width = this.vignette.height = 128;
    const g = this.vignette.getContext('2d')!;
    const grad = g.createRadialGradient(64, 64, 26, 64, 64, 92);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }

  setQuality(q: QualityLevel): void {
    this.quality = q;
    this.fx.max = q === 0 ? 320 : q === 1 ? 700 : 1400;
  }

  resize(w: number, h: number, dpr: number): void {
    this.dpr = dpr;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.cam.resize(w, h);
  }

  // ───────────────────────── Évènements → effets ─────────────────────────

  handleEvents(events: GameEvent[], viewer: Player | null): void {
    const fx = this.fx;
    const cam = this.cam;
    for (const e of events) {
      switch (e.type) {
        case 'shot': {
          const def = e.p.slots[e.p.sel] ? WEAPONS[e.p.slots[e.p.sel]!.kind] : FISTS;
          const tipX = e.x + Math.cos(e.angle) * (def.length + 14);
          const tipY = e.y + Math.sin(e.angle) * (def.length + 14);
          if (e.melee) {
            fx.slash(e.x, e.y, e.angle, def.range, (def.arc * Math.PI) / 360);
          } else {
            fx.casing(e.x + Math.cos(e.angle) * 12, e.y + Math.sin(e.angle) * 12, e.angle);
            fx.smoke(tipX, tipY, 1, 5);
            if (def.kind === 'sniper') fx.ring(tipX, tipY, 6, 'rgba(255,255,255,0.6)', 0.25, 160);
          }
          if (e.p === viewer) {
            cam.addTrauma(e.kick * 0.035);
            this.crossKick = Math.min(26, this.crossKick + e.kick * 3);
          }
          break;
        }
        case 'hit': {
          const ang = e.attacker ? Math.atan2(e.target.y - e.attacker.y, e.target.x - e.attacker.x) : Math.random() * 6;
          if (e.shieldHit) fx.burst(e.x, e.y, 6, { kind: 'spark', color: '#8fd0ff', speed: 220, life: 0.25, size: 6, angle: ang, arc: 3 });
          else fx.blood(e.x, e.y, ang, 7);
          const big = e.dmg >= 40;
          fx.text(e.x, e.y - 18, String(Math.round(e.dmg)), e.shieldHit ? '#8fd0ff' : big ? '#ffd24a' : '#ffffff', big ? 20 : 15);
          if (e.attacker === viewer && e.target !== viewer) this.hitMarker = 0.18;
          if (e.target === viewer) {
            this.dmgFlash = Math.min(1, this.dmgFlash + 0.35 + e.dmg / 60);
            cam.addTrauma(0.12 + e.dmg / 120);
            if (e.attacker && e.attacker !== viewer) this.addDamageDir(e.attacker, e.dmg);
          }
          break;
        }
        case 'obstacleHit': {
          if (e.kind === 'tree') fx.leaves(e.x, e.y, 3);
          else if (e.kind === 'crate' || e.kind === 'barrel') fx.debris(e.x, e.y, e.kind === 'crate' ? ['#c28a4a', '#8a5b2b'] : ['#c0392b', '#7a7f85'], 3, 160);
          else fx.sparks(e.x, e.y, e.angle, '#ffe9a0', 5);
          break;
        }
        case 'destroy': {
          if (e.kind === 'tree') fx.leaves(e.x, e.y, 22);
          else if (e.kind === 'crate') fx.debris(e.x, e.y, ['#c28a4a', '#8a5b2b', '#d8a768'], 16, 260);
          else fx.debris(e.x, e.y, ['#c0392b', '#2e7dbf', '#7a7f85'], 14, 240);
          if (viewer && Math.hypot(e.x - viewer.x, e.y - viewer.y) < 500) cam.addTrauma(0.06);
          break;
        }
        case 'explosion': {
          fx.explosion(e.x, e.y, e.radius);
          if (viewer) {
            const d = Math.hypot(e.x - viewer.x, e.y - viewer.y);
            if (d < 1000) cam.addTrauma(0.75 * (1 - d / 1000));
          }
          break;
        }
        case 'kill': {
          if (e.killer && e.killer === viewer) this.killMarker = 0.5;
          break;
        }
        case 'land': {
          fx.ring(e.p.x, e.p.y, 8, 'rgba(255,255,255,0.7)', 0.45, 220);
          fx.burst(e.p.x, e.p.y, 10, { kind: 'smoke', color: 'rgba(235,225,200,0.6)', speed: 120, life: 0.7, size: 8, drag: 3, grow: 30 });
          if (e.p === viewer) cam.addTrauma(0.2);
          break;
        }
        case 'supplyLanded': {
          fx.ring(e.x, e.y, 14, 'rgba(255,255,255,0.8)', 0.5, 260);
          fx.burst(e.x, e.y, 16, { kind: 'smoke', color: 'rgba(235,225,200,0.7)', speed: 160, life: 0.9, size: 10, drag: 3, grow: 34 });
          if (viewer && Math.hypot(e.x - viewer.x, e.y - viewer.y) < 700) cam.addTrauma(0.25);
          break;
        }
        case 'trapTriggered': {
          fx.sparks(e.x, e.y, 0, '#ffd27a', 10);
          fx.ring(e.x, e.y, 10, 'rgba(255,210,120,0.8)', 0.35, 200);
          if (e.victim === viewer) cam.addTrauma(0.3);
          break;
        }
        case 'heal': {
          fx.burst(e.p.x, e.p.y, 8, { kind: 'blob', color: ['#7dffa8', '#c6ffd9'], speed: 90, life: 0.7, size: 3.5, drag: 2 });
          fx.ring(e.p.x, e.p.y, 12, 'rgba(120,255,170,0.7)', 0.5, 120);
          break;
        }
        case 'zoneTick': {
          if (e.p === viewer) {
            this.stormFlash = 1;
            cam.addTrauma(0.08);
          }
          fx.text(e.p.x, e.p.y - 18, String(Math.round(e.dmg)), '#d58cff', 14);
          break;
        }
        case 'death': {
          fx.blood(e.p.x, e.p.y, Math.random() * 6.28, 16);
          fx.ring(e.p.x, e.p.y, 10, 'rgba(255,255,255,0.5)', 0.5, 160);
          if (viewer && Math.hypot(e.p.x - viewer.x, e.p.y - viewer.y) < 600) cam.addTrauma(0.1);
          break;
        }
        default:
          break;
      }
    }
  }

  // ───────────────────────── Rendu ─────────────────────────

  render(dt: number, view: RenderView): void {
    const { ctx, cam, world } = this;
    const v = view.viewer;
    this.time += dt;
    // changement de joueur observé (spectateur) : transition de caméra
    const switched = this.lastViewer !== null && this.lastViewer !== v;
    this.lastViewer = v;
    if (switched) this.dmgDirs.length = 0;

    // Caméra
    if (v.state === 'plane') cam.setZoomFactor(0.62);
    else if (v.state === 'falling') cam.setZoomFactor(0.82);
    else cam.setZoomFactor(1);
    cam.update(dt);
    cam.follow(v.x, v.y, dt, switched);

    this.fx.update(dt);
    this.hitMarker = Math.max(0, this.hitMarker - dt);
    this.killMarker = Math.max(0, this.killMarker - dt);
    this.dmgFlash = Math.max(0, this.dmgFlash - dt * 1.6);
    this.stormFlash = Math.max(0, this.stormFlash - dt * 2);
    this.crossKick = damp(this.crossKick, 0, 9, dt);
    for (const d of this.dmgDirs) {
      d.t -= dt;
      // l'arc suit le tireur tant qu'il est en vie
      if (d.p.state === 'alive') {
        d.x = d.p.x;
        d.y = d.p.y;
      }
    }
    if (this.dmgDirs.length && this.dmgDirs[0].t <= 0) this.dmgDirs = this.dmgDirs.filter((d) => d.t > 0);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#236fa6';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(...cam.worldTransform(this.dpr));

    const L = cam.left - 60;
    const R = cam.right + 60;
    const T = cam.top - 60;
    const B = cam.bottom + 60;
    const inView = (x: number, y: number, pad = 0): boolean => x > L - pad && x < R + pad && y > T - pad && y < B + pad;

    // Au-delà de la carte : le même dégradé d'océan que le sol, sans cassure au bord
    const size = this.world.map.size;
    if (L < 0 || T < 0 || R > size || B > size) {
      if (!this.oceanGrad) {
        this.oceanGrad = ctx.createLinearGradient(0, 0, size, size);
        this.oceanGrad.addColorStop(0, '#2c88c4');
        this.oceanGrad.addColorStop(1, '#236fa6');
      }
      ctx.fillStyle = this.oceanGrad;
      ctx.fillRect(L, T, R - L, B - T);
    }
    // Sol : seule la portion visible de l'image est copiée
    this.drawGround(ctx, L, T, R, B);
    if (this.quality > 0) this.drawWater(ctx, inView);
    this.drawStrikes(ctx, inView);

    // Collecte des obstacles visibles
    this.visWalls.length = 0;
    this.visLow.length = 0;
    this.visTrees.length = 0;
    world.map.queryObstacles(L - 40, T - 40, R + 40, B + 40, (o) => {
      if (o.kind === 'wall') this.visWalls.push(o);
      else if (o.kind === 'tree') this.visTrees.push(o);
      else this.visLow.push(o);
    });

    // Butin
    const near = world.nearestLoot(v.x, v.y, CFG.PICKUP_RANGE);
    for (const l of world.loot) {
      if (inView(l.x, l.y, 30)) drawLoot(ctx, l.item, l.x, l.y, this.time, l === near && v.state === 'alive', this.quality > 0);
    }

    // Pièges
    for (const t of world.traps) {
      if (!inView(t.x, t.y)) continue;
      const mine = t.owner === v;
      const close = Math.hypot(t.x - v.x, t.y - v.y) < 220;
      if (!mine && !close) continue;
      this.drawTrap(ctx, t.x, t.y, t.arm > 0, mine ? 1 : 0.4);
    }

    // Murs, rochers, caisses
    const wallColor = '#5b4636';
    for (const o of this.visWalls) drawWallRect(ctx, o, wallColor);
    for (const b of world.map.buildings) {
      if (!inView(b.x + b.w / 2, b.y + b.h / 2, Math.max(b.w, b.h))) continue;
      for (const d of b.doors) drawDoor(ctx, d);
    }
    for (const o of this.visLow) {
      if (o.kind === 'rock') drawRock(ctx, o);
      else if (o.kind === 'crate') drawCrate(ctx, o, world.time);
      else if (o.kind === 'supply') drawSupplyCrate(ctx, o.x + o.w / 2, o.y + o.h / 2, o.w / 2, world.time, o.hitT, o.hp < o.maxHp * 0.5);
      else drawBarrel(ctx, o, world.time);
    }
    for (const o of this.visTrees) drawTreeTrunk(ctx, o);

    // Cadavres
    for (const p of world.players) {
      if (p.state !== 'dead' || !inView(p.x, p.y)) continue;
      const age = world.time - p.diedAt;
      if (age < 6) drawCorpse(ctx, p, Math.max(0, 1 - age / 6) * 0.9);
    }

    // Joueurs (triés par y pour un recouvrement naturel)
    const drawn = world.players.filter((p) => p.state !== 'dead' && inView(p.x, p.y, 40));
    drawn.sort((a, b) => a.y - b.y);
    if (this.quality > 0) for (const p of drawn) this.footsteps(p);
    this.overhead.length = 0;
    for (const p of drawn) this.drawOnePlayer(ctx, p, v);

    // Grenades
    for (const g of world.grenades) {
      if (!inView(g.x, g.y)) continue;
      const f = Math.min(1, g.flight / g.flightDur);
      const h = Math.sin(f * Math.PI) * 46;
      drawShadow(ctx, g.x, g.y + 3, 6, 4, 0.3);
      ctx.fillStyle = g.kind === 'smoke' ? '#9aa3ad' : '#6b7d3a';
      ctx.strokeStyle = 'rgba(20,20,28,0.8)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(g.x, g.y - h, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (f >= 1 && g.kind === 'frag') {
        const blink = Math.sin(g.fuse * (14 + (2.2 - g.fuse) * 8)) > 0;
        ctx.fillStyle = blink ? '#ff4d3d' : '#3c4a1e';
        ctx.beginPath();
        ctx.arc(g.x, g.y - 1, 2.6, 0, Math.PI * 2);
        ctx.fill();
        if (g.fuse < 0.9) {
          ctx.strokeStyle = 'rgba(255,90,60,0.5)';
          ctx.setLineDash([6, 6]);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(g.x, g.y, CFG.GRENADE_RADIUS, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }

    // Balles
    ctx.lineCap = 'round';
    for (const b of world.bullets) {
      if (!inView(b.x, b.y)) continue;
      if (b.look === 'rocket' || b.look === 'bolt') {
        this.drawProjectile(ctx, b.x, b.y, Math.atan2(b.vy, b.vx), b.look);
        continue;
      }
      const speed = Math.hypot(b.vx, b.vy) || 1;
      const len = Math.min(52, speed * 0.036);
      const tx2 = b.x - (b.vx / speed) * len;
      const ty2 = b.y - (b.vy / speed) * len;
      ctx.strokeStyle = 'rgba(255,200,90,0.28)';
      ctx.lineWidth = b.width * 2.6;
      ctx.beginPath();
      ctx.moveTo(tx2, ty2);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width;
      ctx.beginPath();
      ctx.moveTo(tx2, ty2);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // Cimes des arbres, buissons
    // Le feuillage devient presque transparent dès qu'il recouvre le joueur, même en bordure
    let covered = false;
    for (const o of this.visTrees) {
      const under = v.state === 'alive' && Math.hypot(o.x - v.x, o.y - 4 - v.y) < 40 + v.radius;
      if (under) covered = true;
      const cur = this.canopyAlpha.get(o.id) ?? 1;
      const next = damp(cur, under ? 0.25 : 1, 14, dt);
      if (next > 0.995) this.canopyAlpha.delete(o.id);
      else this.canopyAlpha.set(o.id, next);
      drawTreeCanopy(ctx, o, world.time, next);
    }
    if (covered) {
      // contour clair : on se repère même sous les branches
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(v.x, v.y, v.radius + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    for (const b of world.map.bushes) {
      if (!inView(b.x, b.y, b.r)) continue;
      const inside = Math.hypot(b.x - v.x, b.y - v.y) < b.r * 0.9 && v.state === 'alive';
      drawBush(ctx, b.x, b.y, b.r, inside ? 0.62 : 1);
    }

    this.drawSmokes(ctx, inView);

    // Toits
    for (const b of world.map.buildings) {
      if (!inView(b.x + b.w / 2, b.y + b.h / 2, Math.max(b.w, b.h))) continue;
      const inside = v.state === 'alive' && this.insideBuilding(b, v);
      const cur = this.roofAlpha.get(b.id) ?? 1;
      const next = damp(cur, inside ? 0 : 1, 12, dt);
      this.roofAlpha.set(b.id, next);
      drawRoof(ctx, b, next);
    }

    this.drawDrops(ctx, inView);
    this.drawPlane(ctx);
    if (view.aimLine && v.state === 'alive' && !view.spectating) this.drawAimZone(ctx, v, view.aimLine);
    this.drawFx(ctx, inView);
    this.drawZone(ctx, L, T, R, B);

    // Espace écran
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawOverheads(ctx, v);
    this.drawScreenEffects(ctx, view);
  }

  private stepCount = new Map<number, number>();

  /** Petits nuages de poussière (ou éclaboussures dans l'eau) à chaque foulée. */
  private footsteps(p: Player): void {
    if (p.state !== 'alive') return;
    const speed = Math.hypot(p.vx, p.vy);
    if (speed < 80) return;
    const n = Math.floor(p.stepPhase * 0.62);
    if (this.stepCount.get(p.id) === n) return;
    this.stepCount.set(p.id, n);
    const bx = p.x - (p.vx / speed) * 12;
    const by = p.y - (p.vy / speed) * 12;
    if (p.inWater) this.fx.ring(bx, by, 4, 'rgba(255,255,255,0.7)', 0.35, 70);
    else this.fx.burst(bx, by, 1, { kind: 'smoke', color: 'rgba(225,215,180,0.55)', speed: 14, life: 0.45, size: 3.2, drag: 2, grow: 12 });
  }

  private insideBuilding(b: Building, p: Player): boolean {
    return p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h;
  }

  private drawOnePlayer(ctx: CanvasRenderingContext2D, p: Player, viewer: Player): void {
    const isViewer = p === viewer;
    if (p.state === 'falling') {
      drawPlayer(ctx, p, { alpha: 1, time: this.time, local: isViewer, showLabel: false });
      drawParachute(ctx, p, this.time);
      this.overhead.push({ p, alpha: 1 });
      return;
    }
    if (p.state === 'plane') return;
    let alpha = 1;
    // caché dans la fumée (sauf de près, ou si l'on est dans le même nuage)
    if (!isViewer && this.world.smokes.length && this.world.inSmoke(p.x, p.y)) {
      const d = Math.hypot(p.x - viewer.x, p.y - viewer.y);
      if (d > 90 && !(this.world.inSmoke(viewer.x, viewer.y) && d < 200)) return;
      alpha = 0.6;
    }
    if (!isViewer && p.inBush) {
      const d = Math.hypot(p.x - viewer.x, p.y - viewer.y);
      const shotRecently = this.world.time - p.lastShotAt < 1.2;
      if (d > 150 && !shotRecently) return;
      alpha = 0.7;
    } else if (isViewer && p.inBush) alpha = 0.75;
    if (p.inWater) {
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2;
      const k = (this.time * 1.4) % 1;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 6, 18 + k * 10, 12 + k * 7, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawPlayer(ctx, p, { alpha, time: this.time, local: isViewer, showLabel: false });
    this.overhead.push({ p, alpha });
  }

  private drawTrap(ctx: CanvasRenderingContext2D, x: number, y: number, arming: boolean, alpha: number): void {
    ctx.save();
    ctx.globalAlpha = alpha * (arming ? 0.7 : 1);
    ctx.translate(x, y);
    ctx.fillStyle = '#5b5f66';
    ctx.strokeStyle = 'rgba(20,20,28,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = arming ? '#d9d9d9' : '#f2c14e';
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = i % 2 === 0 ? 14 : 8;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawWater(ctx: CanvasRenderingContext2D, inView: (x: number, y: number, pad?: number) => boolean): void {
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    this.world.map.lakes.forEach((l, i) => {
      if (!inView(l.x, l.y, l.r)) return;
      for (let k = 0; k < 3; k++) {
        const a0 = this.time * 0.35 + i * 1.7 + k * 2.1;
        ctx.beginPath();
        ctx.arc(l.x, l.y, l.r * (0.38 + k * 0.22) + Math.sin(this.time + k + i) * 4, a0, a0 + 0.9);
        ctx.stroke();
      }
    });
  }

  private drawFx(ctx: CanvasRenderingContext2D, inView: (x: number, y: number, pad?: number) => boolean): void {
    for (const p of this.fx.list) {
      if (!inView(p.x, p.y, 60)) continue;
      const k = Math.max(0, p.life / p.max);
      switch (p.kind) {
        case 'spark': {
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = k;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
          ctx.stroke();
          break;
        }
        case 'blob':
          ctx.globalAlpha = Math.min(1, k * 1.6);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.4 + k * 0.6), 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'smoke':
          ctx.globalAlpha = k * 0.8;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.5, p.size), 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'debris':
        case 'leaf': {
          ctx.globalAlpha = Math.min(1, k * 2);
          ctx.fillStyle = p.color;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          if (p.kind === 'leaf') {
            ctx.beginPath();
            ctx.ellipse(0, 0, p.size, p.size * 0.5, 0, 0, Math.PI * 2);
            ctx.fill();
          } else ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
          ctx.restore();
          break;
        }
        case 'slash': {
          const half = p.arc ?? 0.8;
          ctx.globalAlpha = k * 0.8;
          ctx.strokeStyle = 'rgba(255,255,255,0.9)';
          ctx.lineWidth = 7 * k + 1.5;
          ctx.lineCap = 'round';
          const sweep = 1 - k;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.8, p.rot - half + sweep * half * 0.8, p.rot + half * (0.4 + sweep * 0.6));
          ctx.stroke();
          break;
        }
        case 'casing':
          ctx.globalAlpha = Math.min(1, k * 2);
          ctx.fillStyle = p.color;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillRect(-p.size, -p.size / 2, p.size * 2, p.size);
          ctx.restore();
          break;
        case 'ring':
          ctx.globalAlpha = k;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 3 + 4 * k;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(1, p.size), 0, Math.PI * 2);
          ctx.stroke();
          break;
        case 'flash':
          ctx.globalAlpha = k * 0.85;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(1, p.size), 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'text':
          ctx.globalAlpha = Math.min(1, k * 2);
          ctx.font = `800 ${p.size}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.lineWidth = 3.5;
          ctx.strokeStyle = 'rgba(0,0,0,0.7)';
          ctx.fillStyle = p.color;
          ctx.strokeText(p.text ?? '', p.x, p.y);
          ctx.fillText(p.text ?? '', p.x, p.y);
          break;
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Tempête : voile violet hors du cercle sûr, bord animé et prochain cercle annoncé. */
  private drawZone(ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number): void {
    const z = this.world.zone;
    const far = (x: number, y: number): number => Math.hypot(x - z.x, y - z.y);
    const allInside = Math.max(far(l, t), far(r, t), far(l, b), far(r, b)) < z.r;
    // cercle entièrement hors de la vue : rien à dessiner de son bord
    const cx = Math.max(l, Math.min(z.x, r));
    const cy = Math.max(t, Math.min(z.y, b));
    const edgeVisible = !allInside && Math.hypot(cx - z.x, cy - z.y) < z.r + 10;
    ctx.save();
    if (!allInside) {
      ctx.beginPath();
      ctx.rect(l - 100, t - 100, r - l + 200, b - t + 200);
      if (edgeVisible) ctx.arc(z.x, z.y, Math.max(0.01, z.r), 0, Math.PI * 2, true);
      ctx.fillStyle = 'rgba(122,32,176,0.36)';
      ctx.fill('evenodd');
    }
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(205,120,255,0.85)';
    ctx.beginPath();
    ctx.arc(z.x, z.y, Math.max(0.01, z.r), 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.setLineDash([26, 18]);
    ctx.lineDashOffset = -this.time * 30;
    ctx.stroke();
    if (z.state !== 'done' && z.nr < z.r - 2) {
      ctx.setLineDash([14, 12]);
      ctx.lineDashOffset = -this.time * 20;
      ctx.lineWidth = 3;
      ctx.strokeStyle = z.shrinking ? 'rgba(255,110,110,0.9)' : 'rgba(255,255,255,0.8)';
      ctx.beginPath();
      ctx.arc(z.nx, z.ny, z.nr, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawPlane(ctx: CanvasRenderingContext2D): void {
    const pl = this.world.plane;
    if (!pl.active) return;
    drawShadow(ctx, pl.x + 70, pl.y + 90, 90, 22, 0.16);
    drawPlaneSprite(ctx, pl.x, pl.y, pl.angle, this.time);
  }

  private drawScreenEffects(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const { cam } = this;
    const v = view.viewer;
    const w = cam.w;
    const h = cam.h;

    // Vignette de dégâts / vie faible
    const low = v.state === 'alive' && v.hp < 30 ? (0.25 + 0.15 * Math.sin(this.time * 6)) * (1 - v.hp / 30) : 0;
    const a = Math.min(0.75, this.dmgFlash * 0.6 + low);
    if (a > 0.01) this.drawVignette(ctx, w, h, 'rgb(220,20,40)', a * this.fxMul);
    if (this.stormFlash > 0.01) this.drawVignette(ctx, w, h, 'rgb(170,60,230)', this.stormFlash * 0.45 * this.fxMul);

    if (v.state === 'alive') {
      this.drawThreatArrows(ctx, v);
      this.drawDamageDirs(ctx, v);
    }

    if (view.cursor && !view.spectating && v.state === 'alive') this.drawCrosshair(ctx, view.cursor.x, view.cursor.y, v);
  }

  private addDamageDir(attacker: Player, dmg: number): void {
    const k = Math.min(1, 0.45 + dmg / 40);
    const cur = this.dmgDirs.find((d) => d.p === attacker);
    if (cur) {
      cur.t = 1.2;
      cur.k = Math.max(cur.k, k);
    } else {
      this.dmgDirs.push({ p: attacker, x: attacker.x, y: attacker.y, t: 1.2, k });
      if (this.dmgDirs.length > 6) this.dmgDirs.shift();
    }
  }

  /** Arc rouge autour du personnage, tourné vers celui qui vient de le toucher. */
  private drawDamageDirs(ctx: CanvasRenderingContext2D, v: Player): void {
    if (!this.dmgDirs.length) return;
    const { cam } = this;
    const cx = cam.worldToScreenX(v.x);
    const cy = cam.worldToScreenY(v.y);
    // assez près du personnage pour ne pas passer sous l'interface du bas sur un petit téléphone
    const r = Math.min(130, Math.max(64, Math.min(cam.w, cam.h) * 0.25));
    ctx.save();
    ctx.lineCap = 'round';
    for (const d of this.dmgDirs) {
      if (d.t <= 0) continue;
      const a = Math.atan2(d.y - v.y, d.x - v.x);
      const alpha = Math.min(1, d.t / 0.5) * (0.55 + 0.45 * d.k);
      const half = 0.3;
      ctx.globalAlpha = alpha * 0.35;
      ctx.strokeStyle = '#ff2b2b';
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.arc(cx, cy, r, a - half, a + half);
      ctx.stroke();
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#ff3b30';
      ctx.beginPath();
      ctx.arc(cx, cy, r, a - half, a + half);
      ctx.stroke();
      // pointe vers l'extérieur
      const tx = cx + Math.cos(a) * (r + 16);
      const ty = cy + Math.sin(a) * (r + 16);
      ctx.fillStyle = '#ff3b30';
      ctx.strokeStyle = 'rgba(20,10,10,0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(cx + Math.cos(a - 0.09) * (r + 4), cy + Math.sin(a - 0.09) * (r + 4));
      ctx.lineTo(cx + Math.cos(a + 0.09) * (r + 4), cy + Math.sin(a + 0.09) * (r + 4));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Petite flèche au bord de l'écran pour un ennemi hors champ, proche, qui tire dans notre direction.
   * Repose uniquement sur ce qui se voit (son arme pointée vers nous, un tir récent).
   */
  private drawThreatArrows(ctx: CanvasRenderingContext2D, v: Player): void {
    const { cam, world } = this;
    const w = cam.w;
    const h = cam.h;
    // zone libre de l'interface (compteurs et carte en haut, barres et boutons en bas)
    const left = 36;
    const right = w - 36;
    const top = h * 0.24 + 20;
    const bottom = h - Math.max(130, h * 0.3);
    const cx = cam.worldToScreenX(v.x);
    const cy = cam.worldToScreenY(v.y);
    for (const p of world.players) {
      if (p === v || p.state !== 'alive') continue;
      if (world.time - p.lastShotAt > 0.9) continue;
      const dx = v.x - p.x;
      const dy = v.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1300 || dist < 1) continue;
      const sx = cam.worldToScreenX(p.x);
      const sy = cam.worldToScreenY(p.y);
      if (sx > 0 && sx < w && sy > 0 && sy < h) continue;
      let diff = Math.atan2(dy, dx) - p.angle;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      if (Math.abs(diff) > 0.3) continue;
      // point du bord de l'écran sur la droite joueur → ennemi
      const ux = sx - cx;
      const uy = sy - cy;
      const kx = ux > 0 ? (right - cx) / ux : ux < 0 ? (left - cx) / ux : Infinity;
      const ky = uy > 0 ? Math.max(0, bottom - cy) / uy : uy < 0 ? Math.min(0, top - cy) / uy : Infinity;
      const k = Math.min(kx, ky);
      const ax = cx + ux * k;
      const ay = cy + uy * k;
      const a = Math.atan2(uy, ux);
      const pulse = 1 + 0.12 * Math.sin(this.time * 14);
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(a);
      ctx.scale(pulse, pulse);
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = '#ff3b30';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2.5;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-9, -11);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-9, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawCrosshair(ctx: CanvasRenderingContext2D, x: number, y: number, v: Player): void {
    const def = currentDef(v);
    const wx = this.cam.screenToWorldX(x);
    const wy = this.cam.screenToWorldY(y);
    let enemy = false;
    for (const p of this.world.players) {
      if (p === v || p.state !== 'alive') continue;
      if (Math.hypot(p.x - wx, p.y - wy) < p.radius + 6) {
        enemy = true;
        break;
      }
    }
    const col = enemy ? '#ff5d5d' : '#ffffff';
    const gap = 7 + def.spread * 0.9 + this.crossKick;
    ctx.save();
    ctx.translate(x, y);
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    for (const pass of [0, 1]) {
      ctx.strokeStyle = pass === 0 ? 'rgba(0,0,0,0.55)' : col;
      ctx.lineWidth = pass === 0 ? 4.4 : 2.2;
      if (def.melee) {
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * gap, Math.sin(a) * gap);
          ctx.lineTo(Math.cos(a) * (gap + 8), Math.sin(a) * (gap + 8));
          ctx.stroke();
        }
      }
    }
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(0, 0, 1.6, 0, Math.PI * 2);
    ctx.fill();

    // Rechargement / utilisation autour du viseur
    let prog = -1;
    const item = v.slots[v.sel];
    if (v.reloadT > 0 && item) prog = 1 - v.reloadT / WEAPONS[item.kind].reload;
    else if (v.using) prog = v.using.t / v.using.dur;
    if (prog >= 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, gap + 16, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
      ctx.stroke();
    }

    // Marqueur de touche
    if (this.hitMarker > 0 || this.killMarker > 0) {
      const k = Math.max(this.hitMarker / 0.18, this.killMarker / 0.5);
      const s = 7 + (1 - k) * 5 + (this.killMarker > 0 ? 4 : 0);
      ctx.strokeStyle = this.killMarker > 0 ? '#ff4d4d' : '#ffffff';
      ctx.lineWidth = 3;
      ctx.globalAlpha = Math.min(1, k * 1.5);
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * s, Math.sin(a) * s);
        ctx.lineTo(Math.cos(a) * (s + 8), Math.sin(a) * (s + 8));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** Roquette (avec traînée de fumée) ou carreau d'arbalète. */
  private drawProjectile(ctx: CanvasRenderingContext2D, x: number, y: number, a: number, look: 'rocket' | 'bolt'): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(20,20,28,0.8)';
    if (look === 'rocket') {
      if (this.quality > 0) this.fx.smoke(x - Math.cos(a) * 16, y - Math.sin(a) * 16, 1, 6, 'rgba(200,200,200,0.6)');
      ctx.fillStyle = '#ffb347';
      ctx.beginPath();
      ctx.moveTo(-12, -3);
      ctx.lineTo(-22 - Math.random() * 6, 0);
      ctx.lineTo(-12, 3);
      ctx.fill();
      ctx.fillStyle = '#5f7a46';
      ctx.fillRect(-12, -3.5, 18, 7);
      ctx.strokeRect(-12, -3.5, 18, 7);
      ctx.fillStyle = '#e0503a';
      ctx.beginPath();
      ctx.moveTo(6, -3.5);
      ctx.lineTo(13, 0);
      ctx.lineTo(6, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#7a5230';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-20, 0);
      ctx.lineTo(6, 0);
      ctx.stroke();
      ctx.fillStyle = '#d0d6dc';
      ctx.beginPath();
      ctx.moveTo(6, -3);
      ctx.lineTo(12, 0);
      ctx.lineTo(6, 3);
      ctx.fill();
      ctx.fillStyle = '#e74c3c';
      ctx.fillRect(-20, -3, 5, 6);
    }
    ctx.restore();
  }

  /** Nuages de fumée : plusieurs bouffées grises qui ondulent. */
  private drawSmokes(ctx: CanvasRenderingContext2D, inView: (x: number, y: number, pad?: number) => boolean): void {
    for (const s of this.world.smokes) {
      if (!inView(s.x, s.y, s.r)) continue;
      const fade = Math.min(1, (s.life - s.t) / 2) * Math.min(1, s.t * 3);
      ctx.fillStyle = 'rgba(214,218,224,0.8)';
      const n = this.quality === 0 ? 5 : 9;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + s.t * 0.15;
        const d = i === 0 ? 0 : s.r * 0.5;
        const r = s.r * (i === 0 ? 0.7 : 0.48) + Math.sin(s.t * 1.3 + i) * 4;
        ctx.globalAlpha = fade * 0.55;
        ctx.beginPath();
        ctx.arc(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Zones de frappe aérienne : alerte rouge clignotante puis bombardement. */
  private drawStrikes(ctx: CanvasRenderingContext2D, inView: (x: number, y: number, pad?: number) => boolean): void {
    for (const s of this.world.director.strikes) {
      if (!inView(s.x, s.y, s.r)) continue;
      const blink = s.warn > 0 ? 0.5 + 0.5 * Math.sin(this.time * 10) : 1;
      ctx.fillStyle = `rgba(230,40,40,${0.12 + 0.1 * blink})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.setLineDash([18, 12]);
      ctx.lineDashOffset = -this.time * 40;
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(255,70,60,0.9)';
      ctx.stroke();
      ctx.setLineDash([]);
      if (s.warn > 0) {
        ctx.font = '900 44px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 6;
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.fillStyle = '#ff5b4a';
        const txt = `⚠ ${Math.ceil(s.warn)}`;
        ctx.strokeText(txt, s.x, s.y + 14);
        ctx.fillText(txt, s.x, s.y + 14);
      }
    }
  }

  /** Ravitaillements en descente : ombre au sol qui grossit, caisse sous parachute. */
  private drawDrops(ctx: CanvasRenderingContext2D, inView: (x: number, y: number, pad?: number) => boolean): void {
    for (const d of this.world.director.drops) {
      if (d.fall <= 0 || !inView(d.x, d.y, 300)) continue;
      const k = d.fall / SUPPLY_FALL;
      const lift = k * 260;
      drawShadow(ctx, d.x, d.y + 4, 26 * (1 - k * 0.6), 18 * (1 - k * 0.6), 0.3);
      ctx.strokeStyle = 'rgba(255,217,61,0.85)';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(d.x, d.y, 30, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      const cy = d.y - lift;
      ctx.strokeStyle = 'rgba(40,40,40,0.7)';
      ctx.lineWidth = 1.5;
      for (const sx of [-18, 18]) {
        ctx.beginPath();
        ctx.moveTo(d.x + sx, cy - 10);
        ctx.lineTo(d.x + sx * 1.6, cy - 52);
        ctx.stroke();
      }
      ctx.fillStyle = '#e74c3c';
      ctx.beginPath();
      ctx.ellipse(d.x, cy - 58, 44, 22, 0, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,20,28,0.8)';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillRect(d.x - 7, cy - 78, 14, 20);
      drawSupplyCrate(ctx, d.x, cy, 23, this.time);
    }
  }

  /** Vignette colorée : le masque pré-rendu est teinté par composition. */
  private tint: HTMLCanvasElement | null = null;
  private drawVignette(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, alpha: number): void {
    if (!this.tint) {
      this.tint = document.createElement('canvas');
      this.tint.width = this.tint.height = 128;
    }
    const g = this.tint.getContext('2d')!;
    g.globalCompositeOperation = 'copy';
    g.drawImage(this.vignette, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, 128, 128);
    g.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.drawImage(this.tint, 0, 0, w, h);
    ctx.globalAlpha = 1;
  }

  /** Sol net à la résolution réelle de l'écran (tuiles), plafonnée en qualité basse. */
  private drawGround(ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number): void {
    const px = this.cam.restZoom * this.dpr;
    this.ground.setResolution(this.quality === 0 ? Math.min(1, px) : px);
    this.ground.draw(ctx, l, t, r, b, this.quality === 0 ? 3 : 5);
  }

  /**
   * Zone de visée au sol (mobile), à la manière des jeux d'arène : couloir pour les armes précises,
   * cône pour les armes dispersées, secteur pour la mêlée. Elle s'arrête sur le premier obstacle.
   */
  private drawAimZone(ctx: CanvasRenderingContext2D, p: Player, aim: { angle: number; firing: boolean }): void {
    const def = currentDef(p);
    const c = Math.cos(aim.angle);
    const s = Math.sin(aim.angle);
    const rgb = aim.firing ? '255,86,72' : '255,255,255';
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2;
    ctx.fillStyle = `rgba(${rgb},${aim.firing ? 0.28 : 0.22})`;
    ctx.strokeStyle = `rgba(${rgb},0.8)`;
    if (def.melee) {
      const half = ((def.arc || 90) * Math.PI) / 360;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.arc(p.x, p.y, def.range + 12, aim.angle - half, aim.angle + half);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }
    const start = 24;
    const range = def.range;
    const hit = this.world.map.raycast(p.x + c * start, p.y + s * start, p.x + c * range, p.y + s * range);
    const len = hit ? start + (range - start) * hit.t : range;
    const half = (def.spread * Math.PI) / 360;
    ctx.beginPath();
    if (def.pellets > 1 || def.spread >= 8) {
      // cône : la dispersion réelle de l'arme
      const a = Math.max(half, 0.06);
      ctx.moveTo(p.x + c * start, p.y + s * start);
      ctx.arc(p.x, p.y, len, aim.angle - a, aim.angle + a);
      ctx.closePath();
    } else {
      // couloir de la largeur d'un personnage
      const hw = 11;
      const nx = -s * hw;
      const ny = c * hw;
      const ex = p.x + c * len;
      const ey = p.y + s * len;
      ctx.moveTo(p.x + c * start + nx, p.y + s * start + ny);
      ctx.lineTo(ex + nx, ey + ny);
      ctx.arc(ex, ey, hw, aim.angle + Math.PI / 2, aim.angle - Math.PI / 2, true);
      ctx.lineTo(p.x + c * start - nx, p.y + s * start - ny);
      ctx.arc(p.x + c * start, p.y + s * start, hw, aim.angle - Math.PI / 2, aim.angle + Math.PI / 2, true);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
    const ex = p.x + c * len;
    const ey = p.y + s * len;
    if (def.explode) {
      // rayon d'explosion de la roquette au point d'impact
      ctx.setLineDash([8, 7]);
      ctx.beginPath();
      ctx.arc(ex, ey, def.explode, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (hit) {
      // obstacle sur la trajectoire : petite croix à l'endroit où les balles s'arrêtent
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - 6, ey - 6);
      ctx.lineTo(ex + 6, ey + 6);
      ctx.moveTo(ex + 6, ey - 6);
      ctx.lineTo(ex - 6, ey + 6);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Au-dessus de chaque personnage visible, à taille fixe à l'écran : nom, bouclier et vie
   * (vert pour soi, rouge pour les autres), et les munitions du chargeur sous sa propre barre.
   */
  private drawOverheads(ctx: CanvasRenderingContext2D, v: Player): void {
    const { cam } = this;
    const z = cam.zoom;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    for (const { p, alpha } of this.overhead) {
      const self = p === v;
      if (!self && this.hiddenFromViewer(p, v)) continue;
      const sx = cam.worldToScreenX(p.x);
      const sy = cam.worldToScreenY(p.y);
      if (sx < -60 || sx > cam.w + 60 || sy < -40 || sy > cam.h + 80) continue;
      ctx.globalAlpha = alpha;
      let y = sy - (p.radius + 8) * z - 2;
      if (p.state === 'falling') {
        if (!self) this.overheadName(ctx, p.name, sx, y - 22 * z);
        continue;
      }
      const bw = self ? 56 : 50;
      const x = Math.round(sx - bw / 2);
      // munitions (soi uniquement)
      const item = p.slots[p.sel];
      const wdef = item ? WEAPONS[item.kind] : null;
      if (self && item && wdef && !wdef.melee && wdef.mag > 0) {
        const h = 5;
        y -= h;
        ctx.fillStyle = 'rgba(14,18,28,0.8)';
        ctx.fillRect(x - 1, y - 1, bw + 2, h + 2);
        if (p.reloadT > 0) {
          const k = 1 - p.reloadT / wdef.reload;
          ctx.fillStyle = 'rgba(255,255,255,0.75)';
          ctx.fillRect(x, y, bw * k, h);
        } else if (wdef.mag <= 12) {
          const gap = 1.5;
          const sw = (bw - gap * (wdef.mag - 1)) / wdef.mag;
          for (let i = 0; i < wdef.mag; i++) {
            ctx.fillStyle = i < item.mag ? '#ffb21e' : 'rgba(255,255,255,0.12)';
            ctx.fillRect(x + i * (sw + gap), y, sw, h);
          }
        } else {
          ctx.fillStyle = '#ffb21e';
          ctx.fillRect(x, y, (bw * item.mag) / wdef.mag, h);
        }
        y -= 3;
      }
      // vie
      const hh = 8;
      y -= hh;
      ctx.fillStyle = 'rgba(14,18,28,0.85)';
      ctx.fillRect(x - 1.5, y - 1.5, bw + 3, hh + 3);
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fillRect(x, y, bw, hh);
      ctx.fillStyle = self ? (p.hp > 30 ? '#55dd6b' : '#ffcf3a') : '#ff4b4b';
      ctx.fillRect(x, y, (bw * Math.max(0, p.hp)) / CFG.MAX_HP, hh);
      // bouclier, juste au-dessus
      if (p.shield > 0) {
        const sh = 4;
        y -= sh + 1.5;
        ctx.fillStyle = 'rgba(14,18,28,0.85)';
        ctx.fillRect(x - 1.5, y - 1.5, bw + 3, sh + 2);
        ctx.fillStyle = '#58b4ff';
        ctx.fillRect(x, y, (bw * p.shield) / CFG.MAX_SHIELD, sh);
      }
      if (!self) this.overheadName(ctx, p.name, sx, y - 5);
    }
    ctx.restore();
  }

  private overheadName(ctx: CanvasRenderingContext2D, name: string, x: number, y: number): void {
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(10,14,22,0.8)';
    ctx.fillStyle = '#ffffff';
    ctx.strokeText(name, x, y);
    ctx.fillText(name, x, y);
  }

  /** Vrai si un adversaire est caché sous un toit ou un feuillage (et ne se trahit pas en tirant). */
  private hiddenFromViewer(p: Player, v: Player): boolean {
    if (p.state !== 'alive') return false;
    for (const b of this.world.map.buildings) {
      if (!this.insideBuilding(b, p)) continue;
      return (this.roofAlpha.get(b.id) ?? 1) > 0.5;
    }
    const close = Math.hypot(p.x - v.x, p.y - v.y) < 150 || this.world.time - p.lastShotAt < 1.2;
    if (close) return false;
    for (const o of this.visTrees) {
      if (Math.hypot(o.x - p.x, o.y - 4 - p.y) < 34 && (this.canopyAlpha.get(o.id) ?? 1) > 0.6) return true;
    }
    return false;
  }

  /** Dernier joueur affiché (utile à l'interface). */
  get viewer(): Player | null {
    return this.lastViewer;
  }
}
