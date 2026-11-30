import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import type { Lang } from '../shared/lang'
import { soundKey, toLatin } from '../shared/match'
import type { Customer, Entry, EntryKind, Item } from '../shared/model'
import { startOfDay } from '../shared/seed'
import { send } from '../lib/controller'
import { customerName, fmt, itemName, rs, spoken, ui, unitLabel } from '../lib/i18n'
import { commit, resetDemoServer } from '../lib/account'
import { editor, khataTab, mode, shop, type KhataTab } from '../lib/state'
import { EntryRow, kindLabel } from './EntryRow'
import { ItemMark, KindIcon } from './Marks'
import { BellIcon, BoxIcon, ChartIcon, PencilIcon, PhoneIcon, StoreIcon, UsersIcon, XIcon } from './icons'
import { TopBar } from './Nav'
import { CustomerForm, ItemForm, ShopForm } from './PeopleForms'

type Form = null | { type: 'customer'; id?: string } | { type: 'item'; id?: string } | { type: 'shop' }
const DAY = 86_400_000
const KINDS: EntryKind[] = ['credit', 'payment', 'sale', 'expense', 'stock']

/** Search that works across scripts: "ramesh" finds रमेश and રમેશ. */
function matches(query: string, ...texts: (string | undefined)[]) {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const qKey = soundKey(q)
  return texts.some((t) => {
    if (!t) return false
    const raw = t.toLowerCase()
    if (raw.includes(q)) return true
    const latin = toLatin(t).toLowerCase()
    return latin.includes(q) || (qKey.length >= 3 && soundKey(t).includes(qKey))
  })
}

export function Khata({ lang }: { lang: Lang }) {
  const t = ui[lang]
  const tab = khataTab.value
  const [form, setForm] = useState<Form>(null)
  const setTab = (next: KhataTab) => (khataTab.value = next)

  return (
    <main class="page">
      <TopBar lang={lang} />
      <div class="page-body">
        <div class="segmented" role="tablist">
          <TabButton on={tab === 'entries'} onClick={() => setTab('entries')} icon={<ChartIcon size={24} />} label={t.entries} />
          <TabButton on={tab === 'customers'} onClick={() => setTab('customers')} icon={<UsersIcon size={24} />} label={t.customers} />
          <TabButton on={tab === 'stock'} onClick={() => setTab('stock')} icon={<BoxIcon size={24} />} label={t.stock} />
        </div>

        {tab === 'entries' && <EntriesTab lang={lang} />}
        {tab === 'customers' && <CustomersTab lang={lang} onEdit={(id) => setForm({ type: 'customer', id })} onShop={() => setForm({ type: 'shop' })} />}
        {tab === 'stock' && <StockTab lang={lang} onEdit={(id) => setForm({ type: 'item', id })} />}
      </div>

      <button
        class="fab"
        aria-label={tab === 'customers' ? t.addCustomer : tab === 'stock' ? t.addItem : t.addEntry}
        onClick={() =>
          tab === 'customers' ? setForm({ type: 'customer' }) : tab === 'stock' ? setForm({ type: 'item' }) : (editor.value = {})
        }
      >
        <span class="fab-plus" aria-hidden="true">
          +
        </span>
        <span>{tab === 'customers' ? t.addCustomer : tab === 'stock' ? t.addItem : t.addEntry}</span>
      </button>

      {form?.type === 'customer' && <CustomerForm key={form.id ?? 'new'} lang={lang} customerId={form.id} onClose={() => setForm(null)} />}
      {form?.type === 'item' && <ItemForm key={form.id ?? 'new'} lang={lang} itemId={form.id} onClose={() => setForm(null)} />}
      {form?.type === 'shop' && <ShopForm lang={lang} onClose={() => setForm(null)} />}
    </main>
  )
}

function TabButton({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: ComponentChildren; label: string }) {
  return (
    <button role="tab" aria-selected={on} class={on ? 'on' : ''} onClick={onClick}>
      {icon}
      <span>{label}</span>
    </button>
  )
}

function SearchBox({ value, onInput, placeholder }: { value: string; onInput: (v: string) => void; placeholder: string }) {
  return (
    <label class="search">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-4-4" />
      </svg>
      <input type="search" value={value} placeholder={placeholder} aria-label={placeholder} onInput={(e) => onInput((e.target as HTMLInputElement).value)} />
      {value && (
        <button type="button" class="search-clear" aria-label="clear" onClick={() => onInput('')}>
          <XIcon size={18} />
        </button>
      )}
    </label>
  )
}

function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <label class="select">
      <span class="select-label">{label}</span>
      <select value={value} onChange={(e) => onChange((e.target as HTMLSelectElement).value as T)}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ComponentChildren }) {
  return (
    <button class={`filter-chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  )
}

function ResultLine({ count, active, onClear, lang }: { count: number; active: boolean; onClear: () => void; lang: Lang }) {
  const t = ui[lang]
  return (
    <div class="result-line">
      <span>{t.results.replace('{n}', String(count))}</span>
      {active && (
        <button class="link-btn" onClick={onClear}>
          <XIcon size={16} />
          <span>{t.clearFilters}</span>
        </button>
      )}
    </div>
  )
}

// ---------- entries ----------

type Range = 'today' | '7' | '30' | 'all'
type EntrySort = 'newest' | 'oldest' | 'high' | 'low'

function EntriesTab({ lang }: { lang: Lang }) {
  const t = ui[lang]
  const s = shop.value
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<EntryKind | 'all'>('all')
  const [range, setRange] = useState<Range>('all')
  const [sort, setSort] = useState<EntrySort>('newest')

  const today = startOfDay(Date.now())
  const from = range === 'today' ? today : range === '7' ? today - 6 * DAY : range === '30' ? today - 29 * DAY : 0
  const nameOf = (e: Entry) => {
    const c = s.customers.find((x) => x.id === e.customerId)
    const it = s.items.find((x) => x.id === e.itemId)
    return [c?.name, c ? customerName(c, lang) : undefined, it?.name, it ? itemName(it, lang) : undefined, e.note]
  }
  const list = s.entries
    .filter((e) => (kind === 'all' || e.kind === kind) && e.at >= from && matches(query, ...nameOf(e)))
    .sort((a, b) =>
      sort === 'newest' ? b.at - a.at : sort === 'oldest' ? a.at - b.at : sort === 'high' ? b.amount - a.amount : a.amount - b.amount,
    )
  const byDay = sort === 'newest' || sort === 'oldest'
  const active = Boolean(query) || kind !== 'all' || range !== 'all' || sort !== 'newest'
  const dayLabel = (d: number) =>
    d === today
      ? t.todayWord
      : d === today - DAY
        ? t.yesterday
        : new Intl.DateTimeFormat(`${lang}-IN`, { weekday: 'short', day: 'numeric', month: 'short' }).format(d)

  return (
    <>
      <div class="filters">
        <SearchBox value={query} onInput={setQuery} placeholder={t.searchHint} />
        <div class="filter-row">
          <Select
            label={t.range}
            value={range}
            onChange={setRange}
            options={[
              ['all', t.rangeAll],
              ['today', t.rangeToday],
              ['7', t.range7],
              ['30', t.range30],
            ]}
          />
          <Select
            label={t.sortBy}
            value={sort}
            onChange={setSort}
            options={[
              ['newest', t.newest],
              ['oldest', t.oldest],
              ['high', t.amountHigh],
              ['low', t.amountLow],
            ]}
          />
        </div>
        <div class="chip-wrap">
          <Chip on={kind === 'all'} onClick={() => setKind('all')}>
            <span>{t.all}</span>
          </Chip>
          {KINDS.map((k) => (
            <Chip key={k} on={kind === k} onClick={() => setKind(k)}>
              <KindIcon kind={k} size={18} badge={false} />
              <span>{kindLabel(k, lang)}</span>
            </Chip>
          ))}
        </div>
      </div>

      <ResultLine
        count={list.length}
        active={active}
        lang={lang}
        onClear={() => {
          setQuery('')
          setKind('all')
          setRange('all')
          setSort('newest')
        }}
      />

      {list.length === 0 ? (
        <p class="empty">{t.none}</p>
      ) : byDay ? (
        groupByDay(list).map(([day, entries]) => (
          <section key={day} class="day-group">
            <h3 class="day-head">
              <span>{dayLabel(day)}</span>
              <span class="muted">{rs(entries.filter((e) => e.kind === 'sale').reduce((a, e) => a + e.amount, 0))}</span>
            </h3>
            <ul class="entry-list card">
              {entries.map((e) => (
                <EntryRow key={e.id} entry={e} lang={lang} />
              ))}
            </ul>
          </section>
        ))
      ) : (
        <ul class="entry-list card">
          {list.map((e) => (
            <EntryRow key={e.id} entry={e} lang={lang} />
          ))}
        </ul>
      )}

      {mode.value === 'demo' && (
        <button class="btn ghost danger" onClick={() => void resetDemoServer()}>
          {t.reset}
        </button>
      )}
    </>
  )
}

// ---------- customers ----------

type CustomerFilter = 'all' | 'due' | 'promised' | 'overdue'
type CustomerSort = 'due' | 'name' | 'promise'

function CustomersTab({ lang, onEdit, onShop }: { lang: Lang; onEdit: (id: string) => void; onShop: () => void }) {
  const t = ui[lang]
  const s = shop.value
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<CustomerFilter>('all')
  const [sort, setSort] = useState<CustomerSort>('due')
  const today = startOfDay(Date.now())

  const pass = (c: Customer) =>
    filter === 'due'
      ? c.balance > 0
      : filter === 'promised'
        ? Boolean(c.promise)
        : filter === 'overdue'
          ? Boolean(c.promise && c.promise.due < today && c.balance > 0)
          : true
  const list = s.customers
    .filter((c) => pass(c) && matches(query, c.name, customerName(c, lang), c.phone))
    .sort((a, b) =>
      sort === 'name'
        ? customerName(a, lang).localeCompare(customerName(b, lang))
        : sort === 'promise'
          ? (a.promise?.due ?? Infinity) - (b.promise?.due ?? Infinity)
          : b.balance - a.balance,
    )
  const total = list.reduce((sum, c) => sum + Math.max(0, c.balance), 0)
  const active = Boolean(query) || filter !== 'all' || sort !== 'due'
  const toggleReminders = (c: Customer) =>
    void commit([{ type: 'update_customer', customerId: c.id, patch: { remindersOff: !c.remindersOff } }])
  const shortDate = new Intl.DateTimeFormat(`${lang}-IN`, { day: 'numeric', month: 'short' })

  return (
    <>
      <button class="card shop-card" onClick={onShop}>
        <span class="shop-card-name">
          <StoreIcon size={24} />
          <span>{t.shopSettings}</span>
        </span>
        <span class={`badge ${s.upi ? 'ok' : 'warn'}`}>
          {t.upiId}: {s.upi ?? '—'}
        </span>
      </button>

      <div class="filters">
        <SearchBox value={query} onInput={setQuery} placeholder={t.search} />
        <div class="filter-row">
          <Select
            label={t.sortBy}
            value={sort}
            onChange={setSort}
            options={[
              ['due', t.mostDue],
              ['name', t.nameAZ],
              ['promise', t.promiseSoon],
            ]}
          />
        </div>
        <div class="chip-wrap">
          <Chip on={filter === 'all'} onClick={() => setFilter('all')}>
            <span>{t.all}</span>
          </Chip>
          <Chip on={filter === 'due'} onClick={() => setFilter('due')}>
            <span>{t.onlyDue}</span>
          </Chip>
          <Chip on={filter === 'promised'} onClick={() => setFilter('promised')}>
            <span>{t.onlyPromised}</span>
          </Chip>
          <Chip on={filter === 'overdue'} onClick={() => setFilter('overdue')}>
            <span>{t.onlyOverdue}</span>
          </Chip>
        </div>
      </div>

      <ResultLine
        count={list.length}
        active={active}
        lang={lang}
        onClear={() => {
          setQuery('')
          setFilter('all')
          setSort('due')
        }}
      />
      {list.length > 0 && (
        <p class="total-line">
          {t.total}: <strong class="due">{rs(total)}</strong>
        </p>
      )}

      {list.length === 0 ? (
        <p class="empty">{t.none}</p>
      ) : (
        <ul class="people card">
          {list.map((c) => {
            const late = Boolean(c.promise && c.promise.due < today && c.balance > 0)
            return (
              <li key={c.id} class="person-row">
                <button class="person-main" onClick={() => onEdit(c.id)}>
                  <span class="avatar">{customerName(c, lang).charAt(0)}</span>
                  <span class="person-text">
                    <span class="person-name">{customerName(c, lang)}</span>
                    {c.promise && (
                      <span class={`badge ${late ? 'low' : 'ok'}`}>
                        {late ? t.overdue : t.promised} {shortDate.format(c.promise.due)}
                      </span>
                    )}
                  </span>
                  <span class={`person-amt ${c.balance > 0 ? 'due' : ''}`}>{rs(c.balance)}</span>
                </button>
                <div class="person-actions">
                  <button
                    class={`round-btn ${c.remindersOff ? '' : 'on'}`}
                    aria-pressed={!c.remindersOff}
                    aria-label={`${t.reminders} ${c.name}`}
                    onClick={() => toggleReminders(c)}
                  >
                    <BellIcon size={22} />
                  </button>
                  <button class="round-btn" aria-label={`${t.editCustomer} ${c.name}`} onClick={() => onEdit(c.id)}>
                    <PencilIcon size={20} />
                  </button>
                  {c.balance > 0 && !c.remindersOff && (
                    <button class="round-btn call" aria-label={`${t.remind} ${c.name}`} onClick={() => void send(spoken.remind[lang](c.name))}>
                      <PhoneIcon size={22} />
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

// ---------- stock ----------

type StockFilter = 'all' | 'low'
type StockSort = 'low' | 'name' | 'most'

function StockTab({ lang, onEdit }: { lang: Lang; onEdit: (id: string) => void }) {
  const t = ui[lang]
  const s = shop.value
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<StockFilter>('all')
  const [sort, setSort] = useState<StockSort>('low')
  const isLow = (i: Item) => Boolean(i.flaggedLow || i.stock <= i.lowAt)
  const ratio = (i: Item) => i.stock / Math.max(i.lowAt, 1)

  const list = s.items
    .filter((i) => (filter === 'all' || isLow(i)) && matches(query, i.name, itemName(i, lang), ...i.aliases))
    .sort((a, b) =>
      sort === 'name' ? itemName(a, lang).localeCompare(itemName(b, lang)) : sort === 'most' ? b.stock - a.stock : ratio(a) - ratio(b),
    )
  const active = Boolean(query) || filter !== 'all' || sort !== 'low'

  return (
    <>
      <div class="filters">
        <SearchBox value={query} onInput={setQuery} placeholder={t.search} />
        <div class="filter-row">
          <Select
            label={t.sortBy}
            value={sort}
            onChange={setSort}
            options={[
              ['low', t.lowFirst],
              ['name', t.nameAZ],
              ['most', t.mostStock],
            ]}
          />
        </div>
        <div class="chip-wrap">
          <Chip on={filter === 'all'} onClick={() => setFilter('all')}>
            <span>{t.all}</span>
          </Chip>
          <Chip on={filter === 'low'} onClick={() => setFilter('low')}>
            <span>{t.onlyLow}</span>
          </Chip>
        </div>
      </div>

      <ResultLine
        count={list.length}
        active={active}
        lang={lang}
        onClear={() => {
          setQuery('')
          setFilter('all')
          setSort('low')
        }}
      />

      {list.length === 0 ? (
        <p class="empty">{t.none}</p>
      ) : (
        <ul class="people card">
          {list.map((it) => (
            <li key={it.id} class="person-row">
              <button class="person-main" onClick={() => onEdit(it.id)}>
                <ItemMark item={it} lang={lang} size={44} />
                <span class="person-text">
                  <span class="person-name">{itemName(it, lang)}</span>
                  <span class="muted small">
                    {rs(it.price)} / {unitLabel(lang, it.unit)}
                  </span>
                </span>
                <span class="stock-figure">
                  <span class="person-amt">
                    {fmt(it.stock)} {unitLabel(lang, it.unit)}
                  </span>
                  {isLow(it) && <span class="badge low">{t.low}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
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
