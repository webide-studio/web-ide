import { create } from 'zustand'
import type { AiMessage, AiProvider, AiToolCall } from '../types/ai'
import { runIdeAiAgent } from '../services/ideAiAgent'

const storageKey = 'orbit-web-ide-ai-providers'
const createId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`
function loadProviders() { try { return JSON.parse(localStorage.getItem(storageKey) ?? '[]') as AiProvider[] } catch { return [] } }
function persist(providers: AiProvider[]) { try { localStorage.setItem(storageKey, JSON.stringify(providers)) } catch { /* configuration persistence is optional */ } }
let resolveToolApproval: ((approved: boolean) => void) | null = null
type AiStore = { providers: AiProvider[]; activeProviderId: string | null; keys: Record<string, string>; messages: AiMessage[]; isResponding: boolean; requestController: AbortController | null; activeToolCall: AiToolCall | null; pendingToolCall: AiToolCall | null; upsertProvider: (provider: AiProvider, apiKey?: string) => void; removeProvider: (id: string) => void; selectProvider: (id: string) => void; send: (content: string) => Promise<void>; cancel: () => void; resolveToolApproval: (approved: boolean) => void; clearMessages: () => void }
export const useAiStore = create<AiStore>((set, get) => ({
  providers: loadProviders(), activeProviderId: loadProviders()[0]?.id ?? null, keys: {}, messages: [], isResponding: false, requestController: null, activeToolCall: null, pendingToolCall: null,
  upsertProvider: (provider, apiKey) => set((state) => { const providers = [...state.providers.filter((item) => item.id !== provider.id), provider]; persist(providers); return { providers, activeProviderId: provider.id, keys: apiKey === undefined ? state.keys : { ...state.keys, [provider.id]: apiKey } } }),
  removeProvider: (id) => set((state) => { const providers = state.providers.filter((item) => item.id !== id); persist(providers); const keys = { ...state.keys }; delete keys[id]; return { providers, keys, activeProviderId: state.activeProviderId === id ? providers[0]?.id ?? null : state.activeProviderId } }),
  selectProvider: (id) => set({ activeProviderId: id }),
  clearMessages: () => set({ messages: [] }),
  cancel: () => { get().requestController?.abort(); get().resolveToolApproval(false) },
  resolveToolApproval: (approved) => { resolveToolApproval?.(approved); resolveToolApproval = null; set({ pendingToolCall: null }) },
  send: async (content) => {
    if (get().isResponding) return
    const provider = get().providers.find((item) => item.id === get().activeProviderId)
    if (!provider) throw new Error('noProvider')
    const message: AiMessage = { id: createId('user'), role: 'user', content }
    const history = [...get().messages, message]
    const controller = new AbortController()
    const approveDestructiveTool = (call: AiToolCall) => new Promise<boolean>((resolve) => {
      const onAbort = () => { resolveToolApproval = null; set({ pendingToolCall: null }); resolve(false) }
      if (controller.signal.aborted) { onAbort(); return }
      resolveToolApproval = (approved) => { controller.signal.removeEventListener('abort', onAbort); resolve(approved) }
      controller.signal.addEventListener('abort', onAbort, { once: true })
      set({ pendingToolCall: call })
    })
    set({ messages: history, isResponding: true, requestController: controller, activeToolCall: null, pendingToolCall: null })
    try {
      const reply = await runIdeAiAgent(provider, get().keys[provider.id] ?? '', history, { signal: controller.signal, approveDestructiveTool, onToolCall: (call) => set({ activeToolCall: call }) })
      if (!controller.signal.aborted) set((state) => ({ messages: [...state.messages, { id: createId('assistant'), role: 'assistant', content: reply || '…' }] }))
    } catch (error) {
      if (!controller.signal.aborted) throw error
    } finally {
      if (get().requestController === controller) set({ isResponding: false, requestController: null, activeToolCall: null, pendingToolCall: null })
    }
  },
}))
