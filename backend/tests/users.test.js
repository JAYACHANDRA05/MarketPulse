const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { after, before, test } = require('node:test');

const testMongoUri = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/marketpulse_test';
const testDatabaseName = new URL(testMongoUri).pathname.replace(/^\//, '');
const previousJwtSecret = process.env.JWT_SECRET;

if (testDatabaseName !== 'marketpulse_test') {
  throw new Error('User API tests only run against the marketpulse_test database.');
}

process.env.MONGO_URI = testMongoUri;
const testJwtSecret = randomBytes(48).toString('base64url');
process.env.JWT_SECRET = testJwtSecret;

const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const connectDB = require('../src/config/db');
const app = require('../src/app');
const User = require('../src/models/User');
const { comparePassword, hashPassword } = require('../src/utils/password');

const testToken = randomBytes(8).toString('hex');
const testEmails = [`marketpulse-users-target-${testToken}@example.test`];
const adminUser = {
  _id: new mongoose.Types.ObjectId(),
  name: 'In-memory Admin Test Identity',
  email: `admin-${testToken}@example.test`,
  role: 'Admin',
  isActive: true,
};
const managerUser = {
  _id: new mongoose.Types.ObjectId(),
  name: 'In-memory Manager Test Identity',
  email: `manager-${testToken}@example.test`,
  role: 'Sales Manager',
  isActive: true,
};
let targetUser;
let server;
let baseUrl;
let originalFindById;

function makeToken(user) {
  return jwt.sign({ id: user._id.toString(), role: user.role }, testJwtSecret);
}

async function getUsers(authorization) {
  const headers = {};
  if (authorization !== undefined) {
    headers.Authorization = authorization;
  }
  return fetch(`${baseUrl}/api/users`, { headers });
}

async function getUser(id, authorization) {
  const headers = {};
  if (authorization !== undefined) {
    headers.Authorization = authorization;
  }
  return fetch(`${baseUrl}/api/users/${id}`, { headers });
}

async function postUser(body, authorization) {
  const headers = { 'Content-Type': 'application/json' };
  if (authorization !== undefined) {
    headers.Authorization = authorization;
  }
  return fetch(`${baseUrl}/api/users`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

before(async () => {
  await connectDB();
  await User.init();

  targetUser = await User.create({
    name: 'User API Target Fixture',
    email: testEmails[0],
    password: await hashPassword(randomBytes(24).toString('base64url')),
    role: 'Sales Representative',
  });

  originalFindById = User.findById;
  User.findById = function findByIdWithInMemoryRoleFixtures(id) {
    const idString = id.toString();
    const authenticatedFixture = [adminUser, managerUser]
      .find((fixture) => fixture._id.toString() === idString);

    if (authenticatedFixture) {
      return { select: async () => authenticatedFixture };
    }

    return originalFindById.call(this, id);
  };

  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (originalFindById) {
    User.findById = originalFindById;
  }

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

test('an Admin can list users with only safe fields', async () => {
  const response = await getUsers(`Bearer ${makeToken(adminUser)}`);
  const body = await response.json();
  const fixture = body.users.find((user) => user.id === targetUser._id.toString());

  assert.equal(response.status, 200);
  assert.ok(Array.isArray(body.users));
  assert.ok(fixture, 'the list includes the target fixture');
  assert.deepEqual(Object.keys(fixture).sort(), [
    'createdAt', 'email', 'id', 'isActive', 'name', 'role', 'updatedAt',
  ]);
  assert.equal(JSON.stringify(body).includes('password'), false);
});

test('an Admin can retrieve a user by valid ID with only safe fields', async () => {
  const response = await getUser(targetUser._id.toString(), `Bearer ${makeToken(adminUser)}`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body.user, {
    id: targetUser._id.toString(),
    name: targetUser.name,
    email: targetUser.email,
    role: targetUser.role,
    isActive: targetUser.isActive,
    createdAt: targetUser.createdAt.toISOString(),
    updatedAt: targetUser.updatedAt.toISOString(),
  });
  assert.equal(JSON.stringify(body).includes('password'), false);
});

test('user endpoints reject missing and invalid tokens with HTTP 401', async () => {
  const missingResponse = await getUsers();
  const invalidResponse = await getUsers('Bearer invalid.token.value');

  assert.equal(missingResponse.status, 401);
  assert.equal(invalidResponse.status, 401);
});

test('an authenticated non-Admin receives HTTP 403', async () => {
  const response = await getUsers(`Bearer ${makeToken(managerUser)}`);
  const body = await response.json();

  assert.equal(response.status, 403);
  assert.deepEqual(body, { message: 'You do not have permission to access this resource.' });
});

test('an invalid MongoDB ID returns HTTP 400 without querying a user', async () => {
  const response = await getUser('not-an-object-id', `Bearer ${makeToken(adminUser)}`);

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { message: 'A valid user ID is required.' });
});

test('a valid ID with no matching user returns HTTP 404', async () => {
  const missingId = new mongoose.Types.ObjectId().toString();
  const response = await getUser(missingId, `Bearer ${makeToken(adminUser)}`);

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { message: 'User not found.' });
});

test('an empty user collection returns HTTP 200 with an empty list', async () => {
  const originalFind = User.find;
  User.find = () => ({
    select: async () => [],
  });

  try {
    const response = await getUsers(`Bearer ${makeToken(adminUser)}`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { users: [] });
  } finally {
    User.find = originalFind;
  }
});

test('an Admin can create a user with a hashed password and safe response fields', async () => {
  const email = `marketpulse-users-created-${testToken}@example.test`;
  testEmails.push(email);
  const password = randomBytes(24).toString('base64url');
  const response = await postUser({
    name: '  Created By Admin  ',
    email: `  ${email.toUpperCase()}  `,
    password,
    role: 'Marketing Manager',
  }, `Bearer ${makeToken(adminUser)}`);
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.deepEqual(Object.keys(body.user).sort(), [
    'createdAt', 'email', 'id', 'isActive', 'name', 'role', 'updatedAt',
  ]);
  assert.equal(body.user.name, 'Created By Admin');
  assert.equal(body.user.email, email);
  assert.equal(body.user.role, 'Marketing Manager');
  assert.equal(body.user.isActive, true);
  assert.equal(Object.hasOwn(body.user, 'password'), false);
  assert.equal(Object.hasOwn(body.user, 'passwordHash'), false);
  assert.equal(JSON.stringify(body).includes(password), false);

  const savedUser = await User.findById(body.user.id).select('+password');
  assert.ok(savedUser);
  assert.notEqual(savedUser.password, password);
  assert.equal(await comparePassword(password, savedUser.password), true);
});

test('Admin creation returns HTTP 409 when the email already exists', async () => {
  const response = await postUser({
    name: 'Duplicate User',
    email: targetUser.email.toUpperCase(),
    password: randomBytes(24).toString('base64url'),
    role: 'Sales Representative',
  }, `Bearer ${makeToken(adminUser)}`);

  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), {
    message: 'An account with this email already exists.',
  });
});

test('Admin creation rejects missing or blank required fields', async () => {
  const validPassword = randomBytes(24).toString('base64url');
  const incompleteRequests = [
    { email: 'missing-name@example.test', password: validPassword, role: 'Admin' },
    { name: 'Missing Email', password: validPassword, role: 'Admin' },
    { name: 'Missing Password', email: 'missing-password@example.test', role: 'Admin' },
    { name: 'Missing Role', email: 'missing-role@example.test', password: validPassword },
    { name: '   ', email: 'blank-name@example.test', password: validPassword, role: 'Admin' },
  ];

  for (const requestBody of incompleteRequests) {
    const response = await postUser(requestBody, `Bearer ${makeToken(adminUser)}`);
    assert.equal(response.status, 400);
  }
});

test('Admin creation rejects an invalid role', async () => {
  const response = await postUser({
    name: 'Invalid Role User',
    email: `invalid-role-${testToken}@example.test`,
    password: randomBytes(24).toString('base64url'),
    role: 'Super Admin',
  }, `Bearer ${makeToken(adminUser)}`);

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { message: 'Please provide a valid role.' });
});

test('Admin creation requires authentication and Admin authorization', async () => {
  const body = {
    name: 'Authorization Test User',
    email: `authorization-${testToken}@example.test`,
    password: randomBytes(24).toString('base64url'),
    role: 'Sales Manager',
  };

  const unauthenticatedResponse = await postUser(body);
  const nonAdminResponse = await postUser(body, `Bearer ${makeToken(managerUser)}`);

  assert.equal(unauthenticatedResponse.status, 401);
  assert.equal(nonAdminResponse.status, 403);
});
