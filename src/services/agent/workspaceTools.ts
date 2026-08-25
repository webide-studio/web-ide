import type { AgentToolContext, AgentToolDefinition, AgentToolModule, AgentToolResult } from '../../types/agentTools'
import type { JsonSchema } from '../../types/agentTools'
import type { WorkspaceFile, WorkspaceFolder } from '../../types/workspace'
import { fileTypeFromPath, normalizeWorkspacePath, parentPath } from '../../utils/workspacePath'
import { isBinaryAsset } from '../../utils/workspaceAsset'
import { ok, fail } from './toolkit'

const string = (description: string): JsonSchema => ({ type: 'string', description })
const tool = (
  name: string,
  description: string,
  properties: Record<string, JsonSchema>,
  required: string[] = [],
  destructive = false,
): AgentToolDefinition => ({
  name,
  description,
  inputSchema: { type: 'object', properties, required, additionalProperties: false },
  destructive,
})

export const agentWorkspaceTools: AgentToolDefinition[] = [
  tool(
    'workspace_list',
    'List files and folders under a workspace path. Paths are always relative to the workspace root.',
    { path: string('Optional relative directory path. Omit for the root.') },
  ),
  tool(
    'workspace_read_file',
    'Read a UTF-8 text file with a bounded response. Binary assets return metadata only.',
    {
      path: string('Relative file path.'),
      start_line: { type: 'number', description: 'One-based first line, defaults to 1.' },
      end_line: { type: 'number', description: 'Inclusive final line.' },
    },
    ['path'],
  ),
  tool(
    'workspace_search',
    'Search UTF-8 workspace files for a literal query and return matching lines.',
    {
      query: string('Non-empty literal text to find.'),
      path: string('Optional relative path prefix.'),
      max_results: { type: 'number', description: 'Maximum matches, defaults to 50 and is capped at 200.' },
    },
    ['query'],
  ),
  tool(
    'workspace_write_file',
    'Create or overwrite a UTF-8 text file. Existing binary assets cannot be overwritten.',
    {
      path: string('Relative file path.'),
      content: string('Complete replacement content.'),
      overwrite: { type: 'string', enum: ['true'], description: 'Required only when replacing an existing text file.' },
    },
    ['path', 'content'],
    true,
  ),
  tool(
    'workspace_edit_file',
    'Apply an exact text replacement. The expected text must match exactly once unless replace_all is true.',
    {
      path: string('Relative UTF-8 file path.'),
      old_text: string('Exact text expected in the current file.'),
      new_text: string('Replacement text.'),
      replace_all: { type: 'boolean', description: 'Replace every occurrence; defaults to false.' },
    },
    ['path', 'old_text', 'new_text'],
    true,
  ),
  tool(
    'workspace_move_file',
    'Move or rename a single file within the workspace.',
    { from: string('Existing relative file path.'), to: string('New relative file path.') },
    ['from', 'to'],
    true,
  ),
  tool(
    'workspace_delete_path',
    'Delete a file or a directory and all its descendants. The final workspace file cannot be deleted.',
    {
      path: string('Relative file or directory path.'),
      recursive: { type: 'boolean', description: 'Required for deleting a non-empty directory.' },
    },
    ['path'],
    true,
  ),
]

function path(value: unknown) {
  return typeof value === 'string' ? normalizeWorkspacePath(value) : null
}
function id(prefix: string, context: AgentToolContext) {
  return context.createId?.(prefix) ?? `${prefix}-${crypto.randomUUID()}`
}
function foldersFor(files: WorkspaceFile[], existing: WorkspaceFolder[] = []) {
  const paths = new Set(existing.map((folder) => folder.path))
  files.forEach((file) => {
    let current = parentPath(file.path)
    while (current) {
      paths.add(current)
      current = parentPath(current)
    }
  })
  return [...paths].sort().map((item) => ({
    id: existing.find((folder) => folder.path === item)?.id ?? crypto.randomUUID(),
    name: item.split('/').at(-1) ?? item,
    path: item,
  }))
}
async function replace(context: AgentToolContext, files: WorkspaceFile[], snapshot = context.snapshot()) {
  await context.replace({ files, folders: foldersFor(files, snapshot.folders) })
}

export async function executeAgentWorkspaceTool(
  context: AgentToolContext,
  name: string,
  input: Record<string, unknown>,
): Promise<AgentToolResult> {
  const snapshot = context.snapshot()
  const files = snapshot.files
  if (name === 'workspace_list') {
    const root = input.path === undefined ? '' : path(input.path)
    if (root === null) return fail('invalid_input', 'path must be a relative workspace path')
    const prefix = root ? `${root}/` : ''
    return ok({
      path: root || '.',
      files: files
        .filter((file) => file.path.startsWith(prefix))
        .map(({ path: filePath, name, type, encoding, mimeType }) => ({
          path: filePath,
          name,
          type,
          encoding: encoding ?? 'utf8',
          mimeType: mimeType ?? null,
        })),
      folders: snapshot.folders.filter((folder) => folder.path.startsWith(prefix)).map((folder) => folder.path),
    })
  }
  if (name === 'workspace_search') {
    const query = typeof input.query === 'string' ? input.query : ''
    if (!query) return fail('invalid_input', 'query must not be empty')
    const prefix = input.path === undefined ? '' : path(input.path)
    if (prefix === null) return fail('invalid_input', 'path must be a relative workspace path')
    const limit = Math.min(200, Math.max(1, typeof input.max_results === 'number' ? Math.floor(input.max_results) : 50))
    const results: { path: string; line: number; text: string }[] = []
    for (const candidate of files) {
      if (isBinaryAsset(candidate) || (prefix && !candidate.path.startsWith(prefix))) continue
      candidate.content.split('\n').forEach((text, index) => {
        if (results.length < limit && text.includes(query))
          results.push({ path: candidate.path, line: index + 1, text })
      })
    }
    return ok({ query, results, truncated: results.length === limit })
  }
  const target = path(input.path ?? input.from)
  if (!target) return fail('invalid_input', 'path must be a relative workspace path')
  const file = files.find((item) => item.path === target)
  if (name === 'workspace_read_file') {
    if (!file) return fail('not_found', 'file does not exist')
    if (isBinaryAsset(file))
      return ok({
        path: file.path,
        binary: true,
        mimeType: file.mimeType ?? 'application/octet-stream',
        bytes: Math.floor(file.content.length * 0.75),
      })
    const lines = file.content.split('\n')
    const start = typeof input.start_line === 'number' ? Math.max(1, Math.floor(input.start_line)) : 1
    const end =
      typeof input.end_line === 'number'
        ? Math.min(lines.length, Math.floor(input.end_line))
        : Math.min(lines.length, start + 499)
    return ok({
      path: file.path,
      binary: false,
      startLine: start,
      endLine: end,
      content: lines.slice(start - 1, end).join('\n'),
      totalLines: lines.length,
    })
  }
  if (name === 'workspace_write_file') {
    const content = input.content
    if (typeof content !== 'string') return fail('invalid_input', 'content must be a string')
    if (file && isBinaryAsset(file)) return fail('binary_file', 'binary assets cannot be overwritten as text')
    if (file && input.overwrite !== 'true')
      return fail('precondition_failed', 'set overwrite to true before replacing an existing file')
    const next = file
      ? { ...file, content }
      : {
          id: id('file', context),
          name: target.split('/').at(-1) ?? target,
          path: target,
          type: fileTypeFromPath(target),
          content,
        }
    await replace(context, file ? files.map((item) => (item.path === target ? next : item)) : [...files, next])
    return ok({ path: target, created: !file, bytes: new TextEncoder().encode(content).byteLength })
  }
  if (name === 'workspace_edit_file') {
    if (!file) return fail('not_found', 'file does not exist')
    if (isBinaryAsset(file)) return fail('binary_file', 'binary assets cannot be edited as text')
    const oldText = input.old_text
    const newText = input.new_text
    if (typeof oldText !== 'string' || typeof newText !== 'string' || !oldText)
      return fail('invalid_input', 'old_text and new_text must be non-empty strings')
    const occurrences = file.content.split(oldText).length - 1
    if (!occurrences) return fail('precondition_failed', 'old_text was not found')
    if (occurrences > 1 && input.replace_all !== true)
      return fail('precondition_failed', 'old_text matched multiple locations; set replace_all to true')
    const content =
      input.replace_all === true ? file.content.replaceAll(oldText, newText) : file.content.replace(oldText, newText)
    await replace(
      context,
      files.map((item) => (item.path === target ? { ...item, content } : item)),
    )
    return ok({ path: target, replacements: input.replace_all === true ? occurrences : 1 })
  }
  if (name === 'workspace_move_file') {
    const destination = path(input.to)
    if (!file) return fail('not_found', 'source file does not exist')
    if (!destination) return fail('invalid_input', 'to must be a relative workspace path')
    if (
      files.some((item) => item.path === destination) ||
      snapshot.folders.some((folder) => folder.path === destination)
    )
      return fail('conflict', 'destination already exists')
    await replace(
      context,
      files.map((item) =>
        item.path === target
          ? {
              ...item,
              path: destination,
              name: destination.split('/').at(-1) ?? destination,
              type: fileTypeFromPath(destination),
            }
          : item,
      ),
    )
    return ok({ from: target, to: destination })
  }
  if (name === 'workspace_delete_path') {
    const direct = files.find((item) => item.path === target)
    const descendants = files.filter((item) => item.path.startsWith(`${target}/`))
    if (
      !direct &&
      !descendants.length &&
      !snapshot.folders.some((folder) => folder.path === target || folder.path.startsWith(`${target}/`))
    )
      return fail('not_found', 'path does not exist')
    if (!direct && descendants.length && input.recursive !== true)
      return fail('precondition_failed', 'set recursive to true before deleting a non-empty directory')
    const removed = direct ? [direct] : descendants
    if (removed.length === files.length) return fail('last_file', 'the workspace must retain at least one file')
    await replace(
      context,
      files.filter((item) => !removed.includes(item)),
    )
    return ok({ path: target, deletedFiles: removed.length })
  }
  return fail('unsupported_tool', `unknown tool: ${name}`)
}

/** 工作区工具模块：闭包持有工作区上下文，经 registry 统一注册。 */
export function createWorkspaceToolModule(workspace: AgentToolContext): AgentToolModule {
  return {
    id: 'workspace',
    description: 'Read, search and mutate the OPFS-backed workspace files.',
    tools: agentWorkspaceTools,
    execute: (name, input) => executeAgentWorkspaceTool(workspace, name, input),
  }
}
