import { useState } from 'preact/hooks'
import type { Lang } from '../shared/lang'
import { enterDemo, exitDemo, login, logout, signup, storage, syncState, type AuthError } from '../lib/account'
import { account, mode, overlay, shop } from '../lib/state'
import { Logo, Wordmark } from './Logo'
import { Sheet } from './Sheets'
import { ArrowLeftIcon, LogInIcon, StoreIcon, UserPlusIcon } from './icons'
import './auth.css'

export const authText = {
  en: {
    title: 'Your khata, safe in your account',
    newAccount: 'New account',
    login: 'Log in',
    demo: 'Try the demo',
    demoHint: 'Sharma Store with sample entries, kept for 7 days',
    phone: 'Mobile number',
    pin: '4-digit PIN',
    pinHint: 'Like an ATM PIN. Remember it.',
    shopName: 'Shop name',
    shopPlaceholder: 'e.g. Patel Kirana',
    create: 'Create account',
    enter: 'Log in',
    back: 'Back',
    memoryNote: 'Temporary storage: data resets when the server restarts.',
    profile: 'Profile',
    logout: 'Log out',
    exitDemo: 'Exit demo',
    demoMode: 'Demo mode. This sample shop is deleted after 7 days.',
    saved: 'Saved to your account',
    saving: 'Saving…',
    offline: 'No internet. Changes need internet to save.',
    error: "Couldn't save the last change.",
    errors: {
      bad_phone: 'Enter a 10-digit mobile number',
      bad_pin: 'PIN must be 4 digits',
      exists: 'This number already has an account. Log in instead.',
      wrong_pin: 'Wrong PIN. {n} tries left.',
      locked: 'Too many wrong PINs. Try again after 15 minutes.',
      not_found: 'No account for this number. Create one.',
      not_configured: "Accounts aren't set up on this server yet.",
      busy: 'Too many tries. Wait a minute.',
      network: 'No internet. Try again.',
      generic: 'Something went wrong. Try again.',
    },
  },
  hi: {
    title: 'आपका खाता, आपके नाम से सुरक्षित',
    newAccount: 'नया खाता बनाएँ',
    login: 'लॉग इन करें',
    demo: 'डेमो देखें',
    demoHint: 'शर्मा स्टोर, नमूने के हिसाब के साथ। 7 दिन तक रहेगा',
    phone: 'मोबाइल नंबर',
    pin: '4 अंकों का PIN',
    pinHint: 'ATM PIN जैसा। याद रखिए।',
    shopName: 'दुकान का नाम',
    shopPlaceholder: 'जैसे: पटेल किराना',
    create: 'खाता बनाएँ',
    enter: 'लॉग इन',
    back: 'वापस',
    memoryNote: 'अस्थायी स्टोरेज: सर्वर दोबारा चालू होने पर डेटा मिट जाएगा।',
    profile: 'प्रोफ़ाइल',
    logout: 'लॉग आउट',
    exitDemo: 'डेमो बंद करें',
    demoMode: 'डेमो चल रहा है। यह नमूना दुकान 7 दिन बाद हट जाएगी।',
    saved: 'खाते में सेव है',
    saving: 'सेव हो रहा है…',
    offline: 'इंटरनेट नहीं है। सेव के लिए इंटरनेट चाहिए।',
    error: 'पिछला बदलाव सेव नहीं हुआ।',
    errors: {
      bad_phone: '10 अंकों का मोबाइल नंबर लिखिए',
      bad_pin: 'PIN 4 अंकों का होना चाहिए',
      exists: 'इस नंबर का खाता पहले से है। लॉग इन कीजिए।',
      wrong_pin: 'PIN गलत है। {n} बार और कोशिश कर सकते हैं।',
      locked: 'बहुत बार गलत PIN। 15 मिनट बाद कोशिश कीजिए।',
      not_found: 'इस नंबर का कोई खाता नहीं। नया खाता बनाइए।',
      not_configured: 'इस सर्वर पर अभी खाते चालू नहीं हैं।',
      busy: 'बहुत कोशिशें हो गईं। एक मिनट रुकिए।',
      network: 'इंटरनेट नहीं है। फिर कोशिश कीजिए।',
      generic: 'कुछ गड़बड़ हुई। फिर कोशिश कीजिए।',
    },
  },
  gu: {
    title: 'તમારું ખાતું, તમારા નામે સુરક્ષિત',
    newAccount: 'નવું ખાતું બનાવો',
    login: 'લોગ ઇન કરો',
    demo: 'ડેમો જુઓ',
    demoHint: 'શર્મા સ્ટોર, નમૂનાના હિસાબ સાથે. 7 દિવસ રહેશે',
    phone: 'મોબાઇલ નંબર',
    pin: '4 આંકડાનો PIN',
    pinHint: 'ATM PIN જેવો. યાદ રાખો.',
    shopName: 'દુકાનનું નામ',
    shopPlaceholder: 'જેમ કે: પટેલ કિરાણા',
    create: 'ખાતું બનાવો',
    enter: 'લોગ ઇન',
    back: 'પાછા',
    memoryNote: 'કામચલાઉ સ્ટોરેજ: સર્વર ફરી ચાલુ થાય ત્યારે ડેટા ભૂંસાઈ જશે.',
    profile: 'પ્રોફાઇલ',
    logout: 'લોગ આઉટ',
    exitDemo: 'ડેમો બંધ કરો',
    demoMode: 'ડેમો ચાલુ છે. આ નમૂના દુકાન 7 દિવસ પછી નીકળી જશે.',
    saved: 'ખાતામાં સેવ છે',
    saving: 'સેવ થાય છે…',
    offline: 'ઇન્ટરનેટ નથી. સેવ માટે ઇન્ટરનેટ જોઈએ.',
    error: 'છેલ્લો ફેરફાર સેવ ન થયો.',
    errors: {
      bad_phone: '10 આંકડાનો મોબાઇલ નંબર લખો',
      bad_pin: 'PIN 4 આંકડાનો હોવો જોઈએ',
      exists: 'આ નંબરનું ખાતું પહેલેથી છે. લોગ ઇન કરો.',
      wrong_pin: 'PIN ખોટો છે. હજી {n} વાર પ્રયત્ન કરી શકો.',
      locked: 'ઘણી વાર ખોટો PIN. 15 મિનિટ પછી પ્રયત્ન કરો.',
      not_found: 'આ નંબરનું કોઈ ખાતું નથી. નવું ખાતું બનાવો.',
      not_configured: 'આ સર્વર પર હજી ખાતાં ચાલુ નથી.',
      busy: 'ઘણા પ્રયત્નો થયા. એક મિનિટ રાહ જુઓ.',
      network: 'ઇન્ટરનેટ નથી. ફરી પ્રયત્ન કરો.',
      generic: 'કંઈક ગડબડ થઈ. ફરી પ્રયત્ન કરો.',
    },
  },
} satisfies Record<Lang, Record<string, unknown>>

type Step = 'choose' | 'signup' | 'login'

/** Shown after the language is picked and before the app: account or demo. */
export function Auth({ lang }: { lang: Lang }) {
  const t = authText[lang]
  const [step, setStep] = useState<Step>('choose')
  const [phone, setPhone] = useState('')
  const [pin, setPin] = useState('')
  const [shopName, setShopName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const temporary = storage.value === 'memory'

  const show = (code: AuthError, attemptsLeft?: number) =>
    setError(t.errors[code].replace('{n}', String(attemptsLeft ?? '')))

  const submit = async (e: Event) => {
    e.preventDefault()
    const digits = phone.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '')
    if (!/^[6-9]\d{9}$/.test(digits)) return show('bad_phone')
    if (!/^\d{4}$/.test(pin)) return show('bad_pin')
    setBusy(true)
    setError('')
    const r = step === 'signup' ? await signup(digits, pin, shopName) : await login(digits, pin)
    setBusy(false)
    if (r.error) {
      show(r.error, r.attemptsLeft)
      if (r.error === 'wrong_pin') setPin('')
    }
  }

  if (step === 'choose') {
    return (
      <main class="auth">
        <Logo size={96} />
        <h1>
          <Wordmark size={32} />
        </h1>
        <p class="auth-title">{t.title}</p>
        <div class="auth-choices">
          <button class="btn auth-primary" onClick={() => setStep('signup')}>
            <UserPlusIcon size={24} /> {t.newAccount}
          </button>
          <button class="btn auth-secondary" onClick={() => setStep('login')}>
            <LogInIcon size={24} /> {t.login}
          </button>
          <button
            class="btn auth-demo"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              setError('')
              const r = await enterDemo()
              setBusy(false)
              if (r.error) show(r.error)
            }}
          >
            <span><StoreIcon size={22} /> {busy ? '…' : t.demo}</span>
            <small>{t.demoHint}</small>
          </button>
        </div>
        {error && (
          <p class="auth-error" role="alert">
            {error}
          </p>
        )}
        {temporary && <p class="auth-note">{t.memoryNote}</p>}
      </main>
    )
  }

  return (
    <main class="auth">
      <Logo size={64} />
      <h1 class="auth-heading">{step === 'signup' ? t.newAccount : t.login}</h1>
      <form class="auth-form" onSubmit={submit} noValidate>
        <label class="auth-field">
          <span>{t.phone}</span>
          <div class="phone-input">
            <span class="cc">+91</span>
            <input
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={14}
              value={phone}
              placeholder="98765 43210"
              onInput={(e) => setPhone((e.target as HTMLInputElement).value)}
            />
          </div>
        </label>
        <label class="auth-field">
          <span>{t.pin}</span>
          <input
            class="pin-input"
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={step === 'signup' ? 'new-password' : 'current-password'}
            maxLength={4}
            value={pin}
            placeholder="••••"
            onInput={(e) => setPin((e.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 4))}
          />
          {step === 'signup' && <small class="auth-hint">{t.pinHint}</small>}
        </label>
        {step === 'signup' && (
          <label class="auth-field">
            <span>{t.shopName}</span>
            <input
              value={shopName}
              maxLength={40}
              placeholder={t.shopPlaceholder}
              onInput={(e) => setShopName((e.target as HTMLInputElement).value)}
            />
          </label>
        )}
        {error && (
          <p class="auth-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" class="btn auth-primary" disabled={busy}>
          {busy ? '…' : step === 'signup' ? t.create : t.enter}
        </button>
        <button
          type="button"
          class="btn auth-back"
          onClick={() => {
            setStep('choose')
            setError('')
          }}
        >
          <ArrowLeftIcon size={20} /> {t.back}
        </button>
      </form>
    </main>
  )
}

/** Phone number, shop, sync status and logout. */
export function AccountSheet({ lang }: { lang: Lang }) {
  const t = authText[lang]
  const a = account.value
  const s = syncState.value
  const status = s === 'saving' ? t.saving : s === 'offline' ? t.offline : s === 'error' ? t.error : t.saved
  const close = () => (overlay.value = null)

  if (mode.value !== 'account' || !a) {
    return (
      <Sheet title={t.profile} lang={lang}>
        <p class="profile-note">{t.demoMode}</p>
        <button
          class="btn auth-secondary wide"
          onClick={() => {
            close()
            void exitDemo()
          }}
        >
          {t.exitDemo}
        </button>
      </Sheet>
    )
  }

  return (
    <Sheet title={t.profile} lang={lang}>
      <div class="profile">
        <div class="profile-shop">{shop.value.name}</div>
        <div class="profile-phone">+91 {a.phone.replace(/(\d{5})(\d{5})/, '$1 $2')}</div>
        <p class={`profile-sync s-${s}`}>
          <CloudIcon state={s} /> {status}
        </p>
      </div>
      <button
        class="btn auth-logout wide"
        onClick={async () => {
          close()
          await logout()
        }}
      >
        {t.logout}
      </button>
    </Sheet>
  )
}

export function CloudIcon({ state, size = 20 }: { state: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M7 18.5h10.5a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.6 9.1 4.75 4.75 0 0 0 7 18.5z" />
      {state === 'saved' && <path d="M9.5 13.5l2 2 3.5-3.5" />}
      {state === 'saving' && <path d="M12 16v-4.5M10 13.5l2-2 2 2" />}
      {(state === 'offline' || state === 'error') && <path d="M10 11.5l4 4M14 11.5l-4 4" />}
    </svg>
  )
}
