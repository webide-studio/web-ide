import type { WorkspaceFile } from '../types/workspace'

const binaryExtensions = new Set([
  'avif',
  'bmp',
  'gif',
  'ico',
  'jpeg',
  'jpg',
  'png',
  'webp',
  'svgz',
  'mp3',
  'ogg',
  'wav',
  'flac',
  'm4a',
  'aac',
  'mp4',
  'webm',
  'mov',
  'pdf',
  'woff',
  'woff2',
  'ttf',
  'otf',
  'eot',
  'wasm',
  'zip',
  'gz',
  'tar',
  '7z',
  'bin',
])

const mimeTypes: Record<string, string> = {
  avif: 'image/avif',
  bmp: 'image/bmp',
  gif: 'image/gif',
  ico: 'image/x-icon',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  pdf: 'application/pdf',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  eot: 'application/vnd.ms-fontobject',
  wasm: 'application/wasm',
  zip: 'application/zip',
  gz: 'application/gzip',
  tar: 'application/x-tar',
  '7z': 'application/x-7z-compressed',
  bin: 'application/octet-stream',
}

function extension(path: string) {
  return path.split('.').at(-1)?.toLowerCase() ?? ''
}

export function isBinaryPath(path: string) {
  return binaryExtensions.has(extension(path))
}
export function isBinaryAsset(file: WorkspaceFile) {
  return file.type === 'asset' || file.encoding === 'base64'
}
export function mimeTypeFromPath(path: string) {
  return mimeTypes[extension(path)] ?? 'application/octet-stream'
}

export function bytesToBase64(bytes: Uint8Array) {
  let result = ''
  const chunkSize = 0x8000
  for (let index = 0; index < bytes.length; index += chunkSize)
    result += String.fromCharCode(...bytes.subarray(index, index + chunkSize))
  return btoa(result)
}

export function base64ToBytes(base64: string) {
  const raw = atob(base64)
  const bytes = new Uint8Array(raw.length)
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index)
  return bytes
}

export function assetBytes(file: WorkspaceFile) {
  return isBinaryAsset(file) ? base64ToBytes(file.content) : new TextEncoder().encode(file.content)
}
export function assetDataUrl(file: WorkspaceFile) {
  return isBinaryAsset(file) ? `data:${file.mimeType ?? mimeTypeFromPath(file.path)};base64,${file.content}` : undefined
}
export function assetSize(file: WorkspaceFile) {
  if (!isBinaryAsset(file)) return new TextEncoder().encode(file.content).byteLength
  const padding = file.content.endsWith('==') ? 2 : file.content.endsWith('=') ? 1 : 0
  return Math.floor((file.content.length * 3) / 4) - padding
}

export async function assetFromBrowserFile(file: File) {
  return {
    name: file.name,
    path: file.name,
    type: 'asset' as const,
    encoding: 'base64' as const,
    mimeType: file.type || mimeTypeFromPath(file.name),
    content: bytesToBase64(new Uint8Array(await file.arrayBuffer())),
  }
}
