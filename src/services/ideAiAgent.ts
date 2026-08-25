import type { AiAgentReply, AiMessage, AiProvider, AiToolCall } from '../types/ai'
import { requestAiAgent } from './ai'
import type { AskUserHandler } from './agent'
import { createIdeAgentExecutor, ideAgentTools } from './agent'

export type IdeAiAgentOptions = {
  signal?: AbortSignal
  /** Decides per call whether it may run; the caller owns the agent-mode policy. */
  approveTool: (call: AiToolCall) => Promise<boolean>
  /** Receives ask_user_question payloads; resolves with the user's answer or null when dismissed. */
  askUser?: AskUserHandler
  onToolCall?: (call: AiToolCall) => void
  onStreamDelta?: (delta: { text?: string; thinking?: string }) => void
}

export async function runIdeAiAgent(
  provider: AiProvider,
  apiKey: string,
  messages: AiMessage[],
  options: IdeAiAgentOptions,
): Promise<AiAgentReply> {
  const executor = createIdeAgentExecutor({ askUser: options.askUser })
  try {
    return await requestAiAgent(
      provider,
      apiKey,
      messages,
      {
        tools: ideAgentTools,
        onToolCall: options.onToolCall,
        onStreamDelta: options.onStreamDelta,
        executeTool: async (call) => {
          if (!(await options.approveTool(call)))
            return { ok: false, error: { code: 'precondition_failed', message: 'user declined this tool action' } }
          return executor.execute(call.name, call.input)
        },
      },
      options.signal,
    )
  } finally {
    executor.dispose()
  }
}
