import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext.jsx';
import { LanguageProvider } from './contexts/LanguageContext.jsx';
import App from './App.jsx';
import './styles.css';

// Force PWA update if a new version is detected.
// InfinityFree may serve an anti-bot HTML challenge instead of the JSON on the
// first request; retry until we get a real JSON body or give up.
async function fetchVersion(attempt = 0) {
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    const text = await res.text();
    if (text.trim().startsWith('<')) {
      // Host-injected challenge page, not our JSON. Retry up to 3x with backoff.
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
        return fetchVersion(attempt + 1);
      }
      console.warn('version.json blocked by host challenge');
      return null;
    }
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function checkUpdate() {
  const data = await fetchVersion();
  if (data?.version && data.version > __APP_VERSION__) {
    const lastAttempt = sessionStorage.getItem('rv_update_attempt');
    if (lastAttempt !== String(data.version)) {
      sessionStorage.setItem('rv_update_attempt', String(data.version));
      console.log('New version detected! Reloading...');
      const url = new URL(window.location.href);
      url.searchParams.set('v', String(data.version));
      window.location.replace(url.toString());
    }
  }
}
checkUpdate();

// Register the minimal service worker so the app is install-eligible on
// Chromium browsers (Android Chrome, desktop Chrome/Edge). The SW itself
// does no caching — see public/sw.js. iOS Safari doesn't require this.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('Service worker registration failed:', err);
    });
  });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <LanguageProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </LanguageProvider>
    </BrowserRouter>
  </React.StrictMode>
);
