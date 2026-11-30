import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'

// Fonts are bundled from npm (Fontsource), so the page looks right offline and inside Docker.
// Anek covers Latin plus the Indian scripts the page shows; the browser only downloads the scripts it needs.
import '@fontsource-variable/anek-latin/standard.css'
import '@fontsource-variable/anek-devanagari/standard.css'
import '@fontsource-variable/anek-telugu/standard.css'
import '@fontsource-variable/anek-tamil/standard.css'
import '@fontsource-variable/anek-kannada/standard.css'
import '@fontsource-variable/anek-bangla/standard.css'
import '@fontsource-variable/instrument-sans/index.css'
import '@fontsource-variable/jetbrains-mono/index.css'
import './index.css'

import App from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
