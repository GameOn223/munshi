import { useState } from 'preact/hooks'
import type { Lang } from '../shared/lang'
import { chooseLang, greet, listenForLanguage } from '../lib/controller'
import { LANG_LABEL } from '../lib/i18n'
import { ArrowRightIcon, MicIcon } from './icons'
import { Logo, Wordmark } from './Logo'

const LANG_HINT: Record<Lang, string> = {
  hi: 'रमेश को 400 उधार',
  gu: 'રમેશને 400 ઉધાર',
  en: '400 credit to Ramesh',
}

export function Onboarding() {
  const [step, setStep] = useState<'hello' | 'pick'>('hello')
  const [listening, setListening] = useState(false)

  const start = async () => {
    setStep('pick')
    await greet()
    setListening(true)
    const heard = await listenForLanguage()
    setListening(false)
    if (heard) void chooseLang(heard)
  }

  if (step === 'hello') {
    return (
      <main class="onboard">
        <Logo size={132} />
        <h1>
          <Wordmark size={38} />
        </h1>
        <p class="tagline">बोलिए, हिसाब हो जाएगा · બોલો, હિસાબ થઈ જશે</p>
        <button class="btn start" onClick={() => void start()}>
          नमस्ते · Start <ArrowRightIcon size={26} />
        </button>
      </main>
    )
  }

  return (
    <main class="onboard">
      <h1 class="pick-title">भाषा चुनिए · ભાષા પસંદ કરો · Choose</h1>
      <div class="lang-grid">
        {(['hi', 'gu', 'en'] as Lang[]).map((l) => (
          <button key={l} class="lang-btn" onClick={() => void chooseLang(l)}>
            <span>{LANG_LABEL[l]}</span>
            <small>“{LANG_HINT[l]}”</small>
          </button>
        ))}
      </div>
      <p class={`listen-hint ${listening ? 'on' : ''}`}>
        <MicIcon size={22} /> {listening ? 'बोलिए: हिंदी, ગુજરાતી, English' : ' '}
      </p>
    </main>
  )
}
