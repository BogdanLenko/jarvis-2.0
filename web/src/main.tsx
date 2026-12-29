import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/styles/app.css'
import { App } from '@/App'
import { SceneCaptureView } from '@/features/lab/capture'

const isCapture = new URLSearchParams(window.location.search).get('capture') === '1'
const rootElement = document.getElementById('root')
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      {isCapture ? <SceneCaptureView /> : <App />}
    </StrictMode>,
  )
}
