import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import {
  getSessionId,
  getVisitorId,
  recordActivity,
  trackPageVisit,
} from '../src/utils/activityTracking.js';

const originalFetch = globalThis.fetch;
const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const originalSessionStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');

function createMemoryStorage() {
  const values = new Map();
  return {
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
  };
}

function setGlobalProperty(name, value) {
  Object.defineProperty(globalThis, name, {
    configurable: true,
    value,
  });
}

function restoreGlobalProperty(name, descriptor) {
  if (descriptor) {
    Object.defineProperty(globalThis, name, descriptor);
  } else {
    delete globalThis[name];
  }
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  restoreGlobalProperty('localStorage', originalLocalStorage);
  restoreGlobalProperty('sessionStorage', originalSessionStorage);
});

test('visitorId is generated once, stored in localStorage, and reused', () => {
  const storage = createMemoryStorage();
  setGlobalProperty('localStorage', storage);

  const firstId = getVisitorId();
  assert.ok(firstId);
  assert.equal(storage.getItem('marketpulseVisitorId'), firstId);
  assert.equal(getVisitorId(), firstId);
});

test('sessionId is generated once, stored in sessionStorage, and reused', () => {
  const storage = createMemoryStorage();
  setGlobalProperty('sessionStorage', storage);

  const firstId = getSessionId();
  assert.ok(firstId);
  assert.equal(storage.getItem('marketpulseSessionId'), firstId);
  assert.equal(getSessionId(), firstId);
});

test('recordActivity sends the expected public Activity request', async () => {
  const localStorage = createMemoryStorage();
  const sessionStorage = createMemoryStorage();
  let requestUrl;
  let requestOptions;
  setGlobalProperty('localStorage', localStorage);
  setGlobalProperty('sessionStorage', sessionStorage);
  globalThis.fetch = async (url, options) => {
    requestUrl = url;
    requestOptions = options;
    return { ok: true, status: 201 };
  };

  const result = await recordActivity('PRODUCT_PAGE_VISIT', '/products/crm', { source: 'hero' });

  assert.deepEqual(result, { ok: true, status: 201 });
  assert.equal(requestUrl, 'http://localhost:5001/api/activities');
  assert.equal(requestOptions.method, 'POST');
  assert.equal(requestOptions.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(requestOptions.body), {
    visitorId: getVisitorId(),
    sessionId: getSessionId(),
    eventType: 'PRODUCT_PAGE_VISIT',
    page: '/products/crm',
    metadata: { source: 'hero' },
  });
  assert.equal(Object.hasOwn(JSON.parse(requestOptions.body), 'companyId'), false);
});

test('recordActivity omits metadata when it is not provided', async () => {
  globalThis.fetch = async () => ({ ok: true, status: 201 });

  const result = await recordActivity('HOMEPAGE_VISIT', '/');

  assert.equal(result.ok, true);
  assert.equal(JSON.stringify(result), '{"ok":true,"status":201}');
});

test('network errors are returned without rejecting or throwing', async () => {
  globalThis.fetch = async () => {
    throw new Error('Offline');
  };

  await assert.doesNotReject(async () => {
    const result = await recordActivity('HOMEPAGE_VISIT', '/');
    assert.deepEqual(result, {
      ok: false,
      error: 'Activity tracking request could not reach the API.',
    });
  });
});

test('unsuccessful HTTP responses are returned as tracking failures', async () => {
  globalThis.fetch = async () => ({ ok: false, status: 503 });

  const result = await recordActivity('HOMEPAGE_VISIT', '/');

  assert.deepEqual(result, {
    ok: false,
    status: 503,
    error: 'Activity tracking request failed with HTTP 503.',
  });
});

test('unavailable browser storage falls back to stable in-memory identifiers', () => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('Storage unavailable');
    },
  });
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    get() {
      throw new Error('Storage unavailable');
    },
  });

  const visitorId = getVisitorId();
  const sessionId = getSessionId();
  assert.ok(visitorId);
  assert.ok(sessionId);
  assert.equal(getVisitorId(), visitorId);
  assert.equal(getSessionId(), sessionId);
});

test('homepage view records HOMEPAGE_VISIT once when its effect is invoked repeatedly', async () => {
  setGlobalProperty('localStorage', createMemoryStorage());
  setGlobalProperty('sessionStorage', createMemoryStorage());
  const requests = [];
  globalThis.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return { ok: true, status: 201 };
  };

  trackPageVisit('HOMEPAGE_VISIT', '/');
  trackPageVisit('HOMEPAGE_VISIT', '/');
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.deepEqual(requests.map(({ eventType, page }) => ({ eventType, page })), [
    { eventType: 'HOMEPAGE_VISIT', page: '/' },
  ]);
});

test('returning visitors receive one REPEATED_VISIT event per tab session', async () => {
  const localStorage = createMemoryStorage();
  const sessionStorage = createMemoryStorage();
  localStorage.setItem('marketpulseVisitorId', 'returning-visitor-test');
  setGlobalProperty('localStorage', localStorage);
  setGlobalProperty('sessionStorage', sessionStorage);
  const requests = [];
  globalThis.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return { ok: true, status: 201 };
  };

  trackPageVisit('HOMEPAGE_VISIT', '/returning-visit-test');
  trackPageVisit('HOMEPAGE_VISIT', '/returning-visit-test');
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.deepEqual(requests.map(({ eventType }) => eventType), [
    'REPEATED_VISIT',
    'HOMEPAGE_VISIT',
  ]);
  assert.equal(sessionStorage.getItem('marketpulseSessionVisitorId'), 'returning-visitor-test');
  assert.equal(sessionStorage.getItem('marketpulseRepeatedVisitVisitorId'), 'returning-visitor-test');
});

test('page tracking does not throw when the tracking request fails', () => {
  setGlobalProperty('localStorage', createMemoryStorage());
  setGlobalProperty('sessionStorage', createMemoryStorage());
  globalThis.fetch = async () => {
    throw new Error('Offline');
  };

  assert.doesNotThrow(() => trackPageVisit('HOMEPAGE_VISIT', '/tracking-failure-test'));
});
