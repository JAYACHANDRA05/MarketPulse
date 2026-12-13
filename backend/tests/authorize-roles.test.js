const assert = require('node:assert/strict');
const { test } = require('node:test');

const authorizeRoles = require('../src/middleware/authorizeRoles');

function runMiddleware(middleware, user) {
  const result = { statusCode: undefined, body: undefined, nextCalled: false };
  const request = user === undefined ? {} : { user };
  const response = {
    status(statusCode) {
      result.statusCode = statusCode;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
  };

  middleware(request, response, () => {
    result.nextCalled = true;
  });

  return result;
}

test('an Admin is allowed through an Admin-only route', () => {
  const result = runMiddleware(authorizeRoles('Admin'), { role: 'Admin' });

  assert.equal(result.nextCalled, true);
  assert.equal(result.statusCode, undefined);
});

test('Sales Manager is denied access to an Admin-only route', () => {
  const result = runMiddleware(authorizeRoles('Admin'), { role: 'Sales Manager' });

  assert.equal(result.nextCalled, false);
  assert.equal(result.statusCode, 403);
  assert.deepEqual(result.body, { message: 'You do not have permission to access this resource.' });
});

test('Sales Representative is denied access to an Admin-only route', () => {
  const result = runMiddleware(authorizeRoles('Admin'), { role: 'Sales Representative' });

  assert.equal(result.nextCalled, false);
  assert.equal(result.statusCode, 403);
});

test('Marketing Manager is denied access to an Admin-only route', () => {
  const result = runMiddleware(authorizeRoles('Admin'), { role: 'Marketing Manager' });

  assert.equal(result.nextCalled, false);
  assert.equal(result.statusCode, 403);
});

test('a role explicitly included in the allowed roles is permitted', () => {
  const result = runMiddleware(
    authorizeRoles('Admin', 'Sales Manager'),
    { role: 'Sales Manager' },
  );

  assert.equal(result.nextCalled, true);
  assert.equal(result.statusCode, undefined);
});

test('a missing authenticated user returns HTTP 401', () => {
  const result = runMiddleware(authorizeRoles('Admin'));

  assert.equal(result.nextCalled, false);
  assert.equal(result.statusCode, 401);
  assert.deepEqual(result.body, { message: 'Authentication required.' });
});

test('an undefined User role in configuration throws a clear error', () => {
  assert.throws(
    () => authorizeRoles('Super Admin'),
    { name: 'TypeError', message: /Invalid role configuration.*Super Admin.*defined User role/ },
  );
});

test('an empty allow list is rejected as invalid configuration', () => {
  assert.throws(
    () => authorizeRoles(),
    { name: 'TypeError', message: /must allow at least one role/ },
  );
});
