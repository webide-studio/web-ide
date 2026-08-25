import type { AgentToolDefinition, AgentToolError, AgentToolModule, AgentToolResult } from '../../types/agentTools'
import type { TodoItem, TodoStatus } from '../../stores/useTodoStore'
import { str } from './toolkit'

const todoStatuses: TodoStatus[] = ['pending', 'in_progress', 'completed']
export const maxTodos = 20
const maxTodoLength = 500
const maxQuestionLength = 2000
const maxOptionLength = 200
export const maxQuestionOptions = 5

export const agentInteractionTools: AgentToolDefinition[] = [
  {
    name: 'todo_list',
    description:
      'Maintain and read your session todo list. Pass the complete desired list to replace it (statuses: pending, in_progress, completed); omit items to just read the current list. Keep it short and update statuses as you progress so the user can follow the plan.',
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          description: `Complete replacement list, at most ${maxTodos} items. Omit to only read the current todos.`,
          items: {
            type: 'object',
            properties: {
              content: str('Short imperative description of the task.'),
              status: { type: 'string', enum: todoStatuses, description: 'Defaults to pending.' },
            },
            required: ['content'],
            additionalProperties: false,
          },
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'ask_user_question',
    description:
      'Pause and ask the user one focused question when you are genuinely blocked on a decision. Provide two to five concise answer options when possible; users can always reply with free text. Never use it to request secrets such as API keys or tokens.',
    inputSchema: {
      type: 'object',
      properties: {
        question: str('One specific question. State any needed context inline.'),
        options: {
          type: 'array',
          description: `Optional answer choices (2-${maxQuestionOptions}).`,
          items: str('A concise option the user can pick with one click.'),
        },
        allow_free_text: {
          type: 'boolean',
          description: 'Whether a custom answer is allowed, defaults to true.',
        },
      },
      required: ['question'],
      additionalProperties: false,
    },
  },
]

export type TodoBackend = {
  read: () => TodoItem[]
  write: (items: TodoItem[]) => void
}

export type AskUserPayload = { question: string; options: string[]; allowFreeText: boolean }
/** 返回用户的回答；null 表示用户关闭了提问。 */
export type AskUserHandler = (payload: AskUserPayload) => Promise<{ answer: string } | null>

export function storeTodoBackend(read: () => TodoItem[], write: (items: TodoItem[]) => void): TodoBackend {
  return { read, write }
}

const failWith = (
  code: AgentToolError['code'],
  message: string,
  details?: Record<string, unknown>,
): AgentToolResult<never> => ({ ok: false, error: { code, message, details } })

function parseItems(value: unknown): TodoItem[] | AgentToolResult<never> {
  if (!Array.isArray(value)) return failWith('invalid_input', 'items must be an array of todo objects.')
  if (value.length > maxTodos) return failWith('invalid_input', `items must contain at most ${maxTodos} entries.`)
  const items: TodoItem[] = []
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null)
      return failWith('invalid_input', 'each todo item must be an object.')
    const candidate = entry as Record<string, unknown>
    const content = typeof candidate.content === 'string' ? candidate.content.trim() : ''
    if (!content) return failWith('invalid_input', 'every todo item needs non-empty content.')
    if (content.length > maxTodoLength)
      return failWith('invalid_input', `todo content must be at most ${maxTodoLength} characters.`)
    const status =
      typeof candidate.status === 'string' && todoStatuses.includes(candidate.status as TodoStatus)
        ? (candidate.status as TodoStatus)
        : 'pending'
    items.push({ content, status })
  }
  return items
}

function counts(items: TodoItem[]) {
  return {
    total: items.length,
    pending: items.filter((item) => item.status === 'pending').length,
    inProgress: items.filter((item) => item.status === 'in_progress').length,
    completed: items.filter((item) => item.status === 'completed').length,
  }
}

function handleTodoList(input: Record<string, unknown>, todo: TodoBackend): AgentToolResult {
  if ('items' in input && input.items !== undefined) {
    const parsed = parseItems(input.items)
    if (!Array.isArray(parsed)) return parsed
    todo.write(parsed)
  }
  const items = todo.read()
  return { ok: true, data: { items, counts: counts(items) } }
}

async function handleAskUser(
  input: Record<string, unknown>,
  askUser: AskUserHandler | undefined,
): Promise<AgentToolResult> {
  const question = typeof input.question === 'string' ? input.question.trim() : ''
  if (!question) return failWith('invalid_input', 'question must not be empty.')
  if (question.length > maxQuestionLength)
    return failWith('invalid_input', `question must be at most ${maxQuestionLength} characters.`)
  const rawOptions = Array.isArray(input.options) ? input.options : []
  if (rawOptions.length === 1)
    return failWith('invalid_input', 'Provide at least two options, or omit options to accept free text only.')
  if (rawOptions.length > maxQuestionOptions)
    return failWith('invalid_input', `options must contain at most ${maxQuestionOptions} entries.`)
  const options: string[] = []
  for (const option of rawOptions) {
    if (typeof option !== 'string' || !option.trim())
      return failWith('invalid_input', 'every option must be a non-empty string.')
    if (option.trim().length > maxOptionLength)
      return failWith('invalid_input', `options must be at most ${maxOptionLength} characters.`)
    options.push(option.trim())
  }
  if (!askUser) return failWith('precondition_failed', 'Asking questions is not available in this context.')
  const allowFreeText = input.allow_free_text === undefined ? true : input.allow_free_text === true
  const outcome = await askUser({ question, options, allowFreeText })
  if (!outcome) return failWith('precondition_failed', 'The user dismissed the question without answering.')
  return { ok: true, data: { status: 'answered', answer: outcome.answer } }
}

/** 执行交互类工具；todo 与 askUser 由调用方注入（默认接线见 agent/index）。 */
export async function executeAgentInteractionTool(
  name: string,
  input: Record<string, unknown>,
  handlers: { todo: TodoBackend; askUser?: AskUserHandler },
): Promise<AgentToolResult> {
  if (name === 'todo_list') return handleTodoList(input, handlers.todo)
  if (name === 'ask_user_question') return handleAskUser(input, handlers.askUser)
  return failWith('unsupported_tool', `unknown interaction tool: ${name}`)
}

/** 交互工具模块：待办后端与提问处理器在创建时注入。 */
export function createInteractionToolModule(handlers: {
  todo: TodoBackend
  askUser?: AskUserHandler
}): AgentToolModule {
  return {
    id: 'interaction',
    description: 'Session todo planning and interactive user questions.',
    tools: agentInteractionTools,
    execute: (name, input) => executeAgentInteractionTool(name, input, handlers),
  }
}
