import { useState } from 'preact/hooks'
import { isLang, type Lang } from '../shared/lang'
import { rs, ui } from '../lib/i18n'
import { isValidUpi, upiIntent } from '../lib/pay'
import { CheckIcon, CopyIcon } from './icons'
import { Logo } from './Logo'

/** Public page a customer opens from a WhatsApp reminder. No login, no data stored. */
export function PayPage() {
  const q = new URLSearchParams(location.search)
  const upi = (q.get('pa') ?? '').trim()
  const shop = (q.get('pn') ?? '').slice(0, 60)
  const amount = Math.max(0, Number(q.get('am')) || 0)
  const lq = q.get('l')
  const lang: Lang = isLang(lq) ? lq : 'hi'
  const t = ui[lang]
  const [copied, setCopied] = useState(false)
  const valid = isValidUpi(upi)

  return (
    <main class="pay">
      <Logo size={72} />
      <p class="pay-shop">{shop || 'Munshi'}</p>
      <p class="muted">{t.payTitle}</p>
      {amount > 0 && <div class="amount">{rs(amount)}</div>}
      {valid ? (
        <>
          <a class="btn pay-btn" href={upiIntent(upi, shop || 'Shop', amount)}>
            {t.payWith}
          </a>
          <p class="muted small">{t.payNote}</p>
          <button
            class="btn ghost"
            onClick={() => {
              void navigator.clipboard?.writeText(upi).then(() => setCopied(true))
            }}
          >
            {copied ? <><CheckIcon size={20} /> {t.copied}</> : <><CopyIcon size={20} /> {t.copyUpi}: {upi}</>}
          </button>
        </>
      ) : (
        <p class="form-error">{t.badUpi}</p>
      )}
    </main>
  )
}
