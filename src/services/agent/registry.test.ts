import { describe, expect, it, vi } from 'vitest'
import type { AgentToolModule } from '../../types/agentTools'
import { createAgentToolRegistry } from './registry'

function module(overrides: Partial<AgentToolModule> & { id: string }): AgentToolModule {
  return {
    tools: [
      {
        name: `${overrides.id}_ping`,
        description: 'ping',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      },
    ],
    execute: vi.fn().mockResolvedValue({ ok: true, data: { id: overrides.id } }),
    ...overrides,
  }
}

describe('createAgentToolRegistry', () => {
  it('dispatches calls to the owning module by exact tool name', async () => {
    const alpha = module({ id: 'alpha' })
    const beta = module({ id: 'beta' })
    const registry = createAgentToolRegistry([alpha, beta])
    expect(registry.tools.map((tool) => tool.name)).toEqual(['alpha_ping', 'beta_ping'])
    await expect(registry.execute('beta_ping', {})).resolves.toEqual({ ok: true, data: { id: 'beta' } })
    expect(beta.execute).toHaveBeenCalledWith('beta_ping', {})
    expect(alpha.execute).not.toHaveBeenCalled()
  })

  it('normalizes a missing input object to an empty record', async () => {
    const alpha = module({ id: 'alpha' })
    const registry = createAgentToolRegistry([alpha])
    await registry.execute('alpha_ping')
    expect(alpha.execute).toHaveBeenCalledWith('alpha_ping', {})
  })

  it('returns unsupported_tool for names outside the catalog without touching modules', async () => {
    const alpha = module({ id: 'alpha' })
    const registry = createAgentToolRegistry([alpha])
    await expect(registry.execute('nope', {})).resolves.toMatchObject({
      ok: false,
      error: { code: 'unsupported_tool' },
    })
    expect(alpha.execute).not.toHaveBeenCalled()
  })

  it('wraps unexpected module failures into internal results', async () => {
    const exploding = module({ id: 'boom', execute: vi.fn().mockRejectedValue(new Error('worker died')) })
    const registry = createAgentToolRegistry([exploding])
    const result = await registry.execute('boom_ping', {})
    expect(result).toMatchObject({ ok: false, error: { code: 'internal' } })
    if (!result.ok) expect(result.error.details?.cause).toBe('worker died')
  })

  it('rejects duplicate tool names at registration time', () => {
    const first = module({
      id: 'first',
      tools: [{ name: 'shared', description: 'x', inputSchema: { type: 'object' } }],
    })
    const second = module({
      id: 'second',
      tools: [{ name: 'shared', description: 'y', inputSchema: { type: 'object' } }],
    })
    expect(() => createAgentToolRegistry([first, second])).toThrow('duplicate agent tool name: shared')
  })

  it.each([
    [module({ id: '' })],
    [
      module({
        id: 'bad-schema',
        tools: [{ name: 'weird', description: 'x', inputSchema: { type: 'string' } }],
      }),
    ],
  ])('validates module definitions %#', (broken) => {
    expect(() => createAgentToolRegistry([module({ id: 'ok' }), broken])).toThrow()
  })

  it('propagates dispose to every module exactly once', () => {
    const disposeA = vi.fn()
    const disposeB = vi.fn()
    const a = module({ id: 'a', dispose: disposeA })
    const b = module({ id: 'b', dispose: disposeB })
    const plain = module({ id: 'plain' })
    const registry = createAgentToolRegistry([a, b, plain])
    registry.dispose()
    expect(disposeA).toHaveBeenCalledTimes(1)
    expect(disposeB).toHaveBeenCalledTimes(1)
  })
})
