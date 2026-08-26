type Env = {
  SESSIONS: KVNamespace
  APP_ORIGIN: string
  GITHUB_CLIENT_ID: string
  GITHUB_CLIENT_SECRET: string
  GITHUB_WEBHOOK_SECRET: string
}
type OAuthSession = { verifier: string }
type UserSession = { token: string; expiresAt: number }

const encoder = new TextEncoder()
const githubApi = 'https://api.github.com'
const sessionCookie = 'web_ide_github_session'
const allowedApi =
  /^\/(user|user\/repos|repos\/[\w.-]+\/[\w.-]+\/(actions|check-runs|commits|deployments|issues|pulls|releases|statuses|contents|git)(\/|$))/

function random() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}
function pkceChallenge(verifier: string) {
  return crypto.subtle.digest('SHA-256', encoder.encode(verifier)).then((hash) =>
    btoa(String.fromCharCode(...new Uint8Array(hash)))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replaceAll('=', ''),
  )
}
function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}
function redirect(url: string, cookie?: string) {
  return new Response(null, { status: 302, headers: { location: url, ...(cookie ? { 'set-cookie': cookie } : {}) } })
}
function cookie(request: Request, key: string) {
  return request.headers
    .get('cookie')
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${key}=`))
    ?.slice(key.length + 1)
}
// Credentialed CORS only ever allows the configured app origin.
function cors(env: Env) {
  return {
    'access-control-allow-origin': env.APP_ORIGIN,
    'access-control-allow-credentials': 'true',
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    vary: 'Origin',
  }
}
async function verifyWebhook(request: Request, secret: string) {
  const signature = request.headers.get('x-hub-signature-256')?.replace('sha256=', '') ?? ''
  const expected = new Uint8Array(
    await crypto.subtle.sign(
      'HMAC',
      await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
      encoder.encode(await request.clone().text()),
    ),
  )
  const received = Uint8Array.from((signature.match(/.{1,2}/g) ?? []).map((part) => Number.parseInt(part, 16)))
  return expected.length === received.length && expected.every((byte, index) => byte === received[index])
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url)
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors(env) })
    if (url.pathname === '/health') return json({ ok: true })
    if (url.pathname === '/auth/github/start') {
      const state = random()
      const verifier = random()
      await env.SESSIONS.put(`oauth:${state}`, JSON.stringify({ verifier } satisfies OAuthSession), {
        expirationTtl: 600,
      })
      const authorize = new URL('https://github.com/login/oauth/authorize')
      authorize.search = new URLSearchParams({
        client_id: env.GITHUB_CLIENT_ID,
        redirect_uri: `${url.origin}/auth/github/callback`,
        state,
        code_challenge: await pkceChallenge(verifier),
        code_challenge_method: 'S256',
      }).toString()
      return redirect(authorize.toString())
    }
    if (url.pathname === '/auth/github/callback') {
      const state = url.searchParams.get('state')
      const code = url.searchParams.get('code')
      if (!state || !code) return json({ error: 'invalid_callback' }, 400)
      const raw = await env.SESSIONS.get(`oauth:${state}`)
      await env.SESSIONS.delete(`oauth:${state}`)
      if (!raw) return json({ error: 'expired_callback' }, 400)
      const oauth = JSON.parse(raw) as OAuthSession
      const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        body: JSON.stringify({
          client_id: env.GITHUB_CLIENT_ID,
          client_secret: env.GITHUB_CLIENT_SECRET,
          code,
          code_verifier: oauth.verifier,
        }),
      })
      const token = (await tokenResponse.json()) as { access_token?: string; expires_in?: number }
      if (!token.access_token) return json({ error: 'token_exchange_failed' }, 401)
      const id = random()
      await env.SESSIONS.put(
        `user:${id}`,
        JSON.stringify({
          token: token.access_token,
          expiresAt: Date.now() + (token.expires_in ?? 28800) * 1000,
        } satisfies UserSession),
        { expirationTtl: token.expires_in ?? 28800 },
      )
      return redirect(
        env.APP_ORIGIN,
        `${sessionCookie}=${id}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${token.expires_in ?? 28800}`,
      )
    }
    if (url.pathname === '/auth/logout') {
      const id = cookie(request, sessionCookie)
      if (id) await env.SESSIONS.delete(`user:${id}`)
      return redirect(env.APP_ORIGIN, `${sessionCookie}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`)
    }
    if (url.pathname === '/webhooks/github')
      return (await verifyWebhook(request, env.GITHUB_WEBHOOK_SECRET))
        ? json({ accepted: true }, 202)
        : json({ error: 'invalid_signature' }, 401)
    if (url.pathname.startsWith('/api/github/')) {
      const path = url.pathname.slice('/api/github/'.length)
      if (!allowedApi.test(`/${path}`)) return json({ error: 'endpoint_not_allowed' }, 403)
      const id = cookie(request, sessionCookie)
      const raw = id && (await env.SESSIONS.get(`user:${id}`))
      if (!raw) return json({ error: 'unauthorized' }, 401)
      const session = JSON.parse(raw) as UserSession
      const target = new URL(`${githubApi}/${path}`)
      target.search = url.search
      const response = await fetch(target, {
        method: request.method,
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${session.token}`,
          'x-github-api-version': '2026-03-10',
          ...(request.headers.get('content-type') ? { 'content-type': request.headers.get('content-type')! } : {}),
        },
        body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
      })
      return new Response(response.body, {
        status: response.status,
        headers: {
          ...cors(env),
          'content-type': response.headers.get('content-type') ?? 'application/json',
          'cache-control': 'no-store',
        },
      })
    }
    return json({ error: 'not_found' }, 404)
  },
} satisfies ExportedHandler<Env>
