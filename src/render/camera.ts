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
  /** Transition vers une nouvelle cible (0 → 1), position de départ. */
  private blendT = 1;
  private bx = 0;
  private by = 0;

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
  }

  /**
   * Zoom de base selon la taille de l'écran : ~820 unités visibles sur le petit côté à l'ordinateur.
   * En tactile, ~560 unités en hauteur pour que les personnages restent lisibles sous le doigt,
   * mais jamais moins de ~1100 en largeur : une tablette voit au moins autant qu'un téléphone,
   * et un petit téléphone (iPhone SE) ne voit pas venir les ennemis trop tard.
   */
  private baseZoom(): number {
    const z = this.touch ? Math.min(this.h / 560, this.w / 1100) : Math.min(this.w, this.h) / 820;
    return clamp(z, 0.5, 1.6) * this.userZoom;
  }

  /** Zoom au sol (hors avion et chute), pour la résolution du décor. */
  get restZoom(): number {
    return this.baseZoom();
  }

  setZoomFactor(f: number): void {
    this.targetZoomFactor = f;
  }

  /**
   * Le joueur suivi reste exactement au centre de l'écran (pas d'anticipation ni de retard).
   * Seul un changement de cible (spectateur) déclenche une courte transition.
   */
  follow(tx: number, ty: number, dt: number, newTarget = false): void {
    if (newTarget) {
      this.blendT = 0;
      this.bx = this.x;
      this.by = this.y;
    }
    if (this.blendT < 1) {
      this.blendT = Math.min(1, this.blendT + dt / 0.6);
      const e = 1 - (1 - this.blendT) ** 3;
      this.x = this.bx + (tx - this.bx) * e;
      this.y = this.by + (ty - this.by) * e;
      return;
    }
    this.x = tx;
    this.y = ty;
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

  /**
   * Matrice canvas (a, b, c, d, e, f) du monde vers les pixels réels du canevas :
   * le point suivi (cam.x, cam.y) tombe au centre exact, quel que soit le zoom.
   */
  worldTransform(dpr: number): [number, number, number, number, number, number] {
    const z = this.zoom * dpr;
    return [z, 0, 0, z, (this.w / 2) * dpr - (this.x + this.shakeX) * z, (this.h / 2) * dpr - (this.y + this.shakeY) * z];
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
