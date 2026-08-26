import { describe, expect, it, vi } from 'vitest'
import { discoverAiModels, requestAiAgent, requestAiCompletion, testAiProviderConnection } from './index'
import type { AiProvider } from '../../types/ai'

const provider = (protocol: AiProvider['protocol']): AiProvider => ({
  id: 'p',
  name: 'P',
  protocol,
  baseUrl: protocol === 'openai-compatible' ? 'https://api.example.test/v1' : 'https://api.example.test',
  model: 'model-a',
})
const sse = (...events: unknown[]) =>
  new Response(
    events.map((event) => `data: ${typeof event === 'string' ? event : JSON.stringify(event)}\n\n`).join(''),
    { status: 200 },
  )
const streamedFetch = (...responses: Response[]) =>
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(() => Promise.resolve(responses.shift() ?? new Response('', { status: 500 }))),
  )

describe('AI client adapters', () => {
  it('streams OpenAI-compatible chat completions over SSE', async () => {
    streamedFetch(
      sse({ choices: [{ delta: { role: 'assistant' } }] }, { choices: [{ delta: { content: 'ok' } }] }, '[DONE]'),
    )
    await expect(
      requestAiCompletion(provider('openai-compatible'), 'key', [{ id: '1', role: 'user', content: 'hi' }]),
    ).resolves.toBe('ok')
    expect(fetch).toHaveBeenCalledWith(
      'https://api.example.test/v1/chat/completions',
      expect.objectContaining({ headers: expect.objectContaining({ authorization: 'Bearer key' }) }),
    )
    expect(JSON.parse((fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body).stream).toBe(true)
  })
  it('maps Anthropic and Gemini streaming response shapes', async () => {
    streamedFetch(
      sse(
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'anthropic' } },
        { type: 'message_stop' },
      ),
      sse({ candidates: [{ content: { parts: [{ text: 'gemini' }] } }] }),
    )
    await expect(requestAiCompletion(provider('anthropic'), 'key', [])).resolves.toBe('anthropic')
    await expect(requestAiCompletion(provider('gemini'), 'key', [])).resolves.toBe('gemini')
  })
  it('rejects absent keys and insecure non-local endpoints', async () => {
    await expect(requestAiCompletion(provider('openai-compatible'), '', [])).rejects.toThrow('missingApiKey')
    await expect(
      requestAiCompletion({ ...provider('openai-compatible'), baseUrl: 'http://example.test' }, 'key', []),
    ).rejects.toThrow('insecureBaseUrl')
  })
  it('discovers provider models and validates the selected model without generating text', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockImplementation(() =>
          Promise.resolve(
            new Response(JSON.stringify({ data: [{ id: 'model-a' }, { id: 'model-b' }] }), { status: 200 }),
          ),
        ),
    )
    await expect(discoverAiModels(provider('openai-compatible'), 'key')).resolves.toEqual(['model-a', 'model-b'])
    await expect(testAiProviderConnection(provider('openai-compatible'), 'key')).resolves.toMatchObject({
      selectedModelAvailable: true,
    })
    await expect(
      testAiProviderConnection({ ...provider('openai-compatible'), model: 'missing' }, 'key'),
    ).rejects.toThrow('modelUnavailable')
  })
  it('discovers Anthropic and generative Gemini models', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: 'claude-test' }] }), { status: 200 }))
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              models: [
                { name: 'models/gemini-test', supportedGenerationMethods: ['generateContent'] },
                { name: 'models/embed-test', supportedGenerationMethods: ['embedContent'] },
              ],
            }),
            { status: 200 },
          ),
        ),
    )
    await expect(discoverAiModels({ ...provider('anthropic'), model: '' }, 'key')).resolves.toEqual(['claude-test'])
    await expect(discoverAiModels({ ...provider('gemini'), model: '' }, 'key')).resolves.toEqual(['gemini-test'])
  })
  it('runs an OpenAI-compatible streaming tool loop and returns the final response', async () => {
    const executeTool = vi.fn().mockResolvedValue({ ok: true, data: { content: 'Web IDE' } })
    streamedFetch(
      sse(
        {
          choices: [
            {
              delta: {
                tool_calls: [
                  { index: 0, id: 'call-1', function: { name: 'workspace_read_file', arguments: '{"path":' } },
                ],
              },
            },
          ],
        },
        {
          choices: [
            { delta: { tool_calls: [{ index: 0, function: { arguments: '"README.md"}' } }] } },
            { finish_reason: 'tool_calls' },
          ],
        },
        '[DONE]',
      ),
      sse({ choices: [{ delta: { content: 'Finished.' } }] }, '[DONE]'),
    )
    await expect(
      requestAiAgent(provider('openai-compatible'), 'key', [{ id: '1', role: 'user', content: 'Read the readme' }], {
        tools: [{ name: 'workspace_read_file', description: 'read', inputSchema: { type: 'object' } }],
        executeTool,
      }),
    ).resolves.toEqual({ content: 'Finished.', thinking: '' })
    expect(executeTool).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'workspace_read_file', input: { path: 'README.md' } }),
    )
    expect(JSON.parse((fetch as ReturnType<typeof vi.fn>).mock.calls[1][1].body).messages).toEqual(
      expect.arrayContaining([expect.objectContaining({ role: 'tool', tool_call_id: 'call-1' })]),
    )
  })
  it('returns Anthropic tool results in the required user content block', async () => {
    const executeTool = vi.fn().mockResolvedValue({ ok: true, data: [] })
    streamedFetch(
      sse(
        {
          type: 'content_block_start',
          index: 0,
          content_block: { type: 'tool_use', id: 'toolu-1', name: 'workspace_list' },
        },
        { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{}' } },
        { type: 'message_stop' },
      ),
      sse(
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Listed.' } },
        { type: 'message_stop' },
      ),
    )
    await expect(
      requestAiAgent(provider('anthropic'), 'key', [], {
        tools: [{ name: 'workspace_list', description: 'list', inputSchema: { type: 'object' } }],
        executeTool,
      }),
    ).resolves.toEqual({ content: 'Listed.', thinking: '' })
    const body = JSON.parse((fetch as ReturnType<typeof vi.fn>).mock.calls[1][1].body)
    expect(body.messages.at(-1)).toEqual(
      expect.objectContaining({
        role: 'user',
        content: [expect.objectContaining({ type: 'tool_result', tool_use_id: 'toolu-1' })],
      }),
    )
  })
  it('preserves Gemini function-call context and returns function responses', async () => {
    const executeTool = vi.fn().mockResolvedValue({ ok: true, data: { path: 'src/App.tsx' } })
    streamedFetch(
      sse({
        candidates: [
          {
            content: {
              parts: [{ functionCall: { id: 'gem-1', name: 'workspace_read_file', args: { path: 'src/App.tsx' } } }],
            },
          },
        ],
      }),
      sse({ candidates: [{ content: { parts: [{ text: 'Read.' }] } }] }),
    )
    await expect(
      requestAiAgent(provider('gemini'), 'key', [], {
        tools: [{ name: 'workspace_read_file', description: 'read', inputSchema: { type: 'object' } }],
        executeTool,
      }),
    ).resolves.toEqual({ content: 'Read.', thinking: '' })
    const body = JSON.parse((fetch as ReturnType<typeof vi.fn>).mock.calls[1][1].body)
    expect(body.contents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          role: 'user',
          parts: [
            expect.objectContaining({
              functionResponse: expect.objectContaining({ name: 'workspace_read_file', id: 'gem-1' }),
            }),
          ],
        }),
      ]),
    )
  })
  it('emits OpenAI reasoning_content and answer deltas through separate channels', async () => {
    const deltas: Array<Record<string, string>> = []
    streamedFetch(
      sse(
        { choices: [{ delta: { reasoning_content: 'plan ' } }] },
        { choices: [{ delta: { content: 'answer' } }] },
        '[DONE]',
      ),
    )
    await expect(
      requestAiAgent(provider('openai-compatible'), 'key', [{ id: '1', role: 'user', content: 'hi' }], {
        tools: [],
        executeTool: vi.fn(),
        onStreamDelta: (delta) => deltas.push(delta),
      }),
    ).resolves.toEqual({ content: 'answer', thinking: 'plan ' })
    expect(deltas).toEqual([{ thinking: 'plan ' }, { text: 'answer' }])
  })
  it('enables Anthropic extended thinking when the provider asks for it', async () => {
    const deltas: Array<Record<string, string>> = []
    streamedFetch(
      sse(
        { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'why ' } },
        { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'ans' } },
        { type: 'message_stop' },
      ),
    )
    await expect(
      requestAiAgent({ ...provider('anthropic'), thinking: true }, 'key', [], {
        tools: [],
        executeTool: vi.fn(),
        onStreamDelta: (delta) => deltas.push(delta),
      }),
    ).resolves.toEqual({ content: 'ans', thinking: 'why ' })
    const body = JSON.parse((fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body)
    expect(body.thinking).toEqual({ type: 'enabled', budget_tokens: 2048 })
    expect(body.max_tokens).toBe(4096)
    expect(deltas).toEqual([{ thinking: 'why ' }, { text: 'ans' }])
  })
  it('echoes Anthropic thinking blocks back when a thinking turn continues into tools', async () => {
    const executeTool = vi.fn().mockResolvedValue({ ok: true })
    streamedFetch(
      sse(
        { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'hmm' } },
        {
          type: 'content_block_start',
          index: 1,
          content_block: { type: 'tool_use', id: 'toolu-9', name: 'workspace_list' },
        },
        { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{}' } },
        { type: 'message_stop' },
      ),
      sse(
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Done.' } },
      ),
    )
    await expect(
      requestAiAgent({ ...provider('anthropic'), thinking: true }, 'key', [], {
        tools: [{ name: 'workspace_list', description: 'list', inputSchema: { type: 'object' } }],
        executeTool,
      }),
    ).resolves.toEqual({ content: 'Done.', thinking: 'hmm' })
    const assistantTurn = JSON.parse((fetch as ReturnType<typeof vi.fn>).mock.calls[1][1].body).messages.at(-2)
    expect(assistantTurn.content).toEqual([
      expect.objectContaining({ type: 'thinking', thinking: 'hmm' }),
      expect.objectContaining({ type: 'tool_use', id: 'toolu-9' }),
    ])
  })
  it('requests Gemini thought summaries and separates them from the answer', async () => {
    streamedFetch(sse({ candidates: [{ content: { parts: [{ thought: true, text: 'th' }, { text: 'tx' }] } }] }))
    await expect(
      requestAiAgent({ ...provider('gemini'), thinking: true }, 'key', [], { tools: [], executeTool: vi.fn() }),
    ).resolves.toEqual({ content: 'tx', thinking: 'th' })
    const body = JSON.parse((fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body)
    expect(body.generationConfig.thinkingConfig).toEqual({ includeThoughts: true })
  })
})
