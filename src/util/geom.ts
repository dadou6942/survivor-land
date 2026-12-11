import { clamp } from './math';

/** Intersection segment / cercle. Retourne t dans [0,1] (premier contact) ou -1. */
export function segCircleT(
  x1: number, y1: number, x2: number, y2: number,
  cx: number, cy: number, r: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const fx = x1 - cx;
  const fy = y1 - cy;
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0; // le segment démarre dans le cercle
  const a = dx * dx + dy * dy;
  if (a === 0) return -1;
  const b = 2 * (fx * dx + fy * dy);
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : -1;
}

/** Intersection segment / rectangle (méthode des slabs). Retourne t dans [0,1] ou -1. */
export function segRectT(
  x1: number, y1: number, x2: number, y2: number,
  rx: number, ry: number, rw: number, rh: number,
): number {
  let tmin = 0;
  let tmax = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (Math.abs(dx) < 1e-9) {
    if (x1 < rx || x1 > rx + rw) return -1;
  } else {
    let t1 = (rx - x1) / dx;
    let t2 = (rx + rw - x1) / dx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return -1;
  }
  if (Math.abs(dy) < 1e-9) {
    if (y1 < ry || y1 > ry + rh) return -1;
  } else {
    let t1 = (ry - y1) / dy;
    let t2 = (ry + rh - y1) / dy;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return -1;
  }
  return tmin;
}

export interface Vec2Out {
  x: number;
  y: number;
}

/**
 * Repousse un cercle hors d'un rectangle. Modifie `out` et retourne true s'il y avait chevauchement.
 */
export function pushCircleOutOfRect(
  cx: number, cy: number, r: number,
  rx: number, ry: number, rw: number, rh: number,
  out: Vec2Out,
): boolean {
  const nx = clamp(cx, rx, rx + rw);
  const ny = clamp(cy, ry, ry + rh);
  const dx = cx - nx;
  const dy = cy - ny;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return false;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    const k = (r - d) / d;
    out.x = cx + dx * k;
    out.y = cy + dy * k;
    return true;
  }
  // centre à l'intérieur du rectangle : sortir par la face la plus proche
  const left = cx - rx;
  const right = rx + rw - cx;
  const top = cy - ry;
  const bottom = ry + rh - cy;
  const m = Math.min(left, right, top, bottom);
  out.x = cx;
  out.y = cy;
  if (m === left) out.x = rx - r;
  else if (m === right) out.x = rx + rw + r;
  else if (m === top) out.y = ry - r;
  else out.y = ry + rh + r;
  return true;
}

/** Distance entre un point et un rectangle (0 si dedans). */
export function distPointRect(px: number, py: number, rx: number, ry: number, rw: number, rh: number): number {
  const dx = Math.max(rx - px, 0, px - (rx + rw));
  const dy = Math.max(ry - py, 0, py - (ry + rh));
  return Math.hypot(dx, dy);
}
