import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { ArrowCounterClockwise, ClipboardText, Copy, SquaresFour } from "@phosphor-icons/react";
import { showContextMenu, useLongPress } from "../ui/contextMenu";
import { TerminalSandboxClient } from "../../services/terminalSandboxClient";
import type { IdeStatus, StorageMode, WorkspaceFile, WorkspaceFolder } from "../../types/workspace";
import "@xterm/xterm/css/xterm.css";
import "../../terminal.css";

type XtermTerminalProps = {
  files: WorkspaceFile[];
  folders: WorkspaceFolder[];
  status: IdeStatus;
  storageMode: StorageMode;
  onOpenFile: (id: string) => void;
  onUpsertFiles: (files: WorkspaceFile[]) => void;
  onDeleteFiles: (ids: string[]) => void;
  onUpsertFolders: (folders: WorkspaceFolder[]) => void;
  onDeleteFolders: (ids: string[]) => void;
};

const terminalTheme = {
  background: "#0d121a",
  foreground: "#cdd5e1",
  cursor: "#72a7ff",
  selectionBackground: "#72a7ff40",
  black: "#0d121a",
  brightBlack: "#778397",
  green: "#79c79f",
  brightGreen: "#a8e0bd",
};
const commands = [
  "append",
  "cat",
  "cd",
  "clear",
  "cp",
  "cut",
  "date",
  "echo",
  "find",
  "grep",
  "head",
  "help",
  "history",
  "less",
  "ls",
  "mkdir",
  "mv",
  "nl",
  "open",
  "printf",
  "pwd",
  "rm",
  "rmdir",
  "sed",
  "sort",
  "storage",
  "tail",
  "tee",
  "touch",
  "tree",
  "tr",
  "uniq",
  "wc",
  "write",
];
const commandSet = new Set(commands);
const optionCompletions: Record<string, string[]> = { ls: ["-a"], head: ["-n"], tail: ["-n"] };

function highlightCommand(input: string) {
  let tokenIndex = 0;
  return input
    .split(/(\s+)/)
    .map((part) => {
      if (!part || /^\s+$/.test(part)) return part;
      if (part === "|") {
        tokenIndex = 0;
        return "\x1b[38;5;214m|\x1b[0m";
      }
      const index = tokenIndex++;
      if (index === 0) return commandSet.has(part) ? `\x1b[1;38;5;75m${part}\x1b[0m` : `\x1b[38;5;203m${part}\x1b[0m`;
      if (part.startsWith("-")) return `\x1b[38;5;214m${part}\x1b[0m`;
      if (part.includes("/") || /\.[a-z]+$/i.test(part)) return `\x1b[38;5;75m${part}\x1b[0m`;
      return index > 1 ? `\x1b[38;5;151m${part}\x1b[0m` : part;
    })
    .join("");
}

function relativeWorkspacePaths(files: WorkspaceFile[], folders: WorkspaceFolder[], cwd: string, token: string) {
  const directories = new Set<string>();
  const paths = files.map((file) => file.path);
  paths.forEach((path) => {
    const pieces = path.split("/");
    pieces.pop();
    while (pieces.length) {
      directories.add(`${pieces.join("/")}/`);
      pieces.pop();
    }
  });
  folders.forEach((folder) => {
    const pieces = folder.path.split("/");
    while (pieces.length) {
      directories.add(`${pieces.join("/")}/`);
      pieces.pop();
    }
  });
  const base = cwd === "/" ? "" : `${cwd.slice(1)}/`;
  const pathPrefix = token.startsWith("~") ? "~/" : token.startsWith("/") ? "/web-ide/" : "";
  return [...new Set([...paths, ...directories])].flatMap((path) => {
    if (pathPrefix) return [`${pathPrefix}${path}`];
    if (base && !path.startsWith(base)) return [];
    return [base ? path.slice(base.length) : path];
  });
}

function commonPrefix(values: string[]) {
  return values.reduce((prefix, value) => {
    let index = 0;
    while (index < prefix.length && prefix[index] === value[index]) index += 1;
    return prefix.slice(0, index);
  });
}

function getCompletions(input: string, cwd: string, files: WorkspaceFile[], folders: WorkspaceFolder[]) {
  const activeStage = input.slice(input.lastIndexOf("|") + 1);
  const match = activeStage.match(/(?:^|\s)([^\s]*)$/);
  const token = match?.[1] ?? "";
  const before = activeStage
    .slice(0, activeStage.length - token.length)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!before.length) return { token, candidates: commands.filter((command) => command.startsWith(token)) };
  const [program, ...argumentsList] = before;
  if (token.startsWith("-"))
    return { token, candidates: (optionCompletions[program] ?? []).filter((option) => option.startsWith(token)) };
  if (["echo", "printf", "find", "history", "date", "storage", "clear", "help", "pwd"].includes(program))
    return { token, candidates: [] };
  if (program === "grep" && argumentsList.length < 1) return { token, candidates: [] };
  if (["write", "append", "sed", "tr"].includes(program) && argumentsList.length >= 1) return { token, candidates: [] };
  const candidates = relativeWorkspacePaths(files, folders, cwd, token)
    .filter((path) => path.startsWith(token))
    .sort();
  return { token, candidates };
}

export function XtermTerminal({
  files,
  folders,
  status,
  storageMode,
  onOpenFile,
  onUpsertFiles,
  onDeleteFiles,
  onUpsertFolders,
  onDeleteFolders,
}: XtermTerminalProps) {
  const { t, i18n } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const filesRef = useRef(files);
  const foldersRef = useRef(folders);
  const statusRef = useRef(status);
  const storageModeRef = useRef(storageMode);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);
  useEffect(() => {
    foldersRef.current = folders;
  }, [folders]);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);
  useEffect(() => {
    storageModeRef.current = storageMode;
  }, [storageMode]);

  useEffect(() => {
    if (!host.current) return;
    const terminal = new Terminal({
      cursorBlink: true,
      fontFamily: '"JetBrains Mono Variable", "SFMono-Regular", Consolas, monospace',
      fontSize: 11,
      lineHeight: 1.35,
      scrollback: 3_000,
      theme: terminalTheme,
    });
    const fit = new FitAddon();
    const sandbox = new TerminalSandboxClient();
    let commandLine = "";
    let cwd = "/";
    const history: string[] = [];
    let historyIndex = 0;
    const prompt = () => {
      const mode =
        storageModeRef.current === "opfs"
          ? `\x1b[38;5;78m${t("storage.opfs")}\x1b[0m`
          : `\x1b[38;5;214m${t("storage.memory")}\x1b[0m`;
      const dirty =
        statusRef.current === "unsaved" || statusRef.current === "saving"
          ? "\x1b[38;5;214m●\x1b[0m"
          : "\x1b[38;5;78m●\x1b[0m";
      terminal.write(
        `\x1b[38;5;75mweb-ide\x1b[0m [${mode}] \x1b[38;5;78m/web-ide${cwd === "/" ? "" : cwd}\x1b[0m ${dirty} $ `,
      );
    };
    const writeOutput = (output: string) => terminal.write(output.replace(/\r?\n/g, "\r\n"));
    const redrawCommand = (next: string) => {
      commandLine = next;
      terminal.write("\x1b[2K\r");
      prompt();
      terminal.write(highlightCommand(commandLine));
    };
    const runCommand = async () => {
      const command = commandLine;
      commandLine = "";
      if (command.trim()) history.push(command);
      historyIndex = history.length;
      const result =
        command.trim() === "history"
          ? { output: history.map((item, index) => `${index + 1}\t${item}`).join("\r\n") }
          : await sandbox.execute(command, cwd, filesRef.current, foldersRef.current, i18n.language);
      if (result.clear) terminal.clear();
      else if (result.output) writeOutput(result.output);
      if (result.cwd) cwd = result.cwd;
      if (result.openFileId) onOpenFile(result.openFileId);
      if (result.upsertFiles?.length) {
        result.upsertFiles.forEach((file) => {
          const existing = filesRef.current.some((item) => item.id === file.id);
          filesRef.current = existing
            ? filesRef.current.map((item) => (item.id === file.id ? file : item))
            : [...filesRef.current, file];
        });
        onUpsertFiles(result.upsertFiles);
      }
      if (result.deleteFileIds?.length) {
        filesRef.current = filesRef.current.filter((file) => !result.deleteFileIds?.includes(file.id));
        onDeleteFiles(result.deleteFileIds);
      }
      if (result.upsertFolders?.length) {
        result.upsertFolders.forEach((folder) => {
          const existing = foldersRef.current.some((item) => item.id === folder.id);
          foldersRef.current = existing
            ? foldersRef.current.map((item) => (item.id === folder.id ? folder : item))
            : [...foldersRef.current, folder];
        });
        onUpsertFolders(result.upsertFolders);
      }
      if (result.deleteFolderIds?.length) {
        foldersRef.current = foldersRef.current.filter((folder) => !result.deleteFolderIds?.includes(folder.id));
        onDeleteFolders(result.deleteFolderIds);
      }
      terminal.write("\r\n");
      prompt();
    };

    terminal.loadAddon(fit);
    terminal.open(host.current);
    terminalRef.current = terminal;
    fit.fit();
    terminal.writeln(
      `\x1b[38;5;75m${t("browserSandbox")}\x1b[0m  ·  ${t("opfsWorkspace")}  ·  ${t("typeHelp")} \x1b[38;5;78mhelp\x1b[0m`,
    );
    prompt();
    const input = terminal.onData((data) => {
      if (data === "\x1b[A") {
        if (historyIndex > 0) redrawCommand(history[--historyIndex]);
        return;
      }
      if (data === "\x1b[B") {
        if (historyIndex < history.length - 1) redrawCommand(history[++historyIndex]);
        else {
          historyIndex = history.length;
          redrawCommand("");
        }
        return;
      }
      if (data === "\t") {
        const { token, candidates } = getCompletions(commandLine, cwd, filesRef.current, foldersRef.current);
        if (!candidates.length) {
          terminal.write("\x07");
          return;
        }
        if (candidates.length === 1) {
          const candidate = candidates[0];
          const suffix = candidate.endsWith("/") ? "" : " ";
          redrawCommand(`${commandLine.slice(0, commandLine.length - token.length)}${candidate}${suffix}`);
          return;
        }
        const prefix = commonPrefix(candidates);
        if (prefix.length > token.length) {
          redrawCommand(`${commandLine.slice(0, commandLine.length - token.length)}${prefix}`);
          return;
        }
        terminal.write(`\r\n\x1b[38;5;75m${candidates.join("  ")}\x1b[0m\r\n`);
        redrawCommand(commandLine);
        return;
      }
      for (const character of data) {
        if (character === "\r") {
          terminal.write("\r\n");
          void runCommand();
        } else if (character === "\u0003") {
          commandLine = "";
          terminal.write("^C\r\n");
          prompt();
        } else if (character === "\u007f") {
          if (commandLine) {
            redrawCommand(commandLine.slice(0, -1));
          }
        } else if (character >= " ") {
          redrawCommand(`${commandLine}${character}`);
        }
      }
    });
    const observer = new ResizeObserver(() => fit.fit());
    observer.observe(host.current);
    return () => {
      input.dispose();
      observer.disconnect();
      sandbox.dispose();
      terminalRef.current = null;
      terminal.dispose();
    };
  }, [i18n.language, onDeleteFiles, onDeleteFolders, onOpenFile, onUpsertFiles, onUpsertFolders, t]);

  const openTerminalMenu = (x: number, y: number) => {
    const terminal = terminalRef.current;
    if (!terminal) return;
    showContextMenu(x, y, [
      {
        label: t("context.copy"),
        icon: Copy,
        disabled: !terminal.hasSelection(),
        onSelect: () => {
          const selection = terminal.getSelection();
          if (selection) void navigator.clipboard?.writeText(selection);
        },
      },
      {
        label: t("context.paste"),
        icon: ClipboardText,
        disabled: !navigator.clipboard?.readText,
        onSelect: () => {
          void navigator.clipboard.readText().then((text) => {
            if (text) terminal.paste(text);
          });
        },
      },
      { label: t("context.selectAll"), icon: SquaresFour, onSelect: () => terminal.selectAll() },
      { kind: "separator" },
      { label: t("context.clear"), icon: ArrowCounterClockwise, onSelect: () => terminal.clear() },
    ]);
  };
  const terminalLongPress = useLongPress(openTerminalMenu);

  return (
    <div
      className="xterm-terminal"
      onContextMenu={(event) => {
        event.preventDefault();
        openTerminalMenu(event.clientX, event.clientY);
      }}
      {...terminalLongPress}
    >
      <span className="terminal-mode" title={t("browserSandbox")} />
      <div ref={host} />
    </div>
  );
}
