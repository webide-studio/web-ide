import type { AiProtocolModule, AiProvider, AiStreamTurn, AiToolExecution } from '../../../types/ai'
import type { AgentToolDefinition } from '../../../types/agentTools'
import { asObject, endpoint, json, parseJsonObject, responseJson, sseData, sseEvents } from '../http'

const wireTools = (tools: readonly AgentToolDefinition[]) =>
  tools.map((tool) => ({ name: tool.name, description: tool.description, input_schema: tool.inputSchema }))

const headers = (apiKey: string) => ({
  'content-type': 'application/json',
  'x-api-key': apiKey,
  'anthropic-version': '2023-06-01',
})

const requestBody = (provider: AiProvider, payload: Record<string, unknown>) => ({
  stream: true,
  max_tokens: provider.thinking ? 4096 : 2048,
  ...(provider.thinking ? { thinking: { type: 'enabled', budget_tokens: 2048 } } : {}),
  ...payload,
})

async function listModels(provider: AiProvider, apiKey: string, signal?: AbortSignal): Promise<string[]> {
  const payload = await responseJson(
    await fetch(endpoint(provider.baseUrl, 'v1/models'), {
      signal,
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    }),
  )
  return ((payload.data as Array<{ id?: string }> | undefined) ?? [])
    .flatMap((model) => (model.id ? [model.id] : []))
    .sort()
}

async function streamTurn(request: Parameters<AiProtocolModule['streamTurn']>[0]): Promise<AiStreamTurn> {
  const { provider, apiKey, system, history, tools, emit, signal } = request
  const response = await fetch(endpoint(provider.baseUrl, 'v1/messages'), {
    method: 'POST',
    signal,
    headers: headers(apiKey),
    body: JSON.stringify(
      requestBody(provider, {
        ...(system ? { system } : {}),
        messages: history,
        ...(tools.length ? { tools: wireTools(tools) } : {}),
      }),
    ),
  })
  const blocks: Array<{
    type: string
    text?: string
    thinking?: string
    data?: string
    id?: string
    name?: string
    input?: Record<string, unknown>
  }> = []
  const jsonBuffers = new Map<number, string>()
  let content = ''
  let thinking = ''
  for await (const rawEvent of sseEvents(response)) {
    const data = sseData(rawEvent)
    if (!data) continue
    const event = asObject(JSON.parse(data))
    if (event.type === 'error') throw new Error('providerRequestFailed')
    const index = typeof event.index === 'number' ? event.index : blocks.length
    if (event.type === 'content_block_start') {
      const block = asObject(event.content_block)
      blocks[index] = {
        type: typeof block.type === 'string' ? block.type : 'text',
        ...(typeof block.text === 'string' ? { text: block.text } : {}),
        ...(typeof block.thinking === 'string' ? { thinking: block.thinking } : {}),
        ...(typeof block.data === 'string' ? { data: block.data } : {}),
        ...(typeof block.id === 'string' ? { id: block.id } : {}),
        ...(typeof block.name === 'string' ? { name: block.name } : {}),
      }
      if (block.type === 'tool_use') {
        blocks[index].input = {}
        jsonBuffers.set(index, '')
      }
      continue
    }
    if (event.type !== 'content_block_delta') continue
    const delta = asObject(event.delta)
    const target = blocks[typeof event.index === 'number' ? event.index : index]
    if (!target) continue
    if (delta.type === 'text_delta' && typeof delta.text === 'string') {
      target.text = (target.text ?? '') + delta.text
      content += delta.text
      emit?.({ text: delta.text })
    }
    if (delta.type === 'thinking_delta' && typeof delta.thinking === 'string') {
      target.thinking = (target.thinking ?? '') + delta.thinking
      thinking += delta.thinking
      emit?.({ thinking: delta.thinking })
    }
    if (delta.type === 'input_json_delta' && typeof delta.partial_json === 'string')
      jsonBuffers.set(
        typeof event.index === 'number' ? event.index : index,
        (jsonBuffers.get(typeof event.index === 'number' ? event.index : index) ?? '') + delta.partial_json,
      )
  }
  const normalized = blocks
    .map((block, position) => {
      if (!block || block.type !== 'tool_use') return block
      return {
        type: block.type,
        id: block.id ?? `toolu-${position}`,
        name: block.name ?? '',
        input: parseJsonObject(jsonBuffers.get(position) ?? ''),
      }
    })
    .filter(Boolean) as typeof blocks
  return {
    content,
    thinking,
    toolCalls: normalized.flatMap((block) =>
      block.type === 'tool_use' && block.name
        ? [{ id: String(block.id), name: block.name, input: asObject(block.input), destructive: false }]
        : [],
    ),
    // Thinking blocks are echoed back too: the API requires the full content
    // sequence when a thinking-enabled turn continues into tool results.
    historyMessage: {
      role: 'assistant',
      content: normalized.map((block): Record<string, unknown> => {
        if (block.type === 'tool_use') return { type: block.type, id: block.id, name: block.name, input: block.input }
        if (block.type === 'thinking') return { type: block.type, thinking: block.thinking ?? '' }
        if (block.type === 'redacted_thinking') return { type: block.type, data: block.data }
        return { type: 'text', text: block.text ?? '' }
      }),
    },
  }
}

function toolResultsMessage(executions: readonly AiToolExecution[]): readonly Record<string, unknown>[] {
  return [
    {
      role: 'user',
      content: executions.map(({ call, output }) => ({
        type: 'tool_result',
        tool_use_id: call.id,
        content: json(output),
        is_error: asObject(output).ok === false,
      })),
    },
  ]
}

export function createAnthropicModule(): AiProtocolModule {
  return {
    id: 'anthropic',
    listModels,
    buildHistory: (messages) => messages.map(({ role, content }) => ({ role, content })),
    streamTurn,
    toolResultsMessage,
  }
}
