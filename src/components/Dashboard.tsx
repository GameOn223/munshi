import type { Lang } from '../shared/lang'
import { dailySeries, lowStock, summary, totalDue, whoOwes } from '../shared/ledger'
import { startOfDay } from '../shared/seed'
import { send } from '../lib/controller'
import { customerName, fmt, itemName, rs, spoken, ui, unitLabel } from '../lib/i18n'
import { editor, screen, shop } from '../lib/state'
import { SalesChart } from './Chart'
import { EntryRow } from './EntryRow'
import { AlertIcon, ArrowRightIcon, BanknoteIcon, BookOpenIcon, PhoneIcon, TrendUpIcon, WalletIcon } from './icons'
import { TopBar } from './Nav'

const DAY = 86_400_000

export function Dashboard({ lang }: { lang: Lang }) {
  const t = ui[lang]
  const s = shop.value
  const now = Date.now()
  const today = startOfDay(now)
  const sum = summary(s, now)
  const net = sum.sales - sum.expenses
  const owes = whoOwes(s)
  const due = totalDue(s)
  const series = dailySeries(s, 7, now)
  const weekTotal = series.reduce((a, p) => a + p.sales, 0)
  const low = lowStock(s)
  const promises = s.customers
    .filter((c) => c.promise && c.balance > 0)
    .sort((a, b) => a.promise!.due - b.promise!.due)
  const recent = s.entries.slice(-5).reverse()
  const dateFmt = new Intl.DateTimeFormat(`${lang}-IN`, { weekday: 'long', day: 'numeric', month: 'long' })
  const shortDate = new Intl.DateTimeFormat(`${lang}-IN`, { day: 'numeric', month: 'short' })
  const remind = (name: string) => void send(spoken.remind[lang](name))

  return (
    <main class="page">
      <TopBar lang={lang} />
      <div class="page-body">
        <p class="date-line">{dateFmt.format(now)}</p>

        <section class="card" aria-labelledby="d-today">
          <h2 id="d-today" class="card-title">
            {t.todayWord}
          </h2>
          <div class="tiles">
            <Tile icon={<TrendUpIcon size={22} />} label={t.sales} value={sum.sales} tone="good" />
            <Tile icon={<WalletIcon size={22} />} label={t.expenses} value={sum.expenses} tone="bad" />
            <Tile icon={<BookOpenIcon size={22} />} label={t.credit} value={sum.creditGiven} tone="warn" />
            <Tile icon={<BanknoteIcon size={22} />} label={t.collected} value={sum.collected} tone="good" />
          </div>
          <div class="net-row">
            <span>{t.net}</span>
            <strong class={net >= 0 ? 'pos' : 'neg'}>{rs(net)}</strong>
          </div>
        </section>

        <section class="card hero" aria-labelledby="d-due">
          <h2 id="d-due" class="card-title">
            {t.outstanding}
          </h2>
          <div class="hero-value due">{rs(due)}</div>
          <p class="muted">{t.customersN.replace('{n}', String(owes.length))}</p>
          <ul class="rows">
            {owes.slice(0, 3).map((c) => (
              <li key={c.id} class="row">
                <span class="avatar">{customerName(c, lang).charAt(0)}</span>
                <span class="row-name">{customerName(c, lang)}</span>
                <span class="row-amt due">{rs(c.balance)}</span>
                {!c.remindersOff && (
                  <button class="round-btn call" aria-label={`${t.remind} ${c.name}`} onClick={() => remind(c.name)}>
                    <PhoneIcon size={22} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section class="card" aria-labelledby="d-week">
          <div class="card-head">
            <h2 id="d-week" class="card-title">
              {t.last7}
            </h2>
            <strong class="card-figure">{rs(weekTotal)}</strong>
          </div>
          <SalesChart points={series} lang={lang} />
        </section>

        <Accuracy lang={lang} />

        <section class="card" aria-labelledby="d-promises">
          <h2 id="d-promises" class="card-title">
            {t.promises}
          </h2>
          {promises.length ? (
            <ul class="rows">
              {promises.map((c) => {
                const p = c.promise!
                const late = p.due < today
                const isToday = p.due >= today && p.due < today + DAY
                return (
                  <li key={c.id} class="row">
                    <span class="avatar">{customerName(c, lang).charAt(0)}</span>
                    <span class="row-name">
                      {customerName(c, lang)}
                      <small class={`badge ${late ? 'low' : isToday ? 'warn' : 'ok'}`}>
                        {late ? <><AlertIcon size={14} /> {t.overdue}</> : isToday ? t.todayWord : `${t.dueOn} ${shortDate.format(p.due)}`}
                      </small>
                    </span>
                    <span class="row-amt due">{rs(c.balance)}</span>
                    {late && !c.remindersOff && (
                      <button class="round-btn call" aria-label={`${t.remind} ${c.name}`} onClick={() => remind(c.name)}>
                        <PhoneIcon size={22} />
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p class="muted">{t.noPromises}</p>
          )}
        </section>

        <section class="card" aria-labelledby="d-low">
          <h2 id="d-low" class="card-title">
            {t.low}
          </h2>
          {low.length ? (
            <div class="low-list">
              {low.map((i) => (
                <button
                  key={i.id}
                  class="badge low big"
                  onClick={() => (editor.value = { kind: 'stock' })}
                  aria-label={`${itemName(i, lang)} ${fmt(i.stock)} ${unitLabel(lang, i.unit)}`}
                >
                  {itemName(i, lang)} · {fmt(i.stock)} {unitLabel(lang, i.unit)}
                </button>
              ))}
            </div>
          ) : (
            <p class="muted">{t.allStocked}</p>
          )}
        </section>

        <section class="card" aria-labelledby="d-recent">
          <div class="card-head">
            <h2 id="d-recent" class="card-title">
              {t.recent}
            </h2>
            <button class="link-btn" onClick={() => (screen.value = 'khata')}>
              {t.seeAll} <ArrowRightIcon size={18} />
            </button>
          </div>
          <ul class="entry-list">
            {recent.map((e) => (
              <EntryRow key={e.id} entry={e} lang={lang} />
            ))}
          </ul>
        </section>
      </div>
    </main>
  )
}

/** The two targets from the pitch, measured live: right first time, and seconds per entry. */
function Accuracy({ lang }: { lang: Lang }) {
  const t = ui[lang]
  const s = shop.value
  const since = Date.now() - 7 * DAY
  const recent = s.entries.filter((e) => e.at >= since && e.meta)
  const voice = recent.filter((e) => e.meta!.via === 'voice')
  const manual = recent.filter((e) => e.meta!.via === 'manual').length
  const cancels = (s.cancels ?? []).filter((c) => c >= since).length
  const attempts = voice.length + cancels
  const firstTry = voice.filter((e) => e.meta!.firstTry).length
  const pct = attempts ? Math.round((firstTry / attempts) * 100) : null
  const times = voice.map((e) => e.meta!.ms ?? 0).filter((ms) => ms > 0)
  const avg = times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length / 100) / 10 : null

  return (
    <section class="card" aria-labelledby="d-acc">
      <h2 id="d-acc" class="card-title">
        {t.accuracy}
      </h2>
      {pct === null ? (
        <p class="muted">{t.noData}</p>
      ) : (
        <div class="tiles">
          <div class={`tile ${pct >= 95 ? 'good' : 'warn'}`}>
            <span class="tile-value">{pct}%</span>
            <span class="tile-label">{t.firstTry}</span>
            <span class="tile-target">
              {t.target} 95%
            </span>
          </div>
          <div class={`tile ${avg !== null && avg <= 10 ? 'good' : 'warn'}`}>
            <span class="tile-value">
              {avg ?? '—'} {t.sec}
            </span>
            <span class="tile-label">{t.avgTime}</span>
            <span class="tile-target">
              {t.target} &lt;10 {t.sec}
            </span>
          </div>
        </div>
      )}
      <p class="muted small">
        {t.voiceVsManual}: {voice.length} / {manual}
      </p>
    </section>
  )
}

function Tile({ icon, label, value, tone }: { icon: preact.ComponentChildren; label: string; value: number; tone: string }) {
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
