// Minimal Upstash Redis client over its REST API. No SDK, just fetch.
// Vercel's Upstash integration sets KV_REST_API_*; a direct Upstash setup uses UPSTASH_REDIS_REST_*.

export function kvConfig(env = process.env): { url: string; token: string } | null {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN
  return url && token ? { url: url.replace(/\/$/, ''), token } : null
}

export class KvError extends Error {}

async function command<T>(args: (string | number)[]): Promise<T> {
  const cfg = kvConfig()
  if (!cfg) throw new KvError('Storage is not configured')
  const res = await fetch(cfg.url, {
    method: 'POST',
    signal: AbortSignal.timeout(6000),
    headers: { authorization: `Bearer ${cfg.token}`, 'content-type': 'application/json' },
    body: JSON.stringify(args.map(String)),
  })
  if (!res.ok) throw new KvError(`Storage error ${res.status}`)
  const data = (await res.json()) as { result?: T; error?: string }
  if (data.error) throw new KvError(data.error)
  return data.result as T
}

export const kv = {
  get: (key: string) => command<string | null>(['GET', key]),
  set: (key: string, value: string) => command<string>(['SET', key, value]),
  /** SET only if the key doesn't exist. Resolves true when it was written. */
  setNew: async (key: string, value: string) => (await command<string | null>(['SET', key, value, 'NX'])) === 'OK',
  del: (key: string) => command<number>(['DEL', key]),
  incr: (key: string) => command<number>(['INCR', key]),
  expire: (key: string, seconds: number) => command<number>(['EXPIRE', key, seconds]),

  async getJson<T>(key: string): Promise<T | null> {
    const raw = await kv.get(key)
    if (!raw) return null
    try {
      return JSON.parse(raw) as T
    } catch {
      return null
    }
  },
  setJson: (key: string, value: unknown) => kv.set(key, JSON.stringify(value)),
}
