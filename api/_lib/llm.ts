// OpenAI-style chat with tool calling. Groq and Gemini both expose this format,
// so the agent can fall through providers without caring which one answers.

export interface ToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
  /** Gemini attaches a thought signature here and requires it back on later calls. */
  extra_content?: { google?: { thought_signature?: string } }
}

// Google's documented placeholder for function calls Gemini didn't make itself,
// e.g. when Groq handled the first step of a turn and Gemini takes over.
const FOREIGN_CALL_SIGNATURE = 'skip_thought_signature_validator'

/** Shape a conversation for one provider: Gemini needs signatures, others reject the extra field. */
function forProvider(messages: Message[], gemini: boolean): Message[] {
  return messages.map((m) => {
    if (m.role !== 'assistant' || !m.tool_calls?.length) return m
    return {
      ...m,
      tool_calls: m.tool_calls.map((tc) => {
        const { extra_content, ...rest } = tc
        if (!gemini) return rest
        const sig = extra_content?.google?.thought_signature ?? FOREIGN_CALL_SIGNATURE
        return { ...rest, extra_content: { google: { thought_signature: sig } } }
      }),
    }
  })
}

export type Message =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string }

export interface ToolDef {
  type: 'function'
  function: { name: string; description: string; parameters: object }
}

export interface ChatResult {
  content: string
  toolCalls: ToolCall[]
  via: string
}

interface Provider {
  name: string
  url: string
  key: string
  model: string
  extra: Record<string, unknown>
}

export class ProviderError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export function providers(env = process.env): Provider[] {
  const list: Provider[] = []
  if (env.GROQ_API_KEY) {
    const models = (env.GROQ_MODELS || 'openai/gpt-oss-120b,openai/gpt-oss-20b')
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean)
    for (const model of models) {
      list.push({
        name: `groq:${model}`,
        url: 'https://api.groq.com/openai/v1/chat/completions',
        key: env.GROQ_API_KEY,
        model,
        extra: model.includes('gpt-oss') ? { reasoning_effort: 'low' } : {},
      })
    }
  }
  if (env.GEMINI_API_KEY) {
    const model = env.GEMINI_MODEL || 'gemini-flash-lite-latest'
    list.push({
      name: `gemini:${model}`,
      url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      key: env.GEMINI_API_KEY,
      model,
      extra: {},
    })
  }
  return list
}

/** Providers that failed recently are skipped for a while so we don't pay their timeout twice. */
const cooldown = new Map<string, number>()

/** How long to rest a provider after a rate limit: its own Retry-After, within sane bounds. */
function restFor(res: Response): number {
  const header = Number(res.headers.get('retry-after'))
  const seconds = Number.isFinite(header) && header > 0 ? header : 20
  return Math.min(60, Math.max(2, seconds)) * 1000
}

const MAX_WAIT_FOR_LIMITS = 8000

export async function chat(
  messages: Message[],
  tools: ToolDef[],
  opts: { timeoutMs?: number; maxTokens?: number } = {},
  retried = false,
): Promise<ChatResult> {
  const all = providers()
  if (!all.length) throw new ProviderError('No language model is configured', 503)
  const now = Date.now()
  const ready = all.filter((p) => (cooldown.get(p.name) ?? 0) < now)
  if (!ready.length && !retried) {
    // Every provider is resting after a rate limit. A short wait beats an error.
    const soonest = Math.min(...all.map((p) => cooldown.get(p.name) ?? now)) - now
    if (soonest <= MAX_WAIT_FOR_LIMITS) {
      await new Promise((r) => setTimeout(r, Math.max(0, soonest)))
      return chat(messages, tools, opts, true)
    }
  }
  const chain = ready.length ? ready : all
  const errors: string[] = []
  let allLimited = true

  for (const p of chain) {
    try {
      const res = await fetch(p.url, {
        method: 'POST',
        signal: AbortSignal.timeout(opts.timeoutMs ?? 8000),
        headers: { 'content-type': 'application/json', authorization: `Bearer ${p.key}` },
        body: JSON.stringify({
          model: p.model,
          messages: forProvider(messages, p.name.startsWith('gemini:')),
          temperature: 0.1,
          max_completion_tokens: opts.maxTokens ?? 600,
          ...(tools.length ? { tools, tool_choice: 'auto', parallel_tool_calls: true } : {}),
          ...p.extra,
        }),
      })
      if (!res.ok) {
        const body = (await res.text()).slice(0, 300)
        if (res.status === 429) cooldown.set(p.name, Date.now() + restFor(res))
        else if (res.status >= 500) cooldown.set(p.name, Date.now() + 20_000)
        if (res.status !== 429) allLimited = false
        console.warn(`${p.name} failed: ${res.status} ${body.slice(0, 120)}`)
        throw new ProviderError(`${res.status} ${body}`, res.status)
      }
      const data = (await res.json()) as {
        choices?: { message?: { content?: string | null; tool_calls?: ToolCall[] } }[]
      }
      const msg = data.choices?.[0]?.message
      return {
        content: (msg?.content ?? '').trim(),
        toolCalls: (msg?.tool_calls ?? []).filter((t) => t?.function?.name),
        via: p.name,
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'TimeoutError') {
        cooldown.set(p.name, Date.now() + 20_000)
        allLimited = false
      } else if (!(err instanceof ProviderError)) {
        allLimited = false
      }
      errors.push(`${p.name}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  if (allLimited && !retried) {
    const soonest = Math.min(...all.map((p) => cooldown.get(p.name) ?? Date.now())) - Date.now()
    if (soonest <= MAX_WAIT_FOR_LIMITS) {
      await new Promise((r) => setTimeout(r, Math.max(0, soonest)))
      return chat(messages, tools, opts, true)
    }
  }
  console.error('All providers failed', errors)
  throw new ProviderError('All language models failed', 502)
}
