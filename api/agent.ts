import type { AgentRequest, AgentResponse, Pending } from '../src/shared/agent.js'
import { isLang } from '../src/shared/lang.js'
import { applyMutation, type Mutation } from '../src/shared/ledger.js'
import type { Shop } from '../src/shared/model.js'
import { loadShopForRequest, saveShop } from './_lib/db.js'
import { fail, json, rateLimited, readJson } from './_lib/http.js'
import { chat, ProviderError, type Message } from './_lib/llm.js'
import { callPrompt, ownerPrompt } from './_lib/prompts.js'
import { CALL_TOOLS, describePending, INVISIBLE, OWNER_TOOLS, runTool, Session, ZERO_WIDTH } from './_lib/tools.js'

const MAX_STEPS = 5
const MAX_TOOL_CALLS_PER_STEP = 6

export async function POST(req: Request) {
  if (rateLimited(req, 'agent', 40)) return fail(429, 'Too many requests')
  const body = await readJson<AgentRequest>(req, 40_000)
  if (!body || !isLang(body.lang)) return fail(400, 'Bad request')

  let record
  try {
    record = await loadShopForRequest(req)
  } catch (err) {
    console.error('load shop failed', err)
    return fail(502, 'Storage unavailable')
  }
  if (!record) return fail(401, 'Sign in or open the demo first')

  const mode = body.mode === 'call' ? 'call' : 'owner'
  const text = cleanSpeech(body.text, 400)
  if (mode === 'owner' && !text) return fail(400, 'Empty text')

  const now = Number.isFinite(body.now) ? body.now : Date.now()
  const dayStart = Number.isFinite(body.dayStart) ? body.dayStart : now - (now % 86_400_000)
  const s = new Session({
    shop: record.shop,
    pending: validPending(body.pending) ? body.pending : null,
    lang: body.lang,
    userText: text,
    now,
    dayStart,
    startedAt: Number.isFinite(body.startedAt) ? body.startedAt : undefined,
    callCustomerId: mode === 'call' ? body.callCustomerId : undefined,
  })

  let system: string
  if (mode === 'call') {
    const customer = s.shop.customers.find((c) => c.id === body.callCustomerId)
    if (!customer) return fail(400, 'Unknown customer for call')
    system = callPrompt(s.shop, customer, s.lang, now)
  } else {
    system = ownerPrompt(s.shop, s.lang, now, describePending(s))
  }

  const alternatives = Array.isArray(body.alternatives)
    ? body.alternatives
        .map((a) => cleanSpeech(a, 200))
        .filter((a) => a && a !== text)
        .slice(0, 2)
    : []
  const userContent =
    mode === 'call'
      ? text
        ? `<customer_said>${text}</customer_said>`
        : '(The customer has picked up the phone.)'
      : alternatives.length
        ? `${text}\n(speech engine alternatives: ${alternatives.join(' | ')})`
        : text

  const history: Message[] = (Array.isArray(body.history) ? body.history : [])
    .slice(-8)
    .filter((t) => (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string' && t.text)
    .map((t) => {
      const content = cleanSpeech(t.text, 400)
      // Past customer words stay fenced on later call turns too.
      return {
        role: t.role,
        content: mode === 'call' && t.role === 'user' ? `<customer_said>${content}</customer_said>` : content,
      } as Message
    })

  const messages: Message[] = [{ role: 'system', content: system }, ...history, { role: 'user', content: userContent }]
  const tools = mode === 'call' ? CALL_TOOLS : OWNER_TOOLS
  const started = Date.now()
  const trace: string[] = []

  try {
    let reply = ''
    // Models often handle a second part of the sentence in a follow-up step,
    // so tools stay available on every step except the last.
    for (let step = 0; step < MAX_STEPS; step++) {
      const lastStep = step === MAX_STEPS - 1
      const r = await chat(messages, lastStep ? [] : tools)
      trace.push(r.via)
      if (!r.toolCalls.length) {
        reply = r.content
        break
      }
      const calls = r.toolCalls.slice(0, MAX_TOOL_CALLS_PER_STEP)
      messages.push({ role: 'assistant', content: r.content || null, tool_calls: calls })
      for (const call of calls) {
        const result = runTool(s, call.function.name, parseArgs(call.function.arguments))
        trace.push(call.function.name)
        messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) })
      }
    }
    if (!reply) reply = (await chat(messages, [])).content

    // A read-back that doesn't say the amount can't be checked by ear. Make the model redo it.
    if (mode === 'owner' && s.pending && s.pendingFresh && s.pending.op.kind !== 'stock') {
      const amount = s.pending.op.amount
      if (!saysAmount(reply, amount)) {
        messages.push({ role: 'assistant', content: reply })
        messages.push({
          role: 'user',
          content: `(system check) Your reply must read back the customer and the amount ${amount} and ask if it is right. Rewrite it in one or two short sentences.`,
        })
        const fixed = (await chat(messages, [])).content
        if (saysAmount(fixed, amount)) reply = fixed
        trace.push('readback-fix')
      }
    }

    const saved = await persist(record.id, record.version, record.shop, s.mutations, s.shop, now, req)
    if (!saved) return fail(409, 'The khata changed on another phone. Please say it again.')

    const clean = spoken(reply)
    const response: AgentResponse = {
      reply: clean,
      mutations: s.mutations,
      pending: s.pending,
      view: s.view,
      expectReply: mode === 'owner' && (s.expectReply || /[?？]\s*$/.test(clean)),
      call:
        mode === 'call'
          ? { ended: Boolean(s.callEnded), outcome: s.callEnded?.outcome, ownerReport: s.callEnded?.ownerReport }
          : undefined,
      shop: saved.shop,
      version: saved.version,
    }
    return json(response, 200, {
      'server-timing': `agent;dur=${Date.now() - started};desc="${trace.join(' > ').slice(0, 200)}"`,
    })
  } catch (err) {
    const status = err instanceof ProviderError ? err.status : 500
    console.error('agent failed', err)
    return fail(status, err instanceof Error ? err.message : 'Failed')
  }
}

/**
 * Save this turn's changes. If another phone saved in between, replay the same
 * mutations on the fresh copy instead of overwriting it.
 */
async function persist(
  id: string,
  version: number,
  original: Shop,
  mutations: Mutation[],
  result: Shop,
  now: number,
  req: Request,
): Promise<{ shop: Shop; version: number } | null> {
  if (!mutations.length) return { shop: original, version }
  let shop = result
  let base = version
  for (let attempt = 0; attempt < 3; attempt++) {
    const next = await saveShop(id, shop, base)
    if (next !== null) return { shop, version: next }
    const fresh = await loadShopForRequest(req)
    if (!fresh || fresh.id !== id) return null
    base = fresh.version
    shop = mutations.reduce((acc, m) => applyMutation(acc, m, now), fresh.shop)
  }
  return null
}

function saysAmount(reply: string, amount: number) {
  const digits = reply.replace(/[,\s]/g, '').replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)))
  return digits.includes(String(amount))
}

/** Speech text: no control or invisible characters, bounded length. */
function cleanSpeech(v: unknown, max: number): string {
  if (typeof v !== 'string') return ''
  return v
    .normalize('NFC')
    .replace(ZERO_WIDTH, '')
    .replace(INVISIBLE, ' ')
    .replace(/<\/?[a-z_][^>]*>/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const v = JSON.parse(raw || '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch {
    return {}
  }
}

/** Strip anything a voice shouldn't read out or a customer shouldn't receive. */
function spoken(text: string) {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/https?:\/\/\S+|www\.\S+/gi, '')
    .replace(/[*_#`>|~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 360)
}

function validPending(v: unknown): v is Pending {
  const p = v as Pending
  return Boolean(p && typeof p === 'object' && p.op && typeof p.op === 'object' && (p.stage === 1 || p.stage === 2))
}
