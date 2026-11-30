import type { StockMode } from './lang.js'
import { uid, type Customer, type Entry, type Item, type Shop } from './model.js'
import { startOfDay } from './seed.js'

/** A fully resolved change, ready to save once the owner confirms. */
export type Op =
  | {
      kind: 'credit' | 'payment'
      customerId?: string
      newCustomer?: string
      amount: number
      itemId?: string
      qty?: number
    }
  | { kind: 'sale'; amount: number; itemId?: string; qty?: number }
  | { kind: 'expense'; amount: number; note?: string }
  | { kind: 'stock'; itemId: string; mode: StockMode; qty?: number }

export const BIG_AMOUNT = 5000
const DAY = 86_400_000

export function isMoney(op: Op): op is Exclude<Op, { kind: 'stock' }> {
  return op.kind !== 'stock'
}

export function apply(shop: Shop, op: Op, now = Date.now()): { shop: Shop; entry: Entry } {
  const next: Shop = { ...shop, customers: [...shop.customers], items: [...shop.items] }
  const entry: Entry = { id: uid(), kind: op.kind, at: now, amount: 0, before: {}, delta: {} }

  if (op.kind === 'credit' || op.kind === 'payment') {
    let customer = op.customerId ? next.customers.find((c) => c.id === op.customerId) : undefined
    if (!customer) {
      customer = newCustomer(op.newCustomer || 'Customer')
      next.customers.push(customer)
    }
    const i = next.customers.indexOf(customer)
    entry.before.balance = customer.balance
    const delta = op.kind === 'credit' ? op.amount : -op.amount
    next.customers[i] = {
      ...customer,
      balance: round(customer.balance + delta),
      promise: op.kind === 'payment' ? undefined : customer.promise,
    }
    entry.delta!.balance = delta
    entry.customerId = customer.id
    entry.amount = op.amount
    if (op.kind === 'credit' && op.itemId && op.qty) {
      takeStock(next, entry, op.itemId, op.qty)
    }
  } else if (op.kind === 'sale') {
    entry.amount = op.amount
    if (op.itemId && op.qty) takeStock(next, entry, op.itemId, op.qty)
    else if (op.itemId) entry.itemId = op.itemId
  } else if (op.kind === 'expense') {
    entry.amount = op.amount
    entry.note = op.note
  } else if (op.kind === 'stock') {
    const i = next.items.findIndex((it) => it.id === op.itemId)
    if (i < 0) throw new Error('Unknown item')
    const item = next.items[i]
    entry.itemId = item.id
    entry.qty = op.qty
    entry.before = { stock: item.stock, flaggedLow: item.flaggedLow }
    let stock = item.stock
    let flaggedLow = item.flaggedLow
    if (op.mode === 'add' && op.qty) stock += op.qty
    if (op.mode === 'remove' && op.qty) stock = Math.max(0, stock - op.qty)
    if (op.mode === 'set' && op.qty !== undefined) stock = op.qty
    if (op.mode === 'low') {
      flaggedLow = true
      if (op.qty !== undefined) stock = op.qty
    } else if (stock > item.lowAt) {
      flaggedLow = false
    }
    entry.delta!.stock = round(stock - item.stock)
    next.items[i] = { ...item, stock: round(stock), flaggedLow }
  }

  next.entries = [...shop.entries, entry]
  return { shop: next, entry }
}

function takeStock(shop: Shop, entry: Entry, itemId: string, qty: number) {
  const i = shop.items.findIndex((it) => it.id === itemId)
  if (i < 0) return
  const item = shop.items[i]
  const stock = round(Math.max(0, item.stock - qty))
  entry.itemId = item.id
  entry.qty = qty
  entry.before.stock = item.stock
  entry.delta = { ...entry.delta, stock: round(stock - item.stock) }
  shop.items[i] = { ...item, stock }
}

/** What an entry changed. Older saved entries have no delta, so rebuild it. */
function deltaOf(e: Entry): { balance?: number; stock?: number } {
  if (e.delta) return e.delta
  if (e.kind === 'credit') return { balance: e.amount, stock: e.qty ? -e.qty : undefined }
  if (e.kind === 'payment') return { balance: -e.amount }
  if (e.kind === 'sale') return { stock: e.qty ? -e.qty : undefined }
  return {}
}

/** Remove any entry and reverse exactly what it changed. */
export function deleteEntry(shop: Shop, id: string): { shop: Shop; entry: Entry } | null {
  const idx = shop.entries.findIndex((e) => e.id === id)
  if (idx < 0) return null
  const entry = shop.entries[idx]
  const d = deltaOf(entry)
  const isLast = idx === shop.entries.length - 1
  const next: Shop = {
    ...shop,
    entries: shop.entries.filter((e) => e.id !== id),
    customers: shop.customers.map((c) =>
      c.id === entry.customerId && d.balance ? { ...c, balance: round(c.balance - d.balance) } : c,
    ),
    items: shop.items.map((it) => {
      if (it.id !== entry.itemId) return it
      const stock = d.stock ? round(Math.max(0, it.stock - d.stock)) : it.stock
      // Only the latest stock entry knows what the low flag was before it.
      const flaggedLow = entry.kind === 'stock' && isLast ? entry.before.flaggedLow : it.flaggedLow
      return { ...it, stock, flaggedLow }
    }),
  }
  return { shop: next, entry }
}

/** Replace an entry in place, keeping its id, time and position. */
export function editEntry(shop: Shop, id: string, op: Op): { shop: Shop; entry: Entry } {
  const idx = shop.entries.findIndex((e) => e.id === id)
  if (idx < 0) throw new Error('Entry not found')
  const old = shop.entries[idx]
  const removed = deleteEntry(shop, id)!.shop
  const { shop: applied, entry } = apply(removed, op, old.at)
  const fresh: Entry = { ...entry, id: old.id }
  const entries = applied.entries.slice(0, -1)
  entries.splice(idx, 0, fresh)
  return { shop: { ...applied, entries }, entry: fresh }
}

/** The op that would recreate an entry, for prefilling the edit form. */
export function entryToOp(e: Entry): Op {
  switch (e.kind) {
    case 'credit':
    case 'payment':
      return { kind: e.kind, amount: e.amount, customerId: e.customerId, itemId: e.itemId, qty: e.qty }
    case 'sale':
      return { kind: 'sale', amount: e.amount, itemId: e.itemId, qty: e.qty }
    case 'expense':
      return { kind: 'expense', amount: e.amount, note: e.note }
    case 'stock': {
      const change = deltaOf(e).stock ?? 0
      return { kind: 'stock', itemId: e.itemId ?? '', mode: change < 0 ? 'remove' : 'add', qty: Math.abs(change) }
    }
  }
}

export function undoLast(shop: Shop): { shop: Shop; entry: Entry } | null {
  const entry = shop.entries.at(-1)
  if (!entry || entry.id.startsWith('seed_')) return null
  return deleteEntry(shop, entry.id)
}

export function newCustomer(name: string): Customer {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 40)
  const display = clean.charAt(0).toUpperCase() + clean.slice(1)
  return {
    id: uid('c'),
    name: display,
    native: {},
    gender: 'x',
    aliases: [display.toLowerCase()],
    balance: 0,
  }
}

export interface DaySummary {
  sales: number
  creditGiven: number
  collected: number
  expenses: number
  entries: number
  low: Item[]
}

function totals(entries: Entry[]) {
  const sum = (kind: Entry['kind']) =>
    round(entries.filter((e) => e.kind === kind).reduce((s, e) => s + e.amount, 0))
  return {
    sales: sum('sale'),
    creditGiven: sum('credit'),
    collected: sum('payment'),
    expenses: sum('expense'),
    entries: entries.length,
  }
}

export function summary(shop: Shop, now = Date.now(), dayStart = startOfDay(now)): DaySummary {
  const today = shop.entries.filter((e) => e.at >= dayStart && e.at <= now + 60_000)
  return { ...totals(today), low: lowStock(shop) }
}

export interface DayPoint {
  day: number
  sales: number
  creditGiven: number
  collected: number
  expenses: number
}

/** One point per day for the last `days` days, oldest first, today last. */
export function dailySeries(shop: Shop, days: number, now = Date.now(), dayStart = startOfDay(now)): DayPoint[] {
  return Array.from({ length: days }, (_, k) => {
    const from = dayStart - (days - 1 - k) * DAY
    const { sales, creditGiven, collected, expenses } = totals(
      shop.entries.filter((e) => e.at >= from && e.at < from + DAY),
    )
    return { day: from, sales, creditGiven, collected, expenses }
  })
}

export function periodSummary(shop: Shop, days: number, now = Date.now(), dayStart = startOfDay(now)) {
  const from = dayStart - (days - 1) * DAY
  return totals(shop.entries.filter((e) => e.at >= from && e.at <= now + 60_000))
}

export function lowStock(shop: Shop): Item[] {
  return shop.items
    .filter((i) => i.flaggedLow || i.stock <= i.lowAt)
    .sort((a, b) => a.stock / Math.max(a.lowAt, 1) - b.stock / Math.max(b.lowAt, 1))
}

export function whoOwes(shop: Shop): Customer[] {
  return shop.customers.filter((c) => c.balance > 0).sort((a, b) => b.balance - a.balance)
}

export function totalDue(shop: Shop): number {
  return round(whoOwes(shop).reduce((s, c) => s + c.balance, 0))
}

export type EntryMeta = NonNullable<Entry['meta']>

export type Mutation =
  | { type: 'apply'; op: Op; meta?: EntryMeta }
  | { type: 'edit_entry'; entryId: string; op: Op }
  | { type: 'delete_entry'; entryId: string }
  | { type: 'log_cancel' }
  | { type: 'undo' }
  | { type: 'alias'; target: 'item' | 'customer'; id: string; alias: string }
  | { type: 'promise'; customerId: string; due: number }
  | { type: 'add_item'; item: Item }
  | { type: 'add_customer'; customer: Customer }
  | { type: 'update_customer'; customerId: string; patch: Partial<Pick<Customer, 'phone' | 'name' | 'remindersOff'>> }
  | { type: 'update_item'; itemId: string; patch: Partial<Pick<Item, 'price' | 'lowAt' | 'unit'>> }
  | { type: 'update_shop'; patch: Partial<Pick<Shop, 'upi' | 'name'>> }
  | { type: 'reminded'; customerId: string }

export function newItem(fields: Pick<Item, 'name' | 'unit' | 'price'> & Partial<Item>): Item {
  const name = fields.name.trim().slice(0, 40)
  const display = name.charAt(0).toUpperCase() + name.slice(1)
  return {
    id: uid('i'),
    name: display,
    native: { en: fields.native?.en || display, hi: fields.native?.hi || display, gu: fields.native?.gu || display },
    aliases: [...new Set([display.toLowerCase(), ...(fields.aliases ?? []).map((a) => a.toLowerCase())])].slice(0, 10),
    unit: fields.unit,
    stock: Math.max(0, fields.stock ?? 0),
    lowAt: Math.max(0, fields.lowAt ?? 2),
    price: Math.max(0, fields.price),
    icon: fields.icon || '📦',
  }
}

/** Indian mobile number as 10 digits, or null. */
export function normalizePhone(raw: string): string | null {
  let d = raw.replace(/\D/g, '')
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2)
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  return /^[6-9]\d{9}$/.test(d) ? d : null
}

/** Replays one server-side change on a shop. Same code runs on both ends. */
export function applyMutation(shop: Shop, m: Mutation, now = Date.now()): Shop {
  switch (m.type) {
    case 'apply': {
      const { shop: next, entry } = apply(shop, m.op, now)
      if (!m.meta) return next
      return { ...next, entries: next.entries.map((e) => (e.id === entry.id ? { ...e, meta: m.meta } : e)) }
    }
    case 'edit_entry': {
      if (!shop.entries.some((e) => e.id === m.entryId)) return shop
      const old = shop.entries.find((e) => e.id === m.entryId)!
      const { shop: next, entry } = editEntry(shop, m.entryId, m.op)
      return old.meta ? { ...next, entries: next.entries.map((e) => (e.id === entry.id ? { ...e, meta: old.meta } : e)) } : next
    }
    case 'delete_entry':
      return deleteEntry(shop, m.entryId)?.shop ?? shop
    case 'log_cancel':
      return { ...shop, cancels: [...(shop.cancels ?? []), now].slice(-200) }
    case 'undo':
      return undoLast(shop)?.shop ?? shop
    case 'alias': {
      const alias = m.alias.trim().toLowerCase().slice(0, 40)
      if (!alias) return shop
      const add = <T extends { id: string; aliases: string[] }>(list: T[]) =>
        list.map((x) => (x.id === m.id && !x.aliases.includes(alias) ? { ...x, aliases: [...x.aliases, alias] } : x))
      return m.target === 'item' ? { ...shop, items: add(shop.items) } : { ...shop, customers: add(shop.customers) }
    }
    case 'promise':
      return {
        ...shop,
        customers: shop.customers.map((c) => (c.id === m.customerId ? { ...c, promise: { due: m.due, at: now } } : c)),
      }
    case 'add_item':
      return shop.items.some((i) => i.id === m.item.id) ? shop : { ...shop, items: [...shop.items, m.item] }
    case 'add_customer':
      return shop.customers.some((c) => c.id === m.customer.id)
        ? shop
        : { ...shop, customers: [...shop.customers, m.customer] }
    case 'update_customer':
      return {
        ...shop,
        customers: shop.customers.map((c) => (c.id === m.customerId ? { ...c, ...m.patch } : c)),
      }
    case 'update_item':
      return { ...shop, items: shop.items.map((i) => (i.id === m.itemId ? { ...i, ...m.patch } : i)) }
    case 'update_shop':
      return { ...shop, ...m.patch }
    case 'reminded':
      return {
        ...shop,
        customers: shop.customers.map((c) => (c.id === m.customerId ? { ...c, remindedAt: now } : c)),
      }
  }
}

function round(n: number) {
  return Math.round(n * 100) / 100
}
