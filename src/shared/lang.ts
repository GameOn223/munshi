export const LANGS = ['en', 'hi', 'gu'] as const
export type Lang = (typeof LANGS)[number]

export const BCP47: Record<Lang, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  gu: 'gu-IN',
}

export const LANG_NAME: Record<Lang, string> = {
  en: 'English',
  hi: 'Hindi (Devanagari script, Hinglish words are fine)',
  gu: 'Gujarati (Gujarati script)',
}

export function isLang(v: unknown): v is Lang {
  return typeof v === 'string' && (LANGS as readonly string[]).includes(v)
}

export const STOCK_MODES = ['add', 'set', 'remove', 'low'] as const
export type StockMode = (typeof STOCK_MODES)[number]

export const UNITS = ['kg', 'packet', 'litre', 'dozen', 'piece'] as const
export type Unit = (typeof UNITS)[number]

export const CALL_OUTCOMES = ['promise', 'paid', 'refused', 'unclear'] as const
export type CallOutcome = (typeof CALL_OUTCOMES)[number]
