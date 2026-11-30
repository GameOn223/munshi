import type { AgentRequest, AgentResponse, Pending } from '../src/shared/agent.js'
import { isLang } from '../src/shared/lang.js'
import type { Shop } from '../src/shared/model.js'
import { fail, json, rateLimited, readJson } from './_lib/http.js'
import { chat, ProviderError, type Message } from './_lib/llm.js'
import { callPrompt, ownerPrompt } from './_lib/prompts.js'
import { CALL_TOOLS, describePending, OWNER_TOOLS, runTool, Session } from './_lib/tools.js'

const MAX_STEPS = 5

export async function POST(req: Request) {
  if (rateLimited(req, 'agent', 40)) return fail(429, 'Too many requests')
  const body = await readJson<AgentRequest>(req, 200_000)
  if (!body || !isLang(body.lang) || !validShop(body.shop)) return fail(400, 'Bad request')
  const mode = body.mode === 'call' ? 'call' : 'owner'
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, 400) : ''
  if (mode === 'owner' && !text) return fail(400, 'Empty text')

  const now = Number.isFinite(body.now) ? body.now : Date.now()
  const dayStart = Number.isFinite(body.dayStart) ? body.dayStart : now - (now % 86_400_000)
  const s = new Session({
    shop: body.shop,
    pending: validPending(body.pending) ? body.pending : null,
    lang: body.lang,
    userText: text,
    now,
    dayStart,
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
    ? body.alternatives.filter((a): a is string => typeof a === 'string' && a.trim() !== '' && a !== text).slice(0, 2)
    : []
  const userContent =
    mode === 'call' && !text
      ? '(The customer has picked up the phone.)'
      : alternatives.length
        ? `${text}\n(speech engine alternatives: ${alternatives.join(' | ')})`
        : text

  const history: Message[] = (Array.isArray(body.history) ? body.history : [])
    .slice(-8)
    .filter((t) => (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string' && t.text)
    .map((t) => ({ role: t.role, content: t.text.slice(0, 400) }) as Message)

  const messages: Message[] = [{ role: 'system', content: system }, ...history, { role: 'user', content: userContent }]
  const tools = mode === 'call' ? CALL_TOOLS : OWNER_TOOLS
  const started = Date.now()
  const trace: string[] = []

  try {
    let reply = ''
    for (let step = 0; step < MAX_STEPS; step++) {
      const lastStep = step === MAX_STEPS - 1
      const r = await chat(messages, lastStep ? [] : tools)
      trace.push(r.via)
      if (!r.toolCalls.length) {
        reply = r.content
        break
      }
      messages.push({ role: 'assistant', content: r.content || null, tool_calls: r.toolCalls })
      for (const call of r.toolCalls) {
        const result = runTool(s, call.function.name, parseArgs(call.function.arguments))
        trace.push(call.function.name)
        messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) })
      }
    }
    if (!reply) {
      const r = await chat(messages, [])
      reply = r.content
    }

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

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const v = JSON.parse(raw || '{}')
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}

/** Strip anything a voice shouldn't read out. */
function spoken(text: string) {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/[*_#`>|~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 360)
}

function validShop(v: unknown): v is Shop {
  const s = v as Shop
  return Boolean(
    s && typeof s === 'object' && Array.isArray(s.customers) && Array.isArray(s.items) && Array.isArray(s.entries),
  )
}

function validPending(v: unknown): v is Pending {
  const p = v as Pending
  return Boolean(p && typeof p === 'object' && p.op && typeof p.op === 'object' && (p.stage === 1 || p.stage === 2))
}
