/* Service worker de Pedidos OFICA — permite usar la app sin conexión.
   Estrategia: cache-first para los recursos propios; guarda en caché lo que se pide.
   Sube el número de versión (CACHE) cuando publiques una nueva versión de la app. */
const CACHE = 'pedidos-ofica-v236';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const sameOrigin = url.origin === self.location.origin;
  const isHist = sameOrigin && url.pathname.endsWith('historico_ventas.json');
  const isCliExtra = sameOrigin && url.pathname.endsWith('clientes_extra.json');

  // Histórico (archivo grande ~1.3MB, cambia de vez en cuando): stale-while-revalidate.
  // Responde AL INSTANTE desde la caché y refresca en segundo plano (la próxima vez ya es fresco).
  if (isHist) {
    e.respondWith(
      caches.open(CACHE).then((c) => c.match(e.request).then((cached) => {
        const net = fetch(e.request).then((resp) => {
          try { if (resp && resp.ok) c.put(e.request, resp.clone()); } catch (_) {}
          return resp;
        }).catch(() => cached);
        return cached || net;   // si hay caché, instantáneo; si no, espera la red (primera vez)
      }))
    );
    return;
  }

  // Clientes nuevos (archivo pequeño): network-first para que aparezcan de inmediato (caché si no hay red).
  if (isCliExtra) {
    e.respondWith(
      fetch(e.request).then((resp) => {
        try { if (sameOrigin && resp && resp.ok) { const copy = resp.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } } catch (_) {}
        return resp;
      }).catch(() => caches.match(e.request))
    );
    return;
  }

  // HTML de la app y resto de recursos: cache-first (APERTURA INSTANTÁNEA y offline).
  // Las versiones nuevas llegan por el ciclo del Service Worker (install -> skipWaiting -> controllerchange -> reload).
  e.respondWith(
    caches.match(e.request).then((cached) => {
      if (cached) return cached;
      return fetch(e.request).then((resp) => {
        try {
          if (sameOrigin && resp && resp.ok) { const copy = resp.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        } catch (_) {}
        return resp;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
