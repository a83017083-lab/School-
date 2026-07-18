/**
 * service-worker.js
 * ---------------------------------------------------------------------------
 * Offline-first caching for the Go School Homework PWA.
 *   - App shell: cache-first (instant load, works fully offline)
 *   - API GET requests (assignments, notices): stale-while-revalidate
 *   - API POST requests while offline (submissions): queued into IndexedDB
 *     and flushed via Background Sync once connectivity returns.
 * ---------------------------------------------------------------------------
 */

const APP_SHELL_CACHE = 'gsh-app-shell-v1';
const DATA_CACHE = 'gsh-data-v1';
const OUTBOX_DB = 'gsh-outbox';
const OUTBOX_STORE = 'pending-submissions';

const APP_SHELL_FILES = ['/', '/index.html', '/manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_SHELL_CACHE).then((cache) => cache.addAll(APP_SHELL_FILES))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => ![APP_SHELL_CACHE, DATA_CACHE].includes(k)).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Stale-while-revalidate for read-only API data (assignments/notices/holidays)
  if (request.method === 'GET' && url.pathname.startsWith('/api/')) {
    event.respondWith(
      caches.open(DATA_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkFetch = fetch(request)
          .then((response) => {
            cache.put(request, response.clone());
            return response;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
    return;
  }

  // Queue offline homework submissions for Background Sync
  if (request.method === 'POST' && url.pathname === '/api/submissions') {
    event.respondWith(
      fetch(request.clone()).catch(async () => {
        const body = await request.clone().json();
        await queueSubmission(body);
        await self.registration.sync.register('sync-submissions');
        return new Response(JSON.stringify({ queuedOffline: true }), {
          headers: { 'Content-Type': 'application/json' },
        });
      })
    );
    return;
  }

  // App shell: cache-first
  if (request.method === 'GET' && APP_SHELL_FILES.includes(url.pathname)) {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request)));
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-submissions') {
    event.waitUntil(flushQueuedSubmissions());
  }
});

// --- Minimal IndexedDB outbox helpers ---------------------------------------
function openOutboxDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(OUTBOX_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(OUTBOX_STORE, { autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function queueSubmission(payload) {
  const db = await openOutboxDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, 'readwrite');
    tx.objectStore(OUTBOX_STORE).add({ ...payload, draftedOffline: true, clientTimestamp: Date.now() });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

async function flushQueuedSubmissions() {
  const db = await openOutboxDB();
  const tx = db.transaction(OUTBOX_STORE, 'readwrite');
  const store = tx.objectStore(OUTBOX_STORE);
  const all = await new Promise((resolve) => {
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result);
  });

  for (const submission of all) {
    try {
      await fetch('/api/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(submission),
      });
    } catch (err) {
      // Leave it queued; will retry on the next sync event.
      return;
    }
  }
  store.clear();
}
