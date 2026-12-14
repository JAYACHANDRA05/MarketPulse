const assert = require('node:assert/strict');
const { test } = require('node:test');
const mongoose = require('mongoose');
const Activity = require('../src/models/Activity');

function makeActivity(overrides = {}) {
  return new Activity({
    visitorId: 'visitor-123',
    eventType: 'HOMEPAGE_VISIT',
    page: '/home',
    sessionId: 'session-123',
    ...overrides,
  });
}

async function assertValidationError(activity, path, messagePart) {
  await assert.rejects(activity.validate(), (error) => {
    assert.ok(error instanceof mongoose.Error.ValidationError);
    assert.ok(error.errors[path], `Expected a validation error on ${path}`);
    assert.match(error.errors[path].message, new RegExp(messagePart));
    return true;
  });
}

test('an activity validates with a company identifier', async () => {
  const companyId = new mongoose.Types.ObjectId();
  const activity = makeActivity({ companyId, visitorId: undefined });

  await activity.validate();
  assert.equal(activity.companyId.toString(), companyId.toString());
  assert.equal(activity.visitorId, undefined);
});

test('an activity validates with a visitor identifier and trims string fields', async () => {
  const activity = makeActivity({
    visitorId: '  visitor-456  ',
    page: '  /products  ',
    sessionId: '  session-456  ',
  });

  await activity.validate();
  assert.equal(activity.visitorId, 'visitor-456');
  assert.equal(activity.page, '/products');
  assert.equal(activity.sessionId, 'session-456');
});

test('an activity can include both company and visitor identifiers', async () => {
  const activity = makeActivity({ companyId: new mongoose.Types.ObjectId() });
  await activity.validate();
  assert.ok(activity.companyId);
  assert.equal(activity.visitorId, 'visitor-123');
});

test('an activity requires at least one of companyId or visitorId', async () => {
  const activity = makeActivity({ visitorId: undefined });
  await assertValidationError(activity, 'visitorId', 'At least one of companyId or visitorId');

  const whitespaceVisitor = makeActivity({ visitorId: '   ' });
  await assertValidationError(whitespaceVisitor, 'visitorId', 'At least one of companyId or visitorId');
});

test('an activity requires eventType', async () => {
  await assertValidationError(makeActivity({ eventType: undefined }), 'eventType', 'Event type is required');
});

test('an activity rejects event types outside the approved enum', async () => {
  await assertValidationError(makeActivity({ eventType: 'UNKNOWN_EVENT' }), 'eventType', 'supported activity event');
});

test('an activity requires page and sessionId', async () => {
  await assertValidationError(makeActivity({ page: undefined }), 'page', 'Page is required');
  await assertValidationError(makeActivity({ sessionId: undefined }), 'sessionId', 'Session ID is required');
});

test('an activity timestamp defaults to the current server time', async () => {
  const beforeCreate = Date.now();
  const activity = makeActivity({ timestamp: undefined });
  await activity.validate();
  const timestamp = activity.timestamp.getTime();

  assert.ok(timestamp >= beforeCreate);
  assert.ok(timestamp <= Date.now());
});

test('metadata and campaignId are optional activity fields', async () => {
  const metadata = { referrer: 'newsletter', product: { sku: 'A-17' } };
  const campaignId = new mongoose.Types.ObjectId();
  const activity = makeActivity({ metadata, campaignId });

  await activity.validate();
  assert.deepEqual(activity.metadata, metadata);
  assert.equal(activity.campaignId.toString(), campaignId.toString());
  assert.equal(makeActivity().metadata, undefined);
  assert.equal(makeActivity().campaignId, undefined);
});

test('activity has the requested indexes without duplicate index definitions', () => {
  const indexes = Activity.schema.indexes().map(([keys]) => keys);
  const requestedIndexes = [
    { companyId: 1 },
    { visitorId: 1 },
    { eventType: 1 },
    { timestamp: 1 },
    { sessionId: 1 },
  ];

  for (const expected of requestedIndexes) {
    assert.equal(indexes.filter((keys) => JSON.stringify(keys) === JSON.stringify(expected)).length, 1);
  }
  assert.equal(Activity.schema.path('companyId').options.ref, 'Company');
  assert.equal(Activity.schema.path('campaignId').options.ref, 'Campaign');
});

test('activity uses timestamp as its event time without duplicate document timestamps', () => {
  assert.equal(Activity.schema.options.timestamps, false);
  assert.equal(Activity.schema.path('createdAt'), undefined);
  assert.equal(Activity.schema.path('updatedAt'), undefined);
});
