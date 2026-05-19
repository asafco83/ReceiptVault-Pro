import { CONFIG } from '../config.js';
import { DEFAULT_STATUS, normalizeStatus } from './status.js';

/**
 * Build a Drive filename for a receipt. Keeps Unicode (Hebrew, etc.) and
 * only strips characters that are illegal in filenames on Drive / Windows.
 *
 * Format: date_group_merchant_amountcurrency.jpg
 * When merchant is empty/missing, the merchant segment AND its leading
 * underscore are dropped so we never produce "..__amount..".
 */
function buildReceiptFilename({ date, group, merchant, amount, currency }) {
  const sanitize = (s) =>
    String(s ?? '')
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, '') // strip filename-illegal
      .replace(/\s+/g, ' ')                  // collapse whitespace
      .trim();
  const datePart = (date || new Date().toISOString()).replace(/:/g, '-');
  const groupPart = sanitize(group) || 'General';
  const merchantPart = sanitize(merchant);
  const amountPart = String(amount ?? '').replace(/[^0-9.\-]/g, '');
  const curPart = sanitize(currency);
  const middle = merchantPart ? `${groupPart}_${merchantPart}` : groupPart;
  return `${datePart}_${middle}_${amountPart}${curPart}.jpg`;
}

export { buildReceiptFilename };

const FOLDER_CACHE_KEY = 'rv_folder_id';
const SETTINGS_FILE_NAME = 'rv-settings.json';
const SETTINGS_CACHE_KEY = 'rv_settings_file_id';

/* ---------- IndexedDB image cache ---------- */
const IDB_NAME = 'rv_image_cache';
const IDB_STORE = 'images';
const IDB_VERSION = 1;

let _idb = null;

function openImageCacheDB() {
  if (_idb) return Promise.resolve(_idb);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => {
      _idb = req.result;
      resolve(_idb);
    };
    req.onerror = () => reject(req.error);
  });
}

async function getCachedImage(fileId) {
  try {
    const db = await openImageCacheDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(fileId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function setCachedImage(fileId, dataUrl) {
  try {
    const db = await openImageCacheDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(dataUrl, fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) {
    console.warn('Failed to cache image:', e);
  }
}

async function removeCachedImage(fileId) {
  try {
    const db = await openImageCacheDB();
    await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
}

/* ---------- Google API helpers ---------- */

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

async function fetchAsDataUrl(url) {
  const token = accessToken();
  const res = await fetch(url, {
    headers: { Authorization: 'Bearer ' + token },
  });
  if (!res.ok) throw new Error('Failed to fetch ' + url + ' (' + res.status + ')');
  const blob = await res.blob();
  return await blobToBase64(blob);
}

/* ---------- Receipts ---------- */

export async function uploadReceipt(imageBlob, metadata) {
  const folderId = await getOrCreateAppFolder();
  const filename = buildReceiptFilename({
    date: metadata.date,
    group: metadata.group,
    merchant: metadata.merchant,
    amount: metadata.amount,
    currency: metadata.currency,
  });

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
      rv_status: normalizeStatus(metadata.status) || DEFAULT_STATUS,
    },
  });

  // Cache the full-quality image in IndexedDB for display on this device
  try {
    const dataUrl = await blobToBase64(imageBlob);
    await setCachedImage(result.id, dataUrl);
  } catch (e) {
    console.warn('Failed to cache upload image:', e);
  }

  return result;
}

export async function listReceipts({ onThumbnailsReady } = {}) {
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

  // Hydrate cached images from IndexedDB so list renders instantly.
  let hasMissing = false;
  for (const f of files) {
    const cached = await getCachedImage(f.id);
    if (cached) {
      f.imageData = cached;
    } else {
      hasMissing = true;
    }
  }

  // Kick off background fetch of any missing images.
  // When done, invoke the callback so the UI can re-render with images.
  if (hasMissing) {
    void (async () => {
      let fetched = 0;
      for (const f of files) {
        if (f.imageData) continue;
        try {
          let dataUrl = null;
          // Try thumbnailLink first (fast, lower resolution).
          if (f.thumbnailLink) {
            try {
              dataUrl = await fetchAsDataUrl(f.thumbnailLink + '=s400');
            } catch {
              // thumbnailLink often fails on mobile due to CORS; fall through.
            }
          }
          // Fallback: download the full image via Drive API (always works).
          if (!dataUrl) {
            const blob = await getReceiptBlob(f.id);
            dataUrl = await blobToBase64(blob);
          }
          if (dataUrl) {
            await setCachedImage(f.id, dataUrl);
            f.imageData = dataUrl;
            fetched++;
            // Notify progressively so images appear as they load.
            if (fetched % 3 === 0 && typeof onThumbnailsReady === 'function') {
              onThumbnailsReady([...files]);
            }
          }
        } catch {
          // ignore individual failures
        }
      }
      if (fetched > 0 && typeof onThumbnailsReady === 'function') {
        onThumbnailsReady([...files]);
      }
    })();
  }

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
  await removeCachedImage(fileId);
}

export async function updateReceiptMetadata(fileId, metadata) {
  // Rebuild the filename from the new metadata so the file on Drive stays
  // in sync with the displayed data (Drive folder otherwise drifts forever).
  const name = buildReceiptFilename({
    date: metadata.date,
    group: metadata.group,
    merchant: metadata.merchant,
    amount: metadata.amount,
    currency: metadata.currency,
  });
  await gapi().client.drive.files.update({
    fileId,
    fields: 'id, name, appProperties',
    resource: {
      name,
      appProperties: {
        rv_date: metadata.date || '',
        rv_amount: String(metadata.amount ?? ''),
        rv_currency: metadata.currency || '',
        rv_merchant: metadata.merchant || '',
        rv_group: metadata.group || 'General',
        rv_notes: metadata.notes || '',
        rv_status: normalizeStatus(metadata.status),
      },
    },
  });
}

/**
 * Patch just the status on a receipt — used for bulk apply. Drive's
 * appProperties update is a merge, so omitting other keys preserves them.
 */
export async function updateReceiptStatus(fileId, status) {
  await gapi().client.drive.files.update({
    fileId,
    fields: 'id, appProperties',
    resource: {
      appProperties: { rv_status: normalizeStatus(status) },
    },
  });
}

export async function renameGroupOnReceipts(oldName, newName) {
  const folderId = await getOrCreateAppFolder();
  // Lightweight query — only fetch files with appProperties, no image loading.
  const res = await gapi().client.drive.files.list({
    q: `'${folderId}' in parents and trashed = false and mimeType contains 'image/'`,
    pageSize: 1000,
    fields: 'files(id, appProperties)',
  });
  const files = res.result.files || [];
  for (const f of files) {
    if (f.appProperties?.rv_group !== oldName) continue;
    const p = f.appProperties || {};
    const nextProps = { ...p, rv_group: newName };
    // Rebuild filename from the new (post-rename) metadata so the Drive
    // folder reflects the change just like an edit-modal save would.
    const name = buildReceiptFilename({
      date: nextProps.rv_date,
      group: nextProps.rv_group,
      merchant: nextProps.rv_merchant,
      amount: nextProps.rv_amount,
      currency: nextProps.rv_currency,
    });
    try {
      await gapi().client.drive.files.update({
        fileId: f.id,
        fields: 'id, name, appProperties',
        resource: { name, appProperties: nextProps },
      });
    } catch (e) {
      console.warn('Failed to rename group on', f.id, e);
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
    console.warn('[RV] fetchSettings failed:', e);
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
      console.warn('[RV] saveSettings failed:', e);
    }
  });
  return saveQueue;
}
