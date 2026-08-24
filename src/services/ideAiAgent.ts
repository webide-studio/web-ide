import type { AiMessage, AiProvider, AiToolCall } from '../types/ai'
import { requestAiAgent } from './aiClient'
import { createIdeAgentExecutor, ideAgentTools } from './ideAgentTools'

export type IdeAiAgentOptions = {
  signal?: AbortSignal
  approveDestructiveTool: (call: AiToolCall) => Promise<boolean>
  onToolCall?: (call: AiToolCall) => void
}

export async function runIdeAiAgent(provider: AiProvider, apiKey: string, messages: AiMessage[], options: IdeAiAgentOptions) {
  const executor = createIdeAgentExecutor()
  try {
    return await requestAiAgent(provider, apiKey, messages, {
      tools: ideAgentTools,
      onToolCall: options.onToolCall,
      executeTool: async (call) => {
        if (call.destructive && !await options.approveDestructiveTool(call)) return { ok: false, error: { code: 'precondition_failed', message: 'user declined this tool action' } }
        return executor.execute(call.name, call.input)
      },
    }, options.signal)
  } finally {
    executor.dispose()
  }
}
