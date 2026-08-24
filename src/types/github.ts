export type GitHubWorkflowRun = {
  id: number
  name: string
  branch: string
  status: 'queued' | 'in_progress' | 'completed'
  conclusion: string | null
  url: string
  updatedAt: string
}
