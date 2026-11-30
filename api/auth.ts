import { emptyShop, seedShop } from '../src/shared/seed.js'
import {
  createShop,
  deleteUser,
  findUser,
  getShop,
  insertUser,
  purgeExpiredDemos,
  setLoginFailures,
  storageMode,
} from './_lib/db.js'
import { json, rateLimited, readJson } from './_lib/http.js'
import {
  authSecret,
  checkPin,
  clearCookie,
  currentSession,
  DEMO_MAX_AGE,
  hashPin,
  makeToken,
  newId,
  normalizePhone,
  sessionCookie,
  USER_MAX_AGE,
  validPin,
} from './_lib/session.js'

const MAX_FAILS = 5
const LOCK_MS = 15 * 60 * 1000

// Every response says where data lives, so the app can warn when it's temporary.
function reply(body: Record<string, unknown>, status = 200, headers: Record<string, string> = {}) {
  return json({ ...body, storage: storageMode() }, status, headers)
}

function err(status: number, code: string, error: string, headers: Record<string, string> = {}) {
  return reply({ error, code }, status, headers)
}

/** Who is signed in, with their shop straight from storage. */
export async function GET(req: Request) {
  const s = currentSession(req)
  if (!s) return err(401, 'signed_out', 'Not signed in')
  try {
    const rec = await getShop(s.sid)
    if (!rec || rec.kind !== s.kind) {
      return err(401, 'signed_out', 'Not signed in', { 'set-cookie': clearCookie(req) })
    }
    return reply({
      kind: s.kind,
      user: s.kind === 'user' ? { phone: s.phone, shopName: rec.shop.name } : undefined,
      shop: rec.shop,
      version: rec.version,
    })
  } catch (e) {
    console.error('auth lookup failed', e)
    return err(502, 'storage', 'Database unavailable')
  }
}

export async function POST(req: Request) {
  const body = await readJson<{ action?: string; phone?: unknown; pin?: unknown; shopName?: unknown }>(req, 4000)
  if (body?.action === 'logout') {
    return reply({ ok: true }, 200, { 'set-cookie': clearCookie(req) })
  }
  if (rateLimited(req, 'auth', 10)) return err(429, 'busy', 'Too many attempts, wait a minute')
  if (!body || !['signup', 'login', 'demo'].includes(String(body.action))) return err(400, 'bad_request', 'Bad request')
  const secret = authSecret()

  try {
    if (body.action === 'demo') {
      await purgeExpiredDemos().catch(() => {})
      const sid = newId('s')
      const shop = seedShop()
      await createShop(sid, 'demo', shop, null, 7)
      const token = makeToken({ sid, kind: 'demo' }, secret, DEMO_MAX_AGE)
      return reply({ kind: 'demo', shop, version: 1 }, 201, { 'set-cookie': sessionCookie(token, DEMO_MAX_AGE, req) })
    }

    const phone = normalizePhone(body.phone)
    if (!phone) return err(400, 'bad_phone', 'Enter a 10-digit mobile number')
    if (!validPin(body.pin)) return err(400, 'bad_pin', 'PIN must be 4 digits')

    if (body.action === 'signup') {
      const { salt, hash } = await hashPin(body.pin)
      const shopName = (typeof body.shopName === 'string' ? body.shopName : '').trim().slice(0, 40) || 'Meri Dukaan'
      const uid = newId('u')
      const sid = newId('s')
      const claimed = await insertUser({ id: uid, phone, salt, hash, shopId: sid })
      if (!claimed) return err(409, 'exists', 'This number already has an account. Log in instead.')
      const shop = emptyShop(shopName)
      try {
        await createShop(sid, 'user', shop, uid, null)
      } catch (e) {
        await deleteUser(uid).catch(() => {})
        throw e
      }
      const token = makeToken({ sid, kind: 'user', uid, phone }, secret, USER_MAX_AGE)
      return reply({ kind: 'user', user: { phone, shopName }, shop, version: 1 }, 201, {
        'set-cookie': sessionCookie(token, USER_MAX_AGE, req),
      })
    }

    // login
    const user = await findUser(phone)
    if (!user) return err(404, 'not_found', 'No account for this number. Create one first.')
    const now = Date.now()
    const lockedUntil = user.locked_until ? new Date(user.locked_until).getTime() : 0
    if (lockedUntil > now) return err(429, 'locked', 'Too many wrong PINs. Try again in 15 minutes.')
    // A lock that has run out starts the count again.
    const priorFails = lockedUntil ? 0 : Number(user.failed_logins) || 0

    if (!(await checkPin(body.pin, user.pin_salt, user.pin_hash))) {
      const n = priorFails + 1
      const lock = n >= MAX_FAILS ? new Date(now + LOCK_MS) : null
      await setLoginFailures(phone, n, lock)
      if (lock) return err(429, 'locked', 'Too many wrong PINs. Try again in 15 minutes.')
      return reply({ error: 'Wrong PIN', code: 'wrong_pin', attemptsLeft: MAX_FAILS - n }, 401)
    }
    if (priorFails || lockedUntil) await setLoginFailures(phone, 0, null)

    const rec = await getShop(user.shop_id)
    if (!rec) return err(502, 'storage', 'Shop not found for this account')
    const token = makeToken({ sid: rec.id, kind: 'user', uid: user.id, phone }, secret, USER_MAX_AGE)
    return reply({ kind: 'user', user: { phone, shopName: rec.shop.name }, shop: rec.shop, version: rec.version }, 200, {
      'set-cookie': sessionCookie(token, USER_MAX_AGE, req),
    })
  } catch (e) {
    console.error('auth failed', e)
    return err(502, 'storage', 'Database unavailable')
  }
}
