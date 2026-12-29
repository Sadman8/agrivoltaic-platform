import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';

/**
 * Makes the app open without internet: writes a small helper program (a service worker) that keeps
 * the files of the app on the device. The app itself is kept at once, about 8 MB; the 3D models and
 * the maps only when someone used them.
 */

/** Large files that not everyone needs. They are kept after their first use. */
const LATER = /^(models|heights|water)\/|^power-lines|\.map$/;
/** Read by the browser itself. */
const NEVER = /^(sw\.js|manifest\.webmanifest|robots\.txt)$/;

const worker = (files: Record<string, string>, first: string[]): string => `// Made by offline.ts. Keeps the app on this device so it opens without internet.
const FILES = ${JSON.stringify(files)};
const FIRST = ${JSON.stringify(first)};
const NAME = 'agrivoltaic-files';
const HOME = new URL('./', self.location).href;
const nameOf = (url) => {
  const { origin, pathname } = new URL(url);
  const home = new URL(HOME);
  if (origin !== home.origin || !pathname.startsWith(home.pathname)) return null;
  return decodeURIComponent(pathname.slice(home.pathname.length)) || 'index.html';
};
// The fingerprint in the address tells an old copy of a file from a new one.
const keyOf = (name) => HOME + name + '?kept=' + FILES[name];

async function keep(name) {
  const cache = await caches.open(NAME);
  const key = keyOf(name);
  if (await cache.match(key)) return;
  const reply = await fetch(HOME + name, { cache: 'no-cache' });
  if (!reply.ok) throw new Error(name + ': ' + reply.status);
  await cache.put(key, reply);
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    for (let i = 0; i < FIRST.length; i += 6) await Promise.all(FIRST.slice(i, i + 6).map(keep));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(NAME);
    const wanted = new Set(Object.keys(FILES).map(keyOf));
    for (const { url } of await cache.keys()) if (!wanted.has(url)) await cache.delete(url);
    await self.clients.claim();
  })());
});

self.addEventListener('message', ({ data }) => {
  if (data === 'use the new version') self.skipWaiting();
  else if (Array.isArray(data)) {
    for (const url of data) {
      const name = nameOf(url);
      if (name && FILES[name]) keep(name).catch(() => {});
    }
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const name = request.mode === 'navigate' && nameOf(request.url) !== null ? 'index.html' : nameOf(request.url);
  if (!name || !FILES[name]) return;
  event.respondWith((async () => {
    const cache = await caches.open(NAME);
    const kept = await cache.match(keyOf(name));
    if (kept) return kept;
    const reply = await fetch(request);
    if (reply.ok && reply.status === 200) event.waitUntil(cache.put(keyOf(name), reply.clone()).catch(() => {}));
    return reply;
  })());
});
`;

export function offline(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'offline',
    apply: 'build',
    configResolved(c) {
      config = c;
    },
    closeBundle() {
      const folder = join(config.root, config.build.outDir);
      const files: Record<string, string> = {};
      for (const item of readdirSync(folder, { recursive: true, withFileTypes: true })) {
        if (!item.isFile()) continue;
        const path = join(item.parentPath, item.name);
        const name = relative(folder, path).replaceAll('\\', '/');
        if (!NEVER.test(name)) files[name] = createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 12);
      }
      const names = Object.keys(files).sort();
      const sorted = Object.fromEntries(names.map((n) => [n, files[n]]));
      writeFileSync(join(folder, 'sw.js'), worker(sorted, names.filter((n) => !LATER.test(n))));
    },
  };
}
