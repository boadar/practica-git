/* Service worker de Pedidos OFICA — permite usar la app sin conexión.
   Estrategia: cache-first para los recursos propios; guarda en caché lo que se pide.
   Sube el número de versión (CACHE) cuando publiques una nueva versión de la app. */
const CACHE = 'pedidos-ofica-v238';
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
  // Cachea cada recurso por SEPARADO: si uno falla (p. ej. un ícono), el resto igual
  // queda en caché. Así la app-shell (index.html) siempre está disponible para abrir offline.
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.all(ASSETS.map((a) => c.add(a).catch(() => {})));
  })());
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

  // DOCUMENTO (navegación): cache-first contra la app-shell precacheada.
  // Abre AL INSTANTE desde la copia local y FUNCIONA SIN INTERNET; refresca en segundo plano.
  // Clave: se busca por el nombre conocido './index.html' (no por la URL de la petición), para
  // evitar fallos por query/redirección; y SIEMPRE se devuelve una Response (nunca se cuelga).
  if (e.request.mode === 'navigate') {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const cached = (await c.match('./index.html')) || (await c.match('./'));
      // Si hay copia local, se devuelve al instante. La versión nueva llega por el ciclo del
      // Service Worker (reg.update -> install precachea el index nuevo -> activate -> reload),
      // así NO se re-descargan 2.8MB en cada apertura.
      if (cached) return cached;
      // No había copia local todavía: intenta la red; si no hay, devuelve lo que haya.
      try {
        const resp = await fetch(e.request);
        try { if (resp && resp.ok && !resp.redirected) await c.put('./index.html', resp.clone()); } catch (_) {}
        return resp;
      } catch (_) {
        return (await c.match('./index.html')) || (await c.match('./')) || Response.error();
      }
    })());
    return;
  }

  // Histórico (archivo grande ~1.3MB): stale-while-revalidate -> instantáneo desde caché y refresca atrás.
  if (isHist) {
    e.respondWith(
      caches.open(CACHE).then((c) => c.match(e.request).then((cached) => {
        const net = fetch(e.request).then((resp) => {
          try { if (resp && resp.ok) c.put(e.request, resp.clone()); } catch (_) {}
          return resp;
        }).catch(() => cached);
        return cached || net;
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

  // Resto de recursos (JS/CSS/íconos propios): cache-first (rápido y offline).
  e.respondWith(
    caches.match(e.request).then((cached) => {
      if (cached) return cached;
      return fetch(e.request).then((resp) => {
        try { if (sameOrigin && resp && resp.ok) { const copy = resp.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } } catch (_) {}
        return resp;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
