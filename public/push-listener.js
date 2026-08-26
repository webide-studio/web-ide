const DEFAULT_ICON = '/icons/pwa-192x192.png'
const DEFAULT_BADGE = '/icons/pwa-maskable-192x192.png'

function clamp(value, max) {
  return typeof value === 'string' && value ? value.slice(0, max) : undefined
}

self.addEventListener('push', (event) => {
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = { body: event.data ? event.data.text() : undefined }
  }
  const title = clamp(payload.title, 200) || 'Web IDE'
  event.waitUntil(
    self.registration.showNotification(title, {
      body: clamp(payload.body, 500),
      tag: clamp(payload.tag, 100),
      icon: DEFAULT_ICON,
      badge: DEFAULT_BADGE,
      data: { url: clamp(payload.url, 2000) },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const data = event.notification.data || {}
  const target = typeof data.url === 'string' && data.url ? data.url : '/'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) return client.focus()
      }
      return self.clients.openWindow(target)
    }),
  )
})
