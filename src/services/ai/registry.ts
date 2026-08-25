import type { AiProtocolModule, AiProtocolRegistry } from '../../types/ai'
import { createAnthropicModule } from './providers/anthropic'
import { createGeminiModule } from './providers/gemini'
import { createOpenAiCompatibleModule } from './providers/openai'

/**
 * AI 协议注册中心：按 protocol id 装配模块，重名即抛错，
 * 与 agent 工具的 registry 保持同一套标准化约定。
 */
export function createAiProtocolRegistry(modules: readonly AiProtocolModule[]): AiProtocolRegistry {
  const byId = new Map<string, AiProtocolModule>()
  for (const module of modules) {
    if (byId.has(module.id)) throw new Error(`duplicate ai protocol module: ${module.id}`)
    byId.set(module.id, module)
  }
  return {
    modules,
    resolve(protocol) {
      const module = byId.get(protocol)
      if (!module) throw new Error('unsupportedProtocol')
      return module
    },
  }
}

export function createDefaultAiProtocols(): AiProtocolRegistry {
  return createAiProtocolRegistry([createOpenAiCompatibleModule(), createAnthropicModule(), createGeminiModule()])
}

export const aiProtocols = createDefaultAiProtocols()
