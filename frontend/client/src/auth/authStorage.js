const TOKEN_STORAGE_KEY = 'marketpulse.auth.token';

export function getStoredToken() {
  try {
    return globalThis.sessionStorage?.getItem(TOKEN_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

export function saveToken(token) {
  try {
    globalThis.sessionStorage?.setItem(TOKEN_STORAGE_KEY, token);
    return Boolean(globalThis.sessionStorage);
  } catch {
    return false;
  }
}

export function clearToken() {
  try {
    globalThis.sessionStorage?.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // The in-memory auth state is still cleared when browser storage is unavailable.
  }
}
