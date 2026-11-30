import { useEffect } from 'preact/hooks'
import { CallScreen } from './components/Call'
import { Home } from './components/Home'
import { Onboarding } from './components/Onboarding'
import { HelpSheet, LangSheet, LedgerSheet } from './components/Sheets'
import { warmUp } from './lib/controller'
import { lang, overlay } from './lib/state'

export function App() {
  useEffect(() => {
    warmUp()
  }, [])

  useEffect(() => {
    document.documentElement.lang = lang.value ?? 'hi'
  }, [lang.value])

  const l = lang.value
  if (!l) return <Onboarding />

  return (
    <>
      <Home lang={l} />
      {overlay.value === 'ledger' && <LedgerSheet lang={l} />}
      {overlay.value === 'help' && <HelpSheet lang={l} />}
      {overlay.value === 'lang' && <LangSheet lang={l} />}
      {overlay.value === 'call' && <CallScreen lang={l} />}
    </>
  )
}
