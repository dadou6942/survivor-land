import './style.css';
import { Game, GameSettings } from './game/game';
import { Menu, enterFullscreen } from './ui/menu';
import { settings } from './ui/settings';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud') as HTMLElement;
const menuRoot = document.getElementById('menu') as HTMLElement;

let game: Game | null = null;
let lastSettings: GameSettings | null = null;

function startGame(opts: GameSettings): void {
  lastSettings = opts;
  if (settings.fullscreen && matchMedia('(pointer: coarse)').matches) enterFullscreen();
  menu.hide();
  game?.dispose();
  hudRoot.innerHTML = '';
  hudRoot.style.display = 'block';
  canvas.style.display = 'block';
  game = new Game(canvas, hudRoot, opts, {
    onQuit: () => quitToMenu(),
    onRestart: () => startGame({ ...opts, seed: undefined }),
  });
  (window as unknown as { __game?: Game }).__game = game;
}

function quitToMenu(): void {
  // une nouvelle version a été installée pendant la partie : on la charge maintenant
  if (updateReady) {
    location.reload();
    return;
  }
  game?.dispose();
  game = null;
  hudRoot.style.display = 'none';
  hudRoot.innerHTML = '';
  canvas.style.display = 'none';
  menu.show();
}

let updateReady = false;

const menu = new Menu(menuRoot, (s) => startGame(s));
hudRoot.style.display = 'none';
canvas.style.display = 'none';
menu.show();

// Utilisé pour relancer rapidement avec les mêmes réglages (tests manuels).
(window as unknown as { __restart?: () => void }).__restart = () => lastSettings && startGame(lastSettings);

// Hors ligne : le service worker met le jeu en cache (version publiée uniquement).
// Mises à jour : vérifiées au lancement et à chaque retour dans l'appli ; la nouvelle
// version se charge toute seule au menu (jamais en pleine partie).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const sw = navigator.serviceWorker;
  const hadController = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (!hadController) return; // première installation : rien à recharger
    if (game) updateReady = true;
    else location.reload();
  });
  window.addEventListener('load', () => {
    sw.register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') reg.update().catch(() => undefined);
        });
      })
      .catch(() => undefined);
  });
}
