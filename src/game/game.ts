import { World } from './world';
import { Renderer } from '../render/renderer';
import { InputManager } from '../input/input';
import { TouchControls } from '../input/touch';
import { Hud, EndStats } from '../ui/hud';
import type { GameEvent, Player } from './types';
import { formatTime } from '../util/math';
import { currentDef } from './player';

export interface GameSettings {
  name: string;
  skin: string;
  cloth: string;
  seed?: number;
}

export interface GameHandlers {
  onQuit(): void;
  onRestart(): void;
}

/** Orchestre une partie : simulation, entrées, rendu et interface. */
export class Game {
  readonly world: World;
  readonly renderer: Renderer;
  readonly input: InputManager;
  readonly hud: Hud;
  private touch: TouchControls;
  private raf = 0;
  private last = 0;
  private paused = false;
  private disposed = false;
  private spectating = false;
  private spectateTarget: Player | null = null;
  private endTimer = -1;
  private endShown = false;
  private onResize: () => void;
  private onSpectateClick: (e: MouseEvent) => void;

  constructor(private canvas: HTMLCanvasElement, hudRoot: HTMLElement, settings: GameSettings, handlers: GameHandlers) {
    const seed = settings.seed ?? Math.floor(Math.random() * 1e9);
    this.world = new World({ seed, withHuman: true, humanName: settings.name, skin: settings.skin, cloth: settings.cloth });
    this.renderer = new Renderer(canvas, this.world);

    this.input = new InputManager(canvas, {
      onMap: () => this.toggleMap(),
      onPause: () => this.escape(),
      onSmartHeal: () => this.smartHeal(),
      onSwapNext: () => this.input.queueSlot((this.world.human!.sel + 1) % 3),
    });
    this.hud = new Hud(hudRoot, {
      onUse: (k) => this.input.queueUse(k),
      onSlot: (i) => this.input.queueSlot(i),
      onResume: () => this.setPaused(false),
      onQuit: () => handlers.onQuit(),
      onRestart: () => handlers.onRestart(),
      onSpectate: () => this.startSpectating(),
      onToggleMap: () => this.toggleMap(),
    });
    this.touch = new TouchControls(hudRoot, {
      pickup: () => this.input.queuePickup(),
      reload: () => this.input.queueReload(),
      swap: () => this.input.queueSlot((this.world.human!.sel + 1) % 3),
      grenade: () => this.input.queueUse('grenade'),
      heal: () => this.smartHeal(),
      map: () => this.toggleMap(),
      jump: () => this.input.queueJump(),
    });
    this.input.touch = this.touch;
    this.touch.setEnabled(matchMedia('(pointer: coarse)').matches);

    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
    this.resize();

    this.onSpectateClick = () => {
      if (this.spectating && !this.hud.endVisible) this.cycleSpectate();
    };
    canvas.addEventListener('mousedown', this.onSpectateClick);
    canvas.style.cursor = 'none';

    this.hud.banner('Choisissez où sauter — Espace', 5);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private resize(): void {
    this.renderer.resize(window.innerWidth, window.innerHeight, Math.min(2, window.devicePixelRatio || 1));
  }

  // ───────────────────────── Boucle ─────────────────────────

  private frame = (now: number): void => {
    if (this.disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    const w = this.world;
    const human = w.human!;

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

    const look = this.input.lookOffset(this.renderer.cam);
    this.renderer.render(this.paused ? 0 : dt, {
      viewer,
      cursor: this.input.cursor,
      lookX: viewer === human ? look.x : 0,
      lookY: viewer === human ? look.y : 0,
      spectating: viewer !== human,
    });

    this.hud.update(w, viewer, this.status(viewer), this.renderer.minimapBase, dt);
    this.touch.setCanPickup(viewer.state === 'alive' && w.nearestLoot(viewer.x, viewer.y, 56) !== null);
    this.touch.setCanJump(viewer.state === 'plane' && w.canJump());
    this.raf = requestAnimationFrame(this.frame);
  };

  private status(viewer: Player): Parameters<Hud['update']>[2] {
    const w = this.world;
    const z = w.zone;
    let zoneText: string;
    let warn = false;
    if (viewer.state === 'plane') zoneText = w.canJump() ? "En vol — sautez avec Espace" : "L'avion approche de l'île…";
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
      touch: this.input.isTouch,
    };
  }

  private processEvents(events: GameEvent[], viewer: Player): void {
    const human = this.world.human!;
    this.renderer.handleEvents(events, viewer);
    this.hud.onEvents(events, human);
    for (const e of events) {
      if (e.type === 'death' && e.p === human && this.endTimer < 0 && !this.endShown) this.endTimer = 1.8;
      if (e.type === 'win') {
        if (e.p === human) this.hud.banner('Dernier survivant !', 4);
        if (this.endTimer < 0 && !this.endShown) this.endTimer = e.p === human ? 1.6 : 1.0;
        else if (this.spectating) this.endTimer = 1.5;
      }
      if (e.type === 'kill' && e.killer === human) this.hud.banner(`Vous avez éliminé ${e.victim.name}`, 1.8);
      if (e.type === 'jump' && e.p === human) this.hud.banner('Planez vers votre destination — ZQSD pour diriger', 3);
      if (e.type === 'land' && e.p === human) this.hud.banner('Fouillez les bâtiments (E pour ramasser)', 3.5);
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
    const stats: EndStats = {
      rank: win ? 1 : human.placement || w.aliveCount() + 1,
      total: w.players.length,
      kills: human.kills,
      damage: human.damageDealt,
      time: human.state === 'dead' ? human.diedAt : w.time,
      killedBy: human.killedBy || 'la tempête',
      win,
    };
    this.endShown = !w.over ? this.endShown : true;
    this.hud.showEnd(stats);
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

  private setPaused(on: boolean): void {
    this.paused = on;
    this.hud.setPaused(on);
    this.canvas.style.cursor = on ? 'default' : 'none';
  }

  /** Utilisé par les tests / le debug. */
  get weaponName(): string {
    return currentDef(this.world.human!).name;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    this.canvas.removeEventListener('mousedown', this.onSpectateClick);
    this.input.dispose();
    this.canvas.style.cursor = 'default';
    this.touch.root.remove();
  }
}
