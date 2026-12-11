import { CFG } from './config';
import type { World } from './world';
import type { Player } from './types';
import { WEAPONS, weaponDamage } from './items';
import { currentDef, currentItem } from './player';
import { angleDiff, clamp, rad } from '../util/math';
import { distPointRect, segCircleT } from '../util/geom';

// ───────────────────────── Tir & mêlée ─────────────────────────

export function updateFire(w: World, p: Player): void {
  const inp = p.input;
  const def = currentDef(p);
  const item = currentItem(p);
  const wantsFire = inp.fire;
  const fresh = wantsFire && !p.fireLatch;
  p.fireLatch = wantsFire;
  if (!wantsFire || p.cooldown > 0 || p.using) return;

  if (def.melee) {
    if (def.auto || fresh) swing(w, p);
    return;
  }
  if (!item || p.reloadT > 0) return;
  if (item.mag <= 0) {
    startReload(w, p);
    return;
  }
  if (!def.auto && !fresh) return;
  shoot(w, p);
}

function shoot(w: World, p: Player): void {
  const item = currentItem(p)!;
  const def = WEAPONS[item.kind];
  item.mag--;
  p.cooldown = 1 / def.rate;
  p.muzzleT = def.silent ? 0 : 0.07;
  p.recoilT = 0.12;
  if (!def.silent) p.lastShotAt = w.time;
  const dmg = weaponDamage(item);
  const spread = rad(def.spread);
  const color = item.kind === 'sniper' ? '#a8ecff' : item.kind === 'shotgun' ? '#ffb869' : item.kind === 'crossbow' ? '#d9b27a' : '#ffe9a0';
  const look = item.kind === 'rocket' ? 'rocket' : item.kind === 'crossbow' ? 'bolt' : 'bullet';
  for (let i = 0; i < def.pellets; i++) {
    const a = p.angle + (w.rng.next() - 0.5) * spread;
    const speed = def.speed * w.rng.range(0.96, 1.04);
    const sx = p.x + Math.cos(p.angle) * (p.radius + def.length * 0.4);
    const sy = p.y + Math.sin(p.angle) * (p.radius + def.length * 0.4);
    // Évite de tirer à travers un mur quand on est collé contre lui.
    const blocked = w.map.raycast(p.x, p.y, sx, sy, (o) => o.kind === 'wall' || o.kind === 'rock');
    const bx = blocked ? p.x : sx;
    const by = blocked ? p.y : sy;
    w.bullets.push({
      id: w.id(), owner: p, x: bx, y: by, px: bx, py: by,
      vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
      dmg, range: def.range * w.rng.range(0.94, 1.0), weapon: def.name, color, alive: true,
      width: item.kind === 'sniper' ? 3.2 : item.kind === 'shotgun' ? 1.6 : item.kind === 'crossbow' ? 3 : 2.2,
      explode: def.explode, look,
    });
  }
  w.emit({ type: 'shot', p, x: p.x, y: p.y, angle: p.angle, kick: def.kick, melee: false, weapon: def.name });
  // petit recul du tireur
  p.vx -= Math.cos(p.angle) * def.kick * 8;
  p.vy -= Math.sin(p.angle) * def.kick * 8;
  if (item.mag <= 0) startReload(w, p);
}

function swing(w: World, p: Player): void {
  const def = currentDef(p);
  const item = currentItem(p);
  const dmg = item ? weaponDamage(item) : def.dmg;
  p.cooldown = 1 / def.rate;
  p.swingT = 0.22;
  p.lastShotAt = w.time;
  w.emit({ type: 'shot', p, x: p.x, y: p.y, angle: p.angle, kick: def.kick, melee: true, weapon: def.name });
  const half = rad(def.arc) / 2;
  const reach = def.range;

  for (const t of w.players) {
    if (t === p || t.state !== 'alive') continue;
    const dx = t.x - p.x;
    const dy = t.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > reach + t.radius) continue;
    if (d > 8 && Math.abs(angleDiff(p.angle, Math.atan2(dy, dx))) > half) continue;
    if (w.map.raycast(p.x, p.y, t.x, t.y, (o) => o.kind === 'wall' || o.kind === 'rock')) continue;
    w.damagePlayer(t, dmg, p, def.name, t.x - dx * 0.4, t.y - dy * 0.4);
    const k = 130;
    t.vx += (dx / (d || 1)) * k;
    t.vy += (dy / (d || 1)) * k;
  }

  const r = reach + 24;
  w.map.queryObstacles(p.x - r, p.y - r, p.x + r, p.y + r, (o) => {
    if (!o.destructible) return;
    const cx = o.round ? o.x : o.x + o.w / 2;
    const cy = o.round ? o.y : o.y + o.h / 2;
    const gap = o.round ? Math.hypot(cx - p.x, cy - p.y) - o.r : distPointRect(p.x, p.y, o.x, o.y, o.w, o.h);
    if (gap > reach) return;
    if (Math.abs(angleDiff(p.angle, Math.atan2(cy - p.y, cx - p.x))) > half + 0.25) return;
    w.emit({ type: 'obstacleHit', x: cx, y: cy, kind: o.kind, angle: p.angle });
    w.damageObstacle(o, dmg, cx, cy);
  });
}

// ───────────────────────── Rechargement ─────────────────────────

export function startReload(_w: World, p: Player): void {
  const item = currentItem(p);
  if (!item) return;
  const def = WEAPONS[item.kind];
  if (def.melee || !def.ammo || p.reloadT > 0) return;
  if (item.mag >= def.mag || p.ammo[def.ammo] <= 0) return;
  p.using = null;
  p.reloadT = def.reload;
}

export function updateReload(w: World, p: Player, dt: number): void {
  if (p.reloadT <= 0) return;
  const item = currentItem(p);
  if (!item) {
    p.reloadT = 0;
    return;
  }
  p.reloadT -= dt;
  if (p.reloadT > 0) return;
  p.reloadT = 0;
  const def = WEAPONS[item.kind];
  if (!def.ammo) return;
  const take = Math.min(def.mag - item.mag, p.ammo[def.ammo]);
  item.mag += take;
  p.ammo[def.ammo] -= take;
  w.emit({ type: 'reloadDone', p });
}

// ───────────────────────── Projectiles ─────────────────────────

export function updateBullets(w: World, dt: number): void {
  const bullets = w.bullets;
  for (const b of bullets) {
    if (!b.alive) continue;
    const speed = Math.hypot(b.vx, b.vy);
    const travel = Math.min(speed * dt, b.range);
    const k = travel / (speed * dt || 1);
    const nx = b.x + b.vx * dt * k;
    const ny = b.y + b.vy * dt * k;
    b.px = b.x;
    b.py = b.y;

    const obs = w.map.raycast(b.x, b.y, nx, ny);
    let tObs = obs ? obs.t : Infinity;
    let tPl = Infinity;
    let hitP: Player | null = null;
    for (const p of w.players) {
      if (p === b.owner || p.state !== 'alive') continue;
      const t = segCircleT(b.x, b.y, nx, ny, p.x, p.y, p.radius * 0.95);
      if (t >= 0 && t < tPl) {
        tPl = t;
        hitP = p;
      }
    }
    if (tPl === Infinity && tObs === Infinity) {
      b.x = nx;
      b.y = ny;
      b.range -= travel;
      if (b.range <= 0.01) {
        b.alive = false;
        if (b.explode) explode(w, b.owner, b.x, b.y, b.explode, b.dmg, b.weapon);
      }
      continue;
    }
    if (b.explode) {
      // roquette : explose au premier contact
      const t = Math.min(tPl, tObs);
      const hx = b.x + (nx - b.x) * t - (b.vx / speed) * 6;
      const hy = b.y + (ny - b.y) * t - (b.vy / speed) * 6;
      b.alive = false;
      explode(w, b.owner, hx, hy, b.explode, b.dmg, b.weapon);
      continue;
    }
    if (tPl <= tObs && hitP) {
      const hx = b.x + (nx - b.x) * tPl;
      const hy = b.y + (ny - b.y) * tPl;
      w.damagePlayer(hitP, b.dmg, b.owner, b.weapon, hx, hy);
      hitP.vx += (b.vx / speed) * 45;
      hitP.vy += (b.vy / speed) * 45;
      b.x = hx;
      b.y = hy;
    } else if (obs) {
      tObs = obs.t;
      const hx = b.x + (nx - b.x) * tObs;
      const hy = b.y + (ny - b.y) * tObs;
      w.emit({ type: 'obstacleHit', x: hx, y: hy, kind: obs.obstacle.kind, angle: Math.atan2(b.vy, b.vx) });
      w.damageObstacle(obs.obstacle, b.dmg, hx, hy);
      b.x = hx;
      b.y = hy;
    }
    b.alive = false;
  }
  let j = 0;
  for (let i = 0; i < bullets.length; i++) if (bullets[i].alive) bullets[j++] = bullets[i];
  bullets.length = j;
}

// ───────────────────────── Grenades ─────────────────────────

export function throwGrenade(w: World, p: Player, kind: 'frag' | 'smoke' = 'frag'): void {
  const key = kind === 'frag' ? 'grenade' : 'smoke';
  if (p.items[key] <= 0) return;
  p.items[key]--;
  const dist = clamp(p.input.aimDist, 90, CFG.GRENADE_MAX_THROW);
  let tx = p.x + Math.cos(p.angle) * dist;
  let ty = p.y + Math.sin(p.angle) * dist;
  const hit = w.map.raycast(p.x, p.y, tx, ty);
  if (hit) {
    const t = Math.max(0, hit.t - 16 / dist);
    tx = p.x + (tx - p.x) * t;
    ty = p.y + (ty - p.y) * t;
  }
  const flightDur = 0.25 + Math.hypot(tx - p.x, ty - p.y) / 650;
  w.grenades.push({
    id: w.id(), owner: p, x: p.x, y: p.y, sx: p.x, sy: p.y, tx, ty,
    flight: 0, flightDur, fuse: kind === 'frag' ? CFG.GRENADE_FUSE : flightDur + 0.15, alive: true, kind,
  });
  p.swingT = 0.2;
  p.cooldown = Math.max(p.cooldown, 0.35);
  p.using = null;
}

export function updateGrenades(w: World, dt: number): void {
  for (const g of w.grenades) {
    if (!g.alive) continue;
    g.flight += dt;
    const f = Math.min(1, g.flight / g.flightDur);
    g.x = g.sx + (g.tx - g.sx) * f;
    g.y = g.sy + (g.ty - g.sy) * f;
    g.fuse -= dt;
    if (g.fuse <= 0) {
      g.alive = false;
      if (g.kind === 'smoke') w.smokes.push({ id: w.id(), x: g.x, y: g.y, r: 30, t: 0, life: CFG.SMOKE_TIME });
      else explode(w, g.owner, g.x, g.y);
    }
  }
  w.grenades = w.grenades.filter((g) => g.alive);
  // Nuages de fumée : gonflent, durent puis se dissipent
  for (const s of w.smokes) {
    s.t += dt;
    s.r = CFG.SMOKE_RADIUS * Math.min(1, 0.25 + s.t / 1.2);
  }
  w.smokes = w.smokes.filter((s) => s.t < s.life);
}

/** Explosion : dégâts dégressifs, souffle, destruction du décor léger. */
export function explode(
  w: World, owner: Player | null, x: number, y: number,
  R: number = CFG.GRENADE_RADIUS, damage: number = CFG.GRENADE_DAMAGE, weapon = 'Grenade',
): void {
  w.emit({ type: 'explosion', x, y, radius: R });
  for (const t of w.players) {
    if (t.state !== 'alive') continue;
    const d = Math.hypot(t.x - x, t.y - y);
    if (d > R + t.radius) continue;
    if (w.map.raycast(x, y, t.x, t.y, (o) => o.kind === 'wall' || o.kind === 'rock')) continue;
    const dmg = damage * (1 - 0.75 * clamp(d / R, 0, 1));
    w.damagePlayer(t, dmg, owner, weapon, t.x, t.y);
    const k = 260 * (1 - d / (R + t.radius));
    t.vx += ((t.x - x) / (d || 1)) * k;
    t.vy += ((t.y - y) / (d || 1)) * k;
  }
  w.map.queryObstacles(x - R, y - R, x + R, y + R, (o) => {
    if (!o.destructible) return;
    const cx = o.round ? o.x : o.x + o.w / 2;
    const cy = o.round ? o.y : o.y + o.h / 2;
    const d = Math.hypot(cx - x, cy - y);
    if (d > R) return;
    w.damageObstacle(o, 160 * (1 - d / R), cx, cy);
  });
}

// ───────────────────────── Pièges ─────────────────────────

export function placeTrap(w: World, p: Player): void {
  if (p.items.trap <= 0) return;
  p.items.trap--;
  w.traps.push({ id: w.id(), owner: p, x: p.x, y: p.y, arm: CFG.TRAP_ARM_TIME, alive: true });
  p.cooldown = Math.max(p.cooldown, 0.3);
}

export function updateTraps(w: World, dt: number): void {
  for (const t of w.traps) {
    if (!t.alive) continue;
    if (t.arm > 0) {
      t.arm -= dt;
      continue;
    }
    for (const p of w.players) {
      if (p === t.owner || p.state !== 'alive') continue;
      if (Math.hypot(p.x - t.x, p.y - t.y) > 26) continue;
      t.alive = false;
      p.rootT = CFG.TRAP_ROOT;
      p.vx = 0;
      p.vy = 0;
      w.emit({ type: 'trapTriggered', x: t.x, y: t.y, victim: p });
      w.damagePlayer(p, CFG.TRAP_DAMAGE, t.owner, 'Piège', t.x, t.y);
      break;
    }
  }
  w.traps = w.traps.filter((t) => t.alive);
}

