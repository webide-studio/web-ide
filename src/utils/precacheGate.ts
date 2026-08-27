/**
 * First-run asset gate: the whole app ships as a workbox precache (~22 MB).
 * While the service worker installs that payload we show a download page with
 * real progress instead of letting the user into a half-cached app.
 */

const PRECACHE_POLL_INTERVAL = 250
const PRECACHE_START_TIMEOUT = 15_000
// A stalled or throttled install must not lock the user out of the app. Once
// this much wall time has passed the gate lets them in regardless; the worker
// keeps installing in the background.
const PRECACHE_DOWNLOAD_TIMEOUT = 120_000

export type DownloadPhase =
  | { kind: 'checking' }
  | { kind: 'skipped' }
  | { kind: 'downloading'; cached: number; total: number }
  | { kind: 'failed' }

/**
 * Count the precache entries declared in the generated service worker script.
 * Entries are deduplicated by pathname, mirroring `readPrecacheCacheSize`, so a
 * URL listed with several revisions can never inflate the total past what the
 * cache will ever hold.
 */
export async function countPrecacheEntries(swUrl = 'sw.js'): Promise<number> {
  const response = await fetch(swUrl, { cache: 'no-store' })
  if (!response.ok) throw new Error(`sw script unavailable: ${response.status}`)
  const source = await response.text()
  const urls = new Set<string>()
  for (const match of source.matchAll(/"url"\s*:\s*"([^"]+)"/g)) {
    try {
      urls.add(new URL(match[1], globalThis.location.origin).pathname)
    } catch {
      // malformed entries are not part of the deliverable
    }
  }
  return urls.size
}

async function readPrecacheCacheSize(): Promise<number> {
  const names = await caches.keys()
  const urls = new Set<string>()
  for (const name of names) {
    if (!/^workbox-precache/i.test(name)) continue
    const cache = await caches.open(name)
    for (const request of await cache.keys()) {
      // Strip the `?__WB_REVISION__=` query so re-revised entries stay comparable.
      urls.add(new URL(request.url).pathname)
    }
  }
  return urls.size
}

export function shouldShowGate(): boolean {
  if (!import.meta.env.PROD) return false
  if (!('serviceWorker' in navigator)) return false
  // A controller means this session is already driven by a installed worker;
  // version updates go through the regular PWA update prompt instead.
  return !navigator.serviceWorker.controller
}

export function watchPrecache(onUpdate: (phase: DownloadPhase) => void): () => void {
  let stopped = false
  let ticking = false
  let total: number | null = null
  const startedAt = Date.now()

  const finish = (phase: Extract<DownloadPhase, { kind: 'failed' | 'skipped' }>) => {
    if (stopped) return
    stopped = true
    window.clearInterval(timer)
    onUpdate(phase)
  }

  const fail = () => finish({ kind: 'failed' })

  const tick = async () => {
    if (stopped || ticking) return
    ticking = true
    try {
      const registration = await navigator.serviceWorker.getRegistration()
      if (stopped) return
      if (!registration) {
        // Registration is kicked off by PwaUpdatePrompt shortly after mount.
        // Do not strand first-time visitors forever if registration never starts.
        if (Date.now() - startedAt >= PRECACHE_START_TIMEOUT) return fail()
        onUpdate({ kind: 'checking' })
        return
      }
      if (!registration.installing && !registration.waiting && !registration.active) {
        if (Date.now() - startedAt >= PRECACHE_START_TIMEOUT) return fail()
        onUpdate({ kind: 'checking' })
        return
      }
      total ??= await countPrecacheEntries()
      if (stopped) return
      if (total <= 0) {
        finish({ kind: 'skipped' })
        return
      }
      const cached = Math.min(await readPrecacheCacheSize(), total)
      if (cached >= total) {
        // Every manifest entry is on disk. Do not wait for the worker to flip
        // to `active`; activation is invisible to the user and can lag on
        // mobile, which would leave a fully-downloaded gate at 100% forever.
        finish({ kind: 'skipped' })
        return
      }
      // Never strand the visitor on a stalled install. The gate is a courtesy,
      // not a lock: after the generous window the app is usable anyway and the
      // worker keeps streaming the remainder in the background.
      if (Date.now() - startedAt >= PRECACHE_DOWNLOAD_TIMEOUT) {
        finish({ kind: 'skipped' })
        return
      }
      onUpdate({ kind: 'downloading', cached, total })
    } catch {
      fail()
    } finally {
      ticking = false
    }
  }

  const timer = window.setInterval(() => void tick(), PRECACHE_POLL_INTERVAL)
  void tick()
  return () => {
    stopped = true
    window.clearInterval(timer)
  }
}
