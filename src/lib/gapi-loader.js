import { CONFIG } from '../config.js';

let gapiLoaded = false;
let gisLoaded = false;
let tokenClient = null;
let onAuthCallback = null;

function waitForScript(checkFn, timeout = 15000) {
  return new Promise((resolve, reject) => {
    if (checkFn()) return resolve();
    const start = Date.now();
    const interval = setInterval(() => {
      if (checkFn()) {
        clearInterval(interval);
        resolve();
      } else if (Date.now() - start > timeout) {
        clearInterval(interval);
        reject(new Error('Script load timeout'));
      }
    }, 100);
  });
}

export async function initGapi() {
  await waitForScript(() => typeof window.gapi !== 'undefined');
  await new Promise((resolve) => window.gapi.load('client', resolve));
  await window.gapi.client.init({});
  await window.gapi.client.load('drive', 'v3');
  gapiLoaded = true;
}

export async function initGis() {
  await waitForScript(() => typeof window.google !== 'undefined' && !!window.google.accounts);
  tokenClient = window.google.accounts.oauth2.initTokenClient({
    client_id: CONFIG.GOOGLE_CLIENT_ID,
    scope: CONFIG.DRIVE_SCOPES,
    callback: (response) => {
      if (response.error) {
        console.error('Token error:', response.error);
        return;
      }
      if (onAuthCallback) onAuthCallback(response);
    },
  });
  gisLoaded = true;
}

export function requestAccessToken(callback) {
  if (!tokenClient) throw new Error('GIS not initialized');
  onAuthCallback = callback;
  const token = window.gapi.client.getToken();
  if (token === null) {
    tokenClient.requestAccessToken({ prompt: 'consent' });
  } else {
    tokenClient.requestAccessToken({ prompt: '' });
  }
}

export function revokeToken() {
  const token = window.gapi.client.getToken();
  if (token) {
    window.google.accounts.oauth2.revoke(token.access_token);
    window.gapi.client.setToken(null);
  }
}

export function isReady() {
  return gapiLoaded && gisLoaded;
}

export function getAccessToken() {
  const token = window.gapi.client.getToken();
  return token?.access_token || null;
}
