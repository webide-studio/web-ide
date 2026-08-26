import type { StateCreator } from 'zustand'
import {
  clamp,
  defaultLayout,
  readEditorSettings,
  readLayout,
  updateSession,
  writeEditorSettings,
  writeLayout,
} from './persistence'
import type { IdeStore, UiSlice } from './types'

export function createUiSlice(
  set: Parameters<StateCreator<IdeStore, [], [], UiSlice>>[0],
  get: () => IdeStore,
): UiSlice {
  // Panel visibility is part of the per-workspace editor session.
  const persistPanels = () => {
    const state = get()
    updateSession(state.activeWorkspaceId, {
      explorerOpen: state.isExplorerOpen,
      previewOpen: state.isPreviewOpen,
      gitOpen: state.isGitOpen,
      terminalOpen: state.isTerminalOpen,
    })
  }
  return {
    isPaletteOpen: false,
    isExplorerOpen: false,
    isPreviewOpen: false,
    isGitOpen: false,
    previewVersion: 0,
    isTerminalOpen: true,
    query: '',
    layout: readLayout(),
    editorSettings: readEditorSettings(),
    openPalette: () => set({ isPaletteOpen: true }),
    closePalette: () => set({ isPaletteOpen: false }),
    setQuery: (query) => set({ query }),
    openExplorer: () => {
      set({ isExplorerOpen: true })
      persistPanels()
    },
    closeExplorer: () => {
      set({ isExplorerOpen: false })
      persistPanels()
    },
    openPreview: () => {
      set({ isPreviewOpen: true })
      persistPanels()
    },
    closePreview: () => {
      set({ isPreviewOpen: false })
      persistPanels()
    },
    openGit: () => {
      set({ isGitOpen: true, isExplorerOpen: false })
      persistPanels()
    },
    closeGit: () => {
      set({ isGitOpen: false })
      persistPanels()
    },
    closePanels: () => {
      set({ isExplorerOpen: false, isPreviewOpen: false })
      persistPanels()
    },
    toggleTerminal: () => {
      set((state) => ({ isTerminalOpen: !state.isTerminalOpen }))
      persistPanels()
    },
    runProject: () => {
      set((state) => ({ status: 'preview', isPreviewOpen: true, previewVersion: state.previewVersion + 1 }))
      persistPanels()
    },
    setExplorerWidth: (width) =>
      set((state) => {
        const layout = { ...state.layout, explorerWidth: clamp(width, 190, 420) }
        writeLayout(layout)
        return { layout }
      }),
    setPreviewWidth: (width) =>
      set((state) => {
        const layout = { ...state.layout, previewWidth: clamp(width, 280, 520) }
        writeLayout(layout)
        return { layout }
      }),
    setTerminalHeight: (height) =>
      set((state) => {
        const layout = { ...state.layout, terminalHeight: clamp(height, 124, 480) }
        writeLayout(layout)
        return { layout }
      }),
    resetLayout: () => {
      writeLayout(defaultLayout)
      set({ layout: defaultLayout })
    },
    setEditorFontSize: (fontSize) =>
      set((state) => {
        const editorSettings = { ...state.editorSettings, fontSize: clamp(fontSize, 11, 18) }
        writeEditorSettings(editorSettings)
        return { editorSettings }
      }),
    toggleEditorLineWrap: () =>
      set((state) => {
        const editorSettings = { ...state.editorSettings, lineWrap: !state.editorSettings.lineWrap }
        writeEditorSettings(editorSettings)
        return { editorSettings }
      }),
    patchEditorSettings: (patch) =>
      set((state) => {
        const merged = { ...state.editorSettings, ...patch }
        const editorSettings = {
          fontSize: clamp(merged.fontSize, 11, 18),
          lineWrap: Boolean(merged.lineWrap),
          tabSize: merged.tabSize === 4 || merged.tabSize === 8 ? merged.tabSize : 2,
          insertSpaces: merged.insertSpaces !== false,
          formatOnSave: Boolean(merged.formatOnSave),
          vimMode: Boolean(merged.vimMode),
          minimap: merged.minimap !== false,
        }
        writeEditorSettings(editorSettings)
        return { editorSettings }
      }),
  }
}
