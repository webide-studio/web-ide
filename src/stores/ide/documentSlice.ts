import { opfsClient } from '../../services/opfsClient'
import type { StateCreator } from 'zustand'
import { starterFiles } from '../../data/workspace'
import type { WorkspaceFile, WorkspaceFolder, WorkspaceSnapshot } from '../../types/workspace'
import { fileTypeFromPath, normalizeWorkspacePath } from '../../utils/workspacePath'
import { assetSize, isBinaryAsset } from '../../utils/workspaceAsset'
import {
  beginDocumentGeneration,
  cancelScheduledSave,
  deletePersistedFolders,
  documentGenerationIs,
  flushPendingSaves,
  invalidateSaveVersion,
  nextSaveVersion,
  persistFolders,
  saveVersionIs,
  scheduleDelete,
  scheduleDebouncedSave,
  upsertWithSave,
} from './saveQueue'
import { createId, maxAssetBytes } from './persistence'
import type { AssetDraft, DocumentSlice, IdeStore } from './types'

export function createDocumentSlice(
  set: Parameters<StateCreator<IdeStore, [], [], DocumentSlice>>[0],
  get: () => IdeStore,
): DocumentSlice {
  return {
    files: starterFiles,
    folders: [],
    activeId: 'app',
    fileAnalyses: {},
    status: 'ready',
    storageMode: 'loading',
    selectFile: (id) => set({ activeId: id, isExplorerOpen: false, isPaletteOpen: false, query: '' }),
    updateActiveFile: (content) => get().updateFileContent(get().activeId, content),
    updateFileContent: (id, content) => {
      const state = get()
      const currentFile = state.files.find((file) => file.id === id)
      if (!currentFile || isBinaryAsset(currentFile)) return
      const updatedFile = { ...currentFile, content }
      const nextVersion = nextSaveVersion(updatedFile.id)
      set((current) => ({
        files: current.files.map((file) => (file.id === updatedFile.id ? updatedFile : file)),
        status: current.storageMode === 'opfs' ? 'saving' : 'unsaved',
      }))
      if (state.storageMode === 'opfs') scheduleDebouncedSave(updatedFile, nextVersion, set, state.activeWorkspaceId)
    },
    saveActiveFile: async () => {
      const state = get()
      const file = state.files.find((item) => item.id === state.activeId)
      if (!file || state.storageMode !== 'opfs') return
      cancelScheduledSave(file.id)
      const nextVersion = nextSaveVersion(file.id)
      set({ status: 'saving' })
      try {
        const analysis = await opfsClient.saveFile(file, state.activeWorkspaceId)
        if (saveVersionIs(file.id, nextVersion))
          set((current) => ({ fileAnalyses: { ...current.fileAnalyses, [file.id]: analysis }, status: 'saved' }))
      } catch {
        if (saveVersionIs(file.id, nextVersion)) set({ status: 'unsaved', storageMode: 'memory' })
      }
    },
    upsertFiles: (updatedFiles) =>
      upsertWithSave(get().files, updatedFiles, get().storageMode, get().activeWorkspaceId, set),
    deleteFiles: (ids) => {
      const state = get()
      ids.forEach((id) => {
        cancelScheduledSave(id)
        invalidateSaveVersion(id)
      })
      const remainingFiles = state.files.filter((file) => !ids.includes(file.id))
      if (!remainingFiles.length) return
      set({
        files: remainingFiles,
        activeId: ids.includes(state.activeId) ? (remainingFiles[0]?.id ?? '') : state.activeId,
        status: state.storageMode === 'opfs' ? 'saving' : 'unsaved',
      })
      if (state.storageMode === 'opfs') scheduleDelete(ids, set, state.activeWorkspaceId)
    },
    upsertFolders: (updatedFolders) => {
      const state = get()
      const foldersById = new Map(state.folders.map((folder) => [folder.id, folder]))
      updatedFolders.forEach((folder) => foldersById.set(folder.id, folder))
      set({ folders: [...foldersById.values()], status: state.storageMode === 'opfs' ? 'saving' : 'unsaved' })
      if (state.storageMode === 'opfs') persistFolders(updatedFolders, set, state.activeWorkspaceId)
    },
    deleteFolders: (ids) => {
      const state = get()
      set({
        folders: state.folders.filter((folder) => !ids.includes(folder.id)),
        status: state.storageMode === 'opfs' ? 'saving' : 'unsaved',
      })
      if (state.storageMode === 'opfs') deletePersistedFolders(ids, set, state.activeWorkspaceId)
    },
    createFile: (input) => {
      const path = normalizeWorkspacePath(input)
      if (!path) return { ok: false, error: 'invalidPath' }
      const state = get()
      if (state.files.some((file) => file.path === path) || state.folders.some((folder) => folder.path === path))
        return { ok: false, error: 'pathExists' }
      const file: WorkspaceFile = {
        id: createId('file'),
        name: path.split('/').at(-1) ?? path,
        path,
        type: fileTypeFromPath(path),
        content: '',
      }
      get().upsertFiles([file])
      set({ activeId: file.id, isExplorerOpen: false })
      return { ok: true }
    },
    addAssets: (assets: AssetDraft[]) => {
      const state = get()
      const paths = new Set([...state.files.map((file) => file.path), ...state.folders.map((folder) => folder.path)])
      const next: WorkspaceFile[] = []
      for (const asset of assets) {
        const path = normalizeWorkspacePath(asset.path)
        if (!path) return { ok: false, error: 'invalidPath' }
        if (paths.has(path)) return { ok: false, error: 'pathExists' }
        const file: WorkspaceFile = {
          id: createId('asset'),
          name: path.split('/').at(-1) ?? path,
          path,
          type: 'asset',
          content: asset.content,
          encoding: 'base64',
          mimeType: asset.mimeType,
        }
        if (assetSize(file) > maxAssetBytes) return { ok: false, error: 'assetTooLarge' }
        paths.add(path)
        next.push(file)
      }
      if (!next.length) return { ok: true, count: 0 }
      get().upsertFiles(next)
      set({ activeId: next[0].id, isExplorerOpen: false })
      return { ok: true, count: next.length }
    },
    renameFile: (id, input) => {
      const path = normalizeWorkspacePath(input)
      if (!path) return { ok: false, error: 'invalidPath' }
      const state = get()
      const file = state.files.find((item) => item.id === id)
      if (!file) return { ok: false, error: 'notFound' }
      if (
        state.files.some((item) => item.id !== id && item.path === path) ||
        state.folders.some((folder) => folder.path === path)
      )
        return { ok: false, error: 'pathExists' }
      get().upsertFiles([{ ...file, name: path.split('/').at(-1) ?? path, path, type: fileTypeFromPath(path) }])
      return { ok: true }
    },
    createFolder: (input) => {
      const path = normalizeWorkspacePath(input)
      if (!path) return { ok: false, error: 'invalidPath' }
      const state = get()
      if (state.folders.some((folder) => folder.path === path) || state.files.some((file) => file.path === path))
        return { ok: false, error: 'pathExists' }
      const folder: WorkspaceFolder = { id: createId('folder'), name: path.split('/').at(-1) ?? path, path }
      get().upsertFolders([folder])
      return { ok: true }
    },
    renameFolder: (id, input) => {
      const path = normalizeWorkspacePath(input)
      const state = get()
      const folder = state.folders.find((item) => item.id === id)
      if (!folder) return { ok: false, error: 'notFound' }
      if (!path) return { ok: false, error: 'invalidPath' }
      if (
        path === folder.path ||
        path.startsWith(`${folder.path}/`) ||
        state.folders.some((item) => item.id !== id && (item.path === path || item.path.startsWith(`${path}/`))) ||
        state.files.some((file) => file.path === path || file.path.startsWith(`${path}/`))
      )
        return { ok: false, error: 'pathExists' }
      const affectedFolders = state.folders
        .filter((item) => item.path === folder.path || item.path.startsWith(`${folder.path}/`))
        .map((item) => ({
          ...item,
          path: `${path}${item.path.slice(folder.path.length)}`,
          name: `${path}${item.path.slice(folder.path.length)}`.split('/').at(-1) ?? item.name,
        }))
      const affectedFiles = state.files
        .filter((file) => file.path.startsWith(`${folder.path}/`))
        .map((file) => {
          const nextPath = `${path}${file.path.slice(folder.path.length)}`
          return {
            ...file,
            path: nextPath,
            name: nextPath.split('/').at(-1) ?? file.name,
            type: fileTypeFromPath(nextPath),
          }
        })
      set({
        folders: state.folders.map((item) => affectedFolders.find((next) => next.id === item.id) ?? item),
        status: state.storageMode === 'opfs' ? 'saving' : 'unsaved',
      })
      get().upsertFiles(affectedFiles)
      if (state.storageMode === 'opfs') persistFolders(affectedFolders, set, state.activeWorkspaceId)
      return { ok: true }
    },
    deleteFolder: (id) => {
      const state = get()
      const folder = state.folders.find((item) => item.id === id)
      if (!folder) return { ok: false, error: 'notFound' }
      const filesToDelete = state.files.filter((file) => file.path.startsWith(`${folder.path}/`))
      if (state.files.length === filesToDelete.length) return { ok: false, error: 'lastFile' }
      const foldersToDelete = state.folders.filter(
        (item) => item.path === folder.path || item.path.startsWith(`${folder.path}/`),
      )
      set({
        folders: state.folders.filter((item) => !foldersToDelete.some((deleted) => deleted.id === item.id)),
        status: state.storageMode === 'opfs' ? 'saving' : 'unsaved',
      })
      if (filesToDelete.length) get().deleteFiles(filesToDelete.map((file) => file.id))
      if (state.storageMode === 'opfs')
        deletePersistedFolders(
          foldersToDelete.map((item) => item.id),
          set,
          state.activeWorkspaceId,
        )
      return { ok: true }
    },
    replaceWorkspace: async (snapshot: WorkspaceSnapshot) => {
      if (!snapshot.files.length) return
      const state = get()
      const generation = beginDocumentGeneration()
      flushPendingSaves(state.files)
      set({
        files: snapshot.files,
        folders: snapshot.folders,
        activeId: snapshot.files[0].id,
        fileAnalyses: {},
        isExplorerOpen: false,
        isPaletteOpen: false,
        status: state.storageMode === 'opfs' ? 'saving' : 'unsaved',
      })
      if (state.storageMode !== 'opfs') return
      try {
        const analyses = await opfsClient.replaceWorkspace(snapshot, state.activeWorkspaceId)
        if (!documentGenerationIs(generation)) return
        set({
          fileAnalyses: Object.fromEntries(snapshot.files.map((file, index) => [file.id, analyses[index]])),
          status: 'saved',
        })
      } catch {
        if (documentGenerationIs(generation)) set({ status: 'unsaved', storageMode: 'memory' })
      }
    },
    resetWorkspace: async () =>
      get().replaceWorkspace({ files: starterFiles.map((file) => ({ ...file })), folders: [] }),
  }
}
