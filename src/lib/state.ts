import { effect, signal } from '@preact/signals'
import type { Pending, Turn, View } from '../shared/agent'
import { isLang, type CallOutcome, type Lang } from '../shared/lang'
import type { EntryKind, Shop } from '../shared/model'
import { emptyShop, seedShop } from '../shared/seed'

export const DEMO_KEY = 'munshi.shop.v1'
const LANG_KEY = 'munshi.lang'
const MODE_KEY = 'munshi.mode'
const ACCOUNT_KEY = 'munshi.account'

export type Mode = 'demo' | 'account'
export interface AccountInfo {
  phone: string
  shopName: string
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

export function isShop(s: unknown): s is Shop {
  const v = s as Shop
  return Boolean(v && v.version === 1 && Array.isArray(v.customers) && Array.isArray(v.items) && Array.isArray(v.entries))
}

/** Each signed-in phone gets its own local copy; the demo keeps the original key. */
export function shopStorageKey(phone?: string) {
  return phone ? `munshi.shop.u.${phone}` : DEMO_KEY
}

function initialMode(): Mode | null {
  try {
    const v = localStorage.getItem(MODE_KEY)
    return v === 'demo' || v === 'account' ? v : null
  } catch {
    return null
  }
}

const startMode = initialMode()
const startAccount = startMode === 'account' ? read<AccountInfo>(ACCOUNT_KEY) : null
let storageKey = startAccount ? shopStorageKey(startAccount.phone) : DEMO_KEY

function initialShop(): Shop {
  const saved = read<Shop>(storageKey)
  if (isShop(saved)) return saved
  return startAccount ? emptyShop(startAccount.shopName) : seedShop()
}

/** null means the owner hasn't picked demo or an account yet. */
export const mode = signal<Mode | null>(startMode === 'account' && !startAccount ? null : startMode)
export const account = signal<AccountInfo | null>(startAccount)

/** Point local persistence at another key and load whatever is saved there. */
export function useShopStorage(key: string, fallback: () => Shop) {
  storageKey = key
  const saved = read<Shop>(key)
  shop.value = isShop(saved) ? saved : fallback()
}

function initialLang(): Lang | null {
  try {
    const v = localStorage.getItem(LANG_KEY)
    return isLang(v) ? v : null
  } catch {
    return null
  }
}

export const shop = signal<Shop>(initialShop())
export const lang = signal<Lang | null>(initialLang())

effect(() => {
  const s = shop.value
  try {
    localStorage.setItem(storageKey, JSON.stringify(s))
  } catch {
    // Storage blocked or full: keep working in memory.
  }
})
effect(() => {
  try {
    if (mode.value) localStorage.setItem(MODE_KEY, mode.value)
    else localStorage.removeItem(MODE_KEY)
  } catch {
    /* ignore */
  }
})
effect(() => {
  try {
    if (account.value) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account.value))
    else localStorage.removeItem(ACCOUNT_KEY)
  } catch {
    /* ignore */
  }
})
effect(() => {
  try {
    if (lang.value) localStorage.setItem(LANG_KEY, lang.value)
  } catch {
    /* ignore */
  }
})

export type Phase = 'idle' | 'listening' | 'thinking'
export type Overlay = null | 'help' | 'call' | 'lang' | 'account'
export type Screen = 'home' | 'dashboard' | 'khata'

export const screen = signal<Screen>('home')
/** Open entry form: no entryId means a new entry. */
export const editor = signal<null | { entryId?: string; kind?: EntryKind }>(null)
export const toast = signal('')

let toastTimer: ReturnType<typeof setTimeout> | undefined
export function showToast(text: string) {
  toast.value = text
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = ''), 2200)
}

export interface CallLine {
  who: 'munshi' | 'customer'
  text: string
}

export interface CallState {
  customerId: string
  status: 'ringing' | 'speaking' | 'waiting' | 'thinking' | 'listening' | 'ended'
  lines: CallLine[]
  history: Turn[]
  startedAt: number
  outcome?: CallOutcome
}

export const phase = signal<Phase>('idle')
export const transcript = signal('')
export const reply = signal('')
export const view = signal<View>({ type: 'none' })
export const pending = signal<Pending | null>(null)
export const overlay = signal<Overlay>(null)
export const call = signal<CallState | null>(null)
export const typing = signal(false)
export const micBlocked = signal(false)
export const level = signal(0)
export const speaking = signal(false)
export const health = signal<{ llm: boolean; tts: boolean; stt: boolean } | null>(null)

/** Recent conversation sent with each request so the agent can follow up. */
export const history: Turn[] = []

/** Forget the current conversation (used when switching shops). */
export function clearConversation() {
  pending.value = null
  view.value = { type: 'none' }
  reply.value = ''
  transcript.value = ''
  history.length = 0
}

/** Restores the sample shop. Never touches a signed-in owner's real khata. */
export function resetDemo() {
  if (mode.value !== 'account') shop.value = seedShop()
  clearConversation()
}
