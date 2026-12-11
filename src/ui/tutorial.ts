import type { GameEvent, Player } from '../game/types';

interface Step {
  /** Texte (tactile, clavier). */
  text(touch: boolean, autoFire: boolean): string;
  /** Bouton tactile à mettre en évidence. */
  button?: string;
  /** Zone tactile à illustrer. */
  ghost?: 'left' | 'right';
  done(t: Tutorial, p: Player): boolean;
  /** Durée maximale de l'étape (s). */
  timeout?: number;
}

const STEPS: Step[] = [
  {
    text: (touch) => (touch ? 'Touchez <b>SAUTER</b> quand l’avion survole l’endroit où vous voulez atterrir' : 'Appuyez sur <kbd>Espace</kbd> quand l’avion survole l’endroit où vous voulez atterrir'),
    button: 'jump',
    done: (_t, p) => p.state !== 'plane',
  },
  {
    text: (touch) => (touch ? 'Dirigez votre parachute avec le pouce gauche' : 'Dirigez votre parachute avec <kbd>Z</kbd><kbd>Q</kbd><kbd>S</kbd><kbd>D</kbd>'),
    ghost: 'left',
    done: (_t, p) => p.state === 'alive',
  },
  {
    text: (touch) => (touch ? 'Glissez le pouce sur la <b>moitié gauche</b> de l’écran pour vous déplacer' : 'Déplacez-vous avec <kbd>Z</kbd><kbd>Q</kbd><kbd>S</kbd><kbd>D</kbd>'),
    ghost: 'left',
    done: (t) => t.moved > 220,
    timeout: 14,
  },
  {
    text: (touch) =>
      touch
        ? 'Près d’une arme, touchez <b>E</b> pour la prendre · munitions et soins : marchez dessus'
        : 'Près d’une arme, appuyez sur <kbd>E</kbd> · munitions et soins : marchez dessus',
    button: 'pickup',
    done: (t, p) => t.pickups > 0 && p.slots.some((s) => s),
    timeout: 40,
  },
  {
    text: (touch, auto) =>
      touch
        ? auto
          ? 'Tir automatique activé : votre survivant tire seul sur l’ennemi le plus proche. Le pouce droit permet aussi de viser.'
          : 'Pouce droit : visez et poussez <b>jusqu’au cercle rouge</b> pour tirer · un toucher bref vise tout seul'
        : 'Visez avec la souris, <b>clic gauche</b> pour tirer, <kbd>R</kbd> pour recharger',
    ghost: 'right',
    done: (t) => t.shots > 0,
    timeout: 18,
  },
  {
    text: (touch) =>
      touch
        ? '<b>✚</b> choisit le meilleur soin · touchez la mini-carte pour l’agrandir · restez dans le cercle, la tempête approche !'
        : '<kbd>H</kbd> soin automatique · <kbd>M</kbd> carte · restez dans le cercle, la tempête approche !',
    button: 'heal',
    done: () => false,
    timeout: 8,
  },
];

/** Tutoriel interactif du premier lancement : chaque étape attend que le joueur fasse l'action. */
export class Tutorial {
  moved = 0;
  pickups = 0;
  shots = 0;
  private i = 0;
  private t = 0;
  private lastX = NaN;
  private lastY = NaN;
  private ghosts: Record<'left' | 'right', HTMLElement>;
  private shownSig = '';
  finished = false;

  constructor(root: HTMLElement, private show: (html: string | null) => void, private highlight: (btn: string | null) => void, private onDone: () => void) {
    const mk = (side: 'left' | 'right', label: string): HTMLElement => {
      const g = document.createElement('div');
      g.className = `tuto-ghost ${side}`;
      g.innerHTML = `<span>${label}</span>`;
      root.appendChild(g);
      return g;
    };
    this.ghosts = { left: mk('left', 'Bouger'), right: mk('right', 'Viser') };
  }

  onEvents(events: GameEvent[], human: Player): void {
    for (const e of events) {
      if (e.type === 'pickup' && e.p === human) this.pickups++;
      else if (e.type === 'shot' && e.p === human && !e.melee) this.shots++;
      else if (e.type === 'shot' && e.p === human && e.melee) this.shots += 0.34;
    }
  }

  update(dt: number, p: Player, touch: boolean, autoFire: boolean): void {
    if (this.finished) return;
    if (p.state === 'dead') {
      this.finish();
      return;
    }
    if (p.state === 'alive') {
      if (!Number.isNaN(this.lastX)) this.moved += Math.hypot(p.x - this.lastX, p.y - this.lastY);
      this.lastX = p.x;
      this.lastY = p.y;
    }
    let step = STEPS[this.i];
    this.t += dt;
    while (step && (step.done(this, p) || (step.timeout !== undefined && this.t > step.timeout))) {
      this.i++;
      this.t = 0;
      this.moved = 0;
      step = STEPS[this.i];
    }
    if (!step) {
      this.finish();
      return;
    }
    const sig = `${this.i}|${touch}|${autoFire}`;
    if (sig === this.shownSig) return;
    this.shownSig = sig;
    this.show(`<span class="tuto-n">${this.i + 1}/${STEPS.length}</span> ${step.text(touch, autoFire)}`);
    this.highlight(touch ? step.button ?? null : null);
    this.ghosts.left.classList.toggle('on', touch && step.ghost === 'left');
    this.ghosts.right.classList.toggle('on', touch && step.ghost === 'right');
  }

  /** Termine le tutoriel ; `completed` faux (partie quittée) le laisse à revoir. */
  finish(completed = true): void {
    if (this.finished) return;
    this.finished = true;
    this.show(null);
    this.highlight(null);
    this.ghosts.left.remove();
    this.ghosts.right.remove();
    if (completed) this.onDone();
  }

  get step(): number {
    return this.i;
  }
}
