export type GitHubRunStatus = 'queued' | 'in_progress' | 'completed'

export type GitHubConclusion =
  'success' | 'failure' | 'cancelled' | 'skipped' | 'timed_out' | 'startup_failure' | 'action_required' | string

export type GitHubWorkflowRun = {
  id: number
  name: string
  runNumber: number
  event: string
  branch: string
  headSha: string
  status: GitHubRunStatus
  conclusion: GitHubConclusion | null
  url: string
  startedAt: string | null
  updatedAt: string
}

export type GitHubJobStep = {
  number: number
  name: string
  status: GitHubRunStatus
  conclusion: GitHubConclusion | null
}

export type GitHubWorkflowJob = {
  id: number
  name: string
  status: GitHubRunStatus
  conclusion: GitHubConclusion | null
  startedAt: string | null
  completedAt: string | null
  url: string
  steps: GitHubJobStep[]
}
