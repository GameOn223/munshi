import { useEffect } from 'preact/hooks'
import { CallScreen } from './components/Call'
import { Dashboard } from './components/Dashboard'
import { EntryEditor } from './components/EntryEditor'
import { Home } from './components/Home'
import { Khata } from './components/Khata'
import { BottomNav } from './components/Nav'
import { Onboarding } from './components/Onboarding'
import { HelpSheet, LangSheet } from './components/Sheets'
import { warmUp } from './lib/controller'
import { editor, lang, overlay, screen, toast } from './lib/state'

export function App() {
  useEffect(() => {
    warmUp()
  }, [])

  useEffect(() => {
    document.documentElement.lang = lang.value ?? 'hi'
  }, [lang.value])

  const l = lang.value
  if (!l) return <Onboarding />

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
      {overlay.value === 'call' && <CallScreen lang={l} />}
      {toast.value && (
        <div class="toast" role="status">
          {toast.value}
        </div>
      )}
    </>
  )
}
