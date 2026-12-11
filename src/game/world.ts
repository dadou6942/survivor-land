import { CFG, BOT_NAMES, CLOTH_COLORS, SKIN_COLORS } from './config';
import { GameMap, Obstacle } from './map';
import { Rng } from '../util/rng';
import { damp } from '../util/math';
import { Bullet, GameEvent, Grenade, Player, Smoke, Trap } from './types';
import { AMMO_INFO, ARMOR_REDUCTION, CONSUMABLES, ConsumableKind, LootItem, LootPile, SODA_TIME, WeaponItem, generateLoot, lootName, supplyLoot } from './items';
import { EventDirector } from './events';
import { HATS, OUTFITS } from './cosmetics';
import { createPlayer, currentDef, isLive } from './player';
import * as combat from './combat';
import { Zone } from './zone';
import { BotBrain } from './bot';

export interface WorldOptions {
  seed: number;
  playerCount?: number;
  /** Si faux, tous les joueurs sont des bots (simulations / tests). */
  withHuman?: boolean;
  /** Si vrai, pas d'avion : les joueurs apparaissent directement au sol (tests / bac à sable). */
  skipPlane?: boolean;
  humanName?: string;
  skin?: string;
  cloth?: string;
  /** Accessoire (chapeau…) du joueur humain. */
  hat?: string;
  outfit?: string;
  /** Désactive ravitaillements et frappes aériennes (tests). */
  noEvents?: boolean;
  /** Niveau des bots. */
  difficulty?: 'easy' | 'normal' | 'hard';
}

export interface Plane {
  active: boolean;
  x: number;
  y: number;
  angle: number;
  sx: number;
  sy: number;
  ex: number;
  ey: number;
  speed: number;
  /** Progression 0..1 le long du trajet. */
  progress: number;
}

export class World {
  readonly map: GameMap;
  readonly rng: Rng;
  time = 0;
  players: Player[] = [];
  human: Player | null = null;
  bullets: Bullet[] = [];
  grenades: Grenade[] = [];
  traps: Trap[] = [];
  smokes: Smoke[] = [];
  readonly director: EventDirector;
  loot: LootPile[] = [];
  events: GameEvent[] = [];
  over = false;
  winner: Player | null = null;
  zone: Zone;
  plane: Plane;
  brains: BotBrain[] = [];
  /** Nombre de bots ayant choisi chaque bâtiment comme point de chute. */
  dropCount = new Map<number, number>();
  /** Nombre de bots visant chaque village (évite les hécatombes à l'atterrissage). */
  townDrops = new Map<number, number>();
  readonly difficulty: 'easy' | 'normal' | 'hard';

  private nextId = 1;

  constructor(opts: WorldOptions) {
    this.rng = new Rng(opts.seed ^ 0x9e3779b9);
    this.difficulty = opts.difficulty ?? 'normal';
    this.map = new GameMap(opts.seed);
    this.spawnLoot();
    const count = opts.playerCount ?? CFG.PLAYER_COUNT;
    const names = this.rng.shuffle([...BOT_NAMES]);
    for (let i = 0; i < count; i++) {
      const isHuman = i === 0 && opts.withHuman !== false;
      const p = createPlayer(
        this.id(),
        isHuman ? opts.humanName || 'Survivant' : names[i % names.length],
        !isHuman,
        isHuman ? opts.skin ?? SKIN_COLORS[0] : this.rng.pick(SKIN_COLORS),
        isHuman ? opts.cloth ?? CLOTH_COLORS[5] : this.rng.pick(CLOTH_COLORS),
        isHuman ? opts.hat ?? 'none' : this.rng.chance(0.65) ? this.rng.pick(HATS).id : 'none',
        isHuman ? opts.outfit ?? 'plain' : this.rng.chance(0.4) ? this.rng.pick(OUTFITS).id : 'plain',
      );
      if (isHuman) this.human = p;
      this.players.push(p);
    }
    this.zone = new Zone(this.rng, this.map.size);
    this.plane = this.makePlane();
    if (opts.skipPlane) {
      this.placePlayersOnGround();
      this.plane.active = false;
    } else {
      for (const p of this.players) {
        p.state = 'plane';
        p.x = this.plane.x;
        p.y = this.plane.y;
      }
    }
    for (const p of this.players) {
      if (p.isBot) this.brains.push(new BotBrain(p, this, new Rng(this.rng.int(1, 1e9))));
    }
    this.director = new EventDirector(this, new Rng(opts.noEvents ? 1 : this.rng.int(1, 1e9)), !opts.noEvents);
  }


  private makePlane(): Plane {
    const size = this.map.size;
    const a = this.rng.range(0, Math.PI * 2);
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    // trajet qui traverse la carte, légèrement décalé du centre
    const off = this.rng.range(-380, 380);
    const cx = size / 2 - dy * off;
    const cy = size / 2 + dx * off;
    const half = size * 0.62;
    const sx = cx - dx * half;
    const sy = cy - dy * half;
    return {
      active: true, x: sx, y: sy, angle: a, sx, sy, ex: cx + dx * half, ey: cy + dy * half,
      speed: CFG.PLANE_SPEED, progress: 0,
    };
  }

  id(): number {
    return this.nextId++;
  }

  emit(e: GameEvent): void {
    this.events.push(e);
  }

  // ───────────────────────── Mise en place ─────────────────────────

  private spawnLoot(): void {
    for (const lp of this.map.lootPoints) {
      this.addLoot(lp.x, lp.y, generateLoot(this.rng, lp.tier, 'floor'));
      if (lp.tier >= 2 && this.rng.chance(0.6)) {
        this.addLoot(lp.x + this.rng.range(-26, 26), lp.y + this.rng.range(-26, 26), generateLoot(this.rng, lp.tier, 'floor'));
      }
    }
  }

  /** Placement direct au sol (remplacé par l'avion/parachute quand il est actif). */
  protected placePlayersOnGround(): void {
    for (const p of this.players) {
      const pt = this.map.randomLandPoint(this.rng);
      p.x = pt.x;
      p.y = pt.y;
      p.state = 'alive';
    }
  }

  addLoot(x: number, y: number, item: LootItem): LootPile {
    const pile: LootPile = { id: this.id(), x, y, item, age: 0 };
    this.loot.push(pile);
    return pile;
  }

  // ───────────────────────── Boucle ─────────────────────────

  aliveCount(): number {
    let n = 0;
    for (const p of this.players) if (isLive(p)) n++;
    return n;
  }

  update(dt: number): void {
    this.time += dt;
    this.updatePlane(dt);
    // Fin de partie : la tempête accélère quand il ne reste qu'une poignée de survivants
    const alive = this.aliveCount();
    const zoneSpeed = this.plane.active ? 1 : alive <= 3 ? 1.25 : alive <= 6 ? 1.1 : 1;
    this.zone.update(dt * zoneSpeed, (e) => this.emit(e));
    this.director.update(dt);
    for (const b of this.brains) b.update(dt);
    for (const p of this.players) {
      if (p.state === 'alive') {
        this.updateAlive(p, dt);
        this.updateStorm(p, dt);
      } else {
        const airborne = p.state === 'plane' || p.state === 'falling';
        if (p.state === 'falling') this.updateFalling(p, dt);
        if (airborne) {
          // les actions de combat n'ont aucun sens en l'air : on les oublie
          p.input.pickup = false;
          p.input.reload = false;
          p.input.use = null;
          p.input.slot = -1;
        }
      }
    }
    combat.updateBullets(this, dt);
    combat.updateGrenades(this, dt);
    combat.updateTraps(this, dt);
    for (const l of this.loot) l.age += dt;
    this.checkWin();
  }

  // ───────────────────────── Avion & parachute ─────────────────────────

  private updatePlane(dt: number): void {
    const pl = this.plane;
    if (!pl.active) return;
    pl.x += Math.cos(pl.angle) * pl.speed * dt;
    pl.y += Math.sin(pl.angle) * pl.speed * dt;
    const total = Math.hypot(pl.ex - pl.sx, pl.ey - pl.sy);
    pl.progress = Math.hypot(pl.x - pl.sx, pl.y - pl.sy) / total;
    const over = pl.progress >= 1;
    const size = this.map.size;
    for (const p of this.players) {
      if (p.state !== 'plane') continue;
      p.x = pl.x;
      p.y = pl.y;
      p.angle = pl.angle;
      const inside = pl.x > 120 && pl.y > 120 && pl.x < size - 120 && pl.y < size - 120;
      if (p.input.jump && inside) this.jump(p);
      else if (over) this.jump(p);
      p.input.jump = false;
    }
    if (over) pl.active = false;
  }

  /** L'avion est-il au-dessus de la carte (on peut sauter) ? */
  canJump(): boolean {
    const pl = this.plane;
    const size = this.map.size;
    return pl.active && pl.x > 120 && pl.y > 120 && pl.x < size - 120 && pl.y < size - 120;
  }

  private jump(p: Player): void {
    p.state = 'falling';
    p.fallT = 0;
    p.vx = Math.cos(this.plane.angle) * 210;
    p.vy = Math.sin(this.plane.angle) * 210;
    this.emit({ type: 'jump', p });
  }

  private updateFalling(p: Player, dt: number): void {
    const inp = p.input;
    p.angle = Math.atan2(p.vy, p.vx) || p.angle;
    let mx = inp.moveX;
    let my = inp.moveY;
    const mag = Math.hypot(mx, my);
    if (mag > 1) {
      mx /= mag;
      my /= mag;
    }
    p.vx = damp(p.vx, mx * CFG.FALL_SPEED, 1.8, dt);
    p.vy = damp(p.vy, my * CFG.FALL_SPEED, 1.8, dt);
    const lim = CFG.OCEAN_MARGIN + p.radius;
    p.x = Math.min(this.map.size - lim, Math.max(lim, p.x + p.vx * dt));
    p.y = Math.min(this.map.size - lim, Math.max(lim, p.y + p.vy * dt));
    p.fallT += dt;
    if (p.fallT < CFG.FALL_TIME) return;
    p.state = 'alive';
    const out = this.tmp;
    this.map.resolveCircle(p.x, p.y, p.radius, out);
    p.x = out.x;
    p.y = out.y;
    p.vx = 0;
    p.vy = 0;
    p.input.fire = false;
    this.emit({ type: 'land', p });
  }

  // ───────────────────────── Tempête ─────────────────────────

  private updateStorm(p: Player, dt: number): void {
    if (this.zone.contains(p.x, p.y)) {
      p.zoneTickT = 0;
      return;
    }
    p.zoneTickT += dt;
    if (p.zoneTickT < 1) return;
    p.zoneTickT -= 1;
    const dmg = this.zone.dmg;
    this.emit({ type: 'zoneTick', p, dmg });
    this.damagePlayer(p, dmg, null, 'Tempête', p.x, p.y, true);
  }

  protected checkWin(): void {
    if (this.over) return;
    const live = this.players.filter(isLive);
    if (live.length <= 1 && this.players.length > 1) {
      this.over = true;
      this.winner = live[0] ?? null;
      if (this.winner) {
        this.winner.placement = 1;
        this.emit({ type: 'win', p: this.winner });
      }
    }
  }

  // ───────────────────────── Joueur vivant ─────────────────────────

  private updateAlive(p: Player, dt: number): void {
    const inp = p.input;
    p.angle = inp.aim;
    p.cooldown = Math.max(0, p.cooldown - dt);
    p.swingT = Math.max(0, p.swingT - dt);
    p.recoilT = Math.max(0, p.recoilT - dt);
    p.muzzleT = Math.max(0, p.muzzleT - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt);
    p.rootT = Math.max(0, p.rootT - dt);
    if (p.boostT > 0) {
      p.boostT = Math.max(0, p.boostT - dt);
      p.hp = Math.min(CFG.MAX_HP, p.hp + 2 * dt);
    }

    // Changement d'arme
    if (inp.slot >= 0 && inp.slot < 3 && inp.slot !== p.sel) {
      p.sel = inp.slot;
      p.reloadT = 0;
      p.using = null;
      p.cooldown = Math.max(p.cooldown, 0.22);
    }
    inp.slot = -1;

    this.move(p, dt);

    if (inp.pickup) {
      this.tryPickup(p);
      inp.pickup = false;
    }
    this.autoPickup(p);

    if (inp.use) {
      this.useItem(p, inp.use);
      inp.use = null;
    }
    if (inp.reload) {
      combat.startReload(this, p);
      inp.reload = false;
    }

    this.updateUsing(p, dt);
    combat.updateReload(this, p, dt);
    combat.updateFire(this, p);
  }

  private move(p: Player, dt: number): void {
    const inp = p.input;
    const def = currentDef(p);
    let mx = inp.moveX;
    let my = inp.moveY;
    const mag = Math.hypot(mx, my);
    if (mag > 1) {
      mx /= mag;
      my /= mag;
    }
    p.inBush = false;
    for (const b of this.map.bushes) {
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      if (dx * dx + dy * dy < (b.r * 0.85) * (b.r * 0.85)) {
        p.inBush = true;
        break;
      }
    }
    p.inWater = this.map.isWater(p.x, p.y);
    let mul = def.moveMul;
    if (p.inWater) mul *= CFG.WATER_SLOW;
    if (p.using) mul *= CFG.USE_SLOW;
    if (p.boostT > 0) mul *= 1.25;
    if (p.rootT > 0) mul = 0;
    const tx = mx * CFG.PLAYER_SPEED * mul;
    const ty = my * CFG.PLAYER_SPEED * mul;
    p.vx = damp(p.vx, tx, CFG.PLAYER_ACCEL, dt);
    p.vy = damp(p.vy, ty, CFG.PLAYER_ACCEL, dt);
    const out = this.tmp;
    this.map.resolveCircle(p.x + p.vx * dt, p.y + p.vy * dt, p.radius, out);
    // Vitesse réellement obtenue : sert à l'animation et annule l'élan contre les murs.
    const ax = (out.x - p.x) / dt;
    const ay = (out.y - p.y) / dt;
    if (Math.abs(ax) < Math.abs(p.vx) * 0.5) p.vx = ax;
    if (Math.abs(ay) < Math.abs(p.vy) * 0.5) p.vy = ay;
    p.x = out.x;
    p.y = out.y;
    p.stepPhase += Math.hypot(p.vx, p.vy) * dt * 0.055;
  }

  private readonly tmp = { x: 0, y: 0 };

  // ───────────────────────── Butin ─────────────────────────

  nearestLoot(x: number, y: number, range: number): LootPile | null {
    let best: LootPile | null = null;
    let bd = range * range;
    for (const l of this.loot) {
      const dx = l.x - x;
      const dy = l.y - y;
      const d = dx * dx + dy * dy;
      if (d < bd) {
        bd = d;
        best = l;
      }
    }
    return best;
  }

  removeLoot(pile: LootPile): void {
    const i = this.loot.indexOf(pile);
    if (i >= 0) this.loot.splice(i, 1);
  }

  /** Ramasse l'objet le plus proche. Retourne un message utile à l'interface. */
  tryPickup(p: Player): string | null {
    const pile = this.nearestLoot(p.x, p.y, CFG.PICKUP_RANGE);
    if (!pile) return null;
    const it = pile.item;
    let msg: string | null = null;
    switch (it.type) {
      case 'weapon': {
        let idx = p.slots.findIndex((s) => s === null);
        const dropped: WeaponItem | null = idx < 0 ? p.slots[p.sel] : null;
        if (idx < 0) idx = p.sel;
        p.slots[idx] = it.weapon;
        p.sel = idx;
        p.reloadT = 0;
        p.using = null;
        p.cooldown = Math.max(p.cooldown, 0.25);
        this.removeLoot(pile);
        if (dropped) this.addLoot(p.x + 14, p.y + 14, { type: 'weapon', weapon: dropped });
        msg = lootName(it);
        break;
      }
      case 'ammo': {
        const room = AMMO_INFO[it.ammo].max - p.ammo[it.ammo];
        const take = Math.min(room, it.amount);
        if (take <= 0) return 'Munitions pleines';
        p.ammo[it.ammo] += take;
        it.amount -= take;
        if (it.amount <= 0) this.removeLoot(pile);
        msg = `${AMMO_INFO[it.ammo].name} +${take}`;
        break;
      }
      case 'consumable': {
        const def = CONSUMABLES[it.kind];
        const room = def.max - p.items[it.kind];
        const take = Math.min(room, it.count);
        if (take <= 0) return `${def.name} : stock plein`;
        p.items[it.kind] += take;
        it.count -= take;
        if (it.count <= 0) this.removeLoot(pile);
        msg = `${def.name} +${take}`;
        break;
      }
      case 'armor': {
        if (it.level <= p.armor) return 'Vous portez déjà mieux';
        const old = p.armor;
        p.armor = it.level;
        this.removeLoot(pile);
        if (old > 0) this.addLoot(p.x + 14, p.y + 14, { type: 'armor', level: old as 1 | 2 | 3 });
        msg = lootName(it);
        break;
      }
    }
    if (msg) this.emit({ type: 'pickup', p, text: msg });
    return msg;
  }

  /**
   * Ramassage en marchant dessus : munitions, soins, boucliers et objets à lancer, tant qu'il reste de la place.
   * Les armes et les gilets demandent toujours E (ils remplacent quelque chose).
   */
  private autoPickup(p: Player): void {
    for (let i = this.loot.length - 1; i >= 0; i--) {
      const l = this.loot[i];
      const it = l.item;
      if (it.type !== 'ammo' && it.type !== 'consumable') continue;
      const dx = l.x - p.x;
      const dy = l.y - p.y;
      if (dx * dx + dy * dy > CFG.AUTO_PICKUP_RANGE * CFG.AUTO_PICKUP_RANGE) continue;
      if (it.type === 'ammo') {
        const take = Math.min(AMMO_INFO[it.ammo].max - p.ammo[it.ammo], it.amount);
        if (take <= 0) continue;
        p.ammo[it.ammo] += take;
        it.amount -= take;
        if (it.amount <= 0) this.loot.splice(i, 1);
        this.emit({ type: 'pickup', p, text: `${AMMO_INFO[it.ammo].name} +${take}` });
      } else {
        const def = CONSUMABLES[it.kind];
        const take = Math.min(def.max - p.items[it.kind], it.count);
        if (take <= 0) continue;
        p.items[it.kind] += take;
        it.count -= take;
        if (it.count <= 0) this.loot.splice(i, 1);
        this.emit({ type: 'pickup', p, text: `${def.name} +${take}` });
      }
    }
  }

  /** Dépose tout l'équipement d'un joueur éliminé. */
  dropAll(p: Player): void {
    const scatter = (): number => this.rng.range(-34, 34);
    for (const w of p.slots) {
      if (w) this.addLoot(p.x + scatter(), p.y + scatter(), { type: 'weapon', weapon: w });
    }
    for (const t of Object.keys(p.ammo) as (keyof typeof p.ammo)[]) {
      if (p.ammo[t] > 0) this.addLoot(p.x + scatter(), p.y + scatter(), { type: 'ammo', ammo: t, amount: p.ammo[t] });
    }
    for (const k of Object.keys(p.items) as ConsumableKind[]) {
      if (p.items[k] > 0) this.addLoot(p.x + scatter(), p.y + scatter(), { type: 'consumable', kind: k, count: p.items[k] });
    }
    if (p.armor > 0) this.addLoot(p.x + scatter(), p.y + scatter(), { type: 'armor', level: p.armor as 1 | 2 | 3 });
  }

  // ───────────────────────── Consommables ─────────────────────────

  canUse(p: Player, kind: ConsumableKind): boolean {
    if (p.items[kind] <= 0) return false;
    switch (kind) {
      case 'bandage': return p.hp < 75;
      case 'medkit': return p.hp < CFG.MAX_HP;
      case 'shieldS': return p.shield < 50;
      case 'shieldL': return p.shield < CFG.MAX_SHIELD;
      case 'soda': return p.boostT < 2;
      default: return true;
    }
  }

  /** Meilleur objet de soin à utiliser maintenant (ou null). */
  bestHeal(p: Player): ConsumableKind | null {
    const order: ConsumableKind[] = [];
    if (p.hp < 40) order.push('medkit', 'bandage');
    else if (p.hp < 75) order.push('bandage', 'medkit');
    if (p.shield < 30) order.push('shieldL', 'shieldS');
    else if (p.shield < 50) order.push('shieldS', 'shieldL');
    else if (p.shield < CFG.MAX_SHIELD) order.push('shieldL');
    if (p.hp < 90) order.push('soda');
    for (const k of order) if (this.canUse(p, k)) return k;
    return null;
  }

  useItem(p: Player, kind: ConsumableKind): void {
    if (!this.canUse(p, kind)) return;
    if (kind === 'grenade' || kind === 'smoke') {
      combat.throwGrenade(this, p, kind === 'grenade' ? 'frag' : 'smoke');
      return;
    }
    if (kind === 'trap') {
      combat.placeTrap(this, p);
      return;
    }
    if (p.using?.kind === kind) return;
    p.reloadT = 0;
    p.using = { kind, t: 0, dur: CONSUMABLES[kind].time };
  }

  private updateUsing(p: Player, dt: number): void {
    const u = p.using;
    if (!u) return;
    if (p.input.fire) {
      // tirer interrompt l'utilisation
      p.using = null;
      return;
    }
    u.t += dt;
    if (u.t < u.dur) return;
    p.using = null;
    if (p.items[u.kind] <= 0) return;
    p.items[u.kind]--;
    switch (u.kind) {
      case 'bandage': p.hp = Math.min(75, p.hp + 15); break;
      case 'medkit': p.hp = CFG.MAX_HP; break;
      case 'shieldS': p.shield = Math.min(50, p.shield + 25); break;
      case 'shieldL': p.shield = Math.min(CFG.MAX_SHIELD, p.shield + 50); break;
      case 'soda': p.boostT = SODA_TIME; break;
      default: break;
    }
    this.emit({ type: 'heal', p });
  }

  // ───────────────────────── Fumée ─────────────────────────

  /** Le point est-il dans un nuage de fumée ? */
  inSmoke(x: number, y: number): boolean {
    for (const s of this.smokes) if ((x - s.x) ** 2 + (y - s.y) ** 2 < (s.r * 0.85) ** 2) return true;
    return false;
  }

  /** La fumée coupe-t-elle la ligne de vue entre deux points ? */
  smokeBlocks(x1: number, y1: number, x2: number, y2: number): boolean {
    for (const s of this.smokes) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((s.x - x1) * dx + (s.y - y1) * dy) / l2));
      const px = x1 + dx * t - s.x;
      const py = y1 + dy * t - s.y;
      if (px * px + py * py < (s.r * 0.75) ** 2) return true;
    }
    return false;
  }

  // ───────────────────────── Dégâts ─────────────────────────

  damagePlayer(target: Player, dmg: number, attacker: Player | null, weapon: string, hx: number, hy: number, ignoreArmor = false): void {
    if (target.state !== 'alive' || dmg <= 0) return;
    let d = ignoreArmor ? dmg : dmg * (1 - ARMOR_REDUCTION[target.armor]);
    const absorbed = Math.min(target.shield, d);
    target.shield -= absorbed;
    d -= absorbed;
    const dealt = absorbed + Math.min(d, target.hp);
    target.hp -= d;
    target.hitFlash = 0.14;
    if (attacker && attacker !== target) attacker.damageDealt += dealt;
    this.emit({ type: 'hit', x: hx, y: hy, dmg: dealt, target, attacker, shieldHit: absorbed > 0 && d <= 0 });
    if (target.hp <= 0) this.killPlayer(target, attacker, weapon);
  }

  killPlayer(p: Player, killer: Player | null, weapon: string): void {
    if (p.state === 'dead') return;
    p.hp = 0;
    p.state = 'dead';
    p.using = null;
    p.diedAt = this.time;
    p.killedBy = killer && killer !== p ? killer.name : weapon === 'Tempête' ? 'la tempête' : weapon;
    p.placement = this.aliveCount() + 1;
    if (killer && killer !== p) killer.kills++;
    this.dropAll(p);
    this.emit({ type: 'kill', victim: p, killer: killer && killer !== p ? killer : null, weapon });
    this.emit({ type: 'death', p });
  }

  damageObstacle(o: Obstacle, dmg: number, hx: number, hy: number): void {
    if (!o.destructible || !o.alive) return;
    o.hp -= dmg;
    o.hitT = this.time;
    if (o.hp > 0) return;
    o.alive = false;
    this.emit({ type: 'destroy', x: hx, y: hy, kind: o.kind });
    if (o.kind === 'supply') {
      const cx = o.x + o.w / 2;
      const cy = o.y + o.h / 2;
      const items = supplyLoot(this.rng);
      items.forEach((it, i) => {
        const a = (i / items.length) * Math.PI * 2;
        this.addLoot(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30, it);
      });
      return;
    }
    if (o.kind === 'crate' || o.kind === 'barrel') {
      const cx = o.round ? o.x : o.x + o.w / 2;
      const cy = o.round ? o.y : o.y + o.h / 2;
      const n = o.kind === 'crate' ? this.rng.int(1, 2) : 1;
      for (let i = 0; i < n; i++) {
        this.addLoot(cx + this.rng.range(-18, 18), cy + this.rng.range(-18, 18), generateLoot(this.rng, 1, o.kind));
      }
    }
  }

}
