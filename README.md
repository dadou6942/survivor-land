# 🏝️ Survivor Land

Un **battle royale 2D cartoon** en vue du dessus, jouable directement dans le navigateur — inspiré de *Zombs Royale*.
Vous et **29 bots** sautez d'un avion sur une île générée aléatoirement : fouillez, armez-vous et soyez le dernier survivant
pendant que la tempête se referme.

Écrit en **TypeScript + Canvas 2D** (Vite), sans moteur ni dépendance d'exécution.

## Jouer

```bash
npm install
npm run dev        # http://localhost:5173
```

Le jeu se déploie automatiquement sur **GitHub Pages** à chaque push sur `main`
(*Settings → Pages → Source : GitHub Actions*).

## Contrôles

| Action | Clavier / souris | Mobile |
| --- | --- | --- |
| Se déplacer | `Z` `Q` `S` `D` (ou flèches) | joystick gauche |
| Viser / tirer | souris / clic gauche | joystick droit (tir auto) |
| Ramasser | `E` | bouton **E** |
| Recharger | `R` | bouton ↻ |
| Changer d'arme | `1` `2` `3` ou molette | bouton ⇄ |
| Bandage / kit de soin | `4` / `5` | bouton ✚ (soin auto) |
| Petit / grand bouclier | `6` / `7` | barre d'objets |
| Soin automatique | `H` | bouton ✚ |
| Grenade / piège | `G` / `T` | bouton ● / barre d'objets |
| Sauter de l'avion | `Espace` | bouton **SAUTER** |
| Carte plein écran | `M` ou `Tab` | bouton 🗺 / toucher la mini-carte |
| Pause | `Échap` | — |

## Contenu

- **Armes** : pistolet, mitraillette, fusil d'assaut, sniper, fusil à pompe, batte, couteau, poêle — chacune en 5 raretés
  (commun → légendaire) qui augmentent les dégâts.
- **Équipement** : bandages, kits de soin, petits / grands boucliers, gilets pare-balles (3 niveaux), grenades, pièges.
- **Carte procédurale** (différente à chaque partie) : lacs, villes nommées, bâtiments avec portes et toits qui disparaissent
  quand on entre, forêts, rochers, buissons qui cachent, caisses et barils destructibles contenant du butin.
- **Tempête** par phases : le cercle sûr est annoncé, puis se referme avec des dégâts croissants.
- **Bots** : parachutage, fouille des bâtiments, ramassage ciblé, soins, fuite de la tempête, grenades, combat avec visée
  imparfaite. Chaque bot a son propre niveau.
- **Sensations** : tremblement d'écran, recul, douilles, particules, chiffres de dégâts, marqueurs de touche, vignette de dégâts.

## Architecture

```
src/
  game/      logique pure (aucun accès au DOM, entièrement testable)
    map.ts       génération procédurale + grille spatiale + collisions
    world.ts     simulation : joueurs, butin, avion, tempête
    combat.ts    tirs, mêlée, projectiles, grenades, pièges
    bot.ts       IA des bots
    zone.ts      phases de la tempête
    items.ts     armes, raretés, consommables, tables de butin
    game.ts      contrôleur (boucle, entrées, rendu, HUD)
  render/    Canvas 2D : terrain pré-rendu, entités, particules, caméra
  ui/        menu, HUD, mini-carte
  input/     clavier/souris et contrôles tactiles
tests/       Vitest : géométrie, carte, combat, tempête, parties complètes à 30 bots
```

## Commandes

```bash
npm test           # tests unitaires et simulations
npm run typecheck  # vérification TypeScript
npm run build      # build de production (dist/)
```
