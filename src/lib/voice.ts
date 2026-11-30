// Speaks replies. Uses the server voice (Sarvam) for natural Hindi and Gujarati,
// with the phone's own voice as a fallback.

import { BCP47, type Lang } from '../shared/lang'
import { speaking } from './state'

type Voice = 'munshi' | 'customer'

const urls = new Map<string, Promise<string | null>>()
let serverVoiceDownUntil = 0
let audio: HTMLAudioElement | null = null
let token = 0
let finishCurrent: (() => void) | null = null

function key(text: string, lang: Lang, voice: Voice) {
  return `${voice}|${lang}|${text}`
}

function fetchAudio(text: string, lang: Lang, voice: Voice): Promise<string | null> {
  const k = key(text, lang, voice)
  const hit = urls.get(k)
  if (hit) return hit
  if (Date.now() < serverVoiceDownUntil) return Promise.resolve(null)
  const qs = new URLSearchParams({ text, lang, voice })
  const p = fetch(`/api/tts?${qs}`, { signal: AbortSignal.timeout(5000) })
    .then(async (res) => {
      if (!res.ok) throw new Error(String(res.status))
      return URL.createObjectURL(await res.blob())
    })
    .catch(() => {
      // Don't keep paying the timeout on every sentence while the service is down.
      serverVoiceDownUntil = Date.now() + 60_000
      urls.delete(k)
      return null
    })
  urls.set(k, p)
  if (urls.size > 80) {
    const oldest = urls.keys().next().value
    if (oldest) urls.delete(oldest)
  }
  return p
}

/** Start downloading a phrase we'll probably need, so it plays instantly. */
export function prefetch(text: string, lang: Lang, voice: Voice = 'munshi') {
  void fetchAudio(text, lang, voice)
}

/** Call from a tap handler so later async playback is allowed on mobile. */
export function unlockAudio() {
  if (!audio) {
    audio = new Audio()
    audio.preload = 'auto'
  }
  try {
    audio.muted = true
    void audio.play().catch(() => {})
    audio.pause()
    audio.muted = false
  } catch {
    /* ignore */
  }
  try {
    window.speechSynthesis?.getVoices()
  } catch {
    /* ignore */
  }
}

export function stopSpeaking() {
  token++
  if (audio) {
    audio.pause()
    audio.removeAttribute('src')
  }
  try {
    window.speechSynthesis?.cancel()
  } catch {
    /* ignore */
  }
  finishCurrent?.()
  finishCurrent = null
  speaking.value = false
}

export async function speak(text: string, lang: Lang, voice: Voice = 'munshi'): Promise<void> {
  stopSpeaking()
  const mine = token
  speaking.value = true
  try {
    const url = await fetchAudio(text, lang, voice)
    if (mine !== token) return
    if (url) {
      await playUrl(url, mine)
    } else {
      await browserSpeak(text, lang, voice, mine)
    }
  } finally {
    if (mine === token) speaking.value = false
  }
}

function playUrl(url: string, mine: number): Promise<void> {
  return new Promise((resolve) => {
    if (!audio) audio = new Audio()
    const el = audio
    const done = () => {
      el.onended = null
      el.onerror = null
      finishCurrent = null
      resolve()
    }
    finishCurrent = done
    el.onended = done
    el.onerror = done
    el.src = url
    el.play().catch(done)
    if (mine !== token) done()
  })
}

function pickVoice(lang: Lang, voice: Voice): SpeechSynthesisVoice | null {
  const synth = window.speechSynthesis
  if (!synth) return null
  const want = BCP47[lang].toLowerCase()
  const all = synth.getVoices()
  const exact = all.filter((v) => v.lang.toLowerCase().replace('_', '-') === want)
  const prefix = all.filter((v) => v.lang.toLowerCase().startsWith(lang))
  const pool = exact.length ? exact : prefix
  if (!pool.length) return null
  return voice === 'customer' && pool.length > 1 ? pool[1] : pool[0]
}

function browserSpeak(text: string, lang: Lang, voice: Voice, mine: number): Promise<void> {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis
    const v = synth ? pickVoice(lang, voice) : null
    // No matching voice means Chrome would read Gujarati or Hindi with an English
    // voice. Silence is better; the text is on screen.
    if (!synth || !v || mine !== token) return resolve()
    const u = new SpeechSynthesisUtterance(text)
    u.voice = v
    u.lang = v.lang
    u.rate = voice === 'customer' ? 1 : 1.05
    u.pitch = voice === 'customer' ? 0.85 : 1
    const done = () => {
      finishCurrent = null
      resolve()
    }
    finishCurrent = done
    u.onend = done
    u.onerror = done
    synth.speak(u)
    // Some Android builds never fire onend.
    setTimeout(done, Math.min(15000, 1500 + text.length * 90))
  })
}
