const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const express = require('express');
const { after, before, test } = require('node:test');

const testMongoUri = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/marketpulse_test';
const testDatabaseName = new URL(testMongoUri).pathname.replace(/^\//, '');
const previousJwtSecret = process.env.JWT_SECRET;

if (testDatabaseName !== 'marketpulse_test') {
  throw new Error('Authentication middleware tests only run against the marketpulse_test database.');
}

process.env.MONGO_URI = testMongoUri;
const testJwtSecret = randomBytes(48).toString('base64url');
process.env.JWT_SECRET = testJwtSecret;

const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const connectDB = require('../src/config/db');
const authMiddleware = require('../src/middleware/authMiddleware');
const User = require('../src/models/User');
const { hashPassword } = require('../src/utils/password');

const testToken = randomBytes(8).toString('hex');
const testEmails = [
  `marketpulse-middleware-active-${testToken}@example.test`,
  `marketpulse-middleware-inactive-${testToken}@example.test`,
  `marketpulse-middleware-deleted-${testToken}@example.test`,
];
const testUserHash = { value: undefined };
let activeUser;
let inactiveUser;
let deletedUser;
let server;
let baseUrl;

function makeToken(user, options = {}) {
  return jwt.sign(
    { id: user._id.toString(), role: user.role },
    testJwtSecret,
    options,
  );
}

async function getProtectedResource(authorization) {
  const headers = {};

  if (authorization !== undefined) {
    headers.Authorization = authorization;
  }

  return fetch(`${baseUrl}/protected`, { headers });
}

before(async () => {
  await connectDB();
  await User.init();

  testUserHash.value = await hashPassword(randomBytes(24).toString('base64url'));
  [activeUser, inactiveUser, deletedUser] = await User.create([
    {
      name: 'Middleware Test User',
      email: testEmails[0],
      password: testUserHash.value,
      role: 'Sales Manager',
    },
    {
      name: 'Inactive Middleware Test User',
      email: testEmails[1],
      password: testUserHash.value,
      isActive: false,
    },
    {
      name: 'Deleted Middleware Test User',
      email: testEmails[2],
      password: testUserHash.value,
    },
  ]);

  const testApp = express();
  testApp.get('/protected', authMiddleware, (request, response) => {
    response.json(request.user);
  });

  server = testApp.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }

  if (mongoose.connection.readyState === 1) {
    await User.deleteMany({ email: { $in: testEmails } });
    await mongoose.disconnect();
  }

  if (previousJwtSecret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = previousJwtSecret;
  }
});

test('a valid token continues and exposes only safe user fields on req.user', async () => {
  const token = makeToken(activeUser);
  const response = await getProtectedResource(`Bearer ${token}`);
  const user = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(Object.keys(user).sort(), ['email', 'id', 'name', 'role']);
  assert.equal(user.id, activeUser._id.toString());
  assert.equal(user.name, activeUser.name);
  assert.equal(user.email, activeUser.email);
  assert.equal(user.role, activeUser.role);
  assert.equal(JSON.stringify(user).includes(testUserHash.value), false);
});

test('missing and malformed Authorization headers return HTTP 401', async () => {
  const missingResponse = await getProtectedResource();
  assert.equal(missingResponse.status, 401);

  for (const header of ['Basic token', 'Bearer', 'Bearer token extra']) {
    const response = await getProtectedResource(header);
    assert.equal(response.status, 401, 'malformed bearer header is rejected');
  }
});

test('invalid and expired tokens return HTTP 401', async () => {
  const invalidResponse = await getProtectedResource('Bearer not.a.valid.jwt');
  assert.equal(invalidResponse.status, 401);

  const expiredToken = makeToken(activeUser, { expiresIn: -1 });
  const expiredResponse = await getProtectedResource(`Bearer ${expiredToken}`);
  assert.equal(expiredResponse.status, 401);
});

test('a deleted user is rejected with HTTP 401', async () => {
  const token = makeToken(deletedUser);
  await User.deleteOne({ _id: deletedUser._id, email: testEmails[2] });

  const response = await getProtectedResource(`Bearer ${token}`);
  assert.equal(response.status, 401);
});

test('an inactive user is rejected with HTTP 401', async () => {
  const response = await getProtectedResource(`Bearer ${makeToken(inactiveUser)}`);
  assert.equal(response.status, 401);
});
