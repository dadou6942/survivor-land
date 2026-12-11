import { CLOTH_COLORS, SKIN_COLORS } from '../game/config';
import { createPlayer } from '../game/player';
import { makeWeapon } from '../game/items';
import { drawPlayer } from '../render/draw';
import type { GameSettings } from '../game/game';

const STORAGE_KEY = 'survivor-land:profile';

interface Profile {
  name: string;
  skin: string;
  cloth: string;
}

function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<Profile>;
      return {
        name: typeof p.name === 'string' ? p.name.slice(0, 14) : '',
        skin: SKIN_COLORS.includes(p.skin ?? '') ? p.skin! : SKIN_COLORS[0],
        cloth: CLOTH_COLORS.includes(p.cloth ?? '') ? p.cloth! : CLOTH_COLORS[5],
      };
    }
  } catch {
    /* stockage indisponible */
  }
  return { name: '', skin: SKIN_COLORS[0], cloth: CLOTH_COLORS[5] };
}

/** Écran d'accueil : pseudo, apparence et démarrage. */
export class Menu {
  private profile = loadProfile();
  private raf = 0;
  private preview: HTMLCanvasElement;
  private dummy = createPlayer(7, '', false, this.profile.skin, this.profile.cloth);

  constructor(private root: HTMLElement, private onPlay: (s: GameSettings) => void) {
    root.innerHTML = `
      <div class="menu-bg"></div>
      <div class="menu-card">
        <h1 class="logo"><span>SURVIVOR</span><span class="l2">LAND</span></h1>
        <p class="tagline">Atterrissez. Fouillez. Survivez. Soyez le dernier debout.</p>
        <div class="menu-grid">
          <div class="menu-left">
            <canvas id="m-preview" width="260" height="260"></canvas>
          </div>
          <div class="menu-right">
            <label class="field">Pseudo
              <input id="m-name" maxlength="14" placeholder="Survivant" autocomplete="off" spellcheck="false" />
            </label>
            <div class="field">Peau
              <div class="swatches" id="m-skin">${SKIN_COLORS.map((c) => `<button class="sw" data-c="${c}" style="background:${c}" aria-label="Couleur de peau"></button>`).join('')}</div>
            </div>
            <div class="field">Vêtements
              <div class="swatches" id="m-cloth">${CLOTH_COLORS.map((c) => `<button class="sw" data-c="${c}" style="background:${c}" aria-label="Couleur de vêtements"></button>`).join('')}</div>
            </div>
            <button class="btn primary big" id="m-play">JOUER</button>
          </div>
        </div>
        <details class="howto" open>
          <summary>Comment jouer</summary>
          <div class="keys">
            <div><kbd>Z</kbd><kbd>Q</kbd><kbd>S</kbd><kbd>D</kbd> Se déplacer</div>
            <div><b>Souris</b> Viser · <b>Clic</b> Tirer</div>
            <div><kbd>E</kbd> Ramasser · <kbd>R</kbd> Recharger</div>
            <div><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> / molette : changer d'arme</div>
            <div><kbd>4</kbd> bandage · <kbd>5</kbd> kit · <kbd>6</kbd><kbd>7</kbd> boucliers · <kbd>H</kbd> soin auto</div>
            <div><kbd>G</kbd> Grenade · <kbd>T</kbd> Piège · <kbd>Espace</kbd> Sauter</div>
            <div><kbd>M</kbd> Carte · <kbd>Échap</kbd> Pause</div>
            <div class="touch-help">Mobile : joystick gauche = bouger, joystick droit = viser et tirer</div>
          </div>
        </details>
      </div>`;
    this.preview = root.querySelector('#m-preview') as HTMLCanvasElement;
    const name = root.querySelector('#m-name') as HTMLInputElement;
    name.value = this.profile.name;
    name.addEventListener('input', () => {
      this.profile.name = name.value;
      this.save();
    });
    this.bindSwatches('#m-skin', this.profile.skin, (c) => (this.profile.skin = this.dummy.skin = c));
    this.bindSwatches('#m-cloth', this.profile.cloth, (c) => (this.profile.cloth = this.dummy.cloth = c));
    const play = (): void => {
      this.save();
      this.onPlay({ name: this.profile.name.trim() || 'Survivant', skin: this.profile.skin, cloth: this.profile.cloth });
    };
    root.querySelector('#m-play')!.addEventListener('click', play);
    name.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') play();
    });
    this.dummy.slots[0] = makeWeapon('ar', 2);
    this.dummy.slots[0]!.mag = 30;
  }

  private bindSwatches(sel: string, current: string, set: (c: string) => void): void {
    const box = this.root.querySelector(sel)!;
    const buttons = Array.from(box.querySelectorAll<HTMLButtonElement>('.sw'));
    const mark = (c: string): void => buttons.forEach((b) => b.classList.toggle('on', b.dataset.c === c));
    mark(current);
    buttons.forEach((b) =>
      b.addEventListener('click', () => {
        set(b.dataset.c!);
        mark(b.dataset.c!);
        this.save();
      }),
    );
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.profile));
    } catch {
      /* ignoré */
    }
  }

  show(): void {
    this.root.style.display = 'block';
    const loop = (t: number): void => {
      this.draw(t / 1000);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  hide(): void {
    this.root.style.display = 'none';
    cancelAnimationFrame(this.raf);
  }

  private draw(t: number): void {
    const ctx = this.preview.getContext('2d')!;
    ctx.clearRect(0, 0, 260, 260);
    const g = ctx.createRadialGradient(130, 130, 10, 130, 130, 125);
    g.addColorStop(0, '#9be06f');
    g.addColorStop(1, '#4c9f4a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(130, 130, 124, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.stroke();
    ctx.save();
    ctx.translate(130, 130);
    ctx.scale(3.2, 3.2);
    this.dummy.x = 0;
    this.dummy.y = 0;
    this.dummy.angle = Math.sin(t * 0.8) * 0.7 - 0.4;
    this.dummy.vx = 90;
    this.dummy.stepPhase = t * 4;
    drawPlayer(ctx, this.dummy, { alpha: 1, time: t, local: false, showLabel: false });
    ctx.restore();
  }
}
