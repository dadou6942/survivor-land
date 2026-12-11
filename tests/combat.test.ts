import { describe, expect, it } from 'vitest';
import { arm, duel, run } from './helpers';
import { CFG } from '../src/game/config';
import { WEAPONS, RARITY_DMG } from '../src/game/items';
import { createPlayer } from '../src/game/player';
import { World } from '../src/game/world';

describe('tir', () => {
  it("un tir touche l'adversaire, consomme une balle et inflige les dégâts de l'arme", () => {
    const { w, a, b } = duel();
    arm(a, 'pistol');
    a.input.fire = true;
    run(w, 0.05);
    a.input.fire = false;
    run(w, 0.6);
    expect(a.slots[0]!.mag).toBe(WEAPONS.pistol.mag - 1);
    expect(b.hp).toBeCloseTo(100 - WEAPONS.pistol.dmg, 0);
    expect(a.damageDealt).toBeGreaterThan(0);
  });

  it('la rareté augmente les dégâts', () => {
    const { w, a, b } = duel();
    arm(a, 'pistol', 4);
    a.input.fire = true;
    run(w, 0.05);
    a.input.fire = false;
    run(w, 0.6);
    expect(b.hp).toBeCloseTo(100 - WEAPONS.pistol.dmg * RARITY_DMG[4], 0);
  });

  it("le bouclier absorbe d'abord et l'armure réduit les dégâts", () => {
    const { w, a, b } = duel();
    arm(a, 'pistol');
    b.shield = 100;
    a.input.fire = true;
    run(w, 0.05);
    a.input.fire = false;
    run(w, 0.6);
    expect(b.hp).toBe(100);
    expect(b.shield).toBeLessThan(100);

    const d2 = duel();
    arm(d2.a, 'pistol');
    d2.b.armor = 3;
    d2.a.input.fire = true;
    run(d2.w, 0.05);
    d2.a.input.fire = false;
    run(d2.w, 0.6);
    expect(100 - d2.b.hp).toBeLessThan(WEAPONS.pistol.dmg);
  });

  it('une arme semi-automatique ne tire pas en continu gâchette maintenue', () => {
    const { w, a } = duel();
    arm(a, 'pistol');
    a.input.fire = true;
    run(w, 1);
    expect(a.slots[0]!.mag).toBe(WEAPONS.pistol.mag - 1);
  });

  it('une arme automatique tire en continu', () => {
    const { w, a } = duel();
    arm(a, 'smg');
    a.input.fire = true;
    run(w, 1);
    expect(a.slots[0]!.mag).toBeLessThan(WEAPONS.smg.mag - 8);
  });

  it('le fusil à pompe tire plusieurs projectiles', () => {
    const { w, a } = duel(150);
    arm(a, 'shotgun');
    a.input.fire = true;
    run(w, 0.02);
    expect(w.bullets.length).toBe(WEAPONS.shotgun.pellets);
    expect(a.slots[0]!.mag).toBe(WEAPONS.shotgun.mag - 1);
  });

  it('un mur arrête les balles', () => {
    const { w, a, b } = duel(300);
    // un mur de bâtiment entre les deux joueurs
    const bld = w.map.buildings[0];
    const wall = w.map.obstacles.find((o) => o.kind === 'wall' && o.buildingId === bld.id && o.w > 60)!;
    a.x = wall.x + wall.w / 2;
    a.y = wall.y - 60;
    b.x = a.x;
    b.y = wall.y + wall.h + 60;
    a.input.aim = Math.PI / 2;
    arm(a, 'ar');
    a.input.fire = true;
    run(w, 0.8);
    expect(b.hp).toBe(100);
  });

  it('le rechargement remplit le chargeur depuis la réserve', () => {
    const { w, a } = duel();
    arm(a, 'ar', 0, 50);
    a.slots[0]!.mag = 5;
    a.input.reload = true;
    run(w, WEAPONS.ar.reload + 0.2);
    expect(a.slots[0]!.mag).toBe(WEAPONS.ar.mag);
    expect(a.ammo.medium).toBe(50 - (WEAPONS.ar.mag - 5));
  });

  it("ne tire plus sans munitions et recharge d'elle-même", () => {
    const { w, a } = duel();
    arm(a, 'smg', 0, 40);
    a.slots[0]!.mag = 1;
    a.input.fire = true;
    run(w, 0.3);
    expect(a.slots[0]!.mag).toBe(0);
    expect(a.reloadT).toBeGreaterThan(0);
  });

  it('la mêlée touche dans la portée et pas au-delà', () => {
    const near = duel(40);
    near.a.slots[0] = { kind: 'bat', rarity: 0, mag: 0 };
    near.a.input.fire = true;
    run(near.w, 0.1);
    expect(near.b.hp).toBeLessThan(100);
    const far = duel(250);
    far.a.slots[0] = { kind: 'bat', rarity: 0, mag: 0 };
    far.a.input.fire = true;
    run(far.w, 0.3);
    expect(far.b.hp).toBe(100);
  });
});

describe('élimination', () => {
  it('crédite le tueur, dépose le butin et attribue le classement', () => {
    const { w, a, b } = duel();
    arm(b, 'smg');
    b.items.bandage = 2;
    b.hp = 5;
    arm(a, 'pistol');
    const before = w.loot.length;
    a.input.fire = true;
    run(w, 0.05);
    a.input.fire = false;
    run(w, 0.6);
    expect(b.state).toBe('dead');
    expect(a.kills).toBe(1);
    expect(b.placement).toBe(2);
    expect(w.loot.length).toBeGreaterThan(before);
    expect(w.over).toBe(true);
    expect(w.winner).toBe(a);
    expect(a.placement).toBe(1);
  });
});

describe('explosifs et pièges', () => {
  it("la grenade blesse dans son rayon et pas en dehors", () => {
    const { w, a, b } = duel(120);
    a.items.grenade = 1;
    a.input.aimDist = 120;
    a.input.use = 'grenade';
    run(w, CFG.GRENADE_FUSE + 0.8);
    expect(b.hp).toBeLessThan(100);
    const far = duel(500);
    far.a.items.grenade = 1;
    far.a.input.aimDist = 200;
    far.a.input.use = 'grenade';
    run(far.w, CFG.GRENADE_FUSE + 0.8);
    expect(far.b.hp).toBe(100);
  });

  it("le piège immobilise et blesse l'ennemi mais pas son poseur", () => {
    const { w, a, b } = duel(200);
    a.items.trap = 1;
    a.input.use = 'trap';
    run(w, 0.05);
    expect(w.traps.length).toBe(1);
    const t = w.traps[0];
    run(w, CFG.TRAP_ARM_TIME + 0.2);
    expect(a.rootT).toBe(0);
    b.x = t.x;
    b.y = t.y;
    run(w, 0.1);
    expect(b.rootT).toBeGreaterThan(0);
    expect(b.hp).toBeLessThan(100);
    expect(w.traps.length).toBe(0);
  });
});

describe('décor destructible', () => {
  it('une caisse détruite laisse du butin', () => {
    const { w } = duel();
    const crate = w.map.obstacles.find((o) => o.kind === 'crate')!;
    const before = w.loot.length;
    w.damageObstacle(crate, 1000, crate.x, crate.y);
    expect(crate.alive).toBe(false);
    expect(w.loot.length).toBeGreaterThan(before);
  });

  it("les murs et les rochers sont indestructibles", () => {
    const { w } = duel();
    const wall = w.map.obstacles.find((o) => o.kind === 'wall')!;
    w.damageObstacle(wall, 1e6, wall.x, wall.y);
    expect(wall.alive).toBe(true);
  });
});

describe('soins et ramassage', () => {
  it('un bandage soigne après son temps de préparation', () => {
    const { w, a } = duel();
    a.hp = 40;
    a.items.bandage = 1;
    a.input.use = 'bandage';
    run(w, 0.5);
    expect(a.using).not.toBeNull();
    run(w, 2);
    expect(a.hp).toBe(55);
    expect(a.items.bandage).toBe(0);
  });

  it('ne gaspille pas un soin quand la vie est pleine', () => {
    const { w, a } = duel();
    a.items.medkit = 1;
    a.input.use = 'medkit';
    run(w, 0.2);
    expect(a.using).toBeNull();
  });

  it('ramasse une arme dans un emplacement libre, puis remplace et dépose', () => {
    const { w, a } = duel();
    w.addLoot(a.x, a.y, { type: 'weapon', weapon: { kind: 'ar', rarity: 2, mag: 30 } });
    a.input.pickup = true;
    run(w, 0.05);
    expect(a.slots[0]?.kind).toBe('ar');
    a.slots[1] = { kind: 'pistol', rarity: 0, mag: 12 };
    a.slots[2] = { kind: 'smg', rarity: 0, mag: 30 };
    a.sel = 1;
    w.addLoot(a.x, a.y, { type: 'weapon', weapon: { kind: 'sniper', rarity: 1, mag: 5 } });
    a.input.pickup = true;
    run(w, 0.05);
    expect(a.slots[1]?.kind).toBe('sniper');
    expect(w.loot.some((l) => l.item.type === 'weapon' && l.item.weapon.kind === 'pistol')).toBe(true);
  });

  it("les munitions sont plafonnées et le surplus reste au sol", () => {
    const { w, a } = duel();
    a.ammo.light = 170;
    w.addLoot(a.x, a.y, { type: 'ammo', ammo: 'light', amount: 30 });
    a.input.pickup = true;
    run(w, 0.05);
    expect(a.ammo.light).toBe(180);
    expect(w.loot.length).toBe(1);
  });

  it('soins, boucliers et grenades se ramassent en marchant dessus ; armes et gilets demandent E', () => {
    const { w, a } = duel();
    a.items.bandage = 9;
    w.addLoot(a.x + 10, a.y, { type: 'consumable', kind: 'bandage', count: 3 });
    w.addLoot(a.x, a.y + 10, { type: 'consumable', kind: 'shieldS', count: 2 });
    w.addLoot(a.x - 10, a.y, { type: 'consumable', kind: 'grenade', count: 1 });
    w.addLoot(a.x, a.y - 10, { type: 'weapon', weapon: { kind: 'ar', rarity: 2, mag: 30 } });
    w.addLoot(a.x + 5, a.y + 5, { type: 'armor', level: 2 });
    run(w, 0.05);
    // plafonné : un seul bandage pris, le reste attend au sol
    expect(a.items.bandage).toBe(10);
    expect(a.items.shieldS).toBe(2);
    expect(a.items.grenade).toBe(1);
    expect(a.slots[0]).toBeNull();
    expect(a.armor).toBe(0);
    const left = w.loot.map((l) => l.item.type).sort();
    expect(left).toEqual(['armor', 'consumable', 'weapon']);
  });

  it('un objet un peu plus loin reste au sol tant qu’on ne marche pas dessus', () => {
    const { w, a } = duel();
    w.addLoot(a.x + 50, a.y, { type: 'consumable', kind: 'medkit', count: 1 });
    run(w, 0.05);
    expect(a.items.medkit).toBe(0);
    expect(w.loot.length).toBe(1);
  });
});

describe('avion et parachute', () => {
  it("les joueurs sautent, planent puis atterrissent", () => {
    const w = new World({ seed: 21, playerCount: 4, withHuman: true });
    const h = w.human!;
    expect(h.state).toBe('plane');
    // attend que l'avion soit au-dessus de l'île
    let guard = 0;
    while (!w.canJump() && guard++ < 2000) w.update(1 / 30);
    h.input.jump = true;
    w.update(1 / 30);
    expect(h.state).toBe('falling');
    run(w, CFG.FALL_TIME + 0.3);
    expect(h.state).toBe('alive');
    expect(h.x).toBeGreaterThan(0);
    expect(h.x).toBeLessThan(w.map.size);
  });

  it("l'avion éjecte tout le monde en fin de trajet", () => {
    const w = new World({ seed: 5, playerCount: 6, withHuman: false });
    w.brains = [];
    run(w, 40, 1 / 20);
    expect(w.players.every((p) => p.state === 'alive')).toBe(true);
  });
});

describe('joueur', () => {
  it('createPlayer initialise un joueur sain', () => {
    const p = createPlayer(1, 'Test', false, '#fff', '#000');
    expect(p.hp).toBe(100);
    expect(p.slots).toEqual([null, null, null]);
  });
});
