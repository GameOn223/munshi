import { describe, expect, it } from 'vitest'
import { apply, dailySeries, deleteEntry, editEntry, entryToOp, lowStock, summary, undoLast, whoOwes } from '../src/shared/ledger'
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

  it('deletes an older entry and reverses only its effect', () => {
    let shop = seedShop(NOW)
    const first = apply(shop, { kind: 'credit', customerId: 'c_ramesh', amount: 400 }, NOW)
    shop = apply(first.shop, { kind: 'credit', customerId: 'c_ramesh', amount: 100 }, NOW).shop
    shop = apply(shop, { kind: 'sale', itemId: 'i_atta', qty: 3, amount: 135 }, NOW).shop
    const after = deleteEntry(shop, first.entry.id)!.shop
    expect(after.customers.find((c) => c.id === 'c_ramesh')!.balance).toBe(500)
    expect(after.items.find((i) => i.id === 'i_atta')!.stock).toBe(22)
    expect(after.entries.find((e) => e.id === first.entry.id)).toBeUndefined()
  })

  it('deletes seeded history too, with the right reversal', () => {
    const shop = seedShop(NOW)
    const after = deleteEntry(shop, 'seed_3')!.shop
    expect(after.customers.find((c) => c.id === 'c_sunita')!.balance).toBe(450)
  })

  it('edits an entry in place: new customer, new amount, same id and time', () => {
    let shop = seedShop(NOW)
    const made = apply(shop, { kind: 'credit', customerId: 'c_ramesh', amount: 400 }, NOW - 5000)
    shop = apply(made.shop, { kind: 'payment', customerId: 'c_priya', amount: 50 }, NOW).shop
    const { shop: edited, entry } = editEntry(shop, made.entry.id, {
      kind: 'credit',
      customerId: 'c_rakesh',
      amount: 450,
    })
    expect(entry.id).toBe(made.entry.id)
    expect(entry.at).toBe(NOW - 5000)
    expect(edited.customers.find((c) => c.id === 'c_ramesh')!.balance).toBe(400)
    expect(edited.customers.find((c) => c.id === 'c_rakesh')!.balance).toBe(1650)
    const idx = edited.entries.findIndex((e) => e.id === made.entry.id)
    expect(edited.entries[idx + 1].kind).toBe('payment')
  })

  it('round-trips an entry through the edit form shape', () => {
    let shop = seedShop(NOW)
    const r = apply(shop, { kind: 'stock', itemId: 'i_dal', mode: 'add', qty: 5 }, NOW)
    expect(entryToOp(r.entry)).toEqual({ kind: 'stock', itemId: 'i_dal', mode: 'add', qty: 5 })
    shop = editEntry(r.shop, r.entry.id, { kind: 'stock', itemId: 'i_dal', mode: 'add', qty: 2 }).shop
    expect(shop.items.find((i) => i.id === 'i_dal')!.stock).toBe(11)
  })

  it('builds a 7-day series with today last', () => {
    const series = dailySeries(seedShop(NOW), 7, NOW)
    expect(series).toHaveLength(7)
    expect(series[6].sales).toBe(560)
    expect(series[0].sales).toBe(1840)
    expect(series.every((p, i) => i === 0 || p.day > series[i - 1].day)).toBe(true)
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
