// Opens the app without a signal. The network always comes first for the page,
// so updates still arrive as soon as there is a connection.
const CACHE = 'milecounter-v1';
const PAGE = new URL('./', self.location).href;
const SLOW_NETWORK_MS = 4000;
// Files are named by their content, so a "Vary" header must not hide them.
const MATCH = { ignoreVary: true };

// Saves the page together with exactly the files it uses, files first, so the
// saved copy is always complete.
async function savePage(response) {
  const html = await response.clone().text();
  const files = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((match) => new URL(match[1], PAGE).href)
    .filter((url) => url.startsWith(PAGE));
  const cache = await caches.open(CACHE);
  await Promise.all(
    files.map(async (url) => {
      if (!(await cache.match(url, MATCH))) await cache.add(url);
    })
  );
  await cache.put(PAGE, response);
  for (const request of await cache.keys()) {
    if (request.url !== PAGE && !files.includes(request.url)) await cache.delete(request);
  }
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    fetch(PAGE, { cache: 'no-cache' }).then((response) => {
      if (!response.ok) throw new Error('page unavailable');
      return savePage(response);
    })
  );
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(PAGE)) return;

  if (request.mode === 'navigate') {
    const saved = () => caches.match(PAGE, MATCH);
    const fresh = fetch(PAGE, { cache: 'no-cache' });
    event.waitUntil(
      fresh.then((response) => (response.ok ? savePage(response.clone()) : null)).catch(() => {})
    );
    const slow = new Promise((resolve) => setTimeout(resolve, SLOW_NETWORK_MS)).then(saved);
    event.respondWith(
      Promise.race([fresh.then((r) => (r.ok ? r : saved().then((s) => s ?? r))), slow])
        .then((response) => response ?? fresh)
        .catch(async () => (await saved()) ?? Response.error())
    );
    return;
  }

  event.respondWith(caches.match(request, MATCH).then((hit) => hit ?? fetch(request)));
});
