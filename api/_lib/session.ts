// Signed session cookie and PIN hashing. Uses only node:crypto.

import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

export const COOKIE = 'munshi_session'
const MAX_AGE = 30 * 24 * 60 * 60

export interface Session {
  uid: string
  phone: string
  exp: number
}

export function authSecret(env = process.env): string | null {
  const s = env.AUTH_SECRET
  return s && s.length >= 32 ? s : null
}

const b64url = (buf: Buffer) => buf.toString('base64url')

function sign(payload: string, secret: string) {
  return b64url(createHmac('sha256', secret).update(payload).digest())
}

export function makeToken(uid: string, phone: string, secret: string, now = Date.now()): string {
  const payload = b64url(Buffer.from(JSON.stringify({ uid, phone, exp: now + MAX_AGE * 1000 })))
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
    if (typeof s.uid !== 'string' || typeof s.phone !== 'string' || typeof s.exp !== 'number') return null
    return s.exp > now ? s : null
  } catch {
    return null
  }
}

export function sessionCookie(token: string) {
  return `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${MAX_AGE}`
}

export function clearCookie() {
  return `${COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`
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
  const secret = authSecret()
  return secret ? readToken(cookieValue(req), secret) : null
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

export function newId() {
  return `u_${randomBytes(9).toString('base64url')}`
}
