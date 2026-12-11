import type { Camera } from '../render/camera';
import type { Player } from '../game/types';
import type { ConsumableKind } from '../game/items';
import { FIRE_THRESHOLD, TouchControls } from './touch';
import { currentDef } from '../game/player';
import { angleDiff } from '../util/math';

export interface InputCallbacks {
  onMap(): void;
  onPause(): void;
  onSmartHeal(): void;
  onSwapNext(): void;
}

/** Clavier AZERTY (ZQSD + flèches), souris, molette et tactile. */
export class InputManager {
  private keys = new Set<string>();
  mouseX = 0;
  mouseY = 0;
  private mouseDown = false;
  mouseActive = false;
  touch: TouchControls | null = null;
  private touchMode = false;
  private pending = { pickup: false, reload: false, slot: -1, wheel: 0, use: null as ConsumableKind | null, jump: false };
  private wheelAcc = 0;
  private cleanup: (() => void)[] = [];
  /** Dernier angle de visée tactile. */
  private touchAim = 0;
  /** Ligne de visée à afficher sur mobile (null : rien). */
  aimLine: { angle: number; firing: boolean } | null = null;
  /** Tir automatique sur mobile quand le joystick droit est relâché. */
  autoFire = false;
  /** Tir rapide (toucher bref du joystick droit) : fin de la fenêtre, dernier temps de recharge lu, fin de rafale. */
  private quick = { until: 0, cd: 0, burstEnd: 0 };
  /**
   * Recherche de cible pour l'aide à la visée : ennemi visible dans un cône autour de `angle`
   * (ou n'importe où à portée si `angle` est null).
   */
  assist: ((p: Player, angle: number | null, cone: number) => { x: number; y: number } | null) | null = null;

  constructor(target: HTMLElement, private cb: InputCallbacks) {
    const on = <K extends keyof WindowEventMap>(t: Window | HTMLElement, type: K | string, fn: (e: any) => void, opts?: AddEventListenerOptions): void => {
      t.addEventListener(type, fn, opts);
      this.cleanup.push(() => t.removeEventListener(type, fn, opts));
    };

    on(window, 'keydown', (e: KeyboardEvent) => this.keyDown(e));
    on(window, 'keyup', (e: KeyboardEvent) => {
      this.keys.delete(this.norm(e));
    });
    on(window, 'blur', () => {
      this.keys.clear();
      this.mouseDown = false;
    });
    on(target, 'mousemove', (e: MouseEvent) => {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      this.mouseActive = true;
      this.touchMode = false;
    });
    on(target, 'mousedown', (e: MouseEvent) => {
      if (e.button !== 0) return;
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      this.mouseDown = true;
      this.mouseActive = true;
    });
    on(window, 'mouseup', (e: MouseEvent) => {
      if (e.button === 0) this.mouseDown = false;
    });
    on(target, 'contextmenu', (e: Event) => e.preventDefault());
    on(
      target,
      'wheel',
      (e: WheelEvent) => {
        e.preventDefault();
        this.wheelAcc += e.deltaY;
        if (Math.abs(this.wheelAcc) >= 40) {
          this.pending.wheel = Math.sign(this.wheelAcc); // +1 : arme suivante
          this.wheelAcc = 0;
        }
      },
      { passive: false },
    );
    on(window, 'touchstart', () => {
      this.touchMode = true;
      this.touch?.setEnabled(true);
    }, { passive: true });
    if (matchMedia('(pointer: coarse)').matches) this.touchMode = true;
  }

  private norm(e: KeyboardEvent): string {
    if (e.code.startsWith('Digit')) return e.code;
    return e.key.length === 1 ? e.key.toLowerCase() : e.key;
  }

  private keyDown(e: KeyboardEvent): void {
    const k = this.norm(e);
    if (['Tab', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
    if (e.repeat) return;
    this.keys.add(k);
    switch (k) {
      case 'e': this.pending.pickup = true; break;
      case 'r': this.pending.reload = true; break;
      case ' ': this.pending.jump = true; break;
      case 'g': this.pending.use = 'grenade'; break;
      case 't': this.pending.use = 'trap'; break;
      case 'f': this.pending.use = 'smoke'; break;
      case 'h': this.cb.onSmartHeal(); break;
      case 'm':
      case 'Tab': this.cb.onMap(); break;
      case 'Escape': this.cb.onPause(); break;
      case 'Digit1': this.pending.slot = 0; break;
      case 'Digit2': this.pending.slot = 1; break;
      case 'Digit3': this.pending.slot = 2; break;
      case 'Digit4': this.pending.use = 'bandage'; break;
      case 'Digit5': this.pending.use = 'medkit'; break;
      case 'Digit6': this.pending.use = 'shieldS'; break;
      case 'Digit7': this.pending.use = 'shieldL'; break;
      case 'Digit8': this.pending.use = 'soda'; break;
      default: break;
    }
  }

  /** Actions déclenchées par l'interface (boutons tactiles, barre d'objets). */
  queueUse(kind: ConsumableKind): void { this.pending.use = kind; }
  queuePickup(): void { this.pending.pickup = true; }
  queueReload(): void { this.pending.reload = true; }
  queueJump(): void { this.pending.jump = true; }
  queueSlot(i: number): void { this.pending.slot = i; }

  get isTouch(): boolean {
    return this.touchMode;
  }

  /** Renseigne l'intention du joueur humain pour cette frame. */
  fill(p: Player, cam: Camera): void {
    const inp = p.input;
    const k = this.keys;
    let mx = 0;
    let my = 0;
    if (k.has('q') || k.has('a') || k.has('ArrowLeft')) mx -= 1;
    if (k.has('d') || k.has('ArrowRight')) mx += 1;
    if (k.has('z') || k.has('w') || k.has('ArrowUp')) my -= 1;
    if (k.has('s') || k.has('ArrowDown')) my += 1;

    let fire = this.mouseDown;
    this.aimLine = null;
    const now = performance.now() / 1000;
    if (this.touch?.consumeTap()) this.quick = { until: now + 0.5, cd: p.cooldown, burstEnd: 0 };
    if (this.touch?.enabled) {
      const mv = this.touch.moveVec;
      if (Math.hypot(mv.x, mv.y) > 0.08) {
        mx = mv.x;
        my = mv.y;
      }
      const a = this.touch.aimState;
      if (a.active && a.mag > 0.2) {
        let ang = Math.atan2(a.y, a.x);
        // aide à la visée : légère aimantation vers l'ennemi visible le plus proche de la direction visée
        const t = this.assist?.(p, ang, 0.26);
        if (t) ang += angleDiff(ang, Math.atan2(t.y - p.y, t.x - p.x)) * 0.7;
        this.touchAim = ang;
        inp.aim = ang;
        inp.aimDist = 140 + a.mag * 380;
        fire = a.mag > FIRE_THRESHOLD;
        this.aimLine = { angle: ang, firing: fire };
      } else if (this.mouseActive && !this.touchMode) {
        this.aimWithMouse(p, cam);
      } else if (now < this.quick.until) {
        // tir rapide : vise l'ennemi visible le plus proche (sinon tout droit) et tire une fois,
        // ou une courte rafale avec une arme automatique
        const t = this.assist?.(p, null, 0);
        if (t) {
          this.touchAim = Math.atan2(t.y - p.y, t.x - p.x);
          inp.aimDist = Math.hypot(t.x - p.x, t.y - p.y);
        }
        inp.aim = this.touchAim;
        const def = currentDef(p);
        // un tir vient de partir si le temps de recharge entre deux coups est remonté
        if (p.cooldown > this.quick.cd + 1e-3 && this.quick.burstEnd === 0) {
          if (def.auto) this.quick.burstEnd = now + 0.22;
          else this.quick.until = 0;
        }
        this.quick.cd = p.cooldown;
        if (this.quick.burstEnd > 0 && now > this.quick.burstEnd) this.quick.until = 0;
        fire = now < this.quick.until && !p.using && (def.auto ? true : !p.fireLatch);
        this.aimLine = { angle: this.touchAim, firing: true };
      } else {
        fire = false;
        const auto = this.autoFire ? this.assist?.(p, null, 0) : null;
        if (auto) {
          // tir automatique : vise et tire sur l'ennemi le plus proche
          this.touchAim = Math.atan2(auto.y - p.y, auto.x - p.x);
          inp.aimDist = Math.hypot(auto.x - p.x, auto.y - p.y);
          fire = !p.using && (currentDef(p).auto ? true : !p.fireLatch);
          this.aimLine = { angle: this.touchAim, firing: true };
        } else if (Math.hypot(mx, my) > 0.3) {
          // sans visée, on regarde là où l'on marche
          this.touchAim = Math.atan2(my, mx);
        }
        inp.aim = this.touchAim;
      }
    } else {
      this.aimWithMouse(p, cam);
    }

    inp.moveX = mx;
    inp.moveY = my;
    inp.fire = fire;
    if (this.pending.pickup) inp.pickup = true;
    if (this.pending.reload) inp.reload = true;
    if (this.pending.jump) inp.jump = true;
    if (this.pending.use) inp.use = this.pending.use;
    if (this.pending.slot >= 0) inp.slot = this.pending.slot;
    else if (this.pending.wheel !== 0) inp.slot = (p.sel + this.pending.wheel + 3) % 3;
    this.pending = { pickup: false, reload: false, slot: -1, wheel: 0, use: null, jump: false };
  }

  private aimWithMouse(p: Player, cam: Camera): void {
    const wx = cam.screenToWorldX(this.mouseX);
    const wy = cam.screenToWorldY(this.mouseY);
    p.input.aim = Math.atan2(wy - p.y, wx - p.x);
    p.input.aimDist = Math.hypot(wx - p.x, wy - p.y);
  }

  get cursor(): { x: number; y: number } | null {
    return this.mouseActive && !this.touchMode ? { x: this.mouseX, y: this.mouseY } : null;
  }

  dispose(): void {
    for (const c of this.cleanup) c();
    this.cleanup = [];
  }
}
