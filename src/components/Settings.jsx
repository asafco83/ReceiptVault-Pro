import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { getPrefs, setPref, getGroups, addGroup, removeGroup, setGroupColor, renameGroup, GROUP_COLORS, onSettingsSynced } from '../lib/preferences.js';
import { renameGroupOnReceipts } from '../lib/drive-api.js';
import ConfirmDialog from './ConfirmDialog.jsx';
import { useLanguage } from '../contexts/LanguageContext.jsx';

const COUNT_OPTIONS = [1, 2, 3, 4, 5];

export default function Settings({ receipts = [], onUpdate }) {
  const { signOut } = useAuth();
  const { t, setting: langSetting, setLangSetting } = useLanguage();
  const [prefs, setPrefs] = useState(getPrefs());
  const [groups, setGroups] = useState(getGroups());
  const [newGroup, setNewGroup] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);
  const [colorPickerFor, setColorPickerFor] = useState(null);
  const [editingGroup, setEditingGroup] = useState(null);
  const [editedName, setEditedName] = useState('');

  // Re-read groups & prefs when remote settings sync completes (new device scenario).
  useEffect(() => {
    return onSettingsSynced(() => {
      setPrefs(getPrefs());
      setGroups(getGroups());
    });
  }, []);

  const groupCounts = useMemo(() => {
    const counts = {};
    for (const r of receipts) {
      const g = r.appProperties?.rv_group || 'General';
      counts[g] = (counts[g] || 0) + 1;
    }
    return counts;
  }, [receipts]);

  function handleLatestChange(e) {
    const value = parseInt(e.target.value, 10);
    setPrefs(setPref('latestCount', value));
  }

  function handleCameraModeChange(e) {
    setPrefs(setPref('cameraMode', e.target.value));
  }

  function handleAddGroup(e) {
    e.preventDefault();
    if (!newGroup.trim()) return;
    setGroups(addGroup(newGroup));
    setNewGroup('');
  }

  function handleRemoveGroup(name) {
    setPendingDelete(name);
  }

  function confirmRemoveGroup() {
    if (!pendingDelete) return;
    setGroups(removeGroup(pendingDelete));
    setPendingDelete(null);
  }

  function handleColorPick(name, color) {
    setGroups(setGroupColor(name, color));
    setColorPickerFor(null);
  }

  function startRename(name) {
    if (name === 'General') return;
    setEditingGroup(name);
    setEditedName(name);
    setColorPickerFor(null);
  }

  async function commitRename() {
    const trimmed = editedName.trim();
    if (!editingGroup || !trimmed || trimmed === editingGroup) {
      setEditingGroup(null);
      return;
    }
    // Update local state first so the UI is responsive.
    setGroups(renameGroup(editingGroup, trimmed));
    setEditingGroup(null);
    // Then update receipts on Drive (best-effort; don't crash if token expired).
    try {
      await renameGroupOnReceipts(editingGroup, trimmed);
      onUpdate?.();  // Refresh receipt list to show new group name.
    } catch (e) {
      console.warn('Failed to rename group on receipts (Drive):', e);
    }
  }

  return (
    <div className="settings-screen">
      <header className="settings-header">
        <div className="settings-title-row">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="settings-title-icon"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
          <h1>{t('settings.title')}</h1>
        </div>
        <p className="settings-subtitle">{t('settings.subtitle')}</p>
      </header>

      <main className="settings-main">
        <section className="settings-card">
          <h2 className="settings-card-title">{t('settings.dashboard')}</h2>
          <div className="settings-row">
            <label htmlFor="latest-count" className="settings-row-label">{t('settings.latest_count')}</label>
            <div className="settings-row-control select-wrap select-wrap-sm">
              <select id="latest-count" value={prefs.latestCount} onChange={handleLatestChange}>
                {COUNT_OPTIONS.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
          </div>
        </section>

        <section className="settings-card">
          <h2 className="settings-card-title">{t('settings.capture')}</h2>
          <div className="settings-row">
            <label htmlFor="camera-mode" className="settings-row-label">{t('settings.camera_mode')}</label>
            <div className="settings-row-control select-wrap select-wrap-sm">
              <select id="camera-mode" value={prefs.cameraMode || 'native'} onChange={handleCameraModeChange}>
                <option value="native">{t('settings.camera_native')}</option>
                <option value="live">{t('settings.camera_live')}</option>
              </select>
            </div>
          </div>
          <p className="settings-hint">{t('settings.camera_hint')}</p>
        </section>

        <section className="settings-card">
          <h2 className="settings-card-title">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
            {t('settings.language')}
          </h2>
          <div className="settings-row">
            <label htmlFor="lang-select" className="settings-row-label">{t('settings.language')}</label>
            <div className="settings-row-control select-wrap select-wrap-sm">
              <select id="lang-select" value={langSetting} onChange={(e) => setLangSetting(e.target.value)}>
                <option value="device">{t('settings.lang_device')}</option>
                <option value="en">{t('settings.lang_en')}</option>
                <option value="he">{t('settings.lang_he')}</option>
              </select>
            </div>
          </div>
        </section>

        <section className="settings-card">
          <h2 className="settings-card-title">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/><line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/></svg>
            {t('settings.my_groups')}
          </h2>

          <form className="group-add-row" onSubmit={handleAddGroup}>
            <input
              type="text"
              placeholder={t('settings.new_group_placeholder')}
              value={newGroup}
              onChange={(e) => setNewGroup(e.target.value)}
              maxLength={32}
            />
            <button type="submit" className="btn-add-group" disabled={!newGroup.trim()}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/><line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/></svg>
              {t('settings.add')}
            </button>
          </form>

          <ul className="group-list">
            {groups.map((g) => {
              const isEditing = editingGroup === g.name;
              return (
                <li key={g.name} className="group-row">
                  <button
                    type="button"
                    className="group-color-swatch"
                    style={{ background: g.color }}
                    onClick={() => setColorPickerFor(colorPickerFor === g.name ? null : g.name)}
                    aria-label={`Change color for ${g.name}`}
                  />
                  {isEditing ? (
                    <input
                      className="group-name-edit"
                      style={{ color: g.color }}
                      value={editedName}
                      autoFocus
                      maxLength={32}
                      onChange={(e) => setEditedName(e.target.value)}
                      onBlur={commitRename}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename();
                        else if (e.key === 'Escape') setEditingGroup(null);
                      }}
                    />
                  ) : (
                    <span className="group-name" style={{ color: g.color }}>{g.name}</span>
                  )}
                  <span className="group-count">{t('settings.count_short')} {groupCounts[g.name] || 0}</span>
                  {g.name !== 'General' ? (
                    <>
                      <button className="btn-edit-group" onClick={() => startRename(g.name)} aria-label={`Rename ${g.name}`}>
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                      </button>
                      <button className="btn-delete-group" onClick={() => handleRemoveGroup(g.name)} aria-label={`Delete ${g.name}`}>
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></svg>
                      </button>
                    </>
                  ) : (
                    <span className="group-locked" aria-label="Default group">
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                    </span>
                  )}
                  {colorPickerFor === g.name && (
                    <div className="group-color-picker" role="dialog">
                      {GROUP_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          className={`color-dot ${g.color === c ? 'selected' : ''}`}
                          style={{ background: c }}
                          onClick={() => handleColorPick(g.name, c)}
                          aria-label={`Set color ${c}`}
                        />
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <button className="btn-logout" onClick={signOut}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
          {t('settings.logout')}
        </button>
      </main>

      <ConfirmDialog
        open={!!pendingDelete}
        title={t('settings.group_delete_title', { name: pendingDelete })}
        message={
          pendingDelete && groupCounts[pendingDelete]
            ? t('settings.group_delete_with_count', { count: groupCounts[pendingDelete], name: pendingDelete })
            : t('settings.group_delete_empty')
        }
        confirmLabel={t('settings.delete')}
        cancelLabel={t('confirm.cancel')}
        variant="danger"
        onConfirm={confirmRemoveGroup}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
