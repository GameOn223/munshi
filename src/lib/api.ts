import type { AgentRequest, AgentResponse } from '../shared/agent'
import type { Lang } from '../shared/lang'

export type ApiErrorKind = 'offline' | 'server' | 'busy' | 'nokey' | 'signedout' | 'conflict'

export class ApiError extends Error {
  kind: ApiErrorKind
  constructor(kind: ApiErrorKind) {
    super(kind)
    this.kind = kind
  }
}

export async function askAgent(body: AgentRequest): Promise<AgentResponse> {
  if (navigator.onLine === false) throw new ApiError('offline')
  let res: Response
  try {
    res = await fetch('/api/agent', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    })
  } catch {
    throw new ApiError('offline')
  }
  if (res.status === 429) throw new ApiError('busy')
  // 503 from the agent means no language model key is configured on the server.
  if (res.status === 503) throw new ApiError('nokey')
  if (res.status === 401) throw new ApiError('signedout')
  if (res.status === 409) throw new ApiError('conflict')
  if (!res.ok) throw new ApiError('server')
  const data = (await res.json()) as AgentResponse
  return {
    reply: typeof data.reply === 'string' ? data.reply : '',
    mutations: Array.isArray(data.mutations) ? data.mutations : [],
    pending: data.pending ?? null,
    view: data.view ?? { type: 'none' },
    expectReply: Boolean(data.expectReply),
    shop: data.shop,
    version: data.version,
    call: data.call,
  }
}

export async function checkHealth() {
  try {
    const res = await fetch('/api/health', { signal: AbortSignal.timeout(6000) })
    if (!res.ok) return null
    return (await res.json()) as { llm: boolean; tts: boolean; stt: boolean }
  } catch {
    return null
  }
}

export async function transcribe(audio: Blob, lang: Lang, hint: string): Promise<string> {
  const qs = new URLSearchParams({ lang, hint: hint.slice(0, 300) })
  let res: Response
  try {
    res = await fetch(`/api/stt?${qs}`, {
      method: 'POST',
      headers: { 'content-type': audio.type || 'audio/webm' },
      body: audio,
      signal: AbortSignal.timeout(12000),
    })
  } catch {
    throw new ApiError('offline')
  }
  if (!res.ok) throw new ApiError(res.status === 429 ? 'busy' : 'server')
  const data = (await res.json()) as { text?: string }
  return (data.text ?? '').trim()
}
