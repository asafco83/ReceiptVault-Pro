import { useState, useMemo, useRef, useEffect } from 'react';
import { getReceiptBlob, deleteReceipt, updateReceiptStatus, buildReceiptFilename } from '../lib/drive-api.js';
import { STATUS_VALUES, normalizeStatus, statusColor } from '../lib/status.js';
import StatusSelect from './StatusSelect.jsx';
import { CONFIG } from '../config.js';
import { getGroupNames, getGroupColor } from '../lib/preferences.js';
import ConfirmDialog from './ConfirmDialog.jsx';
import ExpenseInsights from './ExpenseInsights.jsx';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { useLanguage } from '../contexts/LanguageContext.jsx';

function getCurrencyObj(code) {
  return CONFIG.CURRENCIES.find((c) => c.code === code) || { code, symbol: code, country: '' };
}

function formatHistoryDate(dateStr, createdTime, locale = 'en-US') {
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

export default function ReceiptList({ receipts, onUpdate, onSelectReceipt }) {
  const { t, lang } = useLanguage();
  const locale = lang === 'he' ? 'he-IL' : 'en-US';
  const SORT_OPTIONS = [
    { value: 'newest', label: t('history.sort.newest') },
    { value: 'oldest', label: t('history.sort.oldest') },
    { value: 'amount-desc', label: t('history.sort.amount_desc') },
    { value: 'amount-asc', label: t('history.sort.amount_asc') },
  ];
  const [view, setView] = useState('receipts');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [showFilters, setShowFilters] = useState(false);
  const [sort, setSort] = useState('newest');
  const [filterGroup, setFilterGroup] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [filterStatuses, setFilterStatuses] = useState(() => new Set()); // empty = all
  const [applyingStatus, setApplyingStatus] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const bodyRef = useRef(null);

  useEffect(() => {
    const el = bodyRef.current;
    function update() {
      const elScroll = el?.scrollTop ?? 0;
      const winScroll = window.scrollY || document.documentElement.scrollTop || 0;
      setShowBackToTop(elScroll > 120 || winScroll > 120);
    }
    el?.addEventListener('scroll', update, { passive: true });
    window.addEventListener('scroll', update, { passive: true });
    update();
    return () => {
      el?.removeEventListener('scroll', update);
      window.removeEventListener('scroll', update);
    };
  }, [view]);

  function scrollToTop() {
    bodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  const [deleting, setDeleting] = useState(false);

  const groupOptions = useMemo(() => getGroupNames(), []);

  const filtered = useMemo(() => {
    const list = receipts.filter((r) => {
      const props = r.appProperties || {};
      if (filterGroup && (props.rv_group || 'General') !== filterGroup) return false;
      if (dateFrom && props.rv_date < dateFrom) return false;
      if (dateTo && props.rv_date > dateTo) return false;
      const amt = parseFloat(props.rv_amount);
      if (minAmount !== '' && (!isFinite(amt) || amt < parseFloat(minAmount))) return false;
      if (maxAmount !== '' && (!isFinite(amt) || amt > parseFloat(maxAmount))) return false;
      if (filterStatuses.size > 0 && !filterStatuses.has(normalizeStatus(props.rv_status))) return false;
      return true;
    });

    list.sort((a, b) => {
      const aP = a.appProperties || {};
      const bP = b.appProperties || {};
      switch (sort) {
        case 'oldest':
          return new Date(aP.rv_date || a.createdTime) - new Date(bP.rv_date || b.createdTime);
        case 'amount-desc':
          return (parseFloat(bP.rv_amount) || 0) - (parseFloat(aP.rv_amount) || 0);
        case 'amount-asc':
          return (parseFloat(aP.rv_amount) || 0) - (parseFloat(bP.rv_amount) || 0);
        case 'newest':
        default:
          return new Date(bP.rv_date || b.createdTime) - new Date(aP.rv_date || a.createdTime);
      }
    });

    return list;
  }, [receipts, filterGroup, dateFrom, dateTo, minAmount, maxAmount, filterStatuses, sort]);

  function toggleStatusFilter(status) {
    setFilterStatuses((prev) => {
      const next = new Set(prev);
      if (next.has(status)) next.delete(status);
      else next.add(status);
      return next;
    });
  }

  async function handleBulkApplyStatus(newStatus) {
    if (selectedIds.size === 0) return;
    setApplyingStatus(true);
    try {
      for (const id of selectedIds) {
        try { await updateReceiptStatus(id, newStatus); }
        catch (e) { console.error('Status update failed for', id, e); }
      }
      setSelectedIds(new Set());
      setSelectMode(false);
      await onUpdate();
    } finally {
      setApplyingStatus(false);
    }
  }

  function toggleSelectMode() {
    setSelectMode((m) => {
      if (m) setSelectedIds(new Set());
      return !m;
    });
  }

  function toggleSelect(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (selectedIds.size === filtered.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((r) => r.id)));
    }
  }

  async function handleExport() {
    const selected = filtered.filter((r) => selectedIds.has(r.id));
    if (selected.length === 0) return;

    setExporting(true);
    try {
      const zip = new JSZip();
      const csvRows = [['Date', 'Merchant', 'Amount', 'Currency', 'Group', 'Status', 'Notes', 'Filename']];

      for (const receipt of selected) {
        const props = receipt.appProperties || {};
        const filename = buildReceiptFilename({
          date: props.rv_date || 'unknown',
          group: props.rv_group || 'General',
          merchant: props.rv_merchant || '',
          amount: props.rv_amount || '0',
          currency: props.rv_currency || '',
        });

        const blob = await getReceiptBlob(receipt.id);
        zip.file(filename, blob);

        csvRows.push([
          props.rv_date || '',
          props.rv_merchant || '',
          props.rv_amount || '',
          props.rv_currency || '',
          props.rv_group || '',
          normalizeStatus(props.rv_status),
          props.rv_notes || '',
          filename,
        ]);
      }

      const csv = csvRows.map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
      zip.file('receipts_summary.csv', csv);

      const content = await zip.generateAsync({ type: 'blob' });
      saveAs(content, `ReceiptVault_Pro_Export_${new Date().toISOString().split('T')[0]}.zip`);
    } catch (err) {
      console.error('Export failed:', err);
    } finally {
      setExporting(false);
    }
  }

  async function handleConfirmBulkDelete() {
    setDeleting(true);
    for (const id of selectedIds) {
      try {
        await deleteReceipt(id);
      } catch (err) {
        console.error('Delete failed for', id, err);
      }
    }
    setSelectedIds(new Set());
    setSelectMode(false);
    setDeleting(false);
    setConfirmBulkDelete(false);
    onUpdate();
  }

  const allSelected = selectedIds.size > 0 && selectedIds.size === filtered.length;

  const onInsights = view === 'insights';

  return (
    <div className="history-screen">
      <header className="history-header">
        <h1>{t('history.title')}</h1>
        <div className="history-header-actions">
          {!onInsights && (
            <button
              className={`pill-toggle ${selectMode ? 'active' : ''}`}
              onClick={toggleSelectMode}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
              {selectMode ? t('history.done') : t('history.select')}
            </button>
          )}
          <button
            className={`pill-toggle ${showFilters ? 'active' : ''}`}
            onClick={() => setShowFilters((v) => !v)}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>
            {t('history.filter')}
          </button>
        </div>
      </header>

      <div className="history-subheader">
        <div className="sort-control select-wrap select-wrap-sm">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="sort-icon"><path d="M3 6h18"/><path d="M7 12h10"/><path d="M11 18h2"/><path d="M17 3v4"/><polyline points="14 6 17 3 20 6"/></svg>
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <span className="history-count">{t(filtered.length === 1 ? 'history.count_one' : 'history.count_many', { n: filtered.length })}</span>
      </div>

      {showFilters && (
        <section className="filters-card">
          <h3 className="filters-card-title">{t('history.filters')}</h3>
          <div className="filters-grid">
            <div className="form-field">
              <label>{t('history.date_from')}</label>
              <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </div>
            <div className="form-field">
              <label>{t('history.date_to')}</label>
              <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </div>
            <div className="form-field form-field-full">
              <label>{t('history.group')}</label>
              <div className="select-wrap">
                <select value={filterGroup} onChange={(e) => setFilterGroup(e.target.value)}>
                  <option value="">{t('history.all_groups')}</option>
                  {groupOptions.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
            </div>
            <div className="form-field">
              <label>{t('history.min_amount')}</label>
              <input type="number" inputMode="decimal" placeholder="0" value={minAmount}
                onChange={(e) => setMinAmount(e.target.value)} />
            </div>
            <div className="form-field">
              <label>{t('history.max_amount')}</label>
              <input type="number" inputMode="decimal" placeholder="∞" value={maxAmount}
                onChange={(e) => setMaxAmount(e.target.value)} />
            </div>
            <div className="form-field form-field-full">
              <label>{t('history.status')}</label>
              <div className="status-chip-row">
                {STATUS_VALUES.map((s) => {
                  const on = filterStatuses.has(s);
                  return (
                    <button
                      key={s}
                      type="button"
                      className={`status-chip ${on ? 'on' : ''}`}
                      style={{
                        '--status-color': statusColor(s),
                        background: on ? statusColor(s) : 'transparent',
                        color: on ? '#fff' : statusColor(s),
                        borderColor: statusColor(s),
                      }}
                      onClick={() => toggleStatusFilter(s)}
                    >
                      {t(`status.${s}`)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      <div className="receipts-tabs" role="tablist">
        <button
          role="tab"
          aria-selected={view === 'receipts'}
          className={`receipts-tab ${view === 'receipts' ? 'active' : ''}`}
          onClick={() => setView('receipts')}
        >
          {t('history.tab_receipts')}
        </button>
        <button
          role="tab"
          aria-selected={view === 'insights'}
          className={`receipts-tab ${view === 'insights' ? 'active' : ''}`}
          onClick={() => { setView('insights'); setSelectMode(false); setSelectedIds(new Set()); }}
        >
          {t('history.tab_insights')}
        </button>
      </div>

      {!onInsights && selectMode && (
        <div className="select-bar">
          <button className="select-all-btn" onClick={toggleAll} type="button">
            <span className={`radio-circle ${allSelected ? 'checked' : ''}`}>
              {allSelected && (
                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
              )}
            </span>
            {t('history.select_all')}
          </button>
          <div className="select-bar-actions">
            {selectedIds.size > 0 && (
              <StatusSelect
                value={null}
                onChange={(s) => handleBulkApplyStatus(s)}
                placeholder={applyingStatus ? t('history.applying') : t('history.set_status')}
                size="sm"
                disabled={applyingStatus}
              />
            )}
            <button className="btn-export" onClick={handleExport} disabled={exporting || selectedIds.size === 0}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              {exporting ? t('history.exporting') : t('history.export')}
            </button>
            {selectedIds.size > 0 && (
              <button className="btn-delete-inline" onClick={() => setConfirmBulkDelete(true)} aria-label="Delete selected">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></svg>
              </button>
            )}
          </div>
        </div>
      )}

      <div className="history-body" ref={bodyRef}>
        {onInsights ? (
          <ExpenseInsights receipts={filtered} />
        ) : filtered.length === 0 ? (
          <div className="empty-state"><p>{t('history.empty_filter')}</p></div>
        ) : (
          <ul className="history-list">
            {filtered.map((r) => {
              const props = r.appProperties || {};
              const cur = getCurrencyObj(props.rv_currency);
              const isSelected = selectedIds.has(r.id);
              const status = normalizeStatus(props.rv_status);
              return (
                <li
                  key={r.id}
                  className={`history-item status-${status} ${isSelected ? 'selected' : ''}`}
                  style={{ '--status-color': statusColor(status) }}
                  onClick={() => selectMode ? toggleSelect(r.id) : onSelectReceipt?.(r)}
                >
                  <span className="status-bar" aria-label={t(`status.${status}`)} />
                  {selectMode && (
                    <span className={`radio-circle ${isSelected ? 'checked' : ''}`}>
                      {isSelected && (
                        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                      )}
                    </span>
                  )}
                  <div className="history-thumb">
                    {r.imageData ? (
                      <img src={r.imageData} alt="" />
                    ) : (
                      <div className="history-thumb-placeholder">
                        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
                      </div>
                    )}
                  </div>
                  <div className="history-item-info">
                    <strong>{props.rv_merchant || ''}</strong>
                    <span className="history-meta">
                      {formatHistoryDate(props.rv_date, r.createdTime, locale)}
                    </span>
                    <span className="history-group" style={{ color: getGroupColor(props.rv_group || 'General') }}>
                      <span className="history-group-dot" style={{ background: getGroupColor(props.rv_group || 'General') }} />
                      {props.rv_group || 'General'}
                    </span>
                  </div>
                  <div className="history-item-right">
                    <span className="history-amount">{cur.symbol}{props.rv_amount || '—'}</span>
                    {!selectMode && (
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="chevron-icon"><polyline points="9 18 15 12 9 6"/></svg>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {showBackToTop && (
        <button
          className="back-to-top-btn"
          onClick={scrollToTop}
          aria-label="Back to top"
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="18 15 12 9 6 15"/></svg>
        </button>
      )}

      <ConfirmDialog
        open={confirmBulkDelete}
        title={t(selectedIds.size === 1 ? 'history.bulk_delete_title_one' : 'history.bulk_delete_title_many', { n: selectedIds.size })}
        message={t('history.bulk_delete_msg')}
        confirmLabel={t('settings.delete')}
        cancelLabel={t('confirm.cancel')}
        variant="danger"
        busy={deleting}
        onConfirm={handleConfirmBulkDelete}
        onCancel={() => setConfirmBulkDelete(false)}
      />
    </div>
  );
}
