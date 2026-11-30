import type { Lang } from '../shared/lang'
import { lowStock } from '../shared/ledger'
import { shopNameFor, ui } from '../lib/i18n'
import { syncState } from '../lib/account'
import { mode, overlay, screen, shop, type Screen } from '../lib/state'
import { authText, CloudIcon } from './Auth'
import { BookIcon, ChartIcon, GlobeIcon, HelpIcon, MicIcon } from './icons'
import { Logo } from './Logo'

function UserIcon() {
  return (
    <svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  )
}

export function TopBar({ lang }: { lang: Lang }) {
  const t = ui[lang]
  const a = authText[lang]
  const signedIn = mode.value === 'account'
  const s = syncState.value
  const syncLabel = s === 'saving' ? a.saving : s === 'offline' ? a.offline : s === 'error' ? a.error : a.saved
  return (
    <header class="top">
      <div class="brand">
        <Logo size={36} />
        <div class="brand-text">
          <span class="brand-shop">{shopNameFor(shop.value.name, lang)}</span>
          <span class="brand-app">
            मुंशी · Munshi
            {signedIn && (
              <span class={`sync-dot s-${s}`} title={syncLabel} aria-label={syncLabel} role="status">
                {' '}
                <CloudIcon state={s === 'idle' ? 'saved' : s} size={14} />
              </span>
            )}
          </span>
        </div>
      </div>
      <nav class="top-actions">
        <button class="icon-btn" aria-label={a.profile} onClick={() => (overlay.value = 'account')}>
          <UserIcon />
        </button>
        <button class="icon-btn" aria-label={t.help} onClick={() => (overlay.value = 'help')}>
          <HelpIcon size={26} />
        </button>
        <button class="icon-btn" aria-label={t.chooseLang} onClick={() => (overlay.value = 'lang')}>
          <GlobeIcon size={26} />
        </button>
      </nav>
    </header>
  )
}

export function BottomNav({ lang }: { lang: Lang }) {
  const t = ui[lang]
  const low = lowStock(shop.value).length
  const tabs: { id: Screen; label: string; icon: preact.JSX.Element; badge?: number }[] = [
    { id: 'home', label: t.home, icon: <MicIcon size={26} /> },
    { id: 'dashboard', label: t.dashboard, icon: <ChartIcon size={26} /> },
    { id: 'khata', label: t.ledger, icon: <BookIcon size={26} />, badge: low },
  ]
  return (
    <nav class="bottom-nav" aria-label="Munshi">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          class={screen.value === tab.id ? 'on' : ''}
          aria-current={screen.value === tab.id ? 'page' : undefined}
          onClick={() => {
            screen.value = tab.id
            window.scrollTo({ top: 0 })
          }}
        >
          <span class="nav-pill">
            {tab.icon}
            {tab.badge ? <span class="dot">{tab.badge}</span> : null}
          </span>
          <span class="nav-label">{tab.label}</span>
        </button>
      ))}
    </nav>
  )
}
