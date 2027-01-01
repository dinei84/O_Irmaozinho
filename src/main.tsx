import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

// `!` porque `#root` existe em `index.html`; sem ele o codigo antigo ja
// quebraria em runtime do mesmo jeito.
ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
        <App />
    </React.StrictMode>,
)
