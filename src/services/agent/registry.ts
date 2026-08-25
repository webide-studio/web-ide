import type { AgentToolDefinition, AgentToolModule, AgentToolRegistry } from '../../types/agentTools'
import { fail } from './toolkit'

/**
 * 把若干工具模块装配为统一运行时：
 * - 按工具名精确分发到所属模块（替代前缀猜测）；
 * - 注册期检测重名与非法定义，尽早暴露集成错误；
 * - 模块未捕获的异常统一收敛为 internal 结果，保证调用方始终拿到结构化返回；
 * - dispose 透传给所有模块，用于释放终端 Worker 等底层资源。
 */
export function createAgentToolRegistry(modules: readonly AgentToolModule[]): AgentToolRegistry {
  const byName = new Map<string, { module: AgentToolModule; definition: AgentToolDefinition }>()
  for (const module of modules) {
    if (!module.id.trim()) throw new Error('agent tool module requires a non-empty id')
    for (const definition of module.tools) {
      if (!definition.name.trim()) throw new Error(`module ${module.id} declares a tool without a name`)
      if (definition.inputSchema.type !== 'object')
        throw new Error(`tool ${definition.name} must declare an object input schema`)
      if (byName.has(definition.name)) throw new Error(`duplicate agent tool name: ${definition.name}`)
      byName.set(definition.name, { module, definition })
    }
  }
  return {
    modules,
    tools: modules.flatMap((module) => module.tools),
    async execute(name, input) {
      const entry = byName.get(name)
      if (!entry) return fail('unsupported_tool', `unknown agent tool: ${name}`)
      try {
        return await entry.module.execute(name, input ?? {})
      } catch (error) {
        return fail('internal', `${name} failed unexpectedly`, {
          cause: error instanceof Error ? error.message : String(error),
        })
      }
    },
    dispose() {
      modules.forEach((module) => module.dispose?.())
    },
  }
}
