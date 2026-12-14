import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getApiProxyTarget } from '../vite.config.js';

test('Vite API proxy defaults to the local backend port 5001', () => {
  assert.equal(getApiProxyTarget(), 'http://localhost:5001');
});

test('Vite API proxy target can be overridden through its environment variable', () => {
  assert.equal(
    getApiProxyTarget({ VITE_API_PROXY_TARGET: 'http://localhost:5200/' }),
    'http://localhost:5200/',
  );
});

test('blank Vite API proxy target uses the local default', () => {
  assert.equal(getApiProxyTarget({ VITE_API_PROXY_TARGET: '  ' }), 'http://localhost:5001');
});
