import { useEffect, useState, useCallback } from 'react';
import { useT } from '../contexts/LanguageContext.jsx';

const DISMISS_KEY = 'rv_install_banner_dismissed';

/**
 * Detects whether the page is running as an installed PWA. We check both the
 * CSS display-mode media query (standard) and `navigator.standalone` (iOS).
 */
function isStandalone() {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia?.('(display-mode: standalone)').matches) return true;
  if (window.matchMedia?.('(display-mode: minimal-ui)').matches) return true;
  if (window.navigator.standalone === true) return true; // iOS Safari
  return false;
}

/**
 * iOS detection. Includes modern iPads that report as Macintosh — they
 * advertise touch support which a real Mac never does.
 */
function isIOS() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  if (/Macintosh/.test(ua) && 'ontouchend' in document) return true;
  return false;
}

export default function InstallPwaBanner() {
  const t = useT();
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [show, setShow] = useState(false);
  const [showIosHelp, setShowIosHelp] = useState(false);

  useEffect(() => {
    if (isStandalone()) return;
    if (localStorage.getItem(DISMISS_KEY) === '1') return;

    function onBeforeInstallPrompt(e) {
      // Chromium: defer the browser's automatic mini-infobar and let us
      // trigger the prompt from our own button instead.
      e.preventDefault();
      setDeferredPrompt(e);
      setShow(true);
    }

    function onInstalled() {
      // Either the user accepted our prompt or installed via menu — hide.
      setShow(false);
      setDeferredPrompt(null);
      try { localStorage.setItem(DISMISS_KEY, '1'); } catch {}
    }

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onInstalled);

    // iOS has no beforeinstallprompt — show the banner with manual help
    // instructions instead.
    if (isIOS()) setShow(true);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstallClick = useCallback(async () => {
    if (deferredPrompt) {
      try {
        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
          setShow(false);
          try { localStorage.setItem(DISMISS_KEY, '1'); } catch {}
        }
      } catch (err) {
        console.warn('Install prompt failed:', err);
      }
      setDeferredPrompt(null);
    } else if (isIOS()) {
      setShowIosHelp(true);
    }
  }, [deferredPrompt]);

  const handleDismiss = useCallback(() => {
    setShow(false);
    try { localStorage.setItem(DISMISS_KEY, '1'); } catch {}
  }, []);

  if (!show) return null;

  return (
    <>
      <div className="install-banner" role="region" aria-label={t('install.title')}>
        <div className="install-banner-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
        </div>
        <div className="install-banner-text">
          <strong className="install-banner-title">{t('install.title')}</strong>
          <span className="install-banner-sub">{t('install.sub')}</span>
        </div>
        <button type="button" className="install-banner-cta" onClick={handleInstallClick}>
          {t('install.cta')}
        </button>
        <button
          type="button"
          className="install-banner-dismiss"
          onClick={handleDismiss}
          aria-label={t('install.dismiss')}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      {showIosHelp && (
        <div className="modal-overlay" onClick={() => setShowIosHelp(false)}>
          <div className="install-ios-modal" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setShowIosHelp(false)} aria-label={t('install.dismiss')}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
            <h2 className="modal-title">{t('install.ios_title')}</h2>
            <ol className="install-ios-steps">
              <li>
                <span className="install-ios-step-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>
                </span>
                {t('install.ios_step_1')}
              </li>
              <li>
                <span className="install-ios-step-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>
                </span>
                {t('install.ios_step_2')}
              </li>
              <li>
                <span className="install-ios-step-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                </span>
                {t('install.ios_step_3')}
              </li>
            </ol>
          </div>
        </div>
      )}
    </>
  );
}
