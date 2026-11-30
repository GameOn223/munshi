// Screen labels and the few lines Munshi must say without the agent
// (no network, no mic, nothing heard). Everything else is written by the agent.

import type { Lang, Unit } from '../shared/lang'
import type { Customer, Item } from '../shared/model'

export const LANG_LABEL: Record<Lang, string> = { en: 'English', hi: 'हिंदी', gu: 'ગુજરાતી' }

const num = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })
export const fmt = (n: number) => num.format(n)
export const rs = (n: number) => `₹${fmt(n)}`

const UNIT: Record<Lang, Record<Unit, string>> = {
  en: { kg: 'kg', packet: 'pkt', litre: 'L', dozen: 'dozen', piece: 'pcs' },
  hi: { kg: 'किलो', packet: 'पैकेट', litre: 'लीटर', dozen: 'दर्जन', piece: 'पीस' },
  gu: { kg: 'કિલો', packet: 'પેકેટ', litre: 'લીટર', dozen: 'ડઝન', piece: 'નંગ' },
}
export const unitLabel = (lang: Lang, unit: Unit) => UNIT[lang][unit]
export const itemName = (item: Item, lang: Lang) => item.native[lang] || item.name
export const customerName = (c: Customer, lang: Lang) => c.native[lang] || c.name

const SHOP_NATIVE: Record<string, Partial<Record<Lang, string>>> = {
  'Sharma Store': { hi: 'शर्मा स्टोर', gu: 'શર્મા સ્ટોર' },
}
export const shopNameFor = (name: string, lang: Lang) => SHOP_NATIVE[name]?.[lang] || name

export const GREETING = 'नमस्ते! मैं मुंशी हूँ, आपका हिसाब रखूँगा। अपनी भाषा चुनिए: हिंदी, गुजराती या इंग्लिश।'

export const fixed = {
  ready: { en: 'Great. Tap the mic and speak.', hi: 'बढ़िया। माइक दबाइए और बोलिए।', gu: 'સરસ. માઈક દબાવો અને બોલો.' },
  notHeard: {
    en: "I couldn't hear clearly. Please say it again.",
    hi: 'आवाज़ साफ़ नहीं आई, दोबारा बोलिए।',
    gu: 'અવાજ સ્પષ્ટ ન આવ્યો, ફરી બોલો.',
  },
  offerTyping: {
    en: "I can't catch your voice. You can type below instead.",
    hi: 'आवाज़ नहीं पकड़ पा रहा। नीचे लिखकर भी बता सकते हैं।',
    gu: 'અવાજ પકડાતો નથી. નીચે લખીને પણ કહી શકો.',
  },
  offline: {
    en: 'No internet right now. Please try again shortly.',
    hi: 'इंटरनेट नहीं मिल रहा। थोड़ी देर में फिर बोलिए।',
    gu: 'ઇન્ટરનેટ મળતું નથી. થોડી વારમાં ફરી બોલો.',
  },
  busy: {
    en: 'Too many requests. Please wait a moment.',
    hi: 'अभी बहुत भीड़ है, एक पल रुकिए।',
    gu: 'અત્યારે બહુ ભીડ છે, એક પળ રાહ જુઓ.',
  },
  serverDown: {
    en: 'Something went wrong on my side. Please say it again.',
    hi: 'मेरी तरफ़ कुछ गड़बड़ हुई। दोबारा बोलिए।',
    gu: 'મારી બાજુ કંઈક ગડબડ થઈ. ફરી બોલો.',
  },
  micDenied: {
    en: 'No microphone access. Please type instead.',
    hi: 'माइक की इजाज़त नहीं मिली। लिखकर बताइए।',
    gu: 'માઈકની પરવાનગી નથી. લખીને કહો.',
  },
  /** Test reply played as the customer on the demo call. */
  customerReply: { en: "Yes, I'll pay tomorrow.", hi: 'हाँ भाई, कल दे दूँगा।', gu: 'હા ભાઈ, કાલે આપી દઈશ.' },
} satisfies Record<string, Record<Lang, string>>

/** What tapping a button "says" to the agent. */
export const spoken = {
  yes: { en: 'yes', hi: 'हाँ', gu: 'હા' },
  no: { en: 'no', hi: 'नहीं', gu: 'ના' },
  today: { en: "today's summary", hi: 'आज का हिसाब', gu: 'આજનો હિસાબ' },
  whoOwes: { en: 'who owes money?', hi: 'किस पर कितना बाकी है?', gu: 'કોની પાસે કેટલું બાકી છે?' },
  low: { en: 'what is running low?', hi: 'कौन सा सामान कम है?', gu: 'કયો માલ ઓછો છે?' },
  undo: { en: 'undo', hi: 'वापस करो', gu: 'પાછું કરો' },
  remind: {
    en: (n: string) => `remind ${n}`,
    hi: (n: string) => `${n} को याद दिला दो`,
    gu: (n: string) => `${n}ને યાદ કરાવો`,
  },
} as const

export const ui = {
  en: {
    speak: 'Tap and speak', listening: 'Listening…', thinking: 'Thinking…', heard: 'Heard',
    yes: 'Yes', no: 'No', sure: 'Big amount', today: 'Today', whoOwes: 'Who owes', low: 'Low stock',
    undo: 'Undo', type: 'Type', send: 'Send', typeHint: 'e.g. 400 credit to Ramesh',
    ledger: 'Ledger', customers: 'Customers', stock: 'Stock', entries: 'Entries',
    sales: 'Sales', credit: 'Credit given', collected: 'Collected', expenses: 'Expenses',
    due: 'Due', newCustomer: 'New customer', calling: 'Calling…', onCall: 'On call',
    playReply: 'Play customer reply', customerSpeaks: 'Customer speaks', endCall: 'End',
    promised: 'Promised', tryThese: 'Try saying', reminders: 'Reminders', start: 'Start',
    chooseLang: 'Choose language', reset: 'Reset demo', close: 'Close', help: 'Help',
    expense: 'Expense', sale: 'Sale', payment: 'Payment', credit1: 'Credit', stockUp: 'Stock',
    none: 'Nothing yet', allStocked: 'All stocked', simulated: 'Demo call', saved: 'Saved',
    undone: 'Removed', total: 'Total due', remind: 'Remind', amountQ: 'How much?', left: 'left',
    home: 'Speak', dashboard: 'Dashboard', net: 'Net today', outstanding: 'Total udhaar due',
    customersN: '{n} customers owe', last7: 'Sales, last 7 days', promises: 'Promised payments',
    overdue: 'Overdue', dueOn: 'Due', noPromises: 'No promises yet', recent: 'Recent entries',
    seeAll: 'See all', addEntry: 'New entry', editEntry: 'Edit entry', save: 'Save', del: 'Delete',
    confirmDelete: 'Tap again to delete', confirmBig: 'Big amount. Tap again to save', customer: 'Customer',
    item: 'Item', qty: 'Quantity', amount: 'Amount', note: 'Note', newName: 'New customer name',
    newOption: '+ New customer', noItem: 'No item', stockAdd: 'Arrived', stockRemove: 'Taken out',
    stockSet: 'Count now', all: 'All', yesterday: 'Yesterday', todayWord: 'Today', deleted: 'Deleted',
    fillAmount: 'Enter the amount', pickCustomer: 'Choose a customer', pickItem: 'Choose an item',
    fillQty: 'Enter the quantity', useSuggestion: 'Use', chartLabel: 'Sales per day', days: 'days',
    period: 'Last {n} days',
  },
  hi: {
    speak: 'दबाइए और बोलिए', listening: 'सुन रहा हूँ…', thinking: 'समझ रहा हूँ…', heard: 'सुना',
    yes: 'हाँ, सही', no: 'नहीं', sure: 'बड़ी रकम', today: 'आज का हिसाब', whoOwes: 'किस पर बाकी', low: 'कम स्टॉक',
    undo: 'वापस करो', type: 'लिखें', send: 'भेजें', typeHint: 'जैसे: रमेश को 400 उधार',
    ledger: 'खाता', customers: 'ग्राहक', stock: 'स्टॉक', entries: 'एंट्री',
    sales: 'बिक्री', credit: 'उधार दिया', collected: 'वसूली', expenses: 'खर्चा',
    due: 'बाकी', newCustomer: 'नया ग्राहक', calling: 'कॉल लग रही है…', onCall: 'बात हो रही है',
    playReply: 'ग्राहक का जवाब चलाएँ', customerSpeaks: 'ग्राहक बोले', endCall: 'खत्म',
    promised: 'वादा', tryThese: 'ये बोलकर देखिए', reminders: 'रिमाइंडर', start: 'शुरू करें',
    chooseLang: 'भाषा चुनिए', reset: 'डेमो रीसेट', close: 'बंद करें', help: 'मदद',
    expense: 'खर्चा', sale: 'बिक्री', payment: 'जमा', credit1: 'उधार', stockUp: 'स्टॉक',
    none: 'अभी कुछ नहीं', allStocked: 'सब पूरा है', simulated: 'डेमो कॉल', saved: 'लिख लिया',
    undone: 'हटा दिया', total: 'कुल बाकी', remind: 'याद दिलाएँ', amountQ: 'कितने रुपये?', left: 'बाकी',
    home: 'बोलें', dashboard: 'डैशबोर्ड', net: 'आज की बचत', outstanding: 'कुल उधार बाकी',
    customersN: '{n} ग्राहकों पर बाकी', last7: 'पिछले 7 दिन की बिक्री', promises: 'पैसे देने के वादे',
    overdue: 'देर हो गई', dueOn: 'तारीख', noPromises: 'अभी कोई वादा नहीं', recent: 'हाल की एंट्री',
    seeAll: 'सब देखें', addEntry: 'नई एंट्री', editEntry: 'एंट्री बदलें', save: 'सेव करें', del: 'हटाएँ',
    confirmDelete: 'हटाने के लिए फिर दबाएँ', confirmBig: 'बड़ी रकम है, सेव के लिए फिर दबाएँ', customer: 'ग्राहक',
    item: 'सामान', qty: 'मात्रा', amount: 'रकम', note: 'नोट', newName: 'नए ग्राहक का नाम',
    newOption: '+ नया ग्राहक', noItem: 'कोई सामान नहीं', stockAdd: 'आया', stockRemove: 'निकाला',
    stockSet: 'अभी इतना है', all: 'सब', yesterday: 'कल', todayWord: 'आज', deleted: 'हटा दिया',
    fillAmount: 'रकम लिखिए', pickCustomer: 'ग्राहक चुनिए', pickItem: 'सामान चुनिए',
    fillQty: 'मात्रा लिखिए', useSuggestion: 'लगाएँ', chartLabel: 'रोज़ की बिक्री', days: 'दिन',
    period: 'पिछले {n} दिन',
  },
  gu: {
    speak: 'દબાવો અને બોલો', listening: 'સાંભળું છું…', thinking: 'સમજું છું…', heard: 'સાંભળ્યું',
    yes: 'હા, બરાબર', no: 'ના', sure: 'મોટી રકમ', today: 'આજનો હિસાબ', whoOwes: 'કોની પાસે બાકી', low: 'ઓછો સ્ટોક',
    undo: 'પાછું કરો', type: 'લખો', send: 'મોકલો', typeHint: 'જેમ કે: રમેશને 400 ઉધાર',
    ledger: 'ખાતું', customers: 'ગ્રાહક', stock: 'સ્ટોક', entries: 'એન્ટ્રી',
    sales: 'વેચાણ', credit: 'ઉધાર આપ્યું', collected: 'વસૂલી', expenses: 'ખર્ચ',
    due: 'બાકી', newCustomer: 'નવો ગ્રાહક', calling: 'કૉલ લાગે છે…', onCall: 'વાત ચાલુ છે',
    playReply: 'ગ્રાહકનો જવાબ ચલાવો', customerSpeaks: 'ગ્રાહક બોલે', endCall: 'પૂરો',
    promised: 'વાયદો', tryThese: 'આ બોલી જુઓ', reminders: 'રિમાઇન્ડર', start: 'શરૂ કરો',
    chooseLang: 'ભાષા પસંદ કરો', reset: 'ડેમો રીસેટ', close: 'બંધ કરો', help: 'મદદ',
    expense: 'ખર્ચ', sale: 'વેચાણ', payment: 'જમા', credit1: 'ઉધાર', stockUp: 'સ્ટોક',
    none: 'હજી કંઈ નથી', allStocked: 'બધું પૂરતું છે', simulated: 'ડેમો કૉલ', saved: 'લખી લીધું',
    undone: 'કાઢી નાખ્યું', total: 'કુલ બાકી', remind: 'યાદ કરાવો', amountQ: 'કેટલા રૂપિયા?', left: 'બાકી',
    home: 'બોલો', dashboard: 'ડેશબોર્ડ', net: 'આજની બચત', outstanding: 'કુલ ઉધાર બાકી',
    customersN: '{n} ગ્રાહકો પાસે બાકી', last7: 'છેલ્લા 7 દિવસનું વેચાણ', promises: 'પૈસા આપવાના વાયદા',
    overdue: 'મોડું થયું', dueOn: 'તારીખ', noPromises: 'હજી કોઈ વાયદો નથી', recent: 'તાજેતરની એન્ટ્રી',
    seeAll: 'બધું જુઓ', addEntry: 'નવી એન્ટ્રી', editEntry: 'એન્ટ્રી બદલો', save: 'સેવ કરો', del: 'કાઢી નાખો',
    confirmDelete: 'કાઢવા માટે ફરી દબાવો', confirmBig: 'મોટી રકમ છે, સેવ માટે ફરી દબાવો', customer: 'ગ્રાહક',
    item: 'માલ', qty: 'જથ્થો', amount: 'રકમ', note: 'નોંધ', newName: 'નવા ગ્રાહકનું નામ',
    newOption: '+ નવો ગ્રાહક', noItem: 'કોઈ માલ નહીં', stockAdd: 'આવ્યું', stockRemove: 'કાઢ્યું',
    stockSet: 'હમણાં આટલું છે', all: 'બધું', yesterday: 'ગઈકાલે', todayWord: 'આજે', deleted: 'કાઢી નાખ્યું',
    fillAmount: 'રકમ લખો', pickCustomer: 'ગ્રાહક પસંદ કરો', pickItem: 'માલ પસંદ કરો',
    fillQty: 'જથ્થો લખો', useSuggestion: 'વાપરો', chartLabel: 'રોજનું વેચાણ', days: 'દિવસ',
    period: 'છેલ્લા {n} દિવસ',
  },
} satisfies Record<Lang, Record<string, string>>

export type UiText = (typeof ui)['en']

/** Sample sentences for judges. Tapping one runs it as if spoken. */
export const SAMPLES: { text: string; tag: string }[] = [
  { text: 'Ramesh ko 400 udhaar, chawal kam hai', tag: 'Hinglish' },
  { text: 'आज कितना बिका?', tag: 'हिंदी' },
  { text: 'किस पर सबसे ज़्यादा बाकी है?', tag: 'हिंदी' },
  { text: 'Rajesh took 300 on credit', tag: 'English' },
  { text: 'Mahesh ko chhe hazaar ka maal udhaar', tag: 'Hinglish' },
  { text: 'સુનીતાબેને 250 જમા કર્યા', tag: 'ગુજરાતી' },
  { text: 'રમેશભાઈને યાદ કરાવો', tag: 'ગુજરાતી' },
  { text: '10 kilo chawal aaya, aur chawal ko tandul bhi bolta hoon', tag: 'Hinglish' },
]
