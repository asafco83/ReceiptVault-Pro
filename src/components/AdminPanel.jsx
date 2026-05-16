import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { CONFIG } from '../config.js';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext.jsx';

const DUMMY_USERS = [
  { google_id: 'dummy-1', name: 'Yael Levi', email: 'yael.levi@example.com', status: 'active', date_joined: '2026-02-12' },
  { google_id: 'dummy-2', name: 'Noam Friedman', email: 'noam@example.com', status: 'active', date_joined: '2026-03-04' },
  { google_id: 'dummy-3', name: 'Jane Doe', email: 'jane.doe@example.com', status: 'active', date_joined: '2026-01-22' },
  { google_id: 'dummy-4', name: 'John Smith', email: 'john.smith@example.com', status: 'active', date_joined: '2026-02-28' },
  { google_id: 'dummy-5', name: 'Spam Bot', email: 'bot@spam.com', status: 'banned', date_joined: '2026-01-08' },
  { google_id: 'dummy-6', name: 'Bad Actor', email: 'bad@evil.com', status: 'banned', date_joined: '2026-04-01' },
];

export default function AdminPanel() {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const TABS = [
    { key: 'active', label: t('admin.tab_active') },
    { key: 'banned', label: t('admin.tab_banned') },
  ];
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(null);
  const [tab, setTab] = useState('active');

  const fetchUsers = useCallback(async () => {
    const selfUser = {
      google_id: user.id || 'self',
      name: user.name || 'You',
      email: user.email,
      status: 'active',
      date_joined: '2026-01-01',
    };
    try {
      const res = await fetch(`${CONFIG.API_BASE}/admin.php`, {
        headers: { 'X-Admin-Email': user.email },
      });
      if (!res.ok) throw new Error('Bad response');
      const data = await res.json();
      const fromApi = data.users || [];
      if (fromApi.length === 0) throw new Error('Empty response');
      const hasSelf = fromApi.some((u) => u.email?.toLowerCase() === user.email?.toLowerCase());
      setUsers(hasSelf ? fromApi : [selfUser, ...fromApi]);
    } catch (err) {
      console.warn('Admin API unavailable, using dummy data:', err.message);
      setUsers([selfUser, ...DUMMY_USERS]);
    } finally {
      setLoading(false);
    }
  }, [user.id, user.name, user.email]);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  function applyActionLocally(googleId, action) {
    const nextStatus =
      action === 'ban' ? 'banned' :
      action === 'unban' ? 'active' : null;
    if (!nextStatus) return;
    setUsers((prev) => prev.map((u) => u.google_id === googleId ? { ...u, status: nextStatus } : u));
  }

  async function handleAction(googleId, action) {
    setActionLoading(googleId + action);
    try {
      const res = await fetch(`${CONFIG.API_BASE}/admin.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Email': user.email,
        },
        body: JSON.stringify({ google_id: googleId, action }),
      });
      if (!res.ok) throw new Error('Bad response');
      const data = await res.json();
      if (data.users) setUsers(data.users);
      else applyActionLocally(googleId, action);
    } catch (err) {
      console.warn(`Admin API unavailable, applying ${action} locally:`, err.message);
      applyActionLocally(googleId, action);
    } finally {
      setActionLoading(null);
    }
  }

  const filtered = useMemo(
    () => users.filter((u) => (u.status || 'active') === tab),
    [users, tab]
  );

  function isSuperAdmin(u) {
    return u.email && CONFIG.ADMIN_EMAIL && u.email.toLowerCase() === CONFIG.ADMIN_EMAIL;
  }

  function goTab(target) {
    if (target === 'home') navigate('/', { state: { view: 'home' } });
    else if (target === 'history') navigate('/', { state: { view: 'all' } });
    else if (target === 'settings') navigate('/', { state: { view: 'settings' } });
  }

  return (
    <div className="admin-screen">
      <header className="admin-screen-header">
        <div className="admin-title-row">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="admin-title-icon"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
          <h1>{t('admin.title')}</h1>
        </div>
        <p className="admin-subtitle">{t('admin.subtitle')}</p>

        <div className="admin-tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              className={`admin-tab ${tab === t.key ? 'active' : ''}`}
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>

      <main className="admin-main">
        {loading ? (
          <div className="loading-inline"><div className="spinner-sm" /> {t('admin.loading')}</div>
        ) : filtered.length === 0 ? (
          <div className="empty-state"><p>{tab === 'active' ? t('admin.no_active') : t('admin.no_banned')}</p></div>
        ) : (
          <ul className="user-list">
            {filtered.map((u) => {
              const superAdmin = isSuperAdmin(u);
              return (
                <li key={u.google_id} className="user-card">
                  <div className="user-info">
                    <div className="user-name-row">
                      <strong>{u.name || '—'}</strong>
                      {superAdmin && <span className="user-admin-badge">{t('admin.badge')}</span>}
                    </div>
                    <span className="user-email">{u.email}</span>
                  </div>
                  {!superAdmin && (
                    <div className="user-actions">
                      {tab === 'active' && (
                        <button
                          className="user-action user-action-danger"
                          disabled={actionLoading === u.google_id + 'ban'}
                          onClick={() => handleAction(u.google_id, 'ban')}
                        >
                          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>
                          {t('admin.ban')}
                        </button>
                      )}
                      {tab === 'banned' && (
                        <button
                          className="user-action user-action-success"
                          disabled={actionLoading === u.google_id + 'unban'}
                          onClick={() => handleAction(u.google_id, 'unban')}
                        >
                          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                          {t('admin.unban')}
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </main>

      <nav className="bottom-nav">
        <button className="nav-item" onClick={() => goTab('home')}>
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
          <span>{t('nav.home')}</span>
        </button>
        <button className="nav-item" onClick={() => goTab('history')}>
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2z"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/><line x1="6" y1="12" x2="18" y2="12"/><line x1="6" y1="16" x2="14" y2="16"/></svg>
          <span>{t('nav.receipts')}</span>
        </button>
        <button className="nav-item" onClick={() => goTab('settings')}>
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
          <span>{t('nav.settings')}</span>
        </button>
        {isAdmin && (
          <button className="nav-item active">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
            <span>{t('nav.admin')}</span>
          </button>
        )}
      </nav>
    </div>
  );
}
