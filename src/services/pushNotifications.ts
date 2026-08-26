export type PushState = 'unsupported' | 'denied' | 'unconfigured' | 'idle' | 'active'

function base64UrlFromBytes(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function urlBase64ToUint8Array(value: string) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
  const binary = atob(padded)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

// Only https workers are accepted so the browser does not leak subscriptions
// over plaintext connections during development misconfigurations.
function workerBase(workerUrl: string) {
  const base = workerUrl.trim().replace(/\/+$/, '')
  if (!base) throw new Error('workerRequired')
  const url = new URL(base)
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
    throw new Error('workerInvalid')
  }
  return base
}

function requirePushSupport() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    throw new Error('unsupported')
  }
}

async function currentSubscription() {
  const registration = await navigator.serviceWorker.getRegistration()
  return (await registration?.pushManager.getSubscription()) ?? null
}

function bytesFromBufferSource(value: BufferSource): Uint8Array {
  if (value instanceof ArrayBuffer) return new Uint8Array(value)
  const view = value as ArrayBufferView
  return new Uint8Array(view.buffer as ArrayBuffer, view.byteOffset, view.byteLength)
}

function applicationServerKeyMatches(subscription: PushSubscription, publicKey: string) {
  const key = subscription.options.applicationServerKey
  if (!key) return false
  return base64UrlFromBytes(bytesFromBufferSource(key)) === publicKey
}

export async function getPushState(workerUrl = ''): Promise<PushState> {
  try {
    requirePushSupport()
    if (Notification.permission === 'denied') return 'denied'
    if (await currentSubscription()) return 'active'
  } catch {
    return 'unsupported'
  }
  return workerUrl.trim() ? 'idle' : 'unconfigured'
}

async function fetchPublicKey(base: string) {
  const response = await fetch(`${base}/vapid-public-key`)
  if (!response.ok) throw new Error('network')
  const payload = (await response.json()) as { publicKey?: unknown }
  if (typeof payload.publicKey !== 'string' || !payload.publicKey) throw new Error('network')
  return payload.publicKey
}

export async function enablePushNotifications(workerUrl: string): Promise<PushState> {
  requirePushSupport()
  const base = workerBase(workerUrl)
  if (Notification.permission === 'denied') throw new Error('permission')
  const publicKey = await fetchPublicKey(base)

  const registration = await navigator.serviceWorker.ready
  const existing = await registration.pushManager.getSubscription()
  if (existing && applicationServerKeyMatches(existing, publicKey)) return 'active'
  if (existing) await existing.unsubscribe()
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey),
  })
  const stored = await fetch(`${base}/subscribe`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(subscription.toJSON()),
  })
  if (!stored.ok) {
    await subscription.unsubscribe().catch(() => undefined)
    throw new Error('network')
  }
  return 'active'
}

export async function disablePushNotifications(workerUrl = ''): Promise<PushState> {
  requirePushSupport()
  const subscription = await currentSubscription()
  if (subscription) {
    try {
      await fetch(`${workerBase(workerUrl)}/unsubscribe`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      })
    } catch {
      /* the local unsubscribe below still applies */
    }
    await subscription.unsubscribe()
  }
  return workerUrl.trim() ? 'idle' : 'unconfigured'
}
