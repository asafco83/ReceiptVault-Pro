import { useT } from '../contexts/LanguageContext.jsx';

export default function BannedScreen() {
  const t = useT();
  return (
    <div className="banned-screen">
      <div className="banned-card">
        <svg className="banned-icon" viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10"/>
          <line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/>
        </svg>
        <h1>{t('banned.title')}</h1>
        <p>{t('banned.msg')}</p>
        <p className="banned-contact">{t('banned.contact')}</p>
      </div>
    </div>
  );
}
