import { useEffect, useRef, useState } from 'preact/hooks'
import type { Lang } from '../shared/lang'
import { customerSpeaks, hangUp, playCustomerReply } from '../lib/controller'
import { customerName, rs, ui } from '../lib/i18n'
import { call, shop } from '../lib/state'
import { MicIcon, PhoneIcon, PlayIcon } from './icons'
import { Waveform } from './Mic'

function useTimer(start: number, running: boolean) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [running])
  const secs = Math.max(0, Math.floor((now - start) / 1000))
  return `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`
}

export function CallScreen({ lang }: { lang: Lang }) {
  const t = ui[lang]
  const c = call.value
  const customer = shop.value.customers.find((x) => x.id === c?.customerId)
  const timer = useTimer(c?.startedAt ?? Date.now(), Boolean(c) && c?.status !== 'ringing')
  const logRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' })
  }, [c?.lines.length])

  if (!c || !customer) return null
  const waiting = c.status === 'waiting'
  const name = customerName(customer, lang)

  return (
    <div class="call-screen" role="dialog" aria-label={`${t.onCall}: ${name}`}>
      <div class="call-head">
        <span class="badge sim">{t.simulated}</span>
        <div class={`call-avatar ${c.status === 'ringing' ? 'ringing' : ''}`}>{name.charAt(0)}</div>
        <div class="call-name">{name}</div>
        <div class="call-sub">
          {c.status === 'ringing' ? t.calling : `${t.onCall} · ${timer}`} · {t.due} {rs(customer.balance)}
        </div>
      </div>

      <div class="call-log" ref={logRef}>
        {c.lines.map((l, i) => (
          <p key={i} class={`bubble ${l.who}`}>
            {l.text}
          </p>
        ))}
        {(c.status === 'thinking' || c.status === 'ringing') && (
          <p class="bubble munshi typing" aria-label="…">
            <span />
            <span />
            <span />
          </p>
        )}
      </div>

      <Waveform active={c.status === 'listening'} />

      <div class="call-actions">
        <button class="btn call-test" disabled={!waiting} onClick={() => void playCustomerReply()}>
          <PlayIcon size={22} /> {t.playReply}
        </button>
        <button class="btn call-mic" disabled={!waiting} onClick={() => void customerSpeaks()}>
          <MicIcon size={22} /> {t.customerSpeaks}
        </button>
        <button class="btn hang" onClick={hangUp} aria-label={t.endCall}>
          <PhoneIcon size={28} style={{ transform: 'rotate(135deg)' }} />
        </button>
      </div>
    </div>
  )
}
