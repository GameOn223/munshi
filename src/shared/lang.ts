/** The languages Munshi speaks: English plus every Indian language Sarvam's voices cover. */
export const LANGS = ['en', 'hi', 'gu', 'mr', 'bn', 'ta', 'te', 'kn', 'ml', 'pa', 'or'] as const
export type Lang = (typeof LANGS)[number]

export const BCP47: Record<Lang, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  gu: 'gu-IN',
  mr: 'mr-IN',
  bn: 'bn-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  kn: 'kn-IN',
  ml: 'ml-IN',
  pa: 'pa-IN',
  or: 'or-IN',
}

/** Sarvam uses its own code for Odia. */
export const SARVAM_CODE: Record<Lang, string> = { ...BCP47, or: 'od-IN' }

export const LANG_NAME: Record<Lang, string> = {
  en: 'English',
  hi: 'Hindi (Devanagari script, Hinglish words are fine)',
  gu: 'Gujarati (Gujarati script)',
  mr: 'Marathi (Devanagari script)',
  bn: 'Bengali (Bengali script)',
  ta: 'Tamil (Tamil script)',
  te: 'Telugu (Telugu script)',
  kn: 'Kannada (Kannada script)',
  ml: 'Malayalam (Malayalam script)',
  pa: 'Punjabi (Gurmukhi script)',
  or: 'Odia (Odia script)',
}

/** How each language says "rupees" in a sentence. */
export const RUPEES_WORD: Record<Lang, string> = {
  en: 'rupees',
  hi: 'रुपये',
  gu: 'રૂપિયા',
  mr: 'रुपये',
  bn: 'টাকা',
  ta: 'ரூபாய்',
  te: 'రూపాయలు',
  kn: 'ರೂಪಾಯಿ',
  ml: 'രൂപ',
  pa: 'ਰੁਪਏ',
  or: 'ଟଙ୍କା',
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
