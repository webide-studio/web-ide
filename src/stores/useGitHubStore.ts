import { create } from 'zustand'
import { configuredBffBaseUrl, fetchBffGitHubUser } from '../services/githubAuthClient'

const bffStorageKey = 'web-ide-github-bff'

function readBffBaseUrl() {
  try {
    return JSON.parse(localStorage.getItem(bffStorageKey) ?? '""') as string
  } catch {
    return ''
  }
}

/**
 * GitHub OAuth 会话由 BFF 的 HttpOnly Cookie 保存；前端只保留当前
 * 仓库和可选的 BFF 部署地址，二者都不是 GitHub 凭据。
 */
type GitHubStore = {
  repository: string
  bffBaseUrl: string
  /** BFF 会话探测中。 */
  bffChecking: boolean
  /** BFF 登录名；null 表示未通过 BFF 登录。 */
  bffLogin: string | null
  setRepository: (repository: string) => void
  setBffBaseUrl: (url: string) => void
  checkBffSession: () => Promise<void>
}

export const useGitHubStore = create<GitHubStore>((set, get) => ({
  repository: '',
  bffBaseUrl: readBffBaseUrl() || configuredBffBaseUrl(),
  bffChecking: false,
  bffLogin: null,
  setRepository: (repository) => set({ repository }),
  setBffBaseUrl: (url) => {
    const bffBaseUrl = url.trim()
    try {
      localStorage.setItem(bffStorageKey, JSON.stringify(bffBaseUrl))
    } catch {
      /* persistence is optional */
    }
    set({ bffBaseUrl, bffLogin: null })
    if (bffBaseUrl) void get().checkBffSession()
  },
  checkBffSession: async () => {
    const { bffBaseUrl } = get()
    if (!bffBaseUrl.trim()) {
      set({ bffLogin: null })
      return
    }
    set({ bffChecking: true })
    const bffLogin = await fetchBffGitHubUser(bffBaseUrl)
    set({ bffLogin, bffChecking: false })
  },
}))
