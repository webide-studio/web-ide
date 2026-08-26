const probeName = '.web-ide-opfs-probe'

/** Verifies OPFS is not just declared but actually writable, since some
 * browsers expose the API while denying practical access (e.g. blocked
 * storage). The app refuses to boot when this returns false. */
export async function verifyOpfsSupport(): Promise<boolean> {
  try {
    if (!navigator.storage?.getDirectory) return false
    const root = await navigator.storage.getDirectory()
    const file = await root.getFileHandle(probeName, { create: true })
    const writable = await file.createWritable()
    await writable.write('ok')
    await writable.close()
    const text = await (await root.getFileHandle(probeName)).getFile().then((handle) => handle.text())
    await root.removeEntry(probeName)
    return text === 'ok'
  } catch {
    return false
  }
}
