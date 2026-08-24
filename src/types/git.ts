export type GitChangeKind = 'added' | 'modified' | 'deleted' | 'untracked'

export type GitChange = {
  path: string
  kind: GitChangeKind
  staged: boolean
}

export type GitCommit = {
  oid: string
  message: string
  author: string
  timestamp: number
}

export type GitWorkspaceState = {
  initialized: boolean
  branch: string
  branches: string[]
  changes: GitChange[]
  commits: GitCommit[]
}
