import { describe, expect, it } from 'vitest'
import type { AiProtocolModule } from '../../types/ai'
import { createAiProtocolRegistry } from './registry'

const module = (id: AiProtocolModule['id']): AiProtocolModule => ({
  id,
  listModels: async () => [],
  buildHistory: (messages) => messages.map(({ content }) => ({ role: 'user', content })),
  streamTurn: async () => ({ content: '', thinking: '', toolCalls: [], historyMessage: {} }),
  toolResultsMessage: () => [],
})

describe('createAiProtocolRegistry', () => {
  it('resolves modules by protocol id', () => {
    const registry = createAiProtocolRegistry([module('openai-compatible'), module('anthropic')])
    expect(registry.resolve('anthropic').id).toBe('anthropic')
    expect(registry.resolve('openai-compatible').id).toBe('openai-compatible')
  })

  it('throws a structured error for unknown protocols instead of guessing', () => {
    const registry = createAiProtocolRegistry([module('gemini')])
    expect(() => registry.resolve('openai-compatible')).toThrow('unsupportedProtocol')
  })

  it('rejects duplicate registrations at construction time', () => {
    expect(() => createAiProtocolRegistry([module('gemini'), module('gemini')])).toThrow(
      'duplicate ai protocol module: gemini',
    )
  })
})
