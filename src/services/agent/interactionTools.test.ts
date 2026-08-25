import { describe, expect, it, vi } from 'vitest'
import { agentInteractionTools, executeAgentInteractionTool, maxTodos, type TodoBackend } from './interactionTools'

function memoryBackend(initial: ReturnType<TodoBackend['read']> = []): TodoBackend & { written: unknown[][] } {
  let items = initial
  const written: unknown[][] = []
  return {
    get written() {
      return written
    },
    read: () => items,
    write: (next) => {
      written.push(next)
      items = next
    },
  }
}

describe('interaction tool catalog', () => {
  it('exposes todo_list and ask_user_question as read-only tools', () => {
    expect(agentInteractionTools.map((tool) => tool.name)).toEqual(['todo_list', 'ask_user_question'])
    expect(agentInteractionTools.every((tool) => tool.destructive !== true)).toBe(true)
    for (const tool of agentInteractionTools) {
      expect(tool.inputSchema.type).toBe('object')
      expect(tool.description.length).toBeGreaterThan(20)
    }
  })
})

describe('todo_list', () => {
  it('returns the current list with counts when items are omitted', async () => {
    const backend = memoryBackend([
      { content: 'inspect CI failure', status: 'completed' },
      { content: 'patch parser', status: 'in_progress' },
      { content: 're-run build', status: 'pending' },
    ])
    const result = await executeAgentInteractionTool('todo_list', {}, { todo: backend })
    expect(result).toEqual({
      ok: true,
      data: {
        items: [
          { content: 'inspect CI failure', status: 'completed' },
          { content: 'patch parser', status: 'in_progress' },
          { content: 're-run build', status: 'pending' },
        ],
        counts: { total: 3, pending: 1, inProgress: 1, completed: 1 },
      },
    })
    expect(backend.written).toEqual([])
  })

  it('replaces the whole list and normalizes statuses', async () => {
    const backend = memoryBackend()
    const result = await executeAgentInteractionTool(
      'todo_list',
      {
        items: [
          { content: 'first' },
          { content: 'second', status: 'in_progress' },
          { content: 'third', status: 'bogus' },
        ],
      },
      { todo: backend },
    )
    expect(result.ok).toBe(true)
    expect(backend.read()).toEqual([
      { content: 'first', status: 'pending' },
      { content: 'second', status: 'in_progress' },
      { content: 'third', status: 'pending' },
    ])
  })

  it.each([
    [{ items: 'nope' }, 'invalid_input'],
    [{ items: [{ content: '' }] }, 'invalid_input'],
    [{ items: Array.from({ length: maxTodos + 1 }, (_, index) => ({ content: `t${index}` })) }, 'invalid_input'],
  ])('rejects invalid payloads %#', async (input, code) => {
    const result = await executeAgentInteractionTool('todo_list', input as Record<string, unknown>, {
      todo: memoryBackend(),
    })
    expect(result).toMatchObject({ ok: false, error: { code } })
  })
})

describe('ask_user_question', () => {
  it('waits for the injected handler and returns the answer', async () => {
    const askUser = vi.fn().mockResolvedValue({ answer: 'IndexedDB' })
    const result = await executeAgentInteractionTool(
      'ask_user_question',
      { question: 'Which storage?', options: [' OPFS ', 'IndexedDB'] },
      { todo: memoryBackend(), askUser },
    )
    expect(result).toEqual({ ok: true, data: { status: 'answered', answer: 'IndexedDB' } })
    expect(askUser).toHaveBeenCalledWith({
      question: 'Which storage?',
      options: ['OPFS', 'IndexedDB'],
      allowFreeText: true,
    })
  })

  it('reports a dismissed question as precondition_failed', async () => {
    const result = await executeAgentInteractionTool(
      'ask_user_question',
      { question: 'Proceed?' },
      { todo: memoryBackend(), askUser: vi.fn().mockResolvedValue(null) },
    )
    expect(result).toMatchObject({ ok: false, error: { code: 'precondition_failed' } })
  })

  it('fails cleanly when no interactive handler is wired', async () => {
    const result = await executeAgentInteractionTool(
      'ask_user_question',
      { question: 'Proceed?' },
      {
        todo: memoryBackend(),
      },
    )
    expect(result).toMatchObject({ ok: false, error: { code: 'precondition_failed' } })
  })

  it.each([
    [{}, 'question must not be empty.'],
    [{ question: 'x'.repeat(2001) }, 'at most 2000 characters.'],
    [{ question: 'q', options: ['a'] }, 'Provide at least two options'],
    [{ question: 'q', options: ['1', '2', '3', '4', '5', '6'] }, 'at most 5 entries.'],
  ])('validates input %#', async (input, messagePart) => {
    const result = await executeAgentInteractionTool('ask_user_question', input as Record<string, unknown>, {
      todo: memoryBackend(),
      askUser: vi.fn(),
    })
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } })
    if (!result.ok) expect(result.error.message).toContain(messagePart)
  })
})

describe('unknown interaction tools', () => {
  it('reports unsupported_tool', async () => {
    const result = await executeAgentInteractionTool('workspace_write_file', {}, { todo: memoryBackend() })
    expect(result).toMatchObject({ ok: false, error: { code: 'unsupported_tool' } })
  })
})
