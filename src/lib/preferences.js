import { saveSettings, fetchSettings } from './drive-api.js';

const PREFS_KEY = 'rv_prefs';
const GROUPS_KEY = 'rv_groups';
const LANG_KEY = 'rv_lang';
const MODIFIED_KEY = 'rv_settings_ts';

const DEFAULT_PREFS = {
  latestCount: 3,
  cameraMode: 'native', // 'native' (best quality) | 'live' (in-app preview with overlays)
};

let syncEnabled = false;
let syncTimer = null;

// Listeners notified when remote settings are applied to local.
const _syncListeners = new Set();

export function onSettingsSynced(fn) {
  _syncListeners.add(fn);
  return () => _syncListeners.delete(fn);
}

function _notifySyncListeners() {
  for (const fn of _syncListeners) {
    try { fn(); } catch {}
  }
}

/* ---------- Timestamp helpers ---------- */

function getLocalTimestamp() {
  try {
    return Number(localStorage.getItem(MODIFIED_KEY)) || 0;
  } catch {
    return 0;
  }
}

function setLocalTimestamp(ts) {
  try { localStorage.setItem(MODIFIED_KEY, String(ts)); } catch {}
}

function touchTimestamp() {
  const ts = Date.now();
  setLocalTimestamp(ts);
  return ts;
}

/* ---------- Snapshot & sync ---------- */

function snapshot() {
  return {
    prefs: getPrefs(),
    groups: getGroups(),
    lang: (() => { try { return localStorage.getItem(LANG_KEY); } catch { return null; } })(),
    lastModified: getLocalTimestamp(),
  };
}

function scheduleSync() {
  if (!syncEnabled) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    const data = snapshot();
    saveSettings(data).catch((e) => console.warn('[RV] Settings sync failed:', e));
  }, 600);
}

export function scheduleLangSync() { scheduleSync(); }

/**
 * On login, compare timestamps:
 *   - Remote newer → apply remote to local
 *   - Local newer  → push local to remote
 *   - Equal        → no-op, just enable sync
 *
 * This makes the Drive file the single source of truth;
 * whichever device wrote last always wins.
 */
export async function bootSettingsSync() {
  syncEnabled = false;
  let changed = false;
  try {
    const remote = await fetchSettings();
    if (remote && typeof remote === 'object') {
      const remoteTs = Number(remote.lastModified) || 0;
      const localTs = getLocalTimestamp();

      if (remoteTs > localTs) {
        // Remote is newer → apply remote to local.
        if (remote.prefs && Object.keys(remote.prefs).length > 0) {
          write(PREFS_KEY, remote.prefs);
        }
        if (Array.isArray(remote.groups) && remote.groups.length > 0) {
          write(GROUPS_KEY, remote.groups);
        }
        if (remote.lang) {
          try { localStorage.setItem(LANG_KEY, remote.lang); } catch {}
        }
        setLocalTimestamp(remoteTs);
        changed = true;
      }
      // If local is newer (or equal), scheduleSync below will push local to remote.
    }
  } catch (e) {
    console.warn('[RV] bootSettingsSync error:', e);
  }
  syncEnabled = true;
  // Always push current state so remote stays up-to-date
  // (handles the case where local is newer than remote).
  scheduleSync();
  if (changed) {
    _notifySyncListeners();
  }
}

/* ---------- Constants ---------- */

export const GROUP_COLORS = [
  '#4f46e5', // indigo (primary)
  '#0ea5e9', // sky
  '#10b981', // emerald
  '#f59e0b', // amber
  '#ef4444', // red
  '#ec4899', // pink
  '#8b5cf6', // violet
  '#14b8a6', // teal
  '#6b7280', // gray
];

const DEFAULT_GROUPS = [{ name: 'General', color: '#4f46e5' }];

/* ---------- Storage helpers ---------- */

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function normalize(list) {
  if (!Array.isArray(list) || list.length === 0) return [...DEFAULT_GROUPS];
  const normalized = list.map((entry, i) => {
    if (typeof entry === 'string') {
      return { name: entry, color: GROUP_COLORS[i % GROUP_COLORS.length] };
    }
    return {
      name: entry?.name || 'Group',
      color: entry?.color || GROUP_COLORS[i % GROUP_COLORS.length],
    };
  });
  if (!normalized.some((g) => g.name === 'General')) {
    normalized.unshift({ name: 'General', color: '#4f46e5' });
  }
  return normalized;
}

/* ---------- Public API ---------- */

export function getPrefs() {
  return { ...DEFAULT_PREFS, ...read(PREFS_KEY, {}) };
}

export function setPref(name, value) {
  const next = { ...getPrefs(), [name]: value };
  write(PREFS_KEY, next);
  touchTimestamp();
  scheduleSync();
  return next;
}

export function getGroups() {
  return normalize(read(GROUPS_KEY, null));
}

export function getGroupNames() {
  return getGroups().map((g) => g.name);
}

export function getGroupColor(name) {
  const group = getGroups().find((g) => g.name === name);
  return group?.color || '#6b7280';
}

export function addGroup(name) {
  const trimmed = name.trim();
  if (!trimmed) return getGroups();
  const groups = getGroups();
  if (groups.some((g) => g.name.toLowerCase() === trimmed.toLowerCase())) return groups;
  const color = GROUP_COLORS[groups.length % GROUP_COLORS.length];
  const next = [...groups, { name: trimmed, color }];
  write(GROUPS_KEY, next);
  touchTimestamp();
  scheduleSync();
  return next;
}

export function removeGroup(name) {
  if (name === 'General') return getGroups();
  const next = getGroups().filter((g) => g.name !== name);
  write(GROUPS_KEY, next);
  touchTimestamp();
  scheduleSync();
  return next;
}

export function setGroupColor(name, color) {
  const next = getGroups().map((g) => g.name === name ? { ...g, color } : g);
  write(GROUPS_KEY, next);
  touchTimestamp();
  scheduleSync();
  return next;
}

export function renameGroup(oldName, newName) {
  const trimmed = newName.trim();
  if (!trimmed || oldName === 'General') return getGroups();
  const groups = getGroups();
  if (groups.some((g) => g.name.toLowerCase() === trimmed.toLowerCase() && g.name !== oldName)) {
    return groups;
  }
  const next = groups.map((g) => g.name === oldName ? { ...g, name: trimmed } : g);
  write(GROUPS_KEY, next);
  touchTimestamp();
  scheduleSync();
  return next;
}
