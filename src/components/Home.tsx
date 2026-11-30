import { useState } from 'preact/hooks'
import type { Lang } from '../shared/lang'
import { send } from '../lib/controller'
import { fixed, spoken, ui } from '../lib/i18n'
import { editor, health, micBlocked, phase, reply, transcript, typing, view } from '../lib/state'
import { BookOpenIcon, BoxIcon, ChartIcon, KeyboardIcon, KeyIcon, MicOffIcon, PenLineIcon, SendIcon, UndoIcon } from './icons'
import { Logo } from './Logo'
import { MicButton, Waveform } from './Mic'
import { TopBar } from './Nav'
import { ViewCard } from './ViewCard'

export function Home({ lang }: { lang: Lang }) {
  const t = ui[lang]
  const p = phase.value
  const status = p === 'listening' ? t.listening : p === 'thinking' ? t.thinking : t.speak
  const idle = view.value.type === 'none' && !reply.value

  return (
    <main class="home">
      <TopBar lang={lang} />

      <section class="feed" aria-live="polite">
        {health.value && !health.value.llm && (
          <p class="key-banner" role="status">
            <KeyIcon size={22} />
            <span>{fixed.noKey[lang]}</span>
          </p>
        )}

        {transcript.value && (
          <p class="you-said">
            <span class="you-said-label">{t.heard}</span>
            <span>{transcript.value}</span>
          </p>
        )}

        {idle ? (
          <div class="welcome">
            <Logo size={56} />
            <p class="welcome-text">{t.welcome}</p>
            <p class="welcome-hint">{t.typeHint}</p>
          </div>
        ) : (
          <ViewCard view={view.value} lang={lang} />
        )}

        <QuickActions lang={lang} />
      </section>

      <VoiceBar lang={lang} status={status} />
    </main>
  )
}

function QuickActions({ lang }: { lang: Lang }) {
  const t = ui[lang]
  const busy = phase.value === 'thinking'
  const tiles = [
    { label: t.today, icon: <ChartIcon size={30} />, run: () => send(spoken.today[lang]) },
    { label: t.whoOwes, icon: <BookOpenIcon size={30} />, run: () => send(spoken.whoOwes[lang]) },
    { label: t.low, icon: <BoxIcon size={30} />, run: () => send(spoken.low[lang]) },
    { label: t.addEntry, icon: <PenLineIcon size={30} />, run: () => (editor.value = {}) },
  ]
  return (
    <nav class="quick" aria-label={t.quick}>
      {tiles.map((tile) => (
        <button key={tile.label} class="quick-tile" disabled={busy} onClick={tile.run}>
          {tile.icon}
          <span>{tile.label}</span>
        </button>
      ))}
    </nav>
  )
}

function VoiceBar({ lang, status }: { lang: Lang; status: string }) {
  const t = ui[lang]
  const listening = phase.value === 'listening'
  return (
    <section class="voicebar">
      {typing.value && <TypeBox lang={lang} />}
      <div class="voicebar-row">
        <button
          class={`side-btn ${typing.value ? 'on' : ''}`}
          aria-pressed={typing.value}
          aria-label={t.type}
          onClick={() => (typing.value = !typing.value)}
        >
          <KeyboardIcon size={26} />
          <span>{t.type}</span>
        </button>
        <MicButton label={status} />
        <button class="side-btn" aria-label={t.undo} onClick={() => send(spoken.undo[lang])}>
          <UndoIcon size={26} />
          <span>{t.undo}</span>
        </button>
      </div>
      {listening ? (
        <Waveform active />
      ) : (
        <p class="voice-status">
          {micBlocked.value ? <MicOffIcon size={20} /> : null}
          <span>{status}</span>
        </p>
      )}
    </section>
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
