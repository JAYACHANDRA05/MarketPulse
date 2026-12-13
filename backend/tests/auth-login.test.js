const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { after, before, test } = require('node:test');

const testMongoUri = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/marketpulse_test';
const testDatabaseName = new URL(testMongoUri).pathname.replace(/^\//, '');
const previousJwtSecret = process.env.JWT_SECRET;
const previousExpiresIn = process.env.JWT_EXPIRES_IN;

if (testDatabaseName !== 'marketpulse_test') {
  throw new Error('Login tests only run against the marketpulse_test database.');
}

process.env.MONGO_URI = testMongoUri;
const testJwtSecret = randomBytes(48).toString('base64url');
process.env.JWT_SECRET = testJwtSecret;
delete process.env.JWT_EXPIRES_IN;

const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const connectDB = require('../src/config/db');
const app = require('../src/app');
const User = require('../src/models/User');
const { hashPassword } = require('../src/utils/password');

const testToken = randomBytes(8).toString('hex');
const activeEmail = `marketpulse-login-active-${testToken}@example.test`;
const inactiveEmail = `marketpulse-login-inactive-${testToken}@example.test`;
const activePassword = randomBytes(24).toString('base64url');
const inactivePassword = randomBytes(24).toString('base64url');
const activeHash = { value: undefined };
const testEmails = [activeEmail, inactiveEmail];
let activeUser;
let inactiveUser;
let server;
let baseUrl;

function makePassword() {
  return randomBytes(24).toString('base64url');
}

async function postLogin(body) {
  return fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function restoreJwtEnvironment() {
  if (previousJwtSecret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = previousJwtSecret;
  }

  if (previousExpiresIn === undefined) {
    delete process.env.JWT_EXPIRES_IN;
  } else {
    process.env.JWT_EXPIRES_IN = previousExpiresIn;
  }
}

before(async () => {
  await connectDB();
  await User.init();

  activeHash.value = await hashPassword(activePassword);
  const inactiveHash = await hashPassword(inactivePassword);
  [activeUser, inactiveUser] = await User.create([
    {
      name: 'Login Test User',
      email: activeEmail,
      password: activeHash.value,
      role: 'Sales Manager',
    },
    {
      name: 'Inactive Login Test User',
      email: inactiveEmail,
      password: inactiveHash,
      isActive: false,
    },
  ]);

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
    await User.deleteMany({ email: { $in: testEmails } });
    await mongoose.disconnect();
  }

  restoreJwtEnvironment();
});

test('valid credentials return a verifiable JWT and safe user details', async () => {
  const response = await postLogin({
    email: `  ${activeEmail.toUpperCase()}  `,
    password: activePassword,
  });
  const body = await response.json();

  assert.equal(response.status, 200, 'correct password is accepted');
  assert.equal(body.message, 'Login successful.');
  assert.equal(typeof body.token, 'string');
  assert.equal(body.user.id, activeUser._id.toString());
  assert.equal(body.user.email, activeEmail);
  assert.equal(body.user.role, 'Sales Manager');
  assert.equal(Object.hasOwn(body.user, 'password'), false);
  assert.equal(JSON.stringify(body).includes(activeHash.value), false);
  assert.equal(Object.hasOwn(body.user, 'passwordHash'), false);

  const decodedToken = jwt.verify(body.token, testJwtSecret);
  assert.equal(decodedToken.id, activeUser._id.toString());
  assert.equal(decodedToken.role, 'Sales Manager');
  assert.equal(decodedToken.exp - decodedToken.iat, 24 * 60 * 60, 'default expiration is one day');
});

test('JWT expiration can be configured through the environment', async () => {
  process.env.JWT_EXPIRES_IN = '15m';
  const response = await postLogin({ email: activeEmail, password: activePassword });
  const body = await response.json();

  assert.equal(response.status, 200);
  const decodedToken = jwt.verify(body.token, testJwtSecret);
  assert.equal(decodedToken.exp - decodedToken.iat, 15 * 60);

  delete process.env.JWT_EXPIRES_IN;
});

test('incorrect password and unknown email return the same generic response', async () => {
  const incorrectResponse = await postLogin({ email: activeEmail, password: makePassword() });
  const incorrectBody = await incorrectResponse.json();
  const unknownResponse = await postLogin({
    email: `unknown-${testToken}@example.test`,
    password: makePassword(),
  });
  const unknownBody = await unknownResponse.json();

  assert.equal(incorrectResponse.status, 401);
  assert.equal(unknownResponse.status, 401);
  assert.deepEqual(incorrectBody, unknownBody);
  assert.equal(incorrectBody.message, 'Invalid email or password.');
});

test('inactive accounts are rejected after their password is verified', async () => {
  const response = await postLogin({ email: inactiveEmail, password: inactivePassword });
  const body = await response.json();

  assert.equal(response.status, 403);
  assert.equal(body.message, 'This account is inactive.');
  assert.equal(Object.hasOwn(body, 'token'), false);
});

test('missing and invalid login fields return HTTP 400', async () => {
  const invalidRequests = [
    {},
    { email: activeEmail },
    { password: activePassword },
    { email: 5, password: activePassword },
    { email: activeEmail, password: 5 },
    { email: 'invalid-email', password: activePassword },
    { email: '   ', password: activePassword },
    { email: activeEmail, password: '' },
  ];

  for (const requestBody of invalidRequests) {
    const response = await postLogin(requestBody);
    assert.equal(response.status, 400, 'invalid login input is rejected');
  }
});

test('missing or insecure JWT secrets fail safely and clearly in server logs', async () => {
  const invalidSecrets = [undefined, 'replace_this_with_a_long_placeholder_value', 'a'.repeat(48)];
  const originalConsoleError = console.error;
  const originalSecret = process.env.JWT_SECRET;

  try {
    for (const secret of invalidSecrets) {
      if (secret === undefined) {
        delete process.env.JWT_SECRET;
      } else {
        process.env.JWT_SECRET = secret;
      }

      let logMessage = '';
      console.error = (message) => {
        logMessage += message;
      };

      const response = await postLogin({ email: activeEmail, password: activePassword });
      const body = await response.json();

      assert.equal(response.status, 500);
      assert.equal(body.message, 'Unable to log in at this time.');
      assert.match(logMessage, /JWT_SECRET is missing or insecure/);
      if (secret) {
        assert.equal(JSON.stringify(body).includes(secret), false);
      }
      console.error = originalConsoleError;
    }
  } finally {
    console.error = originalConsoleError;
    if (originalSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalSecret;
    }
  }
});
