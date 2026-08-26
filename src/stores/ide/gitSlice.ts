import { browserGitClient } from '../../services/browserGitClient'
import type { StateCreator } from 'zustand'
import type { GitWorkspaceState } from '../../types/git'
import type { GitSlice, IdeStore } from './types'

const initialGitState: GitWorkspaceState = {
  initialized: false,
  branch: 'main',
  branches: [],
  changes: [],
  commits: [],
}

export function createGitSlice(
  set: Parameters<StateCreator<IdeStore, [], [], GitSlice>>[0],
  get: () => IdeStore,
): GitSlice {
  // Every operation is scoped to the active workspace so repositories stay
  // isolated per workspace.
  const scope = () => get().activeWorkspaceId
  return {
    gitState: initialGitState,
    refreshGit: async () => set({ gitState: await browserGitClient.getState(scope(), get().files) }),
    initializeGit: async () => set({ gitState: await browserGitClient.initialize(scope(), get().files) }),
    stageGitChanges: async (paths) => set({ gitState: await browserGitClient.stage(scope(), get().files, paths) }),
    unstageGitChanges: async (paths) => set({ gitState: await browserGitClient.unstage(scope(), get().files, paths) }),
    commitGitChanges: async (message, author) =>
      set({ gitState: await browserGitClient.commit(scope(), get().files, message, author) }),
    createGitBranch: async (branch) =>
      set({ gitState: await browserGitClient.createBranch(scope(), get().files, branch) }),
    checkoutGitBranch: async (branch) => {
      const result = await browserGitClient.checkout(scope(), get().files, branch)
      await get().replaceWorkspace(result.snapshot)
      set({ gitState: result.state })
    },
  }
}
