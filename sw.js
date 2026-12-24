/* Notificaciones de bajada de precio. Este archivo NO guarda páginas ni archivos en
   caché ni intercepta peticiones, a propósito: el sitio cambia de precios a diario
   y una copia vieja enseñaría un precio que ya no existe. */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) {}
  e.waitUntil(self.registration.showNotification(d.titulo || 'Bajó de precio', {
    body: d.texto || 'Un producto que sigues bajó de precio.',
    icon: '/logopng.png', tag: d.tag || 'bajada', lang: 'es-MX', data: { url: d.url || '/' },
  }));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var u = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin);
  if (u.origin !== self.location.origin) u = new URL('/', self.location.origin);
  e.waitUntil(self.clients.openWindow(u.href));
});
