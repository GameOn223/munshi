// Runs the conversation: capture speech, ask the agent, replay its changes,
// speak its reply, and listen again when it asked a question.

import { snapshot, type AgentResponse } from '../shared/agent'
import type { Lang } from '../shared/lang'
import { applyMutation, type Mutation } from '../shared/ledger'
import { startOfDay } from '../shared/seed'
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

function applyAll(mutations: Mutation[]) {
  if (!mutations.length) return
  const now = Date.now()
  shop.value = mutations.reduce((s, m) => applyMutation(s, m, now), shop.value)
}

function remember(user: string, assistant: string) {
  history.push({ role: 'user', text: user }, { role: 'assistant', text: assistant })
  if (history.length > 12) history.splice(0, history.length - 12)
}

function errorLine(err: unknown, l: Lang) {
  if (err instanceof ApiError) {
    if (err.kind === 'offline') return fixed.offline[l]
    if (err.kind === 'busy') return fixed.busy[l]
  }
  return fixed.serverDown[l]
}

async function agentTurn(text: string, alternatives: string[] = []): Promise<AgentResponse | null> {
  const l = lang.value
  if (!l) return null
  const dayStart = startOfDay(Date.now())
  return askAgent({
    mode: 'owner',
    text,
    alternatives,
    lang: l,
    shop: snapshot(shop.value, dayStart),
    pending: pending.value,
    history: history.slice(-8),
    dayStart,
    now: Date.now(),
  })
}

// Accuracy tracking: when did the entry being confirmed start, and was it changed?
let utteranceStart = 0
let pendingSince = 0
let pendingCorrected = false

const opKey = (p: typeof pending.value) => (p ? JSON.stringify({ ...p.op }) : '')

/** Tag money entries saved this turn with how they were made. */
function trackAccuracy(before: typeof pending.value, after: typeof pending.value, newIds: string[]) {
  const now = Date.now()
  if (!before && after) {
    pendingSince = utteranceStart || now
    pendingCorrected = false
  } else if (before && after && opKey(before) !== opKey(after)) {
    pendingCorrected = true
  }
  const savedFromPending = before && !after && newIds.length
  if (savedFromPending) {
    const meta = { via: 'voice' as const, ms: now - (pendingSince || now), firstTry: !pendingCorrected }
    shop.value = {
      ...shop.value,
      entries: shop.value.entries.map((e) =>
        newIds.includes(e.id) && e.kind !== 'stock' ? { ...e, meta } : e,
      ),
    }
  } else if (before && !after) {
    // Read back and refused: count it against first-time accuracy.
    shop.value = { ...shop.value, cancels: [...(shop.value.cancels ?? []), now].slice(-200) }
  }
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
  if (!pending.value) utteranceStart = utteranceStart || Date.now()
  try {
    const res = await agentTurn(clean, alternatives)
    if (!res) return
    const before = pending.value
    const known = new Set(shop.value.entries.map((e) => e.id))
    applyAll(res.mutations)
    const newIds = shop.value.entries.filter((e) => !known.has(e.id)).map((e) => e.id)
    trackAccuracy(before, res.pending, newIds)
    utteranceStart = 0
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
    const dayStart = startOfDay(Date.now())
    const res = await askAgent({
      mode: 'call',
      text: customerText,
      lang: l,
      shop: snapshot(shop.value, dayStart),
      pending: null,
      history: c.history,
      dayStart,
      now: Date.now(),
      callCustomerId: c.customerId,
    })
    if (call.value?.customerId !== c.customerId) return
    applyAll(res.mutations)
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
