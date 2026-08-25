import type { AgentToolError, AgentToolResult, JsonSchema } from '../../types/agentTools'

export const str = (description: string): JsonSchema => ({ type: 'string', description })
export const num = (description: string): JsonSchema => ({ type: 'number', description })
export const bool = (description: string): JsonSchema => ({ type: 'boolean', description })

export const ok = <T>(data: T): AgentToolResult<T> => ({ ok: true, data })

export const fail = (
  code: AgentToolError['code'],
  message: string,
  details?: Record<string, unknown>,
): AgentToolResult<never> => ({ ok: false, error: { code, message, details } })

export const unsupportedTool = (name: string): AgentToolResult<never> =>
  fail('unsupported_tool', `unknown agent tool: ${name}`)

export function optionalString(input: Record<string, unknown>, key: string): string | undefined {
  const value = input[key]
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

export function optionalNumber(input: Record<string, unknown>, key: string): number | undefined {
  const value = input[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

export function optionalBoolean(input: Record<string, unknown>, key: string): boolean | undefined {
  const value = input[key]
  return typeof value === 'boolean' ? value : undefined
}

/** 将数值参数钳制到 [min, max]，非数值时返回 fallback。 */
export function clampedNumber(
  input: Record<string, unknown>,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  return Math.min(Math.max(Math.trunc(optionalNumber(input, key) ?? fallback), min), max)
}

/**
 * 远端服务错误 → 结构化错误的通用映射器。
 * reasonMap 把底层原因字符串映射为 [错误码, 面向模型的消息]；未命中时回退 remote_error。
 */
export function remoteFailure(
  error: unknown,
  reasonMap: Record<string, [AgentToolError['code'], string]>,
): AgentToolResult<never> {
  const reason = error instanceof Error ? error.message : 'requestFailed'
  const mapped = reasonMap[reason]
  if (mapped) return fail(mapped[0], mapped[1], { reason })
  return fail('remote_error', 'The upstream request failed.', { reason })
}
