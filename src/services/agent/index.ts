import { useGitHubStore } from '../../stores/useGitHubStore'
import { useIdeStore } from '../../stores/ide'
import { useTodoStore } from '../../stores/useTodoStore'
import { githubProxyBase } from '../githubAuthClient'
import type { AgentToolContext, AgentToolDefinition, AgentToolRegistry } from '../../types/agentTools'
import {
  agentInteractionTools,
  createInteractionToolModule,
  type AskUserHandler,
  type TodoBackend,
} from './interactionTools'
import { agentGithubTools, createGithubToolModule, type GitHubConnection } from './githubTools'
import { agentWorkspaceTools, createWorkspaceToolModule } from './workspaceTools'
import { agentTerminalTools, AgentTerminalSession, createTerminalToolModule } from './terminalTools'
import { createAgentToolRegistry } from './registry'

export { createAgentToolRegistry } from './registry'
export { executeAgentWorkspaceTool, agentWorkspaceTools } from './workspaceTools'
export { AgentTerminalSession, sandboxBackend, type TerminalBackend, agentTerminalTools } from './terminalTools'
export { executeAgentGithubTool, agentGithubTools, type GitHubConnection } from './githubTools'
export {
  executeAgentInteractionTool,
  agentInteractionTools,
  storeTodoBackend as createTodoBackend,
  type AskUserHandler,
  type AskUserPayload,
  type TodoBackend,
} from './interactionTools'

export const ideAgentTools: AgentToolDefinition[] = [
  ...agentWorkspaceTools,
  ...agentTerminalTools,
  ...agentGithubTools,
  ...agentInteractionTools,
]

export function createIdeAgentToolContext(): AgentToolContext {
  return {
    snapshot: () => {
      const state = useIdeStore.getState()
      return { files: state.files, folders: state.folders }
    },
    replace: (snapshot) => useIdeStore.getState().replaceWorkspace(snapshot),
  }
}

function sessionTodoBackend(): TodoBackend {
  return {
    read: () => useTodoStore.getState().items,
    write: (items) => useTodoStore.getState().setItems(items),
  }
}

function connectedGitHub(): GitHubConnection {
  const { repository, token, bffBaseUrl, bffLogin } = useGitHubStore.getState()
  // BFF 登录态优先走会话 Cookie；否则回退到面板里的细粒度 token。
  if (bffLogin !== null && bffBaseUrl.trim()) return { repository, token, baseUrl: githubProxyBase(bffBaseUrl) }
  return { repository, token }
}

/** 按标准模块清单装配 IDE Agent 的完整工具运行时。 */
function createIdeAgentRegistry(options: { askUser?: AskUserHandler } = {}): AgentToolRegistry {
  const workspace = createIdeAgentToolContext()
  return createAgentToolRegistry([
    createWorkspaceToolModule(workspace),
    createTerminalToolModule(workspace),
    createGithubToolModule(connectedGitHub),
    createInteractionToolModule({ todo: sessionTodoBackend(), askUser: options.askUser }),
  ])
}

export async function executeIdeAgentTool(name: string, input: Record<string, unknown>) {
  const registry = createIdeAgentRegistry()
  try {
    return await registry.execute(name, input)
  } finally {
    registry.dispose()
  }
}

export function createIdeAgentTerminalSession() {
  return new AgentTerminalSession(createIdeAgentToolContext())
}

export function createIdeAgentExecutor(options: { askUser?: AskUserHandler } = {}) {
  const registry = createIdeAgentRegistry(options)
  return {
    execute: (name: string, input: Record<string, unknown>) => registry.execute(name, input),
    dispose: () => registry.dispose(),
  }
}
