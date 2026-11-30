import { json } from './_lib/http.js'

// Also used by the app on load to warm the function before the first command.
export function GET() {
  return json({
    ok: true,
    llm: Boolean(process.env.GROQ_API_KEY || process.env.GEMINI_API_KEY),
    tts: Boolean(process.env.SARVAM_API_KEY),
    stt: Boolean(process.env.GROQ_API_KEY || process.env.SARVAM_API_KEY),
  })
}
