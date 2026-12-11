/** Accessoires et motifs de tenue. Certains se débloquent avec les statistiques locales. */
export interface Unlock {
  games?: number;
  wins?: number;
  top5?: number;
  kills?: number;
  bestKills?: number;
}

export interface Cosmetic {
  id: string;
  name: string;
  need?: Unlock;
  /** Condition de déblocage, en clair. */
  hint?: string;
}

export const HATS: Cosmetic[] = [
  { id: 'none', name: 'Aucun' },
  { id: 'cap', name: 'Casquette' },
  { id: 'beanie', name: 'Bonnet' },
  { id: 'bandana', name: 'Bandana' },
  { id: 'cowboy', name: 'Chapeau de cowboy', need: { games: 3 }, hint: 'Jouer 3 parties' },
  { id: 'party', name: 'Chapeau de fête', need: { top5: 1 }, hint: 'Finir dans le top 5' },
  { id: 'helmet', name: 'Casque militaire', need: { kills: 15 }, hint: '15 éliminations au total' },
  { id: 'viking', name: 'Casque viking', need: { bestKills: 5 }, hint: '5 éliminations en une partie' },
  { id: 'crown', name: 'Couronne', need: { wins: 1 }, hint: 'Gagner une partie' },
];

export const OUTFITS: Cosmetic[] = [
  { id: 'plain', name: 'Uni' },
  { id: 'stripes', name: 'Rayures' },
  { id: 'camo', name: 'Camouflage', need: { games: 5 }, hint: 'Jouer 5 parties' },
  { id: 'star', name: 'Étoile', need: { wins: 1 }, hint: 'Gagner une partie' },
];

export function isUnlocked(c: Cosmetic, s: Required<Unlock>): boolean {
  const n = c.need;
  if (!n) return true;
  return (
    s.games >= (n.games ?? 0) &&
    s.wins >= (n.wins ?? 0) &&
    s.top5 >= (n.top5 ?? 0) &&
    s.kills >= (n.kills ?? 0) &&
    s.bestKills >= (n.bestKills ?? 0)
  );
}
