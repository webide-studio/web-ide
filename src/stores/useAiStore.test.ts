import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const runIdeAiAgent = vi.hoisted(() => vi.fn())
vi.mock('../services/ideAiAgent', () => ({ runIdeAiAgent }))

import { loadSecrets } from '../services/secretStore'
import { readFakeOpfsFile, resetFakeOpfs } from '../test/fakeOpfs'
import { loadKeys, useAiStore } from './useAiStore'
import { useIdeStore } from './ide'
import type { AiConversation } from '../types/ai'

function seedConversation(id: string, workspaceId = 'default') {
  const conversation: AiConversation = { id, workspaceId, title: '', messages: [], createdAt: 1, updatedAt: 1 }
  useAiStore.setState((state) => ({
    conversations: [...state.conversations, conversation],
    activeByWorkspace: { ...state.activeByWorkspace, [workspaceId]: id },
  }))
  return conversation
}

function resetStore() {
  useIdeStore.setState({
    workspaces: [
      { id: 'default', name: '', createdAt: 1 },
      { id: 'ws-other', name: 'Other', createdAt: 2 },
    ],
    activeWorkspaceId: 'default',
  })
  useAiStore.setState({
    providers: [
      {
        id: 'provider',
        name: 'Test',
        protocol: 'openai-compatible',
        baseUrl: 'https://api.example.test/v1',
        model: 'model-a',
      },
    ],
    activeProviderId: 'provider',
    keys: { provider: 'key' },
    conversations: [],
    activeByWorkspace: {},
    agentMode: 'normal',
    isResponding: false,
    requestController: null,
    activeToolCall: null,
    pendingToolCall: null,
    pendingQuestion: null,
  })
}

describe('AI store request lifecycle', () => {
  beforeEach(() => {
    runIdeAiAgent.mockReset()
    localStorage.clear()
    resetFakeOpfs()
    resetStore()
  })

  it('defaults to normal agent mode', () => {
    expect(useAiStore.getState().agentMode).toBe('normal')
  })

  it('persists the chosen agent mode', () => {
    useAiStore.getState().setAgentMode('yolo')
    expect(JSON.parse(localStorage.getItem('web-ide-ai-agent-mode') ?? '""')).toBe('yolo')
    expect(useAiStore.getState().agentMode).toBe('yolo')
    useAiStore.getState().setAgentMode('normal')
    expect(useAiStore.getState().agentMode).toBe('normal')
  })

  it('persists provider API keys encrypted and clears them when the provider is removed', async () => {
    useAiStore
      .getState()
      .upsertProvider(
        {
          id: 'provider-persist',
          name: 'Test',
          protocol: 'openai-compatible',
          baseUrl: 'https://api.example.test/v1',
          model: 'model-a',
        },
        'secret-key',
      )
    await vi.waitFor(async () => {
      const raw = readFakeOpfsFile('web-ide-secrets', 'web-ide-ai-keys') ?? ''
      expect(raw).not.toBe('')
      expect(raw).not.toContain('secret-key')
      await expect(loadSecrets('web-ide-ai-keys')).resolves.toEqual({
        provider: 'key',
        'provider-persist': 'secret-key',
      })
    })
    useAiStore.getState().removeProvider('provider-persist')
    await vi.waitFor(async () => {
      await expect(loadSecrets('web-ide-ai-keys')).resolves.toEqual({ provider: 'key' })
    })
  })

  it('ignores legacy plaintext persisted API keys and clears the artifact', async () => {
    localStorage.setItem('web-ide-ai-keys', JSON.stringify({ a: 'key-a', b: 42 }))
    await expect(loadKeys()).resolves.toEqual({})
    expect(localStorage.getItem('web-ide-ai-keys')).toBeNull()
  })

  it('creates conversations inside the current workspace group', () => {
    const first = useAiStore.getState().newConversation()
    expect(useAiStore.getState().activeByWorkspace.default).toBe(first)
    useIdeStore.setState({ activeWorkspaceId: 'ws-other' })
    const other = useAiStore.getState().newConversation()
    const state = useAiStore.getState()
    expect(state.activeByWorkspace['ws-other']).toBe(other)
    // Switching back restores the first group's active session.
    useIdeStore.setState({ activeWorkspaceId: 'default' })
    expect(useAiStore.getState().activeByWorkspace.default).toBe(first)
    expect(state.conversations.find((item) => item.id === other)?.workspaceId).toBe('ws-other')
  })

  it('auto-titles a conversation from its first user message', async () => {
    runIdeAiAgent.mockResolvedValue({ content: 'ok', thinking: '' })
    await useAiStore.getState().send('Help me plan the week')
    const conversation = useAiStore.getState().conversations[0]
    expect(conversation.workspaceId).toBe('default')
    expect(conversation.title).toBe('Help me plan the week')
    expect(localStorage.getItem('web-ide-ai-sessions')).toContain('Help me plan the week')
  })

  it('routes sends into the active conversation and streams deltas into it', async () => {
    seedConversation('chat-a')
    let midStream: { content?: string; thinking?: string } | undefined
    runIdeAiAgent.mockImplementation(
      async (
        _provider: unknown,
        _key: unknown,
        history: unknown[],
        options: { onStreamDelta?: (delta: { text?: string; thinking?: string }) => void },
      ) => {
        options.onStreamDelta?.({ thinking: 'ponder' })
        options.onStreamDelta?.({ text: 'Hel' })
        const conversation = useAiStore.getState().conversations.find((item) => item.id === 'chat-a')
        midStream = conversation?.messages.at(-1)
        options.onStreamDelta?.({ text: 'lo' })
        expect(history.at(-1)).toMatchObject({ role: 'user', content: 'hi' })
        return { content: 'Hello', thinking: 'ponder' }
      },
    )
    await useAiStore.getState().send('hi')
    expect(midStream).toMatchObject({ role: 'assistant', content: 'Hel', thinking: 'ponder' })
    const reply = useAiStore
      .getState()
      .conversations.find((item) => item.id === 'chat-a')
      ?.messages.at(-1)
    expect(reply).toMatchObject({ role: 'assistant', content: 'Hello', thinking: 'ponder' })
  })

  it('asks for approval on risky actions in normal mode while ordinary edits pass', async () => {
    seedConversation('chat-a')
    const decisions: boolean[] = []
    runIdeAiAgent.mockImplementation(
      async (
        _provider: unknown,
        _key: unknown,
        _history: unknown,
        options: {
          approveTool: (call: {
            id: string
            name: string
            input: Record<string, never>
            destructive: boolean
          }) => Promise<boolean>
        },
      ) => {
        decisions.push(
          await options.approveTool({ id: 'r', name: 'workspace_read_file', input: {}, destructive: false }),
        )
        const risky = options.approveTool({ id: 'w', name: 'workspace_write_file', input: {}, destructive: true })
        expect(useAiStore.getState().pendingToolCall).toMatchObject({ name: 'workspace_write_file' })
        useAiStore.getState().resolveToolApproval(true)
        decisions.push(await risky)
        return { content: 'ok', thinking: '' }
      },
    )
    await useAiStore.getState().send('hi')
    expect(decisions).toEqual([true, true])
  })

  it('requires approval for every action in safe mode', async () => {
    useAiStore.setState({ agentMode: 'safe' })
    seedConversation('chat-a')
    let decision = true
    runIdeAiAgent.mockImplementation(
      async (
        _provider: unknown,
        _key: unknown,
        _history: unknown,
        options: {
          approveTool: (call: {
            id: string
            name: string
            input: Record<string, never>
            destructive: boolean
          }) => Promise<boolean>
        },
      ) => {
        const pending = options.approveTool({ id: 'r', name: 'workspace_read_file', input: {}, destructive: false })
        expect(useAiStore.getState().pendingToolCall).toMatchObject({ name: 'workspace_read_file' })
        useAiStore.getState().resolveToolApproval(false)
        decision = await pending
        return { content: 'ok', thinking: '' }
      },
    )
    await useAiStore.getState().send('hi')
    expect(decision).toBe(false)
  })

  it('runs every action automatically in yolo mode', async () => {
    useAiStore.setState({ agentMode: 'yolo' })
    seedConversation('chat-a')
    const decisions: boolean[] = []
    runIdeAiAgent.mockImplementation(
      async (
        _provider: unknown,
        _key: unknown,
        _history: unknown,
        options: {
          approveTool: (call: {
            id: string
            name: string
            input: Record<string, never>
            destructive: boolean
          }) => Promise<boolean>
        },
      ) => {
        decisions.push(
          await options.approveTool({ id: 'r', name: 'workspace_read_file', input: {}, destructive: false }),
        )
        decisions.push(
          await options.approveTool({ id: 'w', name: 'workspace_write_file', input: {}, destructive: true }),
        )
        return { content: 'ok', thinking: '' }
      },
    )
    await useAiStore.getState().send('hi')
    expect(decisions).toEqual([true, true])
    expect(useAiStore.getState().pendingToolCall).toBeNull()
  })

  it('cancels an in-flight generation keeping only what streamed', async () => {
    seedConversation('chat-a')
    let rejectRequest: (reason?: unknown) => void = () => {}
    runIdeAiAgent.mockImplementation(
      (_: unknown, __: unknown, ___: unknown, options: { signal: AbortSignal }) =>
        new Promise((_, reject) => {
          rejectRequest = reject
          options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
        }),
    )
    const promise = useAiStore.getState().send('Hello')
    expect(useAiStore.getState().conversations.find((item) => item.id === 'chat-a')?.messages).toHaveLength(2)
    useAiStore.getState().cancel()
    rejectRequest()
    await expect(promise).resolves.toBeUndefined()
    expect(useAiStore.getState()).toMatchObject({ isResponding: false, requestController: null })
    const messages = useAiStore.getState().conversations.find((item) => item.id === 'chat-a')?.messages ?? []
    expect(messages.map((message) => message.role)).toEqual(['user'])
  })

  it('pauses ask_user_question until the user answers', async () => {
    seedConversation('chat-a')
    let outcome: { answer: string } | null | undefined
    runIdeAiAgent.mockImplementation(
      async (
        _provider: unknown,
        _key: unknown,
        _history: unknown,
        options: {
          askUser?: (payload: { question: string; options: string[]; allowFreeText: boolean }) => Promise<{
            answer: string
          } | null>
        },
      ) => {
        outcome = await options.askUser?.({
          question: 'Which storage backend?',
          options: ['OPFS', 'IndexedDB'],
          allowFreeText: true,
        })
        return { content: 'done', thinking: '' }
      },
    )
    const pending = useAiStore.getState().send('please decide')
    await vi.waitFor(() => {
      expect(useAiStore.getState().pendingQuestion).toMatchObject({ question: 'Which storage backend?' })
    })
    useAiStore.getState().resolvePendingQuestion('IndexedDB')
    await pending
    expect(outcome).toEqual({ answer: 'IndexedDB' })
    expect(useAiStore.getState().pendingQuestion).toBeNull()
  })

  it('lets the user dismiss a question, which resolves it as null', async () => {
    seedConversation('chat-a')
    let outcome: { answer: string } | null | undefined
    runIdeAiAgent.mockImplementation(
      async (
        _provider: unknown,
        _key: unknown,
        _history: unknown,
        options: {
          askUser?: (payload: { question: string }) => Promise<{ answer: string } | null>
        },
      ) => {
        outcome = (await options.askUser?.({ question: 'Proceed without tests?' })) ?? null
        return { content: 'ok', thinking: '' }
      },
    )
    const pending = useAiStore.getState().send('hi')
    await vi.waitFor(() => {
      expect(useAiStore.getState().pendingQuestion).not.toBeNull()
    })
    useAiStore.getState().resolvePendingQuestion(null)
    await pending
    expect(outcome).toBeNull()
    expect(useAiStore.getState().pendingQuestion).toBeNull()
  })

  it('clears a pending question when the generation is cancelled', async () => {
    seedConversation('chat-a')
    runIdeAiAgent.mockImplementation(
      (
        _provider: unknown,
        _key: unknown,
        _history: unknown,
        options: {
          signal: AbortSignal
          askUser?: (payload: { question: string }) => Promise<{ answer: string } | null>
        },
      ) =>
        new Promise((_resolve, reject) => {
          void options.askUser?.({ question: 'Still there?' }).catch(() => {})
          options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
        }),
    )
    const promise = useAiStore.getState().send('hi')
    await vi.waitFor(() => {
      expect(useAiStore.getState().pendingQuestion).not.toBeNull()
    })
    useAiStore.getState().cancel()
    await expect(promise).resolves.toBeUndefined()
    expect(useAiStore.getState().pendingQuestion).toBeNull()
  })

  it('keeps partially streamed output when a generation is cancelled', async () => {
    seedConversation('chat-a')
    runIdeAiAgent.mockImplementation(
      async (
        _provider: unknown,
        _key: unknown,
        _history: unknown,
        options: { signal: AbortSignal; onStreamDelta?: (delta: { text?: string }) => void },
      ) =>
        new Promise((_resolve, reject) => {
          options.onStreamDelta?.({ text: 'partial' })
          options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
        }),
    )
    const promise = useAiStore.getState().send('hi')
    useAiStore.getState().cancel()
    await expect(promise).resolves.toBeUndefined()
    const messages = useAiStore.getState().conversations.find((item) => item.id === 'chat-a')?.messages ?? []
    expect(messages.map((message) => message.role)).toEqual(['user', 'assistant'])
    expect(messages.at(-1)).toMatchObject({ content: 'partial' })
  })

  it('drops the empty assistant placeholder when the request fails', async () => {
    seedConversation('chat-a')
    runIdeAiAgent.mockRejectedValue(new Error('requestFailed'))
    await expect(useAiStore.getState().send('hi')).rejects.toThrow('requestFailed')
    const messages = useAiStore.getState().conversations.find((item) => item.id === 'chat-a')?.messages ?? []
    expect(messages.map((message) => message.role)).toEqual(['user'])
    expect(useAiStore.getState().isResponding).toBe(false)
  })

  it('deletes a conversation and repoints the group to its most recent one', () => {
    seedConversation('chat-old')
    seedConversation('chat-new')
    useAiStore.setState((state) => ({
      conversations: state.conversations.map((item) =>
        item.id === 'chat-new' ? { ...item, updatedAt: item.updatedAt + 10 } : item,
      ),
    }))
    useAiStore.getState().deleteConversation('chat-new')
    const state = useAiStore.getState()
    expect(state.conversations.map((item) => item.id)).toEqual(['chat-old'])
    expect(state.activeByWorkspace.default).toBe('chat-old')
    useAiStore.getState().deleteConversation('chat-old')
    expect(useAiStore.getState().activeByWorkspace.default).toBeUndefined()
  })

  it('clears the active conversation of the current workspace only', () => {
    seedConversation('chat-a')
    useAiStore.setState((state) => ({
      conversations: state.conversations.map((item) =>
        item.id === 'chat-a' ? { ...item, messages: [{ id: 'u1', role: 'user', content: 'hi' }] } : item,
      ),
    }))
    useIdeStore.setState({ activeWorkspaceId: 'ws-other' })
    useAiStore.getState().newConversation()
    const otherId = useAiStore.getState().activeByWorkspace['ws-other']!
    useAiStore.setState((state) => ({
      conversations: state.conversations.map((item) =>
        item.id === otherId ? { ...item, messages: [{ id: 'u2', role: 'user', content: 'yo' }] } : item,
      ),
    }))
    useAiStore.getState().clearMessages()
    expect(useAiStore.getState().conversations.find((item) => item.id === otherId)?.messages).toHaveLength(0)
    expect(useAiStore.getState().conversations.find((item) => item.id === 'chat-a')?.messages).toHaveLength(1)
    useIdeStore.setState({ activeWorkspaceId: 'default' })
    useAiStore.getState().clearMessages()
    expect(useAiStore.getState().conversations.find((item) => item.id === 'chat-a')?.messages).toHaveLength(0)
  })

  it('purges the whole conversation group when its workspace is deleted', () => {
    seedConversation('chat-a')
    seedConversation('chat-b', 'ws-other')
    useIdeStore.setState({ activeWorkspaceId: 'ws-other' })
    useAiStore.getState().selectConversation('chat-b') // persists the group pointer
    useIdeStore.setState({ activeWorkspaceId: 'default' })

    useAiStore.getState().purgeWorkspace('ws-other')
    const state = useAiStore.getState()
    expect(state.conversations.map((item) => item.id)).toEqual(['chat-a'])
    expect(state.activeByWorkspace['ws-other']).toBeUndefined()
    expect(state.activeByWorkspace.default).toBe('chat-a')

    // Purging an unknown workspace is a no-op.
    useAiStore.getState().purgeWorkspace('ws-missing')
    expect(useAiStore.getState().conversations.map((item) => item.id)).toEqual(['chat-a'])
  })
})
