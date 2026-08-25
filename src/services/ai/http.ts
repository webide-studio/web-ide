import type { AiProvider } from '../../types/ai'

export function endpoint(baseUrl: string, suffix: string) {
  return `${baseUrl.trim().replace(/\/+$/, '')}/${suffix.replace(/^\//, '')}`
}

export function assertConnectionConfig(provider: AiProvider, apiKey: string) {
  if (!apiKey.trim()) throw new Error('missingApiKey')
  let url: URL
  try {
    url = new URL(provider.baseUrl)
  } catch {
    throw new Error('invalidBaseUrl')
  }
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname))
    throw new Error('insecureBaseUrl')
}

export function assertProvider(provider: AiProvider, apiKey: string) {
  assertConnectionConfig(provider, apiKey)
  if (!provider.model.trim()) throw new Error('missingModel')
}

export async function assertResponseOk(response: Response) {
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new Error('authenticationFailed')
    if (response.status === 429) throw new Error('rateLimited')
    throw new Error('providerRequestFailed')
  }
}

export async function responseJson(response: Response) {
  await assertResponseOk(response)
  return response.json() as Promise<Record<string, unknown>>
}

export const asObject = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}

export const parseJsonObject = (value: string): Record<string, unknown> => {
  try {
    return asObject(JSON.parse(value))
  } catch {
    return {}
  }
}

export const json = (value: unknown) => JSON.stringify(value)

/** Yields raw SSE event payloads ("data:" lines joined) until the stream ends. */
export async function* sseEvents(response: Response): AsyncGenerator<string> {
  await assertResponseOk(response)
  if (!response.body) throw new Error('providerRequestFailed')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      for (;;) {
        const boundary = buffer.search(/\r?\n\r?\n/)
        if (boundary === -1) break
        yield buffer.slice(0, boundary)
        buffer = buffer.slice(boundary).replace(/^\r?\n\r?\n/, '')
      }
    }
    buffer += decoder.decode()
    if (buffer.trim()) yield buffer
  } finally {
    await reader.cancel().catch(() => {})
  }
}

export function sseData(rawEvent: string) {
  return rawEvent
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trimStart())
    .join('\n')
}
