// Shared between the browser app and the API functions.

export const LANGS = ['en', 'hi', 'gu'] as const
export type Lang = (typeof LANGS)[number]

export const ACTION_TYPES = [
  'record_credit',
  'record_payment',
  'record_sale',
  'add_expense',
  'update_stock',
  'query',
  'remind_customer',
  'undo',
  'correct',
  'teach_alias',
  'confirm_yes',
  'confirm_no',
  'unknown',
] as const
export type ActionType = (typeof ACTION_TYPES)[number]

export const QUERY_TYPES = [
  'sales_today',
  'who_owes',
  'low_stock',
  'customer_balance',
  'item_stock',
  'daily_summary',
] as const
export type QueryType = (typeof QUERY_TYPES)[number]

export const STOCK_MODES = ['add', 'set', 'remove', 'low'] as const
export type StockMode = (typeof STOCK_MODES)[number]

export const UNITS = ['kg', 'packet', 'litre', 'dozen', 'piece'] as const
export type Unit = (typeof UNITS)[number]

export interface Action {
  type: ActionType
  customer: string | null
  item: string | null
  quantity: number | null
  unit: Unit | null
  amount: number | null
  amount_clear: boolean
  stock_mode: StockMode | null
  query: QueryType | null
  note: string | null
  alias: string | null
  options: string[]
}

export interface UnderstandResult {
  actions: Action[]
  lang: Lang
}

export const CALL_OUTCOMES = ['promise', 'paid', 'refused', 'unclear'] as const
export type CallOutcome = (typeof CALL_OUTCOMES)[number]

export interface CallReplyResult {
  outcome: CallOutcome
  days: number | null
}

/** What the browser sends so the parser knows this shop's names. */
export interface ShopContext {
  customers: { name: string; aliases: string[] }[]
  items: { name: string; aliases: string[]; unit: Unit }[]
  /** Set while Munshi is waiting for a yes/no on an entry. */
  pending?: string
}

export interface UnderstandRequest {
  text: string
  lang: Lang
  mode?: 'command' | 'call_reply'
  context: ShopContext
}

export const BCP47: Record<Lang, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  gu: 'gu-IN',
}

export function isLang(v: unknown): v is Lang {
  return typeof v === 'string' && (LANGS as readonly string[]).includes(v)
}

/** Coerce whatever the model returned into a well-formed Action. */
export function sanitizeAction(raw: unknown): Action | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const type = pick(r.type, ACTION_TYPES)
  if (!type) return null
  const str = (v: unknown) =>
    typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : null
  const num = (v: unknown) => {
    const n = typeof v === 'string' ? Number(v.replace(/[,₹\s]/g, '')) : v
    return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null
  }
  const amount = num(r.amount)
  return {
    type,
    customer: str(r.customer),
    item: str(r.item),
    quantity: num(r.quantity),
    unit: pick(r.unit, UNITS),
    amount: amount !== null && amount > 0 ? Math.round(amount * 100) / 100 : null,
    amount_clear: r.amount_clear !== false,
    stock_mode: pick(r.stock_mode, STOCK_MODES),
    query: pick(r.query, QUERY_TYPES),
    note: str(r.note),
    alias: str(r.alias),
    options: Array.isArray(r.options)
      ? r.options.filter((o): o is string => typeof o === 'string').slice(0, 3)
      : [],
  }
}

export function sanitizeResult(raw: unknown, fallbackLang: Lang): UnderstandResult {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const list = Array.isArray(r.actions) ? r.actions : []
  const actions = list
    .slice(0, 5)
    .map(sanitizeAction)
    .filter((a): a is Action => a !== null)
  return {
    actions: actions.length ? actions : [emptyAction('unknown')],
    lang: isLang(r.lang) ? r.lang : fallbackLang,
  }
}

export function emptyAction(type: ActionType): Action {
  return {
    type,
    customer: null,
    item: null,
    quantity: null,
    unit: null,
    amount: null,
    amount_clear: true,
    stock_mode: null,
    query: null,
    note: null,
    alias: null,
    options: [],
  }
}

function pick<T extends string>(v: unknown, allowed: readonly T[]): T | null {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v)
    ? (v as T)
    : null
}
