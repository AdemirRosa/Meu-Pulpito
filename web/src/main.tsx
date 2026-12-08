import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './styles.css';

registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    // Verifica a publicação mais recente ao abrir o app e periodicamente,
    // evitando que PC/tablet permaneçam com uma versão antiga em cache.
    void registration.update();
    window.setInterval(() => {
      void registration.update();
    }, 5 * 60 * 1000);
  }
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);