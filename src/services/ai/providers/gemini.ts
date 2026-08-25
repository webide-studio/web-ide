import type { AiProtocolModule, AiProvider, AiStreamTurn, AiToolExecution } from '../../../types/ai'
import type { AgentToolDefinition } from '../../../types/agentTools'
import { asObject, endpoint, responseJson, sseData, sseEvents } from '../http'

const wireTools = (tools: readonly AgentToolDefinition[]) => [
  {
    functionDeclarations: tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema,
    })),
  },
]

const url = (provider: AiProvider, action: string, apiKey: string) =>
  `${endpoint(provider.baseUrl, `v1beta/models/${encodeURIComponent(provider.model)}:${action}`)}?key=${encodeURIComponent(apiKey)}`

const generationConfig = (provider: AiProvider) =>
  provider.thinking ? { thinkingConfig: { includeThoughts: true } } : {}

async function listModels(provider: AiProvider, apiKey: string, signal?: AbortSignal): Promise<string[]> {
  const payload = await responseJson(
    await fetch(`${endpoint(provider.baseUrl, 'v1beta/models')}?key=${encodeURIComponent(apiKey)}`, { signal }),
  )
  return ((payload.models as Array<{ name?: string; supportedGenerationMethods?: string[] }> | undefined) ?? [])
    .filter(
      (model) => !model.supportedGenerationMethods || model.supportedGenerationMethods.includes('generateContent'),
    )
    .flatMap((model) => (model.name ? [model.name.replace(/^models\//, '')] : []))
    .sort()
}

async function streamTurn(request: Parameters<AiProtocolModule['streamTurn']>[0]): Promise<AiStreamTurn> {
  const { provider, apiKey, system, history, tools, turnIndex, emit, signal } = request
  const response = await fetch(url(provider, 'streamGenerateContent?alt=sse', apiKey), {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents: history,
      ...(tools.length ? { tools: wireTools(tools) } : {}),
      generationConfig: { ...generationConfig(provider) },
    }),
  })
  const echoed: Record<string, unknown>[] = []
  const toolCalls: AiStreamTurn['toolCalls'] = []
  let content = ''
  let thinking = ''
  for await (const rawEvent of sseEvents(response)) {
    const data = sseData(rawEvent)
    if (!data) continue
    const payload = asObject(JSON.parse(data))
    if (payload.error) throw new Error('providerRequestFailed')
    const candidate = asObject((payload.candidates as Array<Record<string, unknown>> | undefined)?.[0])
    for (const rawPart of (asObject(candidate.content).parts as Array<Record<string, unknown>> | undefined) ?? []) {
      const call = asObject(rawPart.functionCall ?? rawPart.function_call)
      if (typeof call.name === 'string' && call.name) {
        toolCalls.push({
          id: typeof call.id === 'string' && call.id ? call.id : `tool-${turnIndex}-${toolCalls.length}`,
          name: call.name,
          input: asObject(call.args),
          destructive: false,
        })
        echoed.push(rawPart)
        continue
      }
      if (typeof rawPart.text !== 'string' || !rawPart.text) continue
      if (rawPart.thought === true) {
        thinking += rawPart.text
        emit?.({ thinking: rawPart.text })
        continue
      }
      content += rawPart.text
      emit?.({ text: rawPart.text })
      echoed.push({ text: rawPart.text })
    }
  }
  return { content, thinking, toolCalls, historyMessage: { role: 'model', parts: echoed } }
}

function toolResultsMessage(executions: readonly AiToolExecution[]): readonly Record<string, unknown>[] {
  return [
    {
      role: 'user',
      parts: executions.map(({ call, output }) => ({
        functionResponse: { name: call.name, id: call.id, response: { result: output } },
      })),
    },
  ]
}

export function createGeminiModule(): AiProtocolModule {
  return {
    id: 'gemini',
    listModels,
    buildHistory: (messages) =>
      messages.map(({ role, content }) => ({
        role: role === 'assistant' ? 'model' : 'user',
        parts: [{ text: content }],
      })),
    streamTurn,
    toolResultsMessage,
  }
}
