// Signed session cookie and PIN hashing. Uses only node:crypto.

import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

export const COOKIE = 'munshi_session'
export const USER_MAX_AGE = 30 * 24 * 60 * 60
export const DEMO_MAX_AGE = 7 * 24 * 60 * 60

/** Who this browser is: an owner's shop, or a throwaway demo shop. */
export interface Session {
  sid: string
  kind: 'user' | 'demo'
  uid?: string
  phone?: string
  exp: number
}

let fallbackSecret: string | null = null

/**
 * The key that signs session cookies. Without a long enough AUTH_SECRET we make
 * one per process, so the app still runs with no setup; sessions then end
 * whenever the server restarts.
 */
export function authSecret(env = process.env): string {
  const s = env.AUTH_SECRET
  if (s && s.length >= 32) return s
  if (!fallbackSecret) {
    fallbackSecret = randomBytes(32).toString('base64url')
    console.warn('AUTH_SECRET not set or too short: using a temporary secret; sessions reset on restart')
  }
  return fallbackSecret
}

const b64url = (buf: Buffer) => buf.toString('base64url')

function sign(payload: string, secret: string) {
  return b64url(createHmac('sha256', secret).update(payload).digest())
}

export function makeToken(
  session: Omit<Session, 'exp'>,
  secret: string,
  maxAgeSeconds: number,
  now = Date.now(),
): string {
  const payload = b64url(Buffer.from(JSON.stringify({ ...session, exp: now + maxAgeSeconds * 1000 })))
  return `${payload}.${sign(payload, secret)}`
}

export function readToken(token: string | undefined, secret: string, now = Date.now()): Session | null {
  if (!token) return null
  const [payload, sig] = token.split('.')
  if (!payload || !sig) return null
  const expected = Buffer.from(sign(payload, secret))
  const given = Buffer.from(sig)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
  try {
    const s = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Session
    if (typeof s.sid !== 'string' || (s.kind !== 'user' && s.kind !== 'demo') || typeof s.exp !== 'number') return null
    if (s.kind === 'user' && (typeof s.uid !== 'string' || typeof s.phone !== 'string')) return null
    return s.exp > now ? s : null
  } catch {
    return null
  }
}

/**
 * Browsers drop Secure cookies over plain http (a Docker box on a LAN IP), so
 * Secure is set only when the request came over HTTPS. Vercel always sends
 * x-forwarded-proto: https.
 */
export function isHttps(req: Request): boolean {
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase()
  if (proto) return proto === 'https'
  try {
    return new URL(req.url).protocol === 'https:'
  } catch {
    return false
  }
}

function attrs(req: Request) {
  return `HttpOnly;${isHttps(req) ? ' Secure;' : ''} SameSite=Lax; Path=/`
}

export function sessionCookie(token: string, maxAgeSeconds: number, req: Request) {
  return `${COOKIE}=${token}; ${attrs(req)}; Max-Age=${maxAgeSeconds}`
}

export function clearCookie(req: Request) {
  return `${COOKIE}=; ${attrs(req)}; Max-Age=0`
}

export function cookieValue(req: Request, name = COOKIE): string | undefined {
  const header = req.headers.get('cookie')
  if (!header) return undefined
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=')
    if (k === name) return rest.join('=')
  }
  return undefined
}

export function currentSession(req: Request): Session | null {
  return readToken(cookieValue(req), authSecret())
}

function scryptAsync(pin: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(pin, salt, 32, (err, key) => (err ? reject(err) : resolve(key))),
  )
}

export async function hashPin(pin: string): Promise<{ salt: string; hash: string }> {
  const salt = randomBytes(16)
  const hash = await scryptAsync(pin, salt)
  return { salt: salt.toString('base64'), hash: hash.toString('base64') }
}

export async function checkPin(pin: string, salt: string, hash: string): Promise<boolean> {
  const expected = Buffer.from(hash, 'base64')
  const actual = await scryptAsync(pin, Buffer.from(salt, 'base64'))
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

/** Indian mobile number: 10 digits starting 6-9, with an optional 91 or 0 in front. */
export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null
  let d = String(raw).replace(/\D/g, '')
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2)
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  return /^[6-9]\d{9}$/.test(d) ? d : null
}

export function validPin(raw: unknown): raw is string {
  return typeof raw === 'string' && /^\d{4}$/.test(raw)
}

export function newId(prefix: 'u' | 's') {
  return `${prefix}_${randomBytes(9).toString('base64url')}`
}
