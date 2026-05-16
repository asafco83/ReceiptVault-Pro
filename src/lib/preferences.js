import { saveSettings, fetchSettings } from './drive-api.js';

const PREFS_KEY = 'rv_prefs';
const GROUPS_KEY = 'rv_groups';
const LANG_KEY = 'rv_lang';

const DEFAULT_PREFS = {
  latestCount: 3,
};

let syncEnabled = false;
let syncTimer = null;

function snapshot() {
  return {
    prefs: read(PREFS_KEY, {}),
    groups: read(GROUPS_KEY, null),
    lang: (() => { try { return localStorage.getItem(LANG_KEY); } catch { return null; } })(),
  };
}

function scheduleSync() {
  if (!syncEnabled) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    saveSettings(snapshot()).catch(() => {});
  }, 600);
}

export function scheduleLangSync() { scheduleSync(); }

export async function bootSettingsSync() {
  syncEnabled = false;
  try {
    const remote = await fetchSettings();
    if (remote && typeof remote === 'object') {
      // Merge remote into localStorage if local is "empty/default".
      const localPrefs = read(PREFS_KEY, null);
      if (remote.prefs && (localPrefs == null || Object.keys(localPrefs).length === 0)) {
        write(PREFS_KEY, remote.prefs);
      }
      const localGroups = read(GROUPS_KEY, null);
      if (Array.isArray(remote.groups) && remote.groups.length && !localGroups) {
        write(GROUPS_KEY, remote.groups);
      }
      if (remote.lang && !localStorage.getItem(LANG_KEY)) {
        try { localStorage.setItem(LANG_KEY, remote.lang); } catch {}
      }
    }
  } catch {}
  syncEnabled = true;
  // Push the merged state once so the remote always reflects the latest.
  scheduleSync();
}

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

export function getPrefs() {
  return { ...DEFAULT_PREFS, ...read(PREFS_KEY, {}) };
}

export function setPref(name, value) {
  const next = { ...getPrefs(), [name]: value };
  write(PREFS_KEY, next);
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
  scheduleSync();
  return next;
}

export function removeGroup(name) {
  if (name === 'General') return getGroups();
  const next = getGroups().filter((g) => g.name !== name);
  write(GROUPS_KEY, next);
  scheduleSync();
  return next;
}

export function setGroupColor(name, color) {
  const next = getGroups().map((g) => g.name === name ? { ...g, color } : g);
  write(GROUPS_KEY, next);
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
  scheduleSync();
  return next;
}
