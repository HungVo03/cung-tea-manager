const cacheName = 'cung-tea-2'
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.add('/offline.html')))
  self.skipWaiting()
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('cung-tea-') && key !== cacheName)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})
self.addEventListener('fetch', (event) => {
  if (event.request.mode === 'navigate')
    event.respondWith(fetch(event.request).catch(() => caches.match('/offline.html')))
})
self.addEventListener('push', (event) => {
  let payload
  try {
    payload = event.data?.json()
  } catch {
    return
  }
  const notification = payload?.notification
  if (typeof notification?.title !== 'string') return
  event.waitUntil(
    self.registration.showNotification(notification.title, {
      body: notification.body,
      icon: '/icon-192.png',
      tag: payload.data?.notificationId ?? notification.tag,
      data: { page: payload.data?.page },
    }),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const page = event.notification.data?.page
  event.waitUntil(
    self.clients.openWindow(
      `/${['today', 'shifts', 'history', 'work', 'more', 'employees'].includes(page) ? `#${page}` : ''}`,
    ),
  )
})
