import { useEffect } from 'preact/hooks'
import { AccountSheet, Auth } from './components/Auth'
import { CallScreen } from './components/Call'
import { Dashboard } from './components/Dashboard'
import { EntryEditor } from './components/EntryEditor'
import { Home } from './components/Home'
import { Khata } from './components/Khata'
import { BottomNav } from './components/Nav'
import { Onboarding } from './components/Onboarding'
import { Logo } from './components/Logo'
import { HelpSheet, LangSheet } from './components/Sheets'
import { initAccount } from './lib/account'
import { warmUp } from './lib/controller'
import { editor, lang, loaded, mode, overlay, screen, toast } from './lib/state'

export function App() {
  useEffect(() => {
    warmUp()
    void initAccount()
  }, [])

  useEffect(() => {
    document.documentElement.lang = lang.value ?? 'hi'
  }, [lang.value])

  if (!loaded.value) {
    return (
      <main class="booting" aria-busy="true">
        <Logo size={88} />
        <span class="spinner" aria-hidden="true" />
      </main>
    )
  }

  const l = lang.value
  if (!l) return <Onboarding />
  if (!mode.value) return <Auth lang={l} />

  const ed = editor.value
  return (
    <>
      {screen.value === 'home' && <Home lang={l} />}
      {screen.value === 'dashboard' && <Dashboard lang={l} />}
      {screen.value === 'khata' && <Khata lang={l} />}
      <BottomNav lang={l} />
      {ed && <EntryEditor key={ed.entryId ?? `new-${ed.kind ?? ''}`} lang={l} />}
      {overlay.value === 'help' && <HelpSheet lang={l} />}
      {overlay.value === 'lang' && <LangSheet lang={l} />}
      {overlay.value === 'account' && <AccountSheet lang={l} />}
      {overlay.value === 'call' && <CallScreen lang={l} />}
      {toast.value && (
        <div class="toast" role="status">
          {toast.value}
        </div>
      )}
    </>
  )
}
