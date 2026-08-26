import type { AgentToolDefinition, AgentToolError, AgentToolModule, AgentToolResult } from '../../types/agentTools'
import { listWorkflowRunJobs, listGitHubWorkflowRuns, streamJobLog, parseRepository } from '../githubActionsClient'
import { capLogTail, stripAnsiEscapes } from '../../utils/logText'
import { clampedNumber, fail, ok, optionalString, remoteFailure, str, num } from './toolkit'

export type GitHubConnection = { repository: string; token: string; baseUrl?: string }

export const agentGithubTools: AgentToolDefinition[] = [
  {
    name: 'github_actions_runs',
    description:
      'List recent GitHub Actions workflow runs for the connected repository (or an explicit owner/name). Read-only; uses the credentials the user connected in the GitHub Actions panel.',
    inputSchema: {
      type: 'object',
      properties: {
        branch: str('Optional branch name to filter runs.'),
        limit: num('Maximum number of runs, defaults to 10 and is capped at 20.'),
        repository: str("Optional 'owner/name' or GitHub URL; defaults to the connected repository."),
      },
      additionalProperties: false,
    },
  },
  {
    name: 'github_actions_jobs',
    description:
      'List jobs and their steps for one workflow run, including per-step status and conclusion. Use it to locate which job or step failed.',
    inputSchema: {
      type: 'object',
      properties: {
        run_id: num('Numeric id of the workflow run, taken from github_actions_runs.'),
        limit: num('Maximum number of jobs, defaults to 20 and is capped at 50.'),
        repository: str("Optional 'owner/name' or GitHub URL; defaults to the connected repository."),
      },
      required: ['run_id'],
      additionalProperties: false,
    },
  },
  {
    name: 'github_actions_job_log',
    description:
      "Read the tail of one job's build log. Failure lines are marked with '##[error]'. Use it after locating a failed job to diagnose the root cause.",
    inputSchema: {
      type: 'object',
      properties: {
        job_id: num('Numeric id of the job, taken from github_actions_jobs.'),
        max_chars: num('Maximum characters returned, defaults to 12000 and is capped at 40000; the tail is kept.'),
        repository: str("Optional 'owner/name' or GitHub URL; defaults to the connected repository."),
      },
      required: ['job_id'],
      additionalProperties: false,
    },
  },
]

const githubFailureReasons: Record<string, [AgentToolError['code'], string]> = {
  tokenRequired: [
    'precondition_failed',
    'No GitHub token is connected. The user must fill in the repository and fine-grained token in the GitHub Actions panel first.',
  ],
  invalidRepository: ['invalid_input', "The repository must look like 'owner/name'."],
  repositoryNotFound: ['not_found', 'The repository was not found or is inaccessible.'],
  logNotFound: ['not_found', 'The job log does not exist or has expired.'],
  authorizationFailed: ['unauthorized', 'GitHub rejected the connected token for this request.'],
  rateLimited: ['rate_limited', 'The GitHub API rate limit was reached; retry later.'],
}

/** 解析出 owner/name；连接配置与显式覆盖均支持完整 URL。 */
function targetRepository(input: Record<string, unknown>, connection: GitHubConnection): string {
  return parseRepository(optionalString(input, 'repository') ?? connection.repository)
}

export async function executeAgentGithubTool(
  name: string,
  input: Record<string, unknown>,
  connection: GitHubConnection,
): Promise<AgentToolResult> {
  try {
    if (name === 'github_actions_runs') {
      const runs = await listGitHubWorkflowRuns(targetRepository(input, connection), connection.token, {
        branch: optionalString(input, 'branch'),
        perPage: clampedNumber(input, 'limit', 10, 1, 20),
        baseUrl: connection.baseUrl,
      })
      return ok({ repository: connection.repository, runs })
    }
    if (name === 'github_actions_jobs') {
      const runId = input.run_id
      if (typeof runId !== 'number' || !Number.isFinite(runId))
        return fail('invalid_input', 'run_id must be a numeric workflow run id.')
      const jobs = await listWorkflowRunJobs(targetRepository(input, connection), Math.trunc(runId), connection.token, {
        perPage: clampedNumber(input, 'limit', 20, 1, 50),
        baseUrl: connection.baseUrl,
      })
      return ok({
        runId: Math.trunc(runId),
        jobs: jobs.map((job) => ({
          id: job.id,
          name: job.name,
          status: job.status,
          conclusion: job.conclusion,
          steps: job.steps.map((step) => ({
            name: step.name,
            status: step.status,
            conclusion: step.conclusion,
          })),
        })),
      })
    }
    if (name === 'github_actions_job_log') {
      const jobId = input.job_id
      if (typeof jobId !== 'number' || !Number.isFinite(jobId))
        return fail('invalid_input', 'job_id must be a numeric job id.')
      const maxChars = clampedNumber(input, 'max_chars', 12_000, 500, 40_000)
      let text = ''
      await streamJobLog(
        targetRepository(input, connection),
        Math.trunc(jobId),
        connection.token,
        (chunk) => {
          text += chunk
        },
        { baseUrl: connection.baseUrl },
      )
      const cleaned = capLogTail(stripAnsiEscapes(text), maxChars)
      return ok({
        jobId: Math.trunc(jobId),
        totalChars: text.length,
        truncated: cleaned.truncated,
        excerpt: cleaned.text,
      })
    }
    return fail('unsupported_tool', `unknown GitHub tool: ${name}`)
  } catch (error) {
    return remoteFailure(error, githubFailureReasons)
  }
}

/** GitHub 工具模块：凭据通过 getConnection 惰性获取，始终读取最新会话连接。 */
export function createGithubToolModule(getConnection: () => GitHubConnection): AgentToolModule {
  return {
    id: 'github',
    description: 'Read-only GitHub Actions queries backed by the user-connected session credentials.',
    tools: agentGithubTools,
    execute: async (name, input) => executeAgentGithubTool(name, input, getConnection()),
  }
}
