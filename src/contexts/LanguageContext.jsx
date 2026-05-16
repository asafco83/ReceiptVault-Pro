import { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import {
  resolveLang,
  isRTL,
  translate,
  getStoredLangSetting,
  setStoredLangSetting,
  SUPPORTED_LANGS,
} from '../lib/i18n.js';

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [setting, setSetting] = useState(() => getStoredLangSetting());
  const lang = useMemo(() => resolveLang(setting), [setting]);
  const rtl = isRTL(lang);

  useEffect(() => {
    const html = document.documentElement;
    html.setAttribute('lang', lang);
    html.setAttribute('dir', rtl ? 'rtl' : 'ltr');
  }, [lang, rtl]);

  const setLangSetting = useCallback((value) => {
    if (value !== 'device' && !SUPPORTED_LANGS.includes(value)) value = 'device';
    setStoredLangSetting(value);
    setSetting(value);
  }, []);

  const t = useCallback((key, params) => translate(lang, key, params), [lang]);

  const value = useMemo(
    () => ({ lang, rtl, setting, setLangSetting, t }),
    [lang, rtl, setting, setLangSetting, t]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}

export function useT() {
  return useLanguage().t;
}
