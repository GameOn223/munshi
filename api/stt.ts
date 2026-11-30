import { isLang, SARVAM_CODE, type Lang } from '../src/shared/lang.js'
import { fail, json, rateLimited } from './_lib/http.js'

const GROQ_STT = 'https://api.groq.com/openai/v1/audio/transcriptions'
const SARVAM_STT = 'https://api.sarvam.ai/speech-to-text'
const MAX_BYTES = 4_000_000

// Fallback path for browsers without built-in speech recognition.
// Body: raw audio (webm/ogg/mp4/wav). Query: lang, hint (comma-separated names).
export async function POST(req: Request) {
  if (rateLimited(req, 'stt', 30)) return fail(429, 'Too many requests')
  const url = new URL(req.url)
  const lang = url.searchParams.get('lang')
  if (!isLang(lang)) return fail(400, 'Expected lang')
  const hint = (url.searchParams.get('hint') ?? '').slice(0, 300)

  const type = req.headers.get('content-type')?.split(';')[0] || 'audio/webm'
  const audio = await req.arrayBuffer()
  if (!audio.byteLength) return fail(400, 'Empty audio')
  if (audio.byteLength > MAX_BYTES) return fail(413, 'Audio too long')
  const ext = type.includes('ogg') ? 'ogg' : type.includes('mp4') ? 'm4a' : type.includes('wav') ? 'wav' : 'webm'
  const file = new Blob([audio], { type })

  const started = Date.now()
  const errors: string[] = []

  // Whisper is solid for English and Hindi; Sarvam is trained on the other Indian languages.
  const order =
    lang === 'en' || lang === 'hi' ? (['groq', 'sarvam'] as const) : (['sarvam', 'groq'] as const)
  for (const provider of order) {
    try {
      const text =
        provider === 'groq' ? await groq(file, ext, lang, hint) : await sarvam(file, ext, lang)
      if (text !== null) {
        return json({ text, via: provider }, 200, {
          'server-timing': `stt;dur=${Date.now() - started};desc="${provider}"`,
        })
      }
    } catch (err) {
      errors.push(`${provider}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  console.error('stt failed', errors)
  return fail(502, 'Speech service failed')
}

async function groq(file: Blob, ext: string, lang: string, hint: string) {
  const key = process.env.GROQ_API_KEY
  if (!key) return null
  const form = new FormData()
  form.append('file', file, `speech.${ext}`)
  form.append('model', process.env.GROQ_STT_MODEL || 'whisper-large-v3')
  form.append('language', lang)
  form.append('temperature', '0')
  form.append('response_format', 'json')
  if (hint) form.append('prompt', hint)
  const res = await fetch(GROQ_STT, {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
    headers: { authorization: `Bearer ${key}` },
    body: form,
  })
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`)
  const data = (await res.json()) as { text?: string }
  return (data.text ?? '').trim()
}

async function sarvam(file: Blob, ext: string, lang: Lang) {
  const key = process.env.SARVAM_API_KEY
  if (!key) return null
  const form = new FormData()
  form.append('file', file, `speech.${ext}`)
  form.append('model', process.env.SARVAM_STT_MODEL || 'saarika:v2.5')
  form.append('language_code', SARVAM_CODE[lang])
  const res = await fetch(SARVAM_STT, {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
    headers: { 'api-subscription-key': key },
    body: form,
  })
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`)
  const data = (await res.json()) as { transcript?: string }
  return (data.transcript ?? '').trim()
}
