import { beforeEach, describe, expect, it, vi } from 'vitest'

/** In-memory stand-in for Neon: matches the SQL text our db module sends. */
const db = vi.hoisted(() => {
  const state = {
    shops: new Map<string, { id: string; kind: string; owner_id: string | null; data: unknown; version: number; expires_at: string | null }>(),
    users: new Map<string, { id: string; phone: string; pin_salt: string; pin_hash: string; shop_id: string; failed_logins: number; locked_until: string | null }>(),
    conflictOnce: false,
  }
  const fakeSql = async (strings: TemplateStringsArray, ...v: unknown[]) => {
    const text = strings.join('?').replace(/\s+/g, ' ').trim()
    if (/^CREATE/.test(text)) return []
    if (text.startsWith("DELETE FROM shops WHERE kind = 'demo'")) {
      for (const [k, s] of state.shops) if (s.kind === 'demo' && s.expires_at && Date.parse(s.expires_at) < Date.now()) state.shops.delete(k)
      return []
    }
    if (text.startsWith('DELETE FROM shops WHERE id')) return state.shops.delete(String(v[0])), []
    if (text.startsWith('INSERT INTO shops')) {
      const [id, kind, owner_id, data, expires_at] = v as [string, string, string | null, string, string | null]
      state.shops.set(id, { id, kind, owner_id, data: JSON.parse(data), version: 1, expires_at })
      return []
    }
    if (text.startsWith('SELECT id, kind, version, data FROM shops')) {
      const s = state.shops.get(String(v[0]))
      if (!s || (s.expires_at && Date.parse(s.expires_at) <= Date.now())) return []
      return [{ id: s.id, kind: s.kind, version: s.version, data: structuredClone(s.data) }]
    }
    if (text.startsWith('UPDATE shops SET data')) {
      const [data, id, expected] = v as [string, string, number]
      const s = state.shops.get(id)
      if (!s) return []
      if (state.conflictOnce) {
        state.conflictOnce = false
        s.version += 1 // someone else saved in between
        return []
      }
      if (s.version !== expected) return []
      s.data = JSON.parse(data)
      s.version += 1
      return [{ version: s.version }]
    }
    if (text.startsWith('SELECT id, phone, pin_salt')) {
      const u = state.users.get(String(v[0]))
      return u ? [{ ...u }] : []
    }
    if (text.startsWith('INSERT INTO users')) {
      const [id, phone, pin_salt, pin_hash, shop_id] = v as string[]
      if (state.users.has(phone)) return []
      state.users.set(phone, { id, phone, pin_salt, pin_hash, shop_id, failed_logins: 0, locked_until: null })
      return [{ id }]
    }
    if (text.startsWith('DELETE FROM users WHERE id')) {
      for (const [k, u] of state.users) if (u.id === v[0]) state.users.delete(k)
      return []
    }
    if (text.startsWith('UPDATE users SET failed_logins')) {
      const [failed, locked, phone] = v as [number, string | null, string]
      const u = state.users.get(phone)
      if (u) Object.assign(u, { failed_logins: failed, locked_until: locked })
      return []
    }
    throw new Error(`unexpected SQL: ${text}`)
  }
  return { state, fakeSql }
})

vi.mock('@neondatabase/serverless', () => ({ neon: () => db.fakeSql }))

const { GET: authGet, POST: authPost } = await import('../api/auth')
const { GET: shopGet, POST: shopPost } = await import('../api/shop')
const { normalizePhone } = await import('../api/_lib/session')
const { resetMemoryStore } = await import('../api/_lib/db')

let ip = 0
/** Requests look like Vercel's (HTTPS behind a proxy) unless `http` is set. */
function req(method: string, body?: unknown, cookie?: string, path = 'auth', http = false) {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'x-real-ip': `10.0.${Math.floor(ip / 250)}.${ip++ % 250}` }
  if (!http) headers['x-forwarded-proto'] = 'https'
  if (cookie) headers.cookie = cookie
  return new Request(`http://localhost/api/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const cookieFrom = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0]

async function signupRamesh() {
  const res = await authPost(req('POST', { action: 'signup', phone: '+91 98765 43210', pin: '4321', shopName: 'Patel Kirana' }))
  return { res, cookie: cookieFrom(res) }
}

beforeEach(() => {
  process.env.DATABASE_URL = 'postgres://test/db'
  process.env.AUTH_SECRET = 'a-test-secret-that-is-long-enough-123456'
  db.state.shops.clear()
  db.state.users.clear()
  db.state.conflictOnce = false
})

describe('phone numbers', () => {
  it('accepts common Indian formats', () => {
    expect(normalizePhone('+91 98765 43210')).toBe('9876543210')
    expect(normalizePhone('09876543210')).toBe('9876543210')
    expect(normalizePhone('1234567890')).toBeNull()
  })
})

describe('accounts', () => {
  it('signs up, sets a secure cookie and creates the shop in the database', async () => {
    const { res, cookie } = await signupRamesh()
    expect(res.status).toBe(201)
    const setCookie = res.headers.get('set-cookie')!
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('Secure')
    expect(setCookie).toContain('SameSite=Lax')
    expect(cookie.startsWith('munshi_session=')).toBe(true)
    const user = db.state.users.get('9876543210')!
    expect(user.pin_hash).not.toContain('4321')
    const shop = db.state.shops.get(user.shop_id)!
    expect(shop.kind).toBe('user')
    expect(shop.data).toMatchObject({ name: 'Patel Kirana', customers: [], items: [], entries: [] })
    expect((await res.json()).shop.name).toBe('Patel Kirana')
  })

  it('refuses a second signup on the same number', async () => {
    await signupRamesh()
    const again = await signupRamesh()
    expect(again.res.status).toBe(409)
    expect((await again.res.json()).code).toBe('exists')
    expect(db.state.shops.size).toBe(1)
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
    expect((await ok.json()).shop.name).toBe('Patel Kirana')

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

  it('returns the shop for a valid cookie and rejects a tampered one', async () => {
    const { cookie } = await signupRamesh()
    const me = await authGet(req('GET', undefined, cookie))
    expect(me.status).toBe(200)
    const data = await me.json()
    expect(data.kind).toBe('user')
    expect(data.user).toEqual({ phone: '9876543210', shopName: 'Patel Kirana' })
    expect(data.version).toBe(1)

    const [name, value] = cookie.split('=')
    const [payload, sig] = value.split('.')
    const forged = Buffer.from(
      JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url').toString()), sid: 's_someone_else' }),
    ).toString('base64url')
    const bad = await authGet(req('GET', undefined, `${name}=${forged}.${sig}`))
    expect(bad.status).toBe(401)
  })

  it('starts a demo shop on the server with sample data', async () => {
    const res = await authPost(req('POST', { action: 'demo' }))
    expect(res.status).toBe(201)
    const data = await res.json()
    expect(data.kind).toBe('demo')
    expect(data.shop.name).toBe('Sharma Store')
    const row = [...db.state.shops.values()][0]
    expect(row.kind).toBe('demo')
    expect(row.expires_at).not.toBeNull()
    const me = await authGet(req('GET', undefined, cookieFrom(res)))
    expect((await me.json()).kind).toBe('demo')
  })

  it('clears the cookie on logout', async () => {
    const res = await authPost(req('POST', { action: 'logout' }))
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0')
  })

  it('reports postgres storage when DATABASE_URL is set', async () => {
    const res = await authGet(req('GET'))
    expect(res.status).toBe(401)
    expect((await res.json()).storage).toBe('postgres')
  })

  it('marks the cookie Secure over HTTPS and leaves it off over plain http', async () => {
    const https = await authPost(req('POST', { action: 'demo' }))
    expect(https.headers.get('set-cookie')).toContain('Secure')
    const http = await authPost(req('POST', { action: 'demo' }, undefined, 'auth', true))
    const plain = http.headers.get('set-cookie')!
    expect(plain).toContain('HttpOnly')
    expect(plain).not.toContain('Secure')
    // The plain-http cookie still works for the next request.
    const me = await authGet(req('GET', undefined, cookieFrom(http), 'auth', true))
    expect(me.status).toBe(200)
    const out = await authPost(req('POST', { action: 'logout' }, undefined, 'auth', true))
    expect(out.headers.get('set-cookie')).not.toContain('Secure')
  })
})

describe('memory mode (no environment variables)', () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL
    delete process.env.POSTGRES_URL
    delete process.env.AUTH_SECRET
    resetMemoryStore()
  })

  it('signs up, logs in and loads the shop with nothing configured', async () => {
    const signup = await authPost(req('POST', { action: 'signup', phone: '9876543210', pin: '4321', shopName: 'Patel Kirana' }))
    expect(signup.status).toBe(201)
    expect((await signup.json()).storage).toBe('memory')
    expect(db.state.users.size).toBe(0) // Postgres was never touched

    const login = await authPost(req('POST', { action: 'login', phone: '9876543210', pin: '4321' }))
    expect(login.status).toBe(200)
    const me = await authGet(req('GET', undefined, cookieFrom(login)))
    const data = await me.json()
    expect(data).toMatchObject({ kind: 'user', storage: 'memory', version: 1 })
    expect(data.shop.name).toBe('Patel Kirana')

    const wrong = await authPost(req('POST', { action: 'login', phone: '9876543210', pin: '0000' }))
    expect((await wrong.json()).attemptsLeft).toBe(4)
  })

  it('runs the demo and saves changes with version checks', async () => {
    const demo = await authPost(req('POST', { action: 'demo' }))
    expect(demo.status).toBe(201)
    const cookie = cookieFrom(demo)
    const res = await shopPost(
      req('POST', { mutations: [{ type: 'apply', op: { kind: 'credit', customerId: 'c_ramesh', amount: 100 } }] }, cookie, 'shop'),
    )
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.version).toBe(2)
    expect(data.shop.customers.find((c: { id: string }) => c.id === 'c_ramesh').balance).toBe(500)
    const got = await (await shopGet(req('GET', undefined, cookie, 'shop'))).json()
    expect(got).toMatchObject({ version: 2, storage: 'memory', kind: 'demo' })
  })

  it('refuses a duplicate number in memory too', async () => {
    await authPost(req('POST', { action: 'signup', phone: '9876543210', pin: '4321' }))
    const again = await authPost(req('POST', { action: 'signup', phone: '9876543210', pin: '4321' }))
    expect(again.status).toBe(409)
  })
})

describe('shop changes', () => {
  it('applies changes on the server and bumps the version', async () => {
    const { cookie } = await signupRamesh()
    const res = await shopPost(
      req('POST', { mutations: [{ type: 'apply', op: { kind: 'expense', amount: 200, note: 'bijli' } }] }, cookie, 'shop'),
    )
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.version).toBe(2)
    expect(data.shop.entries).toHaveLength(1)
    expect(data.shop.entries[0]).toMatchObject({ kind: 'expense', amount: 200, meta: { via: 'manual' } })
    const got = await (await shopGet(req('GET', undefined, cookie, 'shop'))).json()
    expect(got.version).toBe(2)
  })

  it('re-applies on top of a save that happened at the same time', async () => {
    const { cookie } = await signupRamesh()
    db.state.conflictOnce = true
    const res = await shopPost(
      req('POST', { mutations: [{ type: 'apply', op: { kind: 'expense', amount: 50 } }] }, cookie, 'shop'),
    )
    expect(res.status).toBe(200)
    expect((await res.json()).version).toBe(3)
  })

  it('never lets the phone set a balance directly', async () => {
    const { cookie } = await signupRamesh()
    const res = await shopPost(
      req(
        'POST',
        { mutations: [{ type: 'add_customer', customer: { id: 'c_x1', name: 'Suresh', balance: 99999, phone: '9876500000' } }] },
        cookie,
        'shop',
      ),
    )
    const data = await res.json()
    expect(data.shop.customers[0]).toMatchObject({ name: 'Suresh', balance: 0, phone: '9876500000' })
  })

  it('rejects unknown or malformed changes', async () => {
    const { cookie } = await signupRamesh()
    const unknown = await shopPost(req('POST', { mutations: [{ type: 'drop_table' }] }, cookie, 'shop'))
    expect(unknown.status).toBe(400)
    const badUpi = await shopPost(req('POST', { mutations: [{ type: 'update_shop', patch: { upi: 'nope' } }] }, cookie, 'shop'))
    expect(badUpi.status).toBe(400)
  })

  it('resets only demo shops', async () => {
    const { cookie } = await signupRamesh()
    const denied = await shopPost(req('POST', { action: 'reset_demo' }, cookie, 'shop'))
    expect(denied.status).toBe(403)
    const demo = cookieFrom(await authPost(req('POST', { action: 'demo' })))
    const ok = await shopPost(req('POST', { action: 'reset_demo' }, demo, 'shop'))
    expect(ok.status).toBe(200)
    expect((await ok.json()).shop.name).toBe('Sharma Store')
  })

  it('requires a session', async () => {
    const res = await shopGet(req('GET', undefined, undefined, 'shop'))
    expect(res.status).toBe(401)
  })
})
