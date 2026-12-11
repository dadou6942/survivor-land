import { CLOTH_COLORS, SKIN_COLORS } from '../game/config';
import { createPlayer } from '../game/player';
import { makeWeapon } from '../game/items';
import { drawPlayer } from '../render/draw';
import type { GameSettings } from '../game/game';
import { renderOptions } from './options';
import { loadStats } from './stats';
import { Cosmetic, HATS, OUTFITS, isUnlocked } from '../game/cosmetics';
import { formatTime } from '../util/math';

const STORAGE_KEY = 'survivor-land:profile';

interface Profile {
  name: string;
  skin: string;
  cloth: string;
  hat: string;
  outfit: string;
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
        hat: HATS.some((h) => h.id === p.hat) ? p.hat! : 'none',
        outfit: OUTFITS.some((o) => o.id === p.outfit) ? p.outfit! : 'plain',
      };
    }
  } catch {
    /* stockage indisponible */
  }
  return { name: '', skin: SKIN_COLORS[0], cloth: CLOTH_COLORS[5], hat: 'none', outfit: 'plain' };
}

/** Écran d'accueil : pseudo, apparence et démarrage. */
export class Menu {
  private profile = loadProfile();
  private raf = 0;
  private preview: HTMLCanvasElement;
  private wardrobe: HTMLCanvasElement | null = null;
  private dummy = createPlayer(7, '', false, this.profile.skin, this.profile.cloth, this.profile.hat, this.profile.outfit);

  constructor(private root: HTMLElement, private onPlay: (s: GameSettings) => void) {
    root.innerHTML = `
      <div class="menu-bg"></div>
      <div class="menu-card">
        <h1 class="logo"><span>SURVIVOR</span><span class="l2">LAND</span></h1>
        <p class="tagline">Atterrissez. Fouillez. Survivez. Soyez le dernier debout.</p>
        <div class="menu-grid">
          <div class="menu-left">
            <canvas id="m-preview" width="260" height="260" title="Garde-robe"></canvas>
            <button class="btn small" id="m-wardrobe" type="button">🎩 Garde-robe</button>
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
        <div class="menu-actions">
          <button class="btn small" id="m-options" type="button" aria-label="Options"><span class="ic">⚙</span><span class="tx"> Options</span></button>
          <button class="btn small" id="m-stats" type="button" aria-label="Statistiques"><span class="ic">🏆</span><span class="tx"> Statistiques</span></button>
          <button class="btn small" id="m-full" type="button" aria-label="Plein écran"><span class="ic">⛶</span><span class="tx"> Plein écran</span></button>
        </div>
        <details class="howto"${matchMedia('(max-height: 520px)').matches ? '' : ' open'}>
          <summary>Comment jouer</summary>
          <div class="keys">
            <div><kbd>Z</kbd><kbd>Q</kbd><kbd>S</kbd><kbd>D</kbd> Se déplacer</div>
            <div><b>Souris</b> Viser · <b>Clic</b> Tirer</div>
            <div><kbd>E</kbd> Ramasser une arme ou un gilet · <kbd>R</kbd> Recharger</div>
            <div>Munitions, soins et grenades se ramassent en marchant dessus</div>
            <div><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> / molette : changer d'arme</div>
            <div><kbd>4</kbd> bandage · <kbd>5</kbd> kit · <kbd>6</kbd><kbd>7</kbd> boucliers · <kbd>8</kbd> boisson · <kbd>H</kbd> soin auto</div>
            <div><kbd>G</kbd> Grenade · <kbd>F</kbd> Fumigène · <kbd>T</kbd> Piège · <kbd>Espace</kbd> Sauter</div>
            <div><kbd>M</kbd> Carte · <kbd>Échap</kbd> Pause</div>
            <div class="touch-help">Mobile (en paysage) : pouce gauche = bouger · pouce droit = viser, poussez jusqu'au cercle rouge pour tirer, ou touchez brièvement pour tirer sur l'ennemi le plus proche · <b>E</b> ramasser une arme (le reste se ramasse en marchant dessus) · <b>✚</b> soin auto · touchez la mini-carte pour l'agrandir · <b>❚❚</b> pause. Le tir automatique se règle dans les Options.</div>
          </div>
        </details>
        <p class="version">Version ${__BUILD_ID__}</p>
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
      this.onPlay({
        name: this.profile.name.trim() || 'Survivant', skin: this.profile.skin, cloth: this.profile.cloth,
        hat: this.profile.hat, outfit: this.profile.outfit,
      });
    };
    root.querySelector('#m-play')!.addEventListener('click', play);
    root.querySelector('#m-options')!.addEventListener('click', () => this.openOptions());
    root.querySelector('#m-wardrobe')!.addEventListener('click', () => this.openWardrobe());
    this.preview.addEventListener('click', () => this.openWardrobe());
    root.querySelector('#m-stats')!.addEventListener('click', () => this.openStats());
    const full = root.querySelector('#m-full') as HTMLButtonElement;
    if (!document.fullscreenEnabled) full.style.display = 'none';
    full.addEventListener('click', () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      else enterFullscreen();
    });
    name.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') play();
    });
    this.dummy.slots[0] = makeWeapon('ar', 2);
    this.dummy.slots[0]!.mag = 30;
  }

  /** Fenêtre modale générique (fermée par le bouton ou un clic sur le fond). */
  private modal(title: string, fill: (body: HTMLElement) => void, onClose?: () => void): void {
    const m = document.createElement('div');
    m.className = 'modal';
    m.innerHTML = `<div class="panel wide" role="dialog" aria-modal="true" aria-label="${title}"><h2>${title}</h2><div class="m-body" style="width:100%"></div><button class="btn primary" type="button">Fermer</button></div>`;
    fill(m.querySelector('.m-body') as HTMLElement);
    const close = (): void => {
      m.remove();
      onClose?.();
    };
    m.querySelector('.panel > .btn')!.addEventListener('click', close);
    m.addEventListener('click', (e) => {
      if (e.target === m) close();
    });
    this.root.appendChild(m);
    (m.querySelector('.panel > .btn') as HTMLButtonElement).focus({ preventScroll: true });
  }

  private openOptions(): void {
    this.modal('Options', (body) => renderOptions(body, { inGame: false, touch: matchMedia('(pointer: coarse)').matches, onTutorial: () => undefined }));
  }

  private openStats(): void {
    const s = loadStats();
    this.modal('Statistiques', (body) => {
      if (!s.games) {
        body.innerHTML = '<p class="empty-note">Aucune partie terminée pour l’instant. À vous de jouer !</p>';
        return;
      }
      const pct = Math.round((s.wins / s.games) * 100);
      body.innerHTML = `
        <div class="stat-grid">
          <div><b>${s.games}</b><small>Parties</small></div>
          <div><b>${s.wins}</b><small>Victoires (${pct} %)</small></div>
          <div><b>${s.top5}</b><small>Top 5</small></div>
          <div><b>${s.kills}</b><small>Éliminations</small></div>
          <div><b>${(s.kills / s.games).toFixed(1)}</b><small>Élim. / partie</small></div>
          <div><b>${Math.round(s.damage)}</b><small>Dégâts infligés</small></div>
        </div>
        <h3>Records</h3>
        <div class="stat-grid">
          <div><b>#${s.bestRank}</b><small>Meilleur classement</small></div>
          <div><b>${s.bestKills}</b><small>Éliminations</small></div>
          <div><b>${s.bestDamage}</b><small>Dégâts</small></div>
          <div><b>${formatTime(s.bestTime)}</b><small>Survie</small></div>
        </div>
        <h3>Dernières parties</h3>
        <table class="history"><thead><tr><th>Rang</th><th>Élim.</th><th>Dégâts</th><th>Survie</th></tr></thead><tbody>
        ${s.history.map((h) => `<tr><td class="${h.win ? 'win' : ''}">${h.win ? '🏆 ' : ''}#${h.rank}/${h.total}</td><td>${h.kills}</td><td>${h.damage}</td><td>${formatTime(h.time)}</td></tr>`).join('')}
        </tbody></table>`;
    });
  }

  /** Statistiques utiles aux déblocages. */
  private unlockStats(): { games: number; wins: number; top5: number; kills: number; bestKills: number } {
    const st = loadStats();
    return { games: st.games, wins: st.wins, top5: st.top5, kills: st.kills, bestKills: st.bestKills };
  }

  /** Un accessoire choisi puis reverrouillé (statistiques effacées) revient à la valeur par défaut. */
  private checkCosmetics(): void {
    const us = this.unlockStats();
    const fix = (list: Cosmetic[], key: 'hat' | 'outfit'): void => {
      const cur = list.find((c) => c.id === this.profile[key]);
      if (!cur || !isUnlocked(cur, us)) this.profile[key] = list[0].id;
      this.dummy[key] = this.profile[key];
    };
    fix(HATS, 'hat');
    fix(OUTFITS, 'outfit');
  }

  /** Garde-robe : chapeaux et motifs, les verrouillés indiquent comment les obtenir. */
  private openWardrobe(): void {
    this.modal(
      'Garde-robe',
      (body) => {
        body.innerHTML = `
          <div class="wardrobe">
            <canvas class="w-preview" width="260" height="260"></canvas>
            <div class="w-lists">
              <h3>Chapeau</h3><div class="chips" id="w-hat"></div>
              <h3>Motif</h3><div class="chips" id="w-outfit"></div>
              <p class="unlock-hint" id="w-count"></p>
            </div>
          </div>`;
        this.wardrobe = body.querySelector('.w-preview');
        this.renderChips(body);
      },
      () => (this.wardrobe = null),
    );
  }

  private renderChips(body: HTMLElement): void {
    this.checkCosmetics();
    const us = this.unlockStats();
    const fill = (sel: string, list: Cosmetic[], key: 'hat' | 'outfit'): void => {
      const box = body.querySelector(sel) as HTMLElement;
      box.innerHTML = list
        .map((c) => {
          const open = isUnlocked(c, us);
          const on = c.id === this.profile[key];
          return `<button type="button" class="chip${on ? ' on' : ''}${open ? '' : ' locked'}" data-id="${c.id}" aria-pressed="${on}"${open ? '' : ` aria-disabled="true" title="${c.hint}"`}>${open ? c.name : `🔒 ${c.name}`}</button>`;
        })
        .join('');
      box.querySelectorAll<HTMLButtonElement>('.chip').forEach((b) =>
        b.addEventListener('click', () => {
          if (b.classList.contains('locked')) {
            const c = list.find((x) => x.id === b.dataset.id)!;
            const hint = body.querySelector('#w-count') as HTMLElement;
            hint.textContent = `🔒 ${c.name} : ${c.hint!.charAt(0).toLowerCase()}${c.hint!.slice(1)} pour le débloquer.`;
            hint.classList.add('flash');
            return;
          }
          this.profile[key] = b.dataset.id!;
          this.save();
          this.renderChips(body);
        }),
      );
    };
    fill('#w-hat', HATS, 'hat');
    fill('#w-outfit', OUTFITS, 'outfit');
    const all = [...HATS, ...OUTFITS];
    const open = all.filter((c) => isUnlocked(c, us)).length;
    (body.querySelector('#w-count') as HTMLElement).textContent =
      open === all.length ? 'Tout est débloqué, bravo !' : `${open}/${all.length} débloqués · touchez un 🔒 pour savoir comment l’obtenir`;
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
    this.root.querySelectorAll('.modal').forEach((m) => m.remove());
    this.wardrobe = null;
    this.checkCosmetics();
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
    this.drawTo(this.preview, t);
    if (this.wardrobe) this.drawTo(this.wardrobe, t);
  }

  private drawTo(canvas: HTMLCanvasElement, t: number): void {
    // Résolution interne calée sur la taille affichée × densité de l'écran : net sur iPhone.
    const css = canvas.clientWidth || 260;
    const px = Math.max(1, Math.min(780, Math.round(css * Math.min(3, window.devicePixelRatio || 1))));
    if (canvas.width !== px) {
      canvas.width = px;
      canvas.height = px;
    }
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(px / 260, 0, 0, px / 260, 0, 0);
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

/** Plein écran + verrouillage en paysage quand le navigateur le permet (Android). */
export function enterFullscreen(): void {
  const el = document.documentElement;
  if (!document.fullscreenEnabled || document.fullscreenElement) return;
  el.requestFullscreen({ navigationUI: 'hide' })
    .then(() => {
      const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      return o?.lock?.('landscape');
    })
    .catch(() => undefined);
}
