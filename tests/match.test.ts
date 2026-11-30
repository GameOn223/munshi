import { describe, expect, it } from 'vitest'
import { rank, resolve, soundKey, toLatin } from '../src/shared/match'
import { seedShop } from '../src/shared/seed'

const { customers, items } = seedShop()

describe('toLatin', () => {
  it('reads Devanagari and Gujarati names', () => {
    expect(soundKey(toLatin('रमेश'))).toBe(soundKey('Ramesh'))
    expect(soundKey(toLatin('રમેશ'))).toBe(soundKey('Ramesh'))
    expect(toLatin('४००')).toBe('400')
    expect(toLatin('૨૫૦')).toBe('250')
  })
})

describe('other Indian scripts', () => {
  it('matches Ramesh written in Bengali, Tamil, Telugu, Kannada, Malayalam, Gurmukhi and Odia', () => {
    for (const q of ['রমেশ', 'ரமேஷ்', 'రమేష్', 'ರಮೇಶ್', 'രമേശ്', 'ਰਮੇਸ਼', 'ରମେଶ']) {
      const r = resolve(q, customers)
      expect(r.kind, q).toBe('match')
      if (r.kind === 'match') expect(r.entity.name, q).toBe('Ramesh')
    }
  })
})

describe('soundKey', () => {
  it('folds common spelling variants together', () => {
    expect(soundKey('chaaval')).toBe(soundKey('chawal'))
    expect(soundKey('Suneeta')).toBe(soundKey('Sunita'))
    expect(soundKey('Rameshbhai')).toBe(soundKey('Ramesh'))
    expect(soundKey('Sunitaben')).toBe(soundKey('Sunita'))
  })
})

describe('resolve customers', () => {
  it('matches exact and script variants', () => {
    for (const q of ['Ramesh', 'रमेश', 'રમેશભાઈ', 'ramesh ji'.replace(' ', '')]) {
      const r = resolve(q, customers)
      expect(r.kind, q).toBe('match')
      if (r.kind === 'match') expect(r.entity.name).toBe('Ramesh')
    }
  })

  it('asks when a name sits between two customers', () => {
    const r = resolve('Rajesh', customers)
    expect(r.kind).toBe('ambiguous')
    if (r.kind === 'ambiguous') {
      expect(r.options.map((o) => o.name).sort()).toEqual(['Rakesh', 'Ramesh'])
    }
  })

  it('trusts the model when it reports two candidates', () => {
    const r = resolve('Ramkesh', customers, ['Ramesh', 'Rakesh'])
    expect(r.kind).toBe('ambiguous')
  })

  it('reports unknown names as none', () => {
    expect(resolve('Gurpreet', customers).kind).toBe('none')
  })
})

describe('resolve items', () => {
  it('matches aliases in any language', () => {
    for (const q of ['rice', 'चावल', 'ચોખા', 'chaaval', 'Chawal']) {
      const r = resolve(q, items)
      expect(r.kind, q).toBe('match')
      if (r.kind === 'match') expect(r.entity.id).toBe('i_chawal')
    }
  })

  it('ranks sugar words to cheeni', () => {
    expect(rank('shakkar', items)[0].entity.id).toBe('i_cheeni')
    expect(rank('ખાંડ', items)[0].entity.id).toBe('i_cheeni')
  })
})
