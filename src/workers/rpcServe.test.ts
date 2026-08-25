import { afterEach, describe, expect, it, vi } from 'vitest'
import { serveRpc } from './rpc'

const postMessage = vi.fn()

describe('serveRpc（Worker 侧信封协议）', () => {
  afterEach(() => {
    postMessage.mockClear()
    vi.restoreAllMocks()
  })

  function install() {
    vi.spyOn(window, 'postMessage').mockImplementation(postMessage as unknown as typeof window.postMessage)
    serveRpc({
      ping: async ({ msg }: { msg: string }) => `pong:${msg}`,
      boom: () => {
        throw new Error('kaboom')
      },
    })
  }

  const send = (data: unknown) => window.dispatchEvent(new MessageEvent('message', { data }))

  it('wraps successful results in the standardized envelope', async () => {
    install()
    send({ id: 1, method: 'ping', payload: { msg: 'hi' } })
    await vi.waitFor(() =>
      expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ id: 1, ok: true, result: 'pong:hi' })),
    )
  })

  it('reports unsupported methods as structured errors', async () => {
    install()
    send({ id: 2, method: 'nope' })
    await vi.waitFor(() => {
      const call = postMessage.mock.calls.find(([payload]) => (payload as { id: number }).id === 2)?.[0] as
        { ok: boolean; error?: string } | undefined
      expect(call?.ok).toBe(false)
      expect(call?.error).toContain('unsupported rpc method: nope')
    })
  })

  it('converts handler exceptions into error envelopes', async () => {
    install()
    send({ id: 3, method: 'boom' })
    await vi.waitFor(() =>
      expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ id: 3, ok: false, error: 'kaboom' })),
    )
  })
})
