import type { Lang } from '../shared/lang'
import type { Entry } from '../shared/model'
import { customerName, fmt, itemName, rs, ui, unitLabel } from '../lib/i18n'
import { editor, shop } from '../lib/state'

export const KIND_ICON: Record<Entry['kind'], string> = {
  credit: '📕',
  payment: '💵',
  sale: '🛒',
  expense: '💸',
  stock: '📦',
}

export function kindLabel(kind: Entry['kind'], lang: Lang) {
  const t = ui[lang]
  return { credit: t.credit1, payment: t.payment, sale: t.sale, expense: t.expense, stock: t.stockUp }[kind]
}

/** One ledger line. Tap to edit. */
export function EntryRow({ entry, lang }: { entry: Entry; lang: Lang }) {
  const s = shop.value
  const c = s.customers.find((x) => x.id === entry.customerId)
  const it = s.items.find((x) => x.id === entry.itemId)
  const time = new Date(entry.at).toLocaleTimeString(`${lang}-IN`, { hour: 'numeric', minute: '2-digit' })
  const title = c ? customerName(c, lang) : it ? itemName(it, lang) : entry.note || kindLabel(entry.kind, lang)
  const stockChange = entry.kind === 'stock' ? (entry.delta?.stock ?? entry.qty ?? 0) : 0
  const sign = entry.kind === 'credit' ? 'due' : entry.kind === 'expense' ? 'out' : 'in'

  return (
    <li>
      <button class="entry-row" onClick={() => (editor.value = { entryId: entry.id })}>
        <span class={`entry-icon k-${entry.kind}`} aria-hidden="true">
          {KIND_ICON[entry.kind]}
        </span>
        <span class="entry-main">
          <span class="entry-title">{title}</span>
          <span class="entry-sub">
            {kindLabel(entry.kind, lang)}
            {it && entry.qty ? ` · ${fmt(entry.qty)} ${unitLabel(lang, it.unit)}` : ''}
            {c && it ? ` · ${itemName(it, lang)}` : ''} · {time}
          </span>
        </span>
        {entry.kind === 'stock' ? (
          <span class="entry-amt">
            {stockChange > 0 ? '+' : ''}
            {fmt(stockChange)} {it ? unitLabel(lang, it.unit) : ''}
          </span>
        ) : (
          <span class={`entry-amt ${sign}`}>{rs(entry.amount)}</span>
        )}
      </button>
    </li>
  )
}
