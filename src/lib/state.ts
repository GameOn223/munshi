import { effect, signal } from '@preact/signals'
import type { Pending, Turn, View } from '../shared/agent'
import { isLang, type CallOutcome, type Lang } from '../shared/lang'
import type { EntryKind, Shop } from '../shared/model'
import { seedShop } from '../shared/seed'

const SHOP_KEY = 'munshi.shop.v1'
const LANG_KEY = 'munshi.lang'

function initialShop(): Shop {
  try {
    const raw = localStorage.getItem(SHOP_KEY)
    const saved = raw ? (JSON.parse(raw) as Shop) : null
    if (saved && saved.version === 1 && Array.isArray(saved.customers) && Array.isArray(saved.items)) return saved
  } catch {
    /* fall through to the demo shop */
  }
  return seedShop()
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
  try {
    localStorage.setItem(SHOP_KEY, JSON.stringify(shop.value))
  } catch {
    // Storage blocked or full: keep working in memory.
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
export type Overlay = null | 'help' | 'call' | 'lang'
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

export function resetDemo() {
  shop.value = seedShop()
  pending.value = null
  view.value = { type: 'none' }
  reply.value = ''
  transcript.value = ''
  history.length = 0
}
