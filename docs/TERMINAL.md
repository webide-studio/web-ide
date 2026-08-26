# 浏览器沙盒终端

## 定位与安全边界

Web IDE 的终端是一个在 Web Worker 中运行的、面向工作区文件的命令解释器。它通过 xterm.js 呈现交互，但**不是**系统终端，也不是 Node.js、Bash、PowerShell、Docker 或包管理器。

它不能访问宿主机文件、进程、网络、环境变量、剪贴板权限或浏览器以外的 Origin。命令只读取或更新内存中的工作区快照，结果再交由 Zustand/OPFS 持久化。

## 路径规则

- 可见根目录为 `/web-ide`；提示符显示其后相对位置。
- 终端内部工作目录以 `/` 表示工作区根，因此 `pwd` 会输出 `/web-ide`。
- `~` 与 `~/…` 指向工作区根。
- 绝对路径 `/foo` 与相对路径 `foo` 都会被规范化到工作区；`..` 不会逃逸工作区根。
- 文件名可使用单引号或双引号包裹以包含空格。当前解析器不是完整 POSIX Shell，复杂转义、命令替换和变量展开不受支持。

## 交互

| 输入      | 行为                                                                    |
| --------- | ----------------------------------------------------------------------- |
| `↑` / `↓` | 浏览本次终端会话的历史命令                                              |
| `Tab`     | 补全命令、支持的选项或工作区路径；多个候选项会展示候选列表/最长公共前缀 |
| `Ctrl+C`  | 取消当前输入行                                                          |
| `clear`   | 清空 xterm 视图                                                         |
| `help`    | 输出内建帮助                                                            |

提示符动态显示存储模式（OPFS/内存）、当前路径和保存状态。输入行对命令、未知命令、选项、路径与管道做 ANSI 高亮，这只影响展示，不改变解析逻辑。

## 命令参考

| 命令                              | 说明                                   | 示例                        |
| --------------------------------- | -------------------------------------- | --------------------------- |
| `help`                            | 显示帮助                               | `help`                      |
| `pwd`                             | 显示当前路径                           | `pwd`                       |
| `cd <dir>`                        | 切换目录                               | `cd src`                    |
| `ls [-a] [dir]`                   | 列出当前目录的直接项目                 | `ls src`                    |
| `tree [dir]`                      | 输出目录树                             | `tree src`                  |
| `find [term]`                     | 按路径片段搜索文件                     | `find component`            |
| `open <file>`                     | 在编辑器中打开文件                     | `open src/App.tsx`          |
| `cat` / `less <file>`             | 输出文件内容                           | `cat package.json`          |
| `head [-n N] <file>`              | 输出前 N 行（默认 10）                 | `head -n 5 src/App.tsx`     |
| `tail [-n N] <file>`              | 输出后 N 行（默认 10）                 | `tail -n 5 src/App.tsx`     |
| `nl <file>`                       | 带行号输出                             | `nl src/App.tsx`            |
| `wc <file>`                       | 输出行/词/字节统计                     | `wc src/App.tsx`            |
| `grep <text> [file]`              | 不区分大小写搜索内容                   | `grep button src/App.tsx`   |
| `sort` / `uniq`                   | 处理管道输入                           | `cat a.txt                  | sort       | uniq` |
| `cut -d <sep> -f <fields> [file]` | 切分字段                               | `cut -d , -f 1,3 data.csv`  |
| `tr <from> <to> [file]`           | 字符替换                               | `tr abc ABC words.txt`      |
| `sed s/<from>/<to>/[g] [file]`    | 简化替换                               | `sed s/foo/bar/g notes.txt` |
| `echo` / `printf`                 | 输出文本，`printf`/`echo` 可识别 `\\n` | `printf "one\\ntwo"`        |
| `touch <file>`                    | 创建空文件或触碰已有文件               | `touch src/new.ts`          |
| `write <file> <text>`             | 覆盖文件内容                           | `write notes.txt hello`     |
| `append <file> <text>`            | 追加一行内容                           | `append notes.txt world`    |
| `tee <file>`                      | 将管道输入写入文件并回显               | `cat a.txt                  | tee b.txt` |
| `cp <src> <dest>`                 | 复制文件                               | `cp a.txt b.txt`            |
| `mv <src> <dest>`                 | 移动/重命名文件                        | `mv a.txt docs/a.txt`       |
| `rm <file>`                       | 删除文件，最后一个文件受保护           | `rm notes.txt`              |
| `mkdir <dir>`                     | 创建目录元数据                         | `mkdir src/components`      |
| `rmdir <dir>`                     | 删除空目录                             | `rmdir src/empty`           |
| `storage`                         | 显示浏览器存储估算                     | `storage`                   |
| `date`                            | 输出浏览器时间                         | `date`                      |
| `history`                         | 输出当前会话历史                       | `history`                   |

`grep`、`cat`、`head`、`tail`、`nl`、`wc`、`cut`、`tr` 和 `sed` 的一部分参数可从管道接收文本。命令实现刻意保持小而可预测；它们不保证与同名 Unix 工具的全部参数或边缘语义一致。

## 管道与重定向

单个命令行可以包含多个 `|` 阶段。每个阶段接收前一阶段输出；任一阶段失败会停止整个管道。

```sh
cat src/App.tsx | grep button | head -n 3
find src | sort | uniq
```

每个命令行可在末尾带一个输出重定向：

```sh
echo hello > notes.txt
cat first.txt | sort >> sorted.txt
```

`>` 覆盖目标文件，`>>` 会在已有内容后另起一行追加。若目标不存在，重定向会创建它。引号内的 `|` 和 `>` 不会被当作语法分隔符。

## 开发新命令

1. 在 `src/workers/terminal-sandbox.worker.ts` 的 `stage` 函数中添加实现。
2. 所有用户可见输出通过 `terminalText()` 提供中英文翻译。
3. 若命令应显示在帮助、补全与高亮中，同时更新 `XtermTerminal.tsx` 的命令列表与相关选项。
4. 命令若修改工作区，应返回声明式的文件/目录变更，而不是直接访问 OPFS。
5. 为路径、错误、管道与重定向边界添加 Worker 级或集成测试。

不要新增可能破坏沙盒边界的命令，例如任意代码执行、`fetch`、网络套接字、动态导入用户脚本、访问浏览器特权 API 或宿主机桥接。
