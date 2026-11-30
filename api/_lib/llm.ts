// Calls the fastest configured model first and falls through on errors or rate limits.

export interface JsonCall {
  system: string
  user: string
  schema: object
  schemaName: string
}

interface Provider {
  name: string
  run(call: JsonCall, signal: AbortSignal): Promise<unknown>
}

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions'
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models'

export class ProviderError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

function groq(model: string, key: string): Provider {
  return {
    name: `groq:${model}`,
    async run(call, signal) {
      const body = (strict: boolean) => ({
        model,
        temperature: 0,
        max_completion_tokens: 700,
        reasoning_effort: 'low',
        messages: [
          { role: 'system', content: call.system },
          { role: 'user', content: call.user },
        ],
        response_format: strict
          ? {
              type: 'json_schema',
              json_schema: { name: call.schemaName, strict: true, schema: call.schema },
            }
          : { type: 'json_object' },
      })
      let res = await post(GROQ_URL, key, body(true), signal)
      // Some models reject strict schemas; JSON mode plus server-side cleanup still works.
      if (res.status === 400) res = await post(GROQ_URL, key, body(false), signal)
      if (!res.ok) throw new ProviderError(`${model} ${res.status} ${await safeText(res)}`, res.status)
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] }
      return parseJson(data.choices?.[0]?.message?.content)
    },
  }
}

function gemini(model: string, key: string): Provider {
  return {
    name: `gemini:${model}`,
    async run(call, signal) {
      const res = await fetch(`${GEMINI_URL}/${model}:generateContent`, {
        method: 'POST',
        signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: `${call.system}\n\nReply with JSON matching this JSON Schema:\n${JSON.stringify(call.schema)}`,
              },
            ],
          },
          contents: [{ role: 'user', parts: [{ text: call.user }] }],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
            maxOutputTokens: 700,
          },
        }),
      })
      if (!res.ok) throw new ProviderError(`${model} ${res.status} ${await safeText(res)}`, res.status)
      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[]
      }
      return parseJson(data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join(''))
    },
  }
}

export function providers(env = process.env): Provider[] {
  const list: Provider[] = []
  if (env.GROQ_API_KEY) {
    const models = (env.GROQ_MODELS || 'openai/gpt-oss-120b,openai/gpt-oss-20b')
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean)
    for (const m of models) list.push(groq(m, env.GROQ_API_KEY))
  }
  if (env.GEMINI_API_KEY) {
    list.push(gemini(env.GEMINI_MODEL || 'gemini-flash-lite-latest', env.GEMINI_API_KEY))
  }
  return list
}

export async function callJson(call: JsonCall, timeoutMs = 7000): Promise<{ data: unknown; via: string }> {
  const chain = providers()
  if (!chain.length) throw new ProviderError('No language model is configured', 503)
  const errors: string[] = []
  for (const p of chain) {
    try {
      const data = await p.run(call, AbortSignal.timeout(timeoutMs))
      return { data, via: p.name }
    } catch (err) {
      errors.push(`${p.name}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  console.error('All providers failed', errors)
  throw new ProviderError('All language models failed', 502)
}

async function post(url: string, key: string, body: unknown, signal: AbortSignal) {
  return fetch(url, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  })
}

function parseJson(text: string | undefined): unknown {
  if (!text) throw new Error('empty model reply')
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end < start) throw new Error('model reply had no JSON')
  return JSON.parse(text.slice(start, end + 1))
}

async function safeText(res: Response) {
  try {
    return (await res.text()).slice(0, 300)
  } catch {
    return ''
  }
}
