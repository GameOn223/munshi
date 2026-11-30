import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '../api/agent'
import type { AgentRequest, AgentResponse } from '../src/shared/agent'
import { seedShop } from '../src/shared/seed'

const NOW = new Date('2026-11-30T15:00:00').getTime()
const DAY_START = new Date('2026-11-30T00:00:00').getTime()

type Reply = { content?: string; tool_calls?: { name: string; args: object }[] }

/** Fakes Groq: each call to the chat endpoint returns the next scripted reply. */
function scriptModel(replies: Reply[]) {
  const seen: any[] = []
  const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body))
    seen.push(body)
    const r = replies.shift() ?? { content: 'ok' }
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: r.content ?? null,
              tool_calls: r.tool_calls?.map((t, i) => ({
                id: `call_${seen.length}_${i}`,
                type: 'function',
                function: { name: t.name, arguments: JSON.stringify(t.args) },
              })),
            },
          },
        ],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )
  })
  vi.stubGlobal('fetch', fetchMock)
  return seen
}

function request(body: Partial<AgentRequest>) {
  const full: AgentRequest = {
    mode: 'owner',
    text: '',
    lang: 'hi',
    shop: seedShop(NOW),
    pending: null,
    history: [],
    dayStart: DAY_START,
    now: NOW,
    ...body,
  }
  return new Request('http://localhost/api/agent', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-real-ip': `t${Math.random()}` },
    body: JSON.stringify(full),
  })
}

beforeEach(() => {
  process.env.GROQ_API_KEY = 'test'
  process.env.GROQ_MODELS = 'openai/gpt-oss-120b'
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('agent loop', () => {
  it('runs tools, feeds results back and returns the spoken reply', async () => {
    const seen = scriptModel([
      {
        tool_calls: [
          { name: 'record_credit', args: { customer: 'Ramesh', amount: 400 } },
          { name: 'update_stock', args: { item: 'chawal', mode: 'low' } },
        ],
      },
      { content: 'रमेश जी को 400 रुपये उधार। सही है?' },
    ])
    const res = await POST(request({ text: 'Ramesh ko 400 udhaar, chawal kam hai' }))
    const data = (await res.json()) as AgentResponse
    expect(res.status).toBe(200)
    expect(data.reply).toBe('रमेश जी को 400 रुपये उधार। सही है?')
    expect(data.pending?.op).toMatchObject({ kind: 'credit', amount: 400, customerId: 'c_ramesh' })
    expect(data.view.type).toBe('confirm')
    expect(data.expectReply).toBe(true)
    // Stock flag saved immediately, credit waits for a yes.
    expect(data.mutations).toEqual([{ type: 'apply', op: { kind: 'stock', itemId: 'i_chawal', mode: 'low' } }])
    // Second model call saw both tool results.
    const toolMsgs = seen[1].messages.filter((m: any) => m.role === 'tool')
    expect(toolMsgs).toHaveLength(2)
    expect(JSON.parse(toolMsgs[0].content).status).toBe('awaiting_confirmation')
    expect(seen[0].tools.map((t: any) => t.function.name)).toContain('confirm_pending')
  })

  it('saves on the next turn and returns the mutation', async () => {
    const first = scriptModel([
      { tool_calls: [{ name: 'record_credit', args: { customer: 'Ramesh', amount: 400 } }] },
      { content: 'सही है?' },
    ])
    const r1 = (await (await POST(request({ text: 'Ramesh ko 400 udhaar' }))).json()) as AgentResponse
    expect(first).toHaveLength(2)

    scriptModel([{ tool_calls: [{ name: 'confirm_pending', args: {} }] }, { content: 'लिख लिया।' }])
    const r2 = (await (
      await POST(request({ text: 'हाँ', pending: r1.pending, history: [{ role: 'user', text: 'Ramesh ko 400 udhaar' }, { role: 'assistant', text: r1.reply }] }))
    ).json()) as AgentResponse
    expect(r2.pending).toBeNull()
    expect(r2.view.type).toBe('saved')
    expect(r2.mutations).toEqual([{ type: 'apply', op: r1.pending!.op }])
  })

  it('opens a call and lets the call agent log a promise', async () => {
    scriptModel([
      { tool_calls: [{ name: 'remind_customer', args: { customer: 'Ramesh' } }] },
      { content: 'रमेश जी को कॉल कर रहा हूँ।' },
    ])
    const r1 = (await (await POST(request({ text: 'Ramesh ko yaad dila do' }))).json()) as AgentResponse
    expect(r1.view).toEqual({ type: 'call', customerId: 'c_ramesh' })

    scriptModel([
      {
        tool_calls: [
          { name: 'log_promise', args: { days: 1 } },
          { name: 'end_call', args: { outcome: 'promise', owner_report: 'रमेश जी ने कल तक देने का वादा किया है।' } },
        ],
      },
      { content: 'धन्यवाद रमेश जी, कल का लिख लिया।' },
    ])
    const r2 = (await (
      await POST(request({ mode: 'call', text: 'कल दे दूँगा', callCustomerId: 'c_ramesh' }))
    ).json()) as AgentResponse
    expect(r2.call).toEqual({ ended: true, outcome: 'promise', ownerReport: 'रमेश जी ने कल तक देने का वादा किया है।' })
    expect(r2.mutations).toEqual([{ type: 'promise', customerId: 'c_ramesh', due: DAY_START + 86_400_000 }])
  })

  it('falls through to the next provider when one fails', async () => {
    process.env.GROQ_MODELS = 'openai/gpt-oss-120b,openai/gpt-oss-20b'
    let calls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        calls++
        if (calls === 1) return new Response('rate limited', { status: 429 })
        return new Response(JSON.stringify({ choices: [{ message: { content: 'आज 560 रुपये की बिक्री हुई।' } }] }))
      }),
    )
    const res = await POST(request({ text: 'aaj kitna bika' }))
    expect(res.status).toBe(200)
    expect(((await res.json()) as AgentResponse).reply).toContain('560')
  })

  it('strips markdown from the spoken reply', async () => {
    scriptModel([{ content: '**आज** की बिक्री: 560 रुपये' }])
    const data = (await (await POST(request({ text: 'aaj kitna bika' }))).json()) as AgentResponse
    expect(data.reply).toBe('आज की बिक्री: 560 रुपये')
  })

  it('rejects malformed requests', async () => {
    const res = await POST(new Request('http://localhost/api/agent', { method: 'POST', body: '{}' }))
    expect(res.status).toBe(400)
  })
})
