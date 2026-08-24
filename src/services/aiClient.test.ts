import { describe, expect, it, vi } from 'vitest'
import { discoverAiModels, requestAiAgent, requestAiCompletion, testAiProviderConnection } from './aiClient'
import type { AiProvider } from '../types/ai'

const provider = (protocol: AiProvider['protocol']): AiProvider => ({ id: 'p', name: 'P', protocol, baseUrl: protocol === 'openai-compatible' ? 'https://api.example.test/v1' : 'https://api.example.test', model: 'model-a' })
describe('AI client adapters', () => {
  it('sends OpenAI-compatible chat requests', async () => { vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200 }))); await expect(requestAiCompletion(provider('openai-compatible'), 'key', [{ id: '1', role: 'user', content: 'hi' }])).resolves.toBe('ok'); expect(fetch).toHaveBeenCalledWith('https://api.example.test/v1/chat/completions', expect.objectContaining({ headers: expect.objectContaining({ authorization: 'Bearer key' }) })) })
  it('maps Anthropic and Gemini response shapes', async () => { vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ content: [{ type: 'text', text: 'anthropic' }] }), { status: 200 })).mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'gemini' }] } }] }), { status: 200 }))); await expect(requestAiCompletion(provider('anthropic'), 'key', [])).resolves.toBe('anthropic'); await expect(requestAiCompletion(provider('gemini'), 'key', [])).resolves.toBe('gemini') })
  it('rejects absent keys and insecure non-local endpoints', async () => { await expect(requestAiCompletion(provider('openai-compatible'), '', [])).rejects.toThrow('missingApiKey'); await expect(requestAiCompletion({ ...provider('openai-compatible'), baseUrl: 'http://example.test' }, 'key', [])).rejects.toThrow('insecureBaseUrl') })
  it('discovers provider models and validates the selected model without generating text', async () => { vi.stubGlobal('fetch', vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ data: [{ id: 'model-a' }, { id: 'model-b' }] }), { status: 200 })))); await expect(discoverAiModels(provider('openai-compatible'), 'key')).resolves.toEqual(['model-a', 'model-b']); await expect(testAiProviderConnection(provider('openai-compatible'), 'key')).resolves.toMatchObject({ selectedModelAvailable: true }); await expect(testAiProviderConnection({ ...provider('openai-compatible'), model: 'missing' }, 'key')).rejects.toThrow('modelUnavailable') })
  it('discovers Anthropic and generative Gemini models', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: 'claude-test' }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ models: [{ name: 'models/gemini-test', supportedGenerationMethods: ['generateContent'] }, { name: 'models/embed-test', supportedGenerationMethods: ['embedContent'] }] }), { status: 200 })))
    await expect(discoverAiModels({ ...provider('anthropic'), model: '' }, 'key')).resolves.toEqual(['claude-test'])
    await expect(discoverAiModels({ ...provider('gemini'), model: '' }, 'key')).resolves.toEqual(['gemini-test'])
  })
  it('runs an OpenAI-compatible tool loop and returns the final response', async () => {
    const executeTool = vi.fn().mockResolvedValue({ ok: true, data: { content: 'Orbit' } })
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', tool_calls: [{ id: 'call-1', function: { name: 'workspace_read_file', arguments: '{"path":"README.md"}' } }] } }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'Finished.' } }] }), { status: 200 })))
    await expect(requestAiAgent(provider('openai-compatible'), 'key', [{ id: '1', role: 'user', content: 'Read the readme' }], { tools: [{ name: 'workspace_read_file', description: 'read', inputSchema: { type: 'object' } }], executeTool })).resolves.toBe('Finished.')
    expect(executeTool).toHaveBeenCalledWith(expect.objectContaining({ name: 'workspace_read_file', input: { path: 'README.md' } }))
    expect(JSON.parse((fetch as ReturnType<typeof vi.fn>).mock.calls[1][1].body).messages).toEqual(expect.arrayContaining([expect.objectContaining({ role: 'tool', tool_call_id: 'call-1' })]))
  })
  it('returns Anthropic tool results in the required user content block', async () => {
    const executeTool = vi.fn().mockResolvedValue({ ok: true, data: [] })
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ content: [{ type: 'tool_use', id: 'toolu-1', name: 'workspace_list', input: {} }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ content: [{ type: 'text', text: 'Listed.' }] }), { status: 200 })))
    await expect(requestAiAgent(provider('anthropic'), 'key', [], { tools: [{ name: 'workspace_list', description: 'list', inputSchema: { type: 'object' } }], executeTool })).resolves.toBe('Listed.')
    const body = JSON.parse((fetch as ReturnType<typeof vi.fn>).mock.calls[1][1].body)
    expect(body.messages.at(-1)).toEqual(expect.objectContaining({ role: 'user', content: [expect.objectContaining({ type: 'tool_result', tool_use_id: 'toolu-1' })] }))
  })
  it('preserves Gemini function-call context and returns function responses', async () => {
    const executeTool = vi.fn().mockResolvedValue({ ok: true, data: { path: 'src/App.tsx' } })
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ functionCall: { id: 'gem-1', name: 'workspace_read_file', args: { path: 'src/App.tsx' } } }] } }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Read.' }] } }] }), { status: 200 })))
    await expect(requestAiAgent(provider('gemini'), 'key', [], { tools: [{ name: 'workspace_read_file', description: 'read', inputSchema: { type: 'object' } }], executeTool })).resolves.toBe('Read.')
    const body = JSON.parse((fetch as ReturnType<typeof vi.fn>).mock.calls[1][1].body)
    expect(body.contents).toEqual(expect.arrayContaining([expect.objectContaining({ role: 'user', parts: [expect.objectContaining({ functionResponse: expect.objectContaining({ name: 'workspace_read_file', id: 'gem-1' }) })] })]))
  })
})
