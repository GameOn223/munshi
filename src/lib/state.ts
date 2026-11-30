import { effect, signal } from '@preact/signals'
import type { Pending, Turn, View } from '../shared/agent'
import { isLang, type CallOutcome, type Lang } from '../shared/lang'
import type { EntryKind, Shop } from '../shared/model'
import { emptyShop } from '../shared/seed'

// Only the language preference is kept in the browser. The khata itself lives
// in the database; this tab just holds the copy the server last sent.
const LANG_KEY = 'munshi.lang'

export type Mode = 'demo' | 'account'
export interface AccountInfo {
  phone: string
  shopName: string
}

export function isShop(s: unknown): s is Shop {
  const v = s as Shop
  return Boolean(v && v.version === 1 && Array.isArray(v.customers) && Array.isArray(v.items) && Array.isArray(v.entries))
}

/** null means the owner hasn't picked demo or an account yet. */
export const mode = signal<Mode | null>(null)
export const account = signal<AccountInfo | null>(null)
/** False until the server has said who this browser is. */
export const loaded = signal(false)

function initialLang(): Lang | null {
  try {
    const v = localStorage.getItem(LANG_KEY)
    return isLang(v) ? v : null
  } catch {
    return null
  }
}

export const shop = signal<Shop>(emptyShop(''))
export const lang = signal<Lang | null>(initialLang())

// Clear khata copies that older versions of the app kept in the browser.
try {
  for (const k of Object.keys(localStorage)) {
    if (/^munshi\.(shop|base|dirty|mode|account)/.test(k)) localStorage.removeItem(k)
  }
} catch {
  /* storage blocked */
}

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
export type KhataTab = 'entries' | 'customers' | 'stock'
/** Which ledger tab is open; other screens can jump straight to one. */
export const khataTab = signal<KhataTab>('entries')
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
