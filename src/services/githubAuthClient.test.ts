import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchBffGitHubUser, githubAuthStartUrl, githubAuthUrl, githubProxyBase } from './githubAuthClient'

describe('githubAuthClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('builds auth and proxy urls tolerating whitespace and trailing slashes', () => {
    expect(githubAuthUrl('https://bff.example.com/', 'auth/github/start')).toBe(
      'https://bff.example.com/auth/github/start',
    )
    expect(githubAuthUrl('  https://bff.example.com  ', 'auth/logout')).toBe('https://bff.example.com/auth/logout')
    expect(githubProxyBase('https://bff.example.com/')).toBe('https://bff.example.com/api/github')
  })

  it('uses the app origin for sign-in when no separate BFF is configured', () => {
    expect(githubAuthStartUrl('', 'https://web-ide.example.com')).toBe('https://web-ide.example.com/auth/github/start')
    expect(githubAuthStartUrl('https://bff.example.com/', 'https://web-ide.example.com')).toBe(
      'https://bff.example.com/auth/github/start',
    )
  })

  it('probes the session with credentials and returns the login name', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ login: 'octo' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchBffGitHubUser('https://bff.example.com')).resolves.toBe('octo')
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(calledUrl).toBe('https://bff.example.com/api/github/user')
    expect(calledInit.credentials).toBe('include')
  })

  it('returns null when unauthenticated or the network fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 401 })),
    )
    await expect(fetchBffGitHubUser('https://bff.example.com')).resolves.toBeNull()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down')
      }),
    )
    await expect(fetchBffGitHubUser('https://bff.example.com')).resolves.toBeNull()
  })
})
