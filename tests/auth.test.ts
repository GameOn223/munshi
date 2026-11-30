import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET as authGet, POST as authPost } from '../api/auth'
import { normalizePhone } from '../api/_lib/session'
import { GET as shopGet, PUT as shopPut } from '../api/shop'

const KV_URL = 'https://kv.test'
let store: Map<string, string>

/** In-memory stand-in for Upstash's REST API. */
function fakeUpstash() {
  store = new Map()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      if (!String(url).startsWith(KV_URL)) throw new Error(`unexpected fetch ${url}`)
      const [cmd, key, value, flag] = JSON.parse(String(init.body)) as string[]
      let result: unknown = null
      switch (cmd) {
        case 'GET':
          result = store.get(key) ?? null
          break
        case 'SET':
          if (flag === 'NX' && store.has(key)) result = null
          else {
            store.set(key, value)
            result = 'OK'
          }
          break
        case 'DEL':
          result = store.delete(key) ? 1 : 0
          break
        case 'INCR': {
          const n = Number(store.get(key) ?? 0) + 1
          store.set(key, String(n))
          result = n
          break
        }
        case 'EXPIRE':
          result = 1
          break
      }
      return new Response(JSON.stringify({ result }), { headers: { 'content-type': 'application/json' } })
    }),
  )
}

let ip = 0
function req(method: string, body?: unknown, cookie?: string, path = 'auth') {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'x-real-ip': `10.0.0.${ip++}` }
  if (cookie) headers.cookie = cookie
  return new Request(`http://localhost/api/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

function cookieFrom(res: Response) {
  const raw = res.headers.get('set-cookie') ?? ''
  return raw.split(';')[0]
}

async function signupRamesh() {
  const res = await authPost(req('POST', { action: 'signup', phone: '+91 98765 43210', pin: '4321', shopName: 'Patel Kirana' }))
  return { res, cookie: cookieFrom(res) }
}

beforeEach(() => {
  process.env.UPSTASH_REDIS_REST_URL = KV_URL
  process.env.UPSTASH_REDIS_REST_TOKEN = 'token'
  process.env.AUTH_SECRET = 'a-test-secret-that-is-long-enough-123456'
  fakeUpstash()
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('phone numbers', () => {
  it('accepts common Indian formats', () => {
    expect(normalizePhone('+91 98765 43210')).toBe('9876543210')
    expect(normalizePhone('09876543210')).toBe('9876543210')
    expect(normalizePhone('9876543210')).toBe('9876543210')
    expect(normalizePhone('1234567890')).toBeNull()
    expect(normalizePhone('98765')).toBeNull()
  })
})

describe('accounts', () => {
  it('signs up, sets a secure cookie and stores an empty shop', async () => {
    const { res, cookie } = await signupRamesh()
    expect(res.status).toBe(201)
    const setCookie = res.headers.get('set-cookie')!
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('Secure')
    expect(setCookie).toContain('SameSite=Lax')
    expect(cookie.startsWith('munshi_session=')).toBe(true)
    const user = JSON.parse(store.get('user:9876543210')!)
    expect(user.hash).not.toContain('4321')
    const shop = JSON.parse(store.get(`shop:${user.id}`)!)
    expect(shop.version).toBe(1)
    expect(shop.shop).toMatchObject({ name: 'Patel Kirana', customers: [], items: [], entries: [] })
  })

  it('refuses a second signup on the same number', async () => {
    await signupRamesh()
    const again = await signupRamesh()
    expect(again.res.status).toBe(409)
    expect((await again.res.json()).code).toBe('exists')
  })

  it('rejects bad phone and PIN formats', async () => {
    const r1 = await authPost(req('POST', { action: 'signup', phone: '12345', pin: '1234' }))
    expect((await r1.json()).code).toBe('bad_phone')
    const r2 = await authPost(req('POST', { action: 'signup', phone: '9876543210', pin: '12' }))
    expect((await r2.json()).code).toBe('bad_pin')
  })

  it('logs in with the right PIN and locks after 5 wrong ones', async () => {
    await signupRamesh()
    const ok = await authPost(req('POST', { action: 'login', phone: '9876543210', pin: '4321' }))
    expect(ok.status).toBe(200)
    expect(cookieFrom(ok)).toContain('munshi_session=')

    for (let i = 1; i <= 4; i++) {
      const bad = await authPost(req('POST', { action: 'login', phone: '9876543210', pin: '0000' }))
      expect(bad.status).toBe(401)
      expect((await bad.json()).attemptsLeft).toBe(5 - i)
    }
    const fifth = await authPost(req('POST', { action: 'login', phone: '9876543210', pin: '0000' }))
    expect(fifth.status).toBe(429)
    const evenRight = await authPost(req('POST', { action: 'login', phone: '9876543210', pin: '4321' }))
    expect(evenRight.status).toBe(429)
    expect((await evenRight.json()).code).toBe('locked')
  })

  it('reports unknown numbers', async () => {
    const res = await authPost(req('POST', { action: 'login', phone: '9123456789', pin: '1111' }))
    expect((await res.json()).code).toBe('not_found')
  })

  it('knows who is signed in and rejects a tampered cookie', async () => {
    const { cookie } = await signupRamesh()
    const me = await authGet(req('GET', undefined, cookie))
    expect(me.status).toBe(200)
    expect((await me.json()).user).toEqual({ phone: '9876543210', shopName: 'Patel Kirana' })

    const [name, value] = cookie.split('=')
    const [payload, sig] = value.split('.')
    const forged = Buffer.from(
      JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url').toString()), phone: '9000000000' }),
    ).toString('base64url')
    const bad = await authGet(req('GET', undefined, `${name}=${forged}.${sig}`))
    expect(bad.status).toBe(401)
  })

  it('clears the cookie on logout', async () => {
    const res = await authPost(req('POST', { action: 'logout' }))
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0')
  })

  it('returns 503 when storage is not configured', async () => {
    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.KV_REST_API_URL
    const res = await authGet(req('GET'))
    expect(res.status).toBe(503)
  })
})

describe('shop sync', () => {
  it('saves with versions, refuses stale writes, and allows a forced save', async () => {
    const { cookie } = await signupRamesh()
    const first = await shopGet(req('GET', undefined, cookie, 'shop'))
    const stored = await first.json()
    expect(stored.version).toBe(1)

    const shop = { ...stored.shop, entries: [{ id: 'e1' }] }
    const put = await shopPut(req('PUT', { shop, baseVersion: 1 }, cookie, 'shop'))
    expect(put.status).toBe(200)
    expect((await put.json()).version).toBe(2)

    const stale = await shopPut(req('PUT', { shop, baseVersion: 1 }, cookie, 'shop'))
    expect(stale.status).toBe(409)
    expect((await stale.json()).version).toBe(2)

    const forced = await shopPut(req('PUT', { shop, baseVersion: 1, force: true }, cookie, 'shop'))
    expect((await forced.json()).version).toBe(3)
  })

  it('requires a session', async () => {
    const res = await shopGet(req('GET', undefined, undefined, 'shop'))
    expect(res.status).toBe(401)
  })
})
