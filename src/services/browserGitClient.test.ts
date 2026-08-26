import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { BrowserGitClient } from './browserGitClient'

const files = [
  { id: 'index', name: 'index.html', path: 'index.html', type: 'html' as const, content: '<main>Web IDE</main>' },
]

describe('browserGitClient', () => {
  it('initializes a browser repository and reports workspace files as changes', async () => {
    const client = new BrowserGitClient('browser-git-client-test-new')
    const state = await client.initialize('default', files)

    expect(state).toMatchObject({ initialized: true, branch: 'main', branches: [] })
    expect(state.changes).toEqual([{ path: 'index.html', kind: 'untracked', staged: false }])
  })

  it('initializes an existing workspace directory left by a previous incomplete attempt', async () => {
    const client = new BrowserGitClient('browser-git-client-test-existing-directory')
    const fs = (client as unknown as { fs: { mkdir: (path: string) => Promise<void> } }).fs
    await fs.mkdir('/workspaces').catch(() => {})
    await fs.mkdir('/workspaces/browser-git-client-test-existing-directory').catch(() => {})

    await expect(client.initialize('browser-git-client-test-existing-directory', files)).resolves.toMatchObject({
      initialized: true,
      branch: 'main',
    })
  })
})
