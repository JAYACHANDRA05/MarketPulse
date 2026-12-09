const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { after, before, test } = require('node:test');

const testMongoUri = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/marketpulse_test';
const testDatabaseName = new URL(testMongoUri).pathname.replace(/^\//, '');

if (testDatabaseName !== 'marketpulse_test') {
  throw new Error('Registration tests only run against the marketpulse_test database.');
}

process.env.MONGO_URI = testMongoUri;

const mongoose = require('mongoose');
const connectDB = require('../src/config/db');
const app = require('../src/app');
const User = require('../src/models/User');
const { comparePassword } = require('../src/utils/password');

const testToken = randomBytes(8).toString('hex');
const validEmail = `marketpulse-test+${testToken}@example.test`;
const registeredEmails = new Set([validEmail]);
let server;
let baseUrl;

function makePassword() {
  return randomBytes(24).toString('base64url');
}

async function postRegistration(body) {
  return fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

before(async () => {
  await connectDB();
  await User.init();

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
    await User.deleteMany({ email: { $in: [...registeredEmails] } });
    await mongoose.disconnect();
  }
});

test('valid registration normalizes email and stores only a bcrypt hash', async () => {
  const password = makePassword();
  const response = await postRegistration({
    name: '  Test User  ',
    email: `  ${validEmail.toUpperCase()}  `,
    password,
    role: 'Admin',
    isActive: false,
  });
  const body = await response.json();

  assert.equal(response.status, 201, 'registration returns HTTP 201');
  assert.equal(body.message, 'User registered successfully.');
  assert.equal(body.user.name, 'Test User');
  assert.equal(body.user.email, validEmail);
  assert.equal(body.user.role, 'Sales Representative');
  assert.equal(body.user.isActive, true);
  assert.equal(typeof body.user.id, 'string');
  assert.equal(typeof body.user.createdAt, 'string');
  assert.equal(Object.hasOwn(body.user, 'password'), false);
  assert.equal(JSON.stringify(body).includes(password), false);

  const storedUser = await User.findById(body.user.id).select('+password');
  assert.ok(storedUser, 'registration created a database record');
  assert.notEqual(storedUser.password, password, 'stored password is not plaintext');
  assert.ok(storedUser.password.startsWith('$2'), 'stored password has a bcrypt hash prefix');
  assert.equal(await comparePassword(password, storedUser.password), true);
  assert.equal(storedUser.role, 'Sales Representative', 'request cannot assign Admin role');
  assert.equal(storedUser.isActive, true, 'schema default is used for isActive');
});

test('duplicate email returns HTTP 409', async () => {
  const response = await postRegistration({
    name: 'Duplicate Test User',
    email: validEmail.toUpperCase(),
    password: makePassword(),
  });

  assert.equal(response.status, 409);
});

test('missing and invalid fields return HTTP 400', async () => {
  const invalidRequests = [
    {},
    { name: 7, email: `name-${testToken}@example.test`, password: makePassword() },
    { name: 'Test User', email: 7, password: makePassword() },
    { name: 'Test User', email: `password-${testToken}@example.test`, password: 7 },
    { name: 'Test User', email: 'invalid-email', password: makePassword() },
    { name: 'Test User', email: `short-${testToken}@example.test`, password: 'short' },
    { name: '   ', email: `blank-name-${testToken}@example.test`, password: makePassword() },
    { name: 'Test User', email: '   ', password: makePassword() },
  ];

  for (const requestBody of invalidRequests) {
    const response = await postRegistration(requestBody);
    assert.equal(response.status, 400, 'invalid registration is rejected');
  }
});
