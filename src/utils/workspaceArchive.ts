import JSZip from 'jszip'
import type { WorkspaceFile, WorkspaceFolder, WorkspaceSnapshot } from '../types/workspace'
import { fileTypeFromPath, normalizeWorkspacePath, parentPath } from './workspacePath'
import { bytesToBase64, isBinaryPath, mimeTypeFromPath } from './workspaceAsset'

export const maxArchiveFiles = 1_000
export const maxArchiveBytes = 25 * 1024 * 1024

export type WorkspaceArchiveError = 'invalidArchive' | 'emptyArchive' | 'tooManyFiles' | 'archiveTooLarge'

export class WorkspaceArchiveException extends Error {
  constructor(readonly reason: WorkspaceArchiveError) {
    super(reason)
  }
}

function id(prefix: 'file' | 'folder', index: number) {
  return `${prefix}-import-${globalThis.crypto?.randomUUID?.() ?? index.toString(36)}`
}

function archivePath(name: string) {
  return normalizeWorkspacePath(name.replace(/\/$/, ''))
}

function addParentFolders(paths: Iterable<string>) {
  const folders = new Set<string>()
  for (const path of paths) {
    let current = parentPath(path)
    while (current) {
      folders.add(current)
      current = parentPath(current)
    }
  }
  return folders
}

function looksBinary(bytes: Uint8Array) {
  const sample = bytes.subarray(0, 8_192)
  let controls = 0
  for (const byte of sample) {
    if (byte === 0) return true
    if (byte < 7 || (byte > 14 && byte < 32)) controls += 1
  }
  return sample.length > 0 && controls / sample.length > 0.03
}

export async function importWorkspaceArchive(archive: Blob): Promise<WorkspaceSnapshot> {
  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(archive)
  } catch {
    throw new WorkspaceArchiveException('invalidArchive')
  }

  const entries = Object.values(zip.files)
  const fileEntries = entries.filter((entry) => !entry.dir && archivePath(entry.name))
  if (!fileEntries.length) throw new WorkspaceArchiveException('emptyArchive')
  if (fileEntries.length > maxArchiveFiles) throw new WorkspaceArchiveException('tooManyFiles')

  let totalBytes = 0
  const files: WorkspaceFile[] = []
  for (const [index, entry] of fileEntries.entries()) {
    const path = archivePath(entry.name)
    if (!path) continue
    const bytes = await entry.async('uint8array')
    const binary = isBinaryPath(path) || looksBinary(bytes)
    const content = binary ? bytesToBase64(bytes) : new TextDecoder().decode(bytes)
    totalBytes += bytes.byteLength
    if (totalBytes > maxArchiveBytes) throw new WorkspaceArchiveException('archiveTooLarge')
    files.push({
      id: id('file', index),
      name: path.split('/').at(-1) ?? path,
      path,
      type: binary ? 'asset' : fileTypeFromPath(path),
      content,
      ...(binary ? { encoding: 'base64' as const, mimeType: mimeTypeFromPath(path) } : {}),
    })
  }

  const explicitFolders = entries
    .filter((entry) => entry.dir)
    .map((entry) => archivePath(entry.name))
    .filter((path): path is string => Boolean(path))
  const paths = new Set([...explicitFolders, ...addParentFolders(files.map((file) => file.path))])
  const folders: WorkspaceFolder[] = [...paths]
    .sort((left, right) => left.localeCompare(right))
    .map((path, index) => ({ id: id('folder', index), name: path.split('/').at(-1) ?? path, path }))
  return { files, folders }
}

export async function exportWorkspaceArchive({ files, folders }: WorkspaceSnapshot) {
  const zip = new JSZip()
  folders.forEach((folder) => zip.folder(folder.path))
  files.forEach((file) =>
    zip.file(
      file.path,
      file.encoding === 'base64'
        ? Uint8Array.from(atob(file.content), (character) => character.charCodeAt(0))
        : file.content,
    ),
  )
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } })
}

export function downloadBlob(blob: Blob, filename: string) {
  const anchor = document.createElement('a')
  const url = URL.createObjectURL(blob)
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
