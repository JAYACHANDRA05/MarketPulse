const assert = require('node:assert/strict');
const { test } = require('node:test');
const { corsMiddleware, getAllowedOrigins, getSocketCorsOptions } = require('../src/middleware/corsConfiguration');

test('development allowlist retains the CRM origin and permits the Northstar site', () => {
  const origins = getAllowedOrigins({ NODE_ENV: 'development' });
  assert.equal(origins.has('http://localhost:5173'), true);
  assert.equal(origins.has('http://localhost:5174'), true);
  assert.equal(origins.has('*'), false);
});

test('production origins remain explicitly configured and are not wildcarded', () => {
  const origins = getAllowedOrigins({ NODE_ENV: 'production', CORS_ALLOWED_ORIGINS: 'https://crm.example.com, https://northstar.example.com' });
  assert.deepEqual([...origins], ['https://crm.example.com', 'https://northstar.example.com']);
  assert.equal(getAllowedOrigins({ NODE_ENV: 'production' }).size, 0);
});

test('Express CORS reflects only an allowed origin and handles JSON preflight', () => {
  const headers = {};
  let statusCode;
  let ended = false;
  const response = {
    setHeader: (name, value) => { headers[name] = value; },
    status(code) { statusCode = code; return this; },
    end() { ended = true; },
  };
  corsMiddleware({ headers: { origin: 'http://localhost:5174' }, method: 'OPTIONS' }, response, () => assert.fail('Allowed preflight should end early.'));
  assert.equal(headers['Access-Control-Allow-Origin'], 'http://localhost:5174');
  assert.equal(headers['Access-Control-Allow-Headers'], 'Content-Type,Authorization');
  assert.equal(Object.hasOwn(headers, 'Access-Control-Allow-Credentials'), false);
  assert.equal(statusCode, 204);
  assert.equal(ended, true);

  const blockedHeaders = {};
  corsMiddleware({ headers: { origin: 'https://unlisted.example.com' }, method: 'POST' }, { setHeader: (name, value) => { blockedHeaders[name] = value; } }, () => {});
  assert.deepEqual(blockedHeaders, {});
});

test('Socket.IO uses the same origin allowlist without wildcard or credentials', async () => {
  const options = getSocketCorsOptions();
  const checkOrigin = (origin) => new Promise((resolve) => options.origin(origin, (error, allowed) => resolve({ error, allowed })));
  assert.deepEqual(await checkOrigin('http://localhost:5174'), { error: null, allowed: true });
  assert.deepEqual(await checkOrigin('http://localhost:5173'), { error: null, allowed: true });
  const rejected = await checkOrigin('https://unlisted.example.com');
  assert.ok(rejected.error);
  assert.equal(rejected.allowed, undefined);
  assert.equal(Object.hasOwn(options, 'credentials'), false);
});
