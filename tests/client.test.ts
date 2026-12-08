import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError,
  api,
  download,
  randomId,
  refreshFirebaseToken,
  sendPasswordReset,
  setSessionExpiredHandler,
  setUnauthorizedHandler,
} from '../apps/web/src/lib/client'

describe('Client helpers and auth refresh', () => {
  afterEach(() => {
    setUnauthorizedHandler(null)
    setSessionExpiredHandler(null)
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('randomId returns a valid UUID v4 even when crypto.randomUUID is unavailable', () => {
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    expect(randomId()).toMatch(uuidPattern)

    vi.stubGlobal('crypto', {
      getRandomValues: (arr: Uint8Array) => {
        for (let i = 0; i < arr.length; i++) arr[i] = (i * 17 + 5) & 0xff
        return arr
      },
    })
    const fallback = randomId()
    expect(fallback).toMatch(uuidPattern)
  })

  it('ApiError preserves status and code', () => {
    const err = new ApiError(401, 'TOKEN', 'Phiên đăng nhập đã hết hạn.')
    expect(err).toBeInstanceOf(Error)
    expect(err.status).toBe(401)
    expect(err.code).toBe('TOKEN')
    expect(err.message).toBe('Phiên đăng nhập đã hết hạn.')
  })

  it('api retries once with refreshed token on 401 and preserves Idempotency-Key', async () => {
    const calls: { url: string; auth: string | null; key: string | null }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(init?.headers)
        calls.push({
          url: String(input),
          auth: headers.get('Authorization'),
          key: headers.get('Idempotency-Key'),
        })
        if (calls.length === 1) {
          return new Response(JSON.stringify({ error: { code: 'TOKEN', message: 'Expired' } }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        return new Response(JSON.stringify({ data: { ok: true } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }),
    )

    const refresh = vi.fn(async () => 'new-token')
    const data = await api<{ ok: boolean }>(
      'ingredients',
      'old-token',
      { method: 'POST', body: { name: 'Trà' }, key: 'fixed-key' },
      refresh,
    )
    expect(data).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(calls).toEqual([
      { url: '/api/v1/ingredients', auth: 'Bearer old-token', key: 'fixed-key' },
      { url: '/api/v1/ingredients', auth: 'Bearer new-token', key: 'fixed-key' },
    ])
  })

  it('api does not refresh on 403 and throws ApiError if refresh returns null or retry fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const auth = new Headers(init?.headers).get('Authorization')
        if (String(input).includes('forbidden')) {
          return new Response(JSON.stringify({ error: { code: 'BUSINESS_RULE', message: 'Forbidden' } }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        return new Response(
          JSON.stringify({
            error: { code: 'TOKEN', message: auth === 'Bearer new' ? 'Still bad' : 'Expired' },
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        )
      }),
    )

    const refresh = vi.fn(async () => 'new')
    await expect(api('forbidden', 't', undefined, refresh)).rejects.toMatchObject({
      status: 403,
      code: 'BUSINESS_RULE',
    })
    expect(refresh).not.toHaveBeenCalled()

    await expect(api('expired', 'old', undefined, async () => null)).rejects.toMatchObject({
      status: 401,
      code: 'TOKEN',
    })

    await expect(api('expired', 'old', undefined, refresh)).rejects.toMatchObject({
      status: 401,
      message: 'Still bad',
    })
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('refreshFirebaseToken calls securetoken endpoint with form-urlencoded body', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ id_token: 'fresh-id', refresh_token: 'fresh-refresh' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const tokens = await refreshFirebaseToken('api-key-1', 'rt-1')
    expect(tokens).toEqual({ idToken: 'fresh-id', refreshToken: 'fresh-refresh' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://securetoken.googleapis.com/v1/token?key=api-key-1')
    expect(init.method).toBe('POST')
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/x-www-form-urlencoded')
    expect(String(init.body)).toContain('grant_type=refresh_token')
    expect(String(init.body)).toContain('refresh_token=rt-1')
  })

  it('api falls back to global setUnauthorizedHandler when per-call refresh is omitted', async () => {
    const authHeaders: (string | null)[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const auth = new Headers(init?.headers).get('Authorization')
        authHeaders.push(auth)
        if (auth === 'Bearer expired-token') {
          return new Response(JSON.stringify({ error: { code: 'TOKEN', message: 'Expired' } }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        return new Response(JSON.stringify({ data: { ok: true } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }),
    )

    const globalRefresh = vi.fn(async () => 'fresh-token')
    setUnauthorizedHandler(globalRefresh)

    const result = await api<{ ok: boolean }>('workspace', 'expired-token')
    expect(result).toEqual({ ok: true })
    expect(globalRefresh).toHaveBeenCalledTimes(1)
    expect(authHeaders).toEqual(['Bearer expired-token', 'Bearer fresh-token'])
  })

  it('download falls back to global setUnauthorizedHandler on 401 without per-call callback', async () => {
    const authHeaders: (string | null)[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const auth = new Headers(init?.headers).get('Authorization')
        authHeaders.push(auth)
        if (auth === 'Bearer expired-token') {
          return new Response(JSON.stringify({ error: { code: 'TOKEN', message: 'Expired' } }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        return new Response('{"ok":true}', {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Content-Disposition': 'attachment; filename="backup.json"',
          },
        })
      }),
    )

    const click = vi.fn()
    const anchor = { href: '', download: '', click }
    vi.stubGlobal('document', { createElement: vi.fn(() => anchor) })
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})

    const globalRefresh = vi.fn(async () => 'fresh-token')
    setUnauthorizedHandler(globalRefresh)

    await download('backup', 'expired-token')
    expect(globalRefresh).toHaveBeenCalledTimes(1)
    expect(authHeaders).toEqual(['Bearer expired-token', 'Bearer fresh-token'])
    expect(anchor.download).toBe('backup.json')
    expect(click).toHaveBeenCalledTimes(1)
  })

  it('concurrent 401s deduplicate into a single refresh call via global handler', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const auth = new Headers(init?.headers).get('Authorization')
        if (auth === 'Bearer expired-token') {
          return new Response(JSON.stringify({ error: { code: 'TOKEN', message: 'Expired' } }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        return new Response(JSON.stringify({ data: { path: String(input) } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }),
    )

    let inflight: Promise<string | null> | null = null
    const refreshTokenCall = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 15))
      return 'deduped-token'
    })
    setUnauthorizedHandler(() => {
      if (inflight) return inflight
      inflight = refreshTokenCall().finally(() => {
        inflight = null
      })
      return inflight
    })

    const [a, b, c] = await Promise.all([
      api<{ path: string }>('workspace', 'expired-token'),
      api<{ path: string }>('dashboard', 'expired-token'),
      api<{ path: string }>('devices', 'expired-token'),
    ])

    expect(refreshTokenCall).toHaveBeenCalledTimes(1)
    expect(a.path).toBe('/api/v1/workspace')
    expect(b.path).toBe('/api/v1/dashboard')
    expect(c.path).toBe('/api/v1/devices')
  })

  it('sendPasswordReset posts PASSWORD_RESET payload to Identity Toolkit sendOobCode', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ email: 'user@cungtea.vn' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await sendPasswordReset('api-key-1', 'user@cungtea.vn')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=api-key-1')
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual({
      requestType: 'PASSWORD_RESET',
      email: 'user@cungtea.vn',
    })
  })

  it('SESSION_REVOKED skips refresh handler and triggers sessionExpiredHandler immediately', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              error: { code: 'SESSION_REVOKED', message: 'Phiên đăng nhập đã bị thu hồi.' },
            }),
            { status: 401, headers: { 'Content-Type': 'application/json' } },
          ),
      ),
    )
    const refresh = vi.fn(async () => 'new-token')
    const expired = vi.fn()
    setUnauthorizedHandler(refresh)
    setSessionExpiredHandler(expired)

    await expect(api('workspace', 'old-token')).rejects.toMatchObject({
      status: 401,
      code: 'SESSION_REVOKED',
    })
    expect(refresh).not.toHaveBeenCalled()
    expect(expired).toHaveBeenCalledWith('Phiên đăng nhập đã bị thu hồi.')
  })

  it('triggers sessionExpiredHandler when retry after token refresh still returns 401', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: { code: 'TOKEN', message: 'Phiên hết hạn.' } }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    )
    const refresh = vi.fn(async () => 'fresh-token')
    const expired = vi.fn()
    setUnauthorizedHandler(refresh)
    setSessionExpiredHandler(expired)

    await expect(api('workspace', 'old-token')).rejects.toMatchObject({ status: 401, code: 'TOKEN' })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(expired).toHaveBeenCalledWith('Phiên hết hạn.')
  })

  it('reports a failed password reset request instead of claiming an email was sent', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 429 })),
    )
    await expect(sendPasswordReset('api-key-1', 'user@example.com')).rejects.toThrow()
  })
})
