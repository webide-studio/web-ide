import { create } from 'zustand'
import { fetchBffGitHubUser } from '../services/githubAuthClient'

const bffStorageKey = 'web-ide-github-bff'

function readBffBaseUrl() {
  try {
    return JSON.parse(localStorage.getItem(bffStorageKey) ?? '""') as string
  } catch {
    return ''
  }
}

/**
 * 会话级 GitHub 连接：repository 与细粒度 token 仅保存在内存中，
 * 不进入任何持久化层；BFF 服务地址是配置而非凭据，保存在 localStorage。
 * GitHub Actions 面板与 AI Agent 工具共用同一份凭据。
 */
type GitHubStore = {
  repository: string
  token: string
  bffBaseUrl: string
  /** BFF 会话探测中。 */
  bffChecking: boolean
  /** BFF 登录名；null 表示未通过 BFF 登录。 */
  bffLogin: string | null
  setRepository: (repository: string) => void
  setToken: (token: string) => void
  setBffBaseUrl: (url: string) => void
  checkBffSession: () => Promise<void>
}

export const useGitHubStore = create<GitHubStore>((set, get) => ({
  repository: '',
  token: '',
  bffBaseUrl: readBffBaseUrl(),
  bffChecking: false,
  bffLogin: null,
  setRepository: (repository) => set({ repository }),
  setToken: (token) => set({ token }),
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
