/**
 * 浏览器侧 GitHub OAuth（经 BFF）：登录/退出跳转地址与登录态探测。
 * 会话凭据是 BFF 下发的 HttpOnly Cookie，前端只保存 BFF 地址本身。
 */

export function trimBffBase(bffBaseUrl: string) {
  return bffBaseUrl.trim().replace(/\/+$/, '')
}

/** Deployment-only override for an OAuth BFF hosted on another origin. */
export function configuredBffBaseUrl() {
  return import.meta.env.VITE_GITHUB_BFF_URL?.trim() ?? ''
}

export type GitHubAuthPath = 'auth/github/start' | 'auth/logout'

export function githubAuthUrl(bffBaseUrl: string, path: GitHubAuthPath) {
  return `${trimBffBase(bffBaseUrl)}/${path}`
}

/**
 * OAuth normally lives behind the same origin as the app.  Deployments with a
 * separate BFF can still provide its base URL at build time or from an earlier
 * session, but the person signing in never has to discover or type it.
 */
export function githubAuthStartUrl(bffBaseUrl: string, appOrigin: string) {
  return githubAuthUrl(bffBaseUrl.trim() || appOrigin, 'auth/github/start')
}

/** BFF 反代根：拼接 /repos/... 等白名单路径。 */
export function githubProxyBase(bffBaseUrl: string) {
  return `${trimBffBase(bffBaseUrl)}/api/github`
}

/** 探测 BFF 会话；返回 GitHub 登录名，未登录或不可达返回 null。 */
export async function fetchBffGitHubUser(bffBaseUrl: string): Promise<string | null> {
  try {
    const response = await fetch(`${githubProxyBase(bffBaseUrl)}/user`, {
      headers: { accept: 'application/vnd.github+json' },
      credentials: 'include',
    })
    if (!response.ok) return null
    const user = (await response.json()) as { login?: unknown }
    return typeof user.login === 'string' ? user.login : ''
  } catch {
    return null
  }
}
