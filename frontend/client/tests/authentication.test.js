import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { clearToken, getStoredToken, saveToken } from '../src/auth/authStorage.js';
import { restoreSession } from '../src/auth/authSession.js';
import { resolveRoute } from '../src/auth/routeAccess.js';
import { validateLoginCredentials } from '../src/auth/loginValidation.js';
import { ApiError, getCurrentUser, loginUser } from '../src/services/apiClient.js';

const originalFetch = globalThis.fetch;
const originalSessionStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');

function createMemoryStorage() {
  const values = new Map();
  return {
    getItem(key) {
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
    removeItem(key) {
      values.delete(key);
    },
  };
}

function setSessionStorage(storage) {
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: storage,
  });
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalSessionStorage) {
    Object.defineProperty(globalThis, 'sessionStorage', originalSessionStorage);
  } else {
    delete globalThis.sessionStorage;
  }
});

test('login form validation requires a valid email and non-empty password', () => {
  assert.equal(validateLoginCredentials('', 'password'), 'Enter your email address.');
  assert.equal(validateLoginCredentials('not-an-email', 'password'), 'Enter a valid email address.');
  assert.equal(validateLoginCredentials('user@example.com', ''), 'Enter your password.');
  assert.equal(validateLoginCredentials(' user@example.com ', 'password'), null);
});

test('login uses the existing backend endpoint and returns its token and safe user', async () => {
  let requestUrl;
  let requestOptions;
  globalThis.fetch = async (url, options) => {
    requestUrl = url;
    requestOptions = options;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        message: 'Login successful.',
        token: 'signed-jwt',
        user: { id: 'user-1', name: 'Alex Morgan', email: 'alex@example.com', role: 'Admin' },
      }),
    };
  };

  const response = await loginUser('alex@example.com', 'secret-password');

  assert.equal(requestUrl, '/api/auth/login');
  assert.equal(requestOptions.method, 'POST');
  assert.equal(requestOptions.headers.get('Content-Type'), 'application/json');
  assert.deepEqual(JSON.parse(requestOptions.body), {
    email: 'alex@example.com',
    password: 'secret-password',
  });
  assert.equal(response.token, 'signed-jwt');
  assert.equal(response.user.name, 'Alex Morgan');
});

test('invalid credentials are reported as a safe login error', async () => {
  globalThis.fetch = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ message: 'Invalid email or password.' }),
  });

  await assert.rejects(loginUser('alex@example.com', 'wrong'), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 401);
    assert.equal(error.message, 'Invalid email or password.');
    return true;
  });
});

test('JWT is stored in sessionStorage and removed on logout', () => {
  const storage = createMemoryStorage();
  setSessionStorage(storage);

  assert.equal(saveToken('signed-jwt'), true);
  assert.equal(getStoredToken(), 'signed-jwt');
  clearToken();
  assert.equal(getStoredToken(), null);
});

test('a valid stored token is restored by checking the existing current-user endpoint', async () => {
  let requestUrl;
  let authorization;
  globalThis.fetch = async (url, options) => {
    requestUrl = url;
    authorization = options.headers.get('Authorization');
    return {
      ok: true,
      status: 200,
      json: async () => ({ user: { id: 'user-1', name: 'Alex Morgan', role: 'Admin' } }),
    };
  };

  const session = await restoreSession('signed-jwt');

  assert.equal(requestUrl, '/api/auth/me');
  assert.equal(authorization, 'Bearer signed-jwt');
  assert.equal(session.status, 'authenticated');
  assert.equal(session.user.role, 'Admin');
});

test('an expired token is cleared and the restored state is anonymous', async () => {
  const storage = createMemoryStorage();
  setSessionStorage(storage);
  saveToken('expired-jwt');
  globalThis.fetch = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ message: 'Authentication required.' }),
  });

  const session = await restoreSession('expired-jwt');

  assert.equal(session.status, 'anonymous');
  assert.equal(session.token, null);
  assert.equal(getStoredToken(), null);
});

test('a temporary API failure keeps the token and shows a retryable restore error', async () => {
  globalThis.fetch = async () => {
    throw new Error('offline');
  };

  const session = await restoreSession('signed-jwt');

  assert.equal(session.status, 'error');
  assert.equal(session.token, 'signed-jwt');
  assert.match(session.error, /Unable to connect/);
});

test('protected and login routes redirect according to authentication state', () => {
  assert.deepEqual(resolveRoute('/dashboard', 'anonymous'), { type: 'redirect', to: '/login' });
  assert.deepEqual(resolveRoute('/companies', 'anonymous'), { type: 'redirect', to: '/login' });
  assert.deepEqual(resolveRoute('/contacts', 'anonymous'), { type: 'redirect', to: '/login' });
  assert.deepEqual(resolveRoute('/leads', 'anonymous'), { type: 'redirect', to: '/login' });
  assert.deepEqual(resolveRoute('/companies/company-123', 'anonymous'), { type: 'redirect', to: '/login' });
  assert.deepEqual(resolveRoute('/login', 'authenticated'), { type: 'redirect', to: '/dashboard' });
  assert.deepEqual(resolveRoute('/dashboard', 'authenticated'), { type: 'dashboard' });
  assert.deepEqual(resolveRoute('/companies', 'authenticated'), { type: 'companies' });
  assert.deepEqual(resolveRoute('/contacts', 'authenticated'), { type: 'contacts' });
  assert.deepEqual(resolveRoute('/leads', 'authenticated'), { type: 'leads' });
  assert.deepEqual(resolveRoute('/companies/company-123', 'authenticated'), {
    type: 'company-details',
    companyId: 'company-123',
  });
  assert.deepEqual(resolveRoute('/login', 'anonymous'), { type: 'login' });
  assert.deepEqual(resolveRoute('/dashboard', 'checking'), { type: 'waiting' });
});

test('current-user API requests include the Bearer token', async () => {
  let authorization;
  globalThis.fetch = async (_url, options) => {
    authorization = options.headers.get('Authorization');
    return { ok: true, status: 200, json: async () => ({ user: { id: 'user-1' } }) };
  };

  await getCurrentUser('example-token');
  assert.equal(authorization, 'Bearer example-token');
});
