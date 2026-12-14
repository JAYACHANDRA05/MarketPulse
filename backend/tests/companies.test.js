const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { after, before, test } = require('node:test');

const testMongoUri = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/marketpulse_test';
const testDatabaseName = new URL(testMongoUri).pathname.replace(/^\//, '');
const previousJwtSecret = process.env.JWT_SECRET;

if (testDatabaseName !== 'marketpulse_test') {
  throw new Error('Company API tests only run against the marketpulse_test database.');
}

process.env.MONGO_URI = testMongoUri;
const testJwtSecret = randomBytes(48).toString('base64url');
process.env.JWT_SECRET = testJwtSecret;

const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const connectDB = require('../src/config/db');
const app = require('../src/app');
const Company = require('../src/models/Company');
const User = require('../src/models/User');
const { comparePassword, hashPassword } = require('../src/utils/password');

const testToken = randomBytes(8).toString('hex');
const testUserEmails = [
  `marketpulse-companies-assigned-active-${testToken}@example.test`,
  `marketpulse-companies-assigned-inactive-${testToken}@example.test`,
];
const testCompanyNames = [];
const roleFixtures = ['Admin', 'Sales Manager', 'Sales Representative', 'Marketing Manager']
  .map((role) => ({
    _id: new mongoose.Types.ObjectId(),
    name: `In-memory ${role} identity`,
    email: `${role.toLowerCase().replaceAll(' ', '-')}-${testToken}@example.test`,
    role,
    isActive: true,
  }));
let activeAssignedUser;
let inactiveAssignedUser;
let companyDetailFixture;
let originalUserFindById;
let server;
let baseUrl;

function makeToken(user) {
  return jwt.sign({ id: user._id.toString(), role: user.role }, testJwtSecret);
}

function makeCompany(overrides = {}) {
  return {
    name: `Company ${randomBytes(6).toString('hex')}`,
    industry: 'Technology',
    location: { city: 'Toronto', country: 'Canada' },
    companySize: 'Medium',
    status: 'Prospect',
    ...overrides,
  };
}

async function postCompany(body, role = 'Admin') {
  const user = roleFixtures.find((fixture) => fixture.role === role);
  return fetch(`${baseUrl}/api/companies`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${makeToken(user)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

async function getCompanies(authorization) {
  const headers = {};
  if (authorization !== undefined) {
    headers.Authorization = authorization;
  }
  return fetch(`${baseUrl}/api/companies`, { headers });
}

async function getCompany(id, authorization) {
  const headers = {};
  if (authorization !== undefined) {
    headers.Authorization = authorization;
  }
  return fetch(`${baseUrl}/api/companies/${id}`, { headers });
}

async function putCompany(id, body, role = 'Admin') {
  const user = roleFixtures.find((fixture) => fixture.role === role);
  return fetch(`${baseUrl}/api/companies/${id}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${makeToken(user)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

before(async () => {
  await connectDB();
  await User.init();
  await Company.init();

  const password = await hashPassword(randomBytes(24).toString('base64url'));
  [activeAssignedUser, inactiveAssignedUser] = await User.create([
    {
      name: 'Active Assignment Test User',
      email: testUserEmails[0],
      password,
      role: 'Sales Representative',
    },
    {
      name: 'Inactive Assignment Test User',
      email: testUserEmails[1],
      password,
      isActive: false,
      role: 'Sales Representative',
    },
  ]);

  const companyName = `Company Detail Fixture ${testToken}`;
  testCompanyNames.push(companyName);
  companyDetailFixture = await Company.create({
    name: companyName,
    website: 'https://detail.example.test',
    industry: 'Technology',
    location: { city: 'Vancouver', country: 'Canada' },
    employeeCount: 80,
    annualRevenue: 1800000,
    companySize: 'Medium',
    status: 'Customer',
    intentScore: 27,
    assignedTo: activeAssignedUser._id,
  });

  originalUserFindById = User.findById;
  User.findById = function findByIdWithRoleFixtures(id) {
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
    await Company.deleteMany({ name: { $in: testCompanyNames } });
    await User.deleteMany({ email: { $in: testUserEmails } });
    await mongoose.disconnect();
  }

  if (previousJwtSecret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = previousJwtSecret;
  }
});

test('Company schema defines the approved indexes without unique company names', () => {
  const indexes = Company.schema.indexes();
  const expectedIndexes = [
    { name: 1 },
    { industry: 1 },
    { 'location.city': 1 },
    { 'location.country': 1 },
    { companySize: 1 },
    { status: 1 },
    { intentScore: 1 },
    { annualRevenue: 1 },
    { assignedTo: 1 },
  ];

  for (const expectedIndex of expectedIndexes) {
    assert.ok(indexes.some(([keys]) => JSON.stringify(keys) === JSON.stringify(expectedIndex)));
  }

  const nameIndex = indexes.find(([keys]) => JSON.stringify(keys) === JSON.stringify({ name: 1 }));
  assert.notEqual(nameIndex[1].unique, true);
});

test('an allowed user creates a company with default intent score and safe fields', async () => {
  const companyData = makeCompany({
    website: 'https://company.example.test',
    employeeCount: 125,
    annualRevenue: 2500000,
    assignedTo: activeAssignedUser._id.toString(),
    intentScore: 88,
  });
  testCompanyNames.push(companyData.name);

  const response = await postCompany(companyData);
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.company.name, companyData.name);
  assert.equal(body.company.intentScore, 0);
  assert.equal(body.company.assignedTo, activeAssignedUser._id.toString());
  assert.deepEqual(Object.keys(body.company).sort(), [
    'annualRevenue', 'assignedTo', 'companySize', 'createdAt', 'employeeCount',
    'id', 'industry', 'intentScore', 'location', 'name', 'status', 'updatedAt', 'website',
  ]);

  const savedCompany = await Company.findById(body.company.id);
  assert.ok(savedCompany);
  assert.equal(savedCompany.intentScore, 0);
});

test('Sales Manager and Sales Representative can create companies', async () => {
  for (const role of ['Sales Manager', 'Sales Representative']) {
    const companyData = makeCompany({ name: `Company ${role} ${testToken}` });
    testCompanyNames.push(companyData.name);
    const response = await postCompany(companyData, role);

    assert.equal(response.status, 201, `${role} can create a company`);
  }
});

test('company creation rejects missing required fields', async () => {
  const validCompany = makeCompany();
  const incompleteCompanies = [];

  for (const field of ['name', 'industry', 'location', 'companySize', 'status']) {
    const company = { ...validCompany };
    delete company[field];
    incompleteCompanies.push(company);
  }

  for (const field of ['city', 'country']) {
    incompleteCompanies.push({
      ...validCompany,
      location: { ...validCompany.location, [field]: '' },
    });
  }

  for (const company of incompleteCompanies) {
    const response = await postCompany(company);
    assert.equal(response.status, 400);
  }
});

test('company creation rejects invalid company size and status enums', async () => {
  const invalidValues = [
    { companySize: 'Tiny' },
    { status: 'Lead' },
  ];

  for (const override of invalidValues) {
    const response = await postCompany(makeCompany(override));
    assert.equal(response.status, 400);
  }
});

test('company creation rejects negative and non-numeric metrics', async () => {
  const invalidValues = [
    { employeeCount: -1 },
    { employeeCount: '10' },
    { annualRevenue: -1 },
    { annualRevenue: '1000' },
  ];

  for (const override of invalidValues) {
    const response = await postCompany(makeCompany(override));
    assert.equal(response.status, 400);
  }
});

test('company creation rejects malformed, nonexistent, and inactive assigned users', async () => {
  const invalidIdResponse = await postCompany(makeCompany({ assignedTo: 'not-an-object-id' }));
  const missingIdResponse = await postCompany(makeCompany({
    assignedTo: new mongoose.Types.ObjectId().toString(),
  }));
  const inactiveUserResponse = await postCompany(makeCompany({
    assignedTo: inactiveAssignedUser._id.toString(),
  }));

  assert.equal(invalidIdResponse.status, 400);
  assert.equal(missingIdResponse.status, 404);
  assert.equal(inactiveUserResponse.status, 400);
});

test('company listing returns a successful list for each authenticated role', async () => {
  for (const user of roleFixtures) {
    const response = await getCompanies(`Bearer ${makeToken(user)}`);
    const body = await response.json();

    assert.equal(response.status, 200, `${user.role} can list companies`);
    assert.ok(Array.isArray(body.companies));
  }
});

test('an empty company collection returns HTTP 200 with an empty list', async () => {
  const originalFind = Company.find;
  Company.find = () => ({ select: async () => [] });

  try {
    const user = roleFixtures.find((fixture) => fixture.role === 'Admin');
    const response = await getCompanies(`Bearer ${makeToken(user)}`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { companies: [] });
  } finally {
    Company.find = originalFind;
  }
});

test('company creation requires authentication and disallows Marketing Managers', async () => {
  const companyData = makeCompany();
  const unauthenticatedCreateResponse = await fetch(`${baseUrl}/api/companies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(companyData),
  });
  const unauthenticatedListResponse = await getCompanies();
  const marketingManagerResponse = await postCompany(companyData, 'Marketing Manager');

  assert.equal(unauthenticatedCreateResponse.status, 401);
  assert.equal(unauthenticatedListResponse.status, 401);
  assert.equal(marketingManagerResponse.status, 403);
});

test('all authenticated roles can retrieve company details with the list response shape', async () => {
  for (const user of roleFixtures) {
    const response = await getCompany(
      companyDetailFixture._id.toString(),
      `Bearer ${makeToken(user)}`,
    );
    const body = await response.json();

    assert.equal(response.status, 200, `${user.role} can retrieve company details`);
    assert.deepEqual(Object.keys(body.company).sort(), [
      'annualRevenue', 'assignedTo', 'companySize', 'createdAt', 'employeeCount',
      'id', 'industry', 'intentScore', 'location', 'name', 'status', 'updatedAt', 'website',
    ]);
    assert.equal(body.company.id, companyDetailFixture._id.toString());
    assert.deepEqual(body.company.location, { city: 'Vancouver', country: 'Canada' });
    assert.equal(body.company.assignedTo, activeAssignedUser._id.toString());
  }
});

test('company detail returns HTTP 400 for an invalid ObjectId', async () => {
  const admin = roleFixtures.find((user) => user.role === 'Admin');
  const response = await getCompany('not-an-object-id', `Bearer ${makeToken(admin)}`);

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { message: 'A valid company ID is required.' });
});

test('company detail returns HTTP 404 for a valid ID with no matching company', async () => {
  const admin = roleFixtures.find((user) => user.role === 'Admin');
  const missingId = new mongoose.Types.ObjectId().toString();
  const response = await getCompany(missingId, `Bearer ${makeToken(admin)}`);

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { message: 'Company not found.' });
});

test('company detail requires authentication', async () => {
  const response = await getCompany(companyDetailFixture._id.toString());
  assert.equal(response.status, 401);
});

test('a single-field update preserves fields that were not supplied', async () => {
  const originalIndustry = companyDetailFixture.industry;
  const originalLocation = {
    city: companyDetailFixture.location.city,
    country: companyDetailFixture.location.country,
  };
  const originalIntentScore = companyDetailFixture.intentScore;
  const response = await putCompany(companyDetailFixture._id.toString(), { name: 'Updated Company Name' });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.company.name, 'Updated Company Name');
  assert.equal(body.company.industry, originalIndustry);
  assert.deepEqual(body.company.location, originalLocation);
  assert.equal(body.company.intentScore, originalIntentScore);
});

test('each supported company field can be updated individually', async () => {
  const updates = [
    [{ website: 'https://updated.example.test' }, (company) => assert.equal(company.website, 'https://updated.example.test')],
    [{ industry: 'Healthcare' }, (company) => assert.equal(company.industry, 'Healthcare')],
    [{ location: { city: 'Ottawa' } }, (company) => {
      assert.deepEqual(company.location, { city: 'Ottawa', country: 'Canada' });
    }],
    [{ location: { country: 'United States' } }, (company) => {
      assert.deepEqual(company.location, { city: 'Ottawa', country: 'United States' });
    }],
    [{ employeeCount: 95 }, (company) => assert.equal(company.employeeCount, 95)],
    [{ annualRevenue: 3000000 }, (company) => assert.equal(company.annualRevenue, 3000000)],
    [{ companySize: 'Large' }, (company) => assert.equal(company.companySize, 'Large')],
    [{ status: 'Inactive' }, (company) => assert.equal(company.status, 'Inactive')],
    [{ assignedTo: activeAssignedUser._id.toString() }, (company) => {
      assert.equal(company.assignedTo, activeAssignedUser._id.toString());
    }],
  ];

  for (const [fields, assertUpdated] of updates) {
    const response = await putCompany(companyDetailFixture._id.toString(), fields);
    const body = await response.json();
    assert.equal(response.status, 200);
    assertUpdated(body.company);
  }
});

test('multiple company fields can be updated in one request', async () => {
  const response = await putCompany(companyDetailFixture._id.toString(), {
    name: 'Multi-field Update Company',
    industry: 'Finance',
    location: { city: 'Calgary', country: 'Canada' },
    companySize: 'Small',
    status: 'Prospect',
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.company.name, 'Multi-field Update Company');
  assert.equal(body.company.industry, 'Finance');
  assert.deepEqual(body.company.location, { city: 'Calgary', country: 'Canada' });
  assert.equal(body.company.companySize, 'Small');
  assert.equal(body.company.status, 'Prospect');
});

test('company update returns HTTP 400 for an invalid ObjectId', async () => {
  const response = await putCompany('not-an-object-id', { name: 'Never Saved' });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { message: 'A valid company ID is required.' });
});

test('company update returns HTTP 404 when the company does not exist', async () => {
  const missingId = new mongoose.Types.ObjectId().toString();
  const response = await putCompany(missingId, { name: 'Never Saved' });
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { message: 'Company not found.' });
});

test('company update requires authentication and denies Marketing Managers', async () => {
  const companyUrl = `${baseUrl}/api/companies/${companyDetailFixture._id.toString()}`;
  const unauthenticatedResponse = await fetch(companyUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Never Saved' }),
  });
  const marketingManagerResponse = await putCompany(
    companyDetailFixture._id.toString(),
    { name: 'Never Saved' },
    'Marketing Manager',
  );

  assert.equal(unauthenticatedResponse.status, 401);
  assert.equal(marketingManagerResponse.status, 403);
});

test('Admin, Sales Manager, and Sales Representative can update companies', async () => {
  for (const role of ['Admin', 'Sales Manager', 'Sales Representative']) {
    const response = await putCompany(
      companyDetailFixture._id.toString(),
      { name: `Updated by ${role}` },
      role,
    );
    assert.equal(response.status, 200, `${role} can update a company`);
  }
});

test('company update rejects invalid enum values', async () => {
  for (const fields of [{ companySize: 'Huge' }, { status: 'Lead' }]) {
    const response = await putCompany(companyDetailFixture._id.toString(), fields);
    assert.equal(response.status, 400);
  }
});

test('company update rejects negative and non-numeric values', async () => {
  for (const fields of [
    { employeeCount: -2 },
    { employeeCount: '100' },
    { annualRevenue: -5 },
    { annualRevenue: '5000' },
  ]) {
    const response = await putCompany(companyDetailFixture._id.toString(), fields);
    assert.equal(response.status, 400);
  }
});

test('company update validates assigned users as active existing ObjectIds', async () => {
  const invalidIdResponse = await putCompany(
    companyDetailFixture._id.toString(),
    { assignedTo: 'not-an-object-id' },
  );
  const missingUserResponse = await putCompany(
    companyDetailFixture._id.toString(),
    { assignedTo: new mongoose.Types.ObjectId().toString() },
  );
  const inactiveUserResponse = await putCompany(
    companyDetailFixture._id.toString(),
    { assignedTo: inactiveAssignedUser._id.toString() },
  );

  assert.equal(invalidIdResponse.status, 400);
  assert.equal(missingUserResponse.status, 404);
  assert.equal(inactiveUserResponse.status, 400);
});

test('company update ignores intentScore and rejects unexpected fields', async () => {
  const originalIntentScore = companyDetailFixture.intentScore;
  const protectedFieldResponse = await putCompany(companyDetailFixture._id.toString(), {
    name: 'Intent Score Protected',
    intentScore: 99,
  });
  const body = await protectedFieldResponse.json();
  assert.equal(protectedFieldResponse.status, 200);
  assert.equal(body.company.intentScore, originalIntentScore);

  const unexpectedFieldResponse = await putCompany(companyDetailFixture._id.toString(), {
    password: 'not-a-company-field',
  });
  assert.equal(unexpectedFieldResponse.status, 400);
});
