import type { FileType } from '../types/workspace'
import { isBinaryPath } from './workspaceAsset'

export function normalizeWorkspacePath(input: string) {
  const parts = input
    .trim()
    .replaceAll('\\', '/')
    .replace(/^\/+|\/+$/g, '')
    .split('/')
  if (!parts.length || parts.some((part) => !part || part === '.' || part === '..')) return null
  return parts.join('/')
}

export function fileTypeFromPath(path: string): FileType {
  if (isBinaryPath(path)) return 'asset'
  if (/\.(tsx|ts|jsx|js)$/i.test(path)) return 'tsx'
  if (/\.css$/i.test(path)) return 'css'
  if (/\.html?$/i.test(path)) return 'html'
  return 'json'
}

export function parentPath(path: string) {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
}
