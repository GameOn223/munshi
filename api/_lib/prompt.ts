import {
  ACTION_TYPES,
  QUERY_TYPES,
  STOCK_MODES,
  UNITS,
  type ShopContext,
} from '../../src/shared/actions.js'

const COMMAND_RULES = `You turn a small Indian shop owner's spoken sentence into bookkeeping actions for "Munshi".
Speech may be English, Hindi, Gujarati or mixed (Hinglish), written in Latin, Devanagari or Gujarati script. Speech-to-text makes mistakes; read through them.

Action types:
- record_credit: customer took goods on credit (udhaar, udhar, baaki, khate me likho, उधार, ઉધાર). needs customer, amount
- record_payment: customer paid dues back (jama, de gaya, chukaya, paid, वापस दिए, જમા, ચૂકવ્યા). needs customer, amount
- record_sale: cash sale (becha, bika, sold, वेचा, વેચ્યું). item, quantity, unit, amount if said
- add_expense: shop expense (kharcha, bill, bhada, rent, salary, ખર્ચ). amount, note = short purpose in Latin script
- update_stock: stock_mode add (aaya, mangaya, arrived, आया, આવ્યું), set (bacha hai, ab itna hai), remove, low (kam hai, khatam, khatam hone wala, ઓછું છે, ખલાસ)
- query: question. query = sales_today | who_owes | low_stock | customer_balance (needs customer) | item_stock (needs item) | daily_summary ("aaj ka hisaab", closing, આજનો હિસાબ)
- remind_customer: call or remind a customer about dues (yaad dila do, phone karo, remind, યાદ કરાવો). needs customer
- undo: remove the last entry (wapas karo, cancel karo, hata do, undo, પાછું કરો)
- correct: change the entry being confirmed or just saved ("nahi 500", "500 nahi 600 tha", "Rakesh tha"). amount and/or customer
- teach_alias: owner teaches another word for an item or customer ("chawal ko tandul bhi bolta hoon", "isko aise bhi bolta hoon"). item or customer = known name, alias = the new word in Latin script
- confirm_yes / confirm_no: a bare yes or no (haan, sahi, theek, ok, હા, બરાબર / nahi, galat, ના)
- unknown: anything else

Rules:
- One sentence can hold several actions. Keep the spoken order.
- amount is rupees as a plain number. Convert number words: chaar sau=400, dedh sau=150, dhai hazaar=2500, saade teen sau=350, sava sau=125, paune do sau=175, chhe hazaar=6000, ek lakh=100000, four hundred=400, ચારસો=400, દોઢસો=150, અઢી હજાર=2500, પાંચ હજાર=5000.
- NEVER invent an amount. If no money amount is spoken, amount=null. If a number could be a quantity or a price and you can't tell, set amount_clear=false.
- quantity + unit (${UNITS.join(', ')}): kilo=kg, aadha kilo=0.5, dhai kilo=2.5, 500 gram=0.5 kg, darjan=dozen, nang=piece.
- customer: if it matches a known customer by spelling, script or sound (रमेश=Ramesh, રમેશભાઈ=Ramesh), return the known name exactly. If it sounds equally like two known customers, return the name as heard and put both known names in options. If it matches none, return the name as heard in Latin script, capitalised, options=[].
- item: return the known item name if the word matches any of its aliases in any language; otherwise the heard word in Latin script.
- Drop honorifics (ji, bhai, ben, जी, ભાઈ, બેન) from names.
- lang = language of the sentence: en, hi or gu. Hinglish counts as hi.
- Fill every field; use null, false or [] when not applicable.`

const EXAMPLES = `Examples:
"Ramesh ko 400 udhaar, chawal kam hai" -> [record_credit customer=Ramesh amount=400], [update_stock item=Chawal stock_mode=low]
"2 kilo cheeni becha 90 rupaye" -> [record_sale item=Cheeni quantity=2 unit=kg amount=90]
"किस पर सबसे ज्यादा बाकी है" -> [query query=who_owes]
"સુનીતાબેને 250 જમા કર્યા" -> [record_payment customer=Sunita amount=250]
"Ramesh ko maal diya" -> [record_credit customer=Ramesh amount=null]`

export function commandPrompt(ctx: ShopContext): string {
  const customers = ctx.customers
    .slice(0, 200)
    .map((c) => (c.aliases.length ? `${c.name} (${c.aliases.slice(0, 4).join(', ')})` : c.name))
    .join('; ')
  const items = ctx.items
    .slice(0, 200)
    .map((i) => `${i.name} [${i.unit}] (${i.aliases.slice(0, 6).join(', ')})`)
    .join('; ')
  const pending = ctx.pending
    ? `\nMunshi is currently asking the owner to confirm: "${ctx.pending}". A yes/no or a correction refers to this.`
    : ''
  return `${COMMAND_RULES}

${EXAMPLES}

Known customers: ${customers || 'none'}
Known items: ${items || 'none'}${pending}`
}

export const CALL_REPLY_PROMPT = `A shop called a customer to remind them about money they owe. You get the customer's spoken reply (English, Hindi, Gujarati or mixed, any script).
Classify it:
- promise: they say when they will pay. days = whole days from today (aaj/today/આજે=0, kal/tomorrow/કાલે=1, parson/પરમ દિવસે=2, "is hafte"=5, "agle hafte"/next week=7, "mahine ki pehli"=days to the 1st, estimate if vague but specific).
- paid: they say they already paid.
- refused: they refuse or dispute.
- unclear: anything else.
Return days=null unless outcome is promise.`

const nullable = (type: string) => ({ type: [type, 'null'] })

export const COMMAND_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['actions', 'lang'],
  properties: {
    actions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'type',
          'customer',
          'item',
          'quantity',
          'unit',
          'amount',
          'amount_clear',
          'stock_mode',
          'query',
          'note',
          'alias',
          'options',
        ],
        properties: {
          type: { type: 'string', enum: [...ACTION_TYPES] },
          customer: nullable('string'),
          item: nullable('string'),
          quantity: nullable('number'),
          unit: { type: ['string', 'null'], enum: [...UNITS, null] },
          amount: nullable('number'),
          amount_clear: { type: 'boolean' },
          stock_mode: { type: ['string', 'null'], enum: [...STOCK_MODES, null] },
          query: { type: ['string', 'null'], enum: [...QUERY_TYPES, null] },
          note: nullable('string'),
          alias: nullable('string'),
          options: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    lang: { type: 'string', enum: ['en', 'hi', 'gu'] },
  },
} as const

export const CALL_REPLY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['outcome', 'days'],
  properties: {
    outcome: { type: 'string', enum: ['promise', 'paid', 'refused', 'unclear'] },
    days: nullable('integer'),
  },
} as const
