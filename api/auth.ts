import { emptyShop } from '../src/shared/seed.js'
import { json, rateLimited, readJson } from './_lib/http.js'
import { kv, kvConfig } from './_lib/kv.js'
import {
  authSecret,
  checkPin,
  clearCookie,
  currentSession,
  hashPin,
  makeToken,
  newId,
  normalizePhone,
  sessionCookie,
  validPin,
} from './_lib/session.js'

interface UserRecord {
  id: string
  phone: string
  salt: string
  hash: string
  shopName: string
  createdAt: number
}

const MAX_FAILS = 5
const LOCK_SECONDS = 900

function err(status: number, code: string, error: string) {
  return json({ error, code }, status)
}

function configured() {
  return Boolean(kvConfig() && authSecret())
}

/** Who is signed in. */
export async function GET(req: Request) {
  if (!configured()) return err(503, 'not_configured', 'accounts not configured')
  const s = currentSession(req)
  if (!s) return err(401, 'signed_out', 'Not signed in')
  try {
    const user = await kv.getJson<UserRecord>(`user:${s.phone}`)
    if (!user || user.id !== s.uid) return err(401, 'signed_out', 'Not signed in')
    return json({ user: { phone: user.phone, shopName: user.shopName } })
  } catch {
    return err(502, 'storage', 'Storage unavailable')
  }
}

export async function POST(req: Request) {
  const body = await readJson<{ action?: string; phone?: unknown; pin?: unknown; shopName?: unknown }>(req, 4000)
  if (body?.action === 'logout') {
    return json({ ok: true }, 200, { 'set-cookie': clearCookie() })
  }
  if (!configured()) return err(503, 'not_configured', 'accounts not configured')
  if (rateLimited(req, 'auth', 10)) return err(429, 'busy', 'Too many attempts, wait a minute')
  if (!body || (body.action !== 'signup' && body.action !== 'login')) return err(400, 'bad_request', 'Bad request')

  const phone = normalizePhone(body.phone)
  if (!phone) return err(400, 'bad_phone', 'Enter a 10-digit mobile number')
  if (!validPin(body.pin)) return err(400, 'bad_pin', 'PIN must be 4 digits')
  const secret = authSecret()!

  try {
    if (body.action === 'signup') {
      const { salt, hash } = await hashPin(body.pin)
      const shopName = (typeof body.shopName === 'string' ? body.shopName : '').trim().slice(0, 40) || 'Meri Dukaan'
      const user: UserRecord = { id: newId(), phone, salt, hash, shopName, createdAt: Date.now() }
      const created = await kv.setNew(`user:${phone}`, JSON.stringify(user))
      if (!created) return err(409, 'exists', 'This number already has an account. Log in instead.')
      await kv.setJson(`shop:${user.id}`, { version: 1, updatedAt: Date.now(), shop: emptyShop(shopName) })
      return json({ user: { phone, shopName } }, 201, { 'set-cookie': sessionCookie(makeToken(user.id, phone, secret)) })
    }

    // login
    const failKey = `fail:${phone}`
    const fails = Number((await kv.get(failKey)) ?? 0)
    if (fails >= MAX_FAILS) return err(429, 'locked', 'Too many wrong PINs. Try again in 15 minutes.')
    const user = await kv.getJson<UserRecord>(`user:${phone}`)
    if (!user) return err(404, 'not_found', 'No account for this number. Create one first.')
    if (!(await checkPin(body.pin, user.salt, user.hash))) {
      const n = await kv.incr(failKey)
      if (n === 1) await kv.expire(failKey, LOCK_SECONDS)
      if (n >= MAX_FAILS) return err(429, 'locked', 'Too many wrong PINs. Try again in 15 minutes.')
      return json({ error: 'Wrong PIN', code: 'wrong_pin', attemptsLeft: MAX_FAILS - n }, 401)
    }
    if (fails) await kv.del(failKey)
    return json(
      { user: { phone, shopName: user.shopName } },
      200,
      { 'set-cookie': sessionCookie(makeToken(user.id, phone, secret)) },
    )
  } catch (e) {
    console.error('auth failed', e)
    return err(502, 'storage', 'Storage unavailable')
  }
}
