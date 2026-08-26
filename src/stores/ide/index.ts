import { create, type StateCreator } from 'zustand'
import { createDocumentSlice } from './documentSlice'
import { createGitSlice } from './gitSlice'
import { createUiSlice } from './uiSlice'
import { createWorkspaceSlice } from './workspaceSlice'
import type { IdeStore } from './types'

export type {
  AssetDraft,
  AssetActionResult,
  DocumentSlice,
  FileActionResult,
  GitSlice,
  IdeStore,
  UiSlice,
  WorkspaceLayout,
  WorkspaceSlice,
} from './types'

type FullCreator = StateCreator<IdeStore, [], [], IdeStore>

/** 组合四个领域 slice：文档、工作区注册表、界面偏好与 Git。 */
export const useIdeStore = create<IdeStore>()((set, get) => ({
  ...createDocumentSlice(set as Parameters<FullCreator>[0], get),
  ...createWorkspaceSlice(set as Parameters<FullCreator>[0], get),
  ...createUiSlice(set as Parameters<FullCreator>[0], get),
  ...createGitSlice(set as Parameters<FullCreator>[0], get),
}))
