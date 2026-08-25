export type TerminalLocale = 'en' | 'zh'

const messages = {
  en: {
    help: `Browser sandbox commands:
  ls [-a] [path]       list files and folders
  tree [path]          print the workspace tree
  cd [path] / pwd      change or print the current directory
  cat/less <file>      read file contents
  head/tail/nl <file>  inspect lines
  wc, grep, find       search and inspect files
  cut, tr, sed          transform piped text
  mkdir/rmdir <path>   create or remove an empty folder
  touch, cp, mv, rm     manage files
  write, append, tee    persist text to a file
  sort, uniq, echo, date, storage, history, clear

Use > to replace a file and >> to append output:
  cat src/App.tsx | grep return > matches.txt
Paths support ., .., ~ and the /web-ide absolute root.
All operations run only in this browser sandbox and OPFS workspace.`,
    commandNotFound: '{{program}}: command not found\r\nType “help” to list browser sandbox commands.',
    noDirectory: '{{program}}: no such directory: {{path}}',
    cannotAccess: "ls: cannot access '{{path}}': no such directory",
    noFile: '{{program}}: {{path}}: no such file',
    noInput: '{{program}}: {{path}}: no input',
    empty: '(empty)',
    noMatches: '(no matches)',
    missingSearch: 'grep: missing search text',
    missingContent: '{{program}}: missing file content',
    binaryAsset: '{{program}}: {{path}}: binary assets cannot be read or written as text',
    opened: 'Opened {{path}}',
    saved: 'Saved {{path}} to OPFS',
    created: 'Created {{path}}',
    touched: 'Touched {{path}}',
    copied: 'Copied {{from}} → {{to}}',
    moved: 'Moved {{from}} → {{to}}',
    removed: 'Removed {{path}}',
    usage: '{{program}}: usage: {{usage}}',
    finalFile: 'rm: refusing to remove the final workspace file',
    unknown: 'unknown',
    storage: 'OPFS usage: {{usage}} / {{quota}}',
    pipedInput: '{{program}}: no piped input',
    emptyPipeline: 'pipeline: empty command stage',
    folderExists: 'mkdir: {{path}}: directory already exists',
    pathExists: '{{path}}: a workspace item already exists at this path',
    directoryCreated: 'Created directory {{path}}',
    directoryNotEmpty: 'rmdir: {{path}}: directory not empty',
    directoryRemoved: 'Removed directory {{path}}',
    redirectUsage: 'redirection: expected a destination file',
    redirected: '{{operator}} wrote {{path}}',
    invalidSed: 'sed: expected s/pattern/replacement/[g]',
    invalidCut: 'cut: usage: cut -d <delimiter> -f <fields> [file]',
    sandboxFailed: 'Sandbox command failed',
    stdin: 'stdin',
  },
  zh: {
    help: `浏览器沙盒命令：
  ls [-a] [path]       列出文件和文件夹
  tree [path]          打印工作区目录树
  cd [path] / pwd      切换或显示当前目录
  cat/less <file>      读取文件内容
  head/tail/nl <file>  查看行内容
  wc、grep、find        搜索和检查文件
  cut、tr、sed          转换管道文本
  mkdir/rmdir <path>   创建或删除空文件夹
  touch、cp、mv、rm     管理文件
  write、append、tee    将文本持久化到文件
  sort、uniq、echo、date、storage、history、clear

使用 > 覆盖文件，使用 >> 追加输出：
  cat src/App.tsx | grep return > matches.txt
路径支持 .、..、~ 和 /web-ide 绝对根目录。
所有操作均只在浏览器沙盒和此 OPFS 工作区内执行。`,
    commandNotFound: '{{program}}：找不到命令\r\n输入“help”查看浏览器沙盒命令。',
    noDirectory: '{{program}}：没有该目录：{{path}}',
    cannotAccess: 'ls：无法访问“{{path}}”：没有该目录',
    noFile: '{{program}}：{{path}}：没有该文件',
    noInput: '{{program}}：{{path}}：没有输入内容',
    empty: '（空）',
    noMatches: '（无匹配）',
    missingSearch: 'grep：缺少搜索文本',
    missingContent: '{{program}}：缺少文件内容',
    binaryAsset: '{{program}}：{{path}}：二进制资源不能按文本读取或写入',
    opened: '已打开 {{path}}',
    saved: '已将 {{path}} 保存到 OPFS',
    created: '已创建 {{path}}',
    touched: '已更新 {{path}}',
    copied: '已复制 {{from}} → {{to}}',
    moved: '已移动 {{from}} → {{to}}',
    removed: '已删除 {{path}}',
    usage: '{{program}}：用法：{{usage}}',
    finalFile: 'rm：不能删除工作区中的最后一个文件',
    unknown: '未知',
    storage: 'OPFS 用量：{{usage}} / {{quota}}',
    pipedInput: '{{program}}：没有管道输入',
    emptyPipeline: '管道：存在空命令阶段',
    folderExists: 'mkdir：{{path}}：目录已存在',
    pathExists: '{{path}}：该路径已有工作区项目',
    directoryCreated: '已创建目录 {{path}}',
    directoryNotEmpty: 'rmdir：{{path}}：目录非空',
    directoryRemoved: '已删除目录 {{path}}',
    redirectUsage: '重定向：需要目标文件',
    redirected: '{{operator}} 已写入 {{path}}',
    invalidSed: 'sed：应使用 s/查找内容/替换内容/[g]',
    invalidCut: 'cut：用法：cut -d <分隔符> -f <字段> [文件]',
    sandboxFailed: '沙盒命令执行失败',
    stdin: '标准输入',
  },
} as const

export function terminalText(
  locale: string,
  key: keyof typeof messages.en,
  values: Record<string, string | number> = {},
) {
  const template = messages[locale.startsWith('zh') ? 'zh' : 'en'][key]
  return template.replace(/{{(\w+)}}/g, (_, name: string) => String(values[name] ?? ''))
}
