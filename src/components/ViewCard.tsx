import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import type { View } from '../shared/agent'
import type { Lang } from '../shared/lang'
import type { Entry } from '../shared/model'
import { send } from '../lib/controller'
import { customerName, fmt, itemName, rs, SAMPLES, spoken, ui, unitLabel } from '../lib/i18n'
import { dailySeries, periodSummary } from '../shared/ledger'
import { khataTab, phase, reply, screen, shop } from '../lib/state'
import { SalesChart } from './Chart'
import { ArrowRightIcon, BanknoteIcon, BookOpenIcon, BoxIcon, CheckCircleIcon, CheckIcon, PhoneIcon, SendIcon, TrendUpIcon, UndoIcon, WalletIcon, XIcon } from './icons'
import { ItemMark, KindIcon } from './Marks'
import { Logo } from './Logo'
import { payLink, whatsappLink } from '../lib/pay'

function WhatsAppIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3a.4.4 0 0 0 0-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.1 5.1 0 0 0 1.1 2.7 11.7 11.7 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.2c0-.1-.2-.2-.4-.3z" />
    </svg>
  )
}

function dateLabel(due: number, lang: Lang) {
  return new Intl.DateTimeFormat(`${lang}-IN`, { day: 'numeric', month: 'short' }).format(new Date(due))
}

function useLookups() {
  const s = shop.value
  return {
    customer: (id?: string) => s.customers.find((c) => c.id === id),
    item: (id?: string) => s.items.find((i) => i.id === id),
  }
}

export function ViewCard({ view, lang }: { view: View; lang: Lang }) {
  const t = ui[lang]
  const text = reply.value
  const busy = phase.value === 'thinking'
  const { customer, item } = useLookups()

  const said = text ? (
    <p class="said">
      <span class="said-icon" aria-hidden="true">
        <Logo size={34} title="" />
      </span>
      {text}
    </p>
  ) : null

  switch (view.type) {
    case 'confirm': {
      const { op, stage, newCustomer } = view.pending
      if (op.kind === 'stock') return said
      const c = 'customerId' in op ? customer(op.customerId) : undefined
      const it = 'itemId' in op ? item(op.itemId) : undefined
      const name = c ? customerName(c, lang) : newCustomer
      const kindLabel =
        op.kind === 'credit' ? t.credit1 : op.kind === 'payment' ? t.payment : op.kind === 'sale' ? t.sale : t.expense
      return (
        <section class={`card confirm kind-${op.kind}`}>
          <div class="card-top">
            <KindIcon kind={op.kind} size={26} />
            <span class="kind-label">{kindLabel}</span>
            {newCustomer && <span class="badge new">{t.newCustomer}</span>}
            {stage === 2 && <span class="badge warn">{t.sure}</span>}
          </div>
          {name && <div class="who">{name}</div>}
          <div class="amount">{rs(op.amount)}</div>
          {it && 'qty' in op && op.qty ? (
            <div class="sub">
              <ItemMark item={it} lang={lang} size={28} /> {fmt(op.qty)} {unitLabel(lang, it.unit)} {itemName(it, lang)}
            </div>
          ) : null}
          {'note' in op && op.note ? <div class="sub">{op.note}</div> : null}
          {said}
          <div class="yes-no">
            <button class="btn yes" disabled={busy} onClick={() => send(spoken.yes[lang])}>
              <CheckIcon size={34} /> {t.yes}
            </button>
            <button class="btn no" disabled={busy} onClick={() => send(spoken.no[lang])}>
              <XIcon size={34} /> {t.no}
            </button>
          </div>
        </section>
      )
    }

    case 'options':
      return (
        <section class="card">
          {said}
          <div class="options">
            {view.options.map((o) => (
              <button key={o} class="btn option" disabled={busy} onClick={() => send(o)}>
                {o}
              </button>
            ))}
          </div>
        </section>
      )

    case 'amount':
      return <AmountCard lang={lang} suggestion={view.suggestion} said={said} />

    case 'saved':
    case 'undone':
      return <EntryCard entry={view.entry} undone={view.type === 'undone'} lang={lang} said={said} />

    case 'whatsapp': {
      const c = customer(view.customerId)
      if (!c?.phone) return said
      const s = shop.value
      const full = s.upi && view.amount > 0 ? `${view.text}\n${payLink(s.upi, s.name, view.amount, lang)}` : view.text
      return (
        <section class="card wa">
          {said}
          <div class="wa-to">
            <span class="avatar">{customerName(c, lang).charAt(0)}</span>
            <span class="row-name">
              {customerName(c, lang)} <small class="muted">+91 ••••• {c.phone.slice(-5)}</small>
            </span>
          </div>
          <p class="wa-bubble">{view.text}</p>
          {!s.upi && view.amount > 0 && <p class="muted small">{t.upiMissing}</p>}
          <a class="btn wa-btn" href={whatsappLink(c.phone, full)} target="_blank" rel="noopener noreferrer">
            <WhatsAppIcon /> {t.sendWhatsApp}
          </a>
        </section>
      )
    }

    case 'item_added': {
      const it = item(view.itemId)
      return (
        <section class="card entry saved">
          <div class="card-top">
            {it ? <ItemMark item={it} lang={lang} size={36} /> : <KindIcon kind="stock" size={26} />}
            <span class="kind-label">{t.itemAdded}</span>
          </div>
          {it && (
            <>
              <div class="who">{itemName(it, lang)}</div>
              <div class="sub">
                {rs(it.price)} / {unitLabel(lang, it.unit)} · {fmt(it.stock)} {unitLabel(lang, it.unit)}
              </div>
            </>
          )}
          {said}
        </section>
      )
    }

    case 'period': {
      const p = periodSummary(shop.value, view.days)
      return (
        <section class="card">
          {said}
          <div class="card-head">
            <h2 class="card-title">{t.period.replace('{n}', String(view.days))}</h2>
            <strong class="card-figure">{rs(p.sales)}</strong>
          </div>
          {view.days <= 14 && <SalesChart points={dailySeries(shop.value, view.days)} lang={lang} height={170} />}
          <div class="tiles">
            <Tile label={t.expenses} value={p.expenses} tone="bad" icon={<WalletIcon size={22} />} />
            <Tile label={t.credit} value={p.creditGiven} tone="warn" icon={<BookOpenIcon size={22} />} />
          </div>
        </section>
      )
    }

    case 'summary': {
      const s = view.summary
      return (
        <section class="card">
          {said}
          <div class="tiles">
            <Tile label={t.sales} value={s.sales} tone="good" icon={<TrendUpIcon size={22} />} />
            <Tile label={t.expenses} value={s.expenses} tone="bad" icon={<WalletIcon size={22} />} />
            <Tile label={t.credit} value={s.creditGiven} tone="warn" icon={<BookOpenIcon size={22} />} />
            <Tile label={t.collected} value={s.collected} tone="good" icon={<BanknoteIcon size={22} />} />
          </div>
          <LowBadges ids={s.low.map((i) => i.id)} lang={lang} />
        </section>
      )
    }

    case 'dues': {
      const owingCount = shop.value.customers.filter((c) => c.balance > 0).length
      return (
        <section class="card">
          {said}
          <div class="total">
            {t.total} <strong>{rs(view.total)}</strong>
          </div>
          <ul class="rows">
            {view.customerIds.slice(0, 5).map((id) => {
              const c = customer(id)
              if (!c) return null
              return (
                <li key={id} class="row">
                  <span class="avatar">{customerName(c, lang).charAt(0)}</span>
                  <span class="row-name">{customerName(c, lang)}</span>
                  <span class="row-amt due">{rs(c.balance)}</span>
                  <button
                    class="round-btn call"
                    aria-label={t.remind}
                    disabled={busy}
                    onClick={() => send(spoken.remind[lang](c.name))}
                  >
                    <PhoneIcon size={22} />
                  </button>
                </li>
              )
            })}
          </ul>
          {owingCount > 5 && (
            <button
              class="btn see-all"
              onClick={() => {
                khataTab.value = 'customers'
                screen.value = 'khata'
              }}
            >
              <span>
                {t.seeAll} ({owingCount})
              </span>
              <ArrowRightIcon size={20} />
            </button>
          )}
        </section>
      )
    }

    case 'customer':
    case 'call': {
      const c = customer(view.customerId)
      if (!c) return said
      return (
        <section class="card">
          {said}
          <div class="person">
            <span class="avatar big">{customerName(c, lang).charAt(0)}</span>
            <div>
              <div class="who">{customerName(c, lang)}</div>
              <div class={`amount mid ${c.balance > 0 ? 'due' : ''}`}>{rs(c.balance)}</div>
              {c.promise && (
                <span class="badge ok">
                  {t.promised}: {dateLabel(c.promise.due, lang)}
                </span>
              )}
            </div>
          </div>
        </section>
      )
    }

    case 'stock':
      return (
        <section class="card">
          {said}
          {view.itemIds.length ? <ItemRows ids={view.itemIds} lang={lang} /> : <p class="muted">{t.allStocked}</p>}
        </section>
      )

    default:
      if (said) return <section class="card plain">{said}</section>
      return (
        <section class="card plain idle">
          <p class="muted">{t.tryThese}</p>
          {SAMPLES.slice(0, 3).map((s) => (
            <button key={s.text} class="sample" disabled={busy} onClick={() => send(s.text)}>
              <span class="sample-tag">{s.tag}</span>
              <span class="sample-text">“{s.text}”</span>
            </button>
          ))}
        </section>
      )
  }
}

function AmountCard({ lang, suggestion, said }: { lang: Lang; suggestion?: number; said: ComponentChildren }) {
  const t = ui[lang]
  const [value, setValue] = useState('')
  const busy = phase.value === 'thinking'
  return (
    <section class="card">
      {said}
      {suggestion ? (
        <button class="btn option" disabled={busy} onClick={() => send(`₹${suggestion}`)}>
          {rs(suggestion)}
        </button>
      ) : null}
      <form
        class="amount-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (value) void send(`₹${value}`)
        }}
      >
        <span class="rupee">₹</span>
        <input
          inputMode="numeric"
          pattern="[0-9]*"
          aria-label={t.amountQ}
          placeholder={t.amountQ}
          value={value}
          onInput={(e) => setValue((e.target as HTMLInputElement).value.replace(/[^0-9.]/g, ''))}
        />
        <button class="icon-btn send" disabled={!value || busy} aria-label={t.send}>
          <SendIcon size={24} />
        </button>
      </form>
    </section>
  )
}

function EntryCard({
  entry,
  undone,
  lang,
  said,
}: {
  entry: Entry
  undone: boolean
  lang: Lang
  said: ComponentChildren
}) {
  const t = ui[lang]
  const { customer, item } = useLookups()
  const c = customer(entry.customerId)
  const it = item(entry.itemId)
  return (
    <section class={`card entry ${undone ? 'undone' : 'saved'}`}>
      <div class="card-top">
        <span class={`status-icon ${undone ? 'undone' : 'saved'}`} aria-hidden="true">
          {undone ? <UndoIcon size={26} /> : <CheckCircleIcon size={28} />}
        </span>
        <span class="kind-label">{undone ? t.undone : t.saved}</span>
        <KindIcon kind={entry.kind} size={20} />
      </div>
      {c && <div class="who">{customerName(c, lang)}</div>}
      {entry.amount > 0 && <div class={`amount ${undone ? 'struck' : ''}`}>{rs(entry.amount)}</div>}
      {c && !undone && (
        <div class="sub">
          {t.due}: <strong class={c.balance > 0 ? 'due' : ''}>{rs(c.balance)}</strong>
        </div>
      )}
      {it && (
        <div class="sub">
          <ItemMark item={it} lang={lang} size={28} /> {itemName(it, lang)}: {fmt(it.stock)} {unitLabel(lang, it.unit)} {t.left}
          {(it.flaggedLow || it.stock <= it.lowAt) && <span class="badge low">{t.low}</span>}
        </div>
      )}
      {said}
    </section>
  )
}

function Tile({ label, value, tone, icon }: { label: string; value: number; tone: string; icon: ComponentChildren }) {
  return (
    <div class={`tile ${tone}`}>
      <span class="tile-icon" aria-hidden="true">
        {icon}
      </span>
      <span class="tile-value">{rs(value)}</span>
      <span class="tile-label">{label}</span>
    </div>
  )
}

function LowBadges({ ids, lang }: { ids: string[]; lang: Lang }) {
  const { item } = useLookups()
  if (!ids.length) return null
  return (
    <div class="low-list">
      {ids.map((id) => {
        const it = item(id)
        return it ? (
          <span key={id} class="badge low big">
            <BoxIcon size={16} /> {itemName(it, lang)} · {fmt(it.stock)} {unitLabel(lang, it.unit)}
          </span>
        ) : null
      })}
    </div>
  )
}

export function ItemRows({ ids, lang }: { ids: string[]; lang: Lang }) {
  const t = ui[lang]
  const { item } = useLookups()
  return (
    <ul class="rows">
      {ids.map((id) => {
        const it = item(id)
        if (!it) return null
        const low = it.flaggedLow || it.stock <= it.lowAt
        return (
          <li key={id} class="row">
            <ItemMark item={it} lang={lang} />
            <span class="row-name">{itemName(it, lang)}</span>
            <span class="row-amt">
              {fmt(it.stock)} {unitLabel(lang, it.unit)}
            </span>
            {low && <span class="badge low">{t.low}</span>}
          </li>
        )
      })}
    </ul>
  )
}
