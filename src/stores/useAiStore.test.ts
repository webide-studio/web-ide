import { beforeEach, describe, expect, it, vi } from 'vitest'

const runIdeAiAgent = vi.hoisted(() => vi.fn())
vi.mock('../services/ideAiAgent', () => ({ runIdeAiAgent }))

import { useAiStore } from './useAiStore'

describe('AI store request lifecycle', () => {
  beforeEach(() => {
    runIdeAiAgent.mockReset()
    useAiStore.setState({
      providers: [{ id: 'provider', name: 'Test', protocol: 'openai-compatible', baseUrl: 'https://api.example.test/v1', model: 'model-a' }],
      activeProviderId: 'provider', keys: { provider: 'key' }, messages: [], isResponding: false, requestController: null, activeToolCall: null, pendingToolCall: null,
    })
  })

  it('cancels an in-flight generation without adding an assistant message', async () => {
    let rejectRequest: (reason?: unknown) => void = () => {}
    runIdeAiAgent.mockImplementation((_: unknown, __: unknown, ___: unknown, options: { signal: AbortSignal }) => new Promise((_, reject) => {
      rejectRequest = reject
      options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    }))
    const promise = useAiStore.getState().send('Hello')
    expect(useAiStore.getState().messages).toHaveLength(1)
    useAiStore.getState().cancel()
    rejectRequest()
    await expect(promise).resolves.toBeUndefined()
    expect(useAiStore.getState()).toMatchObject({ isResponding: false, requestController: null })
    expect(useAiStore.getState().messages).toHaveLength(1)
  })
})
