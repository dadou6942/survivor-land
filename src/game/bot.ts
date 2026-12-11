import type { World } from './world';
import type { Player } from './types';
import type { Building, Obstacle } from './map';
import { Rng } from '../util/rng';
import { CFG } from './config';
import { AMMO_INFO, CONSUMABLES, ConsumableKind, LootPile, WEAPONS } from './items';
import { currentDef, currentItem, weaponScore } from './player';
import { angleDiff, clamp, dist2, TAU } from '../util/math';

interface Waypoint {
  x: number;
  y: number;
}

const VIEW = 720;
/** Durée (s) après l'atterrissage pendant laquelle un bot fouille plutôt que de chercher le combat. */
const LOOT_PHASE = 45;

/**
 * Cerveau d'un bot : parachutage, fouille, soins, fuite de la tempête et combat.
 * Chaque bot a un niveau (`skill`) qui règle sa précision et sa réactivité.
 */
export class BotBrain {
  readonly skill: number;
  private reaction: number;
  /** Multiplicateur d'erreur de visée selon la difficulté. */
  private aimMul: number;
  private ideal: number;

  private thinkT: number;
  private target: Player | null = null;
  private targetVisible = false;
  private lastSeenAt = -99;
  private lastKnownX = 0;
  private lastKnownY = 0;
  private reactT = 0;
  private strafeDir = 1;
  private strafeT = 0;
  private aimErr = 0;
  private aimErrT = 0;
  private aimAngle = 0;

  private lootTarget: LootPile | null = null;
  private lootGiveUp = 0;
  private lootBlacklist = new Set<number>();
  private pickAttempts = new Map<number, number>();
  private pickupT = 0;
  private crate: Obstacle | null = null;

  private dest: Waypoint | null = null;
  private path: Waypoint[] = [];
  private pathIdx = 0;
  private roamBuilding: Building | null = null;
  private visited = new Set<number>();
  private roamUntil = 0;

  private stuckT = 0;
  private lastX = 0;
  private lastY = 0;
  private unstickT = 0;
  private unstickDir = 1;
  private stuckCount = 0;
  private zoneKey = -1;
  private pathFrom: Building | null = null;
  private pathTo: Building | null = null;
  private replanT = 0;
  private landedAt = -99;
  private hurtAt = -99;
  private lastShield = 0;
  private zonePt: Waypoint | null = null;

  private jumpTarget: Waypoint | null = null;
  private jumpAt = 0;
  private switchT = 0;
  private grenadeT = 4;
  private calmT = 0;
  private lastHp = 100;

  constructor(private p: Player, private w: World, private rng: Rng) {
    // distribution triangulaire : beaucoup de bots moyens, quelques bons et quelques novices
    const base = clamp(0.2 + (rng.next() + rng.next()) * 0.4, 0.2, 1);
    const diff = w.difficulty;
    this.skill = diff === 'easy' ? base * 0.6 : diff === 'hard' ? clamp(base + 0.22, 0.35, 1) : base;
    this.aimMul = diff === 'easy' ? 1.45 : diff === 'hard' ? 0.8 : 1;
    this.reaction = (0.62 - 0.4 * this.skill) * (diff === 'easy' ? 1.4 : 1);
    this.ideal = rng.range(0.8, 1.25);
    this.thinkT = rng.range(0, 0.3);
    this.strafeDir = rng.chance(0.5) ? 1 : -1;
    this.lastHp = p.hp;
    this.chooseDrop();
  }

  // ───────────────────────── Boucle principale ─────────────────────────

  update(dt: number): void {
    const p = this.p;
    const inp = p.input;
    if (p.state === 'dead') return;
    if (p.state === 'plane') {
      this.planeLogic();
      return;
    }
    if (p.state === 'falling') {
      this.steerTo(this.jumpTarget?.x ?? p.x, this.jumpTarget?.y ?? p.y, 1);
      this.landedAt = this.w.time;
      return;
    }

    this.switchT -= dt;
    this.pickupT -= dt;
    this.grenadeT -= dt;
    this.reactT -= dt;
    this.strafeT -= dt;
    this.aimErrT -= dt;
    this.roamUntil -= dt;
    this.replanT -= dt;

    if (p.hp < this.lastHp - 0.5 || p.shield < this.lastShield - 0.5) {
      this.calmT = 0; // a pris des dégâts : se méfie
      this.hurtAt = this.w.time;
    }
    this.lastShield = p.shield;
    this.lastHp = p.hp;

    this.thinkT -= dt;
    if (this.thinkT <= 0) {
      this.think();
      this.thinkT = 0.16 + this.rng.next() * 0.1;
    }

    inp.fire = false;
    inp.moveX = 0;
    inp.moveY = 0;
    this.calmT += dt;

    this.act(dt);
    this.detectStuck(dt);
  }

  // ───────────────────────── Avion ─────────────────────────

  private chooseDrop(): void {
    const { w, rng } = this;
    const pl = w.plane;
    const dx = Math.cos(pl.angle);
    const dy = Math.sin(pl.angle);
    // bâtiments proches de la trajectoire de l'avion
    const cands: { b: Building; score: number }[] = [];
    for (const b of w.map.buildings) {
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      const perp = Math.abs((cx - pl.sx) * dy - (cy - pl.sy) * dx);
      if (perp > 1000) continue;
      cands.push({ b, score: b.lootPoints.length + rng.range(0, 3) - perp / 400 });
    }
    // Au plus 2 bots par bâtiment et 4 par village pour éviter les mêlées générales à l'atterrissage.
    const townOf = (b: Building): number =>
      w.map.towns.findIndex((t) => Math.hypot(t.x - (b.x + b.w / 2), t.y - (b.y + b.h / 2)) < t.r + 80);
    const free = cands.filter((c) => {
      if ((w.dropCount.get(c.b.id) ?? 0) >= 2) return false;
      const t = townOf(c.b);
      return t < 0 || (w.townDrops.get(t) ?? 0) < 4;
    });
    if (free.length && rng.chance(0.75)) {
      const b = free[Math.floor(rng.next() * free.length)].b;
      w.dropCount.set(b.id, (w.dropCount.get(b.id) ?? 0) + 1);
      const t = townOf(b);
      if (t >= 0) w.townDrops.set(t, (w.townDrops.get(t) ?? 0) + 1);
      this.jumpTarget = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    } else {
      const pt = w.map.randomLandPoint(rng, 300);
      this.jumpTarget = pt;
    }
    this.jumpAt = rng.range(250, 800);
  }

  private planeLogic(): void {
    const p = this.p;
    const t = this.jumpTarget!;
    if (!this.w.canJump()) return;
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d < this.jumpAt) p.input.jump = true;
  }

  // ───────────────────────── Perception ─────────────────────────

  private think(): void {
    const { p, w } = this;
    const here = w.map.buildingAt(p.x, p.y);
    const def = currentDef(p);
    let range = Math.min(1000, Math.max(VIEW, def.range * 0.9));
    // Juste après l'atterrissage, on fouille : pas de duel à distance tant qu'on n'est pas attaqué.
    const looting = w.time - this.landedAt < LOOT_PHASE && w.time - this.hurtAt > 4;
    if (looting) range = Math.min(range, 240);

    // Cible : l'ennemi visible le plus pertinent
    let best: Player | null = null;
    let bestScore = Infinity;
    for (const e of w.players) {
      if (e === p || e.state !== 'alive') continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d > range) continue;
      const shotRecently = w.time - e.lastShotAt < 1.5;
      if (e.inBush && d > 160 && !shotRecently) continue;
      const eb = w.map.buildingAt(e.x, e.y);
      if (eb && eb !== here && d > 260 && !(shotRecently && d < 600)) continue;
      if (!w.map.hasLineOfSight(p.x, p.y, e.x, e.y)) continue;
      if (d > 110 && (w.inSmoke(e.x, e.y) || w.smokeBlocks(p.x, p.y, e.x, e.y)) && !(shotRecently && d < 300)) continue;
      const score = d * (e === this.target ? 0.7 : 1) * (e.isBot ? 1.0 : 0.85);
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    if (best) {
      if (best !== this.target) this.reactT = this.reaction * (0.7 + this.rng.next() * 0.6) * (looting ? 1.8 : 1);
      this.target = best;
      this.targetVisible = true;
      this.lastSeenAt = w.time;
      this.lastKnownX = best.x;
      this.lastKnownY = best.y;
      this.calmT = 0;
    } else {
      this.targetVisible = false;
      if (this.target && (this.target.state !== 'alive' || w.time - this.lastSeenAt > 5)) this.target = null;
    }

    // Choix de l'arme
    if (this.switchT <= 0) this.chooseWeapon(this.targetVisible ? Math.hypot(this.target!.x - p.x, this.target!.y - p.y) : 999);

    // Butin à convoiter
    if (!this.targetVisible) this.pickLoot();
    else this.lootTarget = null;

    // Caisse à casser (un ravitaillement proche passe avant tout)
    if (!this.targetVisible && this.armed() && p.hp > 40) {
      const supply = w.director.nearestCrate(p.x, p.y, 900);
      if (supply) {
        this.crate = supply;
        this.lootTarget = null;
      }
    }
    if (!this.targetVisible && !this.lootTarget && !this.crate) this.pickCrate();
    if (this.crate && !this.crate.alive) this.crate = null;
  }

  /** Possède une arme digne de ce nom (tir avec munitions, ou mêlée équipée). */
  private armed(): boolean {
    return this.hasUsableRanged() || this.p.slots.some((s) => s && WEAPONS[s.kind].melee);
  }

  private hasUsableRanged(): boolean {
    const p = this.p;
    return p.slots.some((s) => {
      if (!s) return false;
      const d = WEAPONS[s.kind];
      return !d.melee && (s.mag > 0 || (d.ammo !== null && p.ammo[d.ammo] > 0));
    });
  }

  private chooseWeapon(dist: number): void {
    const p = this.p;
    let bestIdx = -1;
    let best = -1;
    p.slots.forEach((s, i) => {
      if (!s) return;
      const d = WEAPONS[s.kind];
      let score = weaponScore(s);
      if (!d.melee) {
        const has = s.mag > 0 || (d.ammo !== null && p.ammo[d.ammo] > 0);
        if (!has) score = 0.01;
        // préférence de portée
        score *= 1 - Math.min(0.6, Math.abs(dist - d.ideal * this.ideal) / 1400);
        if (dist < 90 && (d.kind === 'sniper' || d.kind === 'crossbow')) score *= 0.3;
        if (dist < 190 && d.explode) score *= 0.05;
      } else if (dist > 90) score *= dist > 200 ? 0.15 : 0.5;
      else score *= 2.2;
      if (score > best) {
        best = score;
        bestIdx = i;
      }
    });
    if (bestIdx >= 0 && bestIdx !== p.sel) {
      const cur = p.slots[p.sel];
      const curScore = cur ? weaponScore(cur) : 0;
      if (best > curScore * 0.9 || !cur) {
        p.input.slot = bestIdx;
        this.switchT = 1.2;
      }
    } else if (bestIdx < 0) this.switchT = 1;
  }

  private pickLoot(): void {
    const { p, w } = this;
    if (this.lootTarget && w.loot.includes(this.lootTarget) && this.lootGiveUp > w.time) return;
    this.lootTarget = null;
    let best: LootPile | null = null;
    let bestV = 6;
    const R2 = 520 * 520;
    for (const l of w.loot) {
      if (this.lootBlacklist.has(l.id)) continue;
      const d2 = dist2(p.x, p.y, l.x, l.y);
      if (d2 > R2) continue;
      if (w.map.isWater(l.x, l.y) && !w.map.isWater(p.x, p.y)) continue;
      const v = this.lootValue(l) / (1 + Math.sqrt(d2) / 160);
      if (v > bestV) {
        bestV = v;
        best = l;
      }
    }
    if (best) {
      this.lootTarget = best;
      this.lootGiveUp = w.time + 12;
      this.crate = null;
    }
  }

  private lootValue(l: LootPile): number {
    const p = this.p;
    const it = l.item;
    switch (it.type) {
      case 'weapon': {
        const d = WEAPONS[it.weapon.kind];
        const sc = weaponScore(it.weapon);
        const empty = p.slots.some((s) => s === null);
        const worst = Math.min(...p.slots.map((s) => (s ? weaponScore(s) : 0)));
        if (d.melee) {
          const hasMelee = p.slots.some((s) => s && WEAPONS[s.kind].melee);
          if (hasMelee && !(empty && p.slots.filter(Boolean).length >= 2)) return sc > worst * 1.5 ? 10 : 0;
          return empty ? 14 : 0;
        }
        if (empty) return 40 + sc * 0.4;
        return sc > worst * 1.2 ? 22 + sc * 0.3 : 0;
      }
      case 'ammo': {
        const uses = p.slots.some((s) => s && WEAPONS[s.kind].ammo === it.ammo);
        if (!uses) return it.ammo === 'light' || it.ammo === 'medium' ? 3 : 0;
        return p.ammo[it.ammo] < AMMO_INFO[it.ammo].max * 0.6 ? 28 : 6;
      }
      case 'consumable': {
        const def = CONSUMABLES[it.kind];
        if (p.items[it.kind] >= def.max) return 0;
        const have = p.items[it.kind];
        switch (it.kind) {
          case 'medkit': return have < 2 ? 30 : 10;
          case 'bandage': return have < 5 ? 22 : 8;
          case 'shieldL': return have < 2 ? 28 : 10;
          case 'shieldS': return have < 4 ? 20 : 8;
          case 'grenade': return have < 4 ? 20 : 8;
          case 'soda': return have < 2 ? 16 : 4;
          case 'smoke': return have < 2 ? 10 : 2;
          default: return have < 2 ? 8 : 2;
        }
      }
      case 'armor':
        return it.level > p.armor ? 26 + it.level * 8 : 0;
    }
  }

  private pickCrate(): void {
    const { p, w } = this;
    let best: Obstacle | null = null;
    let bd = 360 * 360;
    w.map.queryObstacles(p.x - 360, p.y - 360, p.x + 360, p.y + 360, (o) => {
      if (o.kind !== 'crate' && o.kind !== 'barrel') return;
      const cx = o.round ? o.x : o.x + o.w / 2;
      const cy = o.round ? o.y : o.y + o.h / 2;
      const d = dist2(p.x, p.y, cx, cy);
      if (d < bd) {
        bd = d;
        best = o;
      }
    });
    this.crate = best;
  }

  // ───────────────────────── Action ─────────────────────────

  private act(dt: number): void {
    const { p, w } = this;
    const inp = p.input;
    const z = w.zone;

    // 1. La tempête : on vise le prochain cercle dès que le temps de trajet l'exige
    const goal = this.zoneGoal();
    const safeCx = goal.cx;
    const safeCy = goal.cy;
    const safeR = goal.r;
    const dSafe = Math.hypot(p.x - safeCx, p.y - safeCy);
    const outside = !z.contains(p.x, p.y, 25);
    // en fin de partie, on se recentre plus tôt : la zone est petite et elle frappe fort
    const margin = z.phase >= 3 ? Math.min(140, safeR * 0.5) : 70;
    const needRun = outside || dSafe > safeR - margin;
    // pas de panique si loin d'être touché et que la zone n'a pas commencé à bouger
    const urgent = outside || (z.shrinking && dSafe > safeR - 30);

    // 1 bis. Frappe aérienne : on file hors de la zone rouge
    const strike = w.director.dangerAt(p.x, p.y);
    if (strike) {
      const dx = p.x - strike.x;
      const dy = p.y - strike.y;
      const d = Math.hypot(dx, dy) || 1;
      inp.moveX = dx / d;
      inp.moveY = dy / d;
      if (this.target && this.targetVisible) this.aimAtPoint(dt, this.target.x, this.target.y);
      return;
    }

    // 2. Combat
    const t = this.target;
    // Sans arme, on ne cherche pas la bagarre : on file ramasser du butin.
    const engaged = t !== null && this.targetVisible && t.state === 'alive' && this.armed();
    if (engaged) {
      this.combat(dt, t!, urgent);
      return;
    }

    // utilisation d'objet en cours : on reste immobile
    if (p.using && !urgent) return;

    if (needRun) {
      // destination tirée une fois par cercle : la retirer à chaque image faisait repartir le
      // trajet de zéro, et un bot dans un bâtiment revenait sans fin vers l'intérieur de la porte
      this.goTo(goal.x, goal.y, 1);
      this.followPath(dt, 1);
      return;
    }

    // chasse du dernier ennemi connu
    if (this.target && w.time - this.lastSeenAt < 4 && this.skill > 0.5 && p.hp > 45 && this.hasUsableRanged()) {
      this.goTo(this.lastKnownX, this.lastKnownY, 1);
      this.followPath(dt, 0.95);
      this.aimAtPoint(dt, this.lastKnownX, this.lastKnownY);
      return;
    }

    // soins
    if (this.calmT > 1.2 && this.tryHeal()) return;

    // rechargement tranquille
    const cur = currentItem(p);
    if (cur && !WEAPONS[cur.kind].melee && cur.mag < WEAPONS[cur.kind].mag * 0.5) inp.reload = true;

    // butin
    if (this.lootTarget && w.loot.includes(this.lootTarget)) {
      const l = this.lootTarget;
      const d = Math.hypot(l.x - p.x, l.y - p.y);
      if (d < CFG.PICKUP_RANGE - 14) {
        this.collect(l);
        return;
      }
      this.goTo(l.x, l.y, 1);
      this.followPath(dt, 1);
      return;
    }
    this.lootTarget = null;

    // caisses
    if (this.crate && this.crate.alive) {
      this.breakCrate(dt, this.crate);
      return;
    }

    // exploration
    this.roam(dt);
  }

  private collect(l: LootPile): void {
    const { p } = this;
    const inp = p.input;
    inp.moveX = 0;
    inp.moveY = 0;
    if (this.pickupT > 0) return;
    // si l'inventaire est plein, sacrifie la plus faible arme
    if (l.item.type === 'weapon' && p.slots.every((s) => s)) {
      let wi = 0;
      let ws = Infinity;
      p.slots.forEach((s, i) => {
        const sc = s ? weaponScore(s) : 0;
        if (sc < ws) {
          ws = sc;
          wi = i;
        }
      });
      if (p.sel !== wi) {
        inp.slot = wi;
        this.pickupT = 0.35;
        return;
      }
    }
    inp.pickup = true;
    this.pickupT = 0.3;
    // si le butin résiste à plusieurs tentatives (inventaire plein, stock plein…), on l'oublie
    const n = (this.pickAttempts.get(l.id) ?? 0) + 1;
    this.pickAttempts.set(l.id, n);
    if (n >= 3) {
      this.lootBlacklist.add(l.id);
      this.lootTarget = null;
    }
  }

  private breakCrate(dt: number, o: Obstacle): void {
    const { p } = this;
    const cx = o.round ? o.x : o.x + o.w / 2;
    const cy = o.round ? o.y : o.y + o.h / 2;
    const d = Math.hypot(cx - p.x, cy - p.y);
    const def = currentDef(p);
    const want = def.melee ? 40 + (o.round ? o.r : o.w / 2) : 110;
    this.aimAtPoint(dt, cx, cy);
    if (d > want) {
      this.goTo(cx, cy, 0.9);
      this.followPath(dt, 1);
    }
    if (d < want + 25 && Math.abs(angleDiff(p.angle, Math.atan2(cy - p.y, cx - p.x))) < 0.25) this.pull(def.auto);
  }

  private roam(dt: number): void {
    const { p, w } = this;
    if (!this.roamBuilding || this.roamUntil <= 0 || this.visited.has(this.roamBuilding.id)) this.pickRoam();
    const b = this.roamBuilding;
    if (b) {
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      if (Math.hypot(cx - p.x, cy - p.y) < 70 || w.map.buildingAt(p.x, p.y) === b) {
        if (Math.hypot(cx - p.x, cy - p.y) < 90) this.visited.add(b.id);
      }
      this.goTo(cx, cy, 0.9);
    } else if (this.dest) {
      this.goTo(this.dest.x, this.dest.y, 0.9);
    }
    this.followPath(dt, 0.9);
    // observe dans la direction du déplacement
    if (this.dest && !this.crate) this.aimAtPoint(dt, p.x + p.input.moveX * 100, p.y + p.input.moveY * 100);
  }

  private pickRoam(): void {
    const { p, w, rng } = this;
    const z = w.zone;
    const cx = z.shrinking || z.timeLeft < 25 ? z.nx : z.x;
    const cy = z.shrinking || z.timeLeft < 25 ? z.ny : z.y;
    const r = (z.shrinking || z.timeLeft < 25 ? z.nr : z.r) * 0.9;
    let best: Building | null = null;
    let bestV = -Infinity;
    for (const b of w.map.buildings) {
      if (this.visited.has(b.id)) continue;
      const bx = b.x + b.w / 2;
      const by = b.y + b.h / 2;
      if (Math.hypot(bx - cx, by - cy) > r) continue;
      let items = 0;
      for (const l of w.loot) if (l.x > b.x && l.x < b.x + b.w && l.y > b.y && l.y < b.y + b.h) items++;
      const v = items * 2 - Math.hypot(bx - p.x, by - p.y) / 150 + rng.range(0, 2);
      if (v > bestV) {
        bestV = v;
        best = b;
      }
    }
    this.roamBuilding = best;
    this.roamUntil = 25;
    if (!best) {
      const a = rng.range(0, TAU);
      const d = Math.sqrt(rng.next()) * Math.max(40, r);
      this.dest = { x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d };
      this.roamUntil = 10;
    } else this.dest = null;
  }

  private tryHeal(): boolean {
    const { p, w } = this;
    if (p.using) return true;
    const order: ConsumableKind[] = [];
    if (p.hp < 40) order.push('medkit', 'bandage');
    else if (p.hp < 70) order.push('bandage', 'medkit');
    if (p.shield < 30) order.push('shieldL', 'shieldS');
    else if (p.shield < 50) order.push('shieldS');
    if (p.hp < 85) order.push('soda');
    for (const k of order) {
      if (w.canUse(p, k)) {
        p.input.use = k;
        return true;
      }
    }
    return false;
  }

  // ───────────────────────── Combat ─────────────────────────

  private combat(dt: number, t: Player, urgent: boolean): void {
    const { p } = this;
    const inp = p.input;
    const def = currentDef(p);
    const d = Math.hypot(t.x - p.x, t.y - p.y);

    // Visée avec anticipation imparfaite
    let px = t.x;
    let py = t.y;
    if (!def.melee && def.speed > 0) {
      const tt = Math.min(0.9, d / def.speed) * (0.45 + 0.55 * this.skill);
      px += t.vx * tt;
      py += t.vy * tt;
    }
    this.aimAtPoint(dt, px, py);

    // Mouvement : se placer à la distance idéale et se déplacer latéralement
    const ideal = def.ideal * this.ideal;
    const toX = (t.x - p.x) / (d || 1);
    const toY = (t.y - p.y) / (d || 1);
    let radial = 0;
    const hasGun = this.hasUsableRanged();
    const scared = (p.hp < 30 && !this.hasHeals()) || (!hasGun && !def.melee) || (!hasGun && t.slots.some((s) => s && !WEAPONS[s.kind].melee) && d > 120);
    if (scared) radial = -1;
    else if (d > ideal * 1.25) radial = 1;
    else if (d < ideal * 0.65 && !def.melee) radial = -0.8;
    if (this.strafeT <= 0) {
      this.strafeDir = this.rng.chance(0.5) ? 1 : -1;
      this.strafeT = this.rng.range(0.6, 1.8);
    }
    const strafe = def.melee && d > 90 ? 0 : 0.8 * (0.4 + this.skill * 0.6);
    let mx = toX * radial + -toY * this.strafeDir * strafe;
    let my = toY * radial + toX * this.strafeDir * strafe;

    // La tempête reste prioritaire si elle nous mord : on suit le chemin (portes comprises)
    if (urgent) {
      const goal = this.zoneGoal();
      this.goTo(goal.x, goal.y, 1);
      const dir = this.pathDir();
      if (dir) {
        mx = mx * 0.25 + dir.x;
        my = my * 0.25 + dir.y;
      }
    }
    const m = Math.hypot(mx, my);
    if (m > 1) {
      mx /= m;
      my /= m;
    }
    if (this.unstickT > 0) {
      const a = Math.atan2(my, mx) + this.unstickDir * 1.3;
      mx = Math.cos(a);
      my = Math.sin(a);
    }
    inp.moveX = mx;
    inp.moveY = my;

    // Tir
    const aimDiff = Math.abs(angleDiff(p.angle, Math.atan2(py - p.y, px - p.x)));
    const tol = def.melee ? 0.5 : 0.07 + (1 - this.skill) * 0.12 + 14 / Math.max(60, d) * 0.1;
    const inRange = def.melee ? d < def.range + 18 : d < def.range * 0.93;
    const item = currentItem(p);
    const canShoot = def.melee || (item !== null && (item.mag > 0 || (def.ammo !== null && p.ammo[def.ammo] > 0)));
    if (this.reactT <= 0 && aimDiff < tol && inRange && canShoot) this.pull(def.auto);

    // Rechargement prudent (hors mêlée)
    if (item && !def.melee && item.mag < Math.max(2, def.mag * 0.2) && d > 160 && p.ammo[def.ammo!] > 0) inp.reload = true;

    // Grenades
    if (p.items.grenade > 0 && this.grenadeT <= 0 && d > 130 && d < 430 && this.skill > 0.35) {
      if (this.rng.chance(0.35)) {
        inp.use = 'grenade';
        inp.aimDist = d;
        this.grenadeT = 6 + this.rng.range(0, 5);
      } else this.grenadeT = 1.5;
    }
    // Piège ou fumigène en fuite
    if (scared && p.items.trap > 0 && d < 260 && this.rng.chance(0.05)) inp.use = 'trap';
    else if (scared && p.items.smoke > 0 && d < 400 && this.rng.chance(0.04)) {
      inp.use = 'smoke';
      inp.aimDist = 60;
    }
    // Soins d'urgence derrière un obstacle (si l'ennemi est loin)
    if (!hasGun && p.hp < 50 && d > 350) this.tryHeal();
  }

  private hasHeals(): boolean {
    const p = this.p;
    return p.items.medkit > 0 || p.items.bandage > 0;
  }

  /** Appuie sur la gâchette (alterne pour les armes semi-automatiques). */
  private pull(auto: boolean): void {
    const inp = this.p.input;
    inp.fire = auto ? true : !this.p.fireLatch;
  }

  private aimAtPoint(dt: number, x: number, y: number): void {
    const p = this.p;
    if (this.aimErrT <= 0) {
      const d = Math.hypot(x - p.x, y - p.y);
      const sigma = 0.17 - 0.09 * this.skill + d * 0.00011 * (1.3 - this.skill);
      this.aimErr = this.rng.gauss() * sigma * 0.55 * this.aimMul;
      this.aimErrT = 0.3 + this.rng.next() * 0.25;
    }
    const want = Math.atan2(y - p.y, x - p.x) + this.aimErr;
    const rate = 4.5 + this.skill * 7;
    const diff = angleDiff(this.aimAngle, want);
    const step = clamp(diff, -rate * dt, rate * dt);
    this.aimAngle += step;
    p.input.aim = this.aimAngle;
    p.input.aimDist = Math.hypot(x - p.x, y - p.y);
  }

  // ───────────────────────── Déplacement ─────────────────────────

  private steerTo(x: number, y: number, speed: number): void {
    const p = this.p;
    const dx = x - p.x;
    const dy = y - p.y;
    const d = Math.hypot(dx, dy);
    p.input.moveX = d > 12 ? (dx / d) * speed : 0;
    p.input.moveY = d > 12 ? (dy / d) * speed : 0;
  }

  /** Définit la destination ; recalcule le chemin si elle a changé. */
  private goTo(x: number, y: number, _speed: number): void {
    if (this.dest && dist2(this.dest.x, this.dest.y, x, y) < 50 * 50 && this.path.length) return;
    this.dest = { x, y };
    this.replan();
  }

  private replan(): void {
    const { p, w } = this;
    const d = this.dest!;
    this.pathFrom = w.map.buildingAt(p.x, p.y);
    this.pathTo = w.map.buildingAt(d.x, d.y);
    this.path = this.planPath(d.x, d.y);
    this.pathIdx = 0;
    this.replanT = 0.4;
  }

  /**
   * Où se mettre à l'abri : le cercle actuel tant qu'on a le temps, sinon le prochain.
   * Le point visé est tiré une fois par cercle et gardé.
   */
  private zoneGoal(): { x: number; y: number; cx: number; cy: number; r: number } {
    const { p, w } = this;
    const z = w.zone;
    const dNext = Math.max(0, Math.hypot(p.x - z.nx, p.y - z.ny) - z.nr * 0.6);
    const travel = dNext / (CFG.PLAYER_SPEED * 0.8);
    const useNext = z.shrinking || z.state === 'done' || travel * 1.6 + 10 > z.timeLeft;
    const cx = useNext ? z.nx : z.x;
    const cy = useNext ? z.ny : z.y;
    const r = useNext ? z.nr : z.r;
    const key = z.phase * 2 + (useNext ? 1 : 0);
    if (this.zoneKey !== key || !this.zonePt) {
      this.zoneKey = key;
      const a = this.rng.range(0, TAU);
      const d = Math.sqrt(this.rng.next()) * r * 0.4;
      let gx = cx + Math.cos(a) * d;
      let gy = cy + Math.sin(a) * d;
      // pas au fond de l'eau si on peut l'éviter
      if (this.w.map.isWater(gx, gy)) {
        gx = cx;
        gy = cy;
      }
      this.zonePt = { x: gx, y: gy };
    }
    return { x: this.zonePt.x, y: this.zonePt.y, cx, cy, r };
  }

  /** Direction (unitaire) vers le prochain point du chemin, en avançant dans le chemin. */
  private pathDir(): { x: number; y: number } | null {
    const p = this.p;
    if (!this.path.length) return null;
    // Dans un bâtiment que le chemin ne sait pas quitter (on y est revenu, ou on a déjà
    // passé sa porte) : on recalcule, sinon on marche droit dans le mur.
    if (this.dest && this.replanT <= 0) {
      const here = this.w.map.buildingAt(p.x, p.y);
      if (here && here !== this.pathTo && (here !== this.pathFrom || this.pathIdx > 1)) this.replan();
    }
    let wp = this.path[Math.min(this.pathIdx, this.path.length - 1)];
    const last = this.pathIdx >= this.path.length - 1;
    if (Math.hypot(wp.x - p.x, wp.y - p.y) < 22 && !last) {
      this.pathIdx++;
      wp = this.path[Math.min(this.pathIdx, this.path.length - 1)];
    }
    const dx = wp.x - p.x;
    const dy = wp.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 8) return null;
    return { x: dx / d, y: dy / d };
  }

  private planPath(tx: number, ty: number): Waypoint[] {
    const { p, w } = this;
    const here = w.map.buildingAt(p.x, p.y);
    const there = w.map.buildingAt(tx, ty);
    const out: Waypoint[] = [];
    let ax = p.x;
    let ay = p.y;
    if (here && here !== there) {
      const door = nearestDoor(here, tx, ty);
      out.push({ x: door.inX, y: door.inY }, { x: door.outX, y: door.outY });
      ax = door.outX;
      ay = door.outY;
    }
    if (there && there !== here) {
      const door = nearestDoor(there, ax, ay);
      out.push({ x: door.outX, y: door.outY }, { x: door.inX, y: door.inY });
    }
    out.push({ x: tx, y: ty });
    return out;
  }

  private followPath(_dt: number, speed: number): void {
    const dir = this.pathDir();
    if (!dir) return;
    let dx = dir.x;
    let dy = dir.y;
    if (this.unstickT > 0) {
      const a = Math.atan2(dy, dx) + this.unstickDir * 1.2;
      dx = Math.cos(a);
      dy = Math.sin(a);
    }
    this.p.input.moveX = dx * speed;
    this.p.input.moveY = dy * speed;
  }

  private detectStuck(dt: number): void {
    const p = this.p;
    const wantsMove = Math.hypot(p.input.moveX, p.input.moveY) > 0.3;
    if (this.unstickT > 0) {
      this.unstickT -= dt;
      return;
    }
    if (!wantsMove || p.using || p.rootT > 0) {
      this.stuckT = 0;
      this.lastX = p.x;
      this.lastY = p.y;
      return;
    }
    this.stuckT += dt;
    if (this.stuckT > 0.55) {
      const moved = Math.hypot(p.x - this.lastX, p.y - this.lastY);
      if (moved < 18) {
        this.unstickT = 0.5 + this.rng.next() * 0.4;
        this.unstickDir = this.rng.chance(0.5) ? 1 : -1;
        this.stuckCount++;
        if (this.stuckCount > 3) {
          // abandonne la destination actuelle
          this.stuckCount = 0;
          if (this.lootTarget) this.lootBlacklist.add(this.lootTarget.id);
          this.lootTarget = null;
          this.crate = null;
          if (this.roamBuilding) this.visited.add(this.roamBuilding.id);
          this.roamBuilding = null;
          this.dest = null;
          this.path = [];
        }
      } else this.stuckCount = 0;
      this.stuckT = 0;
      this.lastX = p.x;
      this.lastY = p.y;
    }
  }
}

function nearestDoor(b: Building, x: number, y: number): Building['doors'][number] {
  let best = b.doors[0];
  let bd = Infinity;
  for (const d of b.doors) {
    const v = Math.hypot(d.x - x, d.y - y);
    if (v < bd) {
      bd = v;
      best = d;
    }
  }
  return best;
}
