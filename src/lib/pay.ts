import type { Lang } from '../shared/lang'

/** Link to our public payment page; WhatsApp won't make upi:// links tappable. */
export function payLink(upi: string, shopName: string, amount: number, lang: Lang) {
  const qs = new URLSearchParams({ pa: upi, pn: shopName, am: String(amount), l: lang })
  return `${location.origin}/pay?${qs}`
}

/** The UPI intent that opens GPay, PhonePe, Paytm or any UPI app. */
export function upiIntent(upi: string, shopName: string, amount: number) {
  const qs = new URLSearchParams({ pa: upi, pn: shopName, cu: 'INR', tn: `${shopName} - Munshi` })
  if (amount > 0) qs.set('am', amount.toFixed(2))
  return `upi://pay?${qs}`
}

export function whatsappLink(phone: string, text: string) {
  return `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`
}

export function isValidUpi(v: string) {
  return /^[a-z0-9._-]{2,64}@[a-z][a-z0-9.-]{1,32}$/i.test(v.trim())
}
