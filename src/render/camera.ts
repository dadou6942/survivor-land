import { clamp, damp } from '../util/math';

export class Camera {
  x = 0;
  y = 0;
  /** Zoom effectif (pixels écran par unité monde). */
  zoom = 1;
  /** Largeur / hauteur de la vue en pixels CSS. */
  w = 800;
  h = 600;
  private trauma = 0;
  shakeX = 0;
  shakeY = 0;
  private zoomFactor = 1;
  private targetZoomFactor = 1;
  /** Vue rapprochée sur les écrans tactiles (téléphones). */
  touch = false;
  /** Réglage de zoom du joueur. */
  userZoom = 1;
  /** Intensité des secousses (réduite par l'option « effets réduits »). */
  shakeMul = 1;

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
  }

  /**
   * Zoom de base selon la taille de l'écran : ~820 unités visibles sur le petit côté,
   * ~560 sur téléphone pour que les personnages restent lisibles sous le doigt.
   */
  private baseZoom(): number {
    const span = this.touch ? 560 : 820;
    return clamp(Math.min(this.w, this.h) / span, 0.5, 1.6) * this.userZoom;
  }

  setZoomFactor(f: number): void {
    this.targetZoomFactor = f;
  }

  snapTo(x: number, y: number): void {
    this.x = x;
    this.y = y;
  }

  follow(tx: number, ty: number, dt: number): void {
    this.x = damp(this.x, tx, 9, dt);
    this.y = damp(this.y, ty, 9, dt);
  }

  addTrauma(a: number): void {
    this.trauma = Math.min(1, this.trauma + a);
  }

  update(dt: number): void {
    this.zoomFactor = damp(this.zoomFactor, this.targetZoomFactor, 3, dt);
    this.zoom = this.baseZoom() * this.zoomFactor;
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    const s = this.trauma * this.trauma * this.shakeMul;
    this.shakeX = (Math.random() * 2 - 1) * 16 * s;
    this.shakeY = (Math.random() * 2 - 1) * 16 * s;
  }

  get left(): number { return this.x - this.w / 2 / this.zoom; }
  get right(): number { return this.x + this.w / 2 / this.zoom; }
  get top(): number { return this.y - this.h / 2 / this.zoom; }
  get bottom(): number { return this.y + this.h / 2 / this.zoom; }

  screenToWorldX(sx: number): number { return this.x + (sx - this.w / 2) / this.zoom; }
  screenToWorldY(sy: number): number { return this.y + (sy - this.h / 2) / this.zoom; }
  worldToScreenX(wx: number): number { return (wx - this.x) * this.zoom + this.w / 2; }
  worldToScreenY(wy: number): number { return (wy - this.y) * this.zoom + this.h / 2; }
}
