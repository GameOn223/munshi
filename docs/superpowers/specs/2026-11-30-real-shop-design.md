# Real-shop features: accounts, WhatsApp reminders, setup, accuracy

Approved 30 Nov 2026, before the Round 2 build deadline.

## Why

The first build worked as a demo but failed the first week of real use. Four problems from the pitch were still open: collections (reminders were simulated), owning your own shop (no way to add items), losing data (one browser on one phone), and proving accuracy (the pitch sets 95% first-time and under 10 seconds, but nothing measured them). The owner also asked for sign-up and login.

## Decisions

- **Login: phone number + 4-digit PIN** (option A). Phone is how shopkeepers think of identity and a PIN works like an ATM PIN. Free, no email. Rejected: Google sign-in (needs OAuth setup, owners forget which account, still need a phone for WhatsApp) and SMS OTP (not free). OTP via MSG91 is the production follow-up.
- **Storage: Upstash Redis** over REST, added from Vercel's Storage tab. No driver, Mumbai region, no cold start. Keys: `user:{phone}`, `fail:{phone}` (15-minute lockout after 5 wrong PINs), `shop:{userId}` with a version number.
- **Sync: phone first, cloud backup.** Local copy per account, upload about 1.5 s after a change, pull a newer server copy when there are no unsaved edits, last write wins if both changed. Demo mode needs no login.
- **Reminders: WhatsApp from the owner's own phone**, not automated calls or SMS, which need paid telephony and DLT registration. The agent writes the message; the tool appends the exact balance and refuses any other amount. Payment goes through a public `/pay` page that opens the customer's UPI app, since WhatsApp doesn't make `upi://` links tappable.
- **Setup: new agent tools** `add_item` (with Hindi and Gujarati names), `add_customer`, `update_customer` (phone), `set_shop_upi`, plus forms on the Ledger page.
- **Accuracy: measured on the phone.** A voice entry records time from the first word to the save and whether the first read-back was accepted. Refused read-backs count as misses. Shown on the dashboard against the targets.

## Revision: server is the source of truth (same evening)

The owner wanted no khata data on the phone. Changed decisions:

- **Storage: Neon Postgres** (from Vercel's Storage tab) replaces Upstash. Tables `users` (phone, PIN hash and salt, lockout fields, shop id) and `shops` (kind user or demo, `data` jsonb, `version`, `expires_at` for demos). The tested ledger code keeps running in TypeScript on the server; one jsonb document per shop keeps edits atomic with an optimistic version check. Splitting entries into rows for lender reports is a later step.
- **Every write goes through the server.** The agent loads the shop by session cookie, runs tools, saves, and returns the saved shop. Manual edits post mutations to `/api/shop`. On a version conflict the same mutations are replayed on the fresh copy. The phone keeps only the cookie and the language.
- **Demo sessions are server-side** too: each visitor gets a seeded Sharma Store row that expires after 7 days.
- **Prompt injection:** instructions and data are separated (shop data as a marked JSON block), customer speech on calls is fenced and untrusted, the call agent has no balance-changing tools, stored strings are cleaned of control and zero-width characters, markup and links, tool calls are capped, and money rules stay in code.
- **Accuracy:** worked examples per language, speech alternatives, read-back verification (the server makes the model rewrite a read-back that omits the amount), lower temperature. Accuracy timing now comes from the server: the pending entry carries when the owner started speaking and whether it was corrected.

## Not doing now

Multi-item billing by voice (more misheard-money risk), real phone calls, more languages, merging edits from two phones.
