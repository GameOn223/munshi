// Runs the conversation: capture speech, ask the agent, replay its changes,
// speak its reply, and listen again when it asked a question.

import type { AgentResponse } from '../shared/agent'
import type { Lang } from '../shared/lang'
import { startOfDay } from '../shared/seed'
import { setServerShop } from './account'
import { ApiError, askAgent, checkHealth } from './api'
import { fixed, GREETING } from './i18n'
import { listen, preferRecorder, type Listening, type ListenError } from './speech'
import {
  call,
  health,
  history,
  lang,
  level,
  micBlocked,
  overlay,
  pending,
  phase,
  reply,
  screen,
  shop,
  transcript,
  typing,
  view,
} from './state'
import { speak, stopSpeaking, unlockAudio } from './voice'

let active: Listening | null = null
let misses = 0

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function warmUp() {
  void checkHealth().then((h) => (health.value = h))
}

function hintWords() {
  return [...shop.value.customers.map((c) => c.name), ...shop.value.items.map((i) => i.name)].join(', ')
}

/** The server saved this turn; its copy is the truth. */
function adopt(res: AgentResponse) {
  setServerShop(res.shop, res.version)
}

function remember(user: string, assistant: string) {
  history.push({ role: 'user', text: user }, { role: 'assistant', text: assistant })
  if (history.length > 12) history.splice(0, history.length - 12)
}

function errorLine(err: unknown, l: Lang) {
  if (err instanceof ApiError) {
    if (err.kind === 'offline') return fixed.offline[l]
    if (err.kind === 'busy') return fixed.busy[l]
    if (err.kind === 'nokey') return fixed.noKey[l]
    if (err.kind === 'signedout') return fixed.signedOut[l]
    if (err.kind === 'conflict') return fixed.conflict[l]
  }
  return fixed.serverDown[l]
}

/** When the owner started the current sentence; the server times entries from it. */
let utteranceStart = 0

async function agentTurn(text: string, alternatives: string[] = []): Promise<AgentResponse | null> {
  const l = lang.value
  if (!l) return null
  return askAgent({
    mode: 'owner',
    text,
    alternatives,
    lang: l,
    pending: pending.value,
    history: history.slice(-8),
    dayStart: startOfDay(Date.now()),
    now: Date.now(),
    startedAt: utteranceStart || Date.now(),
  })
}

/** Send what the owner said (or tapped, or typed) to Munshi. */
export async function send(text: string, alternatives: string[] = []) {
  const l = lang.value
  const clean = text.trim()
  if (!l || !clean || phase.value === 'thinking') return
  active?.abort()
  stopSpeaking()
  // Replies and cards live on the home screen, wherever the request came from.
  screen.value = 'home'
  transcript.value = clean
  phase.value = 'thinking'
  utteranceStart = utteranceStart || Date.now()
  try {
    const res = await agentTurn(clean, alternatives)
    utteranceStart = 0
    if (!res) return
    adopt(res)
    pending.value = res.pending
    reply.value = res.reply
    view.value = res.view
    remember(clean, res.reply)
    phase.value = 'idle'
    await speak(res.reply, l)
    if (res.view.type === 'call') return void startCall(res.view.customerId)
    if (res.expectReply && overlay.value === null && !typing.value) void listenOnce(true)
  } catch (err) {
    phase.value = 'idle'
    const line = errorLine(err, l)
    reply.value = line
    view.value = { type: 'none' }
    await speak(line, l)
  }
}

/** Tap on the big mic. Taps again while listening finish early. */
export function micTap() {
  unlockAudio()
  if (phase.value === 'listening') {
    active?.stop()
    return
  }
  void listenOnce(false)
}

async function listenOnce(auto: boolean, retried = false): Promise<void> {
  const l = lang.value
  if (!l || phase.value !== 'idle') return
  stopSpeaking()
  phase.value = 'listening'
  if (!pending.value) utteranceStart = Date.now()
  transcript.value = ''
  const session = listen(l, {
    onInterim: (t) => (transcript.value = t),
    onLevel: (v) => (level.value = v),
    hint: hintWords(),
  })
  active = session
  try {
    const heard = await session.result
    if (active !== session) return
    active = null
    misses = 0
    phase.value = 'idle'
    await send(heard.text, heard.alternatives)
  } catch (e) {
    if (active === session) active = null
    phase.value = 'idle'
    level.value = 0
    const err = e as ListenError
    if (err === 'aborted') return
    if (err === 'denied') {
      micBlocked.value = true
      typing.value = true
      reply.value = fixed.micDenied[l]
      return void speak(fixed.micDenied[l], l)
    }
    if (err === 'network' && !retried) {
      // The built-in engine needs Google's servers; record and use our own STT instead.
      preferRecorder()
      return listenOnce(auto, true)
    }
    if (auto) return
    misses++
    const line = misses >= 2 ? fixed.offerTyping[l] : fixed.notHeard[l]
    if (misses >= 2) typing.value = true
    reply.value = line
    view.value = { type: 'none' }
    await speak(line, l)
  }
}

export function cancelListening() {
  active?.abort()
  active = null
  phase.value = 'idle'
}

// ---------- onboarding ----------

export async function greet() {
  unlockAudio()
  await speak(GREETING, 'hi')
}

export async function chooseLang(l: Lang) {
  unlockAudio()
  active?.abort()
  lang.value = l
  overlay.value = null
  history.length = 0
  reply.value = fixed.ready[l]
  await speak(fixed.ready[l], l)
}

/** Lets the owner say their language on the welcome screen. */
export async function listenForLanguage(): Promise<Lang | null> {
  const session = listen('hi', {})
  active = session
  try {
    const { text, alternatives } = await session.result
    const all = [text, ...alternatives].join(' ').toLowerCase()
    if (/guj|ગુજ|गुज/.test(all)) return 'gu'
    if (/marat|मराठ/.test(all)) return 'mr'
    if (/beng|bangla|बंगा|বাংলা|বাঙ্গ/.test(all)) return 'bn'
    if (/tamil|तमिल|தமிழ/.test(all)) return 'ta'
    if (/telug|तेलुगु|తెలుగు/.test(all)) return 'te'
    if (/kannad|कन्नड़|कन्नड|ಕನ್ನಡ/.test(all)) return 'kn'
    if (/malayal|मलयाल|മലയാള/.test(all)) return 'ml'
    if (/punjab|पंजाब|ਪੰਜਾਬ/.test(all)) return 'pa'
    if (/odia|oriya|ओड़िया|ओडिया|उड़िया|ଓଡ଼ିଆ/.test(all)) return 'or'
    if (/eng|इंग्लि|अंग्रेज|ઇંગ્લ|અંગ્રેજ/.test(all)) return 'en'
    if (/hind|हिंद|हिन्द|હિન્દ|હિંદ/.test(all)) return 'hi'
    return null
  } catch {
    return null
  } finally {
    if (active === session) active = null
  }
}

// ---------- reminder call ----------

function patchCall(p: Partial<NonNullable<typeof call.value>>) {
  if (call.value) call.value = { ...call.value, ...p }
}

export async function startCall(customerId: string) {
  active?.abort()
  overlay.value = 'call'
  call.value = { customerId, status: 'ringing', lines: [], history: [], startedAt: Date.now() }
  await sleep(1800)
  if (call.value?.customerId !== customerId) return
  await callTurn('')
}

async function callTurn(customerText: string) {
  const c = call.value
  const l = lang.value
  if (!c || !l) return
  patchCall({ status: 'thinking' })
  try {
    const res = await askAgent({
      mode: 'call',
      text: customerText,
      lang: l,
      pending: null,
      history: c.history,
      dayStart: startOfDay(Date.now()),
      now: Date.now(),
      callCustomerId: c.customerId,
    })
    if (call.value?.customerId !== c.customerId) return
    adopt(res)
    const turns = [
      ...call.value.history,
      { role: 'user' as const, text: customerText || '(picked up)' },
      { role: 'assistant' as const, text: res.reply },
    ]
    patchCall({
      status: 'speaking',
      lines: [...call.value.lines, { who: 'munshi', text: res.reply }],
      history: turns,
    })
    await speak(res.reply, l)
    if (res.call?.ended) {
      patchCall({ status: 'ended', outcome: res.call.outcome })
      await sleep(900)
      return finishCall(res.call.ownerReport)
    }
    patchCall({ status: 'waiting' })
  } catch (err) {
    patchCall({ status: 'waiting', lines: [...(call.value?.lines ?? []), { who: 'munshi', text: errorLine(err, l) }] })
  }
}

async function customerSaid(text: string) {
  if (!call.value) return
  patchCall({ lines: [...call.value.lines, { who: 'customer', text }] })
  await callTurn(text)
}

/** Demo button: plays a typical customer answer in the customer's voice. */
export async function playCustomerReply() {
  const l = lang.value
  if (!l || !call.value || call.value.status !== 'waiting') return
  unlockAudio()
  const text = fixed.customerReply[l]
  patchCall({ status: 'speaking', lines: [...call.value.lines, { who: 'customer', text }] })
  await speak(text, l, 'customer')
  await callTurn(text)
}

/** Lets a judge answer as the customer using the mic. */
export async function customerSpeaks() {
  const l = lang.value
  if (!l || !call.value || call.value.status !== 'waiting') return
  unlockAudio()
  patchCall({ status: 'listening' })
  const session = listen(l, { onLevel: (v) => (level.value = v) })
  active = session
  try {
    const { text } = await session.result
    await customerSaid(text)
  } catch {
    patchCall({ status: 'waiting' })
  } finally {
    if (active === session) active = null
    level.value = 0
  }
}

export function hangUp() {
  stopSpeaking()
  active?.abort()
  void finishCall()
}

async function finishCall(ownerReport?: string) {
  const c = call.value
  const l = lang.value
  call.value = null
  overlay.value = null
  if (!c || !l) return
  view.value = { type: 'customer', customerId: c.customerId }
  if (ownerReport) {
    reply.value = ownerReport
    remember('(reminder call finished)', ownerReport)
    await speak(ownerReport, l)
  }
}
