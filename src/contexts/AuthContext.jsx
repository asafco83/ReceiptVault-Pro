import { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { CONFIG } from '../config.js';
import { bootSettingsSync } from '../lib/preferences.js';

const AuthContext = createContext(null);

export function useAuth() {
  return useContext(AuthContext);
}

const USER_KEY = 'rv_user';
const TOKEN_KEY = 'rv_token';

function waitForGlobal(check, timeoutMs = 15000, label = 'global') {
  return new Promise((resolve, reject) => {
    if (check()) return resolve();
    const start = Date.now();
    const interval = setInterval(() => {
      if (check()) {
        clearInterval(interval);
        resolve();
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(interval);
        reject(new Error(`Google ${label} failed to load`));
      }
    }, 80);
  });
}

/**
 * Programmatically (re)inject a Google script. Used as a fallback when the
 * static <script> tags in index.html didn't execute — common in standalone
 * PWAs where the install snapshot of index.html lost its async-defer scripts.
 */
function injectScript(src) {
  return new Promise((resolve, reject) => {
    // If a tag for this src already exists, don't double-load — just wait.
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Failed to fetch ${src}`));
    document.head.appendChild(s);
  });
}

async function ensureGoogleScripts() {
  // Try the static tags first. If they're slow/broken, inject again.
  try {
    await waitForGlobal(() => typeof window.gapi !== 'undefined', 6000, 'gapi (apis.google.com)');
  } catch {
    console.warn('gapi not present after 6s — injecting fallback script tag');
    await injectScript('https://apis.google.com/js/api.js');
    await waitForGlobal(() => typeof window.gapi !== 'undefined', 10000, 'gapi (apis.google.com)');
  }
  try {
    await waitForGlobal(
      () => typeof window.google !== 'undefined' && !!window.google?.accounts?.oauth2,
      6000,
      'gsi (accounts.google.com)',
    );
  } catch {
    console.warn('gsi not present after 6s — injecting fallback script tag');
    await injectScript('https://accounts.google.com/gsi/client');
    await waitForGlobal(
      () => typeof window.google !== 'undefined' && !!window.google?.accounts?.oauth2,
      10000,
      'gsi (accounts.google.com)',
    );
  }
}

function decodeJwt(token) {
  try {
    const payload = token.split('.')[1];
    const decoded = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(decodeURIComponent(escape(decoded)));
  } catch {
    return null;
  }
}

function loadStoredToken() {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const t = JSON.parse(raw);
    if (!t.access_token || !t.expires_at) return null;
    if (Date.now() >= t.expires_at - 30000) return null;
    return t;
  } catch {
    return null;
  }
}

function saveToken(token) {
  try {
    localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  } catch {}
}

function clearToken() {
  try { localStorage.removeItem(TOKEN_KEY); } catch {}
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch { return null; }
  });
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [banned, setBanned] = useState(false);
  const [gapiReady, setGapiReady] = useState(false);
  const [error, setError] = useState(null);
  const tokenClientRef = useRef(null);
  const tokenRef = useRef(loadStoredToken());

  // Recompute admin whenever the user changes.
  useEffect(() => {
    if (!user) { setIsAdmin(false); return; }
    setIsAdmin(!!(CONFIG.ADMIN_EMAIL && user.email?.toLowerCase() === CONFIG.ADMIN_EMAIL));
  }, [user]);

  // Init GAPI + GIS once on mount.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!CONFIG.GOOGLE_CLIENT_ID) {
          throw new Error('Google client ID is not configured.');
        }
        await ensureGoogleScripts();
        await new Promise((resolve) => window.gapi.load('client', resolve));
        await window.gapi.client.init({});
        await window.gapi.client.load('https://www.googleapis.com/discovery/v1/apis/drive/v3/rest');

        if (cancelled) return;

        tokenClientRef.current = window.google.accounts.oauth2.initTokenClient({
          client_id: CONFIG.GOOGLE_CLIENT_ID,
          scope: CONFIG.DRIVE_SCOPES + ' openid email profile',
          callback: () => { /* set per-request */ },
        });

        // If we have a stored, non-expired token, hydrate gapi with it.
        if (tokenRef.current?.access_token) {
          window.gapi.client.setToken({ access_token: tokenRef.current.access_token });
        }

        // If the user is still "signed in" (localStorage) but their access
        // token has expired or is missing, do a silent refresh BEFORE the app
        // tries to use gapi. Otherwise the UI mounts, fires listReceipts with
        // no token, fails silently, and the user sees an empty list until
        // they manually sign out + in.
        const storedUser = (() => {
          try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch { return null; }
        })();
        if (storedUser && !tokenRef.current?.access_token) {
          try {
            await new Promise((resolve, reject) => {
              const timer = setTimeout(() => reject(new Error('silent token timeout')), 8000);
              tokenClientRef.current.callback = (resp) => {
                clearTimeout(timer);
                if (resp.error) return reject(new Error(resp.error_description || resp.error));
                const expiresIn = Number(resp.expires_in || 3600);
                const token = {
                  access_token: resp.access_token,
                  expires_at: Date.now() + expiresIn * 1000,
                  scope: resp.scope,
                };
                tokenRef.current = token;
                saveToken(token);
                window.gapi.client.setToken({ access_token: token.access_token });
                resolve(token);
              };
              tokenClientRef.current.requestAccessToken({ prompt: '' });
            });
          } catch (e) {
            console.warn('Silent token refresh failed; clearing local session:', e?.message || e);
            // Drop the stale user so ProtectedRoute kicks them to /login
            // instead of leaving them on an empty Home screen.
            setUser(null);
            try { localStorage.removeItem(USER_KEY); } catch {}
            clearToken();
            tokenRef.current = null;
          }
        }

        if (cancelled) return;
        setGapiReady(true);
      } catch (e) {
        console.error('Auth init failed:', e);
        if (!cancelled) setError(e.message || 'Google sign-in unavailable.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const requestToken = useCallback((prompt = '') => {
    return new Promise((resolve, reject) => {
      if (!tokenClientRef.current) return reject(new Error('Auth not ready.'));
      tokenClientRef.current.callback = (resp) => {
        if (resp.error) return reject(new Error(resp.error_description || resp.error));
        const expiresIn = Number(resp.expires_in || 3600);
        const token = {
          access_token: resp.access_token,
          expires_at: Date.now() + expiresIn * 1000,
          scope: resp.scope,
        };
        tokenRef.current = token;
        saveToken(token);
        window.gapi.client.setToken({ access_token: token.access_token });
        resolve(token);
      };
      tokenClientRef.current.requestAccessToken({ prompt });
    });
  }, []);

  const fetchProfile = useCallback(async () => {
    // userinfo endpoint
    const token = tokenRef.current?.access_token;
    if (!token) throw new Error('No access token');
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: 'Bearer ' + token },
    });
    if (!res.ok) throw new Error('Failed to load profile');
    const data = await res.json();
    return {
      id: data.sub,
      name: data.name,
      email: data.email,
      picture: data.picture,
    };
  }, []);

  const registerUser = useCallback(async (profile) => {
    try {
      const res = await fetch(`${CONFIG.API_BASE}/status.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          // The server verifies this token with Google to learn who we are.
          Authorization: `Bearer ${tokenRef.current?.access_token || ''}`,
        },
        body: JSON.stringify({ name: profile.name }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.status === 'banned') {
          setBanned(true);
          return false;
        }
      }
    } catch (err) {
      console.warn('User registration endpoint unavailable:', err.message);
    }
    return true;
  }, []);

  const signIn = useCallback(async () => {
    setError(null);
    try {
      // Try silent/select_account first to preserve existing drive.file grant.
      // Only use 'consent' as a fallback for first-time users.
      try {
        await requestToken('');
      } catch {
        await requestToken('consent');
      }
      const profile = await fetchProfile();
      const allowed = await registerUser(profile);
      if (!allowed) {
        setUser(null);
        localStorage.removeItem(USER_KEY);
        return;
      }
      setUser(profile);
      localStorage.setItem(USER_KEY, JSON.stringify(profile));
      bootSettingsSync().catch(() => {});
    } catch (e) {
      console.error('Sign-in failed:', e);
      setError(e.message || 'Sign-in failed.');
    }
  }, [requestToken, fetchProfile, registerUser]);

  const signOut = useCallback(() => {
    // Clear local session but do NOT revoke the token.
    // Revoking destroys the drive.file grant, which makes previously-created
    // Drive files invisible to the next sign-in session (causing duplicate folders).
    if (window.gapi?.client?.setToken) window.gapi.client.setToken(null);
    tokenRef.current = null;
    clearToken();
    setUser(null);
    setIsAdmin(false);
    try { localStorage.removeItem(USER_KEY); } catch {}
  }, []);

  const getAccessToken = useCallback(async () => {
    const cur = tokenRef.current;
    if (cur && Date.now() < cur.expires_at - 30000) return cur.access_token;
    const refreshed = await requestToken(''); // silent if possible
    return refreshed.access_token;
  }, [requestToken]);

  // Re-hydrate user on mount when token is valid.
  useEffect(() => {
    if (!gapiReady) return;
    if (user || !tokenRef.current) return;
    (async () => {
      try {
        const profile = await fetchProfile();
        const allowed = await registerUser(profile);
        if (!allowed) {
          clearToken();
          tokenRef.current = null;
          return;
        }
        setUser(profile);
        localStorage.setItem(USER_KEY, JSON.stringify(profile));
        bootSettingsSync().catch(() => {});
      } catch {
        clearToken();
        tokenRef.current = null;
      }
    })();
  }, [gapiReady, user, fetchProfile, registerUser]);

  const value = {
    user,
    isAdmin,
    loading,
    banned,
    gapiReady,
    error,
    signIn,
    signOut,
    getAccessToken,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
