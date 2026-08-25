import type { AiProtocolModule, AiProvider, AiStreamTurn, AiToolExecution } from '../../../types/ai'
import type { AgentToolDefinition } from '../../../types/agentTools'
import { asObject, endpoint, json, parseJsonObject, responseJson, sseData, sseEvents } from '../http'

const wireTools = (tools: readonly AgentToolDefinition[]) =>
  tools.map((tool) => ({
    type: 'function',
    function: { name: tool.name, description: tool.description, parameters: tool.inputSchema },
  }))

async function listModels(provider: AiProvider, apiKey: string, signal?: AbortSignal): Promise<string[]> {
  const payload = await responseJson(
    await fetch(endpoint(provider.baseUrl, 'models'), { signal, headers: { authorization: `Bearer ${apiKey}` } }),
  )
  return ((payload.data as Array<{ id?: string }> | undefined) ?? [])
    .flatMap((model) => (model.id ? [model.id] : []))
    .sort()
}

async function streamTurn(request: Parameters<AiProtocolModule['streamTurn']>[0]): Promise<AiStreamTurn> {
  const { provider, apiKey, history, tools, emit, signal } = request
  const response = await fetch(endpoint(provider.baseUrl, 'chat/completions'), {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: provider.model,
      messages: history,
      temperature: 0.2,
      stream: true,
      ...(tools.length ? { tools: wireTools(tools), tool_choice: 'auto' } : {}),
    }),
  })
  let content = ''
  let thinking = ''
  const fragments = new Map<number, { id: string; name: string; arguments: string }>()
  for await (const rawEvent of sseEvents(response)) {
    const data = sseData(rawEvent)
    if (!data || data === '[DONE]') continue
    const chunk = asObject(JSON.parse(data))
    if (chunk.error) throw new Error('providerRequestFailed')
    const choice = asObject((chunk.choices as Array<Record<string, unknown>> | undefined)?.[0])
    const delta = asObject(choice.delta)
    const text = typeof delta.content === 'string' ? delta.content : ''
    if (text) {
      content += text
      emit?.({ text })
    }
    const reasoning = [delta.reasoning_content, delta.reasoning].find((value) => typeof value === 'string' && value) as
      string | undefined
    if (reasoning) {
      thinking += reasoning
      emit?.({ thinking: reasoning })
    }
    for (const rawCall of Array.isArray(delta.tool_calls) ? (delta.tool_calls as Array<Record<string, unknown>>) : []) {
      const call = asObject(rawCall.function)
      const index = typeof rawCall.index === 'number' ? rawCall.index : fragments.size
      const fragment = fragments.get(index) ?? { id: '', name: '', arguments: '' }
      if (typeof rawCall.id === 'string' && rawCall.id) fragment.id = rawCall.id
      if (typeof call.name === 'string' && call.name) fragment.name = call.name
      if (typeof call.arguments === 'string') fragment.arguments += call.arguments
      fragments.set(index, fragment)
    }
  }
  const ordered = [...fragments.entries()].sort(([a], [b]) => a - b).map(([, fragment]) => fragment)
  return {
    content,
    thinking,
    toolCalls: ordered.flatMap((fragment, position) =>
      fragment.name
        ? [
            {
              id: fragment.id || `tool-${position}`,
              name: fragment.name,
              input: parseJsonObject(fragment.arguments),
              destructive: false,
            },
          ]
        : [],
    ),
    historyMessage: {
      role: 'assistant',
      content: content || null,
      ...(ordered.length
        ? {
            tool_calls: ordered.map((fragment, position) => ({
              id: fragment.id || `tool-${position}`,
              type: 'function',
              function: { name: fragment.name, arguments: fragment.arguments },
            })),
          }
        : {}),
    },
  }
}

function toolResultsMessage(executions: readonly AiToolExecution[]): readonly Record<string, unknown>[] {
  return executions.map(({ call, output }) => ({ role: 'tool', tool_call_id: call.id, content: json(output) }))
}

export function createOpenAiCompatibleModule(): AiProtocolModule {
  return {
    id: 'openai-compatible',
    listModels,
    buildHistory: (messages, system) => [
      ...(system ? [{ role: 'system', content: system }] : []),
      ...messages.map(({ role, content }) => ({ role, content })),
    ],
    streamTurn,
    toolResultsMessage,
  }
}
