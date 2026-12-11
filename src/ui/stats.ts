/** Statistiques et records locaux. */
export interface GameResult {
  rank: number;
  total: number;
  kills: number;
  damage: number;
  time: number;
  win: boolean;
}

export interface Stats {
  games: number;
  wins: number;
  top5: number;
  kills: number;
  damage: number;
  time: number;
  bestKills: number;
  bestDamage: number;
  bestRank: number;
  bestTime: number;
  history: (GameResult & { date: number })[];
}

const KEY = 'survivor-land:stats';

export const emptyStats = (): Stats => ({
  games: 0, wins: 0, top5: 0, kills: 0, damage: 0, time: 0,
  bestKills: 0, bestDamage: 0, bestRank: 0, bestTime: 0, history: [],
});

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);

export function loadStats(): Stats {
  const s = emptyStats();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return s;
    const o = JSON.parse(raw) as Partial<Stats>;
    for (const k of ['games', 'wins', 'top5', 'kills', 'damage', 'time', 'bestKills', 'bestDamage', 'bestRank', 'bestTime'] as const) s[k] = num(o[k]);
    if (Array.isArray(o.history)) {
      s.history = o.history
        .filter((h) => h && typeof h === 'object')
        .slice(0, 10)
        .map((h) => ({
          date: num(h.date), rank: num(h.rank), total: num(h.total), kills: num(h.kills),
          damage: num(h.damage), time: num(h.time), win: h.win === true,
        }));
    }
  } catch {
    /* stockage indisponible */
  }
  return s;
}

/** Ajoute une partie aux statistiques et retourne les records battus. */
export function applyResult(s: Stats, r: GameResult, date = Date.now()): string[] {
  const records: string[] = [];
  const first = s.games === 0;
  s.games++;
  if (r.win) s.wins++;
  if (r.rank <= 5) s.top5++;
  s.kills += r.kills;
  s.damage += r.damage;
  s.time += r.time;
  if (r.kills > s.bestKills) {
    if (!first && r.kills > 0) records.push('éliminations');
    s.bestKills = r.kills;
  }
  if (r.damage > s.bestDamage) {
    if (!first) records.push('dégâts');
    s.bestDamage = Math.round(r.damage);
  }
  if (s.bestRank === 0 || r.rank < s.bestRank) {
    if (!first) records.push('classement');
    s.bestRank = r.rank;
  }
  if (r.time > s.bestTime) {
    if (!first) records.push('survie');
    s.bestTime = r.time;
  }
  s.history.unshift({ ...r, damage: Math.round(r.damage), date });
  s.history.length = Math.min(s.history.length, 10);
  return records;
}

export function recordGame(r: GameResult): { stats: Stats; records: string[] } {
  const stats = loadStats();
  const records = applyResult(stats, r);
  try {
    localStorage.setItem(KEY, JSON.stringify(stats));
  } catch {
    /* ignoré */
  }
  return { stats, records };
}
