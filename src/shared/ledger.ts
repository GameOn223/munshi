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

export function isMoney(op: Op): op is Exclude<Op, { kind: 'stock' }> {
  return op.kind !== 'stock'
}

export function apply(shop: Shop, op: Op, now = Date.now()): { shop: Shop; entry: Entry } {
  const next: Shop = { ...shop, customers: [...shop.customers], items: [...shop.items] }
  const entry: Entry = { id: uid(), kind: op.kind, at: now, amount: 0, before: {} }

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
    next.items[i] = { ...item, stock: round(stock), flaggedLow }
  }

  next.entries = [...shop.entries, entry]
  return { shop: next, entry }
}

function takeStock(shop: Shop, entry: Entry, itemId: string, qty: number) {
  const i = shop.items.findIndex((it) => it.id === itemId)
  if (i < 0) return
  const item = shop.items[i]
  entry.itemId = item.id
  entry.qty = qty
  entry.before.stock = item.stock
  shop.items[i] = { ...item, stock: round(Math.max(0, item.stock - qty)) }
}

export function undoLast(shop: Shop): { shop: Shop; entry: Entry } | null {
  const entry = shop.entries.at(-1)
  if (!entry || entry.id.startsWith('seed_')) return null
  const next: Shop = {
    ...shop,
    entries: shop.entries.slice(0, -1),
    customers: shop.customers.map((c) =>
      c.id === entry.customerId && entry.before.balance !== undefined
        ? { ...c, balance: entry.before.balance }
        : c,
    ),
    items: shop.items.map((it) =>
      it.id === entry.itemId && entry.before.stock !== undefined
        ? {
            ...it,
            stock: entry.before.stock,
            flaggedLow: entry.kind === 'stock' ? entry.before.flaggedLow : it.flaggedLow,
          }
        : it,
    ),
  }
  return { shop: next, entry }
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

export function summary(shop: Shop, now = Date.now(), dayStart = startOfDay(now)): DaySummary {
  const today = shop.entries.filter((e) => e.at >= dayStart && e.at <= now + 60_000)
  const sum = (kind: Entry['kind']) =>
    round(today.filter((e) => e.kind === kind).reduce((s, e) => s + e.amount, 0))
  return {
    sales: sum('sale'),
    creditGiven: sum('credit'),
    collected: sum('payment'),
    expenses: sum('expense'),
    entries: today.length,
    low: lowStock(shop),
  }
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

export type Mutation =
  | { type: 'apply'; op: Op }
  | { type: 'undo' }
  | { type: 'alias'; target: 'item' | 'customer'; id: string; alias: string }
  | { type: 'promise'; customerId: string; due: number }

/** Replays one server-side change on a shop. Same code runs on both ends. */
export function applyMutation(shop: Shop, m: Mutation, now = Date.now()): Shop {
  switch (m.type) {
    case 'apply':
      return apply(shop, m.op, now).shop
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
  }
}

function round(n: number) {
  return Math.round(n * 100) / 100
}
