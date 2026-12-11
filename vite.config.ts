import { defineConfig, type Plugin } from 'vitest/config';
import { readdirSync, statSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join, relative } from 'node:path';

/** Liste récursive des fichiers du dossier public (manifeste, icônes). */
function publicFiles(dir: string, root = dir): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? publicFiles(p, root) : [relative(root, p).split('\\').join('/')];
  });
}

/**
 * Génère sw.js au build : précache de tous les fichiers produits (noms hachés),
 * réseau d'abord pour la page, cache d'abord pour les ressources. Le jeu fonctionne ensuite hors ligne.
 */
function serviceWorker(): Plugin {
  return {
    name: 'survivor-land-sw',
    apply: 'build',
    enforce: 'post',
    generateBundle(_opts, bundle) {
      const files = new Set<string>(['./', './index.html']);
      for (const f of Object.keys(bundle)) files.add(`./${f}`);
      for (const f of publicFiles('public')) files.add(`./${f}`);
      const list = [...files].sort();
      let h = 0;
      for (const c of list.join('|')) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
      const version = `sl-${(h >>> 0).toString(36)}`;
      const source = `// Généré au build — ne pas modifier.
const CACHE = ${JSON.stringify(version)};
const ASSETS = ${JSON.stringify(list)};
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    // no-cache : toujours revalider auprès du serveur (le cache HTTP de GitHub Pages dure 10 min)
    e.respondWith(
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html', { ignoreVary: true })),
    );
    return;
  }
  // ignoreVary : les scripts sont demandés en mode CORS (attribut crossorigin) ; si le serveur
  // répond « Vary: Origin », la copie mise en cache à l'installation ne serait jamais retrouvée
  // et le jeu ne démarrerait pas hors ligne après une première visite.
  e.respondWith(
    caches.match(req, { ignoreVary: true }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

/** Identifiant de version affiché dans le menu : commit + date du build. */
function buildId(): string {
  let sha = process.env.GITHUB_SHA?.slice(0, 7);
  if (!sha) {
    try {
      sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    } catch {
      sha = 'dev';
    }
  }
  return `${new Date().toISOString().slice(0, 10)} · ${sha}`;
}

// base './' : le build fonctionne sur GitHub Pages quel que soit le nom du dépôt.
export default defineConfig({
  base: './',
  define: { __BUILD_ID__: JSON.stringify(buildId()) },
  plugins: [serviceWorker()],
  build: { target: 'es2022', sourcemap: false },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
