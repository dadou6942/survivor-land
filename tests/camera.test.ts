import { describe, expect, it } from 'vitest';
import { Camera } from '../src/render/camera';

describe('caméra', () => {
  it('garde le joueur exactement au centre, même en mouvement', () => {
    const cam = new Camera();
    cam.resize(844, 390);
    let x = 1000;
    for (let i = 0; i < 60; i++) {
      x += 5; // le joueur avance vite
      cam.follow(x, 800, 1 / 60);
      cam.update(1 / 60);
      expect(cam.worldToScreenX(x)).toBeCloseTo(844 / 2, 6);
      expect(cam.worldToScreenY(800)).toBeCloseTo(390 / 2, 6);
    }
  });

  it('le dessin du monde place le joueur au centre du canevas, quel que soit le zoom', () => {
    for (const [w, h, touch, dpr] of [[844, 390, true, 1.5], [1280, 720, false, 2], [667, 375, true, 1]] as const) {
      const cam = new Camera();
      cam.resize(w, h);
      cam.touch = touch;
      cam.update(0);
      expect(cam.zoom).not.toBe(1);
      cam.follow(1234, 567, 1 / 60);
      const [a, , , d, e, f] = cam.worldTransform(dpr);
      // joueur au centre exact du canevas (pixels réels)
      expect(a * 1234 + e).toBeCloseTo((w / 2) * dpr, 6);
      expect(d * 567 + f).toBeCloseTo((h / 2) * dpr, 6);
      // et cohérent avec la conversion écran ↔ monde utilisée pour viser à la souris
      expect((a * 1500 + e) / dpr).toBeCloseTo(cam.worldToScreenX(1500), 6);
      expect((d * 300 + f) / dpr).toBeCloseTo(cam.worldToScreenY(300), 6);
      expect(cam.screenToWorldX((a * 1500 + e) / dpr)).toBeCloseTo(1500, 6);
    }
  });

  it('en tactile, une tablette voit au moins autant de terrain qu’un téléphone', () => {
    const view = (w: number, h: number): [number, number] => {
      const cam = new Camera();
      cam.resize(w, h);
      cam.touch = true;
      cam.update(0);
      return [w / cam.zoom, h / cam.zoom];
    };
    const phone = view(852, 393);
    const se = view(667, 375);
    const ipad = view(1180, 820);
    // la tablette voyait 806 × 560 ; maintenant au moins 1100 de large, et plus de surface qu'un téléphone
    expect(ipad[0]).toBeGreaterThanOrEqual(1099);
    expect(ipad[1]).toBeGreaterThanOrEqual(phone[1] - 1);
    expect(ipad[0] * ipad[1]).toBeGreaterThan(phone[0] * phone[1]);
    // le petit iPhone voit au moins ~1100 unités de large
    expect(se[0]).toBeGreaterThanOrEqual(1099);
    // téléphone courant inchangé : ~560 unités de haut
    expect(phone[1]).toBeCloseTo(560, 0);
  });

  it('glisse en douceur vers un nouveau joueur observé, puis le centre', () => {
    const cam = new Camera();
    cam.follow(0, 0, 1 / 60);
    cam.follow(1000, 0, 1 / 60, true);
    expect(cam.x).toBeGreaterThan(0);
    expect(cam.x).toBeLessThan(200);
    for (let i = 0; i < 40; i++) cam.follow(1000, 0, 1 / 60);
    expect(cam.x).toBe(1000);
  });
});
