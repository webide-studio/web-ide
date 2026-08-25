import type { StateCreator } from 'zustand'
import { clamp, defaultLayout, readEditorSettings, readLayout, writeEditorSettings, writeLayout } from './persistence'
import type { IdeStore, UiSlice } from './types'

export function createUiSlice(set: Parameters<StateCreator<IdeStore, [], [], UiSlice>>[0]): UiSlice {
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
    openExplorer: () => set({ isExplorerOpen: true }),
    closeExplorer: () => set({ isExplorerOpen: false }),
    openPreview: () => set({ isPreviewOpen: true }),
    closePreview: () => set({ isPreviewOpen: false }),
    openGit: () => set({ isGitOpen: true, isExplorerOpen: false }),
    closeGit: () => set({ isGitOpen: false }),
    closePanels: () => set({ isExplorerOpen: false, isPreviewOpen: false }),
    toggleTerminal: () => set((state) => ({ isTerminalOpen: !state.isTerminalOpen })),
    runProject: () =>
      set((state) => ({ status: 'preview', isPreviewOpen: true, previewVersion: state.previewVersion + 1 })),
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
  }
}
