import type { Lang } from '../shared/lang'
import type { EntryKind, Item } from '../shared/model'
import { itemName } from '../lib/i18n'
import { BagIcon, BanknoteIcon, BookOpenIcon, BoxIcon, WalletIcon } from './icons'

const KIND_ICONS = {
  credit: BookOpenIcon,
  payment: BanknoteIcon,
  sale: BagIcon,
  expense: WalletIcon,
  stock: BoxIcon,
} as const

/** The one visual for an entry type, used everywhere an entry appears. */
export function KindIcon({ kind, size = 22, badge = true }: { kind: EntryKind; size?: number; badge?: boolean }) {
  const Icon = KIND_ICONS[kind]
  if (!badge) return <Icon size={size} />
  const box = size + 20
  return (
    <span
      class={`kind-badge k-${kind}`}
      aria-hidden="true"
      style={{ width: `${box}px`, height: `${box}px`, borderRadius: `${Math.round(box * 0.28)}px` }}
    >
      <Icon size={size} />
    </span>
  )
}

const TONES = [
  { bg: '#f3e3d3', fg: '#8a4b14' },
  { bg: '#e3eedf', fg: '#2f6b2f' },
  { bg: '#e2e8f3', fg: '#2c4f86' },
  { bg: '#f1e0e6', fg: '#8a2f4c' },
  { bg: '#ece5d2', fg: '#6b5a1e' },
  { bg: '#dfeeee', fg: '#1f6464' },
]

function hash(s: string) {
  let h = 0
  for (const ch of s) h = (h * 31 + ch.codePointAt(0)!) >>> 0
  return h
}

/** A letter mark for an item, in a steady colour per item. */
export function ItemMark({ item, lang, size = 40 }: { item: Item; lang: Lang; size?: number }) {
  const letter = Array.from(itemName(item, lang).trim())[0] ?? '?'
  const tone = TONES[hash(item.id) % TONES.length]
  return (
    <span
      class="item-mark"
      aria-hidden="true"
      style={{ background: tone.bg, color: tone.fg, width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.45)}px` }}
    >
      {letter.toUpperCase()}
    </span>
  )
}
