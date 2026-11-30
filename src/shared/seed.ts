import type { Customer, Entry, Item, Shop } from './model.js'

const customers: Customer[] = [
  { id: 'c_ramesh', name: 'Ramesh', native: { hi: 'रमेश', gu: 'રમેશ' }, gender: 'm', aliases: ['ramesh', 'rameshbhai'], balance: 400 },
  { id: 'c_rakesh', name: 'Rakesh', native: { hi: 'राकेश', gu: 'રાકેશ' }, gender: 'm', aliases: ['rakesh'], balance: 1200 },
  { id: 'c_sunita', name: 'Sunita', native: { hi: 'सुनीता', gu: 'સુનીતા' }, gender: 'f', aliases: ['sunita', 'sunitaben'], balance: 250 },
  { id: 'c_imran', name: 'Imran', native: { hi: 'इमरान', gu: 'ઈમરાન' }, gender: 'm', aliases: ['imran'], balance: 0 },
  { id: 'c_priya', name: 'Priya', native: { hi: 'प्रिया', gu: 'પ્રિયા' }, gender: 'f', aliases: ['priya'], balance: 650 },
  { id: 'c_mahesh', name: 'Mahesh', native: { hi: 'महेश', gu: 'મહેશ' }, gender: 'm', aliases: ['mahesh', 'maheshbhai'], balance: 2100 },
]

const items: Item[] = [
  { id: 'i_chawal', name: 'Chawal', native: { en: 'Rice', hi: 'चावल', gu: 'ચોખા' }, aliases: ['chawal', 'chaaval', 'chaval', 'rice', 'चावल', 'ચોખા', 'chokha'], unit: 'kg', stock: 3, lowAt: 5, price: 60, icon: '🍚' },
  { id: 'i_atta', name: 'Atta', native: { en: 'Flour', hi: 'आटा', gu: 'લોટ' }, aliases: ['atta', 'aata', 'flour', 'आटा', 'લોટ', 'lot'], unit: 'kg', stock: 25, lowAt: 5, price: 45, icon: '🌾' },
  { id: 'i_cheeni', name: 'Cheeni', native: { en: 'Sugar', hi: 'चीनी', gu: 'ખાંડ' }, aliases: ['cheeni', 'chini', 'sugar', 'shakkar', 'चीनी', 'शक्कर', 'ખાંડ', 'khand'], unit: 'kg', stock: 12, lowAt: 4, price: 45, icon: '🧂' },
  { id: 'i_dal', name: 'Dal', native: { en: 'Dal', hi: 'दाल', gu: 'દાળ' }, aliases: ['dal', 'daal', 'lentils', 'दाल', 'દાળ'], unit: 'kg', stock: 9, lowAt: 3, price: 120, icon: '🥣' },
  { id: 'i_tel', name: 'Tel', native: { en: 'Oil', hi: 'तेल', gu: 'તેલ' }, aliases: ['tel', 'oil', 'tael', 'तेल', 'તેલ'], unit: 'litre', stock: 2, lowAt: 3, price: 150, icon: '🫗' },
  { id: 'i_doodh', name: 'Doodh', native: { en: 'Milk', hi: 'दूध', gu: 'દૂધ' }, aliases: ['doodh', 'dudh', 'milk', 'दूध', 'દૂધ'], unit: 'litre', stock: 20, lowAt: 6, price: 60, icon: '🥛' },
  { id: 'i_sabun', name: 'Sabun', native: { en: 'Soap', hi: 'साबुन', gu: 'સાબુ' }, aliases: ['sabun', 'saabun', 'soap', 'साबुन', 'સાબુ', 'sabu'], unit: 'piece', stock: 30, lowAt: 8, price: 35, icon: '🧼' },
  { id: 'i_biscuit', name: 'Biscuit', native: { en: 'Biscuits', hi: 'बिस्किट', gu: 'બિસ્કિટ' }, aliases: ['biscuit', 'biskut', 'biskit', 'बिस्किट', 'બિસ્કિટ'], unit: 'packet', stock: 40, lowAt: 10, price: 10, icon: '🍪' },
  { id: 'i_chai', name: 'Chai Patti', native: { en: 'Tea', hi: 'चाय पत्ती', gu: 'ચા' }, aliases: ['chai', 'chai patti', 'chaipatti', 'tea', 'चाय', 'चायपत्ती', 'ચા', 'cha'], unit: 'packet', stock: 15, lowAt: 5, price: 140, icon: '🍵' },
  { id: 'i_ande', name: 'Ande', native: { en: 'Eggs', hi: 'अंडे', gu: 'ઈંડા' }, aliases: ['ande', 'anda', 'egg', 'eggs', 'अंडे', 'अंडा', 'ઈંડા', 'inda'], unit: 'dozen', stock: 8, lowAt: 3, price: 84, icon: '🥚' },
]

/** A shop with a little history so the first "aaj ka hisaab" isn't empty. */
export function seedShop(now = Date.now()): Shop {
  const today = startOfDay(now)
  const hour = 3_600_000
  const at = (h: number) => Math.min(now - 60_000, today + h * hour)
  const ago = (days: number, h: number) => today - days * 86_400_000 + h * hour
  const entries: Entry[] = [...history(ago)]
  entries.push(
    { id: 'seed_1', kind: 'sale', at: at(8.5), amount: 120, itemId: 'i_doodh', qty: 2, before: { stock: 22 }, delta: { stock: -2 } },
    { id: 'seed_2', kind: 'sale', at: at(9.2), amount: 90, itemId: 'i_cheeni', qty: 2, before: { stock: 14 }, delta: { stock: -2 } },
    { id: 'seed_3', kind: 'payment', at: at(10), amount: 200, customerId: 'c_sunita', before: { balance: 450 }, delta: { balance: -200 } },
    { id: 'seed_4', kind: 'sale', at: at(10.5), amount: 350, note: 'counter', before: {}, delta: {} },
    { id: 'seed_5', kind: 'expense', at: at(11), amount: 150, note: 'chai, delivery', before: {}, delta: {} },
  )
  return {
    version: 1,
    name: 'Sharma Store',
    // One promise overdue and one coming up, so the dashboard shows both cases.
    customers: structuredClone(customers).map((c) =>
      c.id === 'c_mahesh'
        ? { ...c, promise: { due: today - 86_400_000, at: today - 3 * 86_400_000 } }
        : c.id === 'c_rakesh'
          ? { ...c, promise: { due: today + 2 * 86_400_000, at: today - 86_400_000 } }
          : c,
    ),
    items: structuredClone(items),
    entries,
  }
}

/** A brand-new shop for a fresh account: nothing recorded yet. */
export function emptyShop(name: string): Shop {
  return { version: 1, name: name.trim().slice(0, 40) || 'Meri Dukaan', customers: [], items: [], entries: [] }
}

/** The previous six days, so the dashboard has a week to show. Balances above already include these. */
function history(ago: (days: number, hour: number) => number): Entry[] {
  const sales: [number, number[]][] = [
    [6, [640, 820, 380]],
    [5, [910, 760, 540]],
    [4, [480, 650, 400]],
    [3, [1120, 700, 660]],
    [2, [830, 590, 540]],
    [1, [960, 720, 440]],
  ]
  const out: Entry[] = []
  for (const [day, amounts] of sales) {
    amounts.forEach((amount, k) => {
      out.push({ id: `seed_d${day}_s${k}`, kind: 'sale', at: ago(day, 9 + k * 3.5), amount, note: 'counter', before: {}, delta: {} })
    })
  }
  const credit = (id: string, day: number, customerId: string, amount: number): Entry => ({
    id, kind: 'credit', at: ago(day, 12), amount, customerId, before: {}, delta: { balance: amount },
  })
  const payment = (id: string, day: number, customerId: string, amount: number): Entry => ({
    id, kind: 'payment', at: ago(day, 17), amount, customerId, before: {}, delta: { balance: -amount },
  })
  const expense = (id: string, day: number, amount: number, note: string): Entry => ({
    id, kind: 'expense', at: ago(day, 19), amount, note, before: {}, delta: {},
  })
  out.push(
    credit('seed_c1', 5, 'c_mahesh', 900),
    expense('seed_x1', 5, 1200, 'dukaan bhada'),
    payment('seed_p1', 4, 'c_rakesh', 500),
    credit('seed_c2', 3, 'c_rakesh', 600),
    expense('seed_x2', 3, 450, 'bijli bill'),
    credit('seed_c3', 2, 'c_priya', 350),
    credit('seed_c4', 1, 'c_ramesh', 400),
    payment('seed_p2', 1, 'c_mahesh', 300),
    expense('seed_x3', 1, 200, 'transport'),
  )
  return out.sort((a, b) => a.at - b.at)
}

export function startOfDay(t: number) {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}
