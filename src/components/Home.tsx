import { useState } from 'preact/hooks'
import type { Lang } from '../shared/lang'
import { lowStock } from '../shared/ledger'
import { send } from '../lib/controller'
import { shopNameFor, spoken, ui } from '../lib/i18n'
import { micBlocked, overlay, phase, shop, transcript, typing, view } from '../lib/state'
import { BookIcon, GlobeIcon, HelpIcon, KeyboardIcon, SendIcon, UndoIcon } from './icons'
import { MicButton, Waveform } from './Mic'
import { ViewCard } from './ViewCard'

export function Home({ lang }: { lang: Lang }) {
  const t = ui[lang]
  const p = phase.value
  const lowCount = lowStock(shop.value).length
  const status = p === 'listening' ? t.listening : p === 'thinking' ? t.thinking : t.speak

  return (
    <main class="home">
      <header class="top">
        <div class="shop">
          <span aria-hidden="true">🏪</span> {shopNameFor(shop.value.name, lang)}
        </div>
        <nav class="top-actions">
          <button class="icon-btn" aria-label={t.ledger} onClick={() => (overlay.value = 'ledger')}>
            <BookIcon size={26} />
            {lowCount > 0 && <span class="dot">{lowCount}</span>}
          </button>
          <button class="icon-btn" aria-label={t.help} onClick={() => (overlay.value = 'help')}>
            <HelpIcon size={26} />
          </button>
          <button class="icon-btn" aria-label={t.chooseLang} onClick={() => (overlay.value = 'lang')}>
            <GlobeIcon size={26} />
          </button>
        </nav>
      </header>

      <section class="stage" aria-live="polite">
        <ViewCard view={view.value} lang={lang} />
      </section>

      <section class="dock">
        <div class={`heard ${transcript.value ? 'show' : ''}`}>
          {transcript.value && (
            <>
              <span class="heard-label">{t.heard}</span> “{transcript.value}”
            </>
          )}
        </div>
        <Waveform active={p === 'listening'} />
        <MicButton label={status} />
        <div class="status">{micBlocked.value ? '🎤✕' : status}</div>

        <div class="chips">
          <button class="chip" onClick={() => send(spoken.today[lang])}>
            📊 {t.today}
          </button>
          <button class="chip" onClick={() => send(spoken.whoOwes[lang])}>
            📕 {t.whoOwes}
          </button>
          <button class="chip" onClick={() => send(spoken.low[lang])}>
            📦 {t.low}
          </button>
          <button class="chip" onClick={() => send(spoken.undo[lang])}>
            <UndoIcon size={18} /> {t.undo}
          </button>
          <button
            class={`chip ${typing.value ? 'on' : ''}`}
            aria-pressed={typing.value}
            onClick={() => (typing.value = !typing.value)}
          >
            <KeyboardIcon size={18} /> {t.type}
          </button>
        </div>

        {typing.value && <TypeBox lang={lang} />}
      </section>
    </main>
  )
}

function TypeBox({ lang }: { lang: Lang }) {
  const t = ui[lang]
  const [text, setText] = useState('')
  return (
    <form
      class="typebox"
      onSubmit={(e) => {
        e.preventDefault()
        const v = text.trim()
        if (!v) return
        setText('')
        void send(v)
      }}
    >
      <input
        value={text}
        placeholder={t.typeHint}
        aria-label={t.type}
        enterKeyHint="send"
        onInput={(e) => setText((e.target as HTMLInputElement).value)}
      />
      <button class="icon-btn send" aria-label={t.send} disabled={!text.trim()}>
        <SendIcon size={24} />
      </button>
    </form>
  )
}
