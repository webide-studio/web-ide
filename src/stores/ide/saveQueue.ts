import { opfsClient } from '../../services/opfsClient'
import type { WorkspaceFile, WorkspaceFolder } from '../../types/workspace'
import type { StoreApi } from 'zustand'
import type { IdeStore } from './types'

type Setter = StoreApi<IdeStore>['setState']

const saveTimers = new Map<string, ReturnType<typeof setTimeout>>()
const saveVersions = new Map<string, number>()
// Guards bulk replacements (ZIP import, checkout, reset) against stale
// completions landing after a newer replacement or workspace switch.
let documentGeneration = 0

export function beginDocumentGeneration() {
  return ++documentGeneration
}

export function documentGenerationIs(version: number) {
  return documentGeneration === version
}

export function nextSaveVersion(fileId: string) {
  const nextVersion = (saveVersions.get(fileId) ?? 0) + 1
  saveVersions.set(fileId, nextVersion)
  return nextVersion
}

export function saveVersionIs(fileId: string, version: number) {
  return saveVersions.get(fileId) === version
}

export function cancelScheduledSave(fileId: string) {
  const timer = saveTimers.get(fileId)
  if (timer) clearTimeout(timer)
}

export function invalidateSaveVersion(fileId: string) {
  saveVersions.set(fileId, (saveVersions.get(fileId) ?? 0) + 1)
}

/** Cancels every pending write for the given files and invalidates their save
 * versions, so in-flight timers can never land after a workspace switch. */
export function flushPendingSaves(files: ReadonlyArray<{ id: string }>) {
  files.forEach((file) => {
    cancelScheduledSave(file.id)
    invalidateSaveVersion(file.id)
  })
}

export function scheduleDebouncedSave(file: WorkspaceFile, version: number, set: Setter, scope: string) {
  const previousTimer = saveTimers.get(file.id)
  if (previousTimer) clearTimeout(previousTimer)
  saveTimers.set(
    file.id,
    setTimeout(async () => {
      try {
        const analysis = await opfsClient.saveFile(file, scope)
        if (!saveVersionIs(file.id, version)) return
        set((state) => ({
          fileAnalyses: { ...state.fileAnalyses, [file.id]: analysis },
          status: 'saved',
        }))
      } catch (error) {
        console.error('Failed to save file to OPFS', error)
        if (saveVersionIs(file.id, version)) set({ status: 'unsaved' })
      }
    }, 450),
  )
}

function onPersistFailure(set: Setter) {
  return (error: unknown) => {
    console.error('OPFS write failed', error)
    set({ status: 'unsaved' })
  }
}

export function upsertWithSave(
  previousFiles: WorkspaceFile[],
  updatedFiles: WorkspaceFile[],
  scope: string,
  set: Setter,
) {
  const filesById = new Map(previousFiles.map((file) => [file.id, file]))
  updatedFiles.forEach((file) => filesById.set(file.id, file))
  set({ files: [...filesById.values()], status: 'saving' })
  updatedFiles.forEach((file) => scheduleDebouncedSave(file, nextSaveVersion(file.id), set, scope))
}

export function scheduleDelete(ids: string[], set: Setter, scope: string) {
  void Promise.all(ids.map((id) => opfsClient.deleteFile(id, scope))).then(
    () => set({ status: 'saved' }),
    onPersistFailure(set),
  )
}

export function persistFolders(folders: WorkspaceFolder[], set: Setter, scope: string) {
  void Promise.all(folders.map((folder) => opfsClient.saveFolder(folder, scope))).then(
    () => set({ status: 'saved' }),
    onPersistFailure(set),
  )
}

export function deletePersistedFolders(ids: string[], set: Setter, scope: string) {
  void Promise.all(ids.map((id) => opfsClient.deleteFolder(id, scope))).then(
    () => set({ status: 'saved' }),
    onPersistFailure(set),
  )
}
