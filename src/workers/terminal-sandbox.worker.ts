import { terminalText } from '../i18n/terminalMessages'
import type { SandboxResult, TerminalRpc } from '../types/terminalRpc'
import type { WorkspaceFile, WorkspaceFolder } from '../types/workspace'
import { fileTypeFromPath } from '../utils/workspacePath'
import { isBinaryAsset } from '../utils/workspaceAsset'
import { serveRpc } from './rpc'

type TerminalRequest = Parameters<TerminalRpc['execute']>[0]

const sandboxRoot = '/web-ide'

function text(
  request: TerminalRequest,
  key: Parameters<typeof terminalText>[1],
  values?: Record<string, string | number>,
) {
  return terminalText(request.locale, key, values)
}
function tokenize(command: string) {
  return [...command.matchAll(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g)].map((match) => match[0].replace(/^['"]|['"]$/g, ''))
}
function normalizePath(input: string, cwd: string) {
  const requested = input.trim() || '.'
  const expanded =
    requested === '~' ? sandboxRoot : requested.startsWith('~/') ? `${sandboxRoot}/${requested.slice(2)}` : requested
  const raw =
    expanded === sandboxRoot || expanded.startsWith(`${sandboxRoot}/`)
      ? expanded.slice(sandboxRoot.length)
      : expanded.startsWith('/')
        ? expanded
        : `${cwd === '/' ? '' : cwd}/${expanded}`
  const parts = raw
    .split('/')
    .filter(Boolean)
    .reduce<string[]>((result, part) => {
      if (part === '..') result.pop()
      else if (part !== '.') result.push(part)
      return result
    }, [])
  return `/${parts.join('/')}`
}
function pathOf(file: WorkspaceFile) {
  return file.path || (file.type === 'tsx' || file.type === 'css' ? `src/${file.name}` : file.name)
}
function typeFor(path: string) {
  return fileTypeFromPath(path)
}
function id(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}
function folderPaths(files: WorkspaceFile[], folders: WorkspaceFolder[]) {
  const paths = new Set(folders.map((folder) => folder.path))
  ;[...files.map(pathOf), ...folders.map((folder) => folder.path)].forEach((path) => {
    const parts = path.split('/')
    parts.pop()
    while (parts.length) {
      paths.add(parts.join('/'))
      parts.pop()
    }
  })
  return paths
}
function findFile(files: WorkspaceFile[], input: string, cwd: string) {
  const path = normalizePath(input, cwd).slice(1)
  return files.find((file) => pathOf(file) === path || (cwd === '/' && file.name === input))
}
function directoryExists(files: WorkspaceFile[], folders: WorkspaceFolder[], path: string) {
  return path === '/' || folderPaths(files, folders).has(path.slice(1))
}
function directories(files: WorkspaceFile[], folders: WorkspaceFolder[], directory: string) {
  const prefix = directory === '/' ? '' : `${directory.slice(1)}/`
  const entries = new Set<string>()
  ;[...files.map(pathOf), ...folderPaths(files, folders)].forEach((path) => {
    if (!path.startsWith(prefix)) return
    const rest = path.slice(prefix.length)
    if (!rest) return
    const [first, ...remaining] = rest.split('/')
    entries.add(remaining.length ? `${first}/` : first)
  })
  return [...entries].sort()
}
function tree(files: WorkspaceFile[], folders: WorkspaceFolder[], directory: string, empty: string) {
  const prefix = directory === '/' ? '' : `${directory.slice(1)}/`
  const paths = [...new Set([...files.map(pathOf), ...[...folderPaths(files, folders)].map((path) => `${path}/`)])]
    .filter((path) => path.startsWith(prefix))
    .map((path) => path.slice(prefix.length))
  return paths.map((path) => `├── ${path.replace(/\//g, '\n│   └── ')}`).join('\r\n') || empty
}
function contentFrom(request: TerminalRequest, args: string[], stdin: string, index = 0) {
  const file = args[index] ? findFile(request.files, args[index], request.cwd) : undefined
  return { file, content: file?.content ?? stdin }
}
function splitPipeline(command: string) {
  return splitOutsideQuotes(command, '|').map((stage) => stage.trim())
}
function splitOutsideQuotes(command: string, separator: string) {
  const chunks: string[] = []
  let current = ''
  let quote = ''
  for (const char of command) {
    if ((char === '"' || char === "'") && (!quote || quote === char)) quote = quote ? '' : char
    if (char === separator && !quote) {
      chunks.push(current)
      current = ''
    } else current += char
  }
  chunks.push(current)
  return chunks
}
function splitRedirect(command: string) {
  let quote = ''
  for (let index = 0; index < command.length; index += 1) {
    const char = command[index]
    if ((char === '"' || char === "'") && (!quote || quote === char)) quote = quote ? '' : char
    if (char === '>' && !quote) {
      const append = command[index + 1] === '>'
      return { command: command.slice(0, index).trim(), target: command.slice(index + (append ? 2 : 1)).trim(), append }
    }
  }
  return null
}

async function stage(request: TerminalRequest, command: string, stdin = ''): Promise<SandboxResult> {
  const [program = '', ...args] = tokenize(command)
  const argument = args.join(' ')
  const noFile = (path: string) => ({ output: text(request, 'noFile', { program, path }), failed: true })
  const binaryAsset = (file: WorkspaceFile) => ({
    output: text(request, 'binaryAsset', { program, path: pathOf(file) }),
    failed: true,
  })
  switch (program) {
    case '':
      return {}
    case 'help':
      return { output: text(request, 'help') }
    case 'pwd':
      return { output: `${sandboxRoot}${request.cwd === '/' ? '' : request.cwd}` }
    case 'cd': {
      const next = normalizePath(args[0] || '/', request.cwd)
      return directoryExists(request.files, request.folders, next)
        ? { cwd: next }
        : { output: text(request, 'noDirectory', { program, path: args[0] ?? '/' }), failed: true }
    }
    case 'ls': {
      const target = normalizePath(args.find((arg) => !arg.startsWith('-')) || '.', request.cwd)
      return directoryExists(request.files, request.folders, target)
        ? { output: directories(request.files, request.folders, target).join('\r\n') || text(request, 'empty') }
        : { output: text(request, 'cannotAccess', { path: argument }), failed: true }
    }
    case 'tree': {
      const target = normalizePath(args[0] || '.', request.cwd)
      return directoryExists(request.files, request.folders, target)
        ? { output: tree(request.files, request.folders, target, text(request, 'empty')) }
        : { output: text(request, 'noDirectory', { program, path: args[0] ?? '.' }), failed: true }
    }
    case 'cat':
    case 'less': {
      if (!args[0] && stdin) return { output: stdin }
      const file = findFile(request.files, args[0] ?? '', request.cwd)
      return file ? (isBinaryAsset(file) ? binaryAsset(file) : { output: file.content }) : noFile(args[0] ?? '')
    }
    case 'head':
    case 'tail': {
      const offset = args[0] === '-n' ? 2 : 1
      const count = Number.parseInt(args[0] === '-n' ? args[1] : '10', 10) || 10
      const { content } = contentFrom(request, args, stdin, offset)
      if (!content)
        return {
          output: text(request, 'noInput', { program, path: args[offset] ?? text(request, 'stdin') }),
          failed: true,
        }
      const lines = content.split('\n')
      return {
        output: (program === 'head' ? lines.slice(0, Math.max(1, count)) : lines.slice(-Math.max(1, count))).join(
          '\r\n',
        ),
      }
    }
    case 'nl': {
      const { content } = contentFrom(request, args, stdin)
      return content
        ? {
            output: content
              .split('\n')
              .map((line, index) => `${index + 1}\t${line}`)
              .join('\r\n'),
          }
        : { output: text(request, 'noInput', { program, path: args[0] ?? text(request, 'stdin') }), failed: true }
    }
    case 'wc': {
      const { file, content } = contentFrom(request, args, stdin)
      return content
        ? {
            output: `${content.split('\n').length}\t${content.trim() ? content.trim().split(/\s+/).length : 0}\t${new TextEncoder().encode(content).byteLength}\t${file ? pathOf(file) : text(request, 'stdin')}`,
          }
        : { output: text(request, 'noInput', { program, path: args[0] ?? text(request, 'stdin') }), failed: true }
    }
    case 'grep': {
      if (!args[0]) return { output: text(request, 'missingSearch'), failed: true }
      if (stdin)
        return {
          output:
            stdin
              .split(/\r?\n/)
              .filter((line) => line.toLowerCase().includes(args[0].toLowerCase()))
              .join('\r\n') || text(request, 'noMatches'),
        }
      const candidates = (
        args[1]
          ? [findFile(request.files, args[1], request.cwd)].filter((file): file is WorkspaceFile => Boolean(file))
          : request.files
      ).filter((file) => !isBinaryAsset(file))
      const matches = candidates.flatMap((file) =>
        file.content
          .split('\n')
          .map((line, index) => ({ line, index }))
          .filter(({ line }) => line.toLowerCase().includes(args[0].toLowerCase()))
          .map(({ line, index }) => `${pathOf(file)}:${index + 1}: ${line}`),
      )
      return { output: matches.join('\r\n') || text(request, 'noMatches') }
    }
    case 'find':
      return {
        output:
          request.files
            .map(pathOf)
            .filter((path) => path.toLowerCase().includes((args[0] ?? '').toLowerCase()))
            .join('\r\n') || text(request, 'noMatches'),
      }
    case 'open': {
      const file = findFile(request.files, args[0] ?? '', request.cwd)
      return file
        ? { openFileId: file.id, output: text(request, 'opened', { path: pathOf(file) }) }
        : noFile(args[0] ?? '')
    }
    case 'write':
    case 'append': {
      const file = findFile(request.files, args[0] ?? '', request.cwd)
      if (!file) return noFile(args[0] ?? '')
      if (isBinaryAsset(file)) return binaryAsset(file)
      const value = args.slice(1).join(' ') || stdin
      if (!value) return { output: text(request, 'missingContent', { program }), failed: true }
      const content = program === 'append' ? `${file.content}${file.content ? '\n' : ''}${value}` : value
      return { output: text(request, 'saved', { path: pathOf(file) }), upsertFiles: [{ ...file, content }] }
    }
    case 'touch': {
      const path = normalizePath(args[0] ?? '', request.cwd).slice(1)
      if (!path) return { output: text(request, 'usage', { program, usage: 'touch <file>' }), failed: true }
      const existing = request.files.find((file) => pathOf(file) === path)
      return existing
        ? { output: text(request, 'touched', { path }), upsertFiles: [existing] }
        : {
            output: text(request, 'created', { path }),
            upsertFiles: [
              { id: id('file'), name: path.split('/').at(-1) ?? path, path, type: typeFor(path), content: '' },
            ],
          }
    }
    case 'cp': {
      const source = findFile(request.files, args[0] ?? '', request.cwd)
      const path = normalizePath(args[1] ?? '', request.cwd).slice(1)
      if (!source || !path)
        return { output: text(request, 'usage', { program, usage: 'cp <source> <destination>' }), failed: true }
      if (request.files.some((file) => pathOf(file) === path))
        return { output: text(request, 'pathExists', { path }), failed: true }
      return {
        output: text(request, 'copied', { from: pathOf(source), to: path }),
        upsertFiles: [{ ...source, id: id('file'), name: path.split('/').at(-1) ?? path, path, type: typeFor(path) }],
      }
    }
    case 'mv': {
      const source = findFile(request.files, args[0] ?? '', request.cwd)
      const path = normalizePath(args[1] ?? '', request.cwd).slice(1)
      if (!source || !path)
        return { output: text(request, 'usage', { program, usage: 'mv <source> <destination>' }), failed: true }
      if (request.files.some((file) => file.id !== source.id && pathOf(file) === path))
        return { output: text(request, 'pathExists', { path }), failed: true }
      return {
        output: text(request, 'moved', { from: pathOf(source), to: path }),
        upsertFiles: [{ ...source, name: path.split('/').at(-1) ?? path, path, type: typeFor(path) }],
      }
    }
    case 'rm': {
      const file = findFile(request.files, args[0] ?? '', request.cwd)
      if (!file) return noFile(args[0] ?? '')
      if (request.files.length === 1) return { output: text(request, 'finalFile'), failed: true }
      return { output: text(request, 'removed', { path: pathOf(file) }), deleteFileIds: [file.id] }
    }
    case 'mkdir': {
      const path = normalizePath(args[0] ?? '', request.cwd).slice(1)
      if (!path) return { output: text(request, 'usage', { program, usage: 'mkdir <directory>' }), failed: true }
      if (directoryExists(request.files, request.folders, `/${path}`))
        return { output: text(request, 'folderExists', { path }), failed: true }
      return {
        output: text(request, 'directoryCreated', { path }),
        upsertFolders: [{ id: id('folder'), name: path.split('/').at(-1) ?? path, path }],
      }
    }
    case 'rmdir': {
      const path = normalizePath(args[0] ?? '', request.cwd).slice(1)
      const folder = request.folders.find((item) => item.path === path)
      if (!folder) return { output: text(request, 'noDirectory', { program, path }), failed: true }
      if (
        request.files.some((file) => pathOf(file).startsWith(`${path}/`)) ||
        request.folders.some((item) => item.id !== folder.id && item.path.startsWith(`${path}/`))
      )
        return { output: text(request, 'directoryNotEmpty', { path }), failed: true }
      return { output: text(request, 'directoryRemoved', { path }), deleteFolderIds: [folder.id] }
    }
    case 'tee': {
      const path = normalizePath(args[0] ?? '', request.cwd).slice(1)
      if (!path) return { output: text(request, 'usage', { program, usage: 'tee <file>' }), failed: true }
      const current = request.files.find((file) => pathOf(file) === path)
      if (current && isBinaryAsset(current)) return binaryAsset(current)
      const file = current
        ? { ...current, content: stdin }
        : { id: id('file'), name: path.split('/').at(-1) ?? path, path, type: typeFor(path), content: stdin }
      return { output: stdin, upsertFiles: [file] }
    }
    case 'cut': {
      if (args[0] !== '-d' || args[2] !== '-f') return { output: text(request, 'invalidCut'), failed: true }
      const { content } = contentFrom(request, args, stdin, 4)
      const fields = args[3]
        .split(',')
        .map((value) => Number(value) - 1)
        .filter((value) => value >= 0)
      return {
        output: content
          .split(/\r?\n/)
          .map((line) => fields.map((field) => line.split(args[1])[field] ?? '').join(args[1]))
          .join('\r\n'),
      }
    }
    case 'tr': {
      if (args.length < 2)
        return { output: text(request, 'usage', { program, usage: 'tr <from> <to> [file]' }), failed: true }
      const { content } = contentFrom(request, args, stdin, 2)
      return {
        output: [...content]
          .map((char) => {
            const index = args[0].indexOf(char)
            return index < 0 ? char : (args[1][index] ?? '')
          })
          .join(''),
      }
    }
    case 'sed': {
      const expression = args[0] ?? ''
      const match = expression.match(/^s\/(.*?)\/(.*)\/([g]?)$/)
      if (!match) return { output: text(request, 'invalidSed'), failed: true }
      const { content } = contentFrom(request, args, stdin, 1)
      try {
        return { output: content.replace(new RegExp(match[1], match[3]), match[2]) }
      } catch {
        return { output: text(request, 'invalidSed'), failed: true }
      }
    }
    case 'storage': {
      const estimate = await navigator.storage?.estimate?.()
      const usage = estimate?.usage ? `${Math.ceil(estimate.usage / 1024)} KiB` : text(request, 'unknown')
      const quota = estimate?.quota ? `${Math.ceil(estimate.quota / 1024 / 1024)} MiB` : text(request, 'unknown')
      return { output: text(request, 'storage', { usage, quota }) }
    }
    case 'sort':
      return stdin
        ? {
            output: stdin
              .split(/\r?\n/)
              .sort((left, right) => left.localeCompare(right))
              .join('\r\n'),
          }
        : { output: text(request, 'pipedInput', { program }), failed: true }
    case 'uniq':
      return stdin
        ? { output: [...new Set(stdin.split(/\r?\n/))].join('\r\n') }
        : { output: text(request, 'pipedInput', { program }), failed: true }
    case 'echo':
    case 'printf':
      return { output: argument.replace(/\\n/g, '\n') }
    case 'date':
      return { output: new Date().toString() }
    case 'clear':
      return { clear: true }
    default:
      return { output: text(request, 'commandNotFound', { program }), failed: true }
  }
}

async function execute(request: TerminalRequest): Promise<SandboxResult> {
  const redirect = splitRedirect(request.command)
  const command = redirect?.command ?? request.command
  if (redirect && !redirect.target) return { output: text(request, 'redirectUsage'), failed: true }
  const stages = splitPipeline(command)
  if (stages.some((stage) => !stage)) return { output: text(request, 'emptyPipeline'), failed: true }
  let stdin = ''
  let finalResult: SandboxResult = {}
  for (const item of stages) {
    finalResult = await stage(request, item, stdin)
    if (finalResult.failed) return finalResult
    stdin = finalResult.output ?? ''
  }
  if (!redirect) return { ...finalResult, output: stdin }
  const path = normalizePath(redirect.target, request.cwd).slice(1)
  if (!path) return { output: text(request, 'redirectUsage'), failed: true }
  const existing = request.files.find((file) => pathOf(file) === path)
  if (existing && isBinaryAsset(existing))
    return { output: text(request, 'binaryAsset', { program: 'redirection', path }), failed: true }
  const file = existing
    ? { ...existing, content: redirect.append ? `${existing.content}${existing.content ? '\n' : ''}${stdin}` : stdin }
    : { id: id('file'), name: path.split('/').at(-1) ?? path, path, type: typeFor(path), content: stdin }
  return {
    ...finalResult,
    output: text(request, 'redirected', { operator: redirect.append ? '>>' : '>', path }),
    upsertFiles: [...(finalResult.upsertFiles ?? []).filter((item) => item.id !== file.id), file],
  }
}

serveRpc({
  execute: (request) => execute(request),
} satisfies Pick<TerminalRpc, 'execute'>)
