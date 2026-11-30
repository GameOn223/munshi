# Munshi

A voice-first bookkeeper for small shop owners in India. The owner taps one big button and talks, in Hindi, Gujarati, English or a mix of them, and Munshi keeps the khata: udhaar, payments, sales, expenses and stock. It reads every money entry back and only saves after the owner says yes.

Built for the Small business track of *India Runs on Voice* (Scaler x Wispr Flow).

## What you can say

| Say | What happens |
| --- | --- |
| Ramesh ko 400 udhaar, chawal kam hai | Proposes ₹400 credit for Ramesh and asks "sahi hai?". Flags rice as low right away. |
| हाँ / હા / yes | Saves the pending entry. |
| नहीं, 500 | Changes the pending amount and asks again. |
| आज कितना बिका? | Today's sales, read out and shown as tiles. |
| किस पर सबसे ज़्यादा बाकी है? | Who owes the most, with a call button next to each name. |
| Rajesh took 300 on credit | No Rajesh in the shop, so it asks "Ramesh or Rakesh?" with big buttons, plus a new-customer option. |
| Mahesh ko chhe hazaar udhaar | Over ₹5,000, so it asks for a second yes. |
| રમેશભાઈને યાદ કરાવો | Opens a simulated reminder call. Munshi speaks to the customer, logs the promised date and reports back. |
| wapas karo | Undoes the last entry exactly. |
| chawal ko tandul bhi bolta hoon | Learns a new word for an item. |

The help button in the app lists eight of these so judges can tap instead of speak.

## Screens

- **Speak** is the home screen: one big mic, the live transcript, and a card for whatever Munshi answered.
- **Dashboard** shows today's sales, expenses, credit given and money collected, net for the day, total udhaar with one-tap reminder calls, a 7-day sales chart (tap a bar for the exact amount), payment promises with overdue ones flagged, low stock and recent entries.
- **Ledger** (khata) lists every entry by day with filters by kind or customer, plus customers and stock. Tap any entry to edit or delete it, or use **+ New entry** to add one by hand. Editing and deleting reverse exactly what the entry changed, even for old entries, so balances and stock stay right. Big amounts ask for a second tap, and deleting asks twice.

## How it works

```
phone (Preact PWA)                         Vercel functions (Mumbai)
--------------------------                 ---------------------------------------
Chrome speech recognition  --text-->       /api/agent
  (or record -> /api/stt)                    orchestrator loop
                                             Groq gpt-oss-120b with tool calling
shop data in localStorage  --snapshot-->     tools run the real ledger code
                           <--mutations--    and return changes + the reply
speak the reply  <--audio--                /api/tts  (Sarvam Bulbul voices)
```

Every turn goes to an agent with tools: `record_credit`, `record_payment`, `record_sale`, `add_expense`, `confirm_pending`, `cancel_pending`, `correct_pending`, `update_stock`, `undo_last_entry`, `get_today_summary`, `get_period_summary`, `get_dues`, `get_stock`, `remind_customer` and `teach_alias`. The reminder call is a second agent mode with `log_promise` and `end_call`. The model decides which tools to call and writes its own reply in the owner's language, so nothing it says comes from a template.

The tools run against a snapshot of the shop that the phone sends with each request. They return a list of mutations, and the phone replays them on its own copy with the same ledger code.

### Money safety

A misheard amount does more damage than no ledger at all, so the rules are enforced in code, not left to the prompt:

- Money tools only propose an entry. Nothing is saved until `confirm_pending` runs.
- `confirm_pending` refuses to save an entry that was proposed in the same turn, so the owner always hears the read-back first.
- Amounts above ₹5,000 need a second yes, in a separate turn.
- If the owner's words contain digits and the model's amount can't be explained by them, the tool rejects it and Munshi asks again.
- No amount spoken means no amount saved. The tool asks "kitne rupaye?" instead. The one exception is a sale with item and quantity, where the price list fills it in and the owner still has to confirm.
- Undo during an unconfirmed entry only cancels that entry. It never removes saved data by accident.
- Names are matched by sound across Latin, Devanagari and Gujarati (रमेश, રમેશભાઈ, Ramesh). Close calls come back as two options instead of a guess.

### Speed

- Chrome's recognition streams words as the owner talks, so the text is ready when they stop.
- Groq runs gpt-oss at several hundred tokens a second. A typical turn is one tool round and one reply.
- Functions run in Mumbai (`bom1`). The app warms them up on load.
- Voice replies are fetched with GET, so repeated phrases come from the CDN cache.
- The client bundle is about 31 KB gzipped, which matters on cheap Android phones.

### Fallbacks

- Groq model fails or hits a rate limit: the next Groq model, then Gemini.
- Browser speech recognition missing or failing: record with noise suppression and use Groq Whisper (Sarvam first for Gujarati).
- Sarvam voice unavailable: the phone's own voice if it has one for that language. Otherwise silent, with the text on screen.
- Nothing heard for 5 seconds: "आवाज़ साफ़ नहीं आई, दोबारा बोलिए". After two misses it opens the type box.

Audio is never stored. Only confirmed entries are saved, and they stay on the phone.

## Run it locally

```bash
npm install
cp .env.example .env.local   # add your keys
npm run dev                  # app and /api on http://localhost:5173
npm test
```

Use Chrome. Speech recognition needs `localhost` or HTTPS.

## Deploy on Vercel

1. Import the repo in Vercel. It picks up `vercel.json` (Vite build, functions in `bom1`).
2. Add the environment variables below under Project Settings > Environment Variables.
3. Deploy.

| Variable | Needed | Where to get it |
| --- | --- | --- |
| `GROQ_API_KEY` | Yes | [console.groq.com/keys](https://console.groq.com/keys), free |
| `SARVAM_API_KEY` | Recommended | [dashboard.sarvam.ai](https://dashboard.sarvam.ai), free credits on signup |
| `GEMINI_API_KEY` | Optional backup | [aistudio.google.com/apikey](https://aistudio.google.com/apikey), free |

Optional model overrides are listed in `.env.example`.

## Project layout

```
api/
  agent.ts          orchestrator loop (owner mode and call mode)
  tts.ts, stt.ts    voice in and out
  _lib/tools.ts     tool definitions and money rules
  _lib/prompts.ts   system prompts
  _lib/llm.ts       provider chain with tool calling
src/
  shared/           ledger, matching, types; runs on phone and server
  lib/              controller, speech, voice, state
  components/       screens and cards
tests/              ledger, matching, tool guards, agent loop
```

## Limits

- Reminder calls are simulated in the app. Real calls would need a telephony provider such as Exotel.
- Data lives in the browser's storage on one phone. There is no account or cloud sync yet.
- Free tiers have daily caps. A busy shop would need paid keys.
