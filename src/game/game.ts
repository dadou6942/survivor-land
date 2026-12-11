import { World } from './world';
import { Renderer, QualityLevel } from '../render/renderer';
import { InputManager } from '../input/input';
import { TouchControls } from '../input/touch';
import { Hud } from '../ui/hud';
import type { GameEvent, Player } from './types';
import { formatTime } from '../util/math';
import { currentDef } from './player';
import { settings, saveSettings, Settings } from '../ui/settings';
import { recordGame } from '../ui/stats';
import { Tutorial } from '../ui/tutorial';
import type { Difficulty } from '../ui/settings';

export interface GameSettings {
  name: string;
  skin: string;
  cloth: string;
  hat?: string;
  outfit?: string;
  seed?: number;
}

export interface GameHandlers {
  onQuit(): void;
  onRestart(): void;
}

interface WakeLockLike {
  release(): Promise<void>;
}

/** Orchestre une partie : simulation, entrées, rendu et interface. */
export class Game {
  readonly world: World;
  readonly renderer: Renderer;
  readonly input: InputManager;
  readonly hud: Hud;
  private touch: TouchControls;
  private tutorial: Tutorial | null = null;
  private raf = 0;
  private last = 0;
  private lastRender = 0;
  private paused = false;
  private disposed = false;
  private spectating = false;
  private spectateTarget: Player | null = null;
  private endTimer = -1;
  private endShown = false;
  private recorded: { records: string[]; wins: number; games: number } | null = null;
  private cleanup: (() => void)[] = [];
  private wakeLock: WakeLockLike | null = null;

  // Qualité adaptative
  private quality: QualityLevel = 2;
  private perfFrames: number[] = [];
  private perfT = 0;
  /** Fenêtres ignorées (démarrage, changement de qualité : tuiles à repeindre, à-coups). */
  private perfSkip = 1;
  /** Fenêtres de 2 s consécutives très fluides (pour remonter la qualité). */
  private perfGood = 0;
  private perfUps = 0;
  private dpr = 1;

  constructor(private canvas: HTMLCanvasElement, hudRoot: HTMLElement, opts: GameSettings, handlers: GameHandlers) {
    const seed = opts.seed ?? Math.floor(Math.random() * 1e9);
    this.world = new World({
      seed, withHuman: true, humanName: opts.name, skin: opts.skin, cloth: opts.cloth, hat: opts.hat, outfit: opts.outfit,
      playerCount: settings.players, difficulty: settings.difficulty as Difficulty,
    });
    this.renderer = new Renderer(canvas, this.world);

    this.input = new InputManager(canvas, {
      onMap: () => this.toggleMap(),
      onPause: () => this.escape(),
      onSmartHeal: () => this.smartHeal(),
      onSwapNext: () => this.input.queueSlot((this.world.human!.sel + 1) % 3),
    });
    this.input.assist = (p, angle, cone) => this.findTarget(p, angle, cone);
    this.hud = new Hud(hudRoot, {
      onUse: (k) => this.input.queueUse(k),
      onSlot: (i) => this.input.queueSlot(i),
      onPause: () => this.setPaused(true),
      onResume: () => this.setPaused(false),
      onQuit: () => handlers.onQuit(),
      onRestart: () => handlers.onRestart(),
      onSpectate: () => this.startSpectating(),
      onSpectateNext: () => this.cycleSpectate(),
      onToggleMap: () => this.toggleMap(),
      onSettingChange: (k) => this.applySetting(k),
    });
    this.touch = new TouchControls(hudRoot, {
      pickup: () => this.input.queuePickup(),
      reload: () => this.input.queueReload(),
      grenade: () => this.input.queueUse('grenade'),
      smoke: () => this.input.queueUse('smoke'),
      trap: () => this.input.queueUse('trap'),
      heal: () => this.smartHeal(),
      jump: () => this.input.queueJump(),
    });
    this.input.touch = this.touch;
    this.touch.setEnabled(this.input.isTouch);

    if (!settings.tutorialDone) {
      this.tutorial = new Tutorial(
        hudRoot,
        (html) => this.hud.tutorial(html),
        (b) => this.touch.highlight(b),
        () => {
          settings.tutorialDone = true;
          saveSettings();
        },
      );
    }

    this.quality = this.startQuality();
    for (const k of ['zoom', 'reduceFx', 'bigUi', 'minimap', 'aimMode'] as const) this.applySetting(k);
    this.renderer.setQuality(this.quality);

    const on = (t: Window | Document, type: string, fn: () => void): void => {
      t.addEventListener(type, fn);
      this.cleanup.push(() => t.removeEventListener(type, fn));
    };
    on(window, 'resize', () => this.resize());
    on(window, 'orientationchange', () => this.resize());
    // Pause automatique quand on quitte l'application (appel, notification, autre onglet)
    on(document, 'visibilitychange', () => {
      if (document.hidden) this.autoPause();
      else this.requestWakeLock();
    });
    on(window, 'blur', () => this.autoPause());
    this.resize();

    const onSpectateClick = (): void => {
      if (this.spectating && !this.hud.endVisible) this.cycleSpectate();
    };
    canvas.addEventListener('mousedown', onSpectateClick);
    this.cleanup.push(() => canvas.removeEventListener('mousedown', onSpectateClick));
    canvas.style.cursor = 'none';

    if (!this.tutorial) this.hud.banner(this.input.isTouch ? 'Touchez SAUTER au-dessus de votre destination' : 'Choisissez où sauter — Espace', 5);
    this.requestWakeLock();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private resize(): void {
    this.renderer.resize(window.innerWidth, window.innerHeight, this.renderScale());
  }

  /** Résolution du canevas selon la qualité (la densité réelle de l'écran reste plafonnée). */
  private renderScale(): number {
    const dpr = window.devicePixelRatio || 1;
    this.dpr = this.quality === 2 ? Math.min(2, dpr) : this.quality === 1 ? Math.min(1.5, dpr) : Math.min(1, dpr);
    return this.dpr;
  }

  private startQuality(): QualityLevel {
    switch (settings.quality) {
      case 'low': return 0;
      case 'medium': return 1;
      case 'high': return 2;
      // net d'emblée ; la qualité automatique baisse si l'appareil peine
      default: return 2;
    }
  }

  private setQuality(q: QualityLevel): void {
    if (q === this.quality) return;
    this.quality = q;
    this.perfSkip = 1;
    this.renderer.setQuality(q);
    this.resize();
  }

  /**
   * Qualité automatique : baisse d'un cran si la moyenne sur 2 s dépasse le budget,
   * remonte (deux fois au plus par partie) après 6 s très fluides.
   */
  private trackPerf(frameMs: number): void {
    if (settings.quality !== 'auto' || this.paused) return;
    this.perfFrames.push(Math.min(frameMs, 120));
    this.perfT += frameMs;
    if (this.perfT < 2000) return;
    // moyenne sans les 10 % d'images les plus lentes : un à-coup isolé ne fait pas baisser la qualité
    const f = this.perfFrames.sort((a, b) => a - b);
    const kept = f.slice(0, Math.max(1, Math.floor(f.length * 0.9)));
    const avg = kept.reduce((a, b) => a + b, 0) / kept.length;
    this.perfFrames = [];
    this.perfT = 0;
    if (this.perfSkip > 0) {
      this.perfSkip--;
      return;
    }
    const budget = settings.battery ? 40 : 24;
    if (avg > budget && this.quality > 0) {
      this.perfGood = 0;
      this.setQuality((this.quality - 1) as QualityLevel);
      return;
    }
    this.perfGood = !settings.battery && avg < 13 ? this.perfGood + 1 : 0;
    if (this.perfGood >= 3 && this.quality < 2 && this.perfUps < 2) {
      this.perfGood = 0;
      this.perfUps++;
      this.setQuality((this.quality + 1) as QualityLevel);
    }
  }

  applySetting(k: keyof Settings): void {
    const root = this.hud.root;
    switch (k) {
      case 'zoom': this.renderer.cam.userZoom = settings.zoom; break;
      case 'reduceFx':
        this.renderer.cam.shakeMul = settings.reduceFx ? 0.25 : 1;
        this.renderer.fxMul = settings.reduceFx ? 0.5 : 1;
        document.body.classList.toggle('reduce-fx', settings.reduceFx);
        break;
      case 'bigUi': root.classList.toggle('big-ui', settings.bigUi); break;
      case 'minimap':
        root.classList.remove('mm-small', 'mm-medium', 'mm-large');
        root.classList.add(`mm-${settings.minimap}`);
        break;
      case 'aimMode': this.input.autoFire = settings.aimMode === 'auto'; break;
      case 'quality':
        this.perfFrames = [];
        this.perfT = 0;
        this.perfGood = 0;
        this.perfSkip = 1;
        this.setQuality(this.startQuality());
        break;
      default: break;
    }
  }

  // ───────────────────────── Boucle ─────────────────────────

  private frame = (now: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    // Économie de batterie : ~30 images/s
    if (settings.battery && now - this.lastRender < 30) return;
    this.trackPerf(now - this.lastRender);
    this.lastRender = now;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    const w = this.world;
    const human = w.human!;
    const touchMode = this.input.isTouch;
    this.hud.setTouch(touchMode);
    this.renderer.cam.touch = touchMode;

    // Mode portrait sur téléphone : le jeu attend qu'on tourne l'écran
    if (touchMode && window.innerHeight > window.innerWidth && !this.paused && !this.hud.endVisible) this.setPaused(true);

    if (!this.paused) {
      if (human.state !== 'dead') this.input.fill(human, this.renderer.cam);
      w.update(dt);
    }

    const viewer = this.pickViewer();
    this.processEvents(w.events, viewer);
    w.events.length = 0;

    if (this.endTimer >= 0 && !this.paused) {
      this.endTimer -= dt;
      if (this.endTimer < 0) this.showEnd();
    }

    this.renderer.render(this.paused ? 0 : dt, {
      viewer,
      cursor: this.input.cursor,
      spectating: viewer !== human,
      aimLine: viewer === human && touchMode ? this.input.aimLine : null,
    });

    this.hud.update(w, viewer, this.status(viewer), this.renderer.minimapBase, dt);
    const playing = human.state !== 'dead' && !this.paused && !this.hud.isBigMapOpen && !this.hud.endVisible;
    this.touch.setVisible(playing);
    const airborne = human.state === 'plane' || human.state === 'falling';
    this.touch.setState({
      pickup: human.state === 'alive' && w.nearestLoot(human.x, human.y, 56) !== null,
      jump: human.state === 'plane' && w.canJump(),
      airborne,
      heals: human.items.bandage + human.items.medkit + human.items.shieldS + human.items.shieldL + human.items.soda,
      grenades: human.items.grenade,
      smokes: human.items.smoke,
      traps: human.items.trap,
    });
    if (this.tutorial && !this.paused) this.tutorial.update(dt, human, touchMode, this.input.autoFire);
  };

  /** Cible pour l'aide à la visée / le tir automatique. */
  private findTarget(p: Player, angle: number | null, cone: number): Player | null {
    const w = this.world;
    const def = currentDef(p);
    const range = def.melee ? def.range + 24 : Math.min(def.range * 0.92, 640);
    let best: Player | null = null;
    let bestScore = Infinity;
    for (const e of w.players) {
      if (e === p || e.state !== 'alive') continue;
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d > range) continue;
      if (e.inBush && d > 150 && w.time - e.lastShotAt > 1.2) continue;
      if (d > 110 && w.smokes.length && (w.inSmoke(e.x, e.y) || w.smokeBlocks(p.x, p.y, e.x, e.y))) continue;
      let score = d;
      if (angle !== null) {
        const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - angle), Math.cos(Math.atan2(dy, dx) - angle)));
        if (off > cone) continue;
        score = off * 600 + d * 0.3;
      }
      if (score >= bestScore) continue;
      if (!w.map.hasLineOfSight(p.x, p.y, e.x, e.y)) continue;
      bestScore = score;
      best = e;
    }
    return best;
  }

  private status(viewer: Player): Parameters<Hud['update']>[2] {
    const w = this.world;
    const z = w.zone;
    const touch = this.input.isTouch;
    let zoneText: string;
    let warn = false;
    if (viewer.state === 'plane') zoneText = w.canJump() ? (touch ? 'En vol — touchez SAUTER' : 'En vol — sautez avec Espace') : "L'avion approche de l'île…";
    else if (z.state === 'wait') zoneText = `Tempête dans ${formatTime(z.timeLeft)}`;
    else if (z.state === 'shrink') {
      zoneText = `La tempête se referme · ${formatTime(z.timeLeft)}`;
      warn = true;
    } else zoneText = 'Zone finale';
    if (viewer.state === 'alive' && !z.contains(viewer.x, viewer.y)) {
      zoneText = `⚠ Hors de la zone — ${z.dmg} dégâts/s`;
      warn = true;
    }
    return {
      zoneText,
      zoneWarn: warn,
      spectating: viewer !== w.human,
      spectateName: viewer.name,
      canJump: viewer === w.human && viewer.state === 'plane' && w.canJump(),
      touch,
    };
  }

  private processEvents(events: GameEvent[], viewer: Player): void {
    const human = this.world.human!;
    const touch = this.input.isTouch;
    this.renderer.handleEvents(events, viewer);
    this.hud.onEvents(events, human);
    this.tutorial?.onEvents(events, human);
    const tuto = this.tutorial && !this.tutorial.finished;
    for (const e of events) {
      if (e.type === 'death' && e.p === human && this.endTimer < 0 && !this.endShown) this.endTimer = 1.8;
      if (e.type === 'win') {
        if (e.p === human) this.hud.banner('Dernier survivant !', 4);
        if (this.endTimer < 0 && !this.endShown) this.endTimer = e.p === human ? 1.6 : 1.0;
        else if (this.spectating) this.endTimer = 1.5;
      }
      if (e.type === 'kill' && e.killer === human) this.hud.banner(`Vous avez éliminé ${e.victim.name}`, 1.8);
      if (tuto) continue;
      if (e.type === 'jump' && e.p === human) this.hud.banner(touch ? 'Dirigez votre parachute avec le pouce gauche' : 'Planez vers votre destination — ZQSD pour diriger', 3);
      if (e.type === 'land' && e.p === human) this.hud.banner(touch ? 'Fouillez les bâtiments (bouton E pour ramasser)' : 'Fouillez les bâtiments (E pour ramasser)', 3.5);
    }
  }

  // ───────────────────────── Spectateur ─────────────────────────

  private pickViewer(): Player {
    const w = this.world;
    const human = w.human!;
    if (human.state !== 'dead') return human;
    this.spectating = true;
    if (!this.spectateTarget || this.spectateTarget.state === 'dead') {
      const alive = w.players.filter((p) => p.state !== 'dead');
      const killer = w.players.find((p) => p.name === human.killedBy && p.state !== 'dead');
      this.spectateTarget = killer ?? alive[0] ?? human;
    }
    return this.spectateTarget;
  }

  private startSpectating(): void {
    this.endShown = true; // ne pas rouvrir automatiquement avant la fin de partie
    this.endTimer = this.world.over ? 1.5 : -1;
  }

  private cycleSpectate(): void {
    const alive = this.world.players.filter((p) => p.state !== 'dead');
    if (!alive.length) return;
    const i = this.spectateTarget ? alive.indexOf(this.spectateTarget) : -1;
    this.spectateTarget = alive[(i + 1) % alive.length];
  }

  private showEnd(): void {
    const w = this.world;
    const human = w.human!;
    const win = w.winner === human;
    const rank = win ? 1 : human.placement || w.aliveCount() + 1;
    const time = human.state === 'dead' ? human.diedAt : w.time;
    if (!this.recorded) {
      const { stats, records } = recordGame({ rank, total: w.players.length, kills: human.kills, damage: human.damageDealt, time, win });
      this.recorded = { records, wins: stats.wins, games: stats.games };
    }
    this.endShown = !w.over ? this.endShown : true;
    this.tutorial?.finish();
    this.hud.showEnd({
      rank, total: w.players.length, kills: human.kills, damage: human.damageDealt, time,
      killedBy: human.killedBy || 'la tempête', win, ...this.recorded,
    });
    this.canvas.style.cursor = 'default';
  }

  // ───────────────────────── Actions UI ─────────────────────────

  private smartHeal(): void {
    const human = this.world.human!;
    const k = this.world.bestHeal(human);
    if (k) this.input.queueUse(k);
  }

  private toggleMap(): void {
    this.hud.toggleBigMap();
  }

  private escape(): void {
    if (this.hud.isBigMapOpen) {
      this.hud.toggleBigMap();
      return;
    }
    if (this.hud.endVisible) return;
    this.setPaused(!this.paused);
  }

  private autoPause(): void {
    if (!this.paused && !this.hud.endVisible && !this.world.over) this.setPaused(true);
  }

  private setPaused(on: boolean): void {
    if (on && this.hud.endVisible) return;
    this.paused = on;
    this.hud.setPaused(on);
    this.canvas.style.cursor = on ? 'default' : 'none';
    if (!on) this.last = performance.now();
  }

  get isPaused(): boolean {
    return this.paused;
  }

  // ───────────────────────── Écran allumé ─────────────────────────

  private requestWakeLock(): void {
    const nav = navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<WakeLockLike> } };
    if (!nav.wakeLock || document.hidden || this.disposed) return;
    nav.wakeLock
      .request('screen')
      .then((l) => {
        if (this.disposed) void l.release().catch(() => undefined);
        else this.wakeLock = l;
      })
      .catch(() => undefined);
  }

  /** Utilisé par les tests / le debug. */
  get weaponName(): string {
    return currentDef(this.world.human!).name;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    for (const c of this.cleanup) c();
    this.cleanup = [];
    this.input.dispose();
    this.canvas.style.cursor = 'default';
    this.touch.root.remove();
    this.tutorial?.finish(this.world.human!.state === 'dead' || this.world.over);
    void this.wakeLock?.release().catch(() => undefined);
    this.wakeLock = null;
  }
}
