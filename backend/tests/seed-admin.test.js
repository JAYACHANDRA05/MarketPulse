const assert = require('node:assert/strict');
const { test } = require('node:test');

const seedAdmin = require('../src/scripts/seedAdmin');
const { comparePassword } = require('../src/utils/password');

function makeEnvironment(overrides = {}) {
  return {
    NODE_ENV: 'development',
    ADMIN_NAME: '  Local Admin  ',
    ADMIN_EMAIL: '  ADMIN@EXAMPLE.TEST  ',
    ADMIN_PASSWORD: 'local-development-password',
    ...overrides,
  };
}

test('seeding is rejected outside development without connecting to MongoDB', async () => {
  let connectCalled = false;

  await assert.rejects(
    seedAdmin({
      environment: makeEnvironment({ NODE_ENV: 'production' }),
      connect: async () => { connectCalled = true; },
    }),
    /only when NODE_ENV=development/,
  );

  assert.equal(connectCalled, false);
});

test('missing seed variables produce a clear error before connecting', async () => {
  let connectCalled = false;

  await assert.rejects(
    seedAdmin({
      environment: makeEnvironment({ ADMIN_PASSWORD: '' }),
      connect: async () => { connectCalled = true; },
    }),
    /Missing required environment variables: ADMIN_PASSWORD/,
  );

  assert.equal(connectCalled, false);
});

test('an existing account is left unchanged and the database connection closes', async () => {
  let hashCalled = false;
  let createCalled = false;
  let disconnectCalled = false;
  let loggedMessage = '';

  const result = await seedAdmin({
    environment: makeEnvironment(),
    userModel: {
      findOne(filter) {
        assert.deepEqual(filter, { email: 'admin@example.test' });
        return {
          select: async (projection) => {
            assert.equal(projection, '_id');
            return { _id: 'existing-id' };
          },
        };
      },
      create: async () => { createCalled = true; },
    },
    connect: async () => {},
    disconnect: async () => { disconnectCalled = true; },
    hash: async () => { hashCalled = true; },
    logger: { log: (message) => { loggedMessage += message; } },
  });

  assert.deepEqual(result, { created: false });
  assert.equal(hashCalled, false);
  assert.equal(createCalled, false);
  assert.equal(disconnectCalled, true);
  assert.match(loggedMessage, /already exists.*No changes were made/);
  assert.equal(loggedMessage.includes('local-development-password'), false);
});

test('a missing account is created with normalized fields and a password hash', async () => {
  let createdUser;
  let disconnectCalled = false;
  let loggedMessage = '';
  const plainPassword = 'local-development-password';

  const result = await seedAdmin({
    environment: makeEnvironment(),
    userModel: {
      findOne: () => ({ select: async () => null }),
      create: async (user) => { createdUser = user; },
    },
    connect: async () => {},
    disconnect: async () => { disconnectCalled = true; },
    logger: { log: (message) => { loggedMessage += message; } },
  });

  assert.deepEqual(result, { created: true });
  assert.equal(createdUser.name, 'Local Admin');
  assert.equal(createdUser.email, 'admin@example.test');
  assert.equal(createdUser.role, 'Admin');
  assert.equal(createdUser.isActive, true);
  assert.notEqual(createdUser.password, plainPassword);
  assert.equal(await comparePassword(plainPassword, createdUser.password), true);
  assert.equal(disconnectCalled, true);
  assert.equal(loggedMessage.includes(plainPassword), false);
});

test('the database connection closes when a seeding operation fails', async () => {
  let disconnectCalled = false;

  await assert.rejects(seedAdmin({
    environment: makeEnvironment(),
    userModel: {
      findOne: () => ({ select: async () => null }),
      create: async () => { throw new Error('create failed'); },
    },
    connect: async () => {},
    disconnect: async () => { disconnectCalled = true; },
    hash: async () => 'hashed-password',
  }), /create failed/);

  assert.equal(disconnectCalled, true);
});
