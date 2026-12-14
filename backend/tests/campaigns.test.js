const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { after, before, test } = require('node:test');

const testMongoUri = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/marketpulse_test';
const testDatabaseName = new URL(testMongoUri).pathname.replace(/^\//, '');
const previousJwtSecret = process.env.JWT_SECRET;

if (testDatabaseName !== 'marketpulse_test') {
  throw new Error('Campaign API tests only run against the marketpulse_test database.');
}

process.env.MONGO_URI = testMongoUri;
const testJwtSecret = randomBytes(48).toString('base64url');
process.env.JWT_SECRET = testJwtSecret;

const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const connectDB = require('../src/config/db');
const app = require('../src/app');
const Campaign = require('../src/models/Campaign');
const CampaignAccount = require('../src/models/CampaignAccount');
const Company = require('../src/models/Company');
const User = require('../src/models/User');
const Lead = require('../src/models/Lead');
const Activity = require('../src/models/Activity');

const testToken = randomBytes(8).toString('hex');
const campaignNamePrefix = `Campaign API ${testToken}`;
const companyName = `Campaign API Company ${testToken}`;
const roleFixtures = ['Admin', 'Marketing Manager', 'Sales Manager', 'Sales Representative'].map((role) => ({
  _id: new mongoose.Types.ObjectId(),
  name: `Campaign test ${role}`,
  email: `${role.toLowerCase().replaceAll(' ', '-')}-${testToken}@example.test`,
  role,
  isActive: true,
}));
const campaignIds = [];
const leadIds = [];
const activityIds = [];
let companyFixture;
let originalUserFindById;
let server;
let baseUrl;

function tokenFor(role = 'Admin') {
  const user = roleFixtures.find((fixture) => fixture.role === role);
  return jwt.sign({ id: user._id.toString(), role }, testJwtSecret);
}

function campaignBody(overrides = {}) {
  return {
    name: `${campaignNamePrefix} ${randomBytes(4).toString('hex')}`,
    description: 'Campaign test description',
    type: 'Email',
    startDate: '2026-04-01T00:00:00.000Z',
    endDate: '2026-04-30T00:00:00.000Z',
    ...overrides,
  };
}

async function request(path, options = {}) {
  const { method = 'GET', body, role = 'Admin' } = options;
  const authorization = Object.hasOwn(options, 'authorization')
    ? options.authorization
    : `Bearer ${tokenFor(role)}`;
  const headers = {};
  if (authorization !== undefined) headers.Authorization = authorization;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return fetch(`${baseUrl}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function createCampaign(overrides = {}, role = 'Admin') {
  const response = await request('/api/campaigns', { method: 'POST', body: campaignBody(overrides), role });
  const body = await response.json();
  if (response.status === 201) campaignIds.push(body.campaign.id);
  return { response, body };
}

before(async () => {
  await connectDB();
  await User.init();
  await Company.init();
  await Campaign.init();
  await CampaignAccount.init();
  await Lead.init();
  await Activity.init();

  companyFixture = await Company.create({
    name: companyName,
    industry: 'Technology',
    location: { city: 'Toronto', country: 'Canada' },
    companySize: 'Small',
    status: 'Prospect',
  });

  originalUserFindById = User.findById;
  User.findById = function findByIdWithCampaignRoleFixtures(id) {
    const fixture = roleFixtures.find((user) => user._id.toString() === id.toString());
    if (fixture) return { select: async () => fixture };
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
  if (originalUserFindById) User.findById = originalUserFindById;
  if (server) await new Promise((resolve) => server.close(resolve));

  if (mongoose.connection.readyState === 1) {
    await CampaignAccount.deleteMany({ campaignId: { $in: campaignIds } });
    await Campaign.deleteMany({ _id: { $in: campaignIds } });
    await Lead.deleteMany({ _id: { $in: leadIds } });
    await Activity.deleteMany({ _id: { $in: activityIds } });
    if (companyFixture) await Company.deleteOne({ _id: companyFixture._id });
    await mongoose.disconnect();
  }

  if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousJwtSecret;
});

test('Campaign schema validates required fields, enums, date order and defaults', async () => {
  const createdBy = roleFixtures[0]._id;
  const campaign = new Campaign({
    name: '  Spring Campaign  ',
    startDate: new Date('2026-04-01'),
    endDate: new Date('2026-04-01'),
    createdBy,
  });
  await campaign.validate();
  assert.equal(campaign.name, 'Spring Campaign');
  assert.equal(campaign.status, 'Draft');
  assert.equal(campaign.type, undefined);

  await assert.rejects(new Campaign({ createdBy }).validate(), (error) => error.name === 'ValidationError');
  await assert.rejects(new Campaign({ name: 'Bad type', type: 'Webinar', startDate: new Date(), endDate: new Date(), createdBy }).validate(), (error) => error.name === 'ValidationError');
  await assert.rejects(new Campaign({ name: 'Bad status', status: 'Running', startDate: new Date(), endDate: new Date(), createdBy }).validate(), (error) => error.name === 'ValidationError');
  await assert.rejects(new Campaign({ name: 'Bad dates', startDate: new Date('2026-04-02'), endDate: new Date('2026-04-01'), createdBy }).validate(), (error) => error.name === 'ValidationError' && Boolean(error.errors.endDate));
});

test('CampaignAccount enforces its required references and unique pair index', async () => {
  await assert.rejects(new CampaignAccount({ campaignId: new mongoose.Types.ObjectId() }).validate(), (error) => error.name === 'ValidationError');
  assert.ok(CampaignAccount.schema.indexes().some(([keys, options]) => (
    JSON.stringify(keys) === JSON.stringify({ campaignId: 1, companyId: 1 }) && options.unique === true
  )));
});

test('campaign reads require authentication and are available to all four roles', async () => {
  const unauthorized = await request('/api/campaigns', { authorization: undefined });
  assert.equal(unauthorized.status, 401);

  const created = await createCampaign();
  assert.equal(created.response.status, 201);
  const listedItem = created.body.campaign;

  for (const role of ['Admin', 'Marketing Manager', 'Sales Manager', 'Sales Representative']) {
    const listResponse = await request('/api/campaigns', { role });
    const listBody = await listResponse.json();
    assert.equal(listResponse.status, 200, `${role} can list campaigns`);
    assert.ok(listBody.campaigns.some((campaign) => campaign.id === listedItem.id));

    const detailResponse = await request(`/api/campaigns/${listedItem.id}`, { role });
    const detailBody = await detailResponse.json();
    assert.equal(detailResponse.status, 200, `${role} can read campaign details`);
    assert.equal(detailBody.campaign.id, listedItem.id);
    assert.deepEqual(detailBody.campaign.companies, []);
  }
});

test('create and update use safe responses and Admin and Marketing Manager can manage campaigns', async () => {
  const admin = await createCampaign({ name: `  ${campaignNamePrefix} Admin  ` });
  assert.equal(admin.response.status, 201);
  assert.equal(admin.body.campaign.name, `${campaignNamePrefix} Admin`);
  assert.equal(admin.body.campaign.status, 'Draft');
  assert.equal(admin.body.campaign.createdBy, roleFixtures[0]._id.toString());
  assert.deepEqual(Object.keys(admin.body.campaign).sort(), [
    'companies', 'createdAt', 'createdBy', 'description', 'endDate', 'id', 'name', 'startDate', 'status', 'type', 'updatedAt',
  ]);

  const marketing = await createCampaign({ name: `${campaignNamePrefix} Marketing` }, 'Marketing Manager');
  assert.equal(marketing.response.status, 201);

  const updated = await request(`/api/campaigns/${admin.body.campaign.id}`, {
    method: 'PUT',
    body: { name: 'Updated campaign', status: 'Active', endDate: '2026-05-01' },
  });
  const updatedBody = await updated.json();
  assert.equal(updated.status, 200);
  assert.equal(updatedBody.campaign.name, 'Updated campaign');
  assert.equal(updatedBody.campaign.status, 'Active');
  assert.equal(updatedBody.campaign.startDate, admin.body.campaign.startDate);

  const marketingUpdate = await request(`/api/campaigns/${marketing.body.campaign.id}`, {
    method: 'PUT', role: 'Marketing Manager', body: { status: 'Paused' },
  });
  assert.equal(marketingUpdate.status, 200);
});

test('campaign writes reject Sales roles, invalid fields and invalid dates', async () => {
  const salesCreate = await request('/api/campaigns', { method: 'POST', role: 'Sales Manager', body: campaignBody() });
  assert.equal(salesCreate.status, 403);

  const campaign = await createCampaign();
  const invalidBody = await request(`/api/campaigns/${campaign.body.campaign.id}`, { method: 'PUT', body: { createdBy: roleFixtures[1]._id.toString() } });
  const invalidDateOrder = await request(`/api/campaigns/${campaign.body.campaign.id}`, { method: 'PUT', body: { startDate: '2026-05-01' } });
  const invalidDate = await request('/api/campaigns', { method: 'POST', body: campaignBody({ startDate: 'not-a-date' }) });
  const invalidStatus = await request('/api/campaigns', { method: 'POST', body: campaignBody({ status: 'Live' }) });
  const invalidType = await request('/api/campaigns', { method: 'POST', body: campaignBody({ type: 'Webinar' }) });

  assert.equal(invalidBody.status, 400);
  assert.equal(invalidDateOrder.status, 400);
  assert.equal(invalidDate.status, 400);
  assert.equal(invalidStatus.status, 400);
  assert.equal(invalidType.status, 400);
});

test('campaign IDs and missing campaign records use 400 and 404 responses', async () => {
  const missingId = new mongoose.Types.ObjectId().toString();
  assert.equal((await request('/api/campaigns/not-an-id')).status, 400);
  assert.equal((await request(`/api/campaigns/${missingId}`)).status, 404);
  assert.equal((await request(`/api/campaigns/${missingId}`, { method: 'PUT', body: { status: 'Paused' } })).status, 404);
  assert.equal((await request(`/api/campaigns/${missingId}`, { method: 'DELETE' })).status, 404);
});

test('company assignment validates references, prevents duplicate pairs, and removes assignments', async () => {
  const campaign = await createCampaign();
  const campaignId = campaign.body.campaign.id;
  const invalid = await request(`/api/campaigns/${campaignId}/companies`, { method: 'POST', body: { companyIds: ['invalid'] } });
  const missingCompany = await request(`/api/campaigns/${campaignId}/companies`, { method: 'POST', body: { companyIds: [new mongoose.Types.ObjectId().toString()] } });
  const assigned = await request(`/api/campaigns/${campaignId}/companies`, { method: 'POST', body: { companyIds: [companyFixture._id.toString()] } });
  const assignedBody = await assigned.json();
  const duplicate = await request(`/api/campaigns/${campaignId}/companies`, { method: 'POST', body: { companyIds: [companyFixture._id.toString()] } });

  assert.equal(invalid.status, 400);
  assert.equal(missingCompany.status, 404);
  assert.equal(assigned.status, 200);
  assert.equal(assignedBody.campaign.companies[0].id, companyFixture._id.toString());
  assert.equal(duplicate.status, 409);
  assert.equal(await CampaignAccount.countDocuments({ campaignId, companyId: companyFixture._id }), 1);

  const removed = await request(`/api/campaigns/${campaignId}/companies/${companyFixture._id}`, { method: 'DELETE' });
  assert.equal(removed.status, 200);
  assert.equal(await CampaignAccount.countDocuments({ campaignId, companyId: companyFixture._id }), 0);
  assert.ok(await Company.findById(companyFixture._id));
});

test('campaign deletion cleans join records but preserves Company, Lead and Activity records', async () => {
  const campaign = await createCampaign();
  const campaignId = campaign.body.campaign.id;
  await CampaignAccount.create({ campaignId, companyId: companyFixture._id });
  const lead = await Lead.create({
    title: `${campaignNamePrefix} Lead`,
    companyId: companyFixture._id,
    assignedTo: roleFixtures[0]._id,
    campaignId,
  });
  leadIds.push(lead._id);
  const activity = await Activity.create({
    companyId: companyFixture._id,
    eventType: 'HOMEPAGE_VISIT',
    page: '/campaign-test',
    sessionId: testToken,
    campaignId,
  });
  activityIds.push(activity._id);

  const response = await request(`/api/campaigns/${campaignId}`, { method: 'DELETE' });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.message, 'Campaign deleted successfully.');
  assert.equal(await Campaign.findById(campaignId), null);
  assert.equal(await CampaignAccount.countDocuments({ campaignId }), 0);
  assert.ok(await Company.findById(companyFixture._id));
  assert.equal((await Lead.findById(lead._id)).campaignId.toString(), campaignId);
  assert.equal((await Activity.findById(activity._id)).campaignId.toString(), campaignId);
});

test('Sales roles cannot create assignments or delete campaigns', async () => {
  const campaign = await createCampaign();
  const assignment = await request(`/api/campaigns/${campaign.body.campaign.id}/companies`, {
    method: 'POST', role: 'Sales Representative', body: { companyIds: [companyFixture._id.toString()] },
  });
  const deletion = await request(`/api/campaigns/${campaign.body.campaign.id}`, { method: 'DELETE', role: 'Sales Manager' });
  assert.equal(assignment.status, 403);
  assert.equal(deletion.status, 403);
  assert.ok(await Campaign.findById(campaign.body.campaign.id));
});
