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
  return {
    gitState: initialGitState,
    refreshGit: async () => set({ gitState: await browserGitClient.getState(get().files) }),
    initializeGit: async () => set({ gitState: await browserGitClient.initialize(get().files) }),
    stageGitChanges: async (paths) => set({ gitState: await browserGitClient.stage(get().files, paths) }),
    unstageGitChanges: async (paths) => set({ gitState: await browserGitClient.unstage(get().files, paths) }),
    commitGitChanges: async (message, author) =>
      set({ gitState: await browserGitClient.commit(get().files, message, author) }),
    createGitBranch: async (branch) => set({ gitState: await browserGitClient.createBranch(get().files, branch) }),
    checkoutGitBranch: async (branch) => {
      const result = await browserGitClient.checkout(get().files, branch)
      await get().replaceWorkspace(result.snapshot)
      set({ gitState: result.state })
    },
  }
}
