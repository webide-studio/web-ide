import JSZip from 'jszip'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  WorkspaceArchiveException,
  downloadBlob,
  exportWorkspaceArchive,
  importWorkspaceArchive,
  maxArchiveBytes,
  maxArchiveFiles,
} from './workspaceArchive'

async function zipBlob(configure: (zip: JSZip) => void) {
  const zip = new JSZip()
  configure(zip)
  return zip.generateAsync({ type: 'blob' })
}

describe('workspace archives', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('exports and imports files, nested paths, and empty folders', async () => {
    const archive = await exportWorkspaceArchive({
      files: [{ id: 'one', name: 'App.tsx', path: 'src/App.tsx', type: 'tsx', content: 'export default 1' }],
      folders: [
        { id: 'src', name: 'src', path: 'src' },
        { id: 'empty', name: 'empty', path: 'src/empty' },
      ],
    })
    const snapshot = await importWorkspaceArchive(archive)
    expect(snapshot.files).toEqual([
      expect.objectContaining({ name: 'App.tsx', path: 'src/App.tsx', content: 'export default 1', type: 'tsx' }),
    ])
    expect(snapshot.folders.map((folder) => folder.path)).toEqual(['src', 'src/empty'])
  })

  it('round-trips binary assets without treating their bytes as text', async () => {
    const archive = await exportWorkspaceArchive({
      files: [
        {
          id: 'logo',
          name: 'logo.png',
          path: 'assets/logo.png',
          type: 'asset',
          encoding: 'base64',
          mimeType: 'image/png',
          content: 'AAEC/w==',
        },
      ],
      folders: [{ id: 'assets', name: 'assets', path: 'assets' }],
    })
    const snapshot = await importWorkspaceArchive(archive)
    expect(snapshot.files).toEqual([
      expect.objectContaining({
        path: 'assets/logo.png',
        type: 'asset',
        encoding: 'base64',
        mimeType: 'image/png',
        content: 'AAEC/w==',
      }),
    ])
  })

  it('detects binary ZIP entries even when their filename has no known extension', async () => {
    const archive = await zipBlob((zip) => zip.file('assets/payload.data', new Uint8Array([0, 1, 2, 255])))
    const snapshot = await importWorkspaceArchive(archive)
    expect(snapshot.files[0]).toEqual(
      expect.objectContaining({ type: 'asset', encoding: 'base64', content: 'AAEC/w==' }),
    )
  })

  it('rejects invalid, empty, over-count, and over-size archives', async () => {
    await expect(importWorkspaceArchive(new Blob(['not a zip']))).rejects.toMatchObject({
      reason: 'invalidArchive',
    } satisfies Partial<WorkspaceArchiveException>)
    await expect(importWorkspaceArchive(await zipBlob(() => {}))).rejects.toMatchObject({
      reason: 'emptyArchive',
    } satisfies Partial<WorkspaceArchiveException>)
    await expect(
      importWorkspaceArchive(
        await zipBlob((zip) => {
          for (let index = 0; index <= maxArchiveFiles; index += 1) zip.file(`files/${index}.txt`, '')
        }),
      ),
    ).rejects.toMatchObject({ reason: 'tooManyFiles' } satisfies Partial<WorkspaceArchiveException>)
    await expect(
      importWorkspaceArchive(await zipBlob((zip) => zip.file('large.txt', 'a'.repeat(maxArchiveBytes + 1)))),
    ).rejects.toMatchObject({ reason: 'archiveTooLarge' } satisfies Partial<WorkspaceArchiveException>)
  })

  it('downloads blobs using an object URL', () => {
    const createObjectURL = vi.fn(() => 'blob:workspace')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    downloadBlob(new Blob(['workspace']), 'workspace.txt')
    expect(createObjectURL).toHaveBeenCalled()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:workspace')
    expect(click).toHaveBeenCalled()
  })
})
