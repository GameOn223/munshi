import type { ComponentChildren } from 'preact'
import type { Lang } from '../shared/lang'
import { chooseLang, send } from '../lib/controller'
import { LANG_LABEL, SAMPLES, ui } from '../lib/i18n'
import { lang as langSignal, overlay } from '../lib/state'
import { XIcon } from './icons'

export function Sheet({
  title,
  children,
  lang,
  onClose = () => (overlay.value = null),
}: {
  title: string
  children: ComponentChildren
  lang: Lang
  onClose?: () => void
}) {
  return (
    <div class="sheet-backdrop" onClick={onClose}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header class="sheet-head">
          <h2>{title}</h2>
          <button class="icon-btn" aria-label={ui[lang].close} onClick={onClose}>
            <XIcon size={26} />
          </button>
        </header>
        <div class="sheet-body">{children}</div>
      </div>
    </div>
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
