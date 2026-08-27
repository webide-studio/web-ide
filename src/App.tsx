import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useTranslation } from "react-i18next";
import { ClipboardText, Command as CommandIcon, Copy, GearSix, Scissors, SquaresFour } from "@phosphor-icons/react";
import { ActivityRail, Topbar } from "./components/ide/IdeChrome";
import { Explorer } from "./components/ide/Explorer";
import { WorkspacePane } from "./components/ide/WorkspacePane";
import { ContextMenuHost } from "./components/ui/ContextMenuHost";
import { showContextMenu } from "./components/ui/contextMenu";
import { PwaUpdatePrompt } from "./components/pwa/PwaUpdatePrompt";
import { PwaInstallPrompt } from "./components/pwa/PwaInstallPrompt";
import { PwaDownloadGate } from "./components/pwa/PwaDownloadGate";
import { shouldShowGate } from "./utils/precacheGate";
import { useIdeStore } from "./stores/ide";
import { useSettingsStore } from "./stores/useSettingsStore";
import type { SettingsSection } from "./types/settings";
import { assetFromBrowserFile } from "./utils/workspaceAsset";
import { loadAppMode, saveAppMode, type AppMode } from "./utils/appMode";

const PreviewPanel = lazy(() =>
  import("./components/ide/PreviewPanel").then((module) => ({ default: module.PreviewPanel })),
);
const CommandPalette = lazy(() =>
  import("./components/ide/CommandPalette").then((module) => ({ default: module.CommandPalette })),
);
const GitPanel = lazy(() => import("./components/ide/GitPanel").then((module) => ({ default: module.GitPanel })));
const AiPanel = lazy(() => import("./components/ide/AiPanel").then((module) => ({ default: module.AiPanel })));
const SoloMode = lazy(() => import("./components/solo/SoloMode").then((module) => ({ default: module.SoloMode })));
const SettingsDialog = lazy(() =>
  import("./components/settings/SettingsDialog").then((module) => ({ default: module.SettingsDialog })),
);

const panelFallback = "grid place-items-center bg-panel font-mono text-[11px] text-faint";

export default function App() {
  const { t } = useTranslation();
  const [cursor, setCursor] = useState({ line: 1, column: 1, selection: 0 });
  const [isAiOpen, setAiOpen] = useState(false);
  const [isSettingsOpen, setSettingsOpen] = useState(false);
  const [appMode, setAppMode] = useState<AppMode>(loadAppMode);
  const [modeTransition, setModeTransition] = useState<"idle" | "leaving" | "entering">("idle");
  const [isFileDragging, setFileDragging] = useState(false);
  const [assetsReady, setAssetsReady] = useState(!shouldShowGate());
  const modeTransitionTimer = useRef<number | undefined>(undefined);
  const {
    files,
    folders,
    activeId,
    isPaletteOpen,
    isExplorerOpen,
    isPreviewOpen,
    isGitOpen,
    isTerminalOpen,
    previewVersion,
    status,
    query,
    storageMode,
    isHydrating,
    fileAnalyses,
    layout,
    editorSettings,
    hydrateWorkspace,
    selectFile,
    updateActiveFile,
    upsertFiles,
    deleteFiles,
    openPalette,
    closePalette,
    setQuery,
    openExplorer,
    closeExplorer,
    openPreview,
    closePreview,
    closePanels,
    openGit,
    toggleTerminal,
    runProject,
    createFile,
    addAssets,
    renameFile,
    createFolder,
    renameFolder,
    deleteFolder,
    saveActiveFile,
    upsertFolders,
    deleteFolders,
    replaceWorkspace,
    resetWorkspace,
    setExplorerWidth,
    setPreviewWidth,
    setTerminalHeight,
    resetLayout,
    setEditorFontSize,
    toggleEditorLineWrap,
  } = useIdeStore();

  useEffect(() => {
    void hydrateWorkspace();
  }, [hydrateWorkspace]);

  useEffect(
    () => () => {
      if (modeTransitionTimer.current !== undefined) window.clearTimeout(modeTransitionTimer.current);
    },
    [],
  );

  const openSettings = (section?: SettingsSection) => {
    if (section) useSettingsStore.getState().setSection(section);
    setSettingsOpen(true);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || (!event.metaKey && !event.ctrlKey)) return;
      if (isSettingsOpen) return;
      if (event.key.toLowerCase() === "p" || event.key.toLowerCase() === "k") {
        event.preventDefault();
        openPalette();
      }
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveActiveFile();
      }
      if (event.key === ",") {
        event.preventDefault();
        setSettingsOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSettingsOpen, openPalette, saveActiveFile]);

  // Closing a tab with pending edits would silently drop them.
  useEffect(() => {
    if (status !== "unsaved" && status !== "saving") return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [status]);

  // Dropping files anywhere feeds the workspace: zips replace it wholesale,
  // anything else lands as assets. The overlay keeps the browser from
  // navigating away mid-drag.
  useEffect(() => {
    const hasFiles = (event: DragEvent) => [...(event.dataTransfer?.types ?? [])].includes("Files");
    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setFileDragging(true);
    };
    const onDragLeave = (event: DragEvent) => {
      if (event.relatedTarget !== null) return;
      setFileDragging(false);
    };
    const onDrop = async (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setFileDragging(false);
      const dropped = [...(event.dataTransfer?.files ?? [])];
      const archive = dropped.find((file) => file.name.endsWith(".zip"));
      try {
        if (archive) {
          const { importWorkspaceArchive } = await import("./utils/workspaceArchive");
          await replaceWorkspace(await importWorkspaceArchive(archive));
        } else {
          await addAssets(await Promise.all(dropped.map(assetFromBrowserFile)));
        }
      } catch {
        /* invalid archives and unreadable files are ignored */
      }
    };
    const onDropEvent = (event: DragEvent) => {
      void onDrop(event);
    };
    window.addEventListener("dragenter", onDragOver);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDropEvent);
    return () => {
      window.removeEventListener("dragenter", onDragOver);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDropEvent);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fallback context menu for surfaces without one of their own: editable
  // fields get clipboard actions, bare chrome gets app-level entries. Every
  // other surface stops propagation before this runs. The browser default
  // menu never appears inside the app.
  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      const target = event.target as HTMLElement;
      const editable = target.closest<HTMLInputElement | HTMLTextAreaElement>(
        'input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea',
      );
      if (editable && !editable.disabled && !editable.readOnly) {
        const hasSelection = editable.selectionStart !== editable.selectionEnd;
        showContextMenu(event.clientX, event.clientY, [
          {
            label: t("context.cut"),
            icon: Scissors,
            shortcut: "Ctrl+X",
            disabled: !hasSelection,
            onSelect: () => document.execCommand("cut"),
          },
          {
            label: t("context.copy"),
            icon: Copy,
            shortcut: "Ctrl+C",
            disabled: !hasSelection,
            onSelect: () => document.execCommand("copy"),
          },
          {
            label: t("context.paste"),
            icon: ClipboardText,
            shortcut: "Ctrl+V",
            onSelect: () => {
              navigator.clipboard
                .readText()
                .then((text) => text && document.execCommand("insertText", false, text))
                .catch(() => {});
            },
          },
          { kind: "separator" },
          { label: t("context.selectAll"), icon: SquaresFour, onSelect: () => editable.select() },
        ]);
        return;
      }
      showContextMenu(event.clientX, event.clientY, [
        ...(appMode === "ide"
          ? [{ label: t("context.commandPalette"), icon: CommandIcon, shortcut: "Ctrl+K", onSelect: openPalette }]
          : []),
        { label: t("context.settings"), icon: GearSix, shortcut: "Ctrl+,", onSelect: () => openSettings() },
      ]);
    };
    window.addEventListener("contextmenu", onContextMenu);
    return () => window.removeEventListener("contextmenu", onContextMenu);
  }, [appMode, openPalette, t]);

  const switchMode = (mode: AppMode) => {
    if (mode === appMode || modeTransition !== "idle") return;
    setModeTransition("leaving");
    modeTransitionTimer.current = window.setTimeout(() => {
      setAppMode(mode);
      saveAppMode(mode);
      if (mode === "solo") setAiOpen(false);
      setModeTransition("entering");
      modeTransitionTimer.current = window.setTimeout(() => setModeTransition("idle"), 280);
    }, 130);
  };

  // Register the worker before showing the first-run gate. The registration hook
  // lives in PwaUpdatePrompt, so it must stay mounted while the gate observes the
  // Workbox precache; otherwise the gate can wait forever for a registration.
  if (!assetsReady)
    return (
      <>
        <PwaUpdatePrompt />
        <PwaDownloadGate onComplete={() => setAssetsReady(true)} />
      </>
    );

  if (appMode === "solo")
    return (
      <>
        <Suspense fallback={<div className={`min-h-dvh ${panelFallback}`}>{t("solo.loading")}</div>}>
          <SoloMode
            modeTransition={modeTransition}
            onSwitchToIde={() => switchMode("ide")}
            onOpenSettings={() => openSettings("ai")}
          />
        </Suspense>
        {isAiOpen && (
          <Suspense
            fallback={
              <div
                className={`fixed inset-y-0 right-0 z-30 w-[min(390px,100vw)] border-l border-line ${panelFallback}`}
              >
                {t("ai.loading")}
              </div>
            }
          >
            <AiPanel onClose={() => setAiOpen(false)} />
          </Suspense>
        )}
        {isSettingsOpen && (
          <Suspense fallback={null}>
            <SettingsDialog onClose={() => setSettingsOpen(false)} />
          </Suspense>
        )}
        <ContextMenuHost />
        <PwaUpdatePrompt />
        <PwaInstallPrompt />
      </>
    );

  const activeFile = files.find((file) => file.id === activeId) ?? files[0];
  const formatActiveFile = async (): Promise<"formatted" | "unsupported" | "failed"> => {
    if (fileAnalyses[activeFile.id]?.isLarge) return "unsupported";
    const { formatWorkspaceFile } = await import("./utils/formatWorkspaceFile");
    const result = await formatWorkspaceFile(activeFile.path, activeFile.content);
    if (!result.ok) return result.reason;
    if (result.content !== activeFile.content) updateActiveFile(result.content);
    return "formatted";
  };
  const searchResults = files.filter((file) => file.name.toLowerCase().includes(query.toLowerCase()));
  const startResize = (event: ReactPointerEvent<HTMLDivElement>, side: "explorer" | "preview") => {
    if (!event.isPrimary) return;
    event.preventDefault();
    const { currentTarget: handle, pointerId } = event;
    handle.setPointerCapture(pointerId);
    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return;
      if (side === "explorer") {
        setExplorerWidth(move.clientX - 52);
      } else {
        setPreviewWidth(window.innerWidth - move.clientX);
      }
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
  const layoutStyle = {
    "--explorer-width": `${layout.explorerWidth}px`,
    "--preview-width": isPreviewOpen ? `${layout.previewWidth}px` : "0px",
  } as CSSProperties;
  const resizeHandle =
    "touch-resize-handle absolute bottom-6 top-[54px] z-20 hidden w-1 -translate-x-1/2 cursor-col-resize bg-transparent after:absolute after:inset-y-0 after:left-1/2 after:w-px after:-translate-x-1/2 after:bg-transparent hover:after:bg-accent min-[1081px]:block";

  return (
    <div
      className={`app-shell app-mode-stage is-${modeTransition} relative grid h-dvh min-h-0 grid-cols-[52px_var(--explorer-width)_minmax(360px,1fr)_var(--preview-width)] grid-rows-[54px_minmax(0,1fr)_24px] overflow-hidden max-[1080px]:grid-cols-[52px_220px_minmax(0,1fr)] max-[760px]:grid-cols-1 max-[760px]:grid-rows-[52px_minmax(0,1fr)_24px]`}
      style={layoutStyle}
    >
      <Topbar
        onOpenExplorer={openExplorer}
        onOpenPalette={openPalette}
        onOpenSettings={openSettings}
        onRun={runProject}
        onSwitchToSolo={() => switchMode("solo")}
      />
      <ActivityRail
        onOpenPalette={openPalette}
        onOpenExplorer={openExplorer}
        onOpenGit={openGit}
        onOpenAi={() => setAiOpen(true)}
        onOpenSettings={openSettings}
      />
      <Explorer
        files={files}
        folders={folders}
        activeId={activeId}
        isOpen={isExplorerOpen}
        status={status}
        onClose={closeExplorer}
        onSelect={selectFile}
        onCreateFile={createFile}
        onRenameFile={renameFile}
        onDeleteFiles={deleteFiles}
        onCreateFolder={createFolder}
        onRenameFolder={renameFolder}
        onDeleteFolder={deleteFolder}
        onReplaceWorkspace={replaceWorkspace}
        onResetWorkspace={resetWorkspace}
        onAddAssets={addAssets}
      />
      <WorkspacePane
        files={files}
        folders={folders}
        activeFile={activeFile}
        analysis={fileAnalyses[activeId]}
        status={status}
        storageMode={storageMode}
        terminalOpen={isTerminalOpen}
        terminalHeight={layout.terminalHeight}
        editorSettings={editorSettings}
        onSelect={selectFile}
        onChange={updateActiveFile}
        onPositionChange={setCursor}
        onSave={() => void saveActiveFile()}
        onUpsertFiles={upsertFiles}
        onDeleteFiles={deleteFiles}
        onUpsertFolders={upsertFolders}
        onDeleteFolders={deleteFolders}
        onToggleTerminal={toggleTerminal}
        onTerminalHeightChange={setTerminalHeight}
        onOpenPreview={openPreview}
        onSetEditorFontSize={setEditorFontSize}
        onToggleEditorLineWrap={toggleEditorLineWrap}
        onFormat={formatActiveFile}
      />
      {isPreviewOpen && (
        <Suspense
          fallback={
            <div
              className={`fixed bottom-6 right-0 top-[54px] z-10 w-[min(390px,100vw)] border-l border-line max-[760px]:top-[52px] ${panelFallback}`}
            >
              {t("loadingPreview")}
            </div>
          }
        >
          <PreviewPanel isOpen files={files} version={previewVersion} onClose={closePreview} onRun={runProject} />
        </Suspense>
      )}
      {isGitOpen && (
        <Suspense
          fallback={
            <div
              className={`fixed bottom-6 left-[52px] top-[54px] z-20 w-[min(340px,calc(100vw_-_52px))] border-r border-line max-[760px]:left-0 max-[760px]:top-[52px] max-[760px]:w-[min(340px,100vw)] ${panelFallback}`}
            >
              {t("git.loading")}
            </div>
          }
        >
          <GitPanel />
        </Suspense>
      )}
      {isAiOpen && (
        <Suspense
          fallback={
            <div
              className={`fixed bottom-6 right-0 top-[54px] z-20 w-[min(390px,100vw)] border-l border-line max-[760px]:top-[52px] ${panelFallback}`}
            >
              {t("ai.loading")}
            </div>
          }
        >
          <AiPanel onClose={() => setAiOpen(false)} />
        </Suspense>
      )}
      <div
        className={resizeHandle}
        style={{ left: `${52 + layout.explorerWidth}px` }}
        onPointerDown={(event) => startResize(event, "explorer")}
        onDoubleClick={resetLayout}
        role="separator"
        aria-label={t("workspaceLayout.resizeExplorer")}
        aria-orientation="vertical"
      />
      {isPreviewOpen && (
        <div
          className={resizeHandle}
          style={{ right: `${layout.previewWidth}px` }}
          onPointerDown={(event) => startResize(event, "preview")}
          onDoubleClick={resetLayout}
          role="separator"
          aria-label={t("workspaceLayout.resizePreview")}
          aria-orientation="vertical"
        />
      )}
      <div className="status-bar col-span-full row-start-3 z-20 flex items-center justify-between border-t border-line bg-canvas-deep px-2.5 font-mono text-[9px] text-dim">
        <span className="flex items-center gap-1.5">
          <b
            className={`inline-block size-[5px] animate-[soft-pulse_1.8s_ease-in-out_infinite] rounded-full ${status === "unsaved" ? "bg-warn" : "bg-accent"}`}
          />
          {isHydrating ? t("loadingWorkspace") : `${t(`storage.${storageMode}`)} · ${t(`status.${status}`)}`}
        </span>
        <span className="max-[760px]:hidden">
          {t("editor.position", { line: cursor.line, column: cursor.column })}
          {cursor.selection ? ` · ${t("editor.selection", { count: cursor.selection })}` : ""} &nbsp; · &nbsp;{" "}
          {t("editor.spaces")} &nbsp; · &nbsp; {t("editor.encoding")}
        </span>
      </div>
      {(isExplorerOpen || isPreviewOpen) && (
        <button
          className="fixed inset-x-0 bottom-6 top-[54px] z-[9] hidden bg-deep/60 backdrop-blur-[2px] max-[1080px]:block max-[760px]:top-[52px]"
          onClick={closePanels}
          aria-label={t("aria.closePanels")}
        />
      )}
      {isPaletteOpen && (
        <Suspense
          fallback={
            <div className="ui-dialog fixed left-1/2 top-[13vh] z-20 w-[min(590px,calc(100vw_-_32px))] -translate-x-1/2 p-[22px] font-mono text-[11px] text-dim">
              {t("loadingCommands")}
            </div>
          }
        >
          <CommandPalette
            query={query}
            files={searchResults}
            onQueryChange={setQuery}
            onClose={closePalette}
            onSelectFile={selectFile}
            onRun={runProject}
          />
        </Suspense>
      )}
      {isFileDragging && (
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-[color:var(--ui-canvas-deep)]/70 backdrop-blur-[2px]">
          <p className="rounded-lg border-2 border-dashed border-accent bg-panel/80 px-8 py-6 font-mono text-xs text-accent-bright">
            {t("dropImport")}
          </p>
        </div>
      )}
      {isSettingsOpen && (
        <Suspense fallback={null}>
          <SettingsDialog onClose={() => setSettingsOpen(false)} />
        </Suspense>
      )}
      <ContextMenuHost />
      <PwaUpdatePrompt />
      <PwaInstallPrompt />
    </div>
  );
}
