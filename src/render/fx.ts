/** Système de particules léger (monde 2D). */
export type ParticleKind = 'spark' | 'blob' | 'smoke' | 'debris' | 'ring' | 'flash' | 'casing' | 'text' | 'leaf' | 'slash';

export interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  rot: number;
  vrot: number;
  drag: number;
  grow: number;
  arc?: number;
  text?: string;
}

export class Fx {
  list: Particle[] = [];
  /** Nombre maximal de particules (réduit en qualité basse). */
  max = 1400;

  add(p: Partial<Particle> & { kind: ParticleKind; x: number; y: number }): void {
    if (this.list.length >= this.max) {
      // remplace la plus ancienne (évite le décalage coûteux d'un shift())
      this.list[0] = this.list[this.list.length - 1];
      this.list.pop();
    }
    this.list.push({
      vx: 0, vy: 0, life: 0.5, max: 0.5, size: 3, color: '#fff', rot: 0, vrot: 0, drag: 0, grow: 0,
      ...p,
    });
  }

  update(dt: number): void {
    const l = this.list;
    for (let i = l.length - 1; i >= 0; i--) {
      const p = l[i];
      p.life -= dt;
      if (p.life <= 0) {
        l[i] = l[l.length - 1];
        l.pop();
        continue;
      }
      const k = Math.exp(-p.drag * dt);
      p.vx *= k;
      p.vy *= k;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      p.size += p.grow * dt;
    }
  }

  // ───────── Générateurs ─────────

  burst(x: number, y: number, n: number, opts: { kind: ParticleKind; color: string | string[]; speed: number; life: number; size: number; angle?: number; arc?: number; drag?: number; grow?: number }): void {
    for (let i = 0; i < n; i++) {
      const a = (opts.angle ?? 0) + (Math.random() - 0.5) * (opts.arc ?? Math.PI * 2);
      const s = opts.speed * (0.35 + Math.random() * 0.65);
      const life = opts.life * (0.6 + Math.random() * 0.4);
      const color = Array.isArray(opts.color) ? opts.color[Math.floor(Math.random() * opts.color.length)] : opts.color;
      this.add({
        kind: opts.kind, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life,
        size: opts.size * (0.6 + Math.random() * 0.8), color, rot: Math.random() * 6.28, vrot: (Math.random() - 0.5) * 14,
        drag: opts.drag ?? 3, grow: opts.grow ?? 0,
      });
    }
  }

  blood(x: number, y: number, angle: number, n = 6): void {
    this.burst(x, y, n, { kind: 'blob', color: ['#e74c3c', '#c0392b', '#ff6b5b'], speed: 190, life: 0.45, size: 3.2, angle, arc: 2.4, drag: 5 });
  }

  sparks(x: number, y: number, angle: number, color = '#ffe9a0', n = 6): void {
    this.burst(x, y, n, { kind: 'spark', color, speed: 260, life: 0.22, size: 7, angle: angle + Math.PI, arc: 2.2, drag: 4 });
  }

  debris(x: number, y: number, colors: string[], n = 10, speed = 220): void {
    this.burst(x, y, n, { kind: 'debris', color: colors, speed, life: 0.7, size: 5, drag: 4 });
  }

  leaves(x: number, y: number, n = 12): void {
    this.burst(x, y, n, { kind: 'leaf', color: ['#4cae4f', '#2f8f46', '#7fd36b'], speed: 170, life: 1.0, size: 5, drag: 2.2 });
  }

  smoke(x: number, y: number, n = 3, size = 8, color = 'rgba(210,210,210,0.55)'): void {
    this.burst(x, y, n, { kind: 'smoke', color, speed: 40, life: 0.7, size, drag: 2, grow: 26 });
  }

  ring(x: number, y: number, size: number, color: string, life = 0.4, grow = 400): void {
    this.add({ kind: 'ring', x, y, life, max: life, size, color, grow });
  }

  flash(x: number, y: number, size: number, color = '#fff2b0', life = 0.18): void {
    this.add({ kind: 'flash', x, y, life, max: life, size, color, grow: size * 3 });
  }

  casing(x: number, y: number, angle: number): void {
    const a = angle + Math.PI / 2 + (Math.random() - 0.5) * 0.8;
    const s = 90 + Math.random() * 80;
    this.add({
      kind: 'casing', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.8, max: 0.8,
      size: 2.6, color: '#e6b84a', rot: Math.random() * 6, vrot: 18, drag: 4,
    });
  }

  text(x: number, y: number, text: string, color: string, size = 15): void {
    this.add({ kind: 'text', x: x + (Math.random() - 0.5) * 16, y, vy: -60, life: 0.85, max: 0.85, size, color, text, drag: 1.6 });
  }

  /** Arc de frappe en mêlée : `rot` = direction, `size` = portée, `arc` = demi-ouverture (rad). */
  slash(x: number, y: number, angle: number, reach: number, half: number): void {
    this.add({ kind: 'slash', x, y, rot: angle, size: reach, arc: half, life: 0.16, max: 0.16, color: '#ffffff' });
  }

  explosion(x: number, y: number, radius: number): void {
    this.flash(x, y, radius * 0.9, '#fff2b0', 0.2);
    this.ring(x, y, 20, 'rgba(255,200,90,0.9)', 0.4, radius * 4.2);
    this.ring(x, y, 10, 'rgba(255,255,255,0.7)', 0.28, radius * 3);
    this.burst(x, y, 22, { kind: 'spark', color: ['#ffd36b', '#ff9b3d', '#fff'], speed: 520, life: 0.45, size: 9, drag: 3 });
    this.burst(x, y, 14, { kind: 'smoke', color: 'rgba(70,70,70,0.6)', speed: 120, life: 1.1, size: 16, drag: 2.2, grow: 50 });
    this.burst(x, y, 12, { kind: 'debris', color: ['#6b5a45', '#3b3b3b', '#8a7358'], speed: 380, life: 0.8, size: 5, drag: 3 });
  }
}
