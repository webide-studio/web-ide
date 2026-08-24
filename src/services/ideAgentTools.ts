import { useIdeStore } from '../stores/useIdeStore'
import type { AgentToolContext, AgentToolDefinition, AgentToolResult } from '../types/agentTools'
import { agentWorkspaceTools, executeAgentWorkspaceTool } from './agentWorkspaceTools'
import { agentTerminalTools, AgentTerminalSession } from './agentTerminalTools'

export const ideAgentTools: AgentToolDefinition[] = [...agentWorkspaceTools, ...agentTerminalTools]

export function createIdeAgentToolContext(): AgentToolContext {
  return {
    snapshot: () => { const state = useIdeStore.getState(); return { files: state.files, folders: state.folders } },
    replace: (snapshot) => useIdeStore.getState().replaceWorkspace(snapshot),
  }
}

export function executeIdeAgentTool(name: string, input: Record<string, unknown>) {
  return executeAgentWorkspaceTool(createIdeAgentToolContext(), name, input)
}

export function createIdeAgentTerminalSession() { return new AgentTerminalSession(createIdeAgentToolContext()) }

export function createIdeAgentExecutor() {
  const context = createIdeAgentToolContext()
  const terminal = new AgentTerminalSession(context)
  return {
    execute: async (name: string, input: Record<string, unknown>): Promise<AgentToolResult> => name.startsWith('terminal_') ? terminal.execute(name, input) : executeAgentWorkspaceTool(context, name, input),
    dispose: () => terminal.dispose(),
  }
}
