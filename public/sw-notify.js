self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const ticketId = typeof data.ticketId === 'string' ? data.ticketId : '';
  const sectionId = typeof data.sectionId === 'string' ? data.sectionId : '';
  const targetUrl = typeof data.url === 'string' && data.url ? data.url : self.registration.scope;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            if (ticketId) {
              client.postMessage({ type: 'NGFLOW_OPEN_TICKET', ticketId, sectionId });
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
