/** Contrôles tactiles : deux joysticks flottants (déplacement / visée+tir) et des boutons d'action. */
export interface TouchActions {
  pickup(): void;
  reload(): void;
  swap(): void;
  grenade(): void;
  heal(): void;
  map(): void;
  jump(): void;
}

class Stick {
  x = 0;
  y = 0;
  active = false;
  private pointer = -1;
  private ox = 0;
  private oy = 0;
  private base: HTMLElement;
  private knob: HTMLElement;
  private readonly radius = 56;

  constructor(private zone: HTMLElement, cls: string) {
    this.base = document.createElement('div');
    this.base.className = `stick-base ${cls}`;
    this.knob = document.createElement('div');
    this.knob.className = 'stick-knob';
    this.base.appendChild(this.knob);
    zone.appendChild(this.base);

    zone.addEventListener('pointerdown', (e) => {
      if (this.pointer !== -1) return;
      if ((e.target as HTMLElement).closest('.tbtn')) return;
      this.pointer = e.pointerId;
      zone.setPointerCapture(e.pointerId);
      const r = zone.getBoundingClientRect();
      this.ox = e.clientX - r.left;
      this.oy = e.clientY - r.top;
      this.active = true;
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
      this.pointer = -1;
      this.active = false;
      this.x = 0;
      this.y = 0;
      this.base.style.display = 'none';
      this.knob.style.transform = 'translate(-50%, -50%)';
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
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
    this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  }
}

export class TouchControls {
  readonly root: HTMLElement;
  private move: Stick;
  private aim: Stick;
  private pickupBtn: HTMLElement;
  private jumpBtn: HTMLElement;
  enabled = false;

  constructor(parent: HTMLElement, actions: TouchActions) {
    this.root = document.createElement('div');
    this.root.id = 'touch';
    const left = document.createElement('div');
    left.className = 'touch-zone left';
    const right = document.createElement('div');
    right.className = 'touch-zone right';
    this.root.append(left, right);
    parent.appendChild(this.root);
    this.move = new Stick(left, 'move');
    this.aim = new Stick(right, 'aim');

    const mk = (label: string, cls: string, fn: () => void): HTMLElement => {
      const b = document.createElement('button');
      b.className = `tbtn ${cls}`;
      b.textContent = label;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        fn();
      });
      right.appendChild(b);
      return b;
    };
    this.pickupBtn = mk('E', 'pickup', actions.pickup);
    mk('↻', 'reload', actions.reload);
    mk('⇄', 'swap', actions.swap);
    mk('●', 'grenade', actions.grenade);
    mk('✚', 'heal', actions.heal);
    mk('🗺', 'map', actions.map);
    this.jumpBtn = mk('SAUTER', 'jump', actions.jump);
    this.jumpBtn.style.display = 'none';
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.root.style.display = on ? 'block' : 'none';
  }

  setCanPickup(can: boolean): void {
    this.pickupBtn.classList.toggle('ready', can);
  }

  setCanJump(can: boolean): void {
    this.jumpBtn.style.display = can ? 'block' : 'none';
  }

  get moveVec(): { x: number; y: number } {
    return { x: this.move.x, y: this.move.y };
  }

  get aimState(): { x: number; y: number; active: boolean; mag: number } {
    return { x: this.aim.x, y: this.aim.y, active: this.aim.active, mag: Math.hypot(this.aim.x, this.aim.y) };
  }
}
