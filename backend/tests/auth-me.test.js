const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { after, before, test } = require('node:test');

const testMongoUri = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/marketpulse_test';
const testDatabaseName = new URL(testMongoUri).pathname.replace(/^\//, '');
const previousJwtSecret = process.env.JWT_SECRET;

if (testDatabaseName !== 'marketpulse_test') {
  throw new Error('Current-user endpoint tests only run against the marketpulse_test database.');
}

process.env.MONGO_URI = testMongoUri;
const testJwtSecret = randomBytes(48).toString('base64url');
process.env.JWT_SECRET = testJwtSecret;

const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const connectDB = require('../src/config/db');
const app = require('../src/app');
const User = require('../src/models/User');
const { hashPassword } = require('../src/utils/password');

const testEmail = `marketpulse-me-${randomBytes(8).toString('hex')}@example.test`;
let user;
let server;
let baseUrl;

before(async () => {
  await connectDB();
  await User.init();
  user = await User.create({
    name: 'Current User Test',
    email: testEmail,
    password: await hashPassword(randomBytes(24).toString('base64url')),
    role: 'Marketing Manager',
  });

  server = app.listen(0, '127.0.0.1');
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
    await User.deleteOne({ email: testEmail });
    await mongoose.disconnect();
  }

  if (previousJwtSecret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = previousJwtSecret;
  }
});

test('GET /api/auth/me returns the authenticated user safe fields only', async () => {
  const token = jwt.sign({ id: user._id.toString(), role: user.role }, testJwtSecret);
  const response = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body, {
    user: {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
    },
  });
  assert.equal(Object.hasOwn(body.user, 'password'), false);
  assert.equal(Object.hasOwn(body.user, 'passwordHash'), false);
});

test('GET /api/auth/me requires a valid Bearer token', async () => {
  const missingResponse = await fetch(`${baseUrl}/api/auth/me`);
  const invalidResponse = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: 'Bearer invalid.token.value' },
  });

  assert.equal(missingResponse.status, 401);
  assert.equal(invalidResponse.status, 401);
});

test('authentication remains scoped to /api/auth/me', async () => {
  const healthResponse = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthResponse.status, 200);
});
