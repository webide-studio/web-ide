import type { AiAgentReply, AiMessage, AiProvider } from '../../types/ai'
import { assertConnectionConfig, assertProvider } from './http'
import { aiProtocols } from './registry'
import { runAgentLoop, type AiAgentOptions } from './loop'

export { createAiProtocolRegistry, createDefaultAiProtocols, aiProtocols } from './registry'
export type { AiAgentOptions } from './loop'

export async function discoverAiModels(provider: AiProvider, apiKey: string, signal?: AbortSignal) {
  // A model is deliberately optional here: discovery is what fills it in for a new provider.
  assertConnectionConfig(provider, apiKey)
  return aiProtocols.resolve(provider.protocol).listModels(provider, apiKey, signal)
}

export async function testAiProviderConnection(provider: AiProvider, apiKey: string, signal?: AbortSignal) {
  const models = await discoverAiModels(provider, apiKey, signal)
  if (provider.model.trim() && models.length && !models.includes(provider.model)) throw new Error('modelUnavailable')
  return {
    models,
    selectedModelAvailable: !provider.model.trim() || !models.length || models.includes(provider.model),
  }
}

export async function requestAiCompletion(
  provider: AiProvider,
  apiKey: string,
  messages: readonly AiMessage[],
  signal?: AbortSignal,
): Promise<string> {
  assertProvider(provider, apiKey)
  const protocol = aiProtocols.resolve(provider.protocol)
  const turn = await protocol.streamTurn({
    provider,
    apiKey,
    history: protocol.buildHistory(messages),
    tools: [],
    turnIndex: 0,
    signal,
  })
  return turn.content
}

export async function requestAiAgent(
  provider: AiProvider,
  apiKey: string,
  messages: readonly AiMessage[],
  options: AiAgentOptions,
  signal?: AbortSignal,
): Promise<AiAgentReply> {
  assertProvider(provider, apiKey)
  return runAgentLoop(aiProtocols, provider, apiKey, messages, options, signal)
}
