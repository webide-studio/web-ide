import { create } from 'zustand'

/**
 * 会话级 GitHub 连接：repository 与细粒度 token 仅保存在内存中，
 * 不进入任何持久化层。GitHub Actions 面板与 AI Agent 工具共用同一份凭据。
 */
type GitHubStore = {
  repository: string
  token: string
  setRepository: (repository: string) => void
  setToken: (token: string) => void
}

export const useGitHubStore = create<GitHubStore>((set) => ({
  repository: '',
  token: '',
  setRepository: (repository) => set({ repository }),
  setToken: (token) => set({ token }),
}))
