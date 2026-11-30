import {
  CALL_OUTCOMES,
  isLang,
  sanitizeResult,
  type CallReplyResult,
  type UnderstandRequest,
} from '../src/shared/actions.js'
import { fail, json, rateLimited, readJson } from './_lib/http.js'
import { callJson, ProviderError } from './_lib/llm.js'
import { CALL_REPLY_PROMPT, CALL_REPLY_SCHEMA, COMMAND_SCHEMA, commandPrompt } from './_lib/prompt.js'

export async function POST(req: Request) {
  if (rateLimited(req, 'understand', 40)) return fail(429, 'Too many requests')
  const body = await readJson<UnderstandRequest>(req)
  if (!body || typeof body.text !== 'string' || !isLang(body.lang)) {
    return fail(400, 'Expected { text, lang, context }')
  }
  const text = body.text.trim().slice(0, 400)
  if (!text) return fail(400, 'Empty text')
  const context = {
    customers: Array.isArray(body.context?.customers) ? body.context.customers : [],
    items: Array.isArray(body.context?.items) ? body.context.items : [],
    pending: typeof body.context?.pending === 'string' ? body.context.pending.slice(0, 200) : undefined,
  }

  const started = Date.now()
  try {
    if (body.mode === 'call_reply') {
      const { data, via } = await callJson({
        system: CALL_REPLY_PROMPT,
        user: text,
        schema: CALL_REPLY_SCHEMA,
        schemaName: 'call_reply',
      })
      const r = (data ?? {}) as Record<string, unknown>
      const outcome = (CALL_OUTCOMES as readonly string[]).includes(String(r.outcome))
        ? (r.outcome as CallReplyResult['outcome'])
        : 'unclear'
      const days =
        outcome === 'promise' && typeof r.days === 'number' && r.days >= 0 && r.days < 366
          ? Math.round(r.days)
          : null
      return json({ outcome, days } satisfies CallReplyResult, 200, timing(started, via))
    }

    const { data, via } = await callJson({
      system: commandPrompt(context),
      user: text,
      schema: COMMAND_SCHEMA,
      schemaName: 'munshi_actions',
    })
    return json(sanitizeResult(data, body.lang), 200, timing(started, via))
  } catch (err) {
    const status = err instanceof ProviderError ? err.status : 500
    return fail(status, err instanceof Error ? err.message : 'Failed')
  }
}

function timing(started: number, via: string) {
  return { 'server-timing': `llm;dur=${Date.now() - started};desc="${via}"` }
}
