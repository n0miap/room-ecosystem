const CACHE_NAME = 'ee-bedlight-pwa-v59';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/tailwind.min.css',
  './vendor/lucide.min.js',
  './js/ai_cache.js',
  './js/data.js',
  './js/auth.js',
  './js/cloud.js',
  './js/ai.js',
  './js/knowledge_db.js',
  './js/pinout.js',
  './js/boxes.js',
  './js/projects.js',
  './js/lazy_loader.js',
  './js/project_blueprints.js',
  './js/projects_sim.js',
  './js/projects_proteus.js',
  './js/projects_proteus_lib.js',
  './js/projects_proteus_sim.js',
  './js/projects_proteus_ui.js',
  './js/projects_proteus_docs.js',
  './js/projects_hub.js',
  './js/batch_scan.js',
  './js/achievement74.js',
  './js/bedlight.js',
  './js/bedlight_weather.js',
  './js/bedlight_logs.js',
  './js/bedlight_tools.js',
  './js/room_brain.js',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.allSettled(APP_SHELL.map((u) => cache.add(u))))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
