import { describe, expect, it } from 'vitest';
import { GameMap } from '../src/game/map';
import { CFG } from '../src/game/config';

describe('génération de carte', () => {
  const map = new GameMap(1234);

  it('est déterministe pour une même graine', () => {
    const other = new GameMap(1234);
    expect(other.buildings.length).toBe(map.buildings.length);
    expect(other.obstacles.length).toBe(map.obstacles.length);
    expect(other.lakes).toEqual(map.lakes);
    expect(other.buildings[0]).toEqual(map.buildings[0]);
  });

  it('varie selon la graine', () => {
    const other = new GameMap(999);
    expect(other.lakes).not.toEqual(map.lakes);
  });

  it('contient un nombre raisonnable de bâtiments, d\'arbres et de butin', () => {
    expect(map.buildings.length).toBeGreaterThanOrEqual(20);
    expect(map.obstacles.filter((o) => o.kind === 'tree').length).toBeGreaterThan(150);
    expect(map.lootPoints.length).toBeGreaterThan(80);
    expect(map.towns.length).toBe(5);
  });

  it('place tous les bâtiments dans la carte, hors de l\'eau, sans chevauchement', () => {
    for (const b of map.buildings) {
      expect(b.x).toBeGreaterThan(0);
      expect(b.y).toBeGreaterThan(0);
      expect(b.x + b.w).toBeLessThan(CFG.WORLD_SIZE);
      expect(b.y + b.h).toBeLessThan(CFG.WORLD_SIZE);
      expect(map.isWater(b.x + b.w / 2, b.y + b.h / 2)).toBe(false);
    }
    for (let i = 0; i < map.buildings.length; i++) {
      for (let j = i + 1; j < map.buildings.length; j++) {
        const a = map.buildings[i];
        const b = map.buildings[j];
        const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        expect(overlap).toBe(false);
      }
    }
  });

  it('chaque bâtiment a au moins une porte praticable (non bloquée par un mur)', () => {
    for (const b of map.buildings) {
      expect(b.doors.length).toBeGreaterThanOrEqual(1);
      for (const d of b.doors) {
        const out = { x: 0, y: 0 };
        // un joueur placé au centre de la porte ne doit pas être repoussé
        map.resolveCircle(d.x, d.y, CFG.PLAYER_RADIUS, out);
        expect(Math.hypot(out.x - d.x, out.y - d.y)).toBeLessThan(1);
      }
    }
  });

  it('les murs bloquent le passage et les lancers de rayon', () => {
    const b = map.buildings[0];
    const out = { x: 0, y: 0 };
    // un point dans un mur est repoussé
    const wall = map.obstacles.find((o) => o.kind === 'wall' && o.buildingId === b.id)!;
    map.resolveCircle(wall.x + wall.w / 2, wall.y + wall.h / 2, CFG.PLAYER_RADIUS, out);
    expect(Math.hypot(out.x - (wall.x + wall.w / 2), out.y - (wall.y + wall.h / 2))).toBeGreaterThan(5);
    // un rayon traversant tout le bâtiment touche un mur ou une porte
    const mid = b.y + b.h / 2;
    const hit = map.raycast(b.x - 100, mid, b.x + b.w + 100, mid);
    // il peut passer exactement par deux portes (est/ouest) ; sinon il touche
    if (b.doors.every((d) => d.side === 'n' || d.side === 's')) expect(hit).not.toBeNull();
  });

  it('la zone d\'apparition de butin est sur la terre ferme', () => {
    for (const p of map.lootPoints) {
      expect(map.isWater(p.x, p.y)).toBe(false);
    }
  });
});
