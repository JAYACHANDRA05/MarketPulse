const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { after, before, test } = require('node:test');

const testMongoUri = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/marketpulse_test';
const testDatabaseName = new URL(testMongoUri).pathname.replace(/^\//, '');
const previousJwtSecret = process.env.JWT_SECRET;

if (testDatabaseName !== 'marketpulse_test') {
  throw new Error('Activity API tests only run against the marketpulse_test database.');
}

process.env.MONGO_URI = testMongoUri;
const testJwtSecret = randomBytes(48).toString('base64url');
process.env.JWT_SECRET = testJwtSecret;

const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const connectDB = require('../src/config/db');
const app = require('../src/app');
const Activity = require('../src/models/Activity');
const Company = require('../src/models/Company');
const User = require('../src/models/User');

const testToken = randomBytes(8).toString('hex');
const companyName = `Activity API Company ${testToken}`;
const sessionIds = [];
const companyIds = [];
let companyFixture;
const roleFixtures = ['Admin', 'Sales Manager', 'Sales Representative', 'Marketing Manager']
  .map((role) => ({
    _id: new mongoose.Types.ObjectId(),
    name: `Activity read ${role} fixture`,
    email: `${role.toLowerCase().replaceAll(' ', '-')}-${testToken}@example.test`,
    role,
    isActive: true,
  }));
let originalUserFindById;
let server;
let baseUrl;

function makeActivity(overrides = {}) {
  return {
    visitorId: `visitor-${testToken}`,
    eventType: 'HOMEPAGE_VISIT',
    page: '/home',
    sessionId: `session-${testToken}`,
    ...overrides,
  };
}

async function postActivity(body) {
  if (body && typeof body.sessionId === 'string') {
    sessionIds.push(body.sessionId.trim());
  }
  return fetch(`${baseUrl}/api/activities`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function createScoringCompany() {
  const company = await Company.create({
    name: `Activity scoring company ${testToken} ${randomBytes(5).toString('hex')}`,
    industry: 'Technology',
    location: { city: 'Toronto', country: 'Canada' },
    companySize: 'Small',
    status: 'Prospect',
  });
  companyIds.push(company._id);
  return company;
}

function makeToken(role) {
  const user = roleFixtures.find((fixture) => fixture.role === role);
  return jwt.sign({ id: user._id.toString(), role }, testJwtSecret);
}

async function getActivities(query = '', role = 'Admin', tokenOverride) {
  return fetch(`${baseUrl}/api/activities${query}`, {
    headers: {
      Authorization: tokenOverride !== undefined ? tokenOverride : `Bearer ${makeToken(role)}`,
    },
  });
}

async function getActivity(id, role = 'Admin', tokenOverride) {
  return fetch(`${baseUrl}/api/activities/${id}`, {
    headers: {
      Authorization: tokenOverride !== undefined ? tokenOverride : `Bearer ${makeToken(role)}`,
    },
  });
}

async function createActivityFixture(overrides = {}) {
  const activity = await Activity.create(makeActivity({
    visitorId: `read-visitor-${randomBytes(5).toString('hex')}`,
    sessionId: `read-session-${randomBytes(5).toString('hex')}`,
    ...overrides,
  }));
  sessionIds.push(activity.sessionId);
  return activity;
}

before(async () => {
  await connectDB();
  await Company.init();
  await Activity.init();
  companyFixture = await Company.create({
    name: companyName,
    industry: 'Technology',
    location: { city: 'Toronto', country: 'Canada' },
    companySize: 'Small',
    status: 'Prospect',
  });
  companyIds.push(companyFixture._id);

  originalUserFindById = User.findById;
  User.findById = function findByIdWithActivityReadFixtures(id) {
    const fixture = roleFixtures.find((user) => user._id.toString() === id.toString());
    if (fixture) {
      return { select: async () => fixture };
    }
    return originalUserFindById.call(this, id);
  };

  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (originalUserFindById) {
    User.findById = originalUserFindById;
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (mongoose.connection.readyState === 1) {
    if (sessionIds.length > 0) {
      await Activity.deleteMany({ sessionId: { $in: sessionIds } });
    }
    if (companyIds.length > 0) {
      await Company.deleteMany({ _id: { $in: companyIds } });
    }
    await mongoose.disconnect();
  }
  if (previousJwtSecret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = previousJwtSecret;
  }
});

test('public ingestion records an activity using visitorId only', async () => {
  const data = makeActivity({ visitorId: `  visitor-${testToken}  ` });
  const requestStartedAt = new Date();
  const response = await postActivity(data);
  const body = await response.json();
  const requestFinishedAt = new Date();

  assert.equal(response.status, 201);
  assert.equal(body.message, 'Activity recorded successfully.');
  assert.equal(body.activity.visitorId, `visitor-${testToken}`);
  assert.equal(body.activity.companyId, null);
  assert.equal(body.activity.eventType, data.eventType);
  assert.equal(body.activity.page, data.page);
  assert.equal(body.activity.sessionId, data.sessionId);
  assert.ok(new Date(body.activity.timestamp) >= requestStartedAt);
  assert.ok(new Date(body.activity.timestamp) <= requestFinishedAt);
  assert.deepEqual(Object.keys(body.activity).sort(), [
    'companyId', 'eventType', 'id', 'metadata', 'page', 'sessionId', 'timestamp', 'visitorId',
  ]);
});

test('public ingestion records an activity using companyId only', async () => {
  const response = await postActivity(makeActivity({
    companyId: companyFixture._id.toString(),
    visitorId: undefined,
  }));
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.activity.companyId, companyFixture._id.toString());
  assert.equal(body.activity.visitorId, null);
});

test('public ingestion accepts both companyId and visitorId', async () => {
  const response = await postActivity(makeActivity({ companyId: companyFixture._id.toString() }));
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.activity.companyId, companyFixture._id.toString());
  assert.equal(body.activity.visitorId, `visitor-${testToken}`);
});

test('company-linked activity creation updates intent score and returns scoring details', async () => {
  const company = await createScoringCompany();
  const response = await postActivity(makeActivity({
    companyId: company._id.toString(),
    eventType: 'BROCHURE_DOWNLOAD',
  }));
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.message, 'Activity recorded successfully.');
  assert.equal(body.activity.companyId, company._id.toString());
  assert.equal(body.intentScoring.companyId, company._id.toString());
  assert.equal(body.intentScoring.intentScore, 15);
  assert.equal((await Company.findById(company._id)).intentScore, 15);
});

test('company-linked events accumulate and intent score remains capped at 100', async () => {
  const company = await createScoringCompany();
  for (const eventType of ['HOMEPAGE_VISIT', 'PRODUCT_PAGE_VISIT']) {
    assert.equal((await postActivity(makeActivity({ companyId: company._id.toString(), eventType }))).status, 201);
  }
  assert.equal((await Company.findById(company._id)).intentScore, 15);

  let response;
  for (let index = 0; index < 4; index += 1) {
    response = await postActivity(makeActivity({
      companyId: company._id.toString(),
      eventType: 'CONTACT_FORM_SUBMISSION',
    }));
  }
  const body = await response.json();
  assert.equal(response.status, 201);
  assert.equal(body.intentScoring.intentScore, 100);
  assert.equal((await Company.findById(company._id)).intentScore, 100);
});

test('visitor-only activity creation does not run company scoring', async () => {
  const originalActivityFind = Activity.find;
  Activity.find = function failIfScoringRuns() {
    throw new Error('Company scoring should not run for visitor-only events.');
  };
  try {
    const response = await postActivity(makeActivity({ companyId: undefined }));
    const body = await response.json();
    assert.equal(response.status, 201);
    assert.equal(body.activity.companyId, null);
    assert.equal(Object.hasOwn(body, 'intentScoring'), false);
  } finally {
    Activity.find = originalActivityFind;
  }
});

test('scoring failure returns a clear error and leaves the saved Activity intact', async () => {
  const company = await createScoringCompany();
  const sessionId = `scoring-failure-${testToken}`;
  const originalActivityFind = Activity.find;
  Activity.find = function failScoringQuery() {
    throw new Error('Simulated scoring query failure.');
  };
  let response;
  try {
    response = await postActivity(makeActivity({
      companyId: company._id.toString(),
      sessionId,
    }));
  } finally {
    Activity.find = originalActivityFind;
  }

  const body = await response.json();
  assert.equal(response.status, 500);
  assert.match(body.message, /Activity was recorded, but the company intent score could not be updated/);
  assert.equal(body.intentScoring.status, 'failed');
  assert.equal(body.activity.sessionId, sessionId);
  assert.equal(await Activity.countDocuments({ sessionId }), 1);
  assert.equal((await Company.findById(company._id)).intentScore, 0);
});

test('activity creation requires at least one visitor or company identifier', async () => {
  const response = await postActivity(makeActivity({ visitorId: undefined, companyId: undefined }));
  assert.equal(response.status, 400);
  assert.match((await response.json()).message, /companyId or visitorId/);
});

test('activity creation validates company ID format and company existence', async () => {
  const invalidId = await postActivity(makeActivity({ companyId: 'not-an-object-id' }));
  const missingCompany = await postActivity(makeActivity({ companyId: new mongoose.Types.ObjectId().toString() }));

  assert.equal(invalidId.status, 400);
  assert.equal(missingCompany.status, 404);
});

test('activity creation requires a supported eventType', async () => {
  const missing = await postActivity(makeActivity({ eventType: undefined }));
  const invalid = await postActivity(makeActivity({ eventType: 'UNKNOWN_EVENT' }));

  assert.equal(missing.status, 400);
  assert.equal(invalid.status, 400);
});

test('activity creation requires non-blank page and sessionId strings', async () => {
  for (const body of [
    makeActivity({ page: undefined }),
    makeActivity({ page: '   ' }),
    makeActivity({ page: 12 }),
    makeActivity({ sessionId: undefined }),
    makeActivity({ sessionId: '   ' }),
    makeActivity({ sessionId: {} }),
  ]) {
    assert.equal((await postActivity(body)).status, 400);
  }
});

test('activity metadata must be a plain object when supplied', async () => {
  for (const metadata of [null, [], 'text', 10]) {
    assert.equal((await postActivity(makeActivity({ metadata }))).status, 400);
  }

  const response = await postActivity(makeActivity({ metadata: { source: 'demo', campaign: 'spring' } }));
  assert.equal(response.status, 201);
  assert.deepEqual((await response.json()).activity.metadata, { source: 'demo', campaign: 'spring' });
});

test('activity creation rejects unsupported and server-controlled fields', async () => {
  for (const extraField of [
    { unsupported: true },
    { timestamp: '2000-01-01T00:00:00.000Z' },
    { campaignId: new mongoose.Types.ObjectId().toString() },
    { _id: new mongoose.Types.ObjectId().toString() },
  ]) {
    assert.equal((await postActivity(makeActivity(extraField))).status, 400);
  }
});

test('separate ingestion requests create separate Activity documents', async () => {
  const sessionId = `multi-${testToken}`;
  const firstResponse = await postActivity(makeActivity({ sessionId, visitorId: 'first-visitor' }));
  const secondResponse = await postActivity(makeActivity({ sessionId, visitorId: 'second-visitor' }));
  const first = (await firstResponse.json()).activity;
  const second = (await secondResponse.json()).activity;

  assert.equal(firstResponse.status, 201);
  assert.equal(secondResponse.status, 201);
  assert.notEqual(first.id, second.id);
  assert.equal(await Activity.countDocuments({ sessionId }), 2);
});

test('activity ingestion is public while existing lead routes still require authentication', async () => {
  const ingestionResponse = await postActivity(makeActivity({ visitorId: `public-${testToken}` }));
  const protectedResponse = await fetch(`${baseUrl}/api/leads`);

  assert.equal(ingestionResponse.status, 201);
  assert.equal(protectedResponse.status, 401);
});

test('authenticated users can list activities with pagination metadata', async () => {
  const activity = await createActivityFixture();
  const response = await getActivities(`?sessionId=${encodeURIComponent(activity.sessionId)}`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body.activities.map((item) => item.id), [activity._id.toString()]);
  assert.deepEqual(body.pagination, { total: 1, page: 1, limit: 10, totalPages: 1 });
});

test('authenticated users can retrieve activity details', async () => {
  const activity = await createActivityFixture({ companyId: companyFixture._id });
  const response = await getActivity(activity._id.toString());
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.activity.id, activity._id.toString());
  assert.equal(body.activity.companyId, companyFixture._id.toString());
  assert.deepEqual(Object.keys(body.activity).sort(), [
    'companyId', 'eventType', 'id', 'metadata', 'page', 'sessionId', 'timestamp', 'visitorId',
  ]);
});

test('activity list filters independently by company, visitor, event type, and session', async () => {
  const visitorId = `filter-visitor-${testToken}`;
  const sessionId = `filter-session-${testToken}`;
  const companyActivity = await createActivityFixture({ companyId: companyFixture._id });
  const visitorActivity = await createActivityFixture({ visitorId });
  const eventActivity = await createActivityFixture({ eventType: 'PRICING_PAGE_VISIT' });
  const sessionActivity = await createActivityFixture({ sessionId });

  const filters = [
    [`companyId=${companyFixture._id}`, companyActivity],
    [`visitorId=${encodeURIComponent(visitorId)}`, visitorActivity],
    ['eventType=PRICING_PAGE_VISIT', eventActivity],
    [`sessionId=${encodeURIComponent(sessionId)}`, sessionActivity],
  ];
  for (const [query, expectedActivity] of filters) {
    const response = await getActivities(`?${query}`);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.ok(body.activities.some((item) => item.id === expectedActivity._id.toString()), query);
    if (!query.startsWith('companyId=')) {
      assert.equal(body.pagination.total, 1, query);
    } else {
      assert.ok(body.activities.every((item) => item.companyId === companyFixture._id.toString()));
    }
  }
});

test('startDate and endDate filters work independently', async () => {
  const early = await createActivityFixture({ timestamp: new Date('2099-01-01T00:00:00.000Z') });
  const middle = await createActivityFixture({ timestamp: new Date('2099-01-02T00:00:00.000Z') });
  const late = await createActivityFixture({ timestamp: new Date('2099-01-03T00:00:00.000Z') });

  const startResponse = await getActivities('?startDate=2099-01-02T00%3A00%3A00.000Z');
  const startBody = await startResponse.json();
  assert.ok(startBody.activities.some((item) => item.id === middle._id.toString()));
  assert.ok(startBody.activities.some((item) => item.id === late._id.toString()));
  assert.ok(startBody.activities.every((item) => new Date(item.timestamp) >= new Date('2099-01-02T00:00:00.000Z')));

  const endResponse = await getActivities('?endDate=2099-01-02T00%3A00%3A00.000Z');
  const endBody = await endResponse.json();
  const endIds = new Set(endBody.activities.map((item) => item.id));
  assert.ok(endIds.has(early._id.toString()));
  assert.ok(endIds.has(middle._id.toString()));
  assert.ok(!endIds.has(late._id.toString()));
});

test('activity list supports combined filters and inclusive date ranges', async () => {
  const visitorId = `combined-${testToken}`;
  const sessionId = `combined-session-${testToken}`;
  const timestamp = new Date('2025-03-10T12:00:00.000Z');
  const matching = await createActivityFixture({
    companyId: companyFixture._id,
    visitorId,
    eventType: 'PRODUCT_PAGE_VISIT',
    sessionId,
    timestamp,
  });
  await createActivityFixture({
    companyId: companyFixture._id,
    visitorId,
    eventType: 'PRODUCT_PAGE_VISIT',
    sessionId,
    timestamp: new Date('2025-03-12T12:00:00.000Z'),
  });

  const query = new URLSearchParams({
    companyId: companyFixture._id.toString(),
    visitorId,
    eventType: 'PRODUCT_PAGE_VISIT',
    sessionId,
    startDate: '2025-03-10T12:00:00.000Z',
    endDate: '2025-03-11T12:00:00.000Z',
  });
  const response = await getActivities(`?${query}`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body.activities.map((item) => item.id), [matching._id.toString()]);
  assert.equal(body.pagination.total, 1);
});

test('activity list defaults to newest first and paginates with custom page and limit', async () => {
  const sessionId = `pages-${testToken}`;
  const saved = [];
  for (let index = 1; index <= 12; index += 1) {
    saved.push(await createActivityFixture({
      sessionId,
      timestamp: new Date(Date.UTC(2025, 0, index)),
    }));
  }

  const defaultResponse = await getActivities(`?sessionId=${encodeURIComponent(sessionId)}`);
  const defaultBody = await defaultResponse.json();
  assert.equal(defaultResponse.status, 200);
  assert.deepEqual(defaultBody.activities.map((item) => item.id),
    saved.slice().reverse().slice(0, 10).map((item) => item._id.toString()));
  assert.deepEqual(defaultBody.pagination, { total: 12, page: 1, limit: 10, totalPages: 2 });

  const customResponse = await getActivities(`?sessionId=${encodeURIComponent(sessionId)}&page=2&limit=4`);
  const customBody = await customResponse.json();
  assert.equal(customResponse.status, 200);
  assert.deepEqual(customBody.activities.map((item) => item.id),
    saved.slice().reverse().slice(4, 8).map((item) => item._id.toString()));
  assert.deepEqual(customBody.pagination, { total: 12, page: 2, limit: 4, totalPages: 3 });
});

test('activity list returns an empty array and zero-result metadata when nothing matches', async () => {
  const response = await getActivities(`?sessionId=missing-${testToken}`);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.activities, []);
  assert.deepEqual(body.pagination, { total: 0, page: 1, limit: 10, totalPages: 0 });
});

test('activity filters validate company references and event types', async () => {
  const invalidCompany = await getActivities('?companyId=invalid');
  const missingCompany = await getActivities(`?companyId=${new mongoose.Types.ObjectId()}`);
  const invalidEventType = await getActivities('?eventType=UNKNOWN_EVENT');

  assert.equal(invalidCompany.status, 400);
  assert.equal(missingCompany.status, 404);
  assert.equal(invalidEventType.status, 400);
});

test('activity filters reject invalid dates, reversed ranges, and blank identifiers', async () => {
  for (const query of [
    '?startDate=not-a-date',
    '?endDate=not-a-date',
    '?startDate=2025-02-02&endDate=2025-02-01',
    '?visitorId=%20%20',
    '?sessionId=%20%20',
  ]) {
    assert.equal((await getActivities(query)).status, 400, query);
  }
});

test('activity list rejects unsupported query parameters and invalid pagination', async () => {
  for (const query of [
    '?sortBy=timestamp',
    '?page=0',
    '?page=1.2',
    '?page=nope',
    '?limit=0',
    '?limit=-1',
    '?limit=1.5',
    '?limit=101',
  ]) {
    assert.equal((await getActivities(query)).status, 400, query);
  }
});

test('activity detail returns 400 for invalid IDs and 404 for missing activities', async () => {
  assert.equal((await getActivity('invalid-id')).status, 400);
  assert.equal((await getActivity(new mongoose.Types.ObjectId().toString())).status, 404);
});

test('all four roles can list and retrieve activities', async () => {
  const activity = await createActivityFixture();
  for (const user of roleFixtures) {
    const listResponse = await getActivities(`?sessionId=${encodeURIComponent(activity.sessionId)}`, user.role);
    const detailResponse = await getActivity(activity._id.toString(), user.role);
    assert.equal(listResponse.status, 200, `${user.role} can list activities`);
    assert.equal(detailResponse.status, 200, `${user.role} can view activity details`);
  }
});

test('activity read endpoints require authentication while POST remains public', async () => {
  const activity = await createActivityFixture();
  const missingList = await fetch(`${baseUrl}/api/activities`);
  const missingDetail = await fetch(`${baseUrl}/api/activities/${activity._id}`);
  const publicPost = await postActivity(makeActivity({ visitorId: `still-public-${testToken}` }));
  const protectedLeads = await fetch(`${baseUrl}/api/leads`);

  assert.equal(missingList.status, 401);
  assert.equal(missingDetail.status, 401);
  assert.equal(publicPost.status, 201);
  assert.equal(protectedLeads.status, 401);
});
