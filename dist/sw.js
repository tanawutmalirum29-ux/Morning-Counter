/* Generated with a verified asset list by scripts/build-offline.mjs. */
const BUILD = '39c84cbd085299fdf83f';
const scopeURL = new URL(self.registration.scope);
const PREFIX = 'morning-counter-offline-' + encodeURIComponent(scopeURL.href) + '-';
const CACHE = PREFIX + BUILD;
const PRECACHE = [{"path":"./assets/cormorant-garamond-latin-500-italic-x2m7Zw48.woff2","sha256":"a201997cf4260cf0e4fa862d9d83bf35e8b8ffcee4c557ea23f7f4baaa9de660","bytes":23904},{"path":"./assets/cormorant-garamond-latin-500-normal-CO6zq4Dz.woff2","sha256":"1b135d5e2ca2c168aa9e666d9ec3540bdc69f881e33307ad243b3894dac8c166","bytes":23320},{"path":"./assets/cormorant-garamond-latin-600-normal-Cpve2RO_.woff2","sha256":"db5c65db6aac0c5d840cb5a1f0b69b4bbd9e80a4ed93eaaacc0b2ac095d2bbff","bytes":23456},{"path":"./assets/fallback-layout.json","sha256":"3fb21e6e414188c00bcba6950e8ba2b5cb1293f427f6e21f1a01943c5f11965f","bytes":8416},{"path":"./assets/index-BkrRy8fY.js","sha256":"bc6764fce5826eae39dd3c2aeaca96fc6ac5abb1af73cc270d5becec806693c9","bytes":261152},{"path":"./assets/index-ulS4ih9V.css","sha256":"17aafb04b8875fc5d009455469b17eccc851232c39dcda5f283392259f08e523","bytes":26151},{"path":"./assets/kitchen-landscape.webp","sha256":"b50746fa6c91dbcfe4d05024359f56c6e3eadb60abc73af2ae05979c6a303a57","bytes":124938},{"path":"./assets/kitchen-portrait.webp","sha256":"204b318edf8c80a87992b3578c4bfeae3bed355b44a2949ef25b096a33b72e1d","bytes":169482},{"path":"./assets/kitchen-square.webp","sha256":"a6c5ddfd620f251ae9af6d9a1b5797f4c44f235ee38674bff68894327f018a04","bytes":117528},{"path":"./assets/noto-sans-thai-latin-400-normal-B4cg85oB.woff2","sha256":"563ebff16a85473add86acba298cf71031ea08b0a4fb84fd2b9b1a63f38c7ae4","bytes":10232},{"path":"./assets/noto-sans-thai-latin-500-normal-B3gSmUC8.woff2","sha256":"c2a098397dd368474eff4ea932872cf6390f90dd9cbbe6ee64fb8c7ed48039e0","bytes":10328},{"path":"./assets/noto-sans-thai-latin-600-normal-fkSAnqPJ.woff2","sha256":"ff0672a0f90efb63d786aba7a9b61b92f415025149c7e92e191e7dfc294f5b59","bytes":10348},{"path":"./assets/noto-sans-thai-thai-400-normal-xSTJQtgY.woff2","sha256":"d37e3553a42f53795a6e9f58871b3e7be665c1b72642fc3d42f0512849f7a9c0","bytes":8744},{"path":"./assets/noto-sans-thai-thai-500-normal-DBTCx9uz.woff2","sha256":"29bbdbc816056e4c355a80716768cac6161ec8026191a5d5918948cd9deb3043","bytes":8844},{"path":"./assets/noto-sans-thai-thai-600-normal-BixP3Oae.woff2","sha256":"6c6d017dac37fea16fcf98509573b2a9f1cc88061ac4add10bb2a6da8f885198","bytes":8812},{"path":"./assets/three-6JTPL_En.js","sha256":"df541f9e4fbd5d19083a7dcdf24c7a6883f906dc6733ba1ccf04ca7f82e61c66","bytes":530561},{"path":"./icon.svg","sha256":"3945988caa7d711ea7da4b0aa4c6609e08956c0426c2f219ecd7b584c8d71437","bytes":295},{"path":"./index.html","sha256":"69bd48f0a7780e39b0722c26236b4513aab56624640d6e16781d0603b1c7bf18","bytes":912},{"path":"./licenses/cormorant-garamond-OFL.txt","sha256":"18aabf190848725e2576eefb5c29ba06aac1029d02132252a7f312eac2e50cf3","bytes":4314},{"path":"./licenses/fix-webm-duration-MIT.txt","sha256":"32313800857cae0018a1c233717ead61a1ab70788b99da7bed2d37d125494ec8","bytes":1074},{"path":"./licenses/noto-sans-thai-OFL.txt","sha256":"18aabf190848725e2576eefb5c29ba06aac1029d02132252a7f312eac2e50cf3","bytes":4314},{"path":"./licenses/three-MIT.txt","sha256":"bfe119ea4fd413f5f7ca3fcd63adb0c4a073ed39daa2fe7d3e6b769e21272601","bytes":1081},{"path":"./licenses/tslib-CopyrightNotice.txt","sha256":"da16ddb65f8ca390998fb99223d0112498b56b45784d00afd77ff8ce1ac4de8b","bytes":822},{"path":"./licenses/tslib-LICENSE.txt","sha256":"210b19e543130388c68654b7497e967119ce17145f66ab7d85688fbd70f08751","bytes":655},{"path":"./manifest.webmanifest","sha256":"a47b94a17a9618ca8c48a3fcebc173d486811cdc4400089f13091b43fef2e941","bytes":368}];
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
