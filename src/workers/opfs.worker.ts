import type { FileAnalysis, WorkspaceFile, WorkspaceFolder, WorkspaceSnapshot } from '../types/workspace'
import type { StorageHydrateResult } from '../types/storageRpc'
import { serveRpc } from './rpc'
import { assetSize, isBinaryAsset } from '../utils/workspaceAsset'

type FileMetadata = Pick<WorkspaceFile, 'id' | 'name' | 'path' | 'type'>
type Manifest = { files: FileMetadata[]; folders: WorkspaceFolder[] }

const workspaceDirectory = 'web-ide-workspace'
const defaultScope = 'default'
const filesDirectory = 'files'
const manifestName = 'manifest.json'
const largeFileThreshold = 500_000
let mutationQueue = Promise.resolve()

function analyze(file: WorkspaceFile): FileAnalysis {
  if (isBinaryAsset(file)) return { bytes: assetSize(file), lines: 0, isLarge: assetSize(file) >= largeFileThreshold }
  const content = file.content
  let lines = 1
  for (let index = 0; index < content.length; index += 1) if (content.charCodeAt(index) === 10) lines += 1
  return { bytes: new TextEncoder().encode(content).byteLength, lines, isLarge: content.length >= largeFileThreshold }
}

function normalizeFile(file: WorkspaceFile) {
  const path = file.path || (file.type === 'tsx' || file.type === 'css' ? `src/${file.name}` : file.name)
  return { ...file, path }
}

async function getRootDirectory() {
  if (!navigator.storage?.getDirectory) throw new Error('OPFS is not available in this browser')
  return navigator.storage.getDirectory()
}

async function getBaseDirectory() {
  const root = await getRootDirectory()
  return root.getDirectoryHandle(workspaceDirectory, { create: true })
}

// Each workspace persists inside its own subdirectory. The 'default' scope maps
// to the legacy base directory, so data written before multi-workspace support
// is adopted as the default workspace without any migration step.
async function getWorkspaceDirectory(scope: string) {
  const base = await getBaseDirectory()
  if (scope === defaultScope) return base
  return base.getDirectoryHandle(scope, { create: true })
}

async function clearWorkspaceScope(scope: string) {
  const parent = scope === defaultScope ? await getRootDirectory() : await getBaseDirectory()
  const name = scope === defaultScope ? workspaceDirectory : scope
  try {
    await parent.removeEntry(name, { recursive: true })
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'NotFoundError') throw error
  }
  return scope === defaultScope
    ? getBaseDirectory()
    : (await getBaseDirectory()).getDirectoryHandle(scope, { create: true })
}

async function writeJson(directory: FileSystemDirectoryHandle, name: string, value: unknown) {
  const fileHandle = await directory.getFileHandle(name, { create: true })
  const writer = await fileHandle.createWritable()
  await writer.write(JSON.stringify(value))
  await writer.close()
}

async function readJson<T>(directory: FileSystemDirectoryHandle, name: string): Promise<T | null> {
  try {
    const fileHandle = await directory.getFileHandle(name)
    return JSON.parse(await (await fileHandle.getFile()).text()) as T
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return null
    throw error
  }
}

async function readManifest(directory: FileSystemDirectoryHandle): Promise<Manifest> {
  const saved = await readJson<Manifest | FileMetadata[]>(directory, manifestName)
  return Array.isArray(saved) ? { files: saved, folders: [] } : (saved ?? { files: [], folders: [] })
}

async function writeManifest(directory: FileSystemDirectoryHandle, manifest: Manifest) {
  await writeJson(directory, manifestName, manifest)
}

async function saveWorkspaceFile(file: WorkspaceFile, scope: string) {
  const workspace = await getWorkspaceDirectory(scope)
  const files = await workspace.getDirectoryHandle(filesDirectory, { create: true })
  await writeJson(files, `${file.id}.json`, file)
  const manifest = await readManifest(workspace)
  const metadata: FileMetadata = { id: file.id, name: file.name, path: file.path, type: file.type }
  await writeManifest(workspace, {
    ...manifest,
    files: [...manifest.files.filter((item) => item.id !== file.id), metadata],
  })
  return analyze(file)
}

async function deleteWorkspaceFile(id: string, scope: string) {
  const workspace = await getWorkspaceDirectory(scope)
  const files = await workspace.getDirectoryHandle(filesDirectory, { create: true })
  try {
    await files.removeEntry(`${id}.json`)
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'NotFoundError') throw error
  }
  const manifest = await readManifest(workspace)
  await writeManifest(workspace, { ...manifest, files: manifest.files.filter((item) => item.id !== id) })
}

async function saveWorkspaceFolder(folder: WorkspaceFolder, scope: string) {
  const workspace = await getWorkspaceDirectory(scope)
  const manifest = await readManifest(workspace)
  await writeManifest(workspace, {
    ...manifest,
    folders: [...manifest.folders.filter((item) => item.id !== folder.id), folder],
  })
}

async function deleteWorkspaceFolder(id: string, scope: string) {
  const workspace = await getWorkspaceDirectory(scope)
  const manifest = await readManifest(workspace)
  await writeManifest(workspace, { ...manifest, folders: manifest.folders.filter((item) => item.id !== id) })
}

async function replaceWorkspace(snapshot: WorkspaceSnapshot, scope: string) {
  const workspace = await getWorkspaceDirectory(scope)
  const filesDirectoryHandle = await workspace.getDirectoryHandle(filesDirectory, { create: true })
  const previous = await readManifest(workspace)
  const files = snapshot.files.map(normalizeFile)
  const nextIds = new Set(files.map((file) => file.id))
  for (const file of files) await writeJson(filesDirectoryHandle, `${file.id}.json`, file)
  for (const previousFile of previous.files) {
    if (!nextIds.has(previousFile.id)) {
      try {
        await filesDirectoryHandle.removeEntry(`${previousFile.id}.json`)
      } catch (error) {
        if (!(error instanceof DOMException) || error.name !== 'NotFoundError') throw error
      }
    }
  }
  await writeManifest(workspace, {
    files: files.map(({ id, name, path, type }) => ({ id, name, path, type })),
    folders: snapshot.folders,
  })
  return files.map(analyze)
}

async function hydrate(seedFiles: WorkspaceFile[], scope: string): Promise<StorageHydrateResult> {
  const workspace = await getWorkspaceDirectory(scope)
  const filesDirectoryHandle = await workspace.getDirectoryHandle(filesDirectory, { create: true })
  const manifest = await readManifest(workspace)
  if (!manifest.files.length) {
    const analyses: FileAnalysis[] = []
    for (const file of seedFiles) analyses.push(await saveWorkspaceFile(file, scope))
    return { files: seedFiles, folders: manifest.folders, analyses, storage: 'opfs' as const }
  }

  const files = (
    await Promise.all(
      manifest.files.map(async (metadata) => readJson<WorkspaceFile>(filesDirectoryHandle, `${metadata.id}.json`)),
    )
  )
    .filter((file): file is WorkspaceFile => file !== null)
    .map(normalizeFile)
  return {
    files: files.length ? files : seedFiles,
    folders: manifest.folders,
    analyses: files.map(analyze),
    storage: 'opfs' as const,
  }
}

function enqueue<T>(operation: () => Promise<T>) {
  const result = mutationQueue.then(operation, operation)
  mutationQueue = result.then(
    () => undefined,
    () => undefined,
  )
  return result
}

serveRpc({
  hydrate: ({ seedFiles, scope }) => enqueue(() => hydrate(seedFiles, scope)),
  saveFile: ({ file, scope }) => enqueue(() => saveWorkspaceFile(normalizeFile(file), scope)),
  deleteFile: ({ id, scope }) => enqueue(() => deleteWorkspaceFile(id, scope)),
  saveFolder: ({ folder, scope }) => enqueue(() => saveWorkspaceFolder(folder, scope)),
  deleteFolder: ({ id, scope }) => enqueue(() => deleteWorkspaceFolder(id, scope)),
  clearWorkspace: ({ scope }) => enqueue(() => clearWorkspaceScope(scope)),
  replaceWorkspace: ({ snapshot, scope }) => enqueue(() => replaceWorkspace(snapshot, scope)),
})
