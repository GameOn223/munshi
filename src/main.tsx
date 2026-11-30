import { render } from 'preact'
import './app.css'
import { App } from './app.tsx'
import { PayPage } from './components/PayPage'

// The payment page is public and stands alone: customers open it from WhatsApp.
const isPay = location.pathname.replace(/\/+$/, '') === '/pay'

render(isPay ? <PayPage /> : <App />, document.getElementById('app')!)
