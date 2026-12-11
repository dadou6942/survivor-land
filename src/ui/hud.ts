import type { World } from '../game/world';
import type { GameEvent, Player } from '../game/types';
import { AMMO_INFO, CONSUMABLES, ConsumableKind, RARITY_COLORS, RARITY_NAMES, RARITY_SHORT, WEAPONS, lootColor, lootName } from '../game/items';
import { CFG } from '../game/config';
import { drawWeaponShape } from '../render/draw';
import { formatTime } from '../util/math';
import { drawMinimap } from './minimap';
import { renderOptions } from './options';
import type { Settings } from './settings';

export interface HudHandlers {
  onUse(kind: ConsumableKind): void;
  onSlot(i: number): void;
  onPause(): void;
  onResume(): void;
  onQuit(): void;
  onRestart(): void;
  onSpectate(): void;
  onSpectateNext(): void;
  onToggleMap(): void;
  onSettingChange(key: keyof Settings): void;
}

export interface EndStats {
  rank: number;
  total: number;
  kills: number;
  damage: number;
  time: number;
  killedBy: string;
  win: boolean;
  records: string[];
  wins: number;
  games: number;
}

export interface HudStatus {
  zoneText: string;
  zoneWarn: boolean;
  spectating: boolean;
  spectateName: string;
  canJump: boolean;
  touch: boolean;
}

const NO_KILLER: Record<string, string> = {
  Tempête: 'a été emporté par la tempête',
  'Frappe aérienne': 'a été soufflé par une frappe aérienne',
  Ravitaillement: 'a été écrasé par un ravitaillement',
};

const CONSUMABLE_KEYS: Record<ConsumableKind, string> = { bandage: '4', medkit: '5', shieldS: '6', shieldL: '7', soda: '8', grenade: 'G', smoke: 'F', trap: 'T' };
const CONSUMABLE_ORDER: ConsumableKind[] = ['bandage', 'medkit', 'shieldS', 'shieldL', 'soda', 'grenade', 'smoke', 'trap'];

/** Interface en jeu (DOM). Toutes les écritures sont conditionnées pour éviter les recalculs de mise en page. */
export class Hud {
  readonly root: HTMLElement;
  private el: Record<string, HTMLElement> = {};
  private slotSig: string[] = ['', '', ''];
  private itemSig = '';
  private topSig = '';
  private barSig = '';
  private spectateSig = '';
  private minimap: HTMLCanvasElement;
  private bigMap: HTMLCanvasElement;
  private bigMapOpen = false;
  private feedItems: { el: HTMLElement; t: number }[] = [];
  private promptSig = '';
  private bannerT = 0;
  /** Bannières en attente : une seule s'affiche à la fois, sur une ligne. */
  private bannerQ: { text: string; t: number }[] = [];
  private time = 0;
  private minimapT = 0;
  private touch = false;

  constructor(root: HTMLElement, private h: HudHandlers) {
    this.root = root;
    root.innerHTML = `
      <div class="hud-top-left">
        <div class="pill" id="h-alive"><span class="ico">👥</span><b>30</b><small>en vie</small></div>
        <div class="pill" id="h-kills"><span class="ico">☠</span><b>0</b><small>élim.</small></div>
      </div>
      <div class="hud-top-center">
        <div class="pill zone" id="h-zone">—</div>
        <div id="h-banner"></div>
        <div id="h-tuto" style="display:none"></div>
      </div>
      <div class="hud-top-right">
        <button class="hbtn" id="h-pausebtn" type="button" aria-label="Pause">❚❚</button>
        <div class="hud-minimap" id="h-minimap-wrap" role="button" aria-label="Ouvrir la carte"><canvas id="h-minimap" width="300" height="300"></canvas><div class="mm-hint">M · carte</div></div>
      </div>
      <div id="h-killfeed"></div>
      <div class="hud-bottom">
        <div id="h-prompt"></div>
        <button id="h-spectate" class="pill" type="button" style="display:none"></button>
        <div class="bars">
          <div class="bar shield"><i id="h-shield"></i><span id="h-shield-txt">0</span></div>
          <div class="bar hp"><i id="h-hp"></i><span id="h-hp-txt">100</span></div>
          <div class="armor" id="h-armor"></div>
        </div>
        <div class="hotbar" id="h-hotbar">
          ${[0, 1, 2].map((i) => `<div class="slot" data-i="${i}" role="button" aria-label="Arme ${i + 1}"><span class="key">${i + 1}</span><span class="rar"></span><canvas width="96" height="40"></canvas><span class="ammo"></span></div>`).join('')}
          <div class="sep"></div>
          ${CONSUMABLE_ORDER.map((k) => `<div class="item" data-k="${k}" role="button" aria-label="${CONSUMABLES[k].name}" title="${CONSUMABLES[k].name}"><span class="key">${CONSUMABLE_KEYS[k]}</span><span class="ico" style="color:${CONSUMABLES[k].color}">${CONSUMABLES[k].icon}</span><span class="cnt">0</span></div>`).join('')}
          <div class="sep res-sep"></div>
          <div class="reserve" id="h-reserve"></div>
        </div>
      </div>
      <div id="h-bigmap" class="overlay" style="display:none"><canvas width="900" height="900"></canvas><div class="bm-title">Touchez la carte ou appuyez sur M pour fermer</div></div>
      <div id="h-pause" class="overlay" style="display:none">
        <div class="panel" id="h-pause-main">
          <h2>Pause</h2>
          <button class="btn primary" data-act="resume">Reprendre</button>
          <button class="btn" data-act="options">Options</button>
          <button class="btn" data-act="quit">Quitter la partie</button>
        </div>
        <div class="panel wide" id="h-pause-options" style="display:none">
          <h2>Options</h2>
          <div id="h-options"></div>
          <button class="btn primary" data-act="back">Retour</button>
        </div>
      </div>
      <div id="h-end" class="overlay" style="display:none"></div>
    `;
    const q = (id: string): HTMLElement => root.querySelector(`#${id}`) as HTMLElement;
    for (const id of ['h-alive', 'h-kills', 'h-zone', 'h-banner', 'h-tuto', 'h-killfeed', 'h-prompt', 'h-spectate', 'h-shield', 'h-shield-txt', 'h-hp', 'h-hp-txt', 'h-armor', 'h-hotbar', 'h-reserve', 'h-pause', 'h-pause-main', 'h-pause-options', 'h-options', 'h-end', 'h-bigmap', 'h-minimap-wrap', 'h-pausebtn']) {
      this.el[id] = q(id);
    }
    this.minimap = q('h-minimap') as HTMLCanvasElement;
    this.bigMap = root.querySelector('#h-bigmap canvas') as HTMLCanvasElement;

    const tap = (el: Element, fn: () => void): void =>
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        fn();
      });
    root.querySelectorAll<HTMLElement>('.slot').forEach((s) => tap(s, () => h.onSlot(Number(s.dataset.i))));
    root.querySelectorAll<HTMLElement>('.item').forEach((s) => tap(s, () => h.onUse(s.dataset.k as ConsumableKind)));
    tap(this.el['h-minimap-wrap'], () => h.onToggleMap());
    tap(this.el['h-bigmap'], () => h.onToggleMap());
    tap(this.el['h-pausebtn'], () => h.onPause());
    tap(this.el['h-spectate'], () => h.onSpectateNext());
    const pause = this.el['h-pause'];
    pause.querySelector('[data-act=resume]')!.addEventListener('click', () => h.onResume());
    pause.querySelector('[data-act=quit]')!.addEventListener('click', () => h.onQuit());
    pause.querySelector('[data-act=options]')!.addEventListener('click', () => this.showOptions(true));
    pause.querySelector('[data-act=back]')!.addEventListener('click', () => this.showOptions(false));
  }

  private showOptions(on: boolean): void {
    if (on) renderOptions(this.el['h-options'], { inGame: true, touch: this.touch, onChange: (k) => this.h.onSettingChange(k) });
    this.el['h-pause-main'].style.display = on ? 'none' : 'flex';
    this.el['h-pause-options'].style.display = on ? 'flex' : 'none';
  }

  setTouch(on: boolean): void {
    if (on === this.touch) return;
    this.touch = on;
    this.root.classList.toggle('touch', on);
    this.promptSig = '-';
  }

  // ───────────────────────── Mise à jour ─────────────────────────

  update(world: World, viewer: Player, st: HudStatus, base: HTMLCanvasElement, dt: number): void {
    this.time += dt;
    const p = viewer;
    const top = `${world.aliveCount()}|${p.kills}|${st.zoneText}|${st.zoneWarn}`;
    if (top !== this.topSig) {
      this.topSig = top;
      this.el['h-alive'].querySelector('b')!.textContent = String(world.aliveCount());
      this.el['h-kills'].querySelector('b')!.textContent = String(p.kills);
      const zone = this.el['h-zone'];
      zone.textContent = st.zoneText;
      zone.classList.toggle('warn', st.zoneWarn);
    }

    // Barres
    const hp = Math.ceil(Math.max(0, p.hp));
    const sh = Math.ceil(p.shield);
    const bars = `${hp}|${sh}|${p.armor}`;
    if (bars !== this.barSig) {
      this.barSig = bars;
      this.el['h-hp'].style.width = `${hp}%`;
      this.el['h-hp'].style.background = p.hp > 50 ? '#4cd964' : p.hp > 25 ? '#ffcc33' : '#ff4d4d';
      this.el['h-hp-txt'].textContent = String(hp);
      this.el['h-shield'].style.width = `${sh}%`;
      this.el['h-shield-txt'].textContent = sh > 0 ? String(sh) : '';
      this.el['h-armor'].textContent = p.armor > 0 ? `Gilet ${'●'.repeat(p.armor)}` : '';
    }

    this.updateHotbar(p);
    this.updatePrompt(world, p, st);

    const spec = st.spectating ? `${st.spectateName}|${st.touch}` : '';
    if (spec !== this.spectateSig) {
      this.spectateSig = spec;
      const sp = this.el['h-spectate'];
      sp.style.display = st.spectating ? 'block' : 'none';
      if (st.spectating) sp.textContent = `👁 ${st.spectateName} — ${st.touch ? 'touchez pour changer ▶' : 'clic pour changer'}`;
    }

    // Fil des éliminations
    if (this.feedItems.length) {
      for (const f of this.feedItems) f.t -= dt;
      this.feedItems = this.feedItems.filter((f) => {
        if (f.t > 0) {
          if (f.t < 0.5) f.el.style.opacity = String(f.t / 0.5);
          return true;
        }
        f.el.remove();
        return false;
      });
    }
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) {
        const next = this.bannerQ.shift();
        if (next) this.showBanner(next.text, next.t);
        else this.el['h-banner'].style.opacity = '0';
      }
    }

    // Cartes : la mini-carte est redessinée ~12 fois par seconde
    this.minimapT -= dt;
    if (this.minimapT <= 0) {
      this.minimapT = 1 / 12;
      drawMinimap(this.minimap, world, base, viewer, { big: false }, this.time);
    }
    if (this.bigMapOpen) drawMinimap(this.bigMap, world, base, viewer, { big: true }, this.time);
  }

  private updateHotbar(p: Player): void {
    const slots = this.el['h-hotbar'].querySelectorAll<HTMLElement>('.slot');
    slots.forEach((s, i) => {
      const w = p.slots[i];
      const reserve = w && WEAPONS[w.kind].ammo ? p.ammo[WEAPONS[w.kind].ammo!] : 0;
      const sig = `${w ? `${w.kind}${w.rarity}${w.mag}` : '-'}|${reserve}|${p.sel === i}`;
      if (sig === this.slotSig[i]) return;
      this.slotSig[i] = sig;
      s.classList.toggle('sel', p.sel === i);
      s.style.setProperty('--rar', w ? RARITY_COLORS[w.rarity] : 'rgba(255,255,255,0.25)');
      const rar = s.querySelector('.rar') as HTMLElement;
      rar.textContent = w ? RARITY_SHORT[w.rarity] : '';
      rar.title = w ? RARITY_NAMES[w.rarity] : '';
      const cv = s.querySelector('canvas')!;
      const g = cv.getContext('2d')!;
      g.clearRect(0, 0, cv.width, cv.height);
      if (w) {
        const d = WEAPONS[w.kind];
        const k = Math.min(1.8, 80 / (d.length + 14));
        g.save();
        g.translate(cv.width / 2 - d.length * k * 0.5, cv.height / 2);
        g.scale(k, k);
        drawWeaponShape(g, w.kind);
        g.restore();
      }
      const ammo = s.querySelector('.ammo')!;
      if (!w) ammo.textContent = i === 0 && p.slots.every((x) => !x) ? 'Poings' : '';
      else if (WEAPONS[w.kind].melee) ammo.textContent = WEAPONS[w.kind].name;
      else ammo.textContent = `${w.mag}/${reserve}`;
    });
    const sig = CONSUMABLE_ORDER.map((k) => p.items[k]).join(',') + `|${p.using?.kind ?? ''}|${Object.values(p.ammo).join(',')}`;
    if (sig !== this.itemSig) {
      this.itemSig = sig;
      this.el['h-hotbar'].querySelectorAll<HTMLElement>('.item').forEach((it) => {
        const k = it.dataset.k as ConsumableKind;
        it.querySelector('.cnt')!.textContent = `×${p.items[k]}`;
        it.classList.toggle('empty', p.items[k] === 0);
        it.classList.toggle('active', p.using?.kind === k);
      });
      const res = Object.keys(AMMO_INFO) as (keyof typeof AMMO_INFO)[];
      this.el['h-reserve'].innerHTML = res
        .map((t) => `<span style="color:${AMMO_INFO[t].color}" title="${AMMO_INFO[t].name}">▮ ${p.ammo[t]}</span>`)
        .join('');
    }
  }

  private updatePrompt(world: World, p: Player, st: HudStatus): void {
    const el = this.el['h-prompt'];
    let html = '';
    const key = st.touch ? '' : '<span class="k">E</span> ';
    if (st.canJump) {
      html = st.touch ? '' : `<span class="k">Espace</span> Sauter de l'avion`;
    } else if (p.state === 'alive' && !st.spectating) {
      const pile = world.nearestLoot(p.x, p.y, CFG.PICKUP_RANGE);
      if (pile && pile.item.type !== 'ammo') {
        // Court : la rareté et le nom ; ce qui sera remplacé passe en petit dessous
        let extra = '';
        if (pile.item.type === 'weapon' && p.slots.every((s) => s)) extra = `<small class="sub">remplace ${esc(WEAPONS[p.slots[p.sel]!.kind].name)}</small>`;
        else if (pile.item.type === 'consumable' && p.items[pile.item.kind] >= CONSUMABLES[pile.item.kind].max) extra = '<small class="sub">stock plein</small>';
        else if (pile.item.type === 'armor' && pile.item.level <= p.armor) extra = '<small class="sub">vous portez déjà mieux</small>';
        const verb = st.touch ? '' : 'Ramasser ';
        html = `${key}${verb}<b style="color:${lootColor(pile.item)}">${esc(lootName(pile.item))}</b>${extra}`;
      }
    }
    if (html !== this.promptSig) {
      this.promptSig = html;
      el.innerHTML = html;
      el.style.opacity = html ? '1' : '0';
    }
  }

  // ───────────────────────── Évènements ─────────────────────────

  onEvents(events: GameEvent[], viewer: Player | null): void {
    for (const e of events) {
      if (e.type === 'kill') this.pushKill(e.killer?.name ?? null, e.victim.name, e.weapon, e.killer === viewer, e.victim === viewer);
      else if (e.type === 'banner') this.banner(e.text);
      else if (e.type === 'pickup' && e.p === viewer) this.toast(e.text);
    }
  }

  private pushKill(killer: string | null, victim: string, weapon: string, mine: boolean, died: boolean): void {
    const el = document.createElement('div');
    el.className = `feed${mine ? ' mine' : ''}${died ? ' died' : ''}`;
    el.innerHTML = killer
      ? `<b>${esc(killer)}</b> <span class="w">${esc(weapon)}</span> <b>${esc(victim)}</b>`
      : `<b>${esc(victim)}</b> <span class="w">${esc(NO_KILLER[weapon] ?? 'est éliminé')}</span>`;
    this.el['h-killfeed'].prepend(el);
    this.feedItems.push({ el, t: 6 });
    this.trimFeed();
  }

  private trimFeed(): void {
    const max = this.touch ? 3 : 6;
    while (this.feedItems.length > max) this.feedItems.shift()!.el.remove();
  }

  /** Affiche un message au centre ; s'il y en a déjà un, il attend son tour (au plus 3 en attente). */
  banner(text: string, seconds = 3.2): void {
    if (this.bannerT <= 0) {
      this.showBanner(text, seconds);
      return;
    }
    if (this.el['h-banner'].textContent === text || this.bannerQ.some((b) => b.text === text)) return;
    this.bannerQ.push({ text, t: seconds });
    if (this.bannerQ.length > 3) this.bannerQ.shift();
    // le message en cours écourte sa fin pour laisser passer la suite
    this.bannerT = Math.min(this.bannerT, 1.4);
    for (const b of this.bannerQ) b.t = Math.min(b.t, 2.6);
  }

  private showBanner(text: string, seconds: number): void {
    const b = this.el['h-banner'];
    b.textContent = text;
    b.style.opacity = '1';
    this.bannerT = seconds;
  }

  private toast(text: string): void {
    const el = document.createElement('div');
    el.className = 'feed toast';
    el.textContent = `+ ${text}`;
    this.el['h-killfeed'].append(el);
    this.feedItems.push({ el, t: 2.2 });
    this.trimFeed();
  }

  /** Bulle du tutoriel (null pour la masquer). */
  tutorial(html: string | null): void {
    const el = this.el['h-tuto'];
    el.style.display = html ? 'block' : 'none';
    if (html) el.innerHTML = html;
  }

  // ───────────────────────── Fenêtres ─────────────────────────

  setPaused(on: boolean): void {
    this.el['h-pause'].style.display = on ? 'flex' : 'none';
    if (on) this.showOptions(false);
  }

  toggleBigMap(): boolean {
    this.bigMapOpen = !this.bigMapOpen;
    this.el['h-bigmap'].style.display = this.bigMapOpen ? 'flex' : 'none';
    return this.bigMapOpen;
  }

  get isBigMapOpen(): boolean {
    return this.bigMapOpen;
  }

  showEnd(s: EndStats): void {
    const el = this.el['h-end'];
    el.style.display = 'flex';
    const rec = s.records.length
      ? `<div class="records">🏅 Nouveau record : ${s.records.map(esc).join(', ')} !</div>`
      : '';
    el.innerHTML = `
      <div class="panel end ${s.win ? 'win' : ''}">
        <div class="end-title">${s.win ? '🏆 VICTOIRE !' : 'ÉLIMINÉ'}</div>
        <div class="end-rank">#${s.rank}<small> / ${s.total}</small></div>
        ${s.win ? '<p>Dernier survivant de Survivor Land !</p>' : `<p>Éliminé par <b>${esc(s.killedBy)}</b></p>`}
        <div class="stats">
          <div><b>${s.kills}</b><small>Éliminations</small></div>
          <div><b>${Math.round(s.damage)}</b><small>Dégâts</small></div>
          <div><b>${formatTime(s.time)}</b><small>Survie</small></div>
        </div>
        ${rec}
        <div class="career">${s.wins} victoire${s.wins > 1 ? 's' : ''} en ${s.games} partie${s.games > 1 ? 's' : ''}</div>
        <div class="end-actions">
          <button class="btn primary" data-act="again">Rejouer</button>
          ${s.win ? '' : '<button class="btn" data-act="spectate">Regarder la fin</button>'}
          <button class="btn" data-act="menu">Menu</button>
        </div>
      </div>`;
    el.querySelector('[data-act=again]')!.addEventListener('click', () => this.h.onRestart());
    el.querySelector('[data-act=menu]')!.addEventListener('click', () => this.h.onQuit());
    el.querySelector('[data-act=spectate]')?.addEventListener('click', () => {
      this.hideEnd();
      this.h.onSpectate();
    });
  }

  hideEnd(): void {
    this.el['h-end'].style.display = 'none';
  }

  get endVisible(): boolean {
    return this.el['h-end'].style.display !== 'none';
  }
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
