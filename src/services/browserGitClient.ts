import LightningFS from '@isomorphic-git/lightning-fs'
import * as git from 'isomorphic-git'
import type { WorkspaceFile, WorkspaceSnapshot } from '../types/workspace'
import type { GitChange, GitCommit, GitWorkspaceState } from '../types/git'
import { fileTypeFromPath } from '../utils/workspacePath'

const directory = '/workspace'
const pathStorageKey = 'orbit-web-ide-git-paths'
const defaultState: GitWorkspaceState = { initialized: false, branch: 'main', branches: [], changes: [], commits: [] }

function bytesFromBase64(value: string) {
  const binary = atob(value)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function parentDirectories(path: string) {
  const parts = path.split('/')
  const directories: string[] = []
  for (let index = 1; index < parts.length; index += 1) directories.push(parts.slice(0, index).join('/'))
  return directories
}

function base64FromBytes(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function makeId(prefix: string) {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`
}

function isAlreadyExistsError(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'EEXIST'
}

function changeFromMatrix([path, head, workdir, stage]: [string, number, number, number]): GitChange | null {
  if (head === workdir && workdir === stage) return null
  const staged = (workdir === stage && head !== stage) || (stage === 0 && head === 1 && workdir === 0)
  const kind = workdir === 0 ? 'deleted' : head === 0 ? (stage === 0 ? 'untracked' : 'added') : 'modified'
  return { path, kind, staged }
}

export class BrowserGitClient {
  private fsInstance: LightningFS['promises'] | null = null
  private initialized = false
  private paths = new Set<string>()
  private queue = Promise.resolve()

  constructor(private readonly filesystemName = 'orbit-web-ide-git') {}

  private get fs() {
    if (!this.fsInstance) this.fsInstance = new LightningFS(this.filesystemName).promises
    return this.fsInstance
  }

  private async ensureRepository() {
    if (this.initialized) return true
    try {
      await this.fs.stat(`${directory}/.git`)
      this.initialized = true
      this.restorePaths()
      return true
    } catch {
      return false
    }
  }

  private restorePaths() {
    try {
      this.paths = new Set(JSON.parse(localStorage.getItem(pathStorageKey) ?? '[]') as string[])
    } catch {
      this.paths = new Set()
    }
  }

  private persistPaths() {
    try {
      localStorage.setItem(pathStorageKey, JSON.stringify([...this.paths]))
    } catch {
      /* IndexedDB remains the source of truth. */
    }
  }

  private async sync(files: WorkspaceFile[]) {
    const nextPaths = new Set(files.map((file) => file.path))
    for (const path of this.paths) {
      if (nextPaths.has(path)) continue
      try {
        await this.fs.unlink(`${directory}/${path}`)
      } catch {
        /* already absent */
      }
    }
    for (const file of files) {
      for (const folder of parentDirectories(file.path)) {
        try {
          await this.fs.mkdir(`${directory}/${folder}`)
        } catch {
          /* directory already exists */
        }
      }
      await this.fs.writeFile(
        `${directory}/${file.path}`,
        file.encoding === 'base64' ? bytesFromBase64(file.content) : file.content,
      )
    }
    this.paths = nextPaths
    this.persistPaths()
  }

  private async snapshot(): Promise<GitWorkspaceState> {
    if (!(await this.ensureRepository())) return defaultState
    const matrix = await git.statusMatrix({ fs: this.fs, dir: directory })
    const changes = matrix.map(changeFromMatrix).filter((change): change is GitChange => change !== null)
    const branch = (await git.currentBranch({ fs: this.fs, dir: directory, test: false })) ?? 'main'
    const branches = await git.listBranches({ fs: this.fs, dir: directory })
    let commits: GitCommit[] = []
    try {
      commits = (await git.log({ fs: this.fs, dir: directory, depth: 12 })).map((entry) => ({
        oid: entry.oid,
        message: entry.commit.message.split('\n')[0] || '',
        author: entry.commit.author.name || '',
        timestamp: entry.commit.author.timestamp * 1000,
      }))
    } catch {
      /* an empty repository has no history */
    }
    return { initialized: true, branch, branches, changes, commits }
  }

  private run<T>(operation: () => Promise<T>) {
    const result = this.queue.then(operation, operation)
    this.queue = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }

  getState(files: WorkspaceFile[]) {
    return this.run(async () => {
      if (await this.ensureRepository()) await this.sync(files)
      return this.snapshot()
    })
  }

  initialize(files: WorkspaceFile[]) {
    return this.run(async () => {
      if (!(await this.ensureRepository())) {
        try {
          await this.fs.mkdir(directory)
        } catch (error) {
          if (!isAlreadyExistsError(error)) throw error
        }
        await git.init({ fs: this.fs, dir: directory, defaultBranch: 'main' })
        this.initialized = true
      }
      await this.sync(files)
      return this.snapshot()
    })
  }

  stage(files: WorkspaceFile[], paths: string[]) {
    return this.run(async () => {
      if (!(await this.ensureRepository())) throw new Error('repositoryNotInitialized')
      await this.sync(files)
      const matrix = await git.statusMatrix({ fs: this.fs, dir: directory })
      for (const path of paths) {
        const row = matrix.find(([candidate]) => candidate === path)
        if (!row) continue
        if (row[2] === 0) await git.remove({ fs: this.fs, dir: directory, filepath: path })
        else await git.add({ fs: this.fs, dir: directory, filepath: path })
      }
      return this.snapshot()
    })
  }

  unstage(files: WorkspaceFile[], paths: string[]) {
    return this.run(async () => {
      if (!(await this.ensureRepository())) throw new Error('repositoryNotInitialized')
      await this.sync(files)
      for (const path of paths) await git.resetIndex({ fs: this.fs, dir: directory, filepath: path })
      return this.snapshot()
    })
  }

  commit(files: WorkspaceFile[], message: string, author: { name: string; email: string }) {
    return this.run(async () => {
      if (!(await this.ensureRepository())) throw new Error('repositoryNotInitialized')
      await this.sync(files)
      if (!message.trim()) throw new Error('commitMessageRequired')
      await git.commit({
        fs: this.fs,
        dir: directory,
        message: message.trim(),
        author,
        committer: author,
        disallowEmpty: true,
      })
      return this.snapshot()
    })
  }

  createBranch(files: WorkspaceFile[], branch: string) {
    return this.run(async () => {
      if (!(await this.ensureRepository())) throw new Error('repositoryNotInitialized')
      await this.sync(files)
      if (!branch.trim()) throw new Error('branchNameRequired')
      await git.branch({ fs: this.fs, dir: directory, ref: branch.trim(), checkout: true })
      return this.snapshot()
    })
  }

  checkout(files: WorkspaceFile[], branch: string) {
    return this.run(async () => {
      if (!(await this.ensureRepository())) throw new Error('repositoryNotInitialized')
      await this.sync(files)
      await git.checkout({ fs: this.fs, dir: directory, ref: branch })
      const existing = new Map(files.map((file) => [file.path, file]))
      const tracked = await git.listFiles({ fs: this.fs, dir: directory, ref: branch })
      const snapshotFiles = await Promise.all(
        tracked.map(async (path) => {
          const previous = existing.get(path)
          const bytes = await this.fs.readFile(`${directory}/${path}`)
          return previous?.encoding === 'base64'
            ? { ...previous, content: base64FromBytes(bytes) }
            : {
                id: previous?.id ?? makeId('file'),
                name: path.split('/').at(-1) ?? path,
                path,
                type: fileTypeFromPath(path),
                content: new TextDecoder().decode(bytes),
              }
        }),
      )
      const folders = [...new Set(snapshotFiles.flatMap((file) => parentDirectories(file.path)))].map((path) => ({
        id: makeId('folder'),
        name: path.split('/').at(-1) ?? path,
        path,
      }))
      return { state: await this.snapshot(), snapshot: { files: snapshotFiles, folders } satisfies WorkspaceSnapshot }
    })
  }
}

export const browserGitClient = new BrowserGitClient()
