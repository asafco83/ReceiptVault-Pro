import { CONFIG } from '../config.js';

const FOLDER_CACHE_KEY = 'rv_folder_id';
const SETTINGS_FILE_NAME = 'rv-settings.json';
const SETTINGS_CACHE_KEY = 'rv_settings_file_id';
const THUMB_DATA_KEY_PREFIX = 'rv_thumb_';

function gapi() {
  if (!window.gapi?.client?.drive) {
    throw new Error('Google Drive API not initialized');
  }
  return window.gapi;
}

function accessToken() {
  const t = window.gapi?.client?.getToken();
  return t?.access_token || null;
}

// Singleton promise to prevent concurrent folder creation (race condition → duplicate folders).
let _folderPromise = null;

async function _getOrCreateAppFolderImpl() {
  const cached = localStorage.getItem(FOLDER_CACHE_KEY);
  if (cached) {
    // Validate that the folder still exists.
    try {
      const res = await gapi().client.drive.files.get({ fileId: cached, fields: 'id, trashed' });
      if (res.result && !res.result.trashed) return cached;
    } catch {
      localStorage.removeItem(FOLDER_CACHE_KEY);
    }
  }
  const q = `name = '${CONFIG.APP_FOLDER.replace(/'/g, "\\'")}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const list = await gapi().client.drive.files.list({
    q,
    spaces: 'drive',
    fields: 'files(id, name)',
    pageSize: 10,
  });
  let folderId = list.result.files?.[0]?.id;
  if (!folderId) {
    const create = await gapi().client.drive.files.create({
      resource: {
        name: CONFIG.APP_FOLDER,
        mimeType: 'application/vnd.google-apps.folder',
      },
      fields: 'id',
    });
    folderId = create.result.id;
  }
  localStorage.setItem(FOLDER_CACHE_KEY, folderId);
  return folderId;
}

async function getOrCreateAppFolder() {
  if (!_folderPromise) {
    _folderPromise = _getOrCreateAppFolderImpl().finally(() => {
      _folderPromise = null;
    });
  }
  return _folderPromise;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function multipartUpload({ folderId, filename, mimeType, body, appProperties }) {
  const boundary = '-------rv_boundary_' + Math.random().toString(36).slice(2);
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelim = `\r\n--${boundary}--`;

  const metadata = {
    name: filename,
    parents: [folderId],
    mimeType,
    ...(appProperties ? { appProperties } : {}),
  };

  const bodyB64 = await blobToBase64(body);
  const base64Data = bodyB64.split(',')[1];

  const multipartRequestBody =
    delimiter +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) +
    delimiter +
    `Content-Type: ${mimeType}\r\n` +
    'Content-Transfer-Encoding: base64\r\n\r\n' +
    base64Data +
    closeDelim;

  const res = await gapi().client.request({
    path: '/upload/drive/v3/files',
    method: 'POST',
    params: { uploadType: 'multipart', fields: 'id, name, createdTime, appProperties' },
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: multipartRequestBody,
  });
  return res.result;
}

async function multipartUpdate({ fileId, body, mimeType, metadata }) {
  const boundary = '-------rv_boundary_' + Math.random().toString(36).slice(2);
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelim = `\r\n--${boundary}--`;

  const bodyB64 = await blobToBase64(body);
  const base64Data = bodyB64.split(',')[1];

  const multipartRequestBody =
    delimiter +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata || {}) +
    delimiter +
    `Content-Type: ${mimeType}\r\n` +
    'Content-Transfer-Encoding: base64\r\n\r\n' +
    base64Data +
    closeDelim;

  const res = await gapi().client.request({
    path: `/upload/drive/v3/files/${encodeURIComponent(fileId)}`,
    method: 'PATCH',
    params: { uploadType: 'multipart', fields: 'id, name, modifiedTime' },
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: multipartRequestBody,
  });
  return res.result;
}

function thumbCacheKey(fileId) { return THUMB_DATA_KEY_PREFIX + fileId; }

async function fetchAsDataUrl(url) {
  const token = accessToken();
  const res = await fetch(url, {
    headers: { Authorization: 'Bearer ' + token },
  });
  if (!res.ok) throw new Error('Failed to fetch ' + url + ' (' + res.status + ')');
  const blob = await res.blob();
  return await blobToBase64(blob);
}

export async function uploadReceipt(imageBlob, metadata) {
  const folderId = await getOrCreateAppFolder();
  const safeAmount = (metadata.amount ?? '').toString().replace(/[^0-9.\-]/g, '');
  const safeGroup = (metadata.group || 'General').replace(/[^A-Za-z0-9_\-]/g, '_');
  const datePart = (metadata.date || new Date().toISOString()).replace(/[:]/g, '-');
  const filename = `${datePart}_${safeGroup}_${safeAmount}${metadata.currency || ''}.jpg`;

  const result = await multipartUpload({
    folderId,
    filename,
    mimeType: imageBlob.type || 'image/jpeg',
    body: imageBlob,
    appProperties: {
      rv_date: metadata.date || '',
      rv_amount: String(metadata.amount ?? ''),
      rv_currency: metadata.currency || '',
      rv_merchant: metadata.merchant || '',
      rv_group: metadata.group || 'General',
      rv_notes: metadata.notes || '',
    },
  });

  // Cache the image thumbnail for offline display
  try {
    const dataUrl = await blobToBase64(imageBlob);
    localStorage.setItem(thumbCacheKey(result.id), dataUrl);
  } catch {}

  return result;
}

export async function listReceipts() {
  const folderId = await getOrCreateAppFolder();
  const files = [];
  let pageToken = null;
  do {
    const res = await gapi().client.drive.files.list({
      q: `'${folderId}' in parents and trashed = false and mimeType contains 'image/'`,
      orderBy: 'createdTime desc',
      pageSize: 200,
      pageToken: pageToken || undefined,
      fields: 'nextPageToken, files(id, name, createdTime, mimeType, appProperties, thumbnailLink)',
    });
    files.push(...(res.result.files || []));
    pageToken = res.result.nextPageToken || null;
  } while (pageToken);

  // Hydrate cached thumbnails (from localStorage) so list renders instantly.
  for (const f of files) {
    try {
      const cached = localStorage.getItem(thumbCacheKey(f.id));
      if (cached) f.imageData = cached;
    } catch {}
  }

  // Kick off background fetch of any missing thumbnails (do not await).
  void (async () => {
    for (const f of files) {
      if (f.imageData || !f.thumbnailLink) continue;
      try {
        const dataUrl = await fetchAsDataUrl(f.thumbnailLink + '=s400');
        localStorage.setItem(thumbCacheKey(f.id), dataUrl);
        f.imageData = dataUrl;
      } catch {
        // ignore
      }
    }
  })();

  return { files, nextPageToken: null };
}

export async function getReceiptBlob(fileId) {
  const token = accessToken();
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
  const res = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
  if (!res.ok) throw new Error('Failed to download receipt');
  return await res.blob();
}

export async function deleteReceipt(fileId) {
  await gapi().client.drive.files.delete({ fileId });
  try { localStorage.removeItem(thumbCacheKey(fileId)); } catch {}
}

export async function updateReceiptMetadata(fileId, metadata) {
  await gapi().client.drive.files.update({
    fileId,
    fields: 'id, appProperties',
    resource: {
      appProperties: {
        rv_date: metadata.date || '',
        rv_amount: String(metadata.amount ?? ''),
        rv_currency: metadata.currency || '',
        rv_merchant: metadata.merchant || '',
        rv_group: metadata.group || 'General',
        rv_notes: metadata.notes || '',
      },
    },
  });
}

export async function renameGroupOnReceipts(oldName, newName) {
  const { files } = await listReceipts();
  for (const f of files) {
    if (f.appProperties?.rv_group === oldName) {
      try {
        await gapi().client.drive.files.update({
          fileId: f.id,
          fields: 'id, appProperties',
          resource: {
            appProperties: { ...f.appProperties, rv_group: newName },
          },
        });
      } catch (e) {
        console.warn('Failed to rename group on', f.id, e);
      }
    }
  }
}

/* ---------- Settings sync ---------- */

async function getOrCreateSettingsFile() {
  const cached = localStorage.getItem(SETTINGS_CACHE_KEY);
  if (cached) {
    try {
      const res = await gapi().client.drive.files.get({ fileId: cached, fields: 'id, trashed' });
      if (res.result && !res.result.trashed) return cached;
    } catch {
      localStorage.removeItem(SETTINGS_CACHE_KEY);
    }
  }
  const folderId = await getOrCreateAppFolder();
  const list = await gapi().client.drive.files.list({
    q: `'${folderId}' in parents and name = '${SETTINGS_FILE_NAME}' and trashed = false`,
    fields: 'files(id, name)',
    pageSize: 5,
  });
  let id = list.result.files?.[0]?.id;
  if (!id) {
    const created = await multipartUpload({
      folderId,
      filename: SETTINGS_FILE_NAME,
      mimeType: 'application/json',
      body: new Blob([JSON.stringify({})], { type: 'application/json' }),
    });
    id = created.id;
  }
  localStorage.setItem(SETTINGS_CACHE_KEY, id);
  return id;
}

export async function fetchSettings() {
  try {
    const fileId = await getOrCreateSettingsFile();
    const blob = await getReceiptBlob(fileId);
    const text = await blob.text();
    return JSON.parse(text || '{}');
  } catch (e) {
    console.warn('Failed to fetch settings:', e);
    return null;
  }
}

let saveQueue = Promise.resolve();
let pendingSettings = null;

export function saveSettings(settings) {
  pendingSettings = settings;
  saveQueue = saveQueue.then(async () => {
    if (!pendingSettings) return;
    const toSave = pendingSettings;
    pendingSettings = null;
    try {
      const fileId = await getOrCreateSettingsFile();
      const body = new Blob([JSON.stringify(toSave)], { type: 'application/json' });
      await multipartUpdate({ fileId, body, mimeType: 'application/json', metadata: {} });
    } catch (e) {
      console.warn('Failed to save settings:', e);
    }
  });
  return saveQueue;
}
