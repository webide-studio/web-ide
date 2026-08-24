import { describe, expect, it } from 'vitest'
import { AgentTerminalSession, type TerminalBackend } from './agentTerminalTools'
import type { AgentToolContext } from '../types/agentTools'
import type { WorkspaceSnapshot } from '../types/workspace'

function context(): AgentToolContext & { value: () => WorkspaceSnapshot } { let snapshot: WorkspaceSnapshot = { files: [{ id: 'a', name: 'a.txt', path: 'a.txt', type: 'json', content: 'one' }], folders: [] }; return { snapshot: () => snapshot, replace: (next) => { snapshot = next }, value: () => snapshot } }
const backend: TerminalBackend = { execute: async (command, cwd, snapshot) => command === 'cd src' ? { cwd: '/src', output: '' } : { output: `${cwd}:${command}`, upsertFiles: [{ ...snapshot.files[0], content: 'changed' }] } }

describe('agent terminal tools', () => {
  it('keeps cwd between sandbox commands and applies workspace mutations', async () => { const tools = context(); const session = new AgentTerminalSession(tools, backend); await session.execute('terminal_execute', { command: 'cd src' }); await expect(session.execute('terminal_execute', { command: 'write a.txt changed' })).resolves.toMatchObject({ ok: true, data: { cwd: '/web-ide/src', changed: { filesUpserted: 1 } } }); expect(tools.value().files[0].content).toBe('changed') })
  it('rejects empty and unknown commands at the tool boundary', async () => { const session = new AgentTerminalSession(context(), backend); await expect(session.execute('terminal_execute', { command: ' ' })).resolves.toMatchObject({ ok: false, error: { code: 'invalid_input' } }); await expect(session.execute('nope', {})).resolves.toMatchObject({ ok: false, error: { code: 'unsupported_tool' } }) })
})
