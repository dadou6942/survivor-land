import { PLAYER_COUNTS, saveSettings, settings, Settings } from './settings';

type Choice<T> = [T, string][];

interface Row<K extends keyof Settings> {
  key: K;
  label: string;
  help?: string;
  choices: Choice<Settings[K]>;
  /** Ne s'applique qu'à la prochaine partie (masqué en jeu). */
  menuOnly?: boolean;
  touchOnly?: boolean;
}

const ROWS: Row<keyof Settings>[] = [
  { key: 'difficulty', label: 'Difficulté des bots', menuOnly: true, choices: [['easy', 'Facile'], ['normal', 'Normal'], ['hard', 'Difficile']] },
  { key: 'players', label: 'Joueurs par partie', menuOnly: true, choices: PLAYER_COUNTS.map((n) => [n, String(n)]) },
  { key: 'aimMode', label: 'Visée sur mobile', touchOnly: true, help: 'Tir auto : relâchez le joystick droit et votre survivant tire seul sur l’ennemi le plus proche.', choices: [['assist', 'Joystick + aide'], ['auto', 'Tir automatique']] },
  { key: 'quality', label: 'Qualité graphique', help: 'Auto baisse la résolution si le jeu ralentit.', choices: [['auto', 'Auto'], ['low', 'Basse'], ['medium', 'Moyenne'], ['high', 'Haute']] },
  { key: 'battery', label: 'Économie de batterie (30 i/s)', choices: [[false, 'Non'], [true, 'Oui']] },
  { key: 'zoom', label: 'Zoom de la caméra', choices: [[0.85, 'Large'], [1, 'Normal'], [1.2, 'Proche']] },
  { key: 'minimap', label: 'Taille de la mini-carte', choices: [['small', 'Petite'], ['medium', 'Moyenne'], ['large', 'Grande']] },
  { key: 'bigUi', label: 'Interface agrandie', choices: [[false, 'Non'], [true, 'Oui']] },
  { key: 'reduceFx', label: 'Effets réduits (secousses, flashs)', choices: [[false, 'Non'], [true, 'Oui']] },
  { key: 'fullscreen', label: 'Plein écran au lancement', touchOnly: true, choices: [[true, 'Oui'], [false, 'Non']] },
];

/** Formulaire de réglages : chaque choix est appliqué et sauvegardé immédiatement. */
export function renderOptions(root: HTMLElement, opts: { inGame: boolean; touch: boolean; onChange?: (key: keyof Settings) => void; onTutorial?: () => void }): void {
  root.innerHTML = '';
  root.classList.add('options');
  for (const row of ROWS) {
    if (opts.inGame && row.menuOnly) continue;
    if (row.touchOnly && !opts.touch) continue;
    const wrap = document.createElement('div');
    wrap.className = 'opt-row';
    const lab = document.createElement('div');
    lab.className = 'opt-label';
    lab.textContent = row.label;
    wrap.appendChild(lab);
    const seg = document.createElement('div');
    seg.className = 'seg';
    seg.setAttribute('role', 'radiogroup');
    seg.setAttribute('aria-label', row.label);
    const buttons: HTMLButtonElement[] = [];
    for (const [value, text] of row.choices) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.setAttribute('role', 'radio');
      const mark = (): void => buttons.forEach((x, i) => x.setAttribute('aria-checked', String(row.choices[i][0] === settings[row.key])));
      b.addEventListener('click', () => {
        (settings as unknown as Record<string, unknown>)[row.key] = value;
        saveSettings();
        mark();
        opts.onChange?.(row.key);
      });
      buttons.push(b);
      seg.appendChild(b);
      queueMicrotask(mark);
    }
    wrap.appendChild(seg);
    if (row.help) {
      const h = document.createElement('div');
      h.className = 'opt-help';
      h.textContent = row.help;
      wrap.appendChild(h);
    }
    root.appendChild(wrap);
  }
  if (opts.onTutorial) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn small';
    b.textContent = 'Revoir le tutoriel à la prochaine partie';
    b.addEventListener('click', () => {
      settings.tutorialDone = false;
      saveSettings();
      b.textContent = 'Le tutoriel sera affiché ✓';
      opts.onTutorial?.();
    });
    root.appendChild(b);
  }
}
