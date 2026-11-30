import { useEffect, useRef, useState } from 'preact/hooks'
import { level, phase, speaking } from '../lib/state'
import { micTap } from '../lib/controller'
import { MicIcon, StopIcon } from './icons'

const BARS = 21

/** Live waveform. Real levels when we record ourselves, speech-driven pulses otherwise. */
export function Waveform({ active }: { active: boolean }) {
  const [heights, setHeights] = useState<number[]>(() => Array(BARS).fill(0.08))
  const smooth = useRef(0)
  useEffect(() => {
    if (!active) {
      setHeights(Array(BARS).fill(0.08))
      return
    }
    let raf = 0
    let last = 0
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop)
      if (t - last < 70) return
      last = t
      smooth.current = smooth.current * 0.6 + level.value * 0.4
      const base = Math.max(0.12, smooth.current)
      setHeights(
        Array.from({ length: BARS }, (_, i) => {
          const centre = 1 - Math.abs(i - (BARS - 1) / 2) / (BARS / 2)
          return Math.min(1, 0.1 + base * (0.35 + centre * 0.65) * (0.55 + Math.random() * 0.6))
        }),
      )
      level.value *= 0.82
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [active])
  return (
    <div class={`wave ${active ? 'on' : ''}`} aria-hidden="true">
      {heights.map((h, i) => (
        <span key={i} style={{ transform: `scaleY(${h})` }} />
      ))}
    </div>
  )
}

export function MicButton({ label }: { label: string }) {
  const p = phase.value
  const listening = p === 'listening'
  const thinking = p === 'thinking'
  return (
    <button
      class={`mic ${listening ? 'listening' : ''} ${thinking ? 'thinking' : ''} ${speaking.value ? 'speaking' : ''}`}
      onClick={micTap}
      disabled={thinking}
      aria-label={label}
    >
      <span class="mic-ring" />
      {listening ? <StopIcon size={72} /> : <MicIcon size={92} stroke-width={1.9} />}
    </button>
  )
}
