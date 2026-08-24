import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { WorkspaceFile } from '../types/workspace'

vi.mock('../services/opfsClient', () => ({
  opfsClient: { hydrate: vi.fn(), saveFile: vi.fn(), deleteFile: vi.fn(), saveFolder: vi.fn(), deleteFolder: vi.fn(), replaceWorkspace: vi.fn() },
}))

import { useIdeStore } from './useIdeStore'

const initialFiles: WorkspaceFile[] = [
  { id: 'app', name: 'App.tsx', path: 'src/App.tsx', type: 'tsx', content: 'export {}' },
  { id: 'json', name: 'package.json', path: 'package.json', type: 'json', content: '{}' },
]

function resetStore() {
  useIdeStore.setState({
    files: initialFiles.map((file) => ({ ...file })), folders: [], activeId: 'app', storageMode: 'memory', status: 'ready',
    isExplorerOpen: true, isPaletteOpen: false, isPreviewOpen: false, isTerminalOpen: true, isHydrating: false, query: '', fileAnalyses: {}, editorSettings: { fontSize: 13, lineWrap: false },
  })
}

describe('IDE workspace store', () => {
  beforeEach(resetStore)

  it('creates, selects and validates files', () => {
    expect(useIdeStore.getState().createFile('src/components/Button.tsx')).toEqual({ ok: true })
    expect(useIdeStore.getState().activeId).not.toBe('app')
    expect(useIdeStore.getState().files.at(-1)?.path).toBe('src/components/Button.tsx')
    expect(useIdeStore.getState().createFile('src/components/Button.tsx')).toEqual({ ok: false, error: 'pathExists' })
    expect(useIdeStore.getState().createFile('../outside.ts')).toEqual({ ok: false, error: 'invalidPath' })
  })

  it('adds binary assets as immutable workspace files and rejects collisions', () => {
    expect(useIdeStore.getState().addAssets([{ name: 'logo.png', path: 'assets/logo.png', encoding: 'base64', mimeType: 'image/png', content: 'AAEC/w==' }])).toEqual({ ok: true, count: 1 })
    const asset = useIdeStore.getState().files.find((file) => file.path === 'assets/logo.png')
    expect(asset).toEqual(expect.objectContaining({ type: 'asset', encoding: 'base64', mimeType: 'image/png' }))
    useIdeStore.getState().updateFileContent(asset!.id, 'not editable')
    expect(useIdeStore.getState().files.find((file) => file.id === asset!.id)?.content).toBe('AAEC/w==')
    expect(useIdeStore.getState().addAssets([{ name: 'logo.png', path: 'assets/logo.png', encoding: 'base64', mimeType: 'image/png', content: 'AAEC/w==' }])).toEqual({ ok: false, error: 'pathExists' })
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

  it('replaces and resets a workspace in memory mode', async () => {
    await useIdeStore.getState().replaceWorkspace({
      files: [{ id: 'imported', name: 'index.html', path: 'index.html', type: 'html', content: '<main />' }],
      folders: [{ id: 'assets', name: 'assets', path: 'assets' }],
    })
    expect(useIdeStore.getState().files).toEqual([expect.objectContaining({ id: 'imported', path: 'index.html' })])
    expect(useIdeStore.getState().folders).toEqual([expect.objectContaining({ path: 'assets' })])
    await useIdeStore.getState().resetWorkspace()
    expect(useIdeStore.getState().files.map((file) => file.path)).toEqual(['src/App.tsx', 'src/styles.css', 'index.html', 'package.json'])
    expect(useIdeStore.getState().folders).toEqual([])
  })

  it('persists bounded editor preferences in state', () => {
    useIdeStore.getState().setEditorFontSize(50)
    expect(useIdeStore.getState().editorSettings.fontSize).toBe(18)
    useIdeStore.getState().setEditorFontSize(1)
    expect(useIdeStore.getState().editorSettings.fontSize).toBe(11)
    useIdeStore.getState().toggleEditorLineWrap()
    expect(useIdeStore.getState().editorSettings.lineWrap).toBe(true)
  })
})
