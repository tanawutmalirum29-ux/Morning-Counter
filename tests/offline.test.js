import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { createHash, webcrypto } from 'node:crypto';

const template = await fs.readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
const scope = 'https://game.test/cafe/';
const prefix = 'morning-counter-offline-' + encodeURIComponent(scope) + '-';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function workerFixture({ damaged = false } = {}) {
  const events = new Map(), stores = new Map(), requests = [];
  const content = { './index.html': '<h1>Morning Counter</h1>', './assets/game.js': 'console.log("local game")' };
  const entries = Object.entries(content).map(([path, data]) => ({ path, sha256: digest(data), bytes: data.length }));
  const key = value => typeof value === 'string' ? value : value.url || value.href;
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const map = stores.get(name);
      return { async put(url, response) { map.set(key(url), response.clone()); }, async match(url) { return map.get(key(url))?.clone(); } };
    },
    async delete(name) { return stores.delete(name); }, async keys() { return [...stores.keys()]; },
  };
  const self = { registration: { scope }, clients: { async claim() {} }, addEventListener(name, handler) { events.set(name, handler); } };
  vm.runInNewContext(template.replace('__BUILD_ID__', 'new-build').replace('/*__PRECACHE__*/ []', JSON.stringify(entries)), {
    self, caches, URL, Request, Response, crypto: webcrypto,
    async fetch(request) {
      requests.push(request.url);
      const relative = './' + new URL(request.url).pathname.replace('/cafe/', '');
      const value = damaged && relative.endsWith('.js') ? 'different version' : content[relative];
      return new Response(value || 'missing', { status: value ? 200 : 404 });
    },
  });
  const dispatch = async (name, fields = {}) => {
    let awaited, responded;
    events.get(name)({ ...fields, waitUntil(value) { awaited = value; }, respondWith(value) { responded = value; } });
    await awaited; return responded ? await responded : undefined;
  };
  return { stores, requests, dispatch };
}

test('offline installation caches a complete content-verified build', async () => {
  const f = workerFixture(); await f.dispatch('install');
  assert.equal(f.stores.get(prefix + 'new-build').size, 2);
  assert.equal(f.requests.length, 2);
});

test('an incomplete or different offline build is discarded while the previous cache survives', async () => {
  const f = workerFixture({ damaged: true }); f.stores.set(prefix + 'old-build', new Map());
  await assert.rejects(f.dispatch('install'), /different build/);
  assert.equal(f.stores.has(prefix + 'new-build'), false); assert.equal(f.stores.has(prefix + 'old-build'), true);
});

test('offline navigation returns the installed HTML snapshot and ignores cross-origin requests', async () => {
  const f = workerFixture(); await f.dispatch('install');
  const html = await f.dispatch('fetch', { request: { method: 'GET', url: scope, mode: 'navigate' } });
  assert.equal(await html.text(), '<h1>Morning Counter</h1>'); assert.equal(f.requests.length, 2);
  assert.equal(await f.dispatch('fetch', { request: { method: 'GET', url: 'https://other.test/file', mode: 'cors' } }), undefined);
});

test('activation prunes only older caches from this exact application scope', async () => {
  const f = workerFixture(); await f.dispatch('install');
  const anotherApp = 'morning-counter-offline-' + encodeURIComponent('https://game.test/another-cafe/') + '-build';
  f.stores.set(prefix + 'old-build', new Map()); f.stores.set('unrelated-cache', new Map()); f.stores.set(anotherApp, new Map());
  await f.dispatch('activate');
  assert.equal(f.stores.has(prefix + 'old-build'), false); assert.equal(f.stores.has(prefix + 'new-build'), true);
  assert.equal(f.stores.has('unrelated-cache'), true); assert.equal(f.stores.has(anotherApp), true);
});
