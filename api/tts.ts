import { isLang, SARVAM_CODE } from '../src/shared/lang.js'
import { fail, rateLimited } from './_lib/http.js'

const SARVAM_TTS = 'https://api.sarvam.ai/text-to-speech'

// GET so the CDN and the browser can cache repeated phrases.
export async function GET(req: Request) {
  if (rateLimited(req, 'tts', 90)) return fail(429, 'Too many requests')
  const key = process.env.SARVAM_API_KEY
  if (!key) return fail(503, 'Voice service is not configured')

  const url = new URL(req.url)
  const text = (url.searchParams.get('text') ?? '').trim().slice(0, 500)
  const lang = url.searchParams.get('lang')
  const voice = url.searchParams.get('voice') === 'customer' ? 'customer' : 'munshi'
  if (!text || !isLang(lang)) return fail(400, 'Expected text and lang')

  const speaker =
    voice === 'customer'
      ? process.env.SARVAM_CUSTOMER_SPEAKER || 'aditya'
      : process.env.SARVAM_SPEAKER || 'shubh'
  const payload = {
    text,
    target_language_code: SARVAM_CODE[lang],
    model: process.env.SARVAM_TTS_MODEL || 'bulbul:v3',
    speaker,
    pace: voice === 'customer' ? 1.0 : 1.1,
    speech_sample_rate: 22050,
    output_audio_codec: 'mp3',
  }

  let res = await sarvam(key, payload)
  // An unknown speaker name is a 400; the model default voice is better than silence.
  if (res.status === 400) {
    const { speaker: _drop, ...rest } = payload
    res = await sarvam(key, rest)
  }
  if (!res.ok) {
    console.error('sarvam tts', res.status, (await res.text()).slice(0, 300))
    return fail(502, 'Voice service failed')
  }
  const data = (await res.json()) as { audios?: string[] }
  const b64 = data.audios?.[0]
  if (!b64) return fail(502, 'Voice service returned no audio')

  const bytes = Buffer.from(b64, 'base64')
  const isWav = bytes.subarray(0, 4).toString('ascii') === 'RIFF'
  return new Response(bytes, {
    headers: {
      'content-type': isWav ? 'audio/wav' : 'audio/mpeg',
      'cache-control': 'public, max-age=86400, s-maxage=2592000, immutable',
    },
  })
}

function sarvam(key: string, body: object) {
  return fetch(SARVAM_TTS, {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
    headers: { 'content-type': 'application/json', 'api-subscription-key': key },
    body: JSON.stringify(body),
  })
}
