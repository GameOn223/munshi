import { STOCK_MODES, UNITS, type Unit } from '../src/shared/lang.js'
import { applyMutation, normalizePhone, type Mutation, type Op } from '../src/shared/ledger.js'
import type { Customer, Item, Shop } from '../src/shared/model.js'
import { seedShop } from '../src/shared/seed.js'
import { getShop, loadShopForRequest, saveShop, storageMode, type ShopRecord } from './_lib/db.js'
import { fail, json, rateLimited, readJson } from './_lib/http.js'

const MAX_MUTATIONS = 20

async function guard(req: Request): Promise<{ res: Response } | { rec: ShopRecord }> {
  const rec = await loadShopForRequest(req)
  if (!rec) return { res: json({ error: 'Not signed in', code: 'signed_out', storage: storageMode() }, 401) }
  return { rec }
}

/** The khata for this session, from storage. */
export async function GET(req: Request) {
  try {
    const g = await guard(req)
    if ('res' in g) return g.res
    return json({ shop: g.rec.shop, version: g.rec.version, kind: g.rec.kind, storage: storageMode() })
  } catch (e) {
    console.error('shop load failed', e)
    return fail(502, 'Database unavailable')
  }
}

/**
 * Manual changes from the app. The phone sends changes, never a whole shop:
 * the server applies them with the shared ledger code, so balances can't be
 * written directly.
 */
export async function POST(req: Request) {
  if (rateLimited(req, 'shop', 90)) return fail(429, 'Too many changes')
  const body = await readJson<{ mutations?: unknown; action?: unknown }>(req, 64_000)
  if (!body) return fail(413, 'Request too large or malformed')
  try {
    const g = await guard(req)
    if ('res' in g) return g.res

    if (body.action === 'reset_demo') {
      if (g.rec.kind !== 'demo') return fail(403, 'Only the demo can be reset')
      return await saveWithRetry(g.rec, () => seedShop())
    }

    if (!Array.isArray(body.mutations) || !body.mutations.length || body.mutations.length > MAX_MUTATIONS) {
      return fail(400, 'Expected 1 to 20 changes')
    }
    const mutations = body.mutations.map(clean)
    if (mutations.some((m) => m === null)) return fail(400, 'Unknown or malformed change')
    const now = Date.now()
    return await saveWithRetry(g.rec, (shop) =>
      (mutations as Mutation[]).reduce((s, m) => applyMutation(s, m, now), shop),
    )
  } catch (e) {
    if (e instanceof BadChange) return fail(400, e.message)
    console.error('shop save failed', e)
    return fail(502, 'Database unavailable')
  }
}

class BadChange extends Error {}

/** Apply on the latest copy; if someone saved in between, reload and apply again. */
async function saveWithRetry(start: ShopRecord, change: (shop: Shop) => Shop): Promise<Response> {
  let rec: ShopRecord | null = start
  for (let attempt = 0; attempt < 3 && rec; attempt++) {
    let next: Shop
    try {
      next = change(rec.shop)
    } catch (e) {
      throw new BadChange(e instanceof Error ? e.message : 'Change could not be applied')
    }
    const version = await saveShop(rec.id, next, rec.version)
    if (version !== null) return json({ shop: next, version })
    rec = await getShop(rec.id)
  }
  return fail(409, 'The khata changed at the same time; try again')
}

// ---------- validation: rebuild every change from known fields only ----------

const str = (v: unknown, max = 60) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
const id = (v: unknown) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : undefined)
const num = (v: unknown, min = 0) => (typeof v === 'number' && Number.isFinite(v) && v >= min ? Math.round(v * 100) / 100 : undefined)
const unit = (v: unknown) => UNITS.find((u) => u === v) as Unit | undefined
const UPI = /^[a-z0-9._-]{2,64}@[a-z][a-z0-9.-]{1,32}$/

function cleanOp(raw: unknown): Op | null {
  const o = (raw ?? {}) as Record<string, unknown>
  switch (o.kind) {
    case 'credit':
    case 'payment': {
      const amount = num(o.amount, 0.01)
      if (!amount) return null
      const op: Op = { kind: o.kind, amount, customerId: id(o.customerId), newCustomer: str(o.newCustomer, 40) }
      if (!op.customerId && !op.newCustomer) return null
      if (o.kind === 'credit') {
        op.itemId = id(o.itemId)
        op.qty = num(o.qty, 0.001)
      }
      return op
    }
    case 'sale': {
      const amount = num(o.amount, 0.01)
      return amount ? { kind: 'sale', amount, itemId: id(o.itemId), qty: num(o.qty, 0.001) } : null
    }
    case 'expense': {
      const amount = num(o.amount, 0.01)
      return amount ? { kind: 'expense', amount, note: str(o.note, 80) } : null
    }
    case 'stock': {
      const itemId = id(o.itemId)
      const mode = STOCK_MODES.find((m) => m === o.mode)
      return itemId && mode ? { kind: 'stock', itemId, mode, qty: num(o.qty) } : null
    }
    default:
      return null
  }
}

function cleanItem(raw: unknown): Item | null {
  const i = (raw ?? {}) as Record<string, unknown>
  const name = str(i.name, 40)
  const u = unit(i.unit)
  const itemId = id(i.id)
  if (!name || !u || !itemId) return null
  const native = (i.native ?? {}) as Record<string, unknown>
  return {
    id: itemId,
    name,
    native: { en: str(native.en, 40) ?? name, hi: str(native.hi, 40) ?? name, gu: str(native.gu, 40) ?? name },
    aliases: (Array.isArray(i.aliases) ? i.aliases : [])
      .map((a) => str(a, 40))
      .filter((a): a is string => Boolean(a))
      .slice(0, 10),
    unit: u,
    stock: num(i.stock) ?? 0,
    lowAt: num(i.lowAt) ?? 2,
    price: num(i.price) ?? 0,
    icon: str(i.icon, 4) ?? '📦',
  }
}

function cleanCustomer(raw: unknown): Customer | null {
  const c = (raw ?? {}) as Record<string, unknown>
  const name = str(c.name, 40)
  const customerId = id(c.id)
  if (!name || !customerId) return null
  const phone = typeof c.phone === 'string' ? normalizePhone(c.phone) : null
  return {
    id: customerId,
    name,
    native: {},
    gender: 'x',
    aliases: [name.toLowerCase()],
    // Balances only ever come from entries.
    balance: 0,
    phone: phone ?? undefined,
  }
}

function clean(raw: unknown): Mutation | null {
  const m = (raw ?? {}) as Record<string, unknown>
  switch (m.type) {
    case 'apply': {
      const op = cleanOp(m.op)
      // The phone can only add manual entries; voice entries are saved by the agent.
      return op ? { type: 'apply', op, meta: { via: 'manual' } } : null
    }
    case 'edit_entry': {
      const entryId = id(m.entryId)
      const op = cleanOp(m.op)
      return entryId && op ? { type: 'edit_entry', entryId, op } : null
    }
    case 'delete_entry': {
      const entryId = id(m.entryId)
      return entryId ? { type: 'delete_entry', entryId } : null
    }
    case 'log_cancel':
      return { type: 'log_cancel' }
    case 'alias': {
      const target = m.target === 'item' || m.target === 'customer' ? m.target : null
      const targetId = id(m.id)
      const alias = str(m.alias, 40)
      return target && targetId && alias ? { type: 'alias', target, id: targetId, alias } : null
    }
    case 'promise': {
      const customerId = id(m.customerId)
      const due = num(m.due)
      return customerId && due ? { type: 'promise', customerId, due } : null
    }
    case 'add_item': {
      const item = cleanItem(m.item)
      return item ? { type: 'add_item', item } : null
    }
    case 'add_customer': {
      const customer = cleanCustomer(m.customer)
      return customer ? { type: 'add_customer', customer } : null
    }
    case 'update_customer': {
      const customerId = id(m.customerId)
      const p = (m.patch ?? {}) as Record<string, unknown>
      if (!customerId) return null
      const patch: Partial<Pick<Customer, 'phone' | 'name' | 'remindersOff'>> = {}
      if ('phone' in p) {
        const phone = typeof p.phone === 'string' && p.phone ? normalizePhone(p.phone) : null
        if (p.phone && !phone) return null
        patch.phone = phone ?? undefined
      }
      if (str(p.name, 40)) patch.name = str(p.name, 40)
      if (typeof p.remindersOff === 'boolean') patch.remindersOff = p.remindersOff
      return { type: 'update_customer', customerId, patch }
    }
    case 'update_item': {
      const itemId = id(m.itemId)
      const p = (m.patch ?? {}) as Record<string, unknown>
      if (!itemId) return null
      const patch: Partial<Pick<Item, 'price' | 'lowAt' | 'unit'>> = {}
      if (num(p.price) !== undefined) patch.price = num(p.price)
      if (num(p.lowAt) !== undefined) patch.lowAt = num(p.lowAt)
      if (unit(p.unit)) patch.unit = unit(p.unit)
      return { type: 'update_item', itemId, patch }
    }
    case 'update_shop': {
      const p = (m.patch ?? {}) as Record<string, unknown>
      const patch: Partial<Pick<Shop, 'upi' | 'name'>> = {}
      if (str(p.name, 40)) patch.name = str(p.name, 40)
      if ('upi' in p) {
        const upi = typeof p.upi === 'string' ? p.upi.trim().toLowerCase() : ''
        if (upi && !UPI.test(upi)) return null
        patch.upi = upi || undefined
      }
      return { type: 'update_shop', patch }
    }
    case 'reminded': {
      const customerId = id(m.customerId)
      return customerId ? { type: 'reminded', customerId } : null
    }
    default:
      return null
  }
}
