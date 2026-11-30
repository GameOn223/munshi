import { useState } from 'preact/hooks'
import type { Lang, StockMode } from '../shared/lang'
import { apply, BIG_AMOUNT, deleteEntry, editEntry, entryToOp, type Op } from '../shared/ledger'
import type { EntryKind } from '../shared/model'
import { customerName, itemName, rs, ui, unitLabel } from '../lib/i18n'
import { editor, shop, showToast } from '../lib/state'
import { CheckIcon } from './icons'
import { KIND_ICON, kindLabel } from './EntryRow'
import { Sheet } from './Sheets'

const KINDS: EntryKind[] = ['credit', 'payment', 'sale', 'expense', 'stock']
const NEW = '__new__'

const num = (v: string) => {
  const n = Number(v.replace(/[^0-9.]/g, ''))
  return Number.isFinite(n) ? n : 0
}

/** Add or edit an entry by hand. Same ledger code as voice, so balances stay exact. */
export function EntryEditor({ lang }: { lang: Lang }) {
  const ed = editor.value
  const s = shop.value
  const existing = ed?.entryId ? s.entries.find((e) => e.id === ed.entryId) : undefined
  const init: Partial<Op> & { kind: EntryKind } = existing
    ? entryToOp(existing)
    : { kind: ed?.kind ?? 'credit' }

  const t = ui[lang]
  const [kind, setKind] = useState<EntryKind>(init.kind)
  const [customerId, setCustomerId] = useState('customerId' in init ? (init.customerId ?? '') : '')
  const [newName, setNewName] = useState('')
  const [itemId, setItemId] = useState('itemId' in init ? (init.itemId ?? '') : '')
  const [qty, setQty] = useState('qty' in init && init.qty ? String(init.qty) : '')
  const [amount, setAmount] = useState('amount' in init && init.amount ? String(init.amount) : '')
  const [note, setNote] = useState('note' in init ? (init.note ?? '') : '')
  const [mode, setMode] = useState<StockMode>('mode' in init && init.mode ? init.mode : 'add')
  const [armed, setArmed] = useState<'big' | 'delete' | null>(null)
  const [error, setError] = useState('')

  if (!ed) return null
  const close = () => (editor.value = null)
  const item = s.items.find((i) => i.id === itemId)
  const hasCustomer = kind === 'credit' || kind === 'payment'
  const hasItem = kind === 'credit' || kind === 'sale' || kind === 'stock'
  const hasAmount = kind !== 'stock'
  const suggestion = hasAmount && !amount && item && num(qty) > 0 ? Math.round(item.price * num(qty) * 100) / 100 : 0

  const build = (): Op | string => {
    const amt = num(amount)
    const q = num(qty)
    if (kind === 'stock') {
      if (!item) return t.pickItem
      if (!(q > 0) && mode !== 'set') return t.fillQty
      return { kind: 'stock', itemId: item.id, mode, qty: q }
    }
    if (!(amt > 0)) return t.fillAmount
    if (kind === 'expense') return { kind, amount: amt, note: note.trim() || undefined }
    if (kind === 'sale') return { kind, amount: amt, itemId: item?.id, qty: item && q > 0 ? q : undefined }
    if (customerId === NEW ? !newName.trim() : !customerId) return t.pickCustomer
    return {
      kind,
      amount: amt,
      customerId: customerId === NEW ? undefined : customerId,
      newCustomer: customerId === NEW ? newName.trim() : undefined,
      itemId: kind === 'credit' ? item?.id : undefined,
      qty: kind === 'credit' && item && q > 0 ? q : undefined,
    }
  }

  const save = () => {
    const op = build()
    if (typeof op === 'string') return setError(op)
    if (op.kind !== 'stock' && op.amount > BIG_AMOUNT && armed !== 'big') {
      setError('')
      return setArmed('big')
    }
    const result = existing ? editEntry(s, existing.id, op) : apply(s, op)
    const meta = existing?.meta ?? { via: 'manual' as const }
    shop.value = {
      ...result.shop,
      entries: result.shop.entries.map((e) => (e.id === result.entry.id ? { ...e, meta } : e)),
    }
    showToast(`✓ ${t.saved}`)
    close()
  }

  const remove = () => {
    if (!existing) return
    if (armed !== 'delete') return setArmed('delete')
    const r = deleteEntry(s, existing.id)
    if (r) shop.value = r.shop
    showToast(t.deleted)
    close()
  }

  return (
    <Sheet title={existing ? t.editEntry : t.addEntry} lang={lang} onClose={close}>
      <form
        class="editor"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <div class="seg kinds" role="radiogroup" aria-label={t.entries}>
          {KINDS.map((k) => (
            <button
              type="button"
              key={k}
              role="radio"
              aria-checked={kind === k}
              class={kind === k ? 'on' : ''}
              onClick={() => {
                setKind(k)
                setArmed(null)
                setError('')
              }}
            >
              <span aria-hidden="true">{KIND_ICON[k]}</span>
              {kindLabel(k, lang)}
            </button>
          ))}
        </div>

        {hasCustomer && (
          <label class="field">
            <span>{t.customer}</span>
            <select value={customerId} onChange={(e) => setCustomerId((e.target as HTMLSelectElement).value)}>
              <option value="">{t.pickCustomer}</option>
              {s.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {customerName(c, lang)} · {rs(c.balance)}
                </option>
              ))}
              {kind === 'credit' && <option value={NEW}>{t.newOption}</option>}
            </select>
          </label>
        )}
        {hasCustomer && customerId === NEW && (
          <label class="field">
            <span>{t.newName}</span>
            <input value={newName} autoComplete="off" onInput={(e) => setNewName((e.target as HTMLInputElement).value)} />
          </label>
        )}

        {hasItem && (
          <div class="field-row">
            <label class="field grow">
              <span>{t.item}</span>
              <select value={itemId} onChange={(e) => setItemId((e.target as HTMLSelectElement).value)}>
                <option value="">{kind === 'stock' ? t.pickItem : t.noItem}</option>
                {s.items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.icon} {itemName(i, lang)}
                  </option>
                ))}
              </select>
            </label>
            {(itemId || kind === 'stock') && (
              <label class="field qty">
                <span>
                  {t.qty}
                  {item ? ` (${unitLabel(lang, item.unit)})` : ''}
                </span>
                <input inputMode="decimal" value={qty} onInput={(e) => setQty((e.target as HTMLInputElement).value)} />
              </label>
            )}
          </div>
        )}

        {kind === 'stock' && (
          <div class="seg" role="radiogroup" aria-label={t.stock}>
            {(
              [
                ['add', t.stockAdd],
                ['remove', t.stockRemove],
                ['set', t.stockSet],
              ] as [StockMode, string][]
            ).map(([m, label]) => (
              <button
                type="button"
                key={m}
                role="radio"
                aria-checked={mode === m}
                class={mode === m ? 'on' : ''}
                onClick={() => setMode(m)}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {hasAmount && (
          <label class="field">
            <span>{t.amount}</span>
            <div class="money-input">
              <span class="rupee">₹</span>
              <input
                inputMode="decimal"
                value={amount}
                placeholder="0"
                onInput={(e) => {
                  setAmount((e.target as HTMLInputElement).value)
                  setArmed(null)
                }}
              />
            </div>
          </label>
        )}
        {suggestion > 0 && (
          <button type="button" class="btn suggestion" onClick={() => setAmount(String(suggestion))}>
            {t.useSuggestion} {rs(suggestion)}
            {item ? ` (${qty} × ${rs(item.price)})` : ''}
          </button>
        )}

        {kind === 'expense' && (
          <label class="field">
            <span>{t.note}</span>
            <input value={note} onInput={(e) => setNote((e.target as HTMLInputElement).value)} />
          </label>
        )}

        {error && (
          <p class="form-error" role="alert">
            {error}
          </p>
        )}
        {armed === 'big' && (
          <p class="form-warn" role="alert">
            {t.confirmBig}
          </p>
        )}

        <button type="submit" class={`btn save ${armed === 'big' ? 'armed' : ''}`}>
          <CheckIcon size={28} /> {t.save}
        </button>
        {existing && (
          <button type="button" class={`btn delete ${armed === 'delete' ? 'armed' : ''}`} onClick={remove}>
            {armed === 'delete' ? t.confirmDelete : t.del}
          </button>
        )}
      </form>
    </Sheet>
  )
}
