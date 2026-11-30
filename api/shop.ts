import type { Shop } from '../src/shared/model.js'
import { fail, json, rateLimited, readJson } from './_lib/http.js'
import { kv, kvConfig } from './_lib/kv.js'
import { authSecret, currentSession } from './_lib/session.js'

interface Stored {
  version: number
  updatedAt: number
  shop: Shop
}

const MAX_BYTES = 900_000

function guard(req: Request) {
  if (!kvConfig() || !authSecret()) return { res: json({ error: 'accounts not configured', code: 'not_configured' }, 503) }
  const s = currentSession(req)
  if (!s) return { res: json({ error: 'Not signed in', code: 'signed_out' }, 401) }
  return { session: s }
}

function validShop(v: unknown): v is Shop {
  const s = v as Shop
  return Boolean(s && typeof s === 'object' && Array.isArray(s.customers) && Array.isArray(s.items) && Array.isArray(s.entries))
}

/** The signed-in owner's khata. */
export async function GET(req: Request) {
  const g = guard(req)
  if (g.res) return g.res
  try {
    const stored = await kv.getJson<Stored>(`shop:${g.session.uid}`)
    if (!stored) return json({ error: 'No shop yet', code: 'not_found' }, 404)
    return json(stored)
  } catch {
    return fail(502, 'Storage unavailable')
  }
}

/** Save a new copy. Refuses to overwrite a newer copy unless force is set. */
export async function PUT(req: Request) {
  const g = guard(req)
  if (g.res) return g.res
  if (rateLimited(req, 'shop', 60)) return fail(429, 'Too many saves')
  const body = await readJson<{ shop?: unknown; baseVersion?: unknown; force?: unknown }>(req, MAX_BYTES)
  if (!body) return fail(413, 'Shop too large or malformed')
  if (!validShop(body.shop)) return fail(400, 'Bad shop data')
  const base = typeof body.baseVersion === 'number' ? body.baseVersion : 0
  const key = `shop:${g.session.uid}`
  try {
    const stored = await kv.getJson<Stored>(key)
    const current = stored?.version ?? 0
    if (stored && current > base && body.force !== true) {
      return json({ ...stored, code: 'conflict' }, 409)
    }
    const next: Stored = { version: current + 1, updatedAt: Date.now(), shop: body.shop }
    await kv.setJson(key, next)
    return json({ version: next.version, updatedAt: next.updatedAt })
  } catch {
    return fail(502, 'Storage unavailable')
  }
}
