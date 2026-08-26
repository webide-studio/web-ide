/**
 * First-run asset gate: the whole app ships as a workbox precache (~22 MB).
 * While the service worker installs that payload we show a download page with
 * real progress instead of letting the user into a half-cached app.
 */

const PRECACHE_POLL_INTERVAL = 250;

export type DownloadPhase =
  | { kind: "checking" }
  | { kind: "skipped" }
  | { kind: "downloading"; cached: number; total: number }
  | { kind: "failed" };

/** Count the precache entries declared in the generated service worker script. */
export async function countPrecacheEntries(swUrl = "sw.js"): Promise<number> {
  const response = await fetch(swUrl, { cache: "no-store" });
  if (!response.ok) throw new Error(`sw script unavailable: ${response.status}`);
  const source = await response.text();
  return (source.match(/"url"\s*:/g) ?? []).length;
}

async function readPrecacheCacheSize(): Promise<number> {
  const names = await caches.keys();
  const urls = new Set<string>();
  for (const name of names) {
    if (!/^workbox-precache/i.test(name)) continue;
    const cache = await caches.open(name);
    for (const request of await cache.keys()) {
      // Strip the `?__WB_REVISION__=` query so re-revised entries stay comparable.
      urls.add(new URL(request.url).pathname);
    }
  }
  return urls.size;
}

export function shouldShowGate(): boolean {
  if (!import.meta.env.PROD) return false;
  if (!("serviceWorker" in navigator)) return false;
  // A controller means this session is already driven by a installed worker;
  // version updates go through the regular PWA update prompt instead.
  return !navigator.serviceWorker.controller;
}

export function watchPrecache(onUpdate: (phase: DownloadPhase) => void): () => void {
  let stopped = false;
  let total: number | null = null;

  const fail = () => {
    if (!stopped) onUpdate({ kind: "failed" });
  };

  const tick = async () => {
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) {
        // Registration is kicked off by the PWA hooks shortly after mount.
        onUpdate({ kind: "checking" });
        return;
      }
      if (!registration.installing && !registration.waiting && !registration.active) {
        onUpdate({ kind: "checking" });
        return;
      }
      total ??= await countPrecacheEntries();
      if (total <= 0) {
        onUpdate({ kind: "skipped" });
        stopped = true;
        return;
      }
      const cached = Math.min(await readPrecacheCacheSize(), total);
      if (cached >= total && registration.active) {
        onUpdate({ kind: "skipped" });
        stopped = true;
        return;
      }
      onUpdate({ kind: "downloading", cached, total });
    } catch {
      fail();
    }
  };

  void tick();
  const timer = window.setInterval(() => void tick(), PRECACHE_POLL_INTERVAL);
  return () => {
    stopped = true;
    window.clearInterval(timer);
  };
}
