// The contract between the phone and /api/agent.

import type { CallOutcome, Lang } from './lang.js'
import type { DaySummary, Mutation, Op } from './ledger.js'
import type { Entry, Shop } from './model.js'

/** A money entry the owner hasn't confirmed yet. */
export interface Pending {
  op: Op
  /** 2 means the owner already said yes once to a big amount. */
  stage: 1 | 2
  /** Display name when this entry creates a new customer. */
  newCustomer?: string
  /** When the owner started saying this entry, for the accuracy card. */
  startedAt?: number
  /** True once the owner corrected the read-back. */
  corrected?: boolean
}

/** Changes the server made while running tools; the phone replays them on its copy. */
export type { Mutation }

/** What the screen should show alongside the spoken reply. */
export type View =
  | { type: 'none' }
  | { type: 'confirm'; pending: Pending }
  | { type: 'options'; options: string[] }
  | { type: 'amount'; suggestion?: number }
  | { type: 'saved'; entry: Entry }
  | { type: 'undone'; entry: Entry }
  | { type: 'summary'; summary: DaySummary }
  | { type: 'period'; days: number }
  | { type: 'dues'; customerIds: string[]; total: number }
  | { type: 'customer'; customerId: string }
  | { type: 'stock'; itemIds: string[] }
  | { type: 'call'; customerId: string }
  /** A WhatsApp message ready to send; the phone adds the UPI pay link. */
  | { type: 'whatsapp'; customerId: string; text: string; amount: number }
  | { type: 'item_added'; itemId: string }

export interface Turn {
  role: 'user' | 'assistant'
  text: string
}

/** The shop is loaded from the database by the server, never sent by the phone. */
export interface AgentRequest {
  mode: 'owner' | 'call'
  text: string
  alternatives?: string[]
  lang: Lang
  pending: Pending | null
  history: Turn[]
  /** Local midnight on the phone, so "today" matches the owner's clock. */
  dayStart: number
  now: number
  /** When the owner started speaking this sentence. */
  startedAt?: number
  callCustomerId?: string
}

export interface AgentResponse {
  reply: string
  mutations: Mutation[]
  pending: Pending | null
  view: View
  /** True when Munshi asked something and should listen right away. */
  expectReply: boolean
  call?: { ended: boolean; outcome?: CallOutcome; ownerReport?: string }
  /** The saved shop after this turn, straight from the database. */
  shop: Shop
  version: number
}

/** Keep the snapshot small: the last month of entries plus the latest one for undo. */
export function snapshot(shop: Shop, dayStart: number): Shop {
  const from = dayStart - 30 * 86_400_000
  const recent = shop.entries.filter((e) => e.at >= from)
  const last = shop.entries.at(-1)
  const entries = last && !recent.includes(last) ? [...recent, last] : recent
  return { ...shop, entries: entries.slice(-400) }
}
