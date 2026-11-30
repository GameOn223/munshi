import type { Lang, Unit } from './lang.js'

export interface Customer {
  id: string
  name: string
  native: Partial<Record<Lang, string>>
  gender: 'm' | 'f' | 'x'
  aliases: string[]
  /** Rupees the customer owes the shop. */
  balance: number
  remindersOff?: boolean
  promise?: { due: number; at: number }
}

export interface Item {
  id: string
  name: string
  native: Record<Lang, string>
  aliases: string[]
  unit: Unit
  stock: number
  lowAt: number
  /** Rupees per unit. */
  price: number
  icon: string
  flaggedLow?: boolean
}

export type EntryKind = 'credit' | 'payment' | 'sale' | 'expense' | 'stock'

export interface Entry {
  id: string
  kind: EntryKind
  at: number
  amount: number
  customerId?: string
  itemId?: string
  qty?: number
  note?: string
  /** Values just before this entry, shown in history and used for the low flag. */
  before: { balance?: number; stock?: number; flaggedLow?: boolean }
  /** Exactly what this entry changed, so it can be deleted or edited later. */
  delta?: { balance?: number; stock?: number }
}

export interface Shop {
  version: 1
  name: string
  customers: Customer[]
  items: Item[]
  entries: Entry[]
}

export function uid(prefix = 'e') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
}
