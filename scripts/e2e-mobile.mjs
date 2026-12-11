// Test de bout en bout de l'interface (téléphone en paysage, portrait, ordinateur).
// Lance `vite preview` sur le build, pilote Chromium avec Playwright et vérifie
// que chaque commande tactile est réellement touchable (rien ne la recouvre).
// Usage : npm run build && npm run e2e
import { chromium } from 'playwright';
import { preview } from 'vite';

const PORT = 4179;
const failures = [];
const log = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) failures.push(msg);
};

const server = await preview({ preview: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'silent' });
const url = `http://127.0.0.1:${PORT}/`;
const browser = await chromium.launch();

/** Vrai si le centre de l'élément reçoit bien le toucher (aucun calque par-dessus). */
async function touchable(page, sel) {
  return page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return 'absent';
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return 'invisible';
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!hit) return 'hors écran';
    if (el === hit || el.contains(hit)) return true;
    return `recouvert par ${hit.id ? `#${hit.id}` : hit.className || hit.tagName}`;
  }, sel);
}

async function expectTouchable(page, sel, label) {
  const r = await touchable(page, sel);
  log(r === true, `${label} touchable${r === true ? '' : ` (${r})`}`);
}

async function visible(page, sel) {
  return page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return false;
    const st = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0;
  }, sel);
}

async function waitFor(page, fn, arg, timeout = 30000) {
  try {
    await page.waitForFunction(fn, arg, { timeout, polling: 100 });
    return true;
  } catch {
    return false;
  }
}

function watchErrors(page, tag) {
  page.on('pageerror', (e) => log(false, `[${tag}] erreur JS : ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') log(false, `[${tag}] console.error : ${m.text()}`);
  });
}

try {
  // ───────────── Téléphone en paysage ─────────────
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  watchErrors(page, 'mobile');
  await page.goto(url);
  await page.waitForSelector('#m-play');
  log(!(await visible(page, '#rotate')), 'paysage : pas d’invite de rotation');
  log(/^Version \d{4}-\d{2}-\d{2} · \w+/.test(await page.textContent('.version')), 'numéro de version affiché dans le menu');
  await expectTouchable(page, '#m-play', 'Bouton JOUER');
  await expectTouchable(page, '#m-options', 'Bouton Options du menu');
  await page.tap('#m-options');
  log(await visible(page, '.modal .options'), 'fenêtre Options ouverte');
  await page.tap('.modal .panel > .btn');
  log(!(await visible(page, '.modal')), 'fenêtre Options fermée');

  // Garde-robe : accessoires de base libres, les autres verrouillés au départ
  await expectTouchable(page, '#m-wardrobe', 'Bouton Garde-robe');
  await page.tap('#m-wardrobe');
  log(await visible(page, '.modal .wardrobe'), 'garde-robe ouverte');
  const locked = await page.$$eval('#w-hat .chip.locked', (l) => l.length);
  log(locked >= 4, `chapeaux à débloquer verrouillés (${locked})`);
  await page.tap('#w-hat .chip.locked', { force: true });
  log(await page.$eval('#w-hat .chip.on', (e) => e.dataset.id) === 'none', 'un chapeau verrouillé ne se sélectionne pas');
  log((await page.textContent('#w-count')).includes('pour le débloquer'), 'toucher un chapeau verrouillé explique comment l’obtenir');
  await expectTouchable(page, '#w-hat .chip[data-id="cap"]', 'Chapeau Casquette');
  await page.tap('#w-hat .chip[data-id="cap"]');
  await page.tap('#w-outfit .chip[data-id="stripes"]');
  const prof = await page.evaluate(() => JSON.parse(localStorage.getItem('survivor-land:profile') || '{}'));
  log(prof.hat === 'cap' && prof.outfit === 'stripes', 'accessoires enregistrés dans le profil');
  await expectTouchable(page, '.modal .panel > .btn', 'Fermer la garde-robe');
  await page.tap('.modal .panel > .btn');
  log(!(await visible(page, '.modal')), 'garde-robe fermée');

  await page.tap('#m-play');
  log(await waitFor(page, () => getComputedStyle(document.querySelector('#touch')).display === 'block'), 'contrôles tactiles affichés');
  log(await visible(page, '#h-tuto'), 'tutoriel affiché au premier lancement');

  for (const [sel, label] of [
    ['#h-pausebtn', 'Bouton pause'],
    ['#h-minimap-wrap', 'Mini-carte'],
    ['.slot[data-i="0"]', 'Emplacement d’arme 1'],
    ['.slot[data-i="2"]', 'Emplacement d’arme 3'],
    ['.item[data-k="bandage"]', 'Bandage'],
    ['.item[data-k="shieldL"]', 'Grand bouclier'],
  ]) await expectTouchable(page, sel, label);

  const sizes = await page.evaluate(() =>
    [...document.querySelectorAll('.slot, .item, .tbtn, #h-pausebtn, #h-minimap-wrap')]
      .filter((e) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).display !== 'none')
      .map((e) => ({ c: e.className || e.id, w: e.getBoundingClientRect().width, h: e.getBoundingClientRect().height }))
      .filter((s) => s.w < 44 || s.h < 44),
  );
  log(sizes.length === 0, `cibles tactiles ≥ 44 px${sizes.length ? ` (${JSON.stringify(sizes)})` : ''}`);

  // Saut dès que possible, puis attente de l'atterrissage
  log(await waitFor(page, () => window.__game.world.canJump(), null, 20000), 'l’avion survole l’île');
  await expectTouchable(page, '.tbtn.jump', 'Bouton SAUTER');
  await page.tap('.tbtn.jump');
  log(await waitFor(page, () => window.__game.world.human.state === 'alive', null, 10000), 'atterrissage');

  // Caméra : le joueur reste au centre, même en se déplaçant et en visant
  const x0 = await page.evaluate(() => window.__game.world.human.x);
  await page.evaluate(() => {
    const fire = (sel, type, id, x, y) => {
      const el = document.querySelector(sel);
      el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: id === 11 }));
    };
    fire('.touch-zone.left', 'pointerdown', 11, 150, 260);
    fire('.touch-zone.left', 'pointermove', 11, 200, 260);
    fire('.touch-zone.right', 'pointerdown', 12, 640, 200);
    fire('.touch-zone.right', 'pointermove', 12, 640, 175);
  });
  await page.waitForTimeout(700);
  const cam = await page.evaluate(() => {
    const g = window.__game;
    const h = g.world.human;
    const c = g.renderer.cam;
    // position réelle du joueur dans le dessin (matrice utilisée par le rendu)
    const dpr = g.renderer.dpr;
    const [a, , , d, e, f] = c.worldTransform(dpr);
    return { x: h.x, dx: Math.abs((a * h.x + e) / dpr - c.w / 2), dy: Math.abs((d * h.y + f) / dpr - c.h / 2), aiming: g.input.touch.aimState.active };
  });
  log(cam.x > x0 && cam.aiming, 'joysticks : déplacement et visée actifs');
  log(cam.dx < 1 && cam.dy < 1, `caméra centrée sur le joueur (écart ${cam.dx.toFixed(1)} × ${cam.dy.toFixed(1)} px)`);
  const sharp = await page.evaluate(() => ({ res: window.__game.renderer.ground.resolution, tiles: window.__game.renderer.ground.tileCount, dpr: window.__game.renderer.dpr }));
  log(sharp.res >= 1.25 && sharp.tiles > 0 && sharp.dpr === 2, `sol et canevas en haute définition (${JSON.stringify(sharp)})`);
  await page.evaluate(() => {
    for (const [sel, id] of [['.touch-zone.left', 11], ['.touch-zone.right', 12]]) {
      document.querySelector(sel).dispatchEvent(new PointerEvent('pointerup', { pointerId: id, pointerType: 'touch', bubbles: true }));
    }
  });

  // Changer d'arme et utiliser un soin en touchant la barre d'objets
  await page.evaluate(() => {
    const h = window.__game.world.human;
    h.slots[1] = { kind: 'pistol', rarity: 2, mag: 12 };
    h.items.bandage = 2;
    h.hp = 50;
  });
  await page.tap('.slot[data-i="1"]');
  log(await waitFor(page, () => window.__game.world.human.sel === 1, null, 2000), 'toucher un emplacement change d’arme');

  // Tir rapide : un toucher bref du pouce droit tire une fois
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const z = document.querySelector('.touch-zone.right');
    const ev = (type) => new PointerEvent(type, { pointerId: 13, pointerType: 'touch', clientX: 640, clientY: 200, bubbles: true, cancelable: true });
    z.dispatchEvent(ev('pointerdown'));
    setTimeout(() => z.dispatchEvent(ev('pointerup')), 60);
  });
  log(await waitFor(page, () => window.__game.world.human.slots[1].mag === 11, null, 2000), 'toucher bref : tir rapide');
  await page.tap('.item[data-k="bandage"]');
  log(await waitFor(page, () => window.__game.world.human.using?.kind === 'bandage', null, 2000), 'toucher un soin l’utilise');

  // Grande carte : ouverture par la mini-carte, fermeture d'un toucher
  await page.tap('#h-minimap-wrap');
  log(await visible(page, '#h-bigmap'), 'grande carte ouverte');
  log(await waitFor(page, () => getComputedStyle(document.querySelector('#touch')).display === 'none', null, 1000), 'contrôles masqués sous la carte');
  await page.tap('#h-bigmap');
  log(!(await visible(page, '#h-bigmap')), 'grande carte refermée d’un toucher');

  // Pause
  await page.tap('#h-pausebtn');
  log(await visible(page, '#h-pause'), 'menu pause ouvert');
  log(await waitFor(page, () => getComputedStyle(document.querySelector('#touch')).display === 'none', null, 1000), 'contrôles masqués en pause');
  await expectTouchable(page, '#h-pause [data-act=resume]', 'Reprendre');
  await expectTouchable(page, '#h-pause [data-act=options]', 'Options en jeu');
  await page.tap('#h-pause [data-act=options]');
  log(await visible(page, '#h-options .seg'), 'options accessibles en pause');
  await page.tap('#h-pause [data-act=back]');
  await page.tap('#h-pause [data-act=resume]');
  log(await waitFor(page, () => !window.__game.isPaused, null, 2000), 'reprise de la partie');

  // Pause automatique quand l'application passe en arrière-plan
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  log(await waitFor(page, () => window.__game.isPaused, null, 2000), 'pause automatique en quittant l’application');
  await page.tap('#h-pause [data-act=resume]');

  // Mort → écran de fin entièrement utilisable
  await page.evaluate(() => {
    const w = window.__game.world;
    w.killPlayer(w.human, null, 'Test');
  });
  log(await waitFor(page, () => getComputedStyle(document.querySelector('#h-end')).display !== 'none', null, 5000), 'écran de fin affiché');
  log(await waitFor(page, () => getComputedStyle(document.querySelector('#touch')).display === 'none', null, 1000), 'contrôles masqués à la mort');
  await expectTouchable(page, '#h-end [data-act=again]', 'Rejouer');
  await expectTouchable(page, '#h-end [data-act=spectate]', 'Regarder la fin');
  await expectTouchable(page, '#h-end [data-act=menu]', 'Menu');
  await page.tap('#h-end [data-act=spectate]');
  await expectTouchable(page, '#h-spectate', 'Changer de joueur observé');
  const before = await page.evaluate(() => window.__game.renderer.viewer?.id);
  await page.tap('#h-spectate');
  await page.waitForTimeout(150);
  const after = await page.evaluate(() => window.__game.renderer.viewer?.id);
  log(before !== after, 'le toucher change de joueur observé');
  await page.tap('#h-pausebtn');
  await page.tap('#h-pause [data-act=quit]');
  log(await visible(page, '#m-play'), 'retour au menu');

  // Statistiques enregistrées
  log(await page.evaluate(() => JSON.parse(localStorage.getItem('survivor-land:stats') || '{}').games === 1), 'partie enregistrée dans les statistiques');

  // ───────────── Portrait ─────────────
  await page.tap('#m-play');
  await page.waitForTimeout(300);
  log(await page.evaluate(() => !!document.fullscreenElement), 'plein écran automatique sur mobile');
  await page.evaluate(() => document.exitFullscreen().catch(() => undefined));
  await page.waitForTimeout(200);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  log(await visible(page, '#rotate'), 'portrait : invite à tourner le téléphone');
  log(await page.evaluate(() => window.__game.isPaused), 'portrait : partie en pause');
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(200);
  log(!(await visible(page, '#rotate')), 'retour en paysage');
  await expectTouchable(page, '#h-pause [data-act=resume]', 'Reprendre après rotation');
  await ctx.close();

  // ───────────── Hors ligne dès la première visite ─────────────
  // (le serveur de prévisualisation répond « Vary: Origin » : c'est le cas qui cassait)
  const octx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  const opage = await octx.newPage();
  await opage.goto(url);
  await opage.evaluate(() => navigator.serviceWorker.ready);
  await opage.waitForTimeout(1200);
  await octx.setOffline(true);
  await opage.reload().catch(() => {});
  const offline = await opage.waitForSelector('#m-play', { timeout: 8000 }).then(() => true, () => false);
  log(offline, 'hors ligne : le jeu redémarre après une seule visite');
  await octx.close();

  // ───────────── Ordinateur ─────────────
  const dctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const dpage = await dctx.newPage();
  watchErrors(dpage, 'ordinateur');
  await dpage.goto(url);
  await dpage.click('#m-play');
  await dpage.waitForTimeout(500);
  log(!(await visible(dpage, '#touch')), 'ordinateur : pas de contrôles tactiles');
  await dpage.keyboard.press('Escape');
  log(await visible(dpage, '#h-pause'), 'ordinateur : Échap met en pause');
  await dpage.keyboard.press('Escape');
  log(!(await visible(dpage, '#h-pause')), 'ordinateur : Échap reprend');
  await dctx.close();
} catch (e) {
  log(false, `exception : ${e?.stack ?? e}`);
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

console.log(failures.length ? `\n${failures.length} échec(s)` : '\nTout est vert.');
process.exit(failures.length ? 1 : 0);
