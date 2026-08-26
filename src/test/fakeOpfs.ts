// Minimal in-memory OPFS replacement covering the surface secretStore uses:
// getDirectory -> getDirectoryHandle(create) -> getFileHandle(create)
//   -> createWritable { write, close } | getFile { text }.
type FakeWritable = {
  write: (chunk: string) => Promise<void>
  close: () => Promise<void>
}

const directories = new Map<string, Map<string, string>>()

export function resetFakeOpfs() {
  directories.clear()
}

export function readFakeOpfsFile(directoryName: string, fileName: string): string | null {
  return directories.get(directoryName)?.get(fileName) ?? null
}

export function writeFakeOpfsFile(directoryName: string, fileName: string, value: string) {
  let files = directories.get(directoryName)
  if (!files) {
    files = new Map()
    directories.set(directoryName, files)
  }
  files.set(fileName, value)
}

function notFound() {
  return new DOMException('NotFoundError', 'NotFoundError')
}

function installFakeOpfs() {
  const root = {
    async getDirectoryHandle(name: string, options?: { create?: boolean }) {
      if (!directories.has(name)) {
        if (!options?.create) throw notFound()
        directories.set(name, new Map())
      }
      const files = directories.get(name)!
      return {
        async getFileHandle(fileName: string, fileOptions?: { create?: boolean }) {
          if (!files.has(fileName) && !fileOptions?.create) throw notFound()
          return {
            async createWritable(): Promise<FakeWritable> {
              return {
                write: async (chunk: string) => {
                  files.set(fileName, chunk)
                },
                close: async () => {},
              }
            },
            async getFile() {
              const text = files.get(fileName) ?? ''
              return { text: () => Promise.resolve(text) }
            },
          }
        },
      }
    },
  }
  Object.defineProperty(navigator, 'storage', {
    value: { getDirectory: () => Promise.resolve(root) },
    configurable: true,
  })
}

installFakeOpfs()
