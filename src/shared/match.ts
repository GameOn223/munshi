// Matches spoken names and item words against what the shop already knows.
// Works across Latin, Devanagari and Gujarati by reducing everything to a rough
// Latin sound key, then scoring with edit distance.

const DEV_BASE = 0x0900
const GUJ_BASE = 0x0a80

const VOWELS: Record<number, string> = {
  0x05: 'a', 0x06: 'aa', 0x07: 'i', 0x08: 'ee', 0x09: 'u', 0x0a: 'oo', 0x0b: 'ri',
  0x0d: 'e', 0x0f: 'e', 0x10: 'ai', 0x11: 'o', 0x13: 'o', 0x14: 'au',
}
const MATRAS: Record<number, string> = {
  0x3e: 'aa', 0x3f: 'i', 0x40: 'ee', 0x41: 'u', 0x42: 'oo', 0x43: 'ri',
  0x45: 'e', 0x47: 'e', 0x48: 'ai', 0x49: 'o', 0x4b: 'o', 0x4c: 'au',
}
const CONSONANTS: Record<number, string> = {
  0x15: 'k', 0x16: 'kh', 0x17: 'g', 0x18: 'gh', 0x19: 'n',
  0x1a: 'ch', 0x1b: 'chh', 0x1c: 'j', 0x1d: 'jh', 0x1e: 'n',
  0x1f: 't', 0x20: 'th', 0x21: 'd', 0x22: 'dh', 0x23: 'n',
  0x24: 't', 0x25: 'th', 0x26: 'd', 0x27: 'dh', 0x28: 'n',
  0x2a: 'p', 0x2b: 'ph', 0x2c: 'b', 0x2d: 'bh', 0x2e: 'm',
  0x2f: 'y', 0x30: 'r', 0x32: 'l', 0x33: 'l', 0x35: 'v',
  0x36: 'sh', 0x37: 'sh', 0x38: 's', 0x39: 'h',
}
const VIRAMA = 0x4d
const NUKTA = 0x3c

/**
 * Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada and
 * Malayalam share one layout in Unicode, each in its own 128-character block
 * from U+0900 to U+0D7F, so one table reads them all.
 */
function offsetOf(cp: number): number | null {
  if (cp >= DEV_BASE && cp <= 0x0d7f) return (cp - DEV_BASE) % 0x80
  if (cp >= GUJ_BASE && cp < GUJ_BASE + 0x80) return cp - GUJ_BASE
  return null
}

/** Rough Devanagari/Gujarati to Latin. Good enough for matching, not for display. */
export function toLatin(input: string): string {
  const cps = Array.from(input.normalize('NFC'), (c) => c.codePointAt(0)!)
  let out = ''
  for (let i = 0; i < cps.length; i++) {
    const off = offsetOf(cps[i])
    if (off === null) {
      out += String.fromCodePoint(cps[i])
      continue
    }
    if (off >= 0x66 && off <= 0x6f) {
      out += String(off - 0x66)
    } else if (VOWELS[off]) {
      out += VOWELS[off]
    } else if (CONSONANTS[off]) {
      out += CONSONANTS[off]
      let j = i + 1
      while (j < cps.length && offsetOf(cps[j]) === NUKTA) j++
      const next = j < cps.length ? offsetOf(cps[j]) : null
      if (next !== null && MATRAS[next]) {
        out += MATRAS[next]
        i = j
      } else if (next === VIRAMA) {
        i = j
      } else {
        out += 'a'
        i = j - 1
      }
    } else if (off === 0x02 || off === 0x01) {
      out += 'n'
    } else if (off === 0x03) {
      out += 'h'
    }
  }
  return out
}

// Includes the forms our transliteration produces for जी, भाई, ભાઈ, બેન, બહેન.
const HONORIFIC =
  /a?(ji|jee|bhai|bhaai|bhaee|bhaaee|ben|bena|bahen|bahena|behen|bahan|sahab|saheb|seth|sir|madam)$/

/** Sound key: collapses the spelling variants people and speech engines produce. */
export function soundKey(input: string): string {
  let s = toLatin(input).toLowerCase().replace(/[^a-z]/g, '')
  if (s.length > 5) s = s.replace(HONORIFIC, '')
  s = s
    .replace(/chh/g, 'c')
    .replace(/ch/g, 'c')
    .replace(/sh/g, 's')
    .replace(/ph/g, 'f')
    .replace(/([kgtdbj])h/g, '$1')
    .replace(/ck/g, 'k')
    .replace(/q/g, 'k')
    .replace(/z/g, 'j')
    .replace(/w/g, 'v')
    .replace(/x/g, 'ks')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/ai|ay/g, 'e')
    .replace(/au|ou/g, 'o')
    .replace(/(.)\1+/g, '$1')
  if (s.length > 3) s = s.replace(/a$/, '')
  return s
}

export function similarity(a: string, b: string): number {
  if (!a || !b) return 0
  if (a === b) return 1
  const d = levenshtein(a, b)
  return 1 - d / Math.max(a.length, b.length)
}

function levenshtein(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]
    prev[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1))
      diag = tmp
    }
  }
  return prev[b.length]
}

export interface Named {
  id: string
  name: string
  aliases: string[]
  native: Partial<Record<string, string>>
}

export interface Scored<T> {
  entity: T
  score: number
}

export function rank<T extends Named>(query: string, list: T[]): Scored<T>[] {
  const qKey = soundKey(query)
  const qRaw = toLatin(query).toLowerCase().trim()
  if (!qKey) return []
  return list
    .map((entity) => {
      const forms = [entity.name, ...entity.aliases, ...Object.values(entity.native)].filter(
        (f): f is string => Boolean(f),
      )
      let score = 0
      for (const f of forms) {
        const raw = toLatin(f).toLowerCase()
        if (raw === qRaw) return { entity, score: 1 }
        score = Math.max(score, similarity(qKey, soundKey(f)))
      }
      return { entity, score }
    })
    .sort((a, b) => b.score - a.score)
}

export type Resolution<T> =
  | { kind: 'match'; entity: T }
  | { kind: 'ambiguous'; options: T[] }
  | { kind: 'none' }

/**
 * Decide whether a spoken name clearly means one known entity.
 * `hinted` are names the language model said it was torn between.
 */
export function resolve<T extends Named>(query: string, list: T[], hinted: string[] = []): Resolution<T> {
  const ranked = rank(query, list)
  const [first, second] = ranked
  if (hinted.length >= 2) {
    const opts = hinted
      .map((h) => rank(h, list)[0])
      .filter((r): r is Scored<T> => Boolean(r) && r.score >= 0.85)
      .map((r) => r.entity)
    const unique = [...new Map(opts.map((o) => [o.id, o])).values()]
    if (unique.length >= 2 && !(first && first.score === 1)) {
      return { kind: 'ambiguous', options: unique.slice(0, 2) }
    }
  }
  if (!first || first.score < 0.55) return { kind: 'none' }
  const gap = first.score - (second?.score ?? 0)
  if (first.score === 1 && gap > 0) return { kind: 'match', entity: first.entity }
  if (first.score >= 0.72 && gap >= 0.15) return { kind: 'match', entity: first.entity }
  if (second && second.score >= 0.55 && gap < 0.15) {
    return { kind: 'ambiguous', options: [first.entity, second.entity] }
  }
  return { kind: 'ambiguous', options: [first.entity] }
}
