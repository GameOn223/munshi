import { useState } from 'preact/hooks'
import type { Lang } from '../shared/lang'
import { send } from '../lib/controller'
import { fixed, spoken, ui } from '../lib/i18n'
import { editor, health, micBlocked, phase, transcript, typing, view } from '../lib/state'
import { BookOpenIcon, BoxIcon, ChartIcon, KeyboardIcon, KeyIcon, MicOffIcon, PenLineIcon, SendIcon, UndoIcon } from './icons'
import { MicButton, Waveform } from './Mic'
import { TopBar } from './Nav'
import { ViewCard } from './ViewCard'

export function Home({ lang }: { lang: Lang }) {
  const t = ui[lang]
  const p = phase.value
  const status = p === 'listening' ? t.listening : p === 'thinking' ? t.thinking : t.speak

  return (
    <main class="home">
      <TopBar lang={lang} />

      <section class="stage" aria-live="polite">
        {health.value && !health.value.llm && (
          <p class="key-banner" role="status">
            <KeyIcon size={20} /> {fixed.noKey[lang]}
          </p>
        )}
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
        <div class="status">{micBlocked.value ? <MicOffIcon size={22} /> : status}</div>

        <div class="chips">
          <button class="chip" onClick={() => send(spoken.today[lang])}>
            <ChartIcon size={18} /> {t.today}
          </button>
          <button class="chip" onClick={() => send(spoken.whoOwes[lang])}>
            <BookOpenIcon size={18} /> {t.whoOwes}
          </button>
          <button class="chip" onClick={() => send(spoken.low[lang])}>
            <BoxIcon size={18} /> {t.low}
          </button>
          <button class="chip" onClick={() => send(spoken.undo[lang])}>
            <UndoIcon size={18} /> {t.undo}
          </button>
          <button class="chip" onClick={() => (editor.value = {})}>
            <PenLineIcon size={18} /> {t.addEntry}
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
