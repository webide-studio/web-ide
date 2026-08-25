import { describe, expect, it } from 'vitest'
import type { WorkspaceFile } from '../types/workspace'
import {
  assetDataUrl,
  assetSize,
  base64ToBytes,
  bytesToBase64,
  isBinaryAsset,
  isBinaryPath,
  mimeTypeFromPath,
} from './workspaceAsset'
import { fileTypeFromPath } from './workspacePath'

describe('workspace binary assets', () => {
  const image: WorkspaceFile = {
    id: 'logo',
    name: 'logo.png',
    path: 'assets/logo.png',
    type: 'asset',
    encoding: 'base64',
    mimeType: 'image/png',
    content: 'AAEC/w==',
  }

  it('round-trips bytes and creates safe data URLs', () => {
    const bytes = new Uint8Array([0, 1, 2, 255])
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes)
    expect(assetDataUrl(image)).toBe('data:image/png;base64,AAEC/w==')
    expect(assetSize(image)).toBe(4)
  })

  it('identifies binary extensions without changing ordinary text files', () => {
    expect(isBinaryPath('assets/logo.png')).toBe(true)
    expect(fileTypeFromPath('assets/logo.png')).toBe('asset')
    expect(fileTypeFromPath('notes.txt')).toBe('json')
    expect(isBinaryAsset(image)).toBe(true)
    expect(mimeTypeFromPath('fonts/interface.woff2')).toBe('font/woff2')
  })
})
