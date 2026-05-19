import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext.jsx';
import { listReceipts, getReceiptBlob, updateReceiptMetadata, deleteReceipt } from '../lib/drive-api.js';
import { normalizeStatus, statusColor } from '../lib/status.js';
import StatusSelect from './StatusSelect.jsx';
import { CONFIG } from '../config.js';
import ReceiptList from './ReceiptList.jsx';
import Settings from './Settings.jsx';
import InstallPwaBanner from './InstallPwaBanner.jsx';
import CurrencySelect from './CurrencySelect.jsx';
import GroupSelect from './GroupSelect.jsx';
import ConfirmDialog from './ConfirmDialog.jsx';
import { getPrefs, getGroupColor } from '../lib/preferences.js';
import { useLanguage } from '../contexts/LanguageContext.jsx';

function getCurrencyObj(code) {
  return CONFIG.CURRENCIES.find((c) => c.code === code) || { code, symbol: code, country: '' };
}

function formatReceiptDate(dateStr, createdTime, locale = 'en-US') {
  try {
    const d = dateStr ? new Date(dateStr) : (createdTime ? new Date(createdTime) : null);
    if (!d || isNaN(d)) return dateStr || '—';
    return d.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' }) +
      ' · ' +
      d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', hour12: locale === 'en-US' });
  } catch {
    return dateStr || '—';
  }
}

function nowLocalISO() {
  const d = new Date();
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d - off).toISOString().slice(0, 16);
}

function toDateTimeLocalValue(rawDate, createdTime) {
  const raw = rawDate || createdTime;
  if (!raw) return nowLocalISO();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw)) return raw.slice(0, 16);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw + 'T00:00';
  const d = new Date(raw);
  if (isNaN(d)) return nowLocalISO();
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d - off).toISOString().slice(0, 16);
}

export default function Home() {
  const { user, isAdmin, gapiReady } = useAuth();
  const { t, lang } = useLanguage();
  const locale = lang === 'he' ? 'he-IL' : 'en-US';
  const navigate = useNavigate();
  const location = useLocation();
  const initialView = location.state?.view || 'home';
  const initialTab = initialView === 'all' ? 'history' : initialView === 'settings' ? 'settings' : 'home';
  const [latestReceipts, setLatestReceipts] = useState([]);
  const [allReceipts, setAllReceipts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState(initialView);
  const [activeTab, setActiveTab] = useState(initialTab);
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const latestCount = getPrefs().latestCount;

  useEffect(() => {
    // Wait for gapi + a valid token before listing. Without this, a returning
    // user whose token has expired sees an empty list until they sign out +
    // back in (gapi has no token, listReceipts throws, the catch swallows it).
    if (!gapiReady) return;
    let cancelled = false;
    async function load() {
      try {
        const { files } = await listReceipts({
          onThumbnailsReady: (updatedFiles) => {
            if (cancelled) return;
            setAllReceipts([...updatedFiles]);
            setLatestReceipts(updatedFiles.slice(0, latestCount));
          },
        });
        if (cancelled) return;
        setAllReceipts(files);
        setLatestReceipts(files.slice(0, latestCount));
      } catch (err) {
        console.error('Failed to load receipts:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [latestCount, gapiReady]);

  function handleTabChange(tab) {
    setActiveTab(tab);
    if (tab === 'home') setView('home');
    else if (tab === 'history') setView('all');
    else if (tab === 'settings') setView('settings');
    else if (tab === 'admin' && isAdmin) navigate('/admin');
  }

  async function handleDownloadImage() {
    if (!selectedReceipt) return;
    try {
      const blob = await getReceiptBlob(selectedReceipt.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = selectedReceipt.name || 'receipt.jpg';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Download failed:', err);
    }
  }

  function refreshReceipts() {
    return listReceipts({
      onThumbnailsReady: (updatedFiles) => {
        setAllReceipts([...updatedFiles]);
        setLatestReceipts(updatedFiles.slice(0, latestCount));
      },
    }).then(({ files }) => {
      setAllReceipts(files);
      setLatestReceipts(files.slice(0, latestCount));
      return files;
    });
  }

  async function handleReceiptUpdated(receiptId) {
    const files = await refreshReceipts();
    const fresh = files?.find((r) => r.id === receiptId);
    if (fresh) setSelectedReceipt(fresh);
  }

  const firstName = user.name?.split(' ')[0] || user.name;

  const bottomNav = (
    <nav className="bottom-nav">
      <button className={`nav-item ${activeTab === 'home' ? 'active' : ''}`} onClick={() => handleTabChange('home')}>
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
        <span>{t('nav.home')}</span>
      </button>
      <button className={`nav-item ${activeTab === 'history' ? 'active' : ''}`} onClick={() => handleTabChange('history')}>
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2z"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/><line x1="6" y1="12" x2="18" y2="12"/><line x1="6" y1="16" x2="14" y2="16"/></svg>
        <span>{t('nav.receipts')}</span>
      </button>
      <button className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`} onClick={() => handleTabChange('settings')}>
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
        <span>{t('nav.settings')}</span>
      </button>
      {isAdmin && (
        <button className={`nav-item ${activeTab === 'admin' ? 'active' : ''}`} onClick={() => handleTabChange('admin')}>
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
          <span>{t('nav.admin')}</span>
        </button>
      )}
    </nav>
  );

  async function handleDeleteReceipt() {
    if (!selectedReceipt) return;
    try {
      await deleteReceipt(selectedReceipt.id);
    } catch (err) {
      console.error('Delete failed:', err);
    }
    setSelectedReceipt(null);
    refreshReceipts();
  }

  const detailModal = selectedReceipt && (
    <ReceiptDetailModal
      receipt={selectedReceipt}
      onClose={() => setSelectedReceipt(null)}
      onDownload={handleDownloadImage}
      onUpdate={() => handleReceiptUpdated(selectedReceipt.id)}
      onDelete={handleDeleteReceipt}
    />
  );

  if (view === 'all') {
    return (
      <>
        <ReceiptList
          receipts={allReceipts}
          onUpdate={refreshReceipts}
          onSelectReceipt={setSelectedReceipt}
        />
        {bottomNav}
        {detailModal}
      </>
    );
  }

  if (view === 'settings') {
    return (
      <>
        <Settings receipts={allReceipts} onUpdate={refreshReceipts} />
        {bottomNav}
      </>
    );
  }

  return (
    <div className="home-screen">
      <div className="home-logo-bar">
        <img src="/RVP_LogoFull.svg" alt="ReceiptVault Pro" className="home-logo-img" />
      </div>
      <InstallPwaBanner />
      <header className="home-header">
        <div className="welcome-block">
          <span className="welcome-label">{t('home.welcome')}</span>
          <h1 className="welcome-name">{firstName}</h1>
        </div>
      </header>

      <main className="home-main">
        <button className="add-receipt-card" onClick={() => navigate('/scan')}>
          <div className="add-receipt-icon">
            <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </div>
          <div className="add-receipt-text">
            <span className="add-receipt-title">{t('home.add_receipt')}</span>
            <span className="add-receipt-sub">{t('home.add_receipt_sub')}</span>
          </div>
        </button>

        <div className="section-header">
          <h2>{t('home.latest')}</h2>
          {allReceipts.length > 0 && (
            <button className="btn-link" onClick={() => { setView('all'); setActiveTab('history'); }}>
              {t('home.view_all')}
            </button>
          )}
        </div>

        <section className="latest-section">
          {loading ? (
            <div className="loading-inline"><div className="spinner-sm" /> {t('home.loading')}</div>
          ) : latestReceipts.length === 0 ? (
            <div className="empty-state">
              <p>{t('home.empty')}</p>
            </div>
          ) : (
            <ul className="receipt-list-compact">
              {latestReceipts.map((r) => {
                const props = r.appProperties || {};
                const cur = getCurrencyObj(props.rv_currency);
                const status = normalizeStatus(props.rv_status);
                return (
                  <li
                    key={r.id}
                    className={`receipt-item-compact status-${status}`}
                    style={{ '--status-color': statusColor(status) }}
                    onClick={() => setSelectedReceipt(r)}
                  >
                    <span className="status-bar" aria-label={t(`status.${status}`)} />
                    <div className="receipt-thumb">
                      {r.imageData ? (
                        <img src={r.imageData} alt="" />
                      ) : (
                        <div className="receipt-thumb-placeholder">
                          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
                        </div>
                      )}
                    </div>
                    <div className="receipt-item-info">
                      <strong>{props.rv_merchant || ''}</strong>
                      <span className="receipt-meta">{formatReceiptDate(props.rv_date, r.createdTime, locale)}</span>
                      <span className="receipt-group-inline" style={{ color: getGroupColor(props.rv_group || 'General') }}>
                        <span className="history-group-dot" style={{ background: getGroupColor(props.rv_group || 'General') }} />
                        {props.rv_group || 'General'}
                      </span>
                    </div>
                    <div className="receipt-item-right">
                      <span className="receipt-amount">{cur.symbol}{props.rv_amount || '—'}</span>
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="chevron-icon"><polyline points="9 18 15 12 9 6"/></svg>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>

      {bottomNav}
      {detailModal}
    </div>
  );
}

function ReceiptDetailModal({ receipt, onClose, onDownload, onUpdate, onDelete }) {
  const { t, lang } = useLanguage();
  const locale = lang === 'he' ? 'he-IL' : 'en-US';
  const props = receipt.appProperties || {};
  const cur = getCurrencyObj(props.rv_currency);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fullscreenImage, setFullscreenImage] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  async function handleConfirmDelete() {
    setDeleting(true);
    await onDelete?.();
    setDeleting(false);
    setConfirmDelete(false);
  }
  const [editForm, setEditForm] = useState({
    merchant: props.rv_merchant || '',
    amount: props.rv_amount || '',
    currency: props.rv_currency || 'ILS',
    date: toDateTimeLocalValue(props.rv_date, receipt.createdTime),
    group: props.rv_group || 'General',
    notes: props.rv_notes || '',
    status: normalizeStatus(props.rv_status),
  });
  const currentStatus = normalizeStatus(props.rv_status);
  const amountValid = isFinite(parseFloat(editForm.amount)) && parseFloat(editForm.amount) > 0;

  async function handleSaveEdit() {
    if (!amountValid) return;
    setSaving(true);
    try {
      await updateReceiptMetadata(receipt.id, editForm);
      setEditing(false);
      onUpdate();
    } catch (err) {
      console.error('Update failed:', err);
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!fullscreenImage) return;
    function onKey(e) {
      if (e.key === 'Escape') setFullscreenImage(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreenImage]);

  if (fullscreenImage) {
    return (
      <div className="fullscreen-image-overlay" onClick={() => setFullscreenImage(false)}>
        <button
          className="fullscreen-close"
          onClick={(e) => { e.stopPropagation(); setFullscreenImage(false); }}
          aria-label="Close"
        >
          <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
        {receipt.imageData && <img src={receipt.imageData} alt="Receipt" className="fullscreen-image" onClick={(e) => e.stopPropagation()} />}
        <div className="fullscreen-hint" onClick={() => setFullscreenImage(false)}>{t('modal.cancel')}</div>
      </div>
    );
  }

  if (editing) {
    return (
      <div className="modal-overlay" onClick={onClose}>
        <div className="receipt-detail-modal" onClick={(e) => e.stopPropagation()}>
          <button className="modal-close" onClick={onClose}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>

          <h2 className="modal-title">{t('modal.edit_receipt')}</h2>

          <div className="modal-edit-form">
            <div className="form-field">
              <label>{t('modal.merchant')}</label>
              <input value={editForm.merchant} onChange={(e) => setEditForm({ ...editForm, merchant: e.target.value })} placeholder={t('modal.merchant_placeholder')} />
            </div>
            <div className="form-field">
              <label>{t('modal.datetime')}</label>
              <input
                type="datetime-local"
                value={editForm.date}
                max={nowLocalISO()}
                onChange={(e) => setEditForm({ ...editForm, date: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label>{t('modal.amount')}</label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                required
                value={editForm.amount}
                onChange={(e) => setEditForm({ ...editForm, amount: e.target.value })}
                placeholder="0.00"
              />
              {!amountValid && <span className="field-hint-error">{t('modal.amount_required')}</span>}
            </div>
            <div className="form-field">
              <label>{t('modal.currency')}</label>
              <CurrencySelect
                value={editForm.currency}
                onChange={(code) => setEditForm({ ...editForm, currency: code })}
              />
            </div>
            <div className="form-field">
              <label>{t('modal.group')}</label>
              <GroupSelect
                value={editForm.group}
                onChange={(name) => setEditForm({ ...editForm, group: name })}
              />
            </div>
            <div className="form-field">
              <label>{t('modal.status')}</label>
              <StatusSelect
                value={editForm.status}
                onChange={(s) => setEditForm({ ...editForm, status: s })}
              />
            </div>
          </div>

          <div className="modal-actions">
            <button className="btn-modal-secondary" onClick={() => setEditing(false)}>{t('modal.cancel')}</button>
            <button className="btn-modal-primary" onClick={handleSaveEdit} disabled={saving || !amountValid}>
              {saving ? t('modal.saving') : t('modal.save_changes')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="receipt-detail-modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>

        <h2 className="modal-title">{props.rv_merchant || ''}</h2>

        <div className="modal-image-wrap" onClick={() => setFullscreenImage(true)} style={{ cursor: 'pointer' }}>
          {receipt.imageData && <img src={receipt.imageData} alt="Receipt" className="modal-image" />}
          <div className="image-expand-hint">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
            {t('modal.tap_expand')}
          </div>
        </div>

        <div className="modal-details">
          <div className="modal-detail-row">
            <svg className="modal-detail-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l1-5h16l1 5"/><path d="M5 9v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9"/><path d="M9 21v-6h6v6"/></svg>
            <span>{props.rv_merchant || '—'}</span>
          </div>
          <div className="modal-detail-row">
            <svg className="modal-detail-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <span>{formatReceiptDate(props.rv_date, receipt.createdTime, locale)}</span>
          </div>
          <div className="modal-detail-row">
            <svg className="modal-detail-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M14.5 9a3 3 0 0 0-2.5-1.2c-1.5 0-2.7.9-2.7 2.1 0 1.2 1.1 1.8 2.7 2.1 1.6.3 2.7.9 2.7 2.1 0 1.2-1.2 2.1-2.7 2.1A3 3 0 0 1 9.5 15"/><line x1="12" y1="6" x2="12" y2="7.8"/><line x1="12" y1="16.2" x2="12" y2="18"/></svg>
            <span>{cur.symbol}{props.rv_amount || '—'}</span>
          </div>
          <div className="modal-detail-row">
            <svg className="modal-detail-icon" style={{ color: getGroupColor(props.rv_group || 'General') }} viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>
            <span style={{ color: getGroupColor(props.rv_group || 'General'), fontWeight: 500 }}>{props.rv_group || 'General'}</span>
          </div>
          <div className="modal-detail-row">
            <svg className="modal-detail-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 12l2 2 4-4"/><circle cx="12" cy="12" r="9"/></svg>
            <span
              className="status-chip on"
              style={{
                background: statusColor(currentStatus),
                color: '#fff',
                borderColor: statusColor(currentStatus),
              }}
            >
              {t(`status.${currentStatus}`)}
            </span>
          </div>
        </div>

        <div className="modal-actions">
          <button className="btn-modal-primary" onClick={onDownload}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            {t('modal.download_image')}
          </button>
          <button className="btn-modal-secondary" onClick={(e) => { e.stopPropagation(); setEditing(true); }}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            {t('modal.edit')}
          </button>
          <button
            className="btn-modal-trash"
            onClick={(e) => { e.stopPropagation(); setConfirmDelete(true); }}
            aria-label={t('settings.delete')}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </div>
      </div>
      <ConfirmDialog
        open={confirmDelete}
        title={t('modal.delete_title')}
        message={t('modal.delete_msg', { merchant: props.rv_merchant || t('modal.delete_msg_generic') })}
        confirmLabel={t('settings.delete')}
        cancelLabel={t('confirm.cancel')}
        variant="danger"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
