// Speech capture. Chrome's built-in recognition streams words as the owner talks,
// which is the fastest path. Elsewhere we record with noise suppression and send
// the clip to /api/stt.

import { BCP47, type Lang } from '../shared/lang'
import { transcribe } from './api'

export type ListenError = 'silence' | 'denied' | 'aborted' | 'network' | 'unsupported'

export interface Heard {
  text: string
  alternatives: string[]
}

export interface Listening {
  result: Promise<Heard>
  /** Finish now and use what was heard so far. */
  stop(): void
  /** Throw it away. */
  abort(): void
}

interface Handlers {
  onInterim?(text: string): void
  onLevel?(level: number): void
  hint?: string
}

const SILENCE_MS = 5000

type SR = {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  continuous: boolean
  start(): void
  stop(): void
  abort(): void
  onresult: ((e: any) => void) | null
  onerror: ((e: any) => void) | null
  onend: (() => void) | null
  onspeechstart: (() => void) | null
}

function recognitionCtor(): (new () => SR) | null {
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }
  return w.SpeechRecognition || w.webkitSpeechRecognition || null
}

let useRecorder = false

export function canListen() {
  return Boolean(recognitionCtor()) || typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof window.MediaRecorder === 'function'
}

export function listen(lang: Lang, h: Handlers = {}): Listening {
  const Ctor = recognitionCtor()
  if (Ctor && !useRecorder) return browserRecognition(Ctor, lang, h)
  return recordAndTranscribe(lang, h)
}

/** After a network or service error the built-in engine tends to keep failing. */
export function preferRecorder() {
  if (typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof window.MediaRecorder === 'function') useRecorder = true
}

function browserRecognition(Ctor: new () => SR, lang: Lang, h: Handlers): Listening {
  const rec = new Ctor()
  rec.lang = BCP47[lang]
  rec.interimResults = true
  rec.maxAlternatives = 3
  rec.continuous = false

  let finalText = ''
  let interim = ''
  let alternatives: string[] = []
  let heard = false
  let settled = false
  let error: ListenError | null = null

  const result = new Promise<Heard>((resolve, reject) => {
    const silence = setTimeout(() => {
      if (!heard) {
        error = 'silence'
        rec.abort()
      }
    }, SILENCE_MS)

    rec.onspeechstart = () => {
      heard = true
      h.onLevel?.(0.6)
    }
    rec.onresult = (e: any) => {
      heard = true
      interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) {
          finalText += r[0].transcript
          alternatives = Array.from({ length: r.length - 1 }, (_, k) => r[k + 1].transcript as string)
        } else {
          interim += r[0].transcript
        }
      }
      h.onInterim?.((finalText + interim).trim())
      h.onLevel?.(0.5 + Math.random() * 0.5)
    }
    rec.onerror = (e: any) => {
      const code = String(e?.error || '')
      if (code === 'no-speech') error = 'silence'
      else if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') error = 'denied'
      else if (code === 'aborted') error = error ?? 'aborted'
      else if (code === 'network' || code === 'language-not-supported') error = 'network'
      else error = error ?? 'network'
    }
    rec.onend = () => {
      clearTimeout(silence)
      if (settled) return
      settled = true
      h.onLevel?.(0)
      const text = (finalText || interim).trim()
      if (text && error !== 'aborted') {
        resolve({ text, alternatives: alternatives.map((a) => a.trim()).filter(Boolean) })
      } else {
        reject(error ?? 'silence')
      }
    }
    try {
      rec.start()
    } catch {
      settled = true
      clearTimeout(silence)
      reject('network' as ListenError)
    }
  })

  return {
    result,
    stop: () => {
      try {
        rec.stop()
      } catch {
        /* ignore */
      }
    },
    abort: () => {
      error = 'aborted'
      try {
        rec.abort()
      } catch {
        /* ignore */
      }
    },
  }
}

function recordAndTranscribe(lang: Lang, h: Handlers): Listening {
  let stopNow: (() => void) | null = null
  let aborted = false

  const result = (async (): Promise<Heard> => {
    if (typeof navigator.mediaDevices?.getUserMedia !== 'function' || typeof window.MediaRecorder !== 'function') throw 'unsupported' as ListenError
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true, channelCount: 1 },
      })
    } catch {
      throw 'denied' as ListenError
    }

    const AC: typeof AudioContext =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AC()
    const source = ctx.createMediaStreamSource(stream)
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 512
    source.connect(analyser)
    const buf = new Uint8Array(analyser.fftSize)

    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find((m) =>
      MediaRecorder.isTypeSupported(m),
    )
    const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
    const chunks: Blob[] = []
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data)

    const started = performance.now()
    let speechAt = 0
    let lastLoud = 0
    let raf = 0

    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve()
    })
    const finish = () => {
      cancelAnimationFrame(raf)
      if (recorder.state !== 'inactive') recorder.stop()
    }
    stopNow = finish
    recorder.start(250)

    const tick = () => {
      analyser.getByteTimeDomainData(buf)
      let sum = 0
      for (const v of buf) sum += ((v - 128) / 128) ** 2
      const rms = Math.sqrt(sum / buf.length)
      h.onLevel?.(Math.min(1, rms * 6))
      const now = performance.now()
      if (rms > 0.04) {
        lastLoud = now
        if (!speechAt) speechAt = now
      }
      const silentTooLong = !speechAt && now - started > SILENCE_MS
      const doneSpeaking = speechAt && now - lastLoud > 1200
      if (silentTooLong || doneSpeaking || now - started > 15000) return finish()
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    await stopped
    stream.getTracks().forEach((t) => t.stop())
    void ctx.close()
    h.onLevel?.(0)
    if (aborted) throw 'aborted' as ListenError
    if (!speechAt) throw 'silence' as ListenError

    const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })
    let text: string
    try {
      text = await transcribe(blob, lang, h.hint ?? '')
    } catch {
      throw 'network' as ListenError
    }
    if (!text) throw 'silence' as ListenError
    h.onInterim?.(text)
    return { text, alternatives: [] }
  })()

  return {
    result,
    stop: () => stopNow?.(),
    abort: () => {
      aborted = true
      stopNow?.()
    },
  }
}
