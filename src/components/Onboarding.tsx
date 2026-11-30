import { useState } from 'preact/hooks'
import { LANGS, type Lang } from '../shared/lang'
import { chooseLang, greet, listenForLanguage } from '../lib/controller'
import { LANG_LABEL } from '../lib/i18n'
import { ArrowRightIcon, MicIcon } from './icons'
import { Logo, Wordmark } from './Logo'

const LANG_HINT: Record<Lang, string> = {
  hi: 'रमेश को 400 उधार',
  gu: 'રમેશને 400 ઉધાર',
  mr: 'रमेशला 400 उधार',
  bn: 'রমেশকে 400 বাকি',
  ta: 'ரமேஷுக்கு 400 கடன்',
  te: 'రమేష్‌కి 400 అప్పు',
  kn: 'ರಮೇಶ್‌ಗೆ 400 ಸಾಲ',
  ml: 'രമേശിന് 400 കടം',
  pa: 'ਰਮੇਸ਼ ਨੂੰ 400 ਉਧਾਰ',
  or: 'ରମେଶଙ୍କୁ 400 ଉଧାର',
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
    <main class="onboard pick">
      <Logo size={56} />
      <h1 class="pick-title">भाषा चुनिए · Choose your language</h1>
      <p class={`listen-hint ${listening ? 'on' : ''}`}>
        <MicIcon size={22} />
        <span>{listening ? 'बोलिए: हिंदी, मराठी, தமிழ், English…' : 'टैप करें या बोलें'}</span>
      </p>
      <LangGrid onPick={(l) => void chooseLang(l)} />
    </main>
  )
}

/** Hindi first, English last: the order most shop owners would look for. */
const ORDER: Lang[] = [...LANGS.filter((l) => l !== 'en'), 'en']

/** Every language as a big button: its own name first, an example below. */
export function LangGrid({ onPick, current }: { onPick: (l: Lang) => void; current?: Lang | null }) {
  return (
    <div class="lang-grid">
      {ORDER.map((l) => (
        <button key={l} class={`lang-btn ${current === l ? 'current' : ''}`} onClick={() => onPick(l)}>
          <span class="lang-name">{LANG_LABEL[l]}</span>
          <small>{LANG_HINT[l]}</small>
        </button>
      ))}
    </div>
  )
}
