/* Generated with a verified asset list by scripts/build-offline.mjs. */
const BUILD = '__BUILD_ID__';
const scopeURL = new URL(self.registration.scope);
const PREFIX = 'morning-counter-offline-' + encodeURIComponent(scopeURL.href) + '-';
const CACHE = PREFIX + BUILD;
const PRECACHE = /*__PRECACHE__*/ [];
const entries = new Map(PRECACHE.map(entry => [new URL(entry.path, scopeURL).href, entry]));
const hex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    if (!PRECACHE.length) throw new Error('Offline package has not been built');
    const cache = await caches.open(CACHE);
    try {
      // Complete one immutable snapshot before making it active. A missing asset,
      // an auth redirect, or an interrupted download leaves the old version usable.
      for (const entry of PRECACHE) {
        const url = new URL(entry.path, scopeURL);
        const response = await fetch(new Request(url, { cache: 'reload', credentials: 'same-origin' }));
        if (!response.ok || response.type === 'opaque') throw new Error('Offline asset unavailable');
        const bytes = await response.clone().arrayBuffer();
        const digest = hex(await crypto.subtle.digest('SHA-256', bytes));
        if (digest !== entry.sha256) throw new Error('Offline asset belongs to a different build');
        await cache.put(url, response);
      }
    } catch (error) {
      await caches.delete(CACHE);
      throw error;
    }
    // Deliberately no skipWaiting: the old app keeps its matching chunks until
    // every old controlled tab closes. This avoids a mixed-version reload.
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(PREFIX) && name !== CACHE).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== scopeURL.origin || !url.pathname.startsWith(scopeURL.pathname)) return;
  const cleanURL = new URL(url.href); cleanURL.search = ''; cleanURL.hash = '';
  const entry = entries.get(cleanURL.href);
  const appNavigation = request.mode === 'navigate' && (cleanURL.pathname === scopeURL.pathname || cleanURL.pathname === new URL('index.html', scopeURL).pathname);
  if (!entry && !appNavigation) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = appNavigation ? new URL('index.html', scopeURL).href : cleanURL.href;
    const cached = await cache.match(key);
    if (cached) return cached;
    // Browsers may evict storage. An online request can recover normally; an
    // offline miss fails honestly instead of returning HTML as a model/script.
    return fetch(request);
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'MORNING_COUNTER_OFFLINE_STATUS') {
    event.ports?.[0]?.postMessage({ ready: true, build: BUILD, assets: PRECACHE.length });
  }
});
