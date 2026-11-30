import { describe, expect, it } from 'vitest'
import { apply, lowStock, summary, undoLast, whoOwes } from '../src/shared/ledger'
import { seedShop } from '../src/shared/seed'

const NOW = new Date('2026-11-30T15:00:00').getTime()

describe('ledger', () => {
  it('adds credit to a customer and undoes it exactly', () => {
    const shop = seedShop(NOW)
    const { shop: after } = apply(shop, { kind: 'credit', customerId: 'c_ramesh', amount: 400 }, NOW)
    expect(after.customers.find((c) => c.id === 'c_ramesh')!.balance).toBe(800)
    const undone = undoLast(after)!
    expect(undone.shop.customers.find((c) => c.id === 'c_ramesh')!.balance).toBe(400)
    expect(undone.shop.entries.length).toBe(shop.entries.length)
  })

  it('creates a new customer on first credit', () => {
    const { shop } = apply(seedShop(NOW), { kind: 'credit', newCustomer: 'rajesh', amount: 300 }, NOW)
    const c = shop.customers.find((x) => x.name === 'Rajesh')!
    expect(c.balance).toBe(300)
  })

  it('takes stock on a sale and restores it on undo', () => {
    const shop = seedShop(NOW)
    const { shop: after } = apply(shop, { kind: 'sale', itemId: 'i_atta', qty: 2, amount: 90 }, NOW)
    expect(after.items.find((i) => i.id === 'i_atta')!.stock).toBe(23)
    expect(undoLast(after)!.shop.items.find((i) => i.id === 'i_atta')!.stock).toBe(25)
  })

  it('flags low stock and clears the flag on restock', () => {
    let shop = seedShop(NOW)
    shop = apply(shop, { kind: 'stock', itemId: 'i_atta', mode: 'low' }, NOW).shop
    expect(lowStock(shop).map((i) => i.id)).toContain('i_atta')
    shop = apply(shop, { kind: 'stock', itemId: 'i_chawal', mode: 'add', qty: 10 }, NOW).shop
    expect(shop.items.find((i) => i.id === 'i_chawal')!.stock).toBe(13)
    expect(lowStock(shop).map((i) => i.id)).not.toContain('i_chawal')
  })

  it('never undoes the seeded history', () => {
    expect(undoLast(seedShop(NOW))).toBeNull()
  })

  it('summarises today', () => {
    let shop = seedShop(NOW)
    shop = apply(shop, { kind: 'credit', customerId: 'c_ramesh', amount: 400 }, NOW).shop
    shop = apply(shop, { kind: 'payment', customerId: 'c_priya', amount: 150 }, NOW).shop
    const s = summary(shop, NOW)
    expect(s.sales).toBe(560)
    expect(s.creditGiven).toBe(400)
    expect(s.collected).toBe(350)
    expect(s.expenses).toBe(150)
    expect(s.low.map((i) => i.id)).toEqual(['i_chawal', 'i_tel'])
  })

  it('lists who owes, largest first', () => {
    expect(whoOwes(seedShop(NOW)).map((c) => c.name)).toEqual([
      'Mahesh',
      'Rakesh',
      'Priya',
      'Ramesh',
      'Sunita',
    ])
  })
})
