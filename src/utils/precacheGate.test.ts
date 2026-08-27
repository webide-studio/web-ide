import { afterEach, describe, expect, it, vi } from 'vitest'
import { countPrecacheEntries, watchPrecache } from './precacheGate'

const SW_SOURCE = `const manifest = [{"url":"/index.html","revision":"a"},{"url":"/assets/app.js","revision":"b"},{"url":"/assets/index.css","revision":"c"}];`

describe('precache gate', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('counts every unique url declared in the service worker script', async () => {
    const source = `const m = [{"url":"/index.html","revision":"a"},{"url":"/assets/app.js","revision":"b"},{"url":"/assets/index.css","revision":"c"},{"url":"/index.html","revision":"d"}];`
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(source, { status: 200 })))
    await expect(countPrecacheEntries()).resolves.toBe(3)
  })

  it('finishes when every manifest entry is cached even before the worker activates', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(SW_SOURCE, { status: 200 })))
    const cacheUrls = ['https://localhost/index.html', 'https://localhost/assets/app.js']
    vi.stubGlobal('caches', {
      keys: vi.fn().mockResolvedValue(['workbox-precache-v2-http://localhost/']),
      open: vi.fn().mockResolvedValue({
        keys: vi.fn().mockImplementation(async () => cacheUrls.map((url) => new Request(url))),
      }),
    })
    const registration: Record<string, unknown> = { installing: { state: 'installing' } }
    vi.stubGlobal('navigator', {
      ...globalThis.navigator,
      serviceWorker: {
        getRegistration: vi.fn().mockResolvedValue(registration),
      },
    })

    const updates: Array<Record<string, unknown>> = []
    const stop = watchPrecache((phase) => updates.push({ ...phase }))
    await vi.waitFor(() => expect(updates[0]).toMatchObject({ kind: 'downloading', cached: 2, total: 3 }))

    // `active` never flips on this session, but the payload is fully on disk.
    cacheUrls.push('https://localhost/assets/index.css')
    await vi.waitFor(() => expect(updates.at(-1)).toEqual({ kind: 'skipped' }))
    stop()
  })

  it('lets the visitor through instead of locking them out when the download stalls', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(SW_SOURCE, { status: 200 })))
    vi.stubGlobal('caches', {
      keys: vi.fn().mockResolvedValue(['workbox-precache-v2-http://localhost/']),
      open: vi.fn().mockResolvedValue({ keys: vi.fn().mockResolvedValue([]) }),
    })
    const registration: Record<string, unknown> = { installing: { state: 'installing' } }
    vi.stubGlobal('navigator', {
      ...globalThis.navigator,
      serviceWorker: {
        getRegistration: vi.fn().mockResolvedValue(registration),
      },
    })

    const updates: Array<Record<string, unknown>> = []
    const stop = watchPrecache((phase) => updates.push({ ...phase }))
    await vi.advanceTimersByTimeAsync(120_000)

    expect(updates.at(-1)).toEqual({ kind: 'skipped' })
    stop()
    vi.useRealTimers()
  })

  it('reports incremental progress while the worker installs and finishes when complete', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(SW_SOURCE, { status: 200 })))
    const cacheUrls = ['https://localhost/index.html', 'https://localhost/assets/app.js']
    vi.stubGlobal('caches', {
      keys: vi.fn().mockResolvedValue(['workbox-precache-v2-http://localhost/']),
      open: vi.fn().mockResolvedValue({
        keys: vi.fn().mockImplementation(async () => cacheUrls.map((url) => new Request(url))),
      }),
    })
    const registration: Record<string, unknown> = { installing: { state: 'installing' } }
    vi.stubGlobal('navigator', {
      ...globalThis.navigator,
      serviceWorker: {
        getRegistration: vi.fn().mockImplementation(async () => registration),
      },
    })

    const updates: Array<Record<string, unknown>> = []
    const stop = watchPrecache((phase) => updates.push({ ...phase }))
    // Let the first tick run before the install payload lands.
    await vi.waitFor(() => expect(updates[0]).toMatchObject({ kind: 'downloading', cached: 2, total: 3 }))

    cacheUrls.push('https://localhost/assets/index.css')
    ;(registration as { active?: unknown }).active = { state: 'activated' }
    await vi.waitFor(() => expect(updates.at(-1)).toEqual({ kind: 'skipped' }))
    stop()
  })

  it('fails instead of waiting forever when service worker registration never starts', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('navigator', {
      ...globalThis.navigator,
      serviceWorker: {
        getRegistration: vi.fn().mockResolvedValue(undefined),
      },
    })

    const updates: Array<Record<string, unknown>> = []
    const stop = watchPrecache((phase) => updates.push({ ...phase }))
    await vi.advanceTimersByTimeAsync(15_000)

    expect(updates.at(-1)).toEqual({ kind: 'failed' })
    stop()
    vi.useRealTimers()
  })
})
