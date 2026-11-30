import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import type { Lang } from '../shared/lang'
import { lowStock, summary, whoOwes } from '../shared/ledger'
import { chooseLang, send } from '../lib/controller'
import { customerName, fmt, itemName, LANG_LABEL, rs, SAMPLES, spoken, ui, unitLabel } from '../lib/i18n'
import { lang as langSignal, overlay, resetDemo, shop } from '../lib/state'
import { BoxIcon, ChartIcon, PhoneIcon, UndoIcon, UsersIcon, XIcon } from './icons'
import { ItemRows } from './ViewCard'

function Sheet({ title, children, lang }: { title: string; children: ComponentChildren; lang: Lang }) {
  return (
    <div class="sheet-backdrop" onClick={() => (overlay.value = null)}>
      <div class="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header class="sheet-head">
          <h2>{title}</h2>
          <button class="icon-btn" aria-label={ui[lang].close} onClick={() => (overlay.value = null)}>
            <XIcon size={26} />
          </button>
        </header>
        <div class="sheet-body">{children}</div>
      </div>
    </div>
  )
}

const KIND_ICON: Record<string, string> = { credit: '📕', payment: '💵', sale: '🛒', expense: '💸', stock: '📦' }

export function LedgerSheet({ lang }: { lang: Lang }) {
  const t = ui[lang]
  const [tab, setTab] = useState<'customers' | 'stock' | 'today'>('customers')
  const s = shop.value
  const dayStart = new Date().setHours(0, 0, 0, 0)
  const today = s.entries.filter((e) => e.at >= dayStart).slice().reverse()
  const sum = summary(s)
  const owes = whoOwes(s)
  const rest = s.customers.filter((c) => c.balance <= 0)
  const low = new Set(lowStock(s).map((i) => i.id))

  const toggleReminders = (id: string) => {
    shop.value = {
      ...s,
      customers: s.customers.map((c) => (c.id === id ? { ...c, remindersOff: !c.remindersOff } : c)),
    }
  }

  return (
    <Sheet title={`${t.ledger} · ${s.name}`} lang={lang}>
      <div class="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'customers'} onClick={() => setTab('customers')}>
          <UsersIcon size={22} /> {t.customers}
        </button>
        <button role="tab" aria-selected={tab === 'stock'} onClick={() => setTab('stock')}>
          <BoxIcon size={22} /> {t.stock}
          {low.size > 0 && <span class="dot">{low.size}</span>}
        </button>
        <button role="tab" aria-selected={tab === 'today'} onClick={() => setTab('today')}>
          <ChartIcon size={22} /> {t.entries}
        </button>
      </div>

      {tab === 'customers' && (
        <ul class="rows">
          {[...owes, ...rest].map((c) => (
            <li key={c.id} class="row tall">
              <span class="avatar">{customerName(c, lang).charAt(0)}</span>
              <span class="row-name">
                {customerName(c, lang)}
                {c.promise && (
                  <small class="badge ok">
                    {t.promised} {new Intl.DateTimeFormat(`${lang}-IN`, { day: 'numeric', month: 'short' }).format(c.promise.due)}
                  </small>
                )}
              </span>
              <span class={`row-amt ${c.balance > 0 ? 'due' : ''}`}>{rs(c.balance)}</span>
              <label class="switch" title={t.reminders}>
                <input type="checkbox" checked={!c.remindersOff} onChange={() => toggleReminders(c.id)} />
                <span aria-hidden="true">🔔</span>
              </label>
              {c.balance > 0 && !c.remindersOff && (
                <button
                  class="icon-btn call"
                  aria-label={t.remind}
                  onClick={() => {
                    overlay.value = null
                    void send(spoken.remind[lang](c.name))
                  }}
                >
                  <PhoneIcon size={22} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {tab === 'stock' && <ItemRows ids={s.items.map((i) => i.id)} lang={lang} />}

      {tab === 'today' && (
        <>
          <div class="tiles small">
            <div class="tile good"><span class="tile-value">{rs(sum.sales)}</span><span class="tile-label">{t.sales}</span></div>
            <div class="tile bad"><span class="tile-value">{rs(sum.expenses)}</span><span class="tile-label">{t.expenses}</span></div>
            <div class="tile warn"><span class="tile-value">{rs(sum.creditGiven)}</span><span class="tile-label">{t.credit}</span></div>
            <div class="tile good"><span class="tile-value">{rs(sum.collected)}</span><span class="tile-label">{t.collected}</span></div>
          </div>
          {today.length ? (
            <ul class="rows">
              {today.map((e) => {
                const c = s.customers.find((x) => x.id === e.customerId)
                const it = s.items.find((x) => x.id === e.itemId)
                const time = new Date(e.at).toLocaleTimeString(`${lang}-IN`, { hour: 'numeric', minute: '2-digit' })
                return (
                  <li key={e.id} class="row">
                    <span class="item-icon" aria-hidden="true">{KIND_ICON[e.kind]}</span>
                    <span class="row-name">
                      {c ? customerName(c, lang) : it ? itemName(it, lang) : e.note || '—'}
                      {it && e.qty ? <small> · {fmt(e.qty)} {unitLabel(lang, it.unit)}</small> : null}
                      <small class="muted"> {time}</small>
                    </span>
                    {e.amount > 0 && <span class="row-amt">{rs(e.amount)}</span>}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p class="muted">{t.none}</p>
          )}
          <button
            class="btn ghost"
            onClick={() => {
              overlay.value = null
              void send(spoken.undo[lang])
            }}
          >
            <UndoIcon size={22} /> {t.undo}
          </button>
        </>
      )}

      <button
        class="btn ghost danger"
        onClick={() => {
          resetDemo()
          overlay.value = null
        }}
      >
        {t.reset}
      </button>
    </Sheet>
  )
}

export function HelpSheet({ lang }: { lang: Lang }) {
  const t = ui[lang]
  return (
    <Sheet title={t.tryThese} lang={lang}>
      <ul class="samples">
        {SAMPLES.map((s) => (
          <li key={s.text}>
            <button
              class="sample"
              onClick={() => {
                overlay.value = null
                void send(s.text)
              }}
            >
              <span class="sample-tag">{s.tag}</span>
              <span class="sample-text">“{s.text}”</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}

export function LangSheet({ lang }: { lang: Lang }) {
  return (
    <Sheet title={ui[lang].chooseLang} lang={lang}>
      <div class="lang-grid">
        {(Object.keys(LANG_LABEL) as Lang[]).map((l) => (
          <button
            key={l}
            class={`lang-btn ${langSignal.value === l ? 'current' : ''}`}
            onClick={() => void chooseLang(l)}
          >
            {LANG_LABEL[l]}
          </button>
        ))}
      </div>
    </Sheet>
  )
}
