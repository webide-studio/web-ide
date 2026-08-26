import LightningFS from '@isomorphic-git/lightning-fs'
import * as git from 'isomorphic-git'
import type { WorkspaceFile, WorkspaceSnapshot } from '../types/workspace'
import type { GitChange, GitCommit, GitWorkspaceState } from '../types/git'
import { fileTypeFromPath } from '../utils/workspacePath'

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
  private initializedWorkspaces = new Set<string>()
  private queue = Promise.resolve()

  constructor(private readonly filesystemName = 'web-ide-git') {}

  private get fs() {
    if (!this.fsInstance) this.fsInstance = new LightningFS(this.filesystemName).promises
    return this.fsInstance
  }

  // Each workspace gets its own repository directory so branches and history
  // never leak across workspaces.
  private directoryFor(workspaceId: string) {
    return `/workspaces/${workspaceId}`
  }

  private async ensureRepository(workspaceId: string) {
    if (this.initializedWorkspaces.has(workspaceId)) return true
    try {
      await this.fs.stat(`${this.directoryFor(workspaceId)}/.git`)
      this.initializedWorkspaces.add(workspaceId)
      return true
    } catch {
      return false
    }
  }

  // Tracked worktree paths are derived by walking the directory instead of a
  // persisted cache, so deletions stay correct across reloads and scopes.
  private async listWorktreePaths(root: string, prefix = ''): Promise<string[]> {
    let entries: string[]
    try {
      entries = await this.fs.readdir(prefix ? `${root}/${prefix}` : root)
    } catch {
      return []
    }
    const paths: string[] = []
    for (const entry of entries) {
      if (!prefix && entry === '.git') continue
      const relative = prefix ? `${prefix}/${entry}` : entry
      const stat = await this.fs.stat(`${root}/${relative}`).catch(() => null)
      if (stat?.isDirectory()) paths.push(...(await this.listWorktreePaths(root, relative)))
      else paths.push(relative)
    }
    return paths
  }

  private async sync(workspaceId: string, files: WorkspaceFile[]) {
    const root = this.directoryFor(workspaceId)
    const nextPaths = new Set(files.map((file) => file.path))
    for (const path of await this.listWorktreePaths(root)) {
      if (nextPaths.has(path)) continue
      try {
        await this.fs.unlink(`${root}/${path}`)
      } catch {
        /* already absent */
      }
    }
    for (const file of files) {
      for (const folder of parentDirectories(file.path)) {
        try {
          await this.fs.mkdir(`${root}/${folder}`)
        } catch {
          /* directory already exists */
        }
      }
      await this.fs.writeFile(
        `${root}/${file.path}`,
        file.encoding === 'base64' ? bytesFromBase64(file.content) : file.content,
      )
    }
  }

  private async snapshot(workspaceId: string): Promise<GitWorkspaceState> {
    const dir = this.directoryFor(workspaceId)
    if (!(await this.ensureRepository(workspaceId))) return defaultState
    const matrix = await git.statusMatrix({ fs: this.fs, dir })
    const changes = matrix.map(changeFromMatrix).filter((change): change is GitChange => change !== null)
    const branch = (await git.currentBranch({ fs: this.fs, dir, test: false })) ?? 'main'
    const branches = await git.listBranches({ fs: this.fs, dir })
    let commits: GitCommit[] = []
    try {
      commits = (await git.log({ fs: this.fs, dir, depth: 12 })).map((entry) => ({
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

  getState(workspaceId: string, files: WorkspaceFile[]) {
    return this.run(async () => {
      if (await this.ensureRepository(workspaceId)) await this.sync(workspaceId, files)
      return this.snapshot(workspaceId)
    })
  }

  initialize(workspaceId: string, files: WorkspaceFile[]) {
    return this.run(async () => {
      if (!(await this.ensureRepository(workspaceId))) {
        const dir = this.directoryFor(workspaceId)
        try {
          await this.fs.mkdir('/workspaces')
        } catch {
          /* already exists */
        }
        try {
          await this.fs.mkdir(dir)
        } catch (error) {
          if (!isAlreadyExistsError(error)) throw error
        }
        await git.init({ fs: this.fs, dir, defaultBranch: 'main' })
        this.initializedWorkspaces.add(workspaceId)
      }
      await this.sync(workspaceId, files)
      return this.snapshot(workspaceId)
    })
  }

  stage(workspaceId: string, files: WorkspaceFile[], paths: string[]) {
    return this.run(async () => {
      if (!(await this.ensureRepository(workspaceId))) throw new Error('repositoryNotInitialized')
      await this.sync(workspaceId, files)
      const dir = this.directoryFor(workspaceId)
      const matrix = await git.statusMatrix({ fs: this.fs, dir })
      for (const path of paths) {
        const row = matrix.find(([candidate]) => candidate === path)
        if (!row) continue
        if (row[2] === 0) await git.remove({ fs: this.fs, dir, filepath: path })
        else await git.add({ fs: this.fs, dir, filepath: path })
      }
      return this.snapshot(workspaceId)
    })
  }

  unstage(workspaceId: string, files: WorkspaceFile[], paths: string[]) {
    return this.run(async () => {
      if (!(await this.ensureRepository(workspaceId))) throw new Error('repositoryNotInitialized')
      await this.sync(workspaceId, files)
      const dir = this.directoryFor(workspaceId)
      for (const path of paths) await git.resetIndex({ fs: this.fs, dir, filepath: path })
      return this.snapshot(workspaceId)
    })
  }

  commit(workspaceId: string, files: WorkspaceFile[], message: string, author: { name: string; email: string }) {
    return this.run(async () => {
      if (!(await this.ensureRepository(workspaceId))) throw new Error('repositoryNotInitialized')
      await this.sync(workspaceId, files)
      if (!message.trim()) throw new Error('commitMessageRequired')
      const dir = this.directoryFor(workspaceId)
      await git.commit({
        fs: this.fs,
        dir,
        message: message.trim(),
        author,
        committer: author,
        disallowEmpty: true,
      })
      return this.snapshot(workspaceId)
    })
  }

  createBranch(workspaceId: string, files: WorkspaceFile[], branch: string) {
    return this.run(async () => {
      if (!(await this.ensureRepository(workspaceId))) throw new Error('repositoryNotInitialized')
      await this.sync(workspaceId, files)
      if (!branch.trim()) throw new Error('branchNameRequired')
      await git.branch({ fs: this.fs, dir: this.directoryFor(workspaceId), ref: branch.trim(), checkout: true })
      return this.snapshot(workspaceId)
    })
  }

  checkout(workspaceId: string, files: WorkspaceFile[], branch: string) {
    return this.run(async () => {
      if (!(await this.ensureRepository(workspaceId))) throw new Error('repositoryNotInitialized')
      await this.sync(workspaceId, files)
      const dir = this.directoryFor(workspaceId)
      await git.checkout({ fs: this.fs, dir, ref: branch })
      const existing = new Map(files.map((file) => [file.path, file]))
      const tracked = await git.listFiles({ fs: this.fs, dir, ref: branch })
      const snapshotFiles = await Promise.all(
        tracked.map(async (path) => {
          const previous = existing.get(path)
          const bytes = await this.fs.readFile(`${dir}/${path}`)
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
      return {
        state: await this.snapshot(workspaceId),
        snapshot: { files: snapshotFiles, folders } satisfies WorkspaceSnapshot,
      }
    })
  }
}

export const browserGitClient = new BrowserGitClient()
