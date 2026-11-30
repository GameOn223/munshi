// Accounts and cloud backup. The phone stays the working copy (fast, works
// offline); every change is pushed to the account a moment later, and a newer
// copy from another phone is pulled in when this one has nothing unsaved.

import { effect, signal } from '@preact/signals'
import type { Shop } from '../shared/model'
import { emptyShop, seedShop } from '../shared/seed'
import {
  account,
  clearConversation,
  DEMO_KEY,
  isShop,
  mode,
  shop,
  shopStorageKey,
  useShopStorage,
  type AccountInfo,
} from './state'

export type SyncState = 'idle' | 'saving' | 'saved' | 'offline' | 'error'
export const syncState = signal<SyncState>('idle')
/** null until we know whether this server has accounts set up. */
export const accountsAvailable = signal<boolean | null>(null)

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

const baseKey = (phone: string) => `munshi.base.u.${phone}`
const dirtyKey = (phone: string) => `munshi.dirty.u.${phone}`

let baseVersion = 0
let dirty = false
let quiet = false
let lastSeen: Shop | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let pushing = false

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false

function store(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    /* ignore */
  }
}

function loadSyncMeta(phone: string) {
  try {
    baseVersion = Number(localStorage.getItem(baseKey(phone)) ?? 0) || 0
    dirty = localStorage.getItem(dirtyKey(phone)) === '1'
  } catch {
    baseVersion = 0
    dirty = false
  }
}

function setDirty(v: boolean) {
  dirty = v
  const phone = account.value?.phone
  if (phone) store(dirtyKey(phone), v ? '1' : null)
}

function setBase(v: number) {
  baseVersion = v
  const phone = account.value?.phone
  if (phone) store(baseKey(phone), String(v))
}

/** Change the shop without it counting as an owner edit. */
function silently(fn: () => void) {
  quiet = true
  try {
    fn()
  } finally {
    lastSeen = shop.peek()
    quiet = false
  }
}

// Any owner change in account mode gets queued for upload.
effect(() => {
  const s = shop.value
  if (quiet || s === lastSeen) return
  lastSeen = s
  if (mode.peek() !== 'account' || !account.peek()) return
  setDirty(true)
  schedulePush()
})

function schedulePush(delay = 1500) {
  clearTimeout(timer)
  timer = setTimeout(() => void push(), delay)
}

async function push(force = false): Promise<void> {
  if (!account.value || pushing) return
  if (isOffline()) {
    syncState.value = 'offline'
    return
  }
  pushing = true
  syncState.value = 'saving'
  const snapshot = shop.value
  try {
    const res = await fetch('/api/shop', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ shop: snapshot, baseVersion, force }),
      signal: AbortSignal.timeout(12000),
    })
    if (res.status === 409) {
      const remote = (await res.json()) as { version: number; shop: Shop }
      pushing = false
      if (!dirty && isShop(remote.shop)) {
        silently(() => (shop.value = remote.shop))
        setBase(remote.version)
        syncState.value = 'saved'
        return
      }
      // Both changed: the edit made on this phone just now wins.
      return push(true)
    }
    if (res.status === 401) {
      syncState.value = 'error'
      return
    }
    if (!res.ok) throw new Error(String(res.status))
    const { version } = (await res.json()) as { version: number }
    setBase(version)
    if (shop.value === snapshot) setDirty(false)
    else schedulePush()
    syncState.value = 'saved'
  } catch {
    syncState.value = isOffline() ? 'offline' : 'error'
    schedulePush(15000)
  } finally {
    pushing = false
  }
}

async function pull(): Promise<void> {
  if (!account.value) return
  try {
    const res = await fetch('/api/shop', { signal: AbortSignal.timeout(10000) })
    if (res.status === 404) return void (dirty ? push() : undefined)
    if (!res.ok) throw new Error(String(res.status))
    const remote = (await res.json()) as { version: number; shop: Shop }
    if (remote.version > baseVersion && !dirty && isShop(remote.shop)) {
      silently(() => (shop.value = remote.shop))
      setBase(remote.version)
      syncState.value = 'saved'
    } else if (dirty) {
      await push()
    } else {
      syncState.value = 'saved'
    }
  } catch {
    syncState.value = isOffline() ? 'offline' : 'error'
  }
}

function adopt(user: AccountInfo) {
  account.value = user
  loadSyncMeta(user.phone)
  silently(() => useShopStorage(shopStorageKey(user.phone), () => emptyShop(user.shopName)))
  clearConversation()
  mode.value = 'account'
}

/** Called once on app start. */
export async function initAccount() {
  lastSeen = shop.peek()
  if (account.value) loadSyncMeta(account.value.phone)
  try {
    const res = await fetch('/api/auth', { signal: AbortSignal.timeout(8000) })
    if (res.status === 503) {
      accountsAvailable.value = false
      return
    }
    accountsAvailable.value = true
    if (res.ok) {
      const { user } = (await res.json()) as { user: AccountInfo }
      if (mode.value === 'demo') return
      if (account.value?.phone !== user.phone || mode.value !== 'account') adopt(user)
      await pull()
    } else if (res.status === 401 && mode.value === 'account') {
      // Session ended; keep the local copy and ask for the PIN again.
      mode.value = null
      account.value = null
    }
  } catch {
    if (mode.value === 'account') syncState.value = 'offline'
  }
}

async function authCall(body: Record<string, unknown>): Promise<{ user?: AccountInfo; error?: AuthError; attemptsLeft?: number }> {
  let res: Response
  try {
    res = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    })
  } catch {
    return { error: 'network' }
  }
  const data = (await res.json().catch(() => ({}))) as { user?: AccountInfo; code?: string; attemptsLeft?: number }
  if (res.ok && data.user) return { user: data.user }
  if (res.status === 503) accountsAvailable.value = false
  const known: AuthError[] = ['bad_phone', 'bad_pin', 'exists', 'wrong_pin', 'locked', 'not_found', 'not_configured', 'busy']
  const code = known.find((k) => k === data.code) ?? 'generic'
  return { error: code, attemptsLeft: data.attemptsLeft }
}

export async function signup(phone: string, pin: string, shopName: string) {
  const r = await authCall({ action: 'signup', phone, pin, shopName })
  if (r.user) {
    adopt(r.user)
    await pull()
  }
  return r
}

export async function login(phone: string, pin: string) {
  const r = await authCall({ action: 'login', phone, pin })
  if (r.user) {
    adopt(r.user)
    await pull()
  }
  return r
}

export async function logout() {
  clearTimeout(timer)
  if (dirty) await push().catch(() => {})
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
  account.value = null
  mode.value = null
  syncState.value = 'idle'
  silently(() => useShopStorage(DEMO_KEY, seedShop))
  clearConversation()
}

export function enterDemo() {
  silently(() => useShopStorage(DEMO_KEY, seedShop))
  clearConversation()
  mode.value = 'demo'
}

export function exitDemo() {
  clearConversation()
  mode.value = null
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    if (mode.value === 'account' && dirty) void push()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || mode.value !== 'account') return
    void (dirty ? push() : pull())
  })
}
