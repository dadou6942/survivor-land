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
  game?.dispose();
  game = null;
  hudRoot.style.display = 'none';
  hudRoot.innerHTML = '';
  canvas.style.display = 'none';
  menu.show();
}

const menu = new Menu(menuRoot, (s) => startGame(s));
hudRoot.style.display = 'none';
canvas.style.display = 'none';
menu.show();

// Utilisé pour relancer rapidement avec les mêmes réglages (tests manuels).
(window as unknown as { __restart?: () => void }).__restart = () => lastSettings && startGame(lastSettings);

// Hors ligne : le service worker met le jeu en cache (version publiée uniquement).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}
