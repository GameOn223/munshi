// Production server for Docker and any plain Node host. Serves the built app
// from dist/ and runs the same Web-standard /api handlers Vercel runs.

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import * as agent from '../api/agent.js'
import * as auth from '../api/auth.js'
import * as health from '../api/health.js'
import * as shop from '../api/shop.js'
import * as stt from '../api/stt.js'
import * as tts from '../api/tts.js'

type Handler = (req: Request) => Response | Promise<Response>
const ROUTES: Record<string, Record<string, unknown>> = { agent, auth, health, shop, stt, tts }

const DIST = resolve(process.env.STATIC_DIR || 'dist')
const PORT = Number(process.env.PORT) || 3000
const MAX_BODY = 5_000_000

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
}

const SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'microphone=(self), camera=(), geolocation=()',
  'x-frame-options': 'DENY',
}

async function readBody(req: IncomingMessage): Promise<Buffer | null> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY) return null
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks)
}

async function handleApi(req: IncomingMessage, res: ServerResponse, url: URL) {
  const name = url.pathname.slice('/api/'.length).replace(/\/+$/, '')
  const method = req.method ?? 'GET'
  const handler = ROUTES[name]?.[method] as Handler | undefined
  if (!handler) {
    res.writeHead(name in ROUTES ? 405 : 404, { 'content-type': 'application/json' })
    return res.end(JSON.stringify({ error: 'Not found' }))
  }

  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) {
    if (typeof v === 'string') headers.set(k, v)
    else if (Array.isArray(v)) headers.set(k, v.join(', '))
  }
  // Rate limiting keys on this; behind a proxy, trust the proxy's header instead.
  if (!headers.has('x-real-ip') && !headers.has('x-forwarded-for') && req.socket.remoteAddress) {
    headers.set('x-real-ip', req.socket.remoteAddress)
  }

  let body: Buffer | undefined
  if (method !== 'GET' && method !== 'HEAD') {
    const read = await readBody(req)
    if (read === null) {
      res.writeHead(413, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ error: 'Request too large' }))
    }
    body = read
  }

  const response = await handler(new Request(url, { method, headers, body }))
  const out: Record<string, string | string[]> = { ...SECURITY_HEADERS }
  response.headers.forEach((v, k) => {
    if (k !== 'set-cookie') out[k] = v
  })
  const cookies = response.headers.getSetCookie()
  if (cookies.length) out['set-cookie'] = cookies
  res.writeHead(response.status, out)
  res.end(Buffer.from(await response.arrayBuffer()))
}

async function serveStatic(pathname: string, res: ServerResponse) {
  let rel: string
  try {
    rel = decodeURIComponent(pathname)
  } catch {
    rel = '/'
  }
  const file = resolve(join(DIST, rel))
  // Never serve anything outside dist/.
  const inside = file === DIST || file.startsWith(DIST + sep)
  let target = join(DIST, 'index.html')
  if (inside) {
    try {
      const s = await stat(file)
      if (s.isFile()) target = file
    } catch {
      // Unknown paths such as /pay fall back to the app.
    }
  }
  const data = await readFile(target)
  const isAsset = target.includes(`${sep}assets${sep}`)
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'content-type': TYPES[extname(target)] ?? 'application/octet-stream',
    'cache-control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
  })
  res.end(data)
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
  try {
    if (url.pathname.startsWith('/api/')) await handleApi(req, res, url)
    else await serveStatic(url.pathname, res)
  } catch (err) {
    console.error(err)
    if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain' })
    res.end('Server error')
  }
}).listen(PORT, '0.0.0.0', () => {
  console.log(`Munshi is running on http://localhost:${PORT}`)
  if (!process.env.GROQ_API_KEY && !process.env.GEMINI_API_KEY) {
    console.warn('GROQ_API_KEY not set: voice commands will say the AI key is missing. Manual entry still works.')
  }
})
