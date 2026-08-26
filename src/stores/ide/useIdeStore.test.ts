import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { WorkspaceFile } from '../../types/workspace'

vi.mock('../../services/opfsClient', () => ({
  opfsClient: {
    hydrate: vi.fn(),
    saveFile: vi.fn(),
    deleteFile: vi.fn(),
    saveFolder: vi.fn(),
    deleteFolder: vi.fn(),
    replaceWorkspace: vi.fn(),
    clearWorkspace: vi.fn(async () => undefined),
  },
}))

import { opfsClient } from '../../services/opfsClient'
import { useIdeStore } from './index'

const initialFiles: WorkspaceFile[] = [
  { id: 'app', name: 'App.tsx', path: 'src/App.tsx', type: 'tsx', content: 'export {}' },
  { id: 'json', name: 'package.json', path: 'package.json', type: 'json', content: '{}' },
]

function resetStore() {
  useIdeStore.setState({
    files: initialFiles.map((file) => ({ ...file })),
    folders: [],
    activeId: 'app',
    storageMode: 'opfs',
    status: 'ready',
    isExplorerOpen: true,
    isPaletteOpen: false,
    isPreviewOpen: false,
    isTerminalOpen: true,
    isHydrating: false,
    query: '',
    fileAnalyses: {},
    editorSettings: {
      fontSize: 13,
      lineWrap: false,
      tabSize: 2,
      insertSpaces: true,
      formatOnSave: false,
      vimMode: false,
      minimap: true,
    },
    workspaces: [
      { id: 'default', name: '', createdAt: 1 },
      { id: 'ws-side', name: 'Side project', createdAt: 2 },
    ],
    activeWorkspaceId: 'default',
    previewVersion: 0,
    gitState: { initialized: true, branch: 'main', branches: ['main'], changes: [], commits: [] },
  })
}

describe('IDE workspace store', () => {
  beforeEach(() => {
    resetStore()
    localStorage.removeItem('web-ide-session')
    vi.mocked(opfsClient.hydrate).mockReset()
    vi.mocked(opfsClient.saveFile).mockReset().mockResolvedValue({ bytes: 0, lines: 0, isLarge: false })
    vi.mocked(opfsClient.deleteFile).mockReset().mockResolvedValue(undefined)
    vi.mocked(opfsClient.saveFolder).mockReset().mockResolvedValue(undefined)
    vi.mocked(opfsClient.deleteFolder).mockReset().mockResolvedValue(undefined)
    vi.mocked(opfsClient.replaceWorkspace).mockReset().mockResolvedValue([])
    vi.mocked(opfsClient.clearWorkspace).mockReset().mockResolvedValue(undefined)
  })

  it('creates, selects and validates files', () => {
    expect(useIdeStore.getState().createFile('src/components/Button.tsx')).toEqual({ ok: true })
    expect(useIdeStore.getState().activeId).not.toBe('app')
    expect(useIdeStore.getState().files.at(-1)?.path).toBe('src/components/Button.tsx')
    expect(useIdeStore.getState().createFile('src/components/Button.tsx')).toEqual({ ok: false, error: 'pathExists' })
    expect(useIdeStore.getState().createFile('../outside.ts')).toEqual({ ok: false, error: 'invalidPath' })
  })

  it('adds binary assets as immutable workspace files and rejects collisions', () => {
    expect(
      useIdeStore
        .getState()
        .addAssets([
          { name: 'logo.png', path: 'assets/logo.png', encoding: 'base64', mimeType: 'image/png', content: 'AAEC/w==' },
        ]),
    ).toEqual({ ok: true, count: 1 })
    const asset = useIdeStore.getState().files.find((file) => file.path === 'assets/logo.png')
    expect(asset).toEqual(expect.objectContaining({ type: 'asset', encoding: 'base64', mimeType: 'image/png' }))
    useIdeStore.getState().updateFileContent(asset!.id, 'not editable')
    expect(useIdeStore.getState().files.find((file) => file.id === asset!.id)?.content).toBe('AAEC/w==')
    expect(
      useIdeStore
        .getState()
        .addAssets([
          { name: 'logo.png', path: 'assets/logo.png', encoding: 'base64', mimeType: 'image/png', content: 'AAEC/w==' },
        ]),
    ).toEqual({ ok: false, error: 'pathExists' })
  })

  it('renames files and protects collisions', () => {
    expect(useIdeStore.getState().renameFile('app', 'src/Main.tsx')).toEqual({ ok: true })
    expect(useIdeStore.getState().files.find((file) => file.id === 'app')?.path).toBe('src/Main.tsx')
    expect(useIdeStore.getState().renameFile('app', 'package.json')).toEqual({ ok: false, error: 'pathExists' })
    expect(useIdeStore.getState().renameFile('missing', 'src/Other.tsx')).toEqual({ ok: false, error: 'notFound' })
  })

  it('manages folders and moves descendant files during rename', () => {
    expect(useIdeStore.getState().createFolder('src/components')).toEqual({ ok: true })
    const folder = useIdeStore.getState().folders[0]
    useIdeStore.getState().createFile('src/components/Button.tsx')
    expect(useIdeStore.getState().renameFolder(folder.id, 'src/ui')).toEqual({ ok: true })
    expect(useIdeStore.getState().files.some((file) => file.path === 'src/ui/Button.tsx')).toBe(true)
    expect(useIdeStore.getState().deleteFolder(folder.id)).toEqual({ ok: true })
    expect(useIdeStore.getState().files.some((file) => file.path === 'src/ui/Button.tsx')).toBe(false)
  })

  it('does not remove the final file', () => {
    useIdeStore.setState({ files: [initialFiles[0]], activeId: 'app' })
    useIdeStore.getState().deleteFiles(['app'])
    expect(useIdeStore.getState().files).toHaveLength(1)
  })

  it('replaces and resets a workspace', async () => {
    await useIdeStore.getState().replaceWorkspace({
      files: [{ id: 'imported', name: 'index.html', path: 'index.html', type: 'html', content: '<main />' }],
      folders: [{ id: 'assets', name: 'assets', path: 'assets' }],
    })
    expect(useIdeStore.getState().files).toEqual([expect.objectContaining({ id: 'imported', path: 'index.html' })])
    expect(useIdeStore.getState().folders).toEqual([expect.objectContaining({ path: 'assets' })])
    await useIdeStore.getState().resetWorkspace()
    expect(useIdeStore.getState().files.map((file) => file.path)).toEqual([
      'src/App.tsx',
      'src/main.tsx',
      'src/styles.css',
      'index.html',
      'package.json',
    ])
    expect(useIdeStore.getState().folders).toEqual([])
  })

  it('persists bounded editor preferences in state', () => {
    useIdeStore.getState().setEditorFontSize(50)
    expect(useIdeStore.getState().editorSettings.fontSize).toBe(18)
    useIdeStore.getState().setEditorFontSize(1)
    expect(useIdeStore.getState().editorSettings.fontSize).toBe(11)
    useIdeStore.getState().toggleEditorLineWrap()
    expect(useIdeStore.getState().editorSettings.lineWrap).toBe(true)
    useIdeStore.getState().patchEditorSettings({ tabSize: 8, formatOnSave: true, insertSpaces: false })
    expect(useIdeStore.getState().editorSettings).toMatchObject({ tabSize: 8, formatOnSave: true, insertSpaces: false })
  })

  it('creates a workspace with a fresh starter project and activates it', async () => {
    const id = await useIdeStore.getState().createWorkspace('Experiment')
    expect(useIdeStore.getState().activeWorkspaceId).toBe(id)
    const state = useIdeStore.getState()
    expect(state.workspaces.map((item) => item.name)).toEqual(['', 'Side project', 'Experiment'])
    expect(state.files.map((file) => file.path)).toEqual([
      'src/App.tsx',
      'src/main.tsx',
      'src/styles.css',
      'index.html',
      'package.json',
    ])
    expect(state.files.some((file) => file.id === 'app')).toBe(false)
    expect(state.gitState.initialized).toBe(false)
    const saved = JSON.parse(localStorage.getItem('web-ide-workspaces') ?? '{}')
    expect(saved.activeId).toBe(id)
  })

  it('switches workspaces through the scoped hydrate and resets transient state', async () => {
    vi.mocked(opfsClient.hydrate).mockResolvedValue({
      files: [{ id: 'side-main', name: 'main.py', path: 'main.py', type: 'json' as never, content: 'print(1)' }],
      folders: [],
      analyses: [{ bytes: 8, lines: 1, isLarge: false }],
      storage: 'opfs',
    })
    await useIdeStore.getState().switchWorkspace('ws-side')
    expect(opfsClient.hydrate).toHaveBeenCalledWith(expect.anything(), 'ws-side')
    const state = useIdeStore.getState()
    expect(state.activeWorkspaceId).toBe('ws-side')
    expect(state.files.map((file) => file.path)).toEqual(['main.py'])
    expect(state.activeId).toBe('side-main')
    expect(state.isHydrating).toBe(false)
    expect(state.previewVersion).toBe(1)
    expect(JSON.parse(localStorage.getItem('web-ide-workspaces') ?? '{}').activeId).toBe('ws-side')
  })

  it('rejects switching to an unknown workspace id', async () => {
    await useIdeStore.getState().switchWorkspace('missing')
    expect(useIdeStore.getState().activeWorkspaceId).toBe('default')
    expect(opfsClient.hydrate).not.toHaveBeenCalled()
  })

  it('renames and deletes workspaces, clearing storage of the deleted scope', async () => {
    useIdeStore.getState().renameWorkspace('ws-side', 'Renamed')
    expect(useIdeStore.getState().workspaces.find((item) => item.id === 'ws-side')?.name).toBe('Renamed')
    useIdeStore.getState().renameWorkspace('ws-side', '   ')
    expect(useIdeStore.getState().workspaces.find((item) => item.id === 'ws-side')?.name).toBe('Renamed')

    vi.mocked(opfsClient.hydrate).mockResolvedValue({
      files: initialFiles.map((file) => ({ ...file })),
      folders: [],
      analyses: [],
      storage: 'opfs',
    })
    await useIdeStore.getState().deleteWorkspace('ws-side')
    expect(useIdeStore.getState().workspaces.map((item) => item.id)).toEqual(['default'])
    expect(opfsClient.clearWorkspace).toHaveBeenCalledWith('ws-side')
    // The active workspace was untouched, so no reload happened.
    expect(useIdeStore.getState().activeWorkspaceId).toBe('default')
  })

  it('falls back to the remaining workspace when the active one is deleted', async () => {
    vi.mocked(opfsClient.hydrate).mockResolvedValue({
      files: initialFiles.map((file) => ({ ...file })),
      folders: [],
      analyses: [],
      storage: 'opfs',
    })
    await useIdeStore.getState().deleteWorkspace('default')
    const state = useIdeStore.getState()
    expect(state.workspaces.map((item) => item.id)).toEqual(['ws-side'])
    expect(state.activeWorkspaceId).toBe('ws-side')
    expect(opfsClient.hydrate).toHaveBeenLastCalledWith(expect.anything(), 'ws-side')
  })

  it('recreates a default workspace when the last one is deleted', async () => {
    localStorage.setItem(
      'web-ide-workspaces',
      JSON.stringify({ workspaces: [{ id: 'solo-ws', name: 'Only', createdAt: 3 }], activeId: 'solo-ws' }),
    )
    useIdeStore.setState({ workspaces: [{ id: 'solo-ws', name: 'Only', createdAt: 3 }], activeWorkspaceId: 'solo-ws' })
    vi.mocked(opfsClient.hydrate).mockResolvedValue({
      files: initialFiles.map((file) => ({ ...file })),
      folders: [],
      analyses: [],
      storage: 'opfs',
    })
    await useIdeStore.getState().deleteWorkspace('solo-ws')
    const state = useIdeStore.getState()
    expect(state.workspaces.map((item) => item.id)).toEqual(['default'])
    expect(state.activeWorkspaceId).toBe('default')
  })

  it('rolls back activation when switching to a workspace fails to hydrate', async () => {
    vi.mocked(opfsClient.hydrate).mockRejectedValue(new Error('hydrate failed'))
    await expect(useIdeStore.getState().switchWorkspace('ws-side')).rejects.toThrow('hydrate failed')
    const state = useIdeStore.getState()
    // Registry and activation point back at the previous workspace, whose
    // files are still the ones on screen.
    expect(state.activeWorkspaceId).toBe('default')
    expect(state.isHydrating).toBe(false)
    expect(state.files.map((file) => file.id)).toEqual(['app', 'json'])
    expect(JSON.parse(localStorage.getItem('web-ide-workspaces') ?? '{}').activeId).toBe('default')
  })

  it('restores the per-workspace editor session on switch and hydrate', async () => {
    localStorage.setItem(
      'web-ide-session',
      JSON.stringify({
        'ws-side': { activeFileId: 'side-json', explorerOpen: true, terminalOpen: false },
        default: { activeFileId: 'missing-file', previewOpen: true },
      }),
    )
    vi.mocked(opfsClient.hydrate).mockImplementation(async (_starter, scope) =>
      scope === 'ws-side'
        ? {
            files: [
              { id: 'side-main', name: 'main.py', path: 'main.py', type: 'json' as never, content: 'print(1)' },
              { id: 'side-json', name: 'data.json', path: 'data.json', type: 'json', content: '{}' },
            ],
            folders: [],
            analyses: [
              { bytes: 8, lines: 1, isLarge: false },
              { bytes: 2, lines: 1, isLarge: false },
            ],
            storage: 'opfs',
          }
        : {
            files: initialFiles.map((file) => ({ ...file })),
            folders: [],
            analyses: [],
            storage: 'opfs',
          },
    )
    await useIdeStore.getState().switchWorkspace('ws-side')
    let state = useIdeStore.getState()
    expect(state.activeId).toBe('side-json')
    expect(state.isExplorerOpen).toBe(true)
    expect(state.isTerminalOpen).toBe(false)

    // Unknown ids fall back to the first file; unlisted flags keep defaults.
    await useIdeStore.getState().switchWorkspace('default')
    state = useIdeStore.getState()
    expect(state.activeId).toBe('app')
    expect(state.isPreviewOpen).toBe(true)
    expect(state.isExplorerOpen).toBe(false)
    expect(state.isTerminalOpen).toBe(true)
  })

  it('records the active file and panel visibility into the session', () => {
    useIdeStore.getState().selectFile('json')
    useIdeStore.getState().openPreview()
    useIdeStore.getState().toggleTerminal()
    const saved = JSON.parse(localStorage.getItem('web-ide-session') ?? '{}')
    expect(saved.default).toMatchObject({ activeFileId: 'json', explorerOpen: false, previewOpen: true })
  })

  it('drops the editor session of a deleted workspace', async () => {
    localStorage.setItem('web-ide-session', JSON.stringify({ 'ws-side': { explorerOpen: true } }))
    vi.mocked(opfsClient.hydrate).mockResolvedValue({
      files: initialFiles.map((file) => ({ ...file })),
      folders: [],
      analyses: [],
      storage: 'opfs',
    })
    await useIdeStore.getState().deleteWorkspace('ws-side')
    expect(JSON.parse(localStorage.getItem('web-ide-session') ?? '{}')['ws-side']).toBeUndefined()
  })
})
