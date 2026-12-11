/** Contrôles tactiles : deux joysticks flottants (déplacement / visée+tir) et des boutons d'action. */
export interface TouchActions {
  pickup(): void;
  reload(): void;
  grenade(): void;
  smoke(): void;
  trap(): void;
  heal(): void;
  jump(): void;
}

/** Inclinaison du joystick droit à partir de laquelle on tire (mode manuel). */
export const FIRE_THRESHOLD = 0.55;
/** Toucher bref : durée max (ms) et inclinaison max pour un « tir rapide » visé automatiquement. */
const TAP_MS = 260;
const TAP_MAG = 0.45;

class Stick {
  x = 0;
  y = 0;
  active = false;
  /** Touchers brefs pas encore traités. */
  taps = 0;
  private downAt = 0;
  private maxMag = 0;
  private pointer = -1;
  private ox = 0;
  private oy = 0;
  private base: HTMLElement;
  private knob: HTMLElement;
  private readonly radius = 56;

  constructor(private zone: HTMLElement, cls: string, private hotAt: number) {
    this.base = document.createElement('div');
    this.base.className = `stick-base ${cls}`;
    this.knob = document.createElement('div');
    this.knob.className = 'stick-knob';
    if (hotAt < 1) {
      const ring = document.createElement('div');
      ring.className = 'stick-ring';
      ring.style.width = ring.style.height = `${hotAt * this.radius * 2}px`;
      this.base.appendChild(ring);
    }
    this.base.appendChild(this.knob);
    zone.appendChild(this.base);

    zone.addEventListener('pointerdown', (e) => {
      if (this.pointer !== -1) return;
      if ((e.target as HTMLElement).closest('.tbtn')) return;
      e.preventDefault();
      this.pointer = e.pointerId;
      try {
        zone.setPointerCapture(e.pointerId);
      } catch {
        /* pointeur déjà relâché */
      }
      const r = zone.getBoundingClientRect();
      this.ox = e.clientX - r.left;
      this.oy = e.clientY - r.top;
      this.active = true;
      this.downAt = performance.now();
      this.maxMag = 0;
      this.base.style.display = 'block';
      this.base.style.left = `${this.ox}px`;
      this.base.style.top = `${this.oy}px`;
      this.move(e);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.pointer) this.move(e);
    });
    const end = (e: PointerEvent): void => {
      if (e.pointerId !== this.pointer) return;
      if (e.type === 'pointerup' && performance.now() - this.downAt < TAP_MS && this.maxMag < TAP_MAG) this.taps++;
      this.reset();
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    zone.addEventListener('lostpointercapture', end);
  }

  reset(): void {
    this.pointer = -1;
    this.active = false;
    this.x = 0;
    this.y = 0;
    this.base.style.display = 'none';
    this.base.classList.remove('hot');
    this.knob.style.transform = 'translate(-50%, -50%)';
  }

  private move(e: PointerEvent): void {
    const r = this.zone.getBoundingClientRect();
    let dx = e.clientX - r.left - this.ox;
    let dy = e.clientY - r.top - this.oy;
    const d = Math.hypot(dx, dy);
    if (d > this.radius) {
      dx = (dx / d) * this.radius;
      dy = (dy / d) * this.radius;
    }
    this.x = dx / this.radius;
    this.y = dy / this.radius;
    this.maxMag = Math.max(this.maxMag, Math.hypot(this.x, this.y));
    this.base.classList.toggle('hot', Math.hypot(this.x, this.y) > this.hotAt);
    this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  }
}

export class TouchControls {
  readonly root: HTMLElement;
  private move: Stick;
  private aim: Stick;
  private btn: Record<string, HTMLElement> = {};
  private badges: Record<string, HTMLElement> = {};
  private sig = '';
  enabled = false;
  private visible = true;

  constructor(parent: HTMLElement, actions: TouchActions) {
    this.root = document.createElement('div');
    this.root.id = 'touch';
    const left = document.createElement('div');
    left.className = 'touch-zone left';
    const right = document.createElement('div');
    right.className = 'touch-zone right';
    this.root.append(left, right);
    parent.prepend(this.root);
    this.move = new Stick(left, 'move', 2);
    this.aim = new Stick(right, 'aim', FIRE_THRESHOLD);

    const mk = (key: string, label: string, title: string, fn: () => void, badge = false): void => {
      const b = document.createElement('button');
      b.className = `tbtn ${key}`;
      b.type = 'button';
      b.setAttribute('aria-label', title);
      b.innerHTML = `<span class="lbl">${label}</span>`;
      if (badge) {
        const s = document.createElement('span');
        s.className = 'badge';
        b.appendChild(s);
        this.badges[key] = s;
      }
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        fn();
      });
      right.appendChild(b);
      this.btn[key] = b;
    };
    mk('pickup', 'E', 'Ramasser', actions.pickup);
    mk('reload', '↻', 'Recharger', actions.reload);
    mk('heal', '✚', 'Se soigner', actions.heal, true);
    mk('grenade', '●', 'Grenade', actions.grenade, true);
    mk('smoke', '☁', 'Fumigène', actions.smoke, true);
    mk('trap', '✸', 'Piège', actions.trap, true);
    mk('jump', 'SAUTER', 'Sauter de l\'avion', actions.jump);
    this.btn.jump.style.display = 'none';
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.apply();
  }

  /** Masque les contrôles (mort, pause, fin de partie, carte ouverte). */
  setVisible(on: boolean): void {
    if (on === this.visible) return;
    this.visible = on;
    if (!on) {
      this.move.reset();
      this.aim.reset();
    }
    this.apply();
  }

  private apply(): void {
    this.root.style.display = this.enabled && this.visible ? 'block' : 'none';
  }

  /** Met à jour l'état des boutons (une seule écriture DOM si rien ne change). */
  setState(s: { pickup: boolean; jump: boolean; airborne: boolean; heals: number; grenades: number; smokes: number; traps: number }): void {
    const sig = `${s.pickup}|${s.jump}|${s.airborne}|${s.heals}|${s.grenades}|${s.smokes}|${s.traps}`;
    if (sig === this.sig) return;
    this.sig = sig;
    this.btn.pickup.classList.toggle('ready', s.pickup);
    this.btn.jump.style.display = s.jump ? 'block' : 'none';
    for (const k of ['pickup', 'reload', 'heal', 'grenade', 'smoke', 'trap']) this.btn[k].style.visibility = s.airborne ? 'hidden' : 'visible';
    const counts: Record<string, number> = { heal: s.heals, grenade: s.grenades, smoke: s.smokes, trap: s.traps };
    for (const [k, n] of Object.entries(counts)) {
      this.badges[k].textContent = n ? String(n) : '';
      this.btn[k].classList.toggle('off', n === 0);
    }
  }

  highlight(key: string | null): void {
    for (const [k, b] of Object.entries(this.btn)) b.classList.toggle('tuto', k === key);
  }

  get moveVec(): { x: number; y: number } {
    return { x: this.move.x, y: this.move.y };
  }

  /** Vrai une fois par toucher bref du joystick droit. */
  consumeTap(): boolean {
    if (this.aim.taps <= 0) return false;
    this.aim.taps = 0;
    return true;
  }

  get aimState(): { x: number; y: number; active: boolean; mag: number } {
    return { x: this.aim.x, y: this.aim.y, active: this.aim.active, mag: Math.hypot(this.aim.x, this.aim.y) };
  }
}
