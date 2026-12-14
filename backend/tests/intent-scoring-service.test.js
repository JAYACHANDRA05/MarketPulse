const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { after, before, test } = require('node:test');

const testMongoUri = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/marketpulse_test';
const testDatabaseName = new URL(testMongoUri).pathname.replace(/^\//, '');

if (testDatabaseName !== 'marketpulse_test') {
  throw new Error('Intent scoring tests only run against the marketpulse_test database.');
}

process.env.MONGO_URI = testMongoUri;

const mongoose = require('mongoose');
const connectDB = require('../src/config/db');
const Activity = require('../src/models/Activity');
const Company = require('../src/models/Company');
const calculateIntentScore = require('../src/services/intentScoringService');

const testToken = randomBytes(8).toString('hex');
const companyIds = [];
const activityIds = [];
let companySequence = 0;

async function createCompany() {
  companySequence += 1;
  const company = await Company.create({
    name: `Intent scoring company ${testToken} ${companySequence}`,
    industry: 'Technology',
    location: { city: 'Toronto', country: 'Canada' },
    companySize: 'Small',
    status: 'Prospect',
  });
  companyIds.push(company._id);
  return company;
}

async function addActivity(companyId, eventType) {
  const activity = await Activity.create({
    companyId,
    eventType,
    page: '/tracked-page',
    sessionId: `intent-session-${testToken}`,
  });
  activityIds.push(activity._id);
  return activity;
}

before(async () => {
  await connectDB();
  await Company.init();
  await Activity.init();
});

after(async () => {
  if (mongoose.connection.readyState === 1) {
    if (activityIds.length > 0) {
      await Activity.deleteMany({ _id: { $in: activityIds } });
    }
    if (companyIds.length > 0) {
      await Company.deleteMany({ _id: { $in: companyIds } });
    }
    await mongoose.disconnect();
  }
});

test('each approved event type contributes its exact point weight and breakdown', async () => {
  const cases = [
    ['HOMEPAGE_VISIT', 5],
    ['PRODUCT_PAGE_VISIT', 10],
    ['PRICING_PAGE_VISIT', 20],
    ['BROCHURE_DOWNLOAD', 15],
    ['CONTACT_FORM_SUBMISSION', 30],
    ['REPEATED_VISIT', 10],
  ];

  for (const [eventType, points] of cases) {
    const company = await createCompany();
    await addActivity(company._id, eventType);
    const result = await calculateIntentScore(company._id);

    assert.equal(result.companyId, company._id.toString());
    assert.equal(result.intentScore, points, eventType);
    assert.equal(result.intentLevel, 'Low', eventType);
    assert.deepEqual(result.activityBreakdown[eventType], { count: 1, points }, eventType);
    assert.equal((await Company.findById(company._id)).intentScore, points);
  }
});

test('multiple event types and repeated events are counted and scored together', async () => {
  const company = await createCompany();
  await addActivity(company._id, 'HOMEPAGE_VISIT');
  await addActivity(company._id, 'HOMEPAGE_VISIT');
  await addActivity(company._id, 'PRODUCT_PAGE_VISIT');
  await addActivity(company._id, 'PRICING_PAGE_VISIT');

  const result = await calculateIntentScore(company._id);
  assert.equal(result.intentScore, 40);
  assert.equal(result.intentLevel, 'Medium');
  assert.deepEqual(result.activityBreakdown.HOMEPAGE_VISIT, { count: 2, points: 10 });
  assert.deepEqual(result.activityBreakdown.PRODUCT_PAGE_VISIT, { count: 1, points: 10 });
  assert.deepEqual(result.activityBreakdown.PRICING_PAGE_VISIT, { count: 1, points: 20 });
  assert.deepEqual(result.activityBreakdown.BROCHURE_DOWNLOAD, { count: 0, points: 0 });
});

test('intent score is capped at 100 while breakdown reports all activity points', async () => {
  const company = await createCompany();
  for (let index = 0; index < 4; index += 1) {
    await addActivity(company._id, 'CONTACT_FORM_SUBMISSION');
  }

  const result = await calculateIntentScore(company._id);
  assert.equal(result.intentScore, 100);
  assert.equal(result.intentLevel, 'High');
  assert.deepEqual(result.activityBreakdown.CONTACT_FORM_SUBMISSION, { count: 4, points: 120 });
  assert.equal((await Company.findById(company._id)).intentScore, 100);
});

test('a company with no activities receives a zero score and Low intent level', async () => {
  const company = await createCompany();
  company.intentScore = 88;
  await company.save();

  const result = await calculateIntentScore(company._id);
  assert.equal(result.intentScore, 0);
  assert.equal(result.intentLevel, 'Low');
  assert.equal(Object.values(result.activityBreakdown).every((item) => item.count === 0 && item.points === 0), true);
  assert.equal((await Company.findById(company._id)).intentScore, 0);
});

test('intent level classification uses the requested boundary values', () => {
  assert.equal(calculateIntentScore.getIntentLevel(39), 'Low');
  assert.equal(calculateIntentScore.getIntentLevel(40), 'Medium');
  assert.equal(calculateIntentScore.getIntentLevel(69), 'Medium');
  assert.equal(calculateIntentScore.getIntentLevel(70), 'High');
});

test('the service validates company IDs and reports missing companies', async () => {
  await assert.rejects(calculateIntentScore('not-an-object-id'), (error) => {
    assert.equal(error.statusCode, 400);
    assert.equal(error.message, 'A valid company ID is required.');
    return true;
  });

  await assert.rejects(calculateIntentScore(new mongoose.Types.ObjectId()), (error) => {
    assert.equal(error.statusCode, 404);
    assert.equal(error.message, 'Company not found.');
    return true;
  });
});

test('re-running scoring without activity changes produces the same result', async () => {
  const company = await createCompany();
  await addActivity(company._id, 'BROCHURE_DOWNLOAD');
  await addActivity(company._id, 'REPEATED_VISIT');

  const firstResult = await calculateIntentScore(company._id);
  const secondResult = await calculateIntentScore(company._id);
  assert.deepEqual(secondResult, firstResult);
  assert.equal((await Company.findById(company._id)).intentScore, 25);
});

test('visitor-only activities do not contribute to a company score', async () => {
  const company = await createCompany();
  const anonymousActivity = await Activity.create({
    visitorId: `anonymous-${testToken}`,
    eventType: 'CONTACT_FORM_SUBMISSION',
    page: '/contact',
    sessionId: `anonymous-session-${testToken}`,
  });
  activityIds.push(anonymousActivity._id);

  const result = await calculateIntentScore(company._id);
  assert.equal(result.intentScore, 0);
});
