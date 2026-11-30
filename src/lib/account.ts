// Sessions and saving. The server's database is the only real copy of the
// khata: this module asks it who we are, sends every change to it, and shows
// whatever it saved.

import { signal } from '@preact/signals'
import { applyMutation, type Mutation } from '../shared/ledger'
import type { Shop } from '../shared/model'
import { emptyShop } from '../shared/seed'
import { byLang } from './i18n'
import { account, clearConversation, isShop, lang, loaded, mode, shop, showToast, type AccountInfo } from './state'

export type SyncState = 'idle' | 'saving' | 'saved' | 'offline' | 'error'
export const syncState = signal<SyncState>('idle')
/** Where the server keeps data. 'memory' means it is lost when the server restarts. */
export const storage = signal<'postgres' | 'memory' | null>(null)

function noteStorage(data: { storage?: unknown }) {
  if (data.storage === 'postgres' || data.storage === 'memory') storage.value = data.storage
}

export type AuthError =
  | 'bad_phone'
  | 'bad_pin'
  | 'exists'
  | 'wrong_pin'
  | 'locked'
  | 'not_found'
  | 'not_configured'
  | 'busy'
  | 'network'
  | 'generic'

interface SessionPayload {
  kind: 'user' | 'demo'
  user?: AccountInfo
  shop: Shop
  version: number
}

let version = 0
let queue: Promise<unknown> = Promise.resolve()

const SAVE_FAILED = byLang({
  en: "Couldn't save. Check the internet and try again.",
  hi: 'सेव नहीं हुआ। इंटरनेट देखकर फिर कोशिश कीजिए।',
  gu: 'સેવ ન થયું. ઇન્ટરનેટ જોઈને ફરી પ્રયત્ન કરો.',
  mr: 'सेव्ह झालं नाही. इंटरनेट बघून पुन्हा प्रयत्न करा.',
  bn: 'সেভ হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।',
  ta: 'சேமிக்க முடியவில்லை. இணையத்தைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.',
  te: 'సేవ్ కాలేదు. ఇంటర్నెట్ చూసి మళ్ళీ ప్రయత్నించండి.',
  kn: 'ಉಳಿಸಲಾಗಲಿಲ್ಲ. ಇಂಟರ್ನೆಟ್ ನೋಡಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
  ml: 'സേവ് ആയില്ല. ഇന്റർനെറ്റ് നോക്കി വീണ്ടും ശ്രമിക്കൂ.',
  pa: 'ਸੇਵ ਨਹੀਂ ਹੋਇਆ। ਇੰਟਰਨੈੱਟ ਵੇਖ ਕੇ ਫਿਰ ਕੋਸ਼ਿਸ਼ ਕਰੋ।',
  or: 'ସେଭ ହେଲା ନାହିଁ। ଇଣ୍ଟରନେଟ ଦେଖି ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।',
})

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false

function adopt(p: SessionPayload) {
  if (!isShop(p.shop)) return
  shop.value = p.shop
  version = p.version
  account.value = p.kind === 'user' && p.user ? p.user : null
  mode.value = p.kind === 'user' ? 'account' : 'demo'
  syncState.value = 'saved'
  clearConversation()
}

function signedOut() {
  account.value = null
  mode.value = null
  shop.value = emptyShop('')
  version = 0
  syncState.value = 'idle'
  clearConversation()
}

/** The controller calls this with the shop the agent just saved. */
export function setServerShop(next: Shop, v: number) {
  if (!isShop(next)) return
  shop.value = next
  version = v
  syncState.value = 'saved'
}

/** Called once on app start. */
export async function initAccount() {
  try {
    const res = await fetch('/api/auth', { signal: AbortSignal.timeout(10000) })
    const data = (await res.json().catch(() => ({}))) as SessionPayload & { storage?: unknown }
    noteStorage(data)
    if (res.ok) adopt(data)
  } catch {
    syncState.value = 'offline'
  } finally {
    loaded.value = true
  }
}

async function authCall(
  body: Record<string, unknown>,
): Promise<{ payload?: SessionPayload; error?: AuthError; attemptsLeft?: number }> {
  let res: Response
  try {
    res = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    })
  } catch {
    return { error: 'network' }
  }
  const data = (await res.json().catch(() => ({}))) as Partial<SessionPayload> & {
    code?: string
    attemptsLeft?: number
    storage?: unknown
  }
  noteStorage(data)
  if (res.ok && data.shop) return { payload: data as SessionPayload }
  const known: AuthError[] = ['bad_phone', 'bad_pin', 'exists', 'wrong_pin', 'locked', 'not_found', 'not_configured', 'busy']
  const code = known.find((k) => k === data.code) ?? 'generic'
  return { error: code, attemptsLeft: data.attemptsLeft }
}

export async function signup(phone: string, pin: string, shopName: string) {
  const r = await authCall({ action: 'signup', phone, pin, shopName })
  if (r.payload) adopt(r.payload)
  return r
}

export async function login(phone: string, pin: string) {
  const r = await authCall({ action: 'login', phone, pin })
  if (r.payload) adopt(r.payload)
  return r
}

/** Starts a fresh demo shop on the server, kept for 7 days. */
export async function enterDemo() {
  const r = await authCall({ action: 'demo' })
  if (r.payload) adopt(r.payload)
  return r
}

export async function logout() {
  try {
    await fetch('/api/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
      signal: AbortSignal.timeout(8000),
    })
  } catch {
    /* the cookie expires on its own */
  }
  signedOut()
}

export const exitDemo = logout

async function refetch() {
  try {
    const res = await fetch('/api/shop', { signal: AbortSignal.timeout(10000) })
    if (!res.ok) return
    const data = (await res.json()) as { shop: Shop; version: number }
    setServerShop(data.shop, data.version)
  } catch {
    /* keep what we have */
  }
}

async function postShop(body: Record<string, unknown>): Promise<boolean> {
  if (isOffline()) {
    syncState.value = 'offline'
    return false
  }
  syncState.value = 'saving'
  try {
    const res = await fetch('/api/shop', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    })
    if (res.status === 401) {
      signedOut()
      return false
    }
    if (!res.ok) throw new Error(String(res.status))
    const data = (await res.json()) as { shop: Shop; version: number }
    setServerShop(data.shop, data.version)
    return true
  } catch {
    syncState.value = isOffline() ? 'offline' : 'error'
    return false
  }
}

/**
 * Save changes made by hand. The screen updates right away, then shows exactly
 * what the server saved; if saving fails, the server's copy is shown again.
 */
export function commit(mutations: Mutation[]): Promise<boolean> {
  if (!mutations.length) return Promise.resolve(true)
  try {
    const now = Date.now()
    shop.value = mutations.reduce((s, m) => applyMutation(s, m, now), shop.value)
  } catch {
    /* the server will decide */
  }
  const run = queue.then(async () => {
    const ok = await postShop({ mutations, baseVersion: version })
    if (!ok) {
      showToast(SAVE_FAILED[lang.value ?? 'hi'])
      await refetch()
    }
    return ok
  })
  queue = run.catch(() => false)
  return run
}

/** Put the demo shop back to its sample data. */
export async function resetDemoServer() {
  if (mode.value !== 'demo') return false
  clearConversation()
  const ok = await postShop({ action: 'reset_demo' })
  if (!ok) showToast(SAVE_FAILED[lang.value ?? 'hi'])
  return ok
}
