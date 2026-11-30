import preact from '@preact/preset-vite'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/**
 * Serves the files in /api during `npm run dev` with the same Web-standard
 * handlers Vercel runs in production, so local dev needs no extra CLI.
 */
function devApi(): Plugin {
  return {
    name: 'munshi-dev-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next()
        const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`)
        const name = url.pathname.slice('/api/'.length).replace(/[^a-z]/g, '')
        try {
          const mod = await server.ssrLoadModule(`/api/${name}.ts`)
          const handler = mod[req.method ?? 'GET']
          if (typeof handler !== 'function') {
            res.statusCode = 405
            return res.end()
          }
          const chunks: Buffer[] = []
          for await (const chunk of req) chunks.push(chunk as Buffer)
          const headers = new Headers()
          for (const [k, v] of Object.entries(req.headers)) {
            if (typeof v === 'string') headers.set(k, v)
          }
          const hasBody = req.method !== 'GET' && req.method !== 'HEAD' && chunks.length > 0
          const response: Response = await handler(
            new Request(url, { method: req.method, headers, body: hasBody ? Buffer.concat(chunks) : undefined }),
          )
          res.statusCode = response.status
          response.headers.forEach((v, k) => res.setHeader(k, v))
          res.end(Buffer.from(await response.arrayBuffer()))
        } catch (err) {
          server.ssrFixStacktrace(err as Error)
          console.error(err)
          res.statusCode = 500
          res.end('dev api error')
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  // Make .env.local keys visible to the API handlers in dev.
  for (const [k, v] of Object.entries(loadEnv(mode, process.cwd(), ''))) {
    process.env[k] ??= v
  }
  return {
    plugins: [preact(), devApi()],
    build: { target: 'es2020' },
  }
})
