import { opfsClient } from '../../services/opfsClient'
import type { StateCreator } from 'zustand'
import { starterFiles } from '../../data/workspace'
import type { WorkspaceFile, WorkspaceMeta } from '../../types/workspace'
import {
  createId,
  defaultWorkspaceId,
  dropSession,
  freshStarterFiles,
  readSession,
  readWorkspaceRegistry,
  writeWorkspaceRegistry,
} from './persistence'
import { flushPendingSaves } from './saveQueue'
import type { IdeStore, WorkspaceSlice } from './types'

const restoredActiveFile = (files: WorkspaceFile[], wanted?: string) =>
  files.find((file) => file.id === wanted)?.id ?? files[0]?.id ?? ''

export function createWorkspaceSlice(
  set: Parameters<StateCreator<IdeStore, [], [], WorkspaceSlice>>[0],
  get: () => IdeStore,
): WorkspaceSlice {
  const registry = readWorkspaceRegistry()
  return {
    workspaces: registry.workspaces,
    activeWorkspaceId: registry.activeId,
    isHydrating: true,
    hydrateWorkspace: async () => {
      if (get().storageMode !== 'loading') return
      const result = await opfsClient.hydrate(starterFiles, get().activeWorkspaceId)
      const fileAnalyses = Object.fromEntries(result.files.map((file, index) => [file.id, result.analyses[index]]))
      const session = readSession(get().activeWorkspaceId)
      set({
        files: result.files,
        folders: result.folders,
        fileAnalyses,
        activeId: restoredActiveFile(result.files, session.activeFileId),
        isExplorerOpen: session.explorerOpen ?? false,
        isPreviewOpen: session.previewOpen ?? false,
        isGitOpen: session.gitOpen ?? false,
        isTerminalOpen: session.terminalOpen ?? true,
        isHydrating: false,
        storageMode: result.storage,
      })
    },
    createWorkspace: async (name) => {
      const id = createId('ws')
      const meta: WorkspaceMeta = { id, name: name?.trim() ?? '', createdAt: Date.now() }
      const state = get()
      const workspaces = [...state.workspaces, meta]
      writeWorkspaceRegistry({ workspaces, activeId: id })
      // Seed the fresh workspace with its own copy of the starter project.
      const files = freshStarterFiles()
      flushPendingSaves(state.files)
      set((current) => ({
        workspaces,
        activeWorkspaceId: id,
        files,
        folders: [],
        activeId: files[0].id,
        fileAnalyses: {},
        isExplorerOpen: false,
        isPaletteOpen: false,
        isPreviewOpen: false,
        isGitOpen: false,
        isTerminalOpen: true,
        status: 'saving',
        previewVersion: current.previewVersion + 1,
        gitState: { initialized: false, branch: 'main', branches: [], changes: [], commits: [] },
      }))
      await opfsClient.replaceWorkspace({ files, folders: [] }, id)
      return id
    },
    switchWorkspace: async (id) => {
      const state = get()
      // Same-id switches are allowed as a forced reload (used after clearing a
      // recreated default workspace); unknown ids are rejected.
      if (!state.workspaces.some((item) => item.id === id)) return
      flushPendingSaves(state.files)
      writeWorkspaceRegistry({ workspaces: state.workspaces, activeId: id })
      set({ activeWorkspaceId: id, isHydrating: true })
      try {
        const result = await opfsClient.hydrate(starterFiles, id)
        const fileAnalyses = Object.fromEntries(result.files.map((file, index) => [file.id, result.analyses[index]]))
        const session = readSession(id)
        set({
          files: result.files,
          folders: result.folders,
          fileAnalyses,
          activeId: restoredActiveFile(result.files, session.activeFileId),
          isExplorerOpen: session.explorerOpen ?? false,
          isPreviewOpen: session.previewOpen ?? false,
          isGitOpen: session.gitOpen ?? false,
          isTerminalOpen: session.terminalOpen ?? true,
          storageMode: result.storage,
          isHydrating: false,
          status: 'saved',
          previewVersion: get().previewVersion + 1,
          gitState: { initialized: false, branch: 'main', branches: [], changes: [], commits: [] },
        })
      } catch (error) {
        // Roll the registry and activation back so they never point at content
        // that failed to load; the previous files stay visible. Then rethrow.
        writeWorkspaceRegistry({ workspaces: state.workspaces, activeId: state.activeWorkspaceId })
        set({ activeWorkspaceId: state.activeWorkspaceId, isHydrating: false })
        throw error
      }
    },
    renameWorkspace: (id, name) => {
      const trimmed = name.trim()
      if (!trimmed) return
      const state = get()
      const workspaces = state.workspaces.map((item) => (item.id === id ? { ...item, name: trimmed } : item))
      writeWorkspaceRegistry({ workspaces, activeId: state.activeWorkspaceId })
      set({ workspaces })
    },
    deleteWorkspace: async (id) => {
      const state = get()
      const remaining = state.workspaces.filter((item) => item.id !== id)
      // The IDE always needs at least one workspace; recreate a default one.
      if (!remaining.length) remaining.push({ id: defaultWorkspaceId, name: '', createdAt: Date.now() })
      dropSession(id)
      void opfsClient.clearWorkspace(id).catch((error) => {
        console.error('Failed to clear workspace storage', error)
      })
      dropSession(id)
      const wasActive = state.activeWorkspaceId === id
      const nextActiveId = wasActive ? remaining[0].id : state.activeWorkspaceId
      writeWorkspaceRegistry({ workspaces: remaining, activeId: nextActiveId })
      set({ workspaces: remaining })
      if (wasActive) await get().switchWorkspace(nextActiveId)
    },
  }
}
