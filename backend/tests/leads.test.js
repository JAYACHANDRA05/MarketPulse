const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { after, before, test } = require('node:test');

const testMongoUri = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/marketpulse_test';
const testDatabaseName = new URL(testMongoUri).pathname.replace(/^\//, '');
const previousJwtSecret = process.env.JWT_SECRET;

if (testDatabaseName !== 'marketpulse_test') {
  throw new Error('Lead API tests only run against the marketpulse_test database.');
}

process.env.MONGO_URI = testMongoUri;
const testJwtSecret = randomBytes(48).toString('base64url');
process.env.JWT_SECRET = testJwtSecret;

const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const connectDB = require('../src/config/db');
const app = require('../src/app');
const Company = require('../src/models/Company');
const Contact = require('../src/models/Contact');
const Lead = require('../src/models/Lead');
const Notification = require('../src/models/Notification');
const User = require('../src/models/User');

const testToken = randomBytes(8).toString('hex');
const companyName = `Lead API Company ${testToken}`;
const alternateCompanyName = `Alternate Lead API Company ${testToken}`;
const leadTitles = [];
const roleFixtures = ['Admin', 'Sales Manager', 'Sales Representative', 'Marketing Manager']
  .map((role) => ({
    _id: new mongoose.Types.ObjectId(),
    name: `In-memory ${role} lead test identity`,
    email: `${role.toLowerCase().replaceAll(' ', '-')}-${testToken}@example.test`,
    role,
    isActive: true,
  }));
const inactiveUserFixture = {
  _id: new mongoose.Types.ObjectId(),
  name: 'Inactive lead test identity',
  role: 'Sales Representative',
  isActive: false,
};
let companyFixture;
let alternateCompanyFixture;
let contactFixture;
let alternateContactFixture;
let originalUserFindById;
let server;
let baseUrl;

function makeToken(user) {
  return jwt.sign({ id: user._id.toString(), role: user.role }, testJwtSecret);
}

function makeLead(overrides = {}) {
  return {
    title: `Lead ${testToken}`,
    companyId: companyFixture._id.toString(),
    assignedTo: roleFixtures.find((user) => user.role === 'Sales Representative')._id.toString(),
    ...overrides,
  };
}

async function postLead(body, role = 'Admin', tokenOverride) {
  const user = roleFixtures.find((fixture) => fixture.role === role);
  return fetch(`${baseUrl}/api/leads`, {
    method: 'POST',
    headers: {
      ...(tokenOverride !== undefined ? { Authorization: tokenOverride } : { Authorization: `Bearer ${makeToken(user)}` }),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

async function getLeads(role = 'Admin', tokenOverride, query = '') {
  const user = roleFixtures.find((fixture) => fixture.role === role);
  return fetch(`${baseUrl}/api/leads${query}`, {
    headers: tokenOverride !== undefined
      ? { Authorization: tokenOverride }
      : { Authorization: `Bearer ${makeToken(user)}` },
  });
}

async function getLead(id, role = 'Admin', tokenOverride) {
  const user = roleFixtures.find((fixture) => fixture.role === role);
  return fetch(`${baseUrl}/api/leads/${id}`, {
    headers: tokenOverride !== undefined
      ? { Authorization: tokenOverride }
      : { Authorization: `Bearer ${makeToken(user)}` },
  });
}

async function putLead(id, body, role = 'Admin', tokenOverride) {
  const user = roleFixtures.find((fixture) => fixture.role === role);
  return fetch(`${baseUrl}/api/leads/${id}`, {
    method: 'PUT',
    headers: {
      ...(tokenOverride !== undefined ? { Authorization: tokenOverride } : { Authorization: `Bearer ${makeToken(user)}` }),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

async function postLeadNote(id, body, role = 'Admin', tokenOverride) {
  const user = roleFixtures.find((fixture) => fixture.role === role);
  return fetch(`${baseUrl}/api/leads/${id}/notes`, {
    method: 'POST',
    headers: {
      ...(tokenOverride !== undefined ? { Authorization: tokenOverride } : { Authorization: `Bearer ${makeToken(user)}` }),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

async function getLeadNotes(id, role = 'Admin', tokenOverride) {
  const user = roleFixtures.find((fixture) => fixture.role === role);
  return fetch(`${baseUrl}/api/leads/${id}/notes`, {
    headers: tokenOverride !== undefined
      ? { Authorization: tokenOverride }
      : { Authorization: `Bearer ${makeToken(user)}` },
  });
}

async function deleteLead(id, role = 'Admin', tokenOverride) {
  const user = roleFixtures.find((fixture) => fixture.role === role);
  return fetch(`${baseUrl}/api/leads/${id}`, {
    method: 'DELETE',
    headers: tokenOverride !== undefined
      ? { Authorization: tokenOverride }
      : { Authorization: `Bearer ${makeToken(user)}` },
  });
}

async function convertLead(id, role = 'Admin', body, tokenOverride) {
  const user = roleFixtures.find((fixture) => fixture.role === role);
  return fetch(`${baseUrl}/api/leads/${id}/convert`, {
    method: 'POST',
    headers: {
      ...(tokenOverride !== undefined ? { Authorization: tokenOverride } : { Authorization: `Bearer ${makeToken(user)}` }),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function createLeadFixture(overrides = {}) {
  const lead = await Lead.create(makeLead({ title: `Lead Update ${randomBytes(5).toString('hex')}`, ...overrides }));
  leadTitles.push(lead.title);
  return lead;
}

async function createLeadWithTitle(title, overrides = {}) {
  const lead = await Lead.create(makeLead({ ...overrides, title }));
  leadTitles.push(title);
  return lead;
}

before(async () => {
  await connectDB();
  await User.init();
  await Company.init();
  await Contact.init();
  await Lead.init();

  companyFixture = await Company.create({
    name: companyName,
    industry: 'Technology',
    location: { city: 'Montreal', country: 'Canada' },
    companySize: 'Small',
    status: 'Prospect',
  });
  alternateCompanyFixture = await Company.create({
    name: alternateCompanyName,
    industry: 'Finance',
    location: { city: 'Ottawa', country: 'Canada' },
    companySize: 'Small',
    status: 'Prospect',
  });
  contactFixture = await Contact.create({
    firstName: `Lead Contact ${testToken}`,
    lastName: 'Fixture',
    companyId: companyFixture._id,
  });
  alternateContactFixture = await Contact.create({
    firstName: `Alternate Lead Contact ${testToken}`,
    lastName: 'Fixture',
    companyId: alternateCompanyFixture._id,
  });

  originalUserFindById = User.findById;
  User.findById = function findByIdWithLeadRoleFixtures(id) {
    const fixture = [...roleFixtures, inactiveUserFixture]
      .find((user) => user._id.toString() === id.toString());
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
    const testLeads = await Lead.find({ title: { $in: leadTitles } }).select('_id');
    await Notification.deleteMany({ relatedLead: { $in: testLeads.map((lead) => lead._id) } });
    await Lead.deleteMany({ title: { $in: leadTitles } });
    await Contact.deleteMany({ _id: { $in: [contactFixture?._id, alternateContactFixture?._id] } });
    await Company.deleteMany({ name: { $in: [companyName, alternateCompanyName] } });
    await mongoose.disconnect();
  }
  if (previousJwtSecret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = previousJwtSecret;
  }
});

test('Lead schema defines the required references, status default, timestamps, and indexes', () => {
  assert.equal(Lead.schema.path('status').defaultValue, 'New');
  assert.equal(Lead.schema.options.timestamps, true);
  for (const expected of [
    { companyId: 1 },
    { contactId: 1 },
    { assignedTo: 1 },
    { status: 1 },
    { createdAt: 1 },
  ]) {
    assert.ok(Lead.schema.indexes().some(([keys]) => JSON.stringify(keys) === JSON.stringify(expected)));
  }
  assert.equal(Lead.schema.path('campaignId').options.ref, 'Campaign');
});

test('an authorized user creates a lead with safe fields and valid references', async () => {
  const leadData = makeLead({
    title: `  Lead Create ${testToken}  `,
    contactId: contactFixture._id.toString(),
    estimatedValue: 12500,
    notes: [{
      text: '  Follow up next week  ',
      addedBy: roleFixtures.find((user) => user.role === 'Sales Manager')._id.toString(),
    }],
  });
  leadTitles.push(leadData.title.trim());

  const response = await postLead(leadData);
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.lead.title, leadData.title.trim());
  assert.equal(body.lead.status, 'New');
  assert.equal(body.lead.companyId, companyFixture._id.toString());
  assert.equal(body.lead.contactId, contactFixture._id.toString());
  assert.equal(body.lead.assignedTo, leadData.assignedTo);
  assert.equal(body.lead.estimatedValue, 12500);
  assert.deepEqual(body.lead.notes.map(({ text, addedBy }) => ({ text, addedBy })), [{
    text: 'Follow up next week',
    addedBy: roleFixtures.find((user) => user.role === 'Sales Manager')._id.toString(),
  }]);
  assert.deepEqual(Object.keys(body.lead).sort(), [
    'assignedTo', 'campaignId', 'companyId', 'contactId', 'convertedAt', 'createdAt', 'estimatedValue',
    'id', 'notes', 'status', 'title', 'updatedAt',
  ]);
  assert.equal(body.lead.campaignId, null);
  assert.equal(body.lead.convertedAt, null);
});

test('lead creation requires title, companyId, and assignedTo', async () => {
  const validLead = makeLead();
  for (const field of ['title', 'companyId', 'assignedTo']) {
    const body = { ...validLead };
    delete body[field];
    assert.equal((await postLead(body)).status, 400, `${field} is required`);
  }
  assert.equal((await postLead({ ...validLead, title: '  ' })).status, 400);
});

test('lead creation validates company IDs and company existence', async () => {
  assert.equal((await postLead(makeLead({ companyId: 'invalid' }))).status, 400);
  assert.equal((await postLead(makeLead({ companyId: new mongoose.Types.ObjectId().toString() }))).status, 404);
});

test('lead creation validates optional contact IDs, existence, and company relationship', async () => {
  assert.equal((await postLead(makeLead({ contactId: 'invalid' }))).status, 400);
  assert.equal((await postLead(makeLead({ contactId: new mongoose.Types.ObjectId().toString() }))).status, 404);
  assert.equal((await postLead(makeLead({
    companyId: alternateCompanyFixture._id.toString(),
    contactId: contactFixture._id.toString(),
  }))).status, 400);
});

test('lead creation validates assigned users as existing and active', async () => {
  assert.equal((await postLead(makeLead({ assignedTo: 'invalid' }))).status, 400);
  assert.equal((await postLead(makeLead({ assignedTo: new mongoose.Types.ObjectId().toString() }))).status, 404);
  assert.equal((await postLead(makeLead({ assignedTo: inactiveUserFixture._id.toString() }))).status, 400);
});

test('lead creation validates status, estimated value, and note fields', async () => {
  assert.equal((await postLead(makeLead({ status: 'Unknown' }))).status, 400);
  for (const estimatedValue of [-1, '100', Number.NaN]) {
    assert.equal((await postLead(makeLead({ estimatedValue }))).status, 400);
  }
  assert.equal((await postLead(makeLead({ notes: [{ text: 'Note without user' }] }))).status, 400);
  assert.equal((await postLead(makeLead({ notes: [{ text: 'Valid text', addedBy: 'invalid' }] }))).status, 400);
  assert.equal((await postLead(makeLead({ notes: [{
    text: 'Valid text',
    addedBy: new mongoose.Types.ObjectId().toString(),
  }] }))).status, 404);
});

test('lead creation rejects unexpected and server-managed fields', async () => {
  const validLead = makeLead();
  for (const extra of [
    { unexpected: true },
    { convertedAt: new Date().toISOString() },
    { campaignId: new mongoose.Types.ObjectId().toString() },
  ]) {
    assert.equal((await postLead({ ...validLead, ...extra })).status, 400);
  }
});

test('Sales Manager and Sales Representative can create leads', async () => {
  for (const role of ['Sales Manager', 'Sales Representative']) {
    const body = makeLead({ title: `Lead ${role} ${testToken}` });
    leadTitles.push(body.title);
    assert.equal((await postLead(body, role)).status, 201, `${role} can create leads`);
  }
});

test('lead listing returns lead fields and references to every permitted role', async () => {
  const listMarker = `LeadList-${randomBytes(6).toString('hex')}`;
  const created = await createLeadWithTitle(`${listMarker} ${testToken}`);

  for (const role of ['Admin', 'Sales Manager', 'Sales Representative']) {
    const response = await getLeads(role, undefined, `?search=${encodeURIComponent(listMarker)}`);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.pagination.total, 1);
    assert.equal(body.pagination.page, 1);
    assert.equal(body.pagination.limit, 10);
    assert.equal(body.pagination.totalPages, 1);
    assert.ok(body.leads.some((lead) => lead.id === created._id.toString()));
    const listed = body.leads.find((lead) => lead.id === created._id.toString());
    assert.equal(listed.companyId, companyFixture._id.toString());
    assert.equal(listed.assignedTo, created.assignedTo.toString());
  }
});

test('an empty lead collection returns a successful empty array', async () => {
  const response = await getLeads('Admin', undefined, `?search=NoMatchingLead-${testToken}`);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.leads, []);
  assert.deepEqual(body.pagination, { total: 0, page: 1, limit: 10, totalPages: 0 });
});

test('lead search matches partial titles without case sensitivity', async () => {
  const lead = await createLeadWithTitle(`Special Search ${testToken} Prospect`);
  await createLeadWithTitle(`Other title ${testToken}`);
  const response = await getLeads('Admin', undefined, `?search=${encodeURIComponent(`sPeCiAl sEaRcH ${testToken}`)}`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body.leads.map((item) => item.id), [lead._id.toString()]);
  assert.equal(body.pagination.total, 1);
});

test('lead search escapes regular expression characters and returns empty results for no match', async () => {
  const literalLead = await createLeadWithTitle(`Literal A.B ${testToken}`);
  await createLeadWithTitle(`Literal AxB ${testToken}`);
  const literalResponse = await getLeads('Admin', undefined, `?search=${encodeURIComponent(`A.B ${testToken}`)}`);
  const noMatchResponse = await getLeads('Admin', undefined, `?search=${encodeURIComponent(`NoMatch-${testToken}`)}`);
  const literalBody = await literalResponse.json();
  const noMatchBody = await noMatchResponse.json();

  assert.deepEqual(literalBody.leads.map((item) => item.id), [literalLead._id.toString()]);
  assert.deepEqual(noMatchBody.leads, []);
  assert.deepEqual(noMatchBody.pagination, { total: 0, page: 1, limit: 10, totalPages: 0 });
});

test('lead listing filters by status and combines status with title search', async () => {
  const marker = `StatusFilter-${testToken}`;
  const qualifiedLead = await createLeadWithTitle(`${marker} Qualified`, { status: 'Qualified' });
  await createLeadWithTitle(`${marker} New`, { status: 'New' });
  await createLeadWithTitle(`Unrelated Qualified ${testToken}`, { status: 'Qualified' });

  const statusResponse = await getLeads('Admin', undefined, '?status=Qualified');
  const combinedResponse = await getLeads('Admin', undefined,
    `?search=${encodeURIComponent(marker)}&status=Qualified`);
  const statusBody = await statusResponse.json();
  const combinedBody = await combinedResponse.json();

  assert.ok(statusBody.leads.every((lead) => lead.status === 'Qualified'));
  assert.ok(statusBody.pagination.total >= 2);
  assert.deepEqual(combinedBody.leads.map((lead) => lead.id), [qualifiedLead._id.toString()]);
  assert.equal(combinedBody.pagination.total, 1);
});

test('lead listing supports ascending and descending sort for every approved field', async () => {
  const marker = `Sort-${testToken}`;
  const source = [
    {
      title: `${marker} Charlie`, status: 'New', estimatedValue: 300,
      createdAt: new Date('2024-01-03T00:00:00.000Z'), updatedAt: new Date('2024-01-01T00:00:00.000Z'),
    },
    {
      title: `${marker} Alpha`, status: 'Qualified', estimatedValue: 100,
      createdAt: new Date('2024-01-01T00:00:00.000Z'), updatedAt: new Date('2024-01-03T00:00:00.000Z'),
    },
    {
      title: `${marker} Bravo`, status: 'Contacted', estimatedValue: 200,
      createdAt: new Date('2024-01-02T00:00:00.000Z'), updatedAt: new Date('2024-01-02T00:00:00.000Z'),
    },
  ];
  const created = [];
  for (const fields of source) {
    const lead = await createLeadWithTitle(fields.title, {
      status: fields.status,
      estimatedValue: fields.estimatedValue,
    });
    await Lead.collection.updateOne(
      { _id: lead._id },
      { $set: { createdAt: fields.createdAt, updatedAt: fields.updatedAt } },
    );
    created.push({ ...fields, id: lead._id.toString() });
  }

  for (const sortBy of ['createdAt', 'updatedAt', 'title', 'status', 'estimatedValue']) {
    const sortValue = (lead) => lead[sortBy];
    const ascending = [...created].sort((left, right) => sortValue(left) < sortValue(right) ? -1 : 1);
    for (const order of ['asc', 'desc']) {
      const expected = order === 'asc' ? ascending : [...ascending].reverse();
      const response = await getLeads('Admin', undefined,
        `?search=${encodeURIComponent(marker)}&sortBy=${sortBy}&order=${order}`);
      const body = await response.json();
      assert.equal(response.status, 200);
      assert.deepEqual(body.leads.map((lead) => lead.id), expected.map((lead) => lead.id), `${sortBy} ${order}`);
    }
  }
});

test('lead listing defaults to createdAt descending and uses default page size', async () => {
  const marker = `DefaultPage-${testToken}`;
  const created = [];
  for (let index = 1; index <= 12; index += 1) {
    const lead = await createLeadWithTitle(`${marker} ${String(index).padStart(2, '0')}`);
    const createdAt = new Date(Date.UTC(2023, 0, index));
    await Lead.collection.updateOne({ _id: lead._id }, { $set: { createdAt } });
    created.push({ id: lead._id.toString(), createdAt });
  }
  const expected = [...created].sort((left, right) => right.createdAt - left.createdAt);
  const response = await getLeads('Admin', undefined, `?search=${encodeURIComponent(marker)}`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body.leads.map((lead) => lead.id), expected.slice(0, 10).map((lead) => lead.id));
  assert.deepEqual(body.pagination, { total: 12, page: 1, limit: 10, totalPages: 2 });
});

test('lead listing supports custom page and limit with matching pagination metadata', async () => {
  const marker = `CustomPage-${testToken}`;
  const created = [];
  for (let index = 1; index <= 12; index += 1) {
    const lead = await createLeadWithTitle(`${marker} ${String(index).padStart(2, '0')}`);
    const createdAt = new Date(Date.UTC(2022, 0, index));
    await Lead.collection.updateOne({ _id: lead._id }, { $set: { createdAt } });
    created.push({ id: lead._id.toString(), createdAt });
  }
  const expected = [...created].sort((left, right) => right.createdAt - left.createdAt);
  const response = await getLeads('Admin', undefined,
    `?search=${encodeURIComponent(marker)}&page=2&limit=4`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body.leads.map((lead) => lead.id), expected.slice(4, 8).map((lead) => lead.id));
  assert.deepEqual(body.pagination, { total: 12, page: 2, limit: 4, totalPages: 3 });
});

test('lead listing rejects invalid filters, sort options, and pagination values', async () => {
  const invalidQueries = [
    '?status=Unknown',
    '?sortBy=companyId',
    '?sortBy=',
    '?order=sideways',
    '?page=0',
    '?page=-1',
    '?page=1.5',
    '?page=abc',
    '?limit=0',
    '?limit=-2',
    '?limit=2.5',
    '?limit=abc',
    '?limit=101',
  ];
  for (const query of invalidQueries) {
    const response = await getLeads('Admin', undefined, query);
    assert.equal(response.status, 400, `${query} is rejected`);
  }
});

test('lead endpoints require authentication and forbid Marketing Managers', async () => {
  const validLead = makeLead();
  const unauthenticatedCreate = await fetch(`${baseUrl}/api/leads`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(validLead),
  });
  const invalidTokenCreate = await postLead(validLead, 'Admin', 'Bearer invalid-token');
  const unauthenticatedList = await fetch(`${baseUrl}/api/leads`);
  const marketingCreate = await postLead(validLead, 'Marketing Manager');
  const marketingList = await getLeads('Marketing Manager');

  assert.equal(unauthenticatedCreate.status, 401);
  assert.equal(invalidTokenCreate.status, 401);
  assert.equal(unauthenticatedList.status, 401);
  assert.equal(marketingCreate.status, 403);
  assert.equal(marketingList.status, 403);
});

test('all permitted roles can retrieve lead details using the list response fields', async () => {
  const lead = await createLeadFixture({ contactId: contactFixture._id });
  for (const role of ['Admin', 'Sales Manager', 'Sales Representative']) {
    const response = await getLead(lead._id.toString(), role);
    const body = await response.json();
    assert.equal(response.status, 200, `${role} can retrieve lead details`);
    assert.equal(body.lead.id, lead._id.toString());
    assert.equal(body.lead.contactId, contactFixture._id.toString());
    assert.deepEqual(Object.keys(body.lead).sort(), [
      'assignedTo', 'campaignId', 'companyId', 'contactId', 'convertedAt', 'createdAt', 'estimatedValue',
      'id', 'notes', 'status', 'title', 'updatedAt',
    ]);
  }
});

test('lead detail returns HTTP 400 for an invalid ID and HTTP 404 for a missing lead', async () => {
  const invalid = await getLead('not-an-object-id');
  const missing = await getLead(new mongoose.Types.ObjectId().toString());
  assert.equal(invalid.status, 400);
  assert.deepEqual(await invalid.json(), { message: 'A valid lead ID is required.' });
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { message: 'Lead not found.' });
});

test('a one-field lead update preserves fields that were not supplied', async () => {
  const lead = await createLeadFixture({ contactId: contactFixture._id, estimatedValue: 90 });
  const before = {
    companyId: lead.companyId.toString(),
    contactId: lead.contactId.toString(),
    assignedTo: lead.assignedTo.toString(),
    status: lead.status,
    estimatedValue: lead.estimatedValue,
    notes: lead.notes.map((note) => ({ text: note.text, addedBy: note.addedBy.toString() })),
  };
  const response = await putLead(lead._id.toString(), { title: 'Renamed lead' });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.lead.title, 'Renamed lead');
  assert.deepEqual({
    companyId: body.lead.companyId,
    contactId: body.lead.contactId,
    assignedTo: body.lead.assignedTo,
    status: body.lead.status,
    estimatedValue: body.lead.estimatedValue,
    notes: body.lead.notes.map((note) => ({ text: note.text, addedBy: note.addedBy })),
  }, before);
});

test('each supported lead field can be updated individually', async () => {
  const salesManager = roleFixtures.find((user) => user.role === 'Sales Manager');
  const updates = [
    [{ title: 'New lead title' }, (body) => assert.equal(body.title, 'New lead title')],
    [{ companyId: alternateCompanyFixture._id.toString() }, (body) => {
      assert.equal(body.companyId, alternateCompanyFixture._id.toString());
    }],
    [{ contactId: contactFixture._id.toString() }, (body) => {
      assert.equal(body.contactId, contactFixture._id.toString());
    }],
    [{ assignedTo: salesManager._id.toString() }, (body) => assert.equal(body.assignedTo, salesManager._id.toString())],
    [{ status: 'Qualified' }, (body) => assert.equal(body.status, 'Qualified')],
    [{ estimatedValue: 500 }, (body) => assert.equal(body.estimatedValue, 500)],
  ];

  for (const [fields, assertUpdated] of updates) {
    const lead = await createLeadFixture();
    const response = await putLead(lead._id.toString(), fields);
    const body = await response.json();
    assert.equal(response.status, 200);
    assertUpdated(body.lead);
  }
});

test('multiple lead fields can be updated together when references remain consistent', async () => {
  const lead = await createLeadFixture();
  const response = await putLead(lead._id.toString(), {
    title: 'Multi-field update',
    companyId: alternateCompanyFixture._id.toString(),
    contactId: alternateContactFixture._id.toString(),
    status: 'Proposal',
    estimatedValue: 7000,
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.lead.title, 'Multi-field update');
  assert.equal(body.lead.companyId, alternateCompanyFixture._id.toString());
  assert.equal(body.lead.contactId, alternateContactFixture._id.toString());
  assert.equal(body.lead.status, 'Proposal');
  assert.equal(body.lead.estimatedValue, 7000);
});

test('lead update returns 400 for invalid ID and 404 for a missing lead', async () => {
  assert.equal((await putLead('not-an-object-id', { title: 'Updated' })).status, 400);
  assert.equal((await putLead(new mongoose.Types.ObjectId().toString(), { title: 'Updated' })).status, 404);
});

test('lead update validates company, contact, and assignment references', async () => {
  const lead = await createLeadFixture();
  const badCompanyId = await putLead(lead._id.toString(), { companyId: 'invalid' });
  const missingCompany = await putLead(lead._id.toString(), { companyId: new mongoose.Types.ObjectId().toString() });
  const badContactId = await putLead(lead._id.toString(), { contactId: 'invalid' });
  const missingContact = await putLead(lead._id.toString(), { contactId: new mongoose.Types.ObjectId().toString() });
  const badAssignee = await putLead(lead._id.toString(), { assignedTo: 'invalid' });
  const missingAssignee = await putLead(lead._id.toString(), { assignedTo: new mongoose.Types.ObjectId().toString() });
  const inactiveAssignee = await putLead(lead._id.toString(), { assignedTo: inactiveUserFixture._id.toString() });

  assert.equal(badCompanyId.status, 400);
  assert.equal(missingCompany.status, 404);
  assert.equal(badContactId.status, 400);
  assert.equal(missingContact.status, 404);
  assert.equal(badAssignee.status, 400);
  assert.equal(missingAssignee.status, 404);
  assert.equal(inactiveAssignee.status, 400);
});

test('lead update rejects contact-company mismatches for new and retained contacts', async () => {
  const lead = await createLeadFixture({ contactId: contactFixture._id });
  const suppliedMismatch = await putLead(lead._id.toString(), {
    contactId: alternateContactFixture._id.toString(),
  });
  const changedCompanyOnly = await putLead(lead._id.toString(), {
    companyId: alternateCompanyFixture._id.toString(),
  });

  assert.equal(suppliedMismatch.status, 400);
  assert.equal(changedCompanyOnly.status, 400);
});

test('lead update validates status, estimated value, and title', async () => {
  const lead = await createLeadFixture();
  assert.equal((await putLead(lead._id.toString(), { status: 'Unknown' })).status, 400);
  assert.equal((await putLead(lead._id.toString(), { estimatedValue: -1 })).status, 400);
  assert.equal((await putLead(lead._id.toString(), { estimatedValue: '10' })).status, 400);
  assert.equal((await putLead(lead._id.toString(), { title: '  ' })).status, 400);
});

test('lead update rejects unexpected and protected fields without changing notes or lifecycle fields', async () => {
  const noteUser = roleFixtures.find((user) => user.role === 'Sales Manager');
  const lead = await createLeadFixture({
    notes: [{ text: 'Existing note', addedBy: noteUser._id }],
    convertedAt: new Date('2025-01-01T00:00:00.000Z'),
    campaignId: new mongoose.Types.ObjectId(),
  });
  const before = await Lead.findById(lead._id);

  for (const field of ['notes', 'convertedAt', 'campaignId', 'otherField']) {
    const response = await putLead(lead._id.toString(), { [field]: field === 'notes' ? [] : 'not-allowed' });
    assert.equal(response.status, 400, `${field} cannot be updated`);
  }

  const afterLead = await Lead.findById(lead._id);
  assert.deepEqual(afterLead.notes.map((note) => note.text), ['Existing note']);
  assert.equal(afterLead.convertedAt.toISOString(), before.convertedAt.toISOString());
  assert.equal(afterLead.campaignId.toString(), before.campaignId.toString());
});

test('lead detail and update authorization allows sales roles and forbids Marketing Managers', async () => {
  const lead = await createLeadFixture();
  for (const role of ['Admin', 'Sales Manager', 'Sales Representative']) {
    assert.equal((await getLead(lead._id.toString(), role)).status, 200, `${role} can read a lead`);
    assert.equal((await putLead(lead._id.toString(), { title: `Updated by ${role}` }, role)).status, 200,
      `${role} can update a lead`);
  }

  assert.equal((await getLead(lead._id.toString(), 'Marketing Manager')).status, 403);
  assert.equal((await putLead(lead._id.toString(), { title: 'Forbidden' }, 'Marketing Manager')).status, 403);
});

test('lead detail and update require authentication', async () => {
  const lead = await createLeadFixture();
  const missingRead = await fetch(`${baseUrl}/api/leads/${lead._id}`);
  const invalidRead = await getLead(lead._id.toString(), 'Admin', 'Bearer invalid-token');
  const missingUpdate = await fetch(`${baseUrl}/api/leads/${lead._id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Unauthenticated' }),
  });
  const invalidUpdate = await putLead(lead._id.toString(), { title: 'Invalid token' }, 'Admin', 'Bearer invalid-token');

  assert.equal(missingRead.status, 401);
  assert.equal(invalidRead.status, 401);
  assert.equal(missingUpdate.status, 401);
  assert.equal(invalidUpdate.status, 401);
});

test('an authorized user can append a trimmed note with a server timestamp and authenticated author', async () => {
  const lead = await createLeadFixture();
  const manager = roleFixtures.find((user) => user.role === 'Sales Manager');
  const startedAt = new Date();
  const response = await postLeadNote(lead._id.toString(), { text: '  Called the prospect  ' }, 'Sales Manager');
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.note.text, 'Called the prospect');
  assert.equal(body.note.addedBy, manager._id.toString());
  assert.ok(new Date(body.note.createdAt) >= startedAt);
  assert.deepEqual(Object.keys(body.note).sort(), ['addedBy', 'createdAt', 'text']);
});

test('adding multiple notes appends each one without replacing existing notes', async () => {
  const admin = roleFixtures.find((user) => user.role === 'Admin');
  const lead = await createLeadFixture({ notes: [{ text: 'Original note', addedBy: admin._id }] });

  const firstResponse = await postLeadNote(lead._id.toString(), { text: 'First added note' });
  const secondResponse = await postLeadNote(lead._id.toString(), { text: 'Second added note' });
  assert.equal(firstResponse.status, 201);
  assert.equal(secondResponse.status, 201);

  const savedLead = await Lead.findById(lead._id).select('notes');
  assert.deepEqual(savedLead.notes.map((note) => note.text), [
    'Original note',
    'First added note',
    'Second added note',
  ]);
});

test('lead note creation rejects client-supplied addedBy and unexpected fields', async () => {
  const lead = await createLeadFixture();
  const clientAuthorship = await postLeadNote(lead._id.toString(), {
    text: 'Client authored?',
    addedBy: roleFixtures[1]._id.toString(),
  });
  const unexpectedField = await postLeadNote(lead._id.toString(), { text: 'Note', createdAt: new Date() });

  assert.equal(clientAuthorship.status, 400);
  assert.equal(unexpectedField.status, 400);
  assert.equal((await Lead.findById(lead._id).select('notes')).notes.length, 0);
});

test('lead note creation rejects missing, empty, whitespace-only, and non-string text', async () => {
  const lead = await createLeadFixture();
  const bodies = [{}, { text: '' }, { text: '    ' }, { text: 17 }];
  for (const body of bodies) {
    const response = await postLeadNote(lead._id.toString(), body);
    assert.equal(response.status, 400);
  }
});

test('lead note endpoints return 400 for invalid IDs and 404 for missing leads', async () => {
  const invalidPost = await postLeadNote('bad-id', { text: 'Note' });
  const invalidGet = await getLeadNotes('bad-id');
  const missingId = new mongoose.Types.ObjectId().toString();
  const missingPost = await postLeadNote(missingId, { text: 'Note' });
  const missingGet = await getLeadNotes(missingId);

  assert.equal(invalidPost.status, 400);
  assert.equal(invalidGet.status, 400);
  assert.equal(missingPost.status, 404);
  assert.equal(missingGet.status, 404);
});

test('lead notes can be retrieved and an empty notes array is returned when none exist', async () => {
  const admin = roleFixtures.find((user) => user.role === 'Admin');
  const leadWithNotes = await createLeadFixture({ notes: [{ text: 'Saved note', addedBy: admin._id }] });
  const leadWithoutNotes = await createLeadFixture();
  const populatedResponse = await getLeadNotes(leadWithNotes._id.toString());
  const emptyResponse = await getLeadNotes(leadWithoutNotes._id.toString());
  const populatedBody = await populatedResponse.json();

  assert.equal(populatedResponse.status, 200);
  assert.deepEqual(populatedBody.notes.map(({ text, addedBy }) => ({ text, addedBy })), [{
    text: 'Saved note',
    addedBy: admin._id.toString(),
  }]);
  assert.deepEqual(Object.keys(populatedBody.notes[0]).sort(), ['addedBy', 'createdAt', 'text']);
  assert.equal(emptyResponse.status, 200);
  assert.deepEqual(await emptyResponse.json(), { notes: [] });
});

test('Admin and sales roles can add and retrieve lead notes; Marketing Managers are forbidden', async () => {
  const lead = await createLeadFixture();
  for (const role of ['Admin', 'Sales Manager', 'Sales Representative']) {
    const createResponse = await postLeadNote(lead._id.toString(), { text: `Note by ${role}` }, role);
    const listResponse = await getLeadNotes(lead._id.toString(), role);
    assert.equal(createResponse.status, 201, `${role} can add lead notes`);
    assert.equal(listResponse.status, 200, `${role} can retrieve lead notes`);
  }

  assert.equal((await postLeadNote(lead._id.toString(), { text: 'Forbidden' }, 'Marketing Manager')).status, 403);
  assert.equal((await getLeadNotes(lead._id.toString(), 'Marketing Manager')).status, 403);
});

test('lead notes endpoints require authentication', async () => {
  const lead = await createLeadFixture();
  const missingPost = await fetch(`${baseUrl}/api/leads/${lead._id}/notes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'No token' }),
  });
  const invalidPost = await postLeadNote(lead._id.toString(), { text: 'Bad token' }, 'Admin', 'Bearer invalid-token');
  const missingGet = await fetch(`${baseUrl}/api/leads/${lead._id}/notes`);
  const invalidGet = await getLeadNotes(lead._id.toString(), 'Admin', 'Bearer invalid-token');

  assert.equal(missingPost.status, 401);
  assert.equal(invalidPost.status, 401);
  assert.equal(missingGet.status, 401);
  assert.equal(invalidGet.status, 401);
});

test('lead deletion removes the lead and its embedded notes but leaves related records intact', async () => {
  const admin = roleFixtures.find((user) => user.role === 'Admin');
  const lead = await createLeadFixture({
    contactId: contactFixture._id,
    notes: [{ text: 'Embedded note', addedBy: admin._id }],
  });
  const response = await deleteLead(lead._id.toString());

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { message: 'Lead deleted successfully.' });
  assert.equal(await Lead.findById(lead._id), null);
  assert.ok(await Company.findById(companyFixture._id));
  assert.ok(await Contact.findById(contactFixture._id));
});

test('lead deletion returns HTTP 400 for an invalid ObjectId', async () => {
  const response = await deleteLead('invalid-lead-id');
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { message: 'A valid lead ID is required.' });
});

test('lead deletion returns HTTP 404 when the lead does not exist', async () => {
  const missingId = new mongoose.Types.ObjectId().toString();
  const response = await deleteLead(missingId);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { message: 'Lead not found.' });
});

test('lead deletion requires authentication and forbids Marketing Managers', async () => {
  const lead = await createLeadFixture();
  const missingAuth = await fetch(`${baseUrl}/api/leads/${lead._id}`, { method: 'DELETE' });
  const invalidAuth = await deleteLead(lead._id.toString(), 'Admin', 'Bearer invalid-token');
  const marketingResponse = await deleteLead(lead._id.toString(), 'Marketing Manager');

  assert.equal(missingAuth.status, 401);
  assert.equal(invalidAuth.status, 401);
  assert.equal(marketingResponse.status, 403);
  assert.ok(await Lead.findById(lead._id));
});

test('Admin and sales roles can delete leads', async () => {
  for (const role of ['Admin', 'Sales Manager', 'Sales Representative']) {
    const lead = await createLeadFixture({ title: `Lead delete ${role} ${randomBytes(4).toString('hex')}` });
    const response = await deleteLead(lead._id.toString(), role);
    assert.equal(response.status, 200, `${role} can delete leads`);
    assert.equal(await Lead.findById(lead._id), null);
  }
});

test('an eligible lead converts with a server-generated timestamp and safe response', async () => {
  const lead = await createLeadFixture({ status: 'Qualified' });
  const requestStartedAt = new Date();
  const response = await convertLead(lead._id.toString());
  const body = await response.json();
  const requestFinishedAt = new Date();

  assert.equal(response.status, 200);
  assert.equal(body.lead.id, lead._id.toString());
  assert.equal(body.lead.status, 'Converted');
  assert.ok(new Date(body.lead.convertedAt) >= requestStartedAt);
  assert.ok(new Date(body.lead.convertedAt) <= requestFinishedAt);
  assert.deepEqual(Object.keys(body.lead).sort(), [
    'assignedTo', 'campaignId', 'companyId', 'contactId', 'convertedAt', 'createdAt', 'estimatedValue',
    'id', 'notes', 'status', 'title', 'updatedAt',
  ]);
  const savedLead = await Lead.findById(lead._id);
  assert.equal(savedLead.status, 'Converted');
  assert.ok(savedLead.convertedAt instanceof Date);
});

test('repeated lead conversion returns HTTP 409', async () => {
  const lead = await createLeadFixture({ status: 'Converted', convertedAt: new Date() });
  const response = await convertLead(lead._id.toString());
  assert.equal(response.status, 409);
});

test('a Lost lead cannot be converted', async () => {
  const lead = await createLeadFixture({ status: 'Lost' });
  const response = await convertLead(lead._id.toString());
  assert.equal(response.status, 409);
  const unchangedLead = await Lead.findById(lead._id);
  assert.equal(unchangedLead.status, 'Lost');
  assert.equal(unchangedLead.convertedAt, undefined);
});

test('lead conversion rejects client-supplied convertedAt', async () => {
  const lead = await createLeadFixture();
  const response = await convertLead(lead._id.toString(), 'Admin', {
    convertedAt: '2000-01-01T00:00:00.000Z',
  });
  assert.equal(response.status, 400);
  const unchangedLead = await Lead.findById(lead._id);
  assert.notEqual(unchangedLead.status, 'Converted');
  assert.equal(unchangedLead.convertedAt, undefined);
});

test('lead conversion returns HTTP 400 for an invalid ID and HTTP 404 for a missing lead', async () => {
  assert.equal((await convertLead('not-an-object-id')).status, 400);
  assert.equal((await convertLead(new mongoose.Types.ObjectId().toString())).status, 404);
});

test('lead conversion requires authentication and forbids Marketing Managers', async () => {
  const lead = await createLeadFixture();
  const unauthenticated = await fetch(`${baseUrl}/api/leads/${lead._id}/convert`, { method: 'POST' });
  const invalidToken = await convertLead(lead._id.toString(), 'Admin', undefined, 'Bearer invalid-token');
  const marketing = await convertLead(lead._id.toString(), 'Marketing Manager');

  assert.equal(unauthenticated.status, 401);
  assert.equal(invalidToken.status, 401);
  assert.equal(marketing.status, 403);
  assert.notEqual((await Lead.findById(lead._id)).status, 'Converted');
});

test('Admin and sales roles can convert leads', async () => {
  for (const role of ['Admin', 'Sales Manager', 'Sales Representative']) {
    const lead = await createLeadFixture({ status: 'Contacted' });
    const response = await convertLead(lead._id.toString(), role);
    const body = await response.json();
    assert.equal(response.status, 200, `${role} can convert a lead`);
    assert.equal(body.lead.status, 'Converted');
  }
});

test('regular lead update cannot set Converted but still supports other status updates', async () => {
  const lead = await createLeadFixture();
  const rejected = await putLead(lead._id.toString(), { status: 'Converted' });
  assert.equal(rejected.status, 400);
  assert.match((await rejected.json()).message, /conversion endpoint/);

  const accepted = await putLead(lead._id.toString(), { status: 'Negotiation' });
  assert.equal(accepted.status, 200);
  assert.equal((await accepted.json()).lead.status, 'Negotiation');
});
