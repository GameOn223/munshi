// Neon Postgres: the only place a khata lives. Uses Neon's HTTP driver, so a
// cold serverless function makes no TCP connection before its first query.

import { neon } from '@neondatabase/serverless'
import type { Shop } from '../../src/shared/model.js'
import { currentSession } from './session.js'

export interface ShopRecord {
  id: string
  kind: 'user' | 'demo'
  version: number
  shop: Shop
}

export interface UserRow {
  id: string
  phone: string
  pin_salt: string
  pin_hash: string
  shop_id: string
  failed_logins: number
  locked_until: string | Date | null
}

type Sql = ReturnType<typeof neon>

export class DbError extends Error {}

function dbUrl(env = process.env) {
  return env.DATABASE_URL || env.POSTGRES_URL || ''
}

/** True when a real Postgres database is configured. */
export function dbConfigured(): boolean {
  return Boolean(dbUrl())
}

/** Postgres when DATABASE_URL is set; otherwise a temporary in-memory store so the app runs with no setup. */
export function storageMode(): 'postgres' | 'memory' {
  return dbConfigured() ? 'postgres' : 'memory'
}

// ---------- in-memory store (no DATABASE_URL) ----------

interface MemShop {
  id: string
  kind: 'user' | 'demo'
  owner_id: string | null
  data: Shop
  version: number
  expires_at: number | null
}

const mem = { shops: new Map<string, MemShop>(), users: new Map<string, UserRow>() }
let warned = false

function memory() {
  if (!warned) {
    warned = true
    console.warn('DATABASE_URL not set: using temporary in-memory storage; data resets on restart')
  }
  return mem
}

if (!dbConfigured()) memory()

/** Test helper: empty the in-memory store. */
export function resetMemoryStore() {
  mem.shops.clear()
  mem.users.clear()
}

const live = (s: MemShop | undefined) => (s && (!s.expires_at || s.expires_at > Date.now()) ? s : undefined)

let client: Sql | null = null
let clientUrl = ''
let ready: Promise<void> | null = null

function db(): Sql {
  const url = dbUrl()
  if (!url) throw new DbError('Database is not configured')
  if (!client || clientUrl !== url) {
    client = neon(url)
    clientUrl = url
    ready = null
  }
  return client
}

type Row = Record<string, unknown>

async function rows(query: Promise<unknown>): Promise<Row[]> {
  const result = await query
  return Array.isArray(result) ? (result as Row[]) : []
}

/** Create the tables on first use. Runs once per warm function instance. */
export function ensureSchema(): Promise<void> {
  const sql = db()
  if (!ready) {
    ready = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS shops (
        id text PRIMARY KEY,
        kind text NOT NULL CHECK (kind IN ('user', 'demo')),
        owner_id text,
        data jsonb NOT NULL,
        version int NOT NULL DEFAULT 1,
        updated_at timestamptz NOT NULL DEFAULT now(),
        expires_at timestamptz
      )`
      await sql`CREATE TABLE IF NOT EXISTS users (
        id text PRIMARY KEY,
        phone text UNIQUE NOT NULL,
        pin_salt text NOT NULL,
        pin_hash text NOT NULL,
        shop_id text NOT NULL,
        failed_logins int NOT NULL DEFAULT 0,
        locked_until timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      )`
      await sql`CREATE INDEX IF NOT EXISTS shops_expires_idx ON shops (expires_at) WHERE expires_at IS NOT NULL`
    })().catch((err) => {
      ready = null
      throw err
    })
  }
  return ready
}

function parseData(v: unknown): Shop {
  return (typeof v === 'string' ? JSON.parse(v) : v) as Shop
}

export async function getShop(id: string): Promise<ShopRecord | null> {
  if (storageMode() === 'memory') {
    const s = live(memory().shops.get(id))
    return s ? { id: s.id, kind: s.kind, version: s.version, shop: structuredClone(s.data) } : null
  }
  await ensureSchema()
  const [r] = await rows(
    db()`SELECT id, kind, version, data FROM shops WHERE id = ${id} AND (expires_at IS NULL OR expires_at > now())`,
  )
  if (!r) return null
  return { id: String(r.id), kind: r.kind === 'demo' ? 'demo' : 'user', version: Number(r.version), shop: parseData(r.data) }
}

/** Optimistic write: only succeeds if nobody saved since `expectedVersion`. */
export async function saveShop(id: string, shop: Shop, expectedVersion: number): Promise<number | null> {
  if (storageMode() === 'memory') {
    const s = live(memory().shops.get(id))
    if (!s || s.version !== expectedVersion) return null
    s.data = structuredClone(shop)
    s.version += 1
    return s.version
  }
  await ensureSchema()
  const [r] = await rows(
    db()`UPDATE shops SET data = ${JSON.stringify(shop)}::jsonb, version = version + 1, updated_at = now()
      WHERE id = ${id} AND version = ${expectedVersion} RETURNING version`,
  )
  return r ? Number(r.version) : null
}

export async function createShop(
  id: string,
  kind: 'user' | 'demo',
  shop: Shop,
  ownerId: string | null,
  expiresInDays: number | null,
): Promise<void> {
  if (storageMode() === 'memory') {
    const expires_at = expiresInDays ? Date.now() + expiresInDays * 86_400_000 : null
    memory().shops.set(id, { id, kind, owner_id: ownerId, data: structuredClone(shop), version: 1, expires_at })
    return
  }
  await ensureSchema()
  const expires = expiresInDays ? new Date(Date.now() + expiresInDays * 86_400_000).toISOString() : null
  await db()`INSERT INTO shops (id, kind, owner_id, data, expires_at)
    VALUES (${id}, ${kind}, ${ownerId}, ${JSON.stringify(shop)}::jsonb, ${expires})`
}

export async function deleteShop(id: string): Promise<void> {
  if (storageMode() === 'memory') return void memory().shops.delete(id)
  await db()`DELETE FROM shops WHERE id = ${id}`
}

/** Old demo shops go away on their own; this just tidies up now and then. */
export async function purgeExpiredDemos(): Promise<void> {
  if (storageMode() === 'memory') {
    for (const [k, s] of memory().shops) if (s.kind === 'demo' && !live(s)) memory().shops.delete(k)
    return
  }
  await ensureSchema()
  await db()`DELETE FROM shops WHERE kind = 'demo' AND expires_at < now()`
}

export async function findUser(phone: string): Promise<UserRow | null> {
  if (storageMode() === 'memory') {
    const u = memory().users.get(phone)
    return u ? { ...u } : null
  }
  await ensureSchema()
  const [r] = await rows(
    db()`SELECT id, phone, pin_salt, pin_hash, shop_id, failed_logins, locked_until FROM users WHERE phone = ${phone}`,
  )
  return (r as unknown as UserRow) ?? null
}

/** Claims the phone number atomically. Resolves false if it is already taken. */
export async function insertUser(u: { id: string; phone: string; salt: string; hash: string; shopId: string }): Promise<boolean> {
  if (storageMode() === 'memory') {
    const users = memory().users
    if (users.has(u.phone)) return false
    users.set(u.phone, {
      id: u.id,
      phone: u.phone,
      pin_salt: u.salt,
      pin_hash: u.hash,
      shop_id: u.shopId,
      failed_logins: 0,
      locked_until: null,
    })
    return true
  }
  await ensureSchema()
  const r = await rows(
    db()`INSERT INTO users (id, phone, pin_salt, pin_hash, shop_id)
      VALUES (${u.id}, ${u.phone}, ${u.salt}, ${u.hash}, ${u.shopId})
      ON CONFLICT (phone) DO NOTHING RETURNING id`,
  )
  return r.length > 0
}

export async function deleteUser(id: string): Promise<void> {
  if (storageMode() === 'memory') {
    for (const [k, u] of memory().users) if (u.id === id) memory().users.delete(k)
    return
  }
  await db()`DELETE FROM users WHERE id = ${id}`
}

export async function setLoginFailures(phone: string, failed: number, lockedUntil: Date | null): Promise<void> {
  if (storageMode() === 'memory') {
    const u = memory().users.get(phone)
    if (u) Object.assign(u, { failed_logins: failed, locked_until: lockedUntil ? lockedUntil.toISOString() : null })
    return
  }
  await db()`UPDATE users SET failed_logins = ${failed}, locked_until = ${lockedUntil ? lockedUntil.toISOString() : null}
    WHERE phone = ${phone}`
}

/** The shop this browser's session points at, or null. */
export async function loadShopForRequest(req: Request): Promise<ShopRecord | null> {
  const session = currentSession(req)
  if (!session) return null
  const rec = await getShop(session.sid)
  return rec && rec.kind === session.kind ? rec : null
}
