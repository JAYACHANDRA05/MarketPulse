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
