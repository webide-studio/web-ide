import { create } from 'zustand'
import type { AiAgentMode, AiConversation, AiMessage, AiProvider, AiToolCall } from '../types/ai'
import { runIdeAiAgent } from '../services/ideAiAgent'
import type { AskUserPayload } from '../services/agent'
import { loadSecrets, saveSecrets } from '../services/secretStore'
import { useIdeStore } from './ide'

const storageKey = 'web-ide-ai-providers'
const keysStorageKey = 'web-ide-ai-keys'
const sessionsStorageKey = 'web-ide-ai-sessions'
const agentModeKey = 'web-ide-ai-agent-mode'
const agentModes: AiAgentMode[] = ['safe', 'normal', 'yolo']
const maxStoredConversations = 100
const maxTitleLength = 42

const createId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`
function loadProviders() {
  try {
    return JSON.parse(localStorage.getItem(storageKey) ?? '[]') as AiProvider[]
  } catch {
    return []
  }
}
function persist(providers: AiProvider[]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(providers))
  } catch {
    /* configuration persistence is optional */
  }
}
export async function loadKeys(): Promise<Record<string, string>> {
  const saved = await loadSecrets(keysStorageKey)
  const keys: Record<string, string> = {}
  for (const [id, key] of Object.entries(saved)) if (typeof key === 'string' && key) keys[id] = key
  return keys
}

// Key persistence is asynchronous (WebCrypto + IndexedDB): hydrate whatever is
// stored first, then serialize every write through the same promise chain so
// call order is preserved and no write races the initial hydration.
let keysQueue: Promise<unknown> = loadKeys()
  .then((keys) => {
    if (Object.keys(keys).length) useAiStore.setState({ keys })
  })
  .catch(() => {})

function persistKeys(keys: Record<string, string>) {
  keysQueue = keysQueue.then(() => saveSecrets(keysStorageKey, keys)).catch(() => {})
}
function loadAgentMode(): AiAgentMode {
  try {
    const mode = JSON.parse(localStorage.getItem(agentModeKey) ?? '"normal"')
    return agentModes.includes(mode) ? mode : 'normal'
  } catch {
    return 'normal'
  }
}
function persistAgentMode(mode: AiAgentMode) {
  try {
    localStorage.setItem(agentModeKey, JSON.stringify(mode))
  } catch {
    /* persistence is optional */
  }
}

type StoredSessions = { conversations?: unknown; activeByWorkspace?: unknown }

function isValidConversation(value: unknown): value is AiConversation {
  if (value === null || typeof value !== 'object') return false
  const candidate = value as Partial<AiConversation>
  return (
    typeof candidate.id === 'string' && typeof candidate.workspaceId === 'string' && Array.isArray(candidate.messages)
  )
}

function sanitizeConversation(conversation: AiConversation): AiConversation {
  const messages = conversation.messages
    .filter(
      (message): message is AiMessage =>
        Boolean(message) &&
        typeof message.content === 'string' &&
        (message.role === 'user' || message.role === 'assistant'),
    )
    .map((message) => ({
      id: String(message.id),
      role: message.role,
      content: message.content,
      ...(message.thinking ? { thinking: message.thinking } : {}),
    }))
  return {
    id: conversation.id,
    workspaceId: conversation.workspaceId,
    title: typeof conversation.title === 'string' ? conversation.title : '',
    messages,
    createdAt: Number(conversation.createdAt) || 0,
    updatedAt: Number(conversation.updatedAt) || 0,
  }
}

function loadSessions(): { conversations: AiConversation[]; activeByWorkspace: Record<string, string> } {
  try {
    const saved = JSON.parse(localStorage.getItem(sessionsStorageKey) ?? '') as StoredSessions
    const conversations = Array.isArray(saved.conversations)
      ? saved.conversations.filter(isValidConversation).map(sanitizeConversation)
      : []
    const validIds = new Set(conversations.map((item) => item.id))
    const activeByWorkspace: Record<string, string> = {}
    if (saved.activeByWorkspace && typeof saved.activeByWorkspace === 'object') {
      for (const [workspaceId, conversationId] of Object.entries(saved.activeByWorkspace)) {
        if (typeof conversationId === 'string' && validIds.has(conversationId))
          activeByWorkspace[workspaceId] = conversationId
      }
    }
    return { conversations, activeByWorkspace }
  } catch {
    return { conversations: [], activeByWorkspace: {} }
  }
}

function persistSessions(conversations: AiConversation[], activeByWorkspace: Record<string, string>) {
  try {
    const trimmed = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, maxStoredConversations)
    localStorage.setItem(sessionsStorageKey, JSON.stringify({ conversations: trimmed, activeByWorkspace }))
  } catch {
    /* session persistence is optional */
  }
}

function deriveTitle(text: string) {
  const trimmed = text.trim().replace(/\s+/g, ' ')
  return trimmed.length > maxTitleLength ? `${trimmed.slice(0, maxTitleLength)}…` : trimmed
}

let resolveToolApproval: ((approved: boolean) => void) | null = null
let resolvePendingQuestion: ((answer: string | null) => void) | null = null
type AiStore = {
  providers: AiProvider[]
  activeProviderId: string | null
  keys: Record<string, string>
  conversations: AiConversation[]
  activeByWorkspace: Record<string, string>
  agentMode: AiAgentMode
  isResponding: boolean
  requestController: AbortController | null
  activeToolCall: AiToolCall | null
  pendingToolCall: AiToolCall | null
  pendingQuestion: AskUserPayload | null
  upsertProvider: (provider: AiProvider, apiKey?: string) => void
  removeProvider: (id: string) => void
  selectProvider: (id: string) => void
  setAgentMode: (mode: AiAgentMode) => void
  clearAllKeys: () => void
  clearAllConversations: () => void
  newConversation: () => string
  selectConversation: (id: string) => void
  renameConversation: (id: string, title: string) => void
  deleteConversation: (id: string) => void
  purgeWorkspace: (workspaceId: string) => void
  clearMessages: () => void
  send: (content: string) => Promise<void>
  cancel: () => void
  resolveToolApproval: (approved: boolean) => void
  resolvePendingQuestion: (answer: string | null) => void
}
export const useAiStore = create<AiStore>((set, get) => ({
  providers: loadProviders(),
  activeProviderId: loadProviders()[0]?.id ?? null,
  keys: {},
  ...loadSessions(),
  agentMode: loadAgentMode(),
  isResponding: false,
  requestController: null,
  activeToolCall: null,
  pendingToolCall: null,
  pendingQuestion: null,
  upsertProvider: (provider, apiKey) =>
    set((state) => {
      const providers = [...state.providers.filter((item) => item.id !== provider.id), provider]
      const keys = apiKey === undefined ? state.keys : { ...state.keys, [provider.id]: apiKey }
      persist(providers)
      persistKeys(keys)
      return {
        providers,
        activeProviderId: provider.id,
        keys,
      }
    }),
  removeProvider: (id) =>
    set((state) => {
      const providers = state.providers.filter((item) => item.id !== id)
      persist(providers)
      const keys = { ...state.keys }
      delete keys[id]
      persistKeys(keys)
      return {
        providers,
        keys,
        activeProviderId: state.activeProviderId === id ? (providers[0]?.id ?? null) : state.activeProviderId,
      }
    }),
  selectProvider: (id) => set({ activeProviderId: id }),
  setAgentMode: (mode) => {
    persistAgentMode(mode)
    set({ agentMode: mode })
  },
  clearAllKeys: () => {
    persistKeys({})
    set({ keys: {} })
  },
  clearAllConversations: () => {
    persistSessions([], {})
    set({ conversations: [], activeByWorkspace: {} })
  },
  // Conversations are grouped per workspace; each group may hold many sessions.
  newConversation: () => {
    const workspaceId = useIdeStore.getState().activeWorkspaceId
    const conversation: AiConversation = {
      id: createId('chat'),
      workspaceId,
      title: '',
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    set((state) => ({
      conversations: [...state.conversations, conversation],
      activeByWorkspace: { ...state.activeByWorkspace, [workspaceId]: conversation.id },
    }))
    persistSessions(get().conversations, get().activeByWorkspace)
    return conversation.id
  },
  selectConversation: (id) => {
    const workspaceId = useIdeStore.getState().activeWorkspaceId
    const conversation = get().conversations.find((item) => item.id === id)
    if (!conversation || conversation.workspaceId !== workspaceId) return
    set((state) => ({ activeByWorkspace: { ...state.activeByWorkspace, [workspaceId]: id } }))
    persistSessions(get().conversations, get().activeByWorkspace)
  },
  renameConversation: (id, title) => {
    const trimmed = title.trim()
    if (!trimmed) return
    set((state) => ({
      conversations: state.conversations.map((item) =>
        item.id === id ? { ...item, title: trimmed, updatedAt: Date.now() } : item,
      ),
    }))
    persistSessions(get().conversations, get().activeByWorkspace)
  },
  deleteConversation: (id) => {
    const removed = get().conversations.find((item) => item.id === id)
    if (!removed) return
    set((state) => {
      const conversations = state.conversations.filter((item) => item.id !== id)
      const activeByWorkspace = { ...state.activeByWorkspace }
      if (activeByWorkspace[removed.workspaceId] === id) {
        const remaining = conversations
          .filter((item) => item.workspaceId === removed.workspaceId)
          .sort((a, b) => b.updatedAt - a.updatedAt)
        if (remaining.length) activeByWorkspace[removed.workspaceId] = remaining[0].id
        else delete activeByWorkspace[removed.workspaceId]
      }
      return { conversations, activeByWorkspace }
    })
    persistSessions(get().conversations, get().activeByWorkspace)
  },
  // Called when a workspace is deleted so its conversation group does not linger.
  purgeWorkspace: (workspaceId) => {
    const state = get()
    if (!state.conversations.some((item) => item.workspaceId === workspaceId)) {
      if (!(workspaceId in state.activeByWorkspace)) return
    }
    set((current) => {
      const conversations = current.conversations.filter((item) => item.workspaceId !== workspaceId)
      const activeByWorkspace = { ...current.activeByWorkspace }
      delete activeByWorkspace[workspaceId]
      return { conversations, activeByWorkspace }
    })
    persistSessions(get().conversations, get().activeByWorkspace)
  },
  clearMessages: () => {
    const workspaceId = useIdeStore.getState().activeWorkspaceId
    const id = get().activeByWorkspace[workspaceId]
    if (!id) return
    set((state) => ({
      conversations: state.conversations.map((item) =>
        item.id === id ? { ...item, title: '', messages: [], updatedAt: Date.now() } : item,
      ),
    }))
    persistSessions(get().conversations, get().activeByWorkspace)
  },
  cancel: () => {
    get().requestController?.abort()
    get().resolveToolApproval(false)
    get().resolvePendingQuestion(null)
  },
  resolveToolApproval: (approved) => {
    resolveToolApproval?.(approved)
    resolveToolApproval = null
    set({ pendingToolCall: null })
  },
  resolvePendingQuestion: (answer) => {
    resolvePendingQuestion?.(answer)
    resolvePendingQuestion = null
    set({ pendingQuestion: null })
  },
  send: async (content) => {
    if (get().isResponding) return
    const provider = get().providers.find((item) => item.id === get().activeProviderId)
    if (!provider) throw new Error('noProvider')
    const workspaceId = useIdeStore.getState().activeWorkspaceId
    const before = get()
    // Resolve (or lazily create) the active conversation of this workspace group.
    let conversation = before.conversations.find(
      (item) => item.id === before.activeByWorkspace[workspaceId] && item.workspaceId === workspaceId,
    )
    let conversations = before.conversations
    if (!conversation) {
      conversation = {
        id: createId('chat'),
        workspaceId,
        title: '',
        messages: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }
      conversations = [...conversations, conversation]
    }
    const history = [...conversation.messages]
    const userMessage: AiMessage = { id: createId('user'), role: 'user', content }
    const titled: AiConversation = {
      ...conversation,
      title: conversation.title || deriveTitle(content),
      updatedAt: Date.now(),
      messages: [...history, userMessage],
    }
    const assistantId = createId('assistant')
    const streamingConversation: AiConversation = {
      ...titled,
      messages: [...titled.messages, { id: assistantId, role: 'assistant', content: '', thinking: '' }],
    }
    conversations = conversations.map((item) => (item.id === streamingConversation.id ? streamingConversation : item))
    const conversationId = streamingConversation.id
    const controller = new AbortController()
    const requestApproval = (call: AiToolCall) =>
      new Promise<boolean>((resolve) => {
        const onAbort = () => {
          resolveToolApproval = null
          set({ pendingToolCall: null })
          resolve(false)
        }
        if (controller.signal.aborted) {
          onAbort()
          return
        }
        resolveToolApproval = (approved) => {
          controller.signal.removeEventListener('abort', onAbort)
          resolve(approved)
        }
        controller.signal.addEventListener('abort', onAbort, { once: true })
        set({ pendingToolCall: call })
      })
    // Approval matrix per agent mode, evaluated at call time so a mode switch
    // applies to the rest of the running turn:
    //   safe  -> every action asks the user
    //   normal -> ordinary edits run automatically, risky actions ask
    //   yolo  -> everything runs automatically
    const approveTool = async (call: AiToolCall) => {
      const mode = get().agentMode
      if (mode === 'yolo') return true
      if (mode === 'normal' && !call.destructive) return true
      return requestApproval(call)
    }
    // ask_user_question pauses the loop until the user answers or dismisses.
    const requestUserAnswer = (payload: AskUserPayload) =>
      new Promise<string | null>((resolve) => {
        const onAbort = () => {
          resolvePendingQuestion = null
          set({ pendingQuestion: null })
          resolve(null)
        }
        if (controller.signal.aborted) {
          onAbort()
          return
        }
        resolvePendingQuestion = (answer) => {
          controller.signal.removeEventListener('abort', onAbort)
          resolve(answer)
        }
        controller.signal.addEventListener('abort', onAbort, { once: true })
        set({ pendingQuestion: payload })
      })
    const applyDelta = (delta: { text?: string; thinking?: string }) => {
      if (controller.signal.aborted || (!delta.text && !delta.thinking)) return
      set((state) => ({
        conversations: state.conversations.map((item) =>
          item.id !== conversationId
            ? item
            : {
                ...item,
                messages: item.messages.map((message) =>
                  message.id === assistantId
                    ? {
                        ...message,
                        content: message.content + (delta.text ?? ''),
                        thinking: (message.thinking ?? '') + (delta.thinking ?? ''),
                      }
                    : message,
                ),
              },
        ),
      }))
    }
    set({
      conversations,
      activeByWorkspace: { ...before.activeByWorkspace, [workspaceId]: conversationId },
      isResponding: true,
      requestController: controller,
      activeToolCall: null,
      pendingToolCall: null,
      pendingQuestion: null,
    })
    try {
      const reply = await runIdeAiAgent(provider, get().keys[provider.id] ?? '', [...history, userMessage], {
        signal: controller.signal,
        approveTool,
        askUser: async (payload) => {
          const answer = await requestUserAnswer(payload)
          return answer === null ? null : { answer }
        },
        onToolCall: (call) => set({ activeToolCall: call }),
        onStreamDelta: applyDelta,
      })
      if (!controller.signal.aborted)
        set((state) => ({
          conversations: state.conversations.map((item) =>
            item.id !== conversationId
              ? item
              : {
                  ...item,
                  updatedAt: Date.now(),
                  messages: item.messages.map((message) =>
                    message.id === assistantId
                      ? {
                          ...message,
                          content: message.content || reply.content || '…',
                          thinking: reply.thinking || message.thinking || undefined,
                        }
                      : message,
                  ),
                },
          ),
        }))
      persistSessions(get().conversations, get().activeByWorkspace)
    } catch (error) {
      if (!controller.signal.aborted) throw error
    } finally {
      if (get().requestController === controller)
        set({
          isResponding: false,
          requestController: null,
          activeToolCall: null,
          pendingToolCall: null,
          pendingQuestion: null,
        })
      // Remove the placeholder when nothing streamed (cancelled or failed before the first token);
      // partially streamed answers stay visible.
      set((state) => ({
        conversations: state.conversations.map((item) =>
          item.id !== conversationId
            ? item
            : {
                ...item,
                messages: item.messages.filter(
                  (message) => !(message.id === assistantId && !message.content && !message.thinking),
                ),
              },
        ),
      }))
      persistSessions(get().conversations, get().activeByWorkspace)
    }
  },
}))
