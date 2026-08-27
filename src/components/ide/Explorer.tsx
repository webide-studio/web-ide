import { useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowCounterClockwise,
  CaretDown,
  DownloadSimple,
  Export,
  FilePlus,
  Folder,
  FolderPlus,
  GitBranch,
  Images,
  PencilSimple,
  Trash,
  UploadSimple,
  X,
} from "@phosphor-icons/react";
import { FileIcon } from "./FileIcon";
import { showContextMenu, useLongPress } from "../ui/contextMenu";
import type { IdeStatus, WorkspaceFile, WorkspaceFolder, WorkspaceSnapshot } from "../../types/workspace";
import { parentPath } from "../../utils/workspacePath";
import type { AssetDraft } from "../../stores/ide";

type ActionResult = { ok: true } | { ok: false; error: "invalidPath" | "pathExists" | "lastFile" | "notFound" };
type AssetResult = { ok: true; count: number } | { ok: false; error: "invalidPath" | "pathExists" | "assetTooLarge" };
type Dialog =
  | { kind: "createFile" | "createFolder" }
  | { kind: "renameFile" | "deleteFile"; file: WorkspaceFile }
  | { kind: "renameFolder" | "deleteFolder"; folder: WorkspaceFolder };

type ExplorerProps = {
  files: WorkspaceFile[];
  folders: WorkspaceFolder[];
  activeId: string;
  isOpen: boolean;
  status: IdeStatus;
  onClose: () => void;
  onSelect: (id: string) => void;
  onCreateFile: (path: string) => ActionResult;
  onRenameFile: (id: string, path: string) => ActionResult;
  onDeleteFiles: (ids: string[]) => void;
  onCreateFolder: (path: string) => ActionResult;
  onRenameFolder: (id: string, path: string) => ActionResult;
  onDeleteFolder: (id: string) => ActionResult;
  onReplaceWorkspace: (snapshot: WorkspaceSnapshot) => Promise<void>;
  onResetWorkspace: () => Promise<void>;
  onAddAssets?: (assets: AssetDraft[]) => AssetResult;
};

const rowAction = "ui-control px-1 text-dim";

function FileRow({
  file,
  activeId,
  status,
  depth,
  onSelect,
  onRename,
  onDelete,
  openMenu,
  renameLabel,
  deleteLabel,
}: {
  file: WorkspaceFile;
  activeId: string;
  status: IdeStatus;
  depth: number;
  onSelect: (id: string) => void;
  onRename: () => void;
  onDelete: () => void;
  openMenu: (x: number, y: number) => void;
  renameLabel: string;
  deleteLabel: string;
}) {
  const selected = activeId === file.id;
  const menuLongPress = useLongPress(openMenu);
  return (
    <div
      data-tree-row
      onContextMenu={(event) => {
        event.preventDefault();
        openMenu(event.clientX, event.clientY);
      }}
      {...menuLongPress}
      className={`group relative flex h-[30px] items-center transition-colors duration-150 ${selected ? "bg-accent/[0.07] before:absolute before:inset-y-1 before:left-0 before:w-0.5 before:rounded-r-full before:bg-accent" : "hover:bg-raised/70"}`}
    >
      <button
        onClick={() => onSelect(file.id)}
        className="flex h-full min-w-0 flex-1 items-center gap-1.5 pr-1 text-left text-[11px] transition-colors duration-150 hover:text-ink"
        style={{ paddingLeft: `${17 + depth * 17}px` }}
      >
        <FileIcon type={file.type} />
        <span className={`truncate ${selected ? "text-ink" : "text-dim"}`}>{file.name}</span>
        {status === "unsaved" && selected && (
          <small className="ml-auto mr-1 size-1 rounded-full bg-warn" aria-hidden="true" />
        )}
      </button>
      <span
        className={`mr-1 flex gap-0.5 ${selected ? "opacity-100" : "opacity-0 transition-opacity group-hover:opacity-100"}`}
      >
        <button className={rowAction} onClick={onRename} aria-label={renameLabel}>
          <PencilSimple size={11} />
        </button>
        <button
          className={`${rowAction} hover:border-danger/40 hover:bg-danger/10 hover:text-danger`}
          onClick={onDelete}
          aria-label={deleteLabel}
        >
          <X size={11} weight="bold" />
        </button>
      </span>
    </div>
  );
}

function FolderRow({
  folder,
  depth,
  onRename,
  onDelete,
  openMenu,
  renameLabel,
  deleteLabel,
}: {
  folder: { path: string; name: string; folder?: WorkspaceFolder };
  depth: number;
  onRename: () => void;
  onDelete: () => void;
  openMenu: (x: number, y: number) => void;
  renameLabel: string;
  deleteLabel: string;
}) {
  const menuLongPress = useLongPress(openMenu);
  return (
    <div
      data-tree-row
      onContextMenu={(event) => {
        event.preventDefault();
        openMenu(event.clientX, event.clientY);
      }}
      {...menuLongPress}
      className="group flex h-[30px] items-center text-xs text-dim transition-colors hover:bg-raised/70"
      style={{ paddingLeft: `${13 + depth * 17}px` }}
    >
      <CaretDown size={10} className="shrink-0 text-faint" aria-hidden="true" />
      <Folder size={12} weight="fill" className="ml-1 shrink-0 text-warn" aria-hidden="true" />
      <span className="ml-1.5 truncate">{folder.name}</span>
      {folder.folder && (
        <span className="ml-auto mr-1 flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
          <button className={rowAction} onClick={onRename} aria-label={renameLabel}>
            <PencilSimple size={11} />
          </button>
          <button
            className={`${rowAction} hover:border-danger/40 hover:bg-danger/10 hover:text-danger`}
            onClick={onDelete}
            aria-label={deleteLabel}
          >
            <X size={11} weight="bold" />
          </button>
        </span>
      )}
    </div>
  );
}

function DialogShell({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-30 grid place-items-center bg-deep/70 p-4 backdrop-blur-sm" onPointerDown={onClose}>
      <div
        className="w-full max-w-[390px] animate-[ui-enter_200ms_ease-out]"
        onPointerDown={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

function FileDialog({
  dialog,
  onClose,
  onAction,
}: {
  dialog: Dialog;
  onClose: () => void;
  onAction: (value?: string) => ActionResult | void;
}) {
  const { t } = useTranslation();
  const isDelete = dialog.kind.startsWith("delete");
  const target = "file" in dialog ? dialog.file.path : "folder" in dialog ? dialog.folder.path : "";
  const [value, setValue] = useState(target);
  const [error, setError] = useState<string | null>(null);
  const title =
    dialog.kind === "createFile"
      ? t("fileManager.createFile")
      : dialog.kind === "createFolder"
        ? t("fileManager.createFolder")
        : isDelete
          ? t("fileManager.deleteTitle")
          : t("fileManager.renameTitle");
  const submit = () => {
    const result = onAction(value);
    if (!result || result.ok) onClose();
    else setError(t(`fileManager.errors.${result.error}`));
  };
  return (
    <DialogShell onClose={onClose}>
      <form
        className="ui-dialog p-5"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <h2 className="text-sm font-semibold tracking-tight text-ink">{title}</h2>
        <p className="mt-2 text-xs leading-5 text-dim">
          {isDelete ? t("fileManager.deleteDescription", { path: target }) : t("fileManager.pathHint")}
        </p>
        {!isDelete && (
          <input
            autoFocus
            className="ui-input mt-4 w-full px-3 py-2 font-mono text-xs"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={t("fileManager.pathPlaceholder")}
          />
        )}
        {error && (
          <p className="mt-2 text-xs text-danger" role="alert">
            {error}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            className="rounded-md px-3 py-2 text-xs text-dim transition hover:bg-raised hover:text-ink"
            onClick={onClose}
          >
            {t("cancel")}
          </button>
          <button
            className={
              isDelete
                ? "rounded-md border border-danger/40 bg-danger/15 px-3 py-2 text-xs font-semibold text-danger transition hover:-translate-y-px hover:bg-danger/25"
                : "ui-button-primary px-3 py-2 text-xs"
            }
          >
            {isDelete ? t("delete") : t("save")}
          </button>
        </div>
      </form>
    </DialogShell>
  );
}

function ResetDialog({ onClose, onReset }: { onClose: () => void; onReset: () => Promise<void> }) {
  const { t } = useTranslation();
  const [isResetting, setIsResetting] = useState(false);
  const submit = async () => {
    setIsResetting(true);
    await onReset();
    onClose();
  };
  return (
    <DialogShell onClose={onClose}>
      <form
        className="ui-dialog p-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <h2 className="text-sm font-semibold tracking-tight text-ink">{t("fileManager.workspace.resetTitle")}</h2>
        <p className="mt-2 text-xs leading-5 text-dim">{t("fileManager.workspace.resetDescription")}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            className="rounded-md px-3 py-2 text-xs text-dim transition hover:bg-raised hover:text-ink"
            onClick={onClose}
            disabled={isResetting}
          >
            {t("cancel")}
          </button>
          <button
            className="rounded-md border border-danger/40 bg-danger/15 px-3 py-2 text-xs font-semibold text-danger transition hover:-translate-y-px hover:bg-danger/25 disabled:cursor-wait disabled:opacity-60"
            disabled={isResetting}
          >
            {t("fileManager.workspace.reset")}
          </button>
        </div>
      </form>
    </DialogShell>
  );
}

const toolButton = "ui-control p-1 text-dim disabled:cursor-wait disabled:opacity-50";

export function Explorer({
  files,
  folders,
  activeId,
  isOpen,
  status,
  onClose,
  onSelect,
  onCreateFile,
  onRenameFile,
  onDeleteFiles,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onReplaceWorkspace,
  onResetWorkspace,
  onAddAssets,
}: ExplorerProps) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [isResetDialogOpen, setIsResetDialogOpen] = useState(false);
  const [transferState, setTransferState] = useState<"importing" | "uploading" | "exporting" | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const assetInput = useRef<HTMLInputElement>(null);
  const treeLongPress = useLongPress((x, y, event) => {
    if (event.target instanceof Element && event.target.closest("[data-tree-row]")) return;
    showContextMenu(x, y, [
      { label: t("newFile"), icon: FilePlus, onSelect: () => setDialog({ kind: "createFile" }) },
      { label: t("fileManager.createFolder"), icon: FolderPlus, onSelect: () => setDialog({ kind: "createFolder" }) },
    ]);
  });
  const openFileMenu = (file: WorkspaceFile, x: number, y: number) =>
    showContextMenu(x, y, [
      {
        label: t("fileManager.renameTitle"),
        icon: PencilSimple,
        onSelect: () => setDialog({ kind: "renameFile", file }),
      },
      { label: t("delete"), icon: Trash, danger: true, onSelect: () => setDialog({ kind: "deleteFile", file }) },
    ]);
  const openFolderMenu = (folder: WorkspaceFolder, x: number, y: number) =>
    showContextMenu(x, y, [
      {
        label: t("fileManager.renameTitle"),
        icon: PencilSimple,
        onSelect: () => setDialog({ kind: "renameFolder", folder }),
      },
      { label: t("delete"), icon: Trash, danger: true, onSelect: () => setDialog({ kind: "deleteFolder", folder }) },
    ]);
  const tree = useMemo(() => {
    const explicit = new Map(folders.map((folder) => [folder.path, folder]));
    const paths = new Set(folders.map((folder) => folder.path));
    files.forEach((file) => {
      let current = parentPath(file.path);
      while (current) {
        paths.add(current);
        current = parentPath(current);
      }
    });
    return { folderPaths: [...paths].sort((a, b) => a.localeCompare(b)), explicit };
  }, [files, folders]);
  const renderLevel = (parent: string, depth: number): ReactNode[] => {
    const childFolders = tree.folderPaths.filter((path) => parentPath(path) === parent);
    const childFiles = files
      .filter((file) => parentPath(file.path) === parent)
      .sort((a, b) => a.name.localeCompare(b.name));
    return [
      ...childFolders.flatMap((path) => {
        const folder = tree.explicit.get(path);
        return [
          <FolderRow
            key={`folder-${path}`}
            folder={{ path, name: path.split("/").at(-1) ?? path, folder }}
            depth={depth}
            onRename={() => folder && setDialog({ kind: "renameFolder", folder })}
            onDelete={() => folder && setDialog({ kind: "deleteFolder", folder })}
            openMenu={(x, y) => folder && openFolderMenu(folder, x, y)}
            renameLabel={t("fileManager.renameTitle")}
            deleteLabel={t("delete")}
          />,
          ...renderLevel(path, depth + 1),
        ];
      }),
      ...childFiles.map((file) => (
        <FileRow
          key={file.id}
          file={file}
          activeId={activeId}
          status={status}
          depth={depth}
          onSelect={onSelect}
          onRename={() => setDialog({ kind: "renameFile", file })}
          onDelete={() => setDialog({ kind: "deleteFile", file })}
          openMenu={(x, y) => openFileMenu(file, x, y)}
          renameLabel={t("fileManager.renameTitle")}
          deleteLabel={t("delete")}
        />
      )),
    ];
  };
  const runAction = (value?: string): ActionResult | void => {
    if (!dialog) return;
    if (dialog.kind === "createFile") return onCreateFile(value ?? "");
    if (dialog.kind === "createFolder") return onCreateFolder(value ?? "");
    if (dialog.kind === "renameFile") return onRenameFile(dialog.file.id, value ?? "");
    if (dialog.kind === "renameFolder") return onRenameFolder(dialog.folder.id, value ?? "");
    if (dialog.kind === "deleteFolder") return onDeleteFolder(dialog.folder.id);
    if (dialog.kind !== "deleteFile") return;
    if (files.length === 1) return { ok: false, error: "lastFile" };
    onDeleteFiles([dialog.file.id]);
    return { ok: true };
  };
  const importArchive = async (event: ChangeEvent<HTMLInputElement>) => {
    const archive = event.target.files?.[0];
    event.target.value = "";
    if (!archive) return;
    setTransferState("importing");
    setFeedback(null);
    try {
      const { importWorkspaceArchive } = await import("../../utils/workspaceArchive");
      const snapshot = await importWorkspaceArchive(archive);
      await onReplaceWorkspace(snapshot);
      setFeedback(
        t("fileManager.workspace.imported", { files: snapshot.files.length, folders: snapshot.folders.length }),
      );
    } catch (error) {
      const reason =
        error instanceof Error &&
        ["invalidArchive", "emptyArchive", "tooManyFiles", "archiveTooLarge"].includes(error.message)
          ? error.message
          : "importError";
      setFeedback(t(`fileManager.workspace.${reason}`));
    } finally {
      setTransferState(null);
    }
  };
  const exportArchive = async () => {
    setTransferState("exporting");
    setFeedback(null);
    try {
      const { downloadBlob, exportWorkspaceArchive } = await import("../../utils/workspaceArchive");
      downloadBlob(await exportWorkspaceArchive({ files, folders }), "web-ide-workspace.zip");
      setFeedback(t("fileManager.workspace.exported"));
    } catch {
      setFeedback(t("fileManager.workspace.importError"));
    } finally {
      setTransferState(null);
    }
  };
  const importAssets = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = [...(event.target.files ?? [])];
    event.target.value = "";
    if (!selected.length) return;
    setTransferState("uploading");
    setFeedback(null);
    try {
      const { assetFromBrowserFile } = await import("../../utils/workspaceAsset");
      const result = onAddAssets?.(await Promise.all(selected.map(assetFromBrowserFile)));
      if (!result) return;
      setFeedback(
        result.ok
          ? t("fileManager.workspace.assetsAdded", { count: result.count })
          : t(`fileManager.errors.${result.error}`),
      );
    } catch {
      setFeedback(t("fileManager.workspace.importError"));
    } finally {
      setTransferState(null);
    }
  };
  const downloadActiveFile = async () => {
    const activeFile = files.find((file) => file.id === activeId);
    if (!activeFile) return;
    const { downloadBlob } = await import("../../utils/workspaceArchive");
    const { assetBytes } = await import("../../utils/workspaceAsset");
    downloadBlob(
      new Blob([assetBytes(activeFile)], {
        type:
          activeFile.mimeType ??
          (activeFile.encoding === "base64" ? "application/octet-stream" : "text/plain;charset=utf-8"),
      }),
      activeFile.name,
    );
    setFeedback(t("fileManager.workspace.downloaded", { name: activeFile.name }));
  };
  const resetWorkspace = async () => {
    await onResetWorkspace();
    setFeedback(t("fileManager.workspace.resetComplete"));
  };
  return (
    <>
      <aside
        className={`explorer-pane row-start-2 flex min-h-0 min-w-0 flex-col overflow-hidden border-r border-line bg-panel max-[760px]:fixed max-[760px]:bottom-6 max-[760px]:left-0 max-[760px]:top-[52px] max-[760px]:z-10 max-[760px]:w-[min(275px,86vw)] max-[760px]:transition-transform max-[760px]:duration-300 ${isOpen ? "max-[760px]:translate-x-0 max-[760px]:animate-[ui-slide-left_300ms_ease-out]" : "max-[760px]:-translate-x-[105%]"}`}
      >
        <div className="flex h-[43px] shrink-0 items-center justify-between border-b border-line px-[13px] font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
          {t("explorer")}{" "}
          <button className="ui-control hidden p-1 max-[760px]:block" onClick={onClose} aria-label={t("cancel")}>
            <X size={12} />
          </button>
        </div>
        <div className="flex h-[34px] shrink-0 items-center gap-1 border-b border-line bg-deep/50 px-[11px]">
          <CaretDown size={10} className="mr-0.5 shrink-0 text-faint" aria-hidden="true" />
          <b className="font-mono text-[10px] uppercase tracking-[0.1em] text-dim">{t("project")}</b>
          <span className="ml-auto flex gap-0.5">
            <input
              className="hidden"
              ref={importInput}
              type="file"
              accept=".zip,application/zip"
              onChange={(event) => void importArchive(event)}
            />
            <input
              className="hidden"
              ref={assetInput}
              type="file"
              multiple
              onChange={(event) => void importAssets(event)}
            />
            <button
              className={toolButton}
              onClick={() => importInput.current?.click()}
              aria-label={t("fileManager.workspace.import")}
              title={t("fileManager.workspace.import")}
              disabled={transferState !== null}
            >
              <UploadSimple size={12} />
            </button>
            <button
              className={toolButton}
              onClick={() => assetInput.current?.click()}
              aria-label={t("fileManager.workspace.uploadAssets")}
              title={t("fileManager.workspace.uploadAssets")}
              disabled={transferState !== null}
            >
              <Images size={12} />
            </button>
            <button
              className={toolButton}
              onClick={() => void exportArchive()}
              aria-label={t("fileManager.workspace.export")}
              title={t("fileManager.workspace.export")}
              disabled={transferState !== null}
            >
              <Export size={12} />
            </button>
            <button
              className={toolButton}
              onClick={() => void downloadActiveFile()}
              aria-label={t("fileManager.workspace.download")}
              title={t("fileManager.workspace.download")}
              disabled={transferState !== null}
            >
              <DownloadSimple size={12} />
            </button>
            <button
              className={toolButton}
              onClick={() => setDialog({ kind: "createFolder" })}
              aria-label={t("fileManager.createFolder")}
              title={t("fileManager.createFolder")}
              disabled={transferState !== null}
            >
              <FolderPlus size={12} />
            </button>
            <button
              className={toolButton}
              onClick={() => setDialog({ kind: "createFile" })}
              aria-label={t("newFile")}
              title={t("newFile")}
              disabled={transferState !== null}
            >
              <FilePlus size={12} />
            </button>
            <button
              className={`${toolButton} hover:border-danger/40 hover:bg-danger/10 hover:text-danger`}
              onClick={() => setIsResetDialogOpen(true)}
              aria-label={t("fileManager.workspace.reset")}
              title={t("fileManager.workspace.reset")}
              disabled={transferState !== null}
            >
              <ArrowCounterClockwise size={12} />
            </button>
          </span>
        </div>
        {(feedback || transferState) && (
          <p className="border-b border-line px-3 py-1.5 text-[10px] leading-4 text-dim" role="status">
            {transferState ? t(`fileManager.workspace.${transferState}`) : feedback}
          </p>
        )}
        <div
          className="min-h-0 flex-1 overflow-y-auto py-1"
          onContextMenu={(event) => {
            if (event.target instanceof Element && event.target.closest("[data-tree-row]")) return;
            event.preventDefault();
            showContextMenu(event.clientX, event.clientY, [
              { label: t("newFile"), icon: FilePlus, onSelect: () => setDialog({ kind: "createFile" }) },
              {
                label: t("fileManager.createFolder"),
                icon: FolderPlus,
                onSelect: () => setDialog({ kind: "createFolder" }),
              },
            ]);
          }}
          {...treeLongPress}
        >
          {renderLevel("", 0)}
        </div>
        <div className="flex shrink-0 items-center gap-1.5 border-t border-line px-3 py-2 font-mono text-[10px] uppercase tracking-[0.12em] text-faint">
          <CaretDown size={10} aria-hidden="true" />
          {t("outline")}
        </div>
        <footer className="flex shrink-0 justify-between border-t border-line px-3 py-2 font-mono text-[9px] text-faint">
          <span className="flex items-center gap-1.5">
            <GitBranch size={10} className="text-success" />
            {t("branch")}
          </span>
          <span>{t("errors", { count: 0 })}</span>
        </footer>
      </aside>
      {dialog && <FileDialog dialog={dialog} onClose={() => setDialog(null)} onAction={runAction} />}
      {isResetDialogOpen && <ResetDialog onClose={() => setIsResetDialogOpen(false)} onReset={resetWorkspace} />}
    </>
  );
}
