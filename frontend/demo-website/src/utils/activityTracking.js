const DEFAULT_API_BASE_URL = 'http://localhost:5001';
const VISITOR_STORAGE_KEY = 'marketpulseVisitorId';
const SESSION_STORAGE_KEY = 'marketpulseSessionId';
const SESSION_VISITOR_KEY = 'marketpulseSessionVisitorId';
const REPEATED_VISIT_KEY = 'marketpulseRepeatedVisitVisitorId';
const fallbackIdentifiers = new Map();
const trackedPageViews = new Set();

function createIdentifier() {
  try {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    // Fall through to a local random identifier when browser crypto is unavailable.
  }

  const randomPart = Math.random().toString(36).slice(2);
  return `${Date.now().toString(36)}-${randomPart}-${Math.random().toString(36).slice(2)}`;
}

function getOrCreateIdentifier(storageName, storageKey) {
  try {
    const storage = globalThis[storageName];
    const storedIdentifier = storage?.getItem(storageKey);
    if (typeof storedIdentifier === 'string' && storedIdentifier.trim()) {
      fallbackIdentifiers.set(storageKey, storedIdentifier);
      return storedIdentifier;
    }
  } catch {
    // Access to browser storage can throw in private or restricted browsing modes.
  }

  const fallbackIdentifier = fallbackIdentifiers.get(storageKey);
  if (fallbackIdentifier) {
    return fallbackIdentifier;
  }

  const identifier = createIdentifier();
  fallbackIdentifiers.set(storageKey, identifier);

  try {
    globalThis[storageName]?.setItem(storageKey, identifier);
  } catch {
    // Keep the identifier in memory for the rest of this page lifetime.
  }

  return identifier;
}

export function getVisitorId() {
  return getOrCreateIdentifier('localStorage', VISITOR_STORAGE_KEY);
}

export function getSessionId() {
  return getOrCreateIdentifier('sessionStorage', SESSION_STORAGE_KEY);
}

function readStorageValue(storageName, key) {
  try {
    const value = globalThis[storageName]?.getItem(key);
    return typeof value === 'string' && value.trim() ? value : null;
  } catch {
    return null;
  }
}

function writeStorageValue(storageName, key, value) {
  try {
    globalThis[storageName]?.setItem(key, value);
  } catch {
    // Storage is optional; in-memory page view deduplication still applies.
  }
}

function sendWithoutBlocking(eventType, page) {
  void recordActivity(eventType, page).catch(() => {});
}

export function trackPageVisit(eventType, page) {
  const existingVisitorId = readStorageValue('localStorage', VISITOR_STORAGE_KEY);
  const visitorId = getVisitorId();
  getSessionId();

  const visitorSeenInSession = readStorageValue('sessionStorage', SESSION_VISITOR_KEY);
  const returningVisitor = Boolean(existingVisitorId && visitorSeenInSession !== visitorId);
  if (visitorSeenInSession !== visitorId) {
    writeStorageValue('sessionStorage', SESSION_VISITOR_KEY, visitorId);
  }

  const repeatedVisitAlreadyTracked = readStorageValue('sessionStorage', REPEATED_VISIT_KEY);
  if (returningVisitor && repeatedVisitAlreadyTracked !== visitorId) {
    writeStorageValue('sessionStorage', REPEATED_VISIT_KEY, visitorId);
    sendWithoutBlocking('REPEATED_VISIT', page);
  }

  const pageViewKey = `${eventType}:${page}`;
  if (!trackedPageViews.has(pageViewKey)) {
    trackedPageViews.add(pageViewKey);
    sendWithoutBlocking(eventType, page);
  }
}

function getApiBaseUrl() {
  const configuredBaseUrl = import.meta.env?.VITE_API_BASE_URL;
  return (configuredBaseUrl || DEFAULT_API_BASE_URL).replace(/\/+$/, '');
}

export async function recordActivity(eventType, page, metadata) {
  const payload = {
    visitorId: getVisitorId(),
    sessionId: getSessionId(),
    eventType,
    page,
    ...(metadata === undefined ? {} : { metadata }),
  };

  try {
    const response = await fetch(`${getApiBaseUrl()}/api/activities`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        error: `Activity tracking request failed with HTTP ${response.status}.`,
      };
    }

    return { ok: true, status: response.status };
  } catch {
    return {
      ok: false,
      error: 'Activity tracking request could not reach the API.',
    };
  }
}
