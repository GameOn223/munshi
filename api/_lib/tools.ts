// Tools the agent can call. They run the real ledger code against the phone's
// snapshot and record every change as a mutation for the phone to replay.
// Money rules live here, not in the prompt, so a confused model still can't
// save an unconfirmed or invented amount.

import type { Pending, View } from '../../src/shared/agent.js'
import type { CallOutcome, Lang } from '../../src/shared/lang.js'
import { CALL_OUTCOMES, STOCK_MODES } from '../../src/shared/lang.js'
import {
  applyMutation,
  BIG_AMOUNT,
  dailySeries,
  lowStock,
  periodSummary,
  newCustomer,
  newItem,
  normalizePhone,
  summary,
  totalDue,
  undoLast,
  whoOwes,
  type Mutation,
  type Op,
} from '../../src/shared/ledger.js'
import { rank, resolve, toLatin } from '../../src/shared/match.js'
import type { Customer, Entry, Item, Shop } from '../../src/shared/model.js'
import type { ToolDef } from './llm.js'

const DAY = 86_400_000

export class Session {
  shop: Shop
  pending: Pending | null
  /** True once the pending entry was created or changed in this turn. */
  pendingFresh = false
  mutations: Mutation[] = []
  view: View = { type: 'none' }
  expectReply = false
  callEnded: { outcome: CallOutcome; ownerReport: string } | null = null
  readonly lang: Lang
  readonly userText: string
  readonly now: number
  readonly dayStart: number
  readonly callCustomerId?: string
  /** When the owner began this sentence (from the phone), for accuracy timing. */
  readonly startedAt: number

  constructor(init: {
    shop: Shop
    pending: Pending | null
    lang: Lang
    userText: string
    now: number
    dayStart: number
    callCustomerId?: string
    startedAt?: number
  }) {
    this.shop = init.shop
    this.pending = init.pending
    this.lang = init.lang
    this.userText = init.userText
    this.now = init.now
    this.dayStart = init.dayStart
    this.callCustomerId = init.callCustomerId
    const started = init.startedAt ?? init.now
    // Ignore clocks that are far off rather than record nonsense timings.
    this.startedAt = started <= init.now && init.now - started < 120_000 ? started : init.now
  }

  mutate(m: Mutation) {
    this.shop = applyMutation(this.shop, m, this.now)
    this.mutations.push(m)
  }

  /**
   * When several tools run in one turn, a card that needs the owner's answer
   * must not be replaced by an informational one from a later tool.
   */
  show(view: View, force = false) {
    if (!force && INTERACTIVE.has(this.view.type) && !INTERACTIVE.has(view.type)) return
    this.view = view
  }
}

const INTERACTIVE = new Set<View['type']>(['confirm', 'options', 'amount', 'call', 'whatsapp'])

type Args = Record<string, unknown>
type Result = Record<string, unknown>

// ---------- tool definitions ----------

const S = (description: string) => ({ type: 'string', description })
const N = (description: string) => ({ type: 'number', description })

function tool(name: string, description: string, properties: object = {}, required: string[] = []): ToolDef {
  return {
    type: 'function',
    function: { name, description, parameters: { type: 'object', properties, required } },
  }
}

const customerArg = S('Customer name as spoken, in Latin script, without ji/bhai/ben')
const amountArg = N('Rupees. Only if the owner actually said an amount; omit otherwise')
const itemArg = S('Item as spoken, e.g. chawal, rice, ચોખા')
const qtyArg = N('Quantity in the item unit (kg, packet, litre, dozen, piece). aadha kilo = 0.5')

export const OWNER_TOOLS: ToolDef[] = [
  tool(
    'record_credit',
    'Propose a credit (udhaar) entry: a customer took goods without paying. Does not save until the owner confirms.',
    { customer: customerArg, amount: amountArg, item: itemArg, quantity: qtyArg },
    ['customer'],
  ),
  tool(
    'record_payment',
    'Propose a payment entry: a customer paid back money they owed (jama, de gaya). Does not save until confirmed.',
    { customer: customerArg, amount: amountArg },
    ['customer'],
  ),
  tool(
    'record_sale',
    'Propose a cash sale entry. Does not save until confirmed.',
    { amount: amountArg, item: itemArg, quantity: qtyArg },
  ),
  tool(
    'add_expense',
    'Propose a shop expense (bill, rent, salary, transport). Does not save until confirmed.',
    { amount: amountArg, note: S('Short purpose, e.g. bijli bill') },
  ),
  tool(
    'confirm_pending',
    "Save the entry waiting for confirmation. Only when the owner's latest message agrees (haan, sahi, theek, ok, yes, હા, બરાબર).",
  ),
  tool('cancel_pending', 'Drop the entry waiting for confirmation because the owner said no or cancel.'),
  tool(
    'correct_pending',
    'Change the entry waiting for confirmation, e.g. "nahi, 500" or "Rakesh tha".',
    { amount: amountArg, customer: customerArg },
  ),
  tool(
    'update_stock',
    'Change stock immediately (no confirmation needed). mode: add = new stock arrived, set = exact amount left, remove = taken out, low = owner says it is running low.',
    {
      item: itemArg,
      mode: { type: 'string', enum: [...STOCK_MODES] },
      quantity: qtyArg,
    },
    ['item', 'mode'],
  ),
  tool('undo_last_entry', 'Remove the most recently saved entry (wapas karo, undo, galat ho gaya).'),
  tool(
    'get_today_summary',
    "Today's sales, expenses, credit given, money collected and low stock. For 'aaj kitna bika', 'aaj ka hisaab'.",
  ),
  tool(
    'get_period_summary',
    "Totals over the last few days, with sales per day. For 'is hafte kitna bika', 'pichhle 3 din', 'this week'.",
    { days: { type: 'integer', description: 'Number of days including today, 2 to 31. This week = 7' } },
    ['days'],
  ),
  tool(
    'get_dues',
    'Money owed to the shop. With a customer: their balance and promised date. Without: everyone who owes, largest first.',
    { customer: customerArg },
  ),
  tool(
    'get_stock',
    'Stock of one item, or with no item the list of items running low.',
    { item: itemArg },
  ),
  tool(
    'remind_customer',
    'Start an automated reminder phone call to a customer about the money they owe.',
    { customer: customerArg },
    ['customer'],
  ),
  tool(
    'add_item',
    'Add a new item the shop sells, e.g. "Maggi 14 rupaye packet, 50 packet hai". Use when update_stock or a sale names an item that does not exist yet.',
    {
      name: S('Item name in Latin script, e.g. Maggi'),
      unit: { type: 'string', enum: ['kg', 'packet', 'litre', 'dozen', 'piece'] },
      price: N('Rupees per unit, only if the owner said it'),
      stock: N('Quantity in stock now, if said'),
      name_hi: S('Item name in Devanagari'),
      name_gu: S('Item name in Gujarati script'),
      name_en: S('Plain English name, e.g. Instant noodles'),
    },
    ['name', 'unit'],
  ),
  tool(
    'add_customer',
    'Add a customer, optionally with their mobile number, e.g. "naya grahak Suresh, number 9876543210".',
    { customer: customerArg, phone: S('10-digit mobile number if said') },
    ['customer'],
  ),
  tool(
    'update_customer',
    "Save or change a customer's mobile number, e.g. \"Ramesh ka number 98765 43210\".",
    { customer: customerArg, phone: S('Mobile number as spoken') },
    ['customer', 'phone'],
  ),
  tool(
    'set_shop_upi',
    "Save the shop's UPI ID used in payment links, e.g. \"mera UPI sharmastore@okaxis hai\".",
    { upi: S('UPI ID like name@bank') },
    ['upi'],
  ),
  tool(
    'send_whatsapp',
    "Prepare a WhatsApp message to a customer that the owner sends with one tap. purpose reminder = polite note about dues with a UPI pay link; statement = their recent entries and balance. Write message yourself in the owner's language, warm and respectful, 1-2 short sentences, greeting the customer by name and naming the shop. Do not write any amount other than their exact balance; the balance and pay link are added automatically.",
    {
      customer: customerArg,
      purpose: { type: 'string', enum: ['reminder', 'statement'] },
      message: S('The greeting and request, without the pay link'),
    },
    ['customer', 'purpose', 'message'],
  ),
  tool(
    'teach_alias',
    'Remember another word the owner uses for an item or customer. "chawal ko tandul bhi bolta hoon" = alias tandul, item chawal. Use earlier turns to work out what "isko" refers to.',
    { alias: S('The new word'), item: itemArg, customer: customerArg },
    ['alias'],
  ),
]

export const CALL_TOOLS: ToolDef[] = [
  tool(
    'log_promise',
    'Record when the customer promised to pay, in whole days from today (aaj = 0, kal = 1, parson = 2, next week = 7).',
    { days: { type: 'integer', description: 'Days from today' } },
    ['days'],
  ),
  tool(
    'end_call',
    'Finish the call and report to the shop owner.',
    {
      outcome: { type: 'string', enum: [...CALL_OUTCOMES] },
      owner_report: S("One short sentence for the shop owner, in the owner's language, saying what the customer said"),
    },
    ['outcome', 'owner_report'],
  ),
]

// ---------- execution ----------

export function runTool(s: Session, name: string, args: Args): Result {
  try {
    switch (name) {
      case 'record_credit':
        return proposeCustomerEntry(s, 'credit', args)
      case 'record_payment':
        return proposeCustomerEntry(s, 'payment', args)
      case 'record_sale':
        return proposeSale(s, args)
      case 'add_expense':
        return proposeExpense(s, args)
      case 'confirm_pending':
        return confirmPending(s)
      case 'cancel_pending':
        return cancelPending(s)
      case 'correct_pending':
        return correctPending(s, args)
      case 'update_stock':
        return updateStock(s, args)
      case 'undo_last_entry':
        return undoEntry(s)
      case 'get_today_summary':
        return todaySummary(s)
      case 'get_period_summary':
        return period(s, args)
      case 'get_dues':
        return dues(s, args)
      case 'get_stock':
        return stock(s, args)
      case 'remind_customer':
        return remind(s, args)
      case 'teach_alias':
        return teachAlias(s, args)
      case 'add_item':
        return addItem(s, args)
      case 'add_customer':
        return addCustomer(s, args)
      case 'update_customer':
        return updateCustomer(s, args)
      case 'set_shop_upi':
        return setUpi(s, args)
      case 'send_whatsapp':
        return whatsapp(s, args)
      case 'log_promise':
        return logPromise(s, args)
      case 'end_call':
        return endCall(s, args)
      default:
        return { status: 'error', message: `Unknown tool ${name}` }
    }
  } catch (err) {
    return { status: 'error', message: err instanceof Error ? err.message : 'failed' }
  }
}

/**
 * Every string a tool stores or echoes passes through here: no control or
 * zero-width characters, no markup, no URLs, short. Stored names later appear
 * in prompts, so this is part of the prompt-injection defence.
 */
const hex = (n: number) => String.fromCharCode(92) + 'u' + n.toString(16).padStart(4, '0')
const span = (a: number, b: number) => `${hex(a)}-${hex(b)}`
/** Control, zero-width and bidi-override characters, which can hide text from people. */
export const INVISIBLE = new RegExp(
  `[${span(0x00, 0x1f)}${span(0x7f, 0x9f)}${span(0x200b, 0x200f)}${span(0x2028, 0x202e)}${span(0x2060, 0x206f)}${hex(0xfeff)}]`,
  'g',
)

/** Zero-width characters are deleted outright so they can't split or disguise words. */
export const ZERO_WIDTH = new RegExp(`[${span(0x200b, 0x200f)}${span(0x2060, 0x206f)}${hex(0xfeff)}]`, 'g')

export function cleanText(v: unknown, max = 60): string | null {
  if (typeof v !== 'string') return null
  const t = v
    .normalize('NFC')
    .replace(ZERO_WIDTH, '')
    .replace(INVISIBLE, ' ')
    .replace(/https?:\/\/\S+|www\.\S+/gi, '')
    .replace(/[<>{}\[\]`\\|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
  return t || null
}

const str = (v: unknown) => cleanText(v, 60)
const pos = (v: unknown) => {
  const n = typeof v === 'string' ? Number(v.replace(/[,₹\s]/g, '')) : v
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null
}

/**
 * The model must not invent money. If the owner's words contain digits, the
 * amount has to be explainable from them (400, "4 sau", "2 hazaar 5 sau", qty x rate).
 * Amounts spoken purely as words pass here and are caught by the read-back.
 */
export function amountHeard(amount: number, text: string): boolean {
  const digits = (toLatin(text).replace(/,/g, '').match(/\d+(?:\.\d+)?/g) ?? []).map(Number)
  if (!digits.length) return true
  const ok = new Set<number>()
  for (const a of digits) {
    for (const m of [1, 100, 1000, 100000]) ok.add(a * m)
    for (const b of digits) {
      ok.add(a * 1000 + b * 100)
      ok.add(a * b)
    }
  }
  return ok.has(amount)
}

const NEW_LABEL: Record<Lang, (n: string) => string> = {
  en: (n) => `New customer ${n}`,
  hi: (n) => `नया ग्राहक ${n}`,
  gu: (n) => `નવો ગ્રાહક ${n}`,
}

function properName(raw: string) {
  const latin = toLatin(raw).replace(/[^\p{L}\s.'-]/gu, '').trim()
  const base = latin || raw
  return base
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ')
    .slice(0, 40)
}

type CustomerLookup =
  | { customer: Customer }
  | { newName: string }
  | { result: Result }

function findCustomer(s: Session, raw: string | null, allowNew: boolean): CustomerLookup {
  if (!raw) {
    s.show({ type: 'options', options: whoOwes(s.shop).slice(0, 4).map((c) => c.name) })
    s.expectReply = true
    return { result: { status: 'need_customer', instruction: 'Ask which customer, in one short question.' } }
  }
  const r = resolve(raw, s.shop.customers)
  if (r.kind === 'match') return { customer: r.entity }
  if (r.kind === 'none') {
    if (allowNew) return { newName: properName(raw) }
    const closest = rank(raw, s.shop.customers).slice(0, 2).map((x) => x.entity.name)
    s.show({ type: 'options', options: closest })
    s.expectReply = true
    return { result: { status: 'not_found', heard: raw, closest, instruction: 'Ask which customer they meant.' } }
  }
  const options = r.options.map((c) => c.name)
  if (allowNew) options.push(NEW_LABEL[s.lang](properName(raw)))
  s.show({ type: 'options', options })
  s.expectReply = true
  return {
    result: {
      status: 'ambiguous',
      heard: raw,
      options,
      instruction: 'Ask a short either/or question naming the options, e.g. "Ramesh ya Rakesh?"',
    },
  }
}

function findItem(s: Session, raw: string | null): { item: Item } | { result: Result } | null {
  if (!raw) return null
  const r = resolve(raw, s.shop.items)
  if (r.kind === 'match') return { item: r.entity }
  const options =
    r.kind === 'ambiguous'
      ? r.options.map((i) => i.name)
      : rank(raw, s.shop.items).slice(0, 3).map((x) => x.entity.name)
  s.show({ type: 'options', options })
  s.expectReply = true
  return {
    result: {
      status: r.kind === 'ambiguous' ? 'ambiguous_item' : 'item_not_found',
      heard: raw,
      options,
      instruction: 'Ask which item they meant, naming the options.',
    },
  }
}

function needAmount(s: Session, suggestion?: number): Result {
  s.show({ type: 'amount', suggestion })
  s.expectReply = true
  return { status: 'need_amount', instruction: 'Ask how many rupees in one short question. Never assume an amount.' }
}

function amountRejected(amount: number): Result {
  return {
    status: 'amount_not_heard',
    amount,
    instruction: "That amount doesn't match what the owner said. Ask them to say the amount again.",
  }
}

function propose(s: Session, op: Op, newCustomer?: string, corrected = false): Result {
  const prev = s.pending
  s.pending = {
    op,
    stage: 1,
    newCustomer,
    startedAt: prev?.startedAt ?? s.startedAt,
    corrected: corrected || Boolean(prev?.corrected),
  }
  s.pendingFresh = true
  s.show({ type: 'confirm', pending: s.pending })
  s.expectReply = true
  return {
    status: 'awaiting_confirmation',
    entry: describeOp(s, op, newCustomer),
    instruction: 'Read back the name and amount in one short sentence and ask if it is right. Do not call confirm_pending now.',
  }
}

function proposeCustomerEntry(s: Session, kind: 'credit' | 'payment', a: Args): Result {
  const who = findCustomer(s, str(a.customer), kind === 'credit')
  if ('result' in who) return who.result
  let item: Item | undefined
  const qty = pos(a.quantity) ?? undefined
  if (kind === 'credit') {
    const found = findItem(s, str(a.item))
    if (found && 'result' in found) return found.result
    item = found?.item
  }
  let amount = pos(a.amount)
  if (amount !== null && !amountHeard(amount, s.userText)) return amountRejected(amount)
  if (amount === null && item && qty) amount = Math.round(item.price * qty * 100) / 100
  if (amount === null) return needAmount(s)
  const op: Op = {
    kind,
    amount,
    customerId: 'customer' in who ? who.customer.id : undefined,
    newCustomer: 'newName' in who ? who.newName : undefined,
    itemId: item?.id,
    qty: item ? qty : undefined,
  }
  return propose(s, op, 'newName' in who ? who.newName : undefined)
}

function proposeSale(s: Session, a: Args): Result {
  const found = findItem(s, str(a.item))
  if (found && 'result' in found) return found.result
  const item = found?.item
  const qty = pos(a.quantity) ?? undefined
  let amount = pos(a.amount)
  if (amount !== null && !amountHeard(amount, s.userText)) return amountRejected(amount)
  if (amount === null && item && qty) amount = Math.round(item.price * qty * 100) / 100
  if (amount === null) return needAmount(s)
  return propose(s, { kind: 'sale', amount, itemId: item?.id, qty: item ? qty : undefined })
}

function proposeExpense(s: Session, a: Args): Result {
  const amount = pos(a.amount)
  if (amount === null) return needAmount(s)
  if (!amountHeard(amount, s.userText)) return amountRejected(amount)
  return propose(s, { kind: 'expense', amount, note: str(a.note) ?? undefined })
}

function confirmPending(s: Session): Result {
  const p = s.pending
  if (!p) return { status: 'nothing_pending' }
  if (s.pendingFresh) {
    return {
      status: 'not_allowed',
      message: 'The owner has not answered the read-back yet. Ask them to confirm first.',
    }
  }
  if (p.op.kind !== 'stock' && p.op.amount > BIG_AMOUNT && p.stage === 1) {
    s.pending = { ...p, stage: 2 }
    s.pendingFresh = true
    s.show({ type: 'confirm', pending: s.pending })
    s.expectReply = true
    return {
      status: 'needs_second_confirmation',
      amount: p.op.amount,
      instruction: 'This is a big amount. Repeat the amount and ask once more if it is correct.',
    }
  }
  s.mutate({
    type: 'apply',
    op: p.op,
    meta: { via: 'voice', ms: Math.max(0, s.now - (p.startedAt ?? s.now)), firstTry: !p.corrected },
  })
  s.pending = null
  const entry = s.shop.entries.at(-1)!
  s.show({ type: 'saved', entry })
  s.expectReply = false
  const customer = s.shop.customers.find((c) => c.id === entry.customerId)
  const item = s.shop.items.find((i) => i.id === entry.itemId)
  return {
    status: 'saved',
    entry: describeEntry(s, entry),
    customer_balance_now: customer?.balance,
    item_low: item && (item.flaggedLow || item.stock <= item.lowAt) ? describeItem(item) : undefined,
  }
}

function cancelPending(s: Session): Result {
  if (!s.pending) return { status: 'nothing_pending' }
  s.pending = null
  // A refused read-back counts against first-time accuracy.
  s.mutate({ type: 'log_cancel' })
  s.show({ type: 'none' }, true)
  return { status: 'cancelled' }
}

function correctPending(s: Session, a: Args): Result {
  const p = s.pending
  if (!p) {
    return {
      status: 'nothing_pending',
      message: 'Nothing is waiting. To fix a saved entry, undo_last_entry and record it again.',
    }
  }
  if (p.op.kind === 'stock') return { status: 'error', message: 'Not a money entry' }
  const op = { ...p.op } as Op & { amount: number }
  let newCustomer = p.newCustomer
  const amount = pos(a.amount)
  if (amount !== null) {
    if (!amountHeard(amount, s.userText)) return amountRejected(amount)
    op.amount = amount
  }
  const name = str(a.customer)
  if (name && (op.kind === 'credit' || op.kind === 'payment')) {
    const who = findCustomer(s, name, op.kind === 'credit')
    if ('result' in who) return who.result
    op.customerId = 'customer' in who ? who.customer.id : undefined
    op.newCustomer = 'newName' in who ? who.newName : undefined
    newCustomer = op.newCustomer
  }
  return propose(s, op, newCustomer, true)
}

function updateStock(s: Session, a: Args): Result {
  const found = findItem(s, str(a.item))
  if (!found) return { status: 'error', message: 'Which item?' }
  if ('result' in found) return found.result
  const mode = STOCK_MODES.find((m) => m === a.mode) ?? (pos(a.quantity) !== null ? 'set' : 'low')
  const qty = pos(a.quantity) ?? (a.quantity === 0 ? 0 : undefined)
  if ((mode === 'add' || mode === 'remove') && qty === undefined) {
    s.expectReply = true
    return { status: 'need_quantity', instruction: 'Ask how much, in one short question.' }
  }
  s.mutate({ type: 'apply', op: { kind: 'stock', itemId: found.item.id, mode, qty } })
  const item = s.shop.items.find((i) => i.id === found.item.id)!
  s.show({ type: 'stock', itemIds: [item.id] })
  return { status: 'updated', mode, ...describeItem(item) }
}

function undoEntry(s: Session): Result {
  if (s.pending) {
    s.pending = null
    s.show({ type: 'none' }, true)
    return { status: 'cancelled_pending', message: 'The unconfirmed entry was dropped; nothing saved was removed.' }
  }
  const last = s.shop.entries.at(-1)
  if (!last || !undoLast(s.shop)) return { status: 'nothing_to_undo' }
  const described = describeEntry(s, last)
  s.mutate({ type: 'undo' })
  s.show({ type: 'undone', entry: last })
  return { status: 'undone', entry: described }
}

function todaySummary(s: Session): Result {
  const sum = summary(s.shop, s.now, s.dayStart)
  s.show({ type: 'summary', summary: sum })
  return {
    sales: sum.sales,
    expenses: sum.expenses,
    credit_given: sum.creditGiven,
    collected: sum.collected,
    entries_today: sum.entries,
    low_stock: sum.low.map(describeItem),
  }
}

function period(s: Session, a: Args): Result {
  const raw = typeof a.days === 'number' ? Math.round(a.days) : 7
  const days = Math.min(31, Math.max(2, raw))
  const t = periodSummary(s.shop, days, s.now, s.dayStart)
  s.show({ type: 'period', days })
  return {
    days,
    sales: t.sales,
    expenses: t.expenses,
    credit_given: t.creditGiven,
    collected: t.collected,
    sales_by_day: dailySeries(s.shop, days, s.now, s.dayStart).map((p) => ({
      date: new Date(p.day + DAY / 2).toISOString().slice(0, 10),
      sales: p.sales,
    })),
  }
}

function dues(s: Session, a: Args): Result {
  const name = str(a.customer)
  if (name) {
    const who = findCustomer(s, name, false)
    if ('result' in who) return who.result
    if (!('customer' in who)) return { status: 'not_found' }
    const c = who.customer
    s.show({ type: 'customer', customerId: c.id })
    return {
      customer: c.name,
      balance: c.balance,
      promised_in_days: c.promise ? Math.round((c.promise.due - s.dayStart) / DAY) : undefined,
    }
  }
  const list = whoOwes(s.shop)
  const total = totalDue(s.shop)
  s.show({ type: 'dues', customerIds: list.slice(0, 6).map((c) => c.id), total })
  return {
    total_due: total,
    customers: list.slice(0, 5).map((c) => ({ name: c.name, balance: c.balance })),
  }
}

function stock(s: Session, a: Args): Result {
  const found = findItem(s, str(a.item))
  if (found && 'result' in found) return found.result
  if (found) {
    s.show({ type: 'stock', itemIds: [found.item.id] })
    return describeItem(found.item)
  }
  const low = lowStock(s.shop)
  s.show({ type: 'stock', itemIds: low.map((i) => i.id) })
  return { low_stock: low.map(describeItem) }
}

function remind(s: Session, a: Args): Result {
  const who = findCustomer(s, str(a.customer), false)
  if ('result' in who) return who.result
  if (!('customer' in who)) return { status: 'not_found' }
  const c = who.customer
  if (c.balance <= 0) return { status: 'no_dues', customer: c.name }
  if (c.remindersOff) return { status: 'reminders_off', customer: c.name }
  s.show({ type: 'call', customerId: c.id })
  return {
    status: 'calling',
    customer: c.name,
    balance: c.balance,
    instruction: 'Tell the owner in one short sentence that you are calling now and will report back.',
  }
}

function teachAlias(s: Session, a: Args): Result {
  const alias = str(a.alias)
  if (!alias) return { status: 'error', message: 'Which word?' }
  const itemName = str(a.item)
  const customerName = str(a.customer)
  if (itemName) {
    const found = findItem(s, itemName)
    if (!found) return { status: 'error', message: 'Which item?' }
    if ('result' in found) return found.result
    s.mutate({ type: 'alias', target: 'item', id: found.item.id, alias })
    s.show({ type: 'stock', itemIds: [found.item.id] })
    return { status: 'learned', alias, item: found.item.name }
  }
  if (customerName) {
    const who = findCustomer(s, customerName, false)
    if ('result' in who) return who.result
    if (!('customer' in who)) return { status: 'not_found' }
    s.mutate({ type: 'alias', target: 'customer', id: who.customer.id, alias })
    s.show({ type: 'customer', customerId: who.customer.id })
    return { status: 'learned', alias, customer: who.customer.name }
  }
  s.expectReply = true
  return { status: 'need_target', instruction: 'Ask which item or customer this word is for.' }
}

function addItem(s: Session, a: Args): Result {
  const name = str(a.name)
  if (!name) return { status: 'error', message: 'Which item?' }
  const existing = resolve(name, s.shop.items)
  if (existing.kind === 'match') {
    return { status: 'exists', item: existing.entity.name, instruction: 'Item already exists; use update_stock instead.' }
  }
  const unit = (['kg', 'packet', 'litre', 'dozen', 'piece'] as const).find((u) => u === a.unit) ?? 'piece'
  const price = pos(a.price)
  if (price !== null && !amountHeard(price, s.userText)) return amountRejected(price)
  const item = newItem({
    name: properName(name),
    unit,
    price: price ?? 0,
    stock: pos(a.stock) ?? 0,
    native: { en: str(a.name_en) ?? properName(name), hi: str(a.name_hi) ?? undefined, gu: str(a.name_gu) ?? undefined } as Item['native'],
    aliases: [name, str(a.name_hi), str(a.name_gu), str(a.name_en)].filter((x): x is string => Boolean(x)),
  })
  s.mutate({ type: 'add_item', item })
  s.show({ type: 'item_added', itemId: item.id })
  return {
    status: 'added',
    ...describeItem(item),
    instruction: price === null ? 'Confirm it was added and ask the price per unit.' : 'Confirm it was added.',
  }
}

function addCustomer(s: Session, a: Args): Result {
  const raw = str(a.customer)
  if (!raw) return { status: 'error', message: 'Which customer?' }
  const r = resolve(raw, s.shop.customers)
  if (r.kind === 'match') {
    if (a.phone) return updateCustomer(s, { customer: r.entity.name, phone: a.phone })
    return { status: 'exists', customer: r.entity.name }
  }
  const phone = typeof a.phone === 'string' ? normalizePhone(a.phone) : null
  if (a.phone && !phone) return { status: 'bad_phone', instruction: 'Ask for a 10-digit mobile number.' }
  const customer = { ...newCustomer(properName(raw)), phone: phone ?? undefined }
  s.mutate({ type: 'add_customer', customer })
  s.show({ type: 'customer', customerId: customer.id })
  return { status: 'added', customer: customer.name, has_phone: Boolean(phone) }
}

function updateCustomer(s: Session, a: Args): Result {
  const who = findCustomer(s, str(a.customer), false)
  if ('result' in who) return who.result
  if (!('customer' in who)) return { status: 'not_found' }
  const phone = typeof a.phone === 'string' ? normalizePhone(a.phone) : null
  if (!phone) {
    s.expectReply = true
    return { status: 'bad_phone', instruction: 'Ask them to say the 10-digit mobile number again.' }
  }
  s.mutate({ type: 'update_customer', customerId: who.customer.id, patch: { phone } })
  s.show({ type: 'customer', customerId: who.customer.id })
  return { status: 'saved', customer: who.customer.name, phone_last4: phone.slice(-4) }
}

function setUpi(s: Session, a: Args): Result {
  const upi = typeof a.upi === 'string' ? a.upi.trim().toLowerCase().replace(/\s+/g, '') : ''
  if (!/^[a-z0-9._-]{2,64}@[a-z][a-z0-9.-]{1,32}$/.test(upi)) {
    s.expectReply = true
    return { status: 'bad_upi', instruction: 'Ask for the UPI ID again, like name@okaxis.' }
  }
  s.mutate({ type: 'update_shop', patch: { upi } })
  return { status: 'saved', upi }
}

function whatsapp(s: Session, a: Args): Result {
  const who = findCustomer(s, str(a.customer), false)
  if ('result' in who) return who.result
  if (!('customer' in who)) return { status: 'not_found' }
  const c = who.customer
  const purpose = a.purpose === 'statement' ? 'statement' : 'reminder'
  if (!c.phone) {
    s.expectReply = true
    return {
      status: 'need_phone',
      customer: c.name,
      instruction: `Ask the owner for ${c.name}'s mobile number. When they say it, call update_customer and then send_whatsapp again.`,
    }
  }
  if (purpose === 'reminder' && c.balance <= 0) return { status: 'no_dues', customer: c.name }
  const message = cleanText(a.message, 400) ?? ''
  if (!message) return { status: 'error', message: 'Write the message text.' }
  // Any number in the model's text must be the real balance.
  const numbers = (toLatin(message).replace(/,/g, '').match(/\d+(?:\.\d+)?/g) ?? []).map(Number)
  if (numbers.some((n) => n !== c.balance)) {
    return {
      status: 'amount_mismatch',
      balance: c.balance,
      instruction: 'Rewrite the message without any amount other than the exact balance.',
    }
  }
  const lines = [message, '', `${BALANCE_LABEL[s.lang]}: ₹${fmtINR(c.balance)}`]
  if (purpose === 'statement') {
    const recent = s.shop.entries
      .filter((e) => e.customerId === c.id && (e.kind === 'credit' || e.kind === 'payment'))
      .slice(-5)
    for (const e of recent) {
      const day = new Date(e.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })
      lines.splice(lines.length - 1, 0, `${day}  ${e.kind === 'credit' ? '+' : '-'}₹${fmtINR(e.amount)}`)
    }
  }
  const text = lines.join('\n')
  s.mutate({ type: 'reminded', customerId: c.id })
  s.show({ type: 'whatsapp', customerId: c.id, text, amount: Math.max(0, c.balance) }, true)
  return {
    status: 'ready',
    customer: c.name,
    has_upi: Boolean(s.shop.upi),
    instruction: 'Tell the owner in one short sentence that the message is ready and to tap the green button to send it on WhatsApp.',
  }
}

const BALANCE_LABEL: Record<Lang, string> = { en: 'Balance due', hi: 'बाकी रकम', gu: 'બાકી રકમ' }
const fmtINR = (n: number) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n)

function logPromise(s: Session, a: Args): Result {
  const days = typeof a.days === 'number' ? Math.round(a.days) : Number.NaN
  if (!Number.isFinite(days) || days < 0 || days > 365) return { status: 'error', message: 'days must be 0-365' }
  if (!s.callCustomerId) return { status: 'error', message: 'No call in progress' }
  const due = s.dayStart + days * DAY
  s.mutate({ type: 'promise', customerId: s.callCustomerId, due })
  return { status: 'logged', days, date: new Date(due + DAY / 2).toISOString().slice(0, 10) }
}

function endCall(s: Session, a: Args): Result {
  const outcome = CALL_OUTCOMES.find((o) => o === a.outcome) ?? 'unclear'
  const ownerReport = cleanText(a.owner_report, 240) ?? ''
  s.callEnded = { outcome, ownerReport }
  return { status: 'ended', instruction: 'Now say a short polite goodbye to the customer.' }
}

// ---------- descriptions the model reads ----------

function describeItem(i: Item) {
  return { item: i.name, stock: i.stock, unit: i.unit, low: Boolean(i.flaggedLow || i.stock <= i.lowAt), price: i.price }
}

function describeOp(s: Session, op: Op, newCustomer?: string) {
  const customer =
    'customerId' in op && op.customerId ? s.shop.customers.find((c) => c.id === op.customerId)?.name : newCustomer
  const item = 'itemId' in op && op.itemId ? s.shop.items.find((i) => i.id === op.itemId) : undefined
  return {
    kind: op.kind,
    amount: 'amount' in op ? op.amount : undefined,
    customer,
    new_customer: Boolean(newCustomer) || undefined,
    item: item?.name,
    quantity: 'qty' in op ? op.qty : undefined,
    unit: item?.unit,
    note: 'note' in op ? op.note : undefined,
    big_amount: 'amount' in op && op.amount > BIG_AMOUNT ? true : undefined,
  }
}

function describeEntry(s: Session, e: Entry) {
  return {
    kind: e.kind,
    amount: e.amount || undefined,
    customer: s.shop.customers.find((c) => c.id === e.customerId)?.name,
    item: s.shop.items.find((i) => i.id === e.itemId)?.name,
    quantity: e.qty,
    note: e.note,
  }
}

export function describePending(s: Session): string {
  if (!s.pending) return ''
  return JSON.stringify({ ...describeOp(s, s.pending.op, s.pending.newCustomer), stage: s.pending.stage })
}
