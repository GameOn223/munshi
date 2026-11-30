import { useState } from 'preact/hooks'
import type { Lang } from '../shared/lang'
import { whoOwes } from '../shared/ledger'
import type { Entry, EntryKind } from '../shared/model'
import { startOfDay } from '../shared/seed'
import { send } from '../lib/controller'
import { customerName, fmt, itemName, rs, spoken, ui, unitLabel } from '../lib/i18n'
import { commit, resetDemoServer } from '../lib/account'
import { editor, mode, shop } from '../lib/state'
import { EntryRow, kindLabel } from './EntryRow'
import { ItemMark, KindIcon } from './Marks'
import { BellIcon, BoxIcon, ChartIcon, PencilIcon, PhoneIcon, StoreIcon, UsersIcon, XIcon } from './icons'
import { TopBar } from './Nav'
import { CustomerForm, ItemForm, ShopForm } from './PeopleForms'

type Tab = 'entries' | 'customers' | 'stock'
type Form = null | { type: 'customer'; id?: string } | { type: 'item'; id?: string } | { type: 'shop' }
const DAY = 86_400_000

export function Khata({ lang }: { lang: Lang }) {
  const t = ui[lang]
  const [tab, setTab] = useState<Tab>('entries')
  const [kind, setKind] = useState<EntryKind | 'all'>('all')
  const [customerId, setCustomerId] = useState<string | null>(null)
  const [form, setForm] = useState<Form>(null)
  const s = shop.value

  const filtered = s.entries
    .filter((e) => (kind === 'all' || e.kind === kind) && (!customerId || e.customerId === customerId))
    .slice()
    .reverse()
  const groups = groupByDay(filtered)
  const today = startOfDay(Date.now())
  const dayLabel = (d: number) =>
    d === today
      ? t.todayWord
      : d === today - DAY
        ? t.yesterday
        : new Intl.DateTimeFormat(`${lang}-IN`, { weekday: 'short', day: 'numeric', month: 'short' }).format(d)
  const filterCustomer = s.customers.find((c) => c.id === customerId)

  const toggleReminders = (id: string) => {
    const c = s.customers.find((x) => x.id === id)
    if (c) void commit([{ type: 'update_customer', customerId: id, patch: { remindersOff: !c.remindersOff } }])
  }

  return (
    <main class="page">
      <TopBar lang={lang} />
      <div class="page-body">
        <div class="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'entries'} onClick={() => setTab('entries')}>
            <ChartIcon size={22} /> {t.entries}
          </button>
          <button role="tab" aria-selected={tab === 'customers'} onClick={() => setTab('customers')}>
            <UsersIcon size={22} /> {t.customers}
          </button>
          <button role="tab" aria-selected={tab === 'stock'} onClick={() => setTab('stock')}>
            <BoxIcon size={22} /> {t.stock}
          </button>
        </div>

        {tab === 'entries' && (
          <>
            <div class="chips filter">
              <button class={`chip ${kind === 'all' ? 'on' : ''}`} onClick={() => setKind('all')}>
                {t.all}
              </button>
              {(['credit', 'payment', 'sale', 'expense', 'stock'] as EntryKind[]).map((k) => (
                <button key={k} class={`chip ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>
                  <KindIcon kind={k} size={18} badge={false} /> {kindLabel(k, lang)}
                </button>
              ))}
            </div>
            {filterCustomer && (
              <button class="chip on person-filter" onClick={() => setCustomerId(null)}>
                {customerName(filterCustomer, lang)} · {rs(filterCustomer.balance)} <XIcon size={16} />
              </button>
            )}
            {groups.length ? (
              groups.map(([day, entries]) => (
                <section key={day} class="day-group">
                  <h3 class="day-head">
                    <span>{dayLabel(day)}</span>
                    <span class="muted">{entries.length}</span>
                  </h3>
                  <ul class="entry-list card">
                    {entries.map((e) => (
                      <EntryRow key={e.id} entry={e} lang={lang} />
                    ))}
                  </ul>
                </section>
              ))
            ) : (
              <p class="muted empty">{t.none}</p>
            )}
            {mode.value === 'demo' && (
              <button
                class="btn ghost danger"
                onClick={() => {
                  void resetDemoServer()
                  setCustomerId(null)
                }}
              >
                {t.reset}
              </button>
            )}
          </>
        )}

        {tab === 'customers' && (
          <button class="card shop-card" onClick={() => setForm({ type: 'shop' })}>
            <span class="row-name"><StoreIcon size={22} /> {t.shopSettings}</span>
            <span class={`badge ${s.upi ? 'ok' : 'warn'}`}>
              {t.upiId}: {s.upi ?? '—'}
            </span>
          </button>
        )}

        {tab === 'customers' && (
          <ul class="rows card">
            {[...whoOwes(s), ...s.customers.filter((c) => c.balance <= 0)].map((c) => (
              <li key={c.id} class="row tall">
                <button
                  class="row-link"
                  onClick={() => {
                    setCustomerId(c.id)
                    setKind('all')
                    setTab('entries')
                  }}
                >
                  <span class="avatar">{customerName(c, lang).charAt(0)}</span>
                  <span class="row-name">
                    {customerName(c, lang)}
                    {c.promise && (
                      <small class="badge ok">
                        {t.promised}{' '}
                        {new Intl.DateTimeFormat(`${lang}-IN`, { day: 'numeric', month: 'short' }).format(c.promise.due)}
                      </small>
                    )}
                  </span>
                  <span class={`row-amt ${c.balance > 0 ? 'due' : ''}`}>{rs(c.balance)}</span>
                </button>
                <label class="switch" title={t.reminders}>
                  <input
                    type="checkbox"
                    checked={!c.remindersOff}
                    aria-label={`${t.reminders} ${c.name}`}
                    onChange={() => toggleReminders(c.id)}
                  />
                  <span aria-hidden="true"><BellIcon size={22} /></span>
                </label>
                <button class="icon-btn edit" aria-label={`${t.editCustomer} ${c.name}`} onClick={() => setForm({ type: 'customer', id: c.id })}>
                  <PencilIcon size={20} />
                </button>
                {c.balance > 0 && !c.remindersOff && (
                  <button
                    class="icon-btn call"
                    aria-label={`${t.remind} ${c.name}`}
                    onClick={() => void send(spoken.remind[lang](c.name))}
                  >
                    <PhoneIcon size={22} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {tab === 'stock' && (
          <ul class="rows card">
            {s.items.map((it) => {
              const low = it.flaggedLow || it.stock <= it.lowAt
              return (
                <li key={it.id} class="row">
                  <button class="row-link" onClick={() => setForm({ type: 'item', id: it.id })}>
                    <ItemMark item={it} lang={lang} />
                    <span class="row-name">
                      {itemName(it, lang)}
                      <small class="muted">
                        {rs(it.price)}/{unitLabel(lang, it.unit)}
                      </small>
                    </span>
                    <span class="row-amt">
                      {fmt(it.stock)} {unitLabel(lang, it.unit)}
                    </span>
                    {low && <span class="badge low">{t.low}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <button
        class="fab"
        aria-label={tab === 'customers' ? t.addCustomer : tab === 'stock' ? t.addItem : t.addEntry}
        onClick={() =>
          tab === 'customers'
            ? setForm({ type: 'customer' })
            : tab === 'stock'
              ? setForm({ type: 'item' })
              : (editor.value = {})
        }
      >
        <span aria-hidden="true">+</span>
        <span class="fab-label">{tab === 'customers' ? t.addCustomer : tab === 'stock' ? t.addItem : t.addEntry}</span>
      </button>

      {form?.type === 'customer' && <CustomerForm key={form.id ?? 'new'} lang={lang} customerId={form.id} onClose={() => setForm(null)} />}
      {form?.type === 'item' && <ItemForm key={form.id ?? 'new'} lang={lang} itemId={form.id} onClose={() => setForm(null)} />}
      {form?.type === 'shop' && <ShopForm lang={lang} onClose={() => setForm(null)} />}
    </main>
  )
}

function groupByDay(entries: Entry[]): [number, Entry[]][] {
  const map = new Map<number, Entry[]>()
  for (const e of entries) {
    const d = startOfDay(e.at)
    const list = map.get(d)
    if (list) list.push(e)
    else map.set(d, [e])
  }
  return [...map.entries()]
}
