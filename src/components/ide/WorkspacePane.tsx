import { lazy, Suspense, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { ArrowBendDownRight, BracketsCurly, CaretDown, SidebarSimple, TerminalWindow } from "@phosphor-icons/react";
import { FileIcon } from "./FileIcon";
import { AssetViewer } from "./AssetViewer";
import type {
  EditorSettings,
  FileAnalysis,
  IdeStatus,
  StorageMode,
  WorkspaceFile,
  WorkspaceFolder,
} from "../../types/workspace";
import { isBinaryAsset } from "../../utils/workspaceAsset";

const CodeEditor = lazy(() => import("./CodeEditor").then((module) => ({ default: module.CodeEditor })));
const XtermTerminal = lazy(() =>
  import("../terminal/XtermTerminal").then((module) => ({ default: module.XtermTerminal })),
);

type WorkspacePaneProps = {
  files: WorkspaceFile[];
  folders: WorkspaceFolder[];
  activeFile: WorkspaceFile;
  analysis?: FileAnalysis;
  status: IdeStatus;
  storageMode: StorageMode;
  terminalOpen: boolean;
  terminalHeight: number;
  editorSettings: EditorSettings;
  onSelect: (id: string) => void;
  onChange: (content: string) => void;
  onPositionChange: (position: { line: number; column: number; selection: number }) => void;
  onSave: () => void;
  onUpsertFiles: (files: WorkspaceFile[]) => void;
  onDeleteFiles: (ids: string[]) => void;
  onUpsertFolders: (folders: WorkspaceFolder[]) => void;
  onDeleteFolders: (ids: string[]) => void;
  onToggleTerminal: () => void;
  onTerminalHeightChange: (height: number) => void;
  onOpenPreview: () => void;
  onSetEditorFontSize: (fontSize: number) => void;
  onToggleEditorLineWrap: () => void;
  onFormat: () => Promise<"formatted" | "unsupported" | "failed">;
};

const toolButton = "ui-control px-1 py-0.5 text-dim disabled:opacity-40";
const panelTextClass = "text-faint";

export function WorkspacePane({
  files,
  folders,
  activeFile,
  analysis,
  status,
  storageMode,
  terminalOpen,
  terminalHeight,
  editorSettings,
  onSelect,
  onChange,
  onPositionChange,
  onSave,
  onUpsertFiles,
  onDeleteFiles,
  onUpsertFolders,
  onDeleteFolders,
  onToggleTerminal,
  onTerminalHeightChange,
  onOpenPreview,
  onSetEditorFontSize,
  onToggleEditorLineWrap,
  onFormat,
}: WorkspacePaneProps) {
  const { t } = useTranslation();
  const isAsset = isBinaryAsset(activeFile);
  const [formatFeedback, setFormatFeedback] = useState<string | null>(null);
  const tabs = [activeFile, ...files.filter((file) => file.id !== activeFile.id)].slice(0, 3);
  const startTerminalResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary) return;
    event.preventDefault();
    const { currentTarget: handle, pointerId } = event;
    handle.setPointerCapture(pointerId);
    const onMove = (move: PointerEvent) => {
      if (move.pointerId === pointerId) onTerminalHeightChange(window.innerHeight - move.clientY - 24);
    };
    const onUp = (end: PointerEvent) => {
      if (end.pointerId !== pointerId) return;
      if (handle.hasPointerCapture(pointerId)) {
        handle.releasePointerCapture(pointerId);
      }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };
  const formatDocument = async () => {
    const result = await onFormat();
    setFormatFeedback(
      t(
        `editor.${result === "formatted" ? "formatted" : result === "unsupported" ? "formatUnsupported" : "formatFailed"}`,
      ),
    );
  };
  return (
    <main className="workspace-pane row-start-2 grid min-h-0 min-w-0 grid-rows-[40px_28px_minmax(0,1fr)_auto] bg-deep">
      <div className="flex min-w-0 border-b border-line bg-canvas/60">
        <div className="flex min-w-0 overflow-auto [scrollbar-width:none]">
          {tabs.map((file) => (
            <button
              key={file.id}
              className={`flex h-10 min-w-[135px] items-center gap-1.5 px-3 text-left text-[11px] transition-colors duration-150 ${activeFile.id === file.id ? "relative bg-panel text-ink after:absolute after:inset-x-0 after:top-0 after:h-[2px] after:bg-accent" : "text-faint hover:bg-raised/50 hover:text-dim"}`}
              onClick={() => onSelect(file.id)}
            >
              <FileIcon type={file.type} />
              {file.name}
            </button>
          ))}
        </div>
        <button
          className="ui-control m-1 ml-auto min-w-[34px] text-dim hover:text-ink"
          onClick={onOpenPreview}
          aria-label={t("aria.openPreview")}
        >
          <SidebarSimple size={14} />
        </button>
      </div>
      <div className="flex items-center gap-1.5 border-b border-line bg-panel/70 px-4 font-mono text-[9px] text-faint backdrop-blur-sm">
        {activeFile.path.split("/").slice(0, -1).join("/") || "."}{" "}
        <i className="font-normal not-italic text-faint/70">/</i>{" "}
        <strong className="font-normal text-dim">{activeFile.name}</strong>
        <span className="flex-1" />{" "}
        <span className="max-[760px]:hidden">
          {isAsset
            ? t("asset.binaryAsset")
            : analysis?.isLarge
              ? t("metadata.largeFile", { count: analysis.lines })
              : t("metadata.encoding")}{" "}
          {!isAsset && " LF"}
        </span>
        {formatFeedback && (
          <span className="max-[900px]:hidden text-success" role="status">
            {formatFeedback}
          </span>
        )}
        <span className="flex items-center gap-0.5">
          {!isAsset && (
            <>
              <button
                className={toolButton}
                onClick={() => onSetEditorFontSize(editorSettings.fontSize - 1)}
                aria-label={t("editor.decreaseFont")}
                title={t("editor.decreaseFont")}
                disabled={editorSettings.fontSize <= 11}
              >
                A−
              </button>
              <button
                className={toolButton}
                onClick={() => onSetEditorFontSize(editorSettings.fontSize + 1)}
                aria-label={t("editor.increaseFont")}
                title={t("editor.increaseFont")}
                disabled={editorSettings.fontSize >= 18}
              >
                A+
              </button>
              <button
                className={`ui-control px-1 py-0.5 ${editorSettings.lineWrap ? "text-accent" : "text-dim"}`}
                onClick={onToggleEditorLineWrap}
                aria-label={t("editor.lineWrap")}
                title={t(editorSettings.lineWrap ? "editor.lineWrapOn" : "editor.lineWrapOff")}
              >
                <ArrowBendDownRight size={11} weight="bold" />
              </button>
              <button
                className={`${toolButton} [&_svg]:block`}
                onClick={() => void formatDocument()}
                aria-label={t("editor.format")}
                title={t("editor.format")}
                disabled={analysis?.isLarge}
              >
                <BracketsCurly size={11} />
              </button>
            </>
          )}
          <button
            className="ui-control ml-1 border-accent/25 px-1.5 py-0.5 font-semibold text-accent hover:border-accent/50 hover:bg-accent/10"
            onClick={onSave}
            title={t("editor.saveShortcut")}
          >
            {t("save")}
          </button>
        </span>
      </div>
      <section className="min-h-0 min-w-0 overflow-hidden">
        {isAsset ? (
          <AssetViewer file={activeFile} />
        ) : (
          <Suspense
            fallback={
              <div className={`grid h-full place-items-center bg-canvas ${panelTextClass}`}>{t("loadingEditor")}</div>
            }
          >
            <CodeEditor
              key={activeFile.id}
              value={activeFile.content}
              filePath={activeFile.path}
              isLargeFile={analysis?.isLarge ?? false}
              fontSize={editorSettings.fontSize}
              lineWrap={editorSettings.lineWrap}
              tabSize={editorSettings.tabSize}
              insertSpaces={editorSettings.insertSpaces}
              vimMode={editorSettings.vimMode}
              minimap={editorSettings.minimap}
              onChange={onChange}
              onPositionChange={onPositionChange}
              onSave={onSave}
              onFormat={() => void formatDocument()}
            />
          </Suspense>
        )}
      </section>
      <section
        className={`terminal-shell relative border-t border-line bg-canvas-deep transition-[height] duration-200 ${terminalOpen ? "h-[var(--terminal-height)]" : "h-[33px]"}`}
        style={{ "--terminal-height": `${terminalHeight}px` } as CSSProperties}
      >
        {terminalOpen && (
          <div
            className="touch-resize-handle touch-resize-handle-horizontal absolute -top-1 left-0 z-10 hidden h-2 w-full cursor-row-resize after:absolute after:left-1/2 after:top-1/2 after:h-px after:w-10 after:-translate-x-1/2 after:bg-transparent hover:after:bg-accent min-[761px]:block"
            onPointerDown={startTerminalResize}
            role="separator"
            aria-label={t("workspaceLayout.resizeTerminal")}
            aria-orientation="horizontal"
          />
        )}
        <button
          className="touch-target flex h-[33px] w-full items-center justify-between px-[13px] font-mono text-[10px] text-dim transition-colors hover:bg-raised/50"
          onClick={onToggleTerminal}
          aria-expanded={terminalOpen}
        >
          <span className="flex items-center gap-2">
            <b className="size-1.5 rounded-full bg-success " aria-hidden="true" />
            <TerminalWindow size={12} className="text-faint" aria-hidden="true" />
            {t("terminal")}
          </span>
          <CaretDown
            size={11}
            className={`transition-transform duration-300 ${terminalOpen ? "" : "rotate-180"}`}
            aria-hidden="true"
          />
        </button>
        {terminalOpen && (
          <Suspense
            fallback={
              <div className={`px-[15px] pb-3 pt-0.5 font-mono text-[10px] ${panelTextClass}`}>
                {t("startingTerminal")}
              </div>
            }
          >
            <XtermTerminal
              files={files}
              folders={folders}
              status={status}
              storageMode={storageMode}
              onOpenFile={onSelect}
              onUpsertFiles={onUpsertFiles}
              onDeleteFiles={onDeleteFiles}
              onUpsertFolders={onUpsertFolders}
              onDeleteFolders={onDeleteFolders}
            />
          </Suspense>
        )}
      </section>
    </main>
  );
}
