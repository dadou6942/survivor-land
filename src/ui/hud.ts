import type { World } from '../game/world';
import type { GameEvent, Player } from '../game/types';
import { AMMO_INFO, CONSUMABLES, ConsumableKind, RARITY_COLORS, WEAPONS, lootColor, lootName } from '../game/items';
import { CFG } from '../game/config';
import { drawWeaponShape } from '../render/draw';
import { formatTime } from '../util/math';
import { drawMinimap } from './minimap';

export interface HudHandlers {
  onUse(kind: ConsumableKind): void;
  onSlot(i: number): void;
  onResume(): void;
  onQuit(): void;
  onRestart(): void;
  onSpectate(): void;
  onToggleMap(): void;
}

export interface EndStats {
  rank: number;
  total: number;
  kills: number;
  damage: number;
  time: number;
  killedBy: string;
  win: boolean;
}

export interface HudStatus {
  zoneText: string;
  zoneWarn: boolean;
  spectating: boolean;
  spectateName: string;
  canJump: boolean;
  touch: boolean;
}

const CONSUMABLE_KEYS: Record<ConsumableKind, string> = { bandage: '4', medkit: '5', shieldS: '6', shieldL: '7', grenade: 'G', trap: 'T' };
const CONSUMABLE_ORDER: ConsumableKind[] = ['bandage', 'medkit', 'shieldS', 'shieldL', 'grenade', 'trap'];

export class Hud {
  private el: Record<string, HTMLElement> = {};
  private slotSig: string[] = ['', '', ''];
  private itemSig = '';
  private minimap: HTMLCanvasElement;
  private bigMap: HTMLCanvasElement;
  private bigMapOpen = false;
  private feedItems: { el: HTMLElement; t: number }[] = [];
  private promptSig = '';
  private bannerT = 0;
  private time = 0;

  constructor(root: HTMLElement, private h: HudHandlers) {
    root.innerHTML = `
      <div class="hud-top-left">
        <div class="pill" id="h-alive"><span class="ico">👥</span><b>30</b><small>en vie</small></div>
        <div class="pill" id="h-kills"><span class="ico">☠</span><b>0</b><small>éliminations</small></div>
      </div>
      <div class="hud-top-center">
        <div class="pill zone" id="h-zone">—</div>
        <div id="h-banner"></div>
      </div>
      <div id="h-killfeed"></div>
      <div class="hud-minimap" id="h-minimap-wrap"><canvas id="h-minimap" width="360" height="360"></canvas><div class="mm-hint">M · carte</div></div>
      <div class="hud-bottom">
        <div id="h-prompt"></div>
        <div id="h-spectate" class="pill" style="display:none"></div>
        <div class="bars">
          <div class="bar shield"><i id="h-shield"></i><span id="h-shield-txt">0</span></div>
          <div class="bar hp"><i id="h-hp"></i><span id="h-hp-txt">100</span></div>
          <div class="armor" id="h-armor"></div>
        </div>
        <div class="hotbar" id="h-hotbar">
          ${[0, 1, 2].map((i) => `<div class="slot" data-i="${i}"><span class="key">${i + 1}</span><canvas width="96" height="40"></canvas><span class="ammo"></span></div>`).join('')}
          <div class="sep"></div>
          ${CONSUMABLE_ORDER.map((k) => `<div class="item" data-k="${k}" title="${CONSUMABLES[k].name}"><span class="key">${CONSUMABLE_KEYS[k]}</span><span class="ico" style="color:${CONSUMABLES[k].color}">${CONSUMABLES[k].icon}</span><span class="cnt">0</span></div>`).join('')}
          <div class="sep"></div>
          <div class="reserve" id="h-reserve"></div>
        </div>
      </div>
      <div id="h-bigmap" style="display:none"><canvas width="900" height="900"></canvas><div class="bm-title">Carte — M ou Échap pour fermer</div></div>
      <div id="h-pause" style="display:none">
        <div class="panel">
          <h2>Pause</h2>
          <button class="btn primary" data-act="resume">Reprendre</button>
          <button class="btn" data-act="quit">Quitter la partie</button>
        </div>
      </div>
      <div id="h-end" style="display:none"></div>
    `;
    const q = (id: string): HTMLElement => root.querySelector(`#${id}`) as HTMLElement;
    for (const id of ['h-alive', 'h-kills', 'h-zone', 'h-banner', 'h-killfeed', 'h-prompt', 'h-spectate', 'h-shield', 'h-shield-txt', 'h-hp', 'h-hp-txt', 'h-armor', 'h-hotbar', 'h-reserve', 'h-pause', 'h-end', 'h-bigmap', 'h-minimap-wrap']) {
      this.el[id] = q(id);
    }
    this.minimap = q('h-minimap') as HTMLCanvasElement;
    this.bigMap = root.querySelector('#h-bigmap canvas') as HTMLCanvasElement;

    root.querySelectorAll<HTMLElement>('.slot').forEach((s) =>
      s.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        h.onSlot(Number(s.dataset.i));
      }),
    );
    root.querySelectorAll<HTMLElement>('.item').forEach((s) =>
      s.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        h.onUse(s.dataset.k as ConsumableKind);
      }),
    );
    this.el['h-minimap-wrap'].addEventListener('pointerdown', (e) => {
      e.preventDefault();
      h.onToggleMap();
    });
    this.el['h-pause'].querySelector('[data-act=resume]')!.addEventListener('click', () => h.onResume());
    this.el['h-pause'].querySelector('[data-act=quit]')!.addEventListener('click', () => h.onQuit());
  }

  // ───────────────────────── Mise à jour ─────────────────────────

  update(world: World, viewer: Player, st: HudStatus, base: HTMLCanvasElement, dt: number): void {
    this.time += dt;
    const human = viewer;
    this.el['h-alive'].querySelector('b')!.textContent = String(world.aliveCount());
    this.el['h-kills'].querySelector('b')!.textContent = String(human.kills);
    const zone = this.el['h-zone'];
    zone.textContent = st.zoneText;
    zone.classList.toggle('warn', st.zoneWarn);

    // Barres
    this.el['h-hp'].style.width = `${Math.max(0, human.hp)}%`;
    this.el['h-hp'].style.background = human.hp > 50 ? '#4cd964' : human.hp > 25 ? '#ffcc33' : '#ff4d4d';
    this.el['h-hp-txt'].textContent = String(Math.ceil(Math.max(0, human.hp)));
    this.el['h-shield'].style.width = `${human.shield}%`;
    this.el['h-shield-txt'].textContent = human.shield > 0 ? String(Math.ceil(human.shield)) : '';
    this.el['h-armor'].textContent = human.armor > 0 ? `Gilet ${'●'.repeat(human.armor)}` : '';

    this.updateHotbar(human);
    this.updatePrompt(world, human, st);

    const sp = this.el['h-spectate'];
    sp.style.display = st.spectating ? 'block' : 'none';
    if (st.spectating) sp.textContent = `👁 Vous regardez ${st.spectateName} — clic pour changer`;

    // Fil des éliminations
    for (const f of this.feedItems) f.t -= dt;
    this.feedItems = this.feedItems.filter((f) => {
      if (f.t > 0) {
        if (f.t < 0.5) f.el.style.opacity = String(f.t / 0.5);
        return true;
      }
      f.el.remove();
      return false;
    });
    this.bannerT -= dt;
    if (this.bannerT <= 0) this.el['h-banner'].style.opacity = '0';

    // Cartes
    drawMinimap(this.minimap, world, base, viewer, { big: false }, this.time);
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
      const cv = s.querySelector('canvas')!;
      const g = cv.getContext('2d')!;
      g.clearRect(0, 0, cv.width, cv.height);
      if (w) {
        const d = WEAPONS[w.kind];
        g.save();
        g.translate(cv.width / 2 - d.length * 0.9, cv.height / 2);
        g.scale(1.8, 1.8);
        drawWeaponShape(g, w.kind);
        g.restore();
      }
      const ammo = s.querySelector('.ammo')!;
      if (!w) ammo.textContent = i === 0 && p.slots.every((x) => !x) ? 'Poings' : '';
      else if (WEAPONS[w.kind].melee) ammo.textContent = WEAPONS[w.kind].name;
      else ammo.textContent = `${w.mag} / ${reserve}`;
    });
    const sig = CONSUMABLE_ORDER.map((k) => p.items[k]).join(',') + `|${p.using?.kind ?? ''}|${p.hp < 100}|${p.shield}`;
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
    if (st.canJump) {
      html = st.touch ? '' : `<span class="k">Espace</span> Sauter de l'avion`;
    } else if (p.state === 'alive') {
      const pile = world.nearestLoot(p.x, p.y, CFG.PICKUP_RANGE);
      if (pile && pile.item.type !== 'ammo') {
        const extra = pile.item.type === 'weapon' && p.slots.every((s) => s) ? ` <small>(remplace ${WEAPONS[p.slots[p.sel]!.kind].name})</small>` : '';
        html = `<span class="k">E</span> Ramasser <b style="color:${lootColor(pile.item)}">${lootName(pile.item)}</b>${extra}`;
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
      : `<b>${esc(victim)}</b> <span class="w">${esc(weapon === 'Tempête' ? 'a été emporté par la tempête' : 'est éliminé')}</span>`;
    this.el['h-killfeed'].prepend(el);
    this.feedItems.push({ el, t: 6 });
    while (this.feedItems.length > 6) this.feedItems.shift()!.el.remove();
  }

  banner(text: string, seconds = 3.2): void {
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
  }

  // ───────────────────────── Fenêtres ─────────────────────────

  setPaused(on: boolean): void {
    this.el['h-pause'].style.display = on ? 'flex' : 'none';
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
    el.innerHTML = `
      <div class="panel end ${s.win ? 'win' : ''}">
        <div class="end-title">${s.win ? '🏆 VICTOIRE !' : 'ÉLIMINÉ'}</div>
        <div class="end-rank">#${s.rank}<small> / ${s.total}</small></div>
        ${s.win ? '<p>Dernier survivant de Survivor Land !</p>' : `<p>Éliminé par <b>${esc(s.killedBy)}</b></p>`}
        <div class="stats">
          <div><b>${s.kills}</b><small>Éliminations</small></div>
          <div><b>${Math.round(s.damage)}</b><small>Dégâts infligés</small></div>
          <div><b>${formatTime(s.time)}</b><small>Temps de survie</small></div>
        </div>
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
