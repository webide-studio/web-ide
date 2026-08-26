import { describe, expect, it } from 'vitest'
import { executeAgentWorkspaceTool } from './workspaceTools'
import type { AgentToolContext } from '../../types/agentTools'
import type { WorkspaceSnapshot } from '../../types/workspace'

function context(seed: WorkspaceSnapshot): AgentToolContext & { current: () => WorkspaceSnapshot } {
  let state = structuredClone(seed)
  return {
    snapshot: () => state,
    replace: (next) => {
      state = structuredClone(next)
    },
    createId: (prefix) => `${prefix}-test`,
    current: () => state,
  }
}
const seed: WorkspaceSnapshot = {
  files: [
    { id: 'a', name: 'App.tsx', path: 'src/App.tsx', type: 'tsx', content: 'export const name = "Web IDE"\n' },
    { id: 'readme', name: 'README.md', path: 'README.md', type: 'json', content: 'hello web ide\n' },
  ],
  folders: [{ id: 'src', name: 'src', path: 'src' }],
}

describe('agent workspace tools', () => {
  it('lists and reads bounded text files', async () => {
    const tools = context(seed)
    await expect(executeAgentWorkspaceTool(tools, 'workspace_list', {})).resolves.toMatchObject({
      ok: true,
      data: { files: expect.arrayContaining([expect.objectContaining({ path: 'src/App.tsx' })]) },
    })
    await expect(
      executeAgentWorkspaceTool(tools, 'workspace_read_file', { path: 'src/App.tsx', end_line: 1 }),
    ).resolves.toMatchObject({ ok: true, data: { content: 'export const name = "Web IDE"', totalLines: 2 } })
  })
  it('searches text and excludes unsafe paths', async () => {
    const tools = context(seed)
    await expect(executeAgentWorkspaceTool(tools, 'workspace_search', { query: 'web ide' })).resolves.toMatchObject({
      ok: true,
      data: { results: [expect.objectContaining({ path: 'README.md', line: 1 })] },
    })
    await expect(executeAgentWorkspaceTool(tools, 'workspace_read_file', { path: '../secret' })).resolves.toMatchObject(
      { ok: false, error: { code: 'invalid_input' } },
    )
  })
  it('requires overwrite confirmation and supports exact edits', async () => {
    const tools = context(seed)
    await expect(
      executeAgentWorkspaceTool(tools, 'workspace_write_file', { path: 'README.md', content: 'changed' }),
    ).resolves.toMatchObject({ ok: false, error: { code: 'precondition_failed' } })
    await executeAgentWorkspaceTool(tools, 'workspace_edit_file', {
      path: 'src/App.tsx',
      old_text: 'Web IDE',
      new_text: 'WebIDE',
    })
    expect(tools.current().files[0].content).toContain('WebIDE')
  })
  it('rejects ambiguous edits and moves files safely', async () => {
    const tools = context({ ...seed, files: [{ ...seed.files[0], content: 'x x' }, seed.files[1]] })
    await expect(
      executeAgentWorkspaceTool(tools, 'workspace_edit_file', { path: 'src/App.tsx', old_text: 'x', new_text: 'y' }),
    ).resolves.toMatchObject({ ok: false, error: { code: 'precondition_failed' } })
    await expect(
      executeAgentWorkspaceTool(tools, 'workspace_move_file', { from: 'README.md', to: 'docs/README.md' }),
    ).resolves.toMatchObject({ ok: true, data: { to: 'docs/README.md' } })
  })
  it('protects the final file from destructive deletion', async () => {
    const tools = context({ files: [seed.files[0]], folders: [] })
    await expect(
      executeAgentWorkspaceTool(tools, 'workspace_delete_path', { path: 'src/App.tsx' }),
    ).resolves.toMatchObject({ ok: false, error: { code: 'last_file' } })
  })
})
