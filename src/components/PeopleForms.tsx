import { useState } from 'preact/hooks'
import type { Lang, Unit } from '../shared/lang'
import { newCustomer, newItem, normalizePhone, type Mutation } from '../shared/ledger'
import { commit } from '../lib/account'
import { itemName, ui, unitLabel } from '../lib/i18n'
import { isValidUpi } from '../lib/pay'
import { shop, showToast } from '../lib/state'
import { CheckIcon } from './icons'
import { Sheet } from './Sheets'

const UNITS: Unit[] = ['kg', 'packet', 'litre', 'dozen', 'piece']
const num = (v: string) => {
  const n = Number(v.replace(/[^0-9.]/g, ''))
  return Number.isFinite(n) ? n : 0
}

export function CustomerForm({ lang, customerId, onClose }: { lang: Lang; customerId?: string; onClose: () => void }) {
  const t = ui[lang]
  const existing = shop.value.customers.find((c) => c.id === customerId)
  const [name, setName] = useState(existing?.name ?? '')
  const [phone, setPhone] = useState(existing?.phone ?? '')
  const [error, setError] = useState('')

  const save = () => {
    if (!name.trim()) return setError(t.fillName)
    const p = phone.trim() ? normalizePhone(phone) : null
    if (phone.trim() && !p) return setError(t.badPhone)
    // An empty phone string tells the server to clear the number.
    const change: Mutation = existing
      ? { type: 'update_customer', customerId: existing.id, patch: { name: name.trim(), phone: p ?? '' } }
      : { type: 'add_customer', customer: { ...newCustomer(name), phone: p ?? undefined } }
    onClose()
    void commit([change]).then((ok) => ok && showToast(`✓ ${t.saved}`))
  }

  return (
    <Sheet title={existing ? t.editCustomer : t.addCustomer} lang={lang} onClose={onClose}>
      <form
        class="editor"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <label class="field">
          <span>{t.name}</span>
          <input value={name} autoComplete="off" onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </label>
        <label class="field">
          <span>{t.phone}</span>
          <div class="money-input">
            <span class="rupee small">+91</span>
            <input
              inputMode="tel"
              autoComplete="off"
              value={phone}
              placeholder="98765 43210"
              onInput={(e) => setPhone((e.target as HTMLInputElement).value)}
            />
          </div>
        </label>
        {error && (
          <p class="form-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" class="btn save">
          <CheckIcon size={28} /> {t.save}
        </button>
      </form>
    </Sheet>
  )
}

export function ItemForm({ lang, itemId, onClose }: { lang: Lang; itemId?: string; onClose: () => void }) {
  const t = ui[lang]
  const existing = shop.value.items.find((i) => i.id === itemId)
  const [name, setName] = useState(existing ? itemName(existing, lang) : '')
  const [unit, setUnit] = useState<Unit>(existing?.unit ?? 'piece')
  const [price, setPrice] = useState(existing ? String(existing.price) : '')
  const [stock, setStock] = useState(existing ? String(existing.stock) : '')
  const [lowAt, setLowAt] = useState(existing ? String(existing.lowAt) : '2')
  const [error, setError] = useState('')

  const save = () => {
    if (!name.trim()) return setError(t.fillName)
    const changes: Mutation[] = []
    if (existing) {
      changes.push({
        type: 'update_item',
        itemId: existing.id,
        patch: { price: num(price), lowAt: num(lowAt), unit },
      })
      // A changed count is recorded as a stock entry so history stays truthful.
      if (num(stock) !== existing.stock) {
        changes.push({
          type: 'apply',
          op: { kind: 'stock', itemId: existing.id, mode: 'set', qty: num(stock) },
          meta: { via: 'manual' },
        })
      }
    } else {
      const item = newItem({
        name: name.trim(),
        unit,
        price: num(price),
        stock: num(stock),
        lowAt: num(lowAt),
        native: { en: name.trim(), hi: name.trim(), gu: name.trim(), [lang]: name.trim() },
      })
      changes.push({ type: 'add_item', item })
    }
    onClose()
    void commit(changes).then((ok) => ok && showToast(`✓ ${t.saved}`))
  }

  return (
    <Sheet title={existing ? t.editItem : t.addItem} lang={lang} onClose={onClose}>
      <form
        class="editor"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <label class="field">
          <span>{t.name}</span>
          <input
            value={name}
            disabled={Boolean(existing)}
            autoComplete="off"
            onInput={(e) => setName((e.target as HTMLInputElement).value)}
          />
        </label>
        <div class="seg units" role="radiogroup" aria-label={t.unit}>
          {UNITS.map((u) => (
            <button
              type="button"
              key={u}
              role="radio"
              aria-checked={unit === u}
              class={unit === u ? 'on' : ''}
              onClick={() => setUnit(u)}
            >
              {unitLabel(lang, u)}
            </button>
          ))}
        </div>
        <div class="field-row">
          <label class="field grow">
            <span>{t.price}</span>
            <div class="money-input">
              <span class="rupee">₹</span>
              <input inputMode="decimal" value={price} onInput={(e) => setPrice((e.target as HTMLInputElement).value)} />
            </div>
          </label>
        </div>
        <div class="field-row">
          <label class="field grow">
            <span>{t.stockNow}</span>
            <input inputMode="decimal" value={stock} onInput={(e) => setStock((e.target as HTMLInputElement).value)} />
          </label>
          <label class="field grow">
            <span>{t.lowAt}</span>
            <input inputMode="decimal" value={lowAt} onInput={(e) => setLowAt((e.target as HTMLInputElement).value)} />
          </label>
        </div>
        {error && (
          <p class="form-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" class="btn save">
          <CheckIcon size={28} /> {t.save}
        </button>
      </form>
    </Sheet>
  )
}

export function ShopForm({ lang, onClose }: { lang: Lang; onClose: () => void }) {
  const t = ui[lang]
  const s = shop.value
  const [name, setName] = useState(s.name)
  const [upi, setUpi] = useState(s.upi ?? '')
  const [error, setError] = useState('')

  const save = () => {
    if (!name.trim()) return setError(t.fillName)
    if (upi.trim() && !isValidUpi(upi)) return setError(t.badUpi)
    // An empty UPI string tells the server to clear it.
    const change: Mutation = {
      type: 'update_shop',
      patch: { name: name.trim().slice(0, 40), upi: upi.trim().toLowerCase() },
    }
    onClose()
    void commit([change]).then((ok) => ok && showToast(`✓ ${t.saved}`))
  }

  return (
    <Sheet title={t.shopSettings} lang={lang} onClose={onClose}>
      <form
        class="editor"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <label class="field">
          <span>{t.shopName}</span>
          <input value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </label>
        <label class="field">
          <span>{t.upiId}</span>
          <input
            value={upi}
            placeholder="sharmastore@okaxis"
            autoComplete="off"
            autoCapitalize="none"
            onInput={(e) => setUpi((e.target as HTMLInputElement).value)}
          />
        </label>
        {error && (
          <p class="form-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" class="btn save">
          <CheckIcon size={28} /> {t.save}
        </button>
      </form>
    </Sheet>
  )
}
