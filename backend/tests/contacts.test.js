const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { after, before, test } = require('node:test');

const testMongoUri = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/marketpulse_test';
const testDatabaseName = new URL(testMongoUri).pathname.replace(/^\//, '');
const previousJwtSecret = process.env.JWT_SECRET;

if (testDatabaseName !== 'marketpulse_test') {
  throw new Error('Contact API tests only run against the marketpulse_test database.');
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
const User = require('../src/models/User');

const testToken = randomBytes(8).toString('hex');
const companyName = `Contact API Company ${testToken}`;
const alternateCompanyName = `Alternate Contact API Company ${testToken}`;
const contactFirstNames = [];
const roleFixtures = ['Admin', 'Sales Manager', 'Sales Representative', 'Marketing Manager']
  .map((role) => ({
    _id: new mongoose.Types.ObjectId(),
    name: `In-memory ${role} contact test identity`,
    email: `${role.toLowerCase().replaceAll(' ', '-')}-${testToken}@example.test`,
    role,
    isActive: true,
  }));
let companyFixture;
let alternateCompanyFixture;
let contactListFixture;
let originalUserFindById;
let server;
let baseUrl;

function makeToken(user) {
  return jwt.sign({ id: user._id.toString(), role: user.role }, testJwtSecret);
}

function makeContact(overrides = {}) {
  return {
    firstName: `Contact-${randomBytes(6).toString('hex')}`,
    lastName: 'Test',
    companyId: companyFixture._id.toString(),
    ...overrides,
  };
}

async function postContact(body, role = 'Admin') {
  const user = roleFixtures.find((fixture) => fixture.role === role);
  return fetch(`${baseUrl}/api/contacts`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${makeToken(user)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

async function getContacts(authorization) {
  const headers = {};
  if (authorization !== undefined) {
    headers.Authorization = authorization;
  }
  return fetch(`${baseUrl}/api/contacts`, { headers });
}

async function getContact(id, authorization) {
  const headers = {};
  if (authorization !== undefined) {
    headers.Authorization = authorization;
  }
  return fetch(`${baseUrl}/api/contacts/${id}`, { headers });
}

async function putContact(id, body, role = 'Admin') {
  const user = roleFixtures.find((fixture) => fixture.role === role);
  return fetch(`${baseUrl}/api/contacts/${id}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${makeToken(user)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

async function deleteContact(id, role = 'Admin') {
  const user = roleFixtures.find((fixture) => fixture.role === role);
  return fetch(`${baseUrl}/api/contacts/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${makeToken(user)}` },
  });
}

before(async () => {
  await connectDB();
  await User.init();
  await Company.init();
  await Contact.init();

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

  const listFixtureFirstName = `Contact List Fixture ${testToken}`;
  contactFirstNames.push(listFixtureFirstName);
  contactListFixture = await Contact.create({
    firstName: listFixtureFirstName,
    lastName: 'Fixture',
    email: `list-${testToken}@example.test`,
    phone: '555-0100',
    designation: 'Director',
    companyId: companyFixture._id,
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
    await Contact.deleteMany({ firstName: { $in: contactFirstNames } });
    await Company.deleteMany({ name: { $in: [companyName, alternateCompanyName] } });
    await mongoose.disconnect();
  }

  if (previousJwtSecret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = previousJwtSecret;
  }
});

test('Contact schema has the approved indexes and a non-unique email index', () => {
  const indexes = Contact.schema.indexes();
  const expectedIndexes = [
    { companyId: 1 },
    { email: 1 },
    { firstName: 1, lastName: 1 },
  ];

  for (const expected of expectedIndexes) {
    assert.ok(indexes.some(([keys]) => JSON.stringify(keys) === JSON.stringify(expected)));
  }

  const emailIndex = indexes.find(([keys]) => JSON.stringify(keys) === JSON.stringify({ email: 1 }));
  assert.notEqual(emailIndex[1].unique, true);
});

test('an authorized user can create a contact with normalized optional fields and company reference', async () => {
  const contactData = makeContact({
    firstName: `  Contact Create ${testToken}  `,
    lastName: '  Example  ',
    email: `  PERSON-${testToken}@EXAMPLE.TEST  `,
    phone: '  555-0123  ',
    designation: '  Account Executive  ',
  });
  contactFirstNames.push(contactData.firstName.trim());

  const response = await postContact(contactData);
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.contact.firstName, contactData.firstName.trim());
  assert.equal(body.contact.lastName, 'Example');
  assert.equal(body.contact.email, `person-${testToken}@example.test`);
  assert.equal(body.contact.phone, '555-0123');
  assert.equal(body.contact.designation, 'Account Executive');
  assert.equal(body.contact.companyId, companyFixture._id.toString());
  assert.deepEqual(Object.keys(body.contact).sort(), [
    'companyId', 'createdAt', 'designation', 'email', 'firstName', 'id', 'lastName', 'phone', 'updatedAt',
  ]);

  const savedContact = await Contact.findById(body.contact.id);
  assert.ok(savedContact);
  assert.equal(savedContact.companyId.toString(), companyFixture._id.toString());
});

test('Sales Manager and Sales Representative can create contacts', async () => {
  for (const role of ['Sales Manager', 'Sales Representative']) {
    const contactData = makeContact({ firstName: `Contact ${role} ${testToken}` });
    contactFirstNames.push(contactData.firstName);
    const response = await postContact(contactData, role);
    assert.equal(response.status, 201, `${role} can create contacts`);
  }
});

test('contact creation rejects missing required fields', async () => {
  const validContact = makeContact();
  const incompleteContacts = [];

  for (const field of ['firstName', 'lastName', 'companyId']) {
    const contact = { ...validContact };
    delete contact[field];
    incompleteContacts.push(contact);
  }

  incompleteContacts.push({ ...validContact, firstName: '   ' });
  incompleteContacts.push({ ...validContact, lastName: '' });

  for (const contact of incompleteContacts) {
    const response = await postContact(contact);
    assert.equal(response.status, 400);
  }
});

test('contact creation rejects malformed company IDs and missing companies', async () => {
  const invalidIdResponse = await postContact(makeContact({ companyId: 'not-an-object-id' }));
  const missingCompanyResponse = await postContact(makeContact({
    companyId: new mongoose.Types.ObjectId().toString(),
  }));

  assert.equal(invalidIdResponse.status, 400);
  assert.equal(missingCompanyResponse.status, 404);
});

test('contact creation validates optional fields', async () => {
  const invalidFields = [
    { email: 5 },
    { email: 'not-an-email' },
    { phone: 5550123 },
    { designation: { title: 'Manager' } },
  ];

  for (const fields of invalidFields) {
    const response = await postContact(makeContact(fields));
    assert.equal(response.status, 400);
  }
});

test('contact creation rejects unexpected fields', async () => {
  const response = await postContact(makeContact({ isActive: true }));
  assert.equal(response.status, 400);
});

test('contact listing returns contact details and companyId to every authenticated role', async () => {
  for (const user of roleFixtures) {
    const response = await getContacts(`Bearer ${makeToken(user)}`);
    const body = await response.json();
    const listedContact = body.contacts.find((contact) => contact.id === contactListFixture._id.toString());

    assert.equal(response.status, 200, `${user.role} can list contacts`);
    assert.ok(Array.isArray(body.contacts));
    assert.ok(listedContact);
    assert.equal(listedContact.companyId, companyFixture._id.toString());
    assert.deepEqual(Object.keys(listedContact).sort(), [
      'companyId', 'createdAt', 'designation', 'email', 'firstName', 'id', 'lastName', 'phone', 'updatedAt',
    ]);
  }
});

test('an empty contacts collection returns HTTP 200 with an empty array', async () => {
  const originalFind = Contact.find;
  Contact.find = () => ({ select: async () => [] });

  try {
    const admin = roleFixtures.find((user) => user.role === 'Admin');
    const response = await getContacts(`Bearer ${makeToken(admin)}`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { contacts: [] });
  } finally {
    Contact.find = originalFind;
  }
});

test('contact endpoints enforce authentication and role permissions', async () => {
  const contactData = makeContact();
  const unauthenticatedCreate = await fetch(`${baseUrl}/api/contacts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(contactData),
  });
  const invalidTokenList = await getContacts('Bearer invalid.token.value');
  const marketingManagerCreate = await postContact(contactData, 'Marketing Manager');

  assert.equal(unauthenticatedCreate.status, 401);
  assert.equal(invalidTokenList.status, 401);
  assert.equal(marketingManagerCreate.status, 403);
});

test('all four roles can retrieve contact details in the list response format', async () => {
  for (const user of roleFixtures) {
    const response = await getContact(
      contactListFixture._id.toString(),
      `Bearer ${makeToken(user)}`,
    );
    const body = await response.json();

    assert.equal(response.status, 200, `${user.role} can retrieve contact details`);
    assert.deepEqual(Object.keys(body.contact).sort(), [
      'companyId', 'createdAt', 'designation', 'email', 'firstName', 'id', 'lastName', 'phone', 'updatedAt',
    ]);
    assert.equal(body.contact.id, contactListFixture._id.toString());
    assert.equal(body.contact.companyId, companyFixture._id.toString());
  }
});

test('contact detail returns HTTP 400 for an invalid ObjectId', async () => {
  const admin = roleFixtures.find((user) => user.role === 'Admin');
  const response = await getContact('not-an-object-id', `Bearer ${makeToken(admin)}`);

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { message: 'A valid contact ID is required.' });
});

test('contact detail returns HTTP 404 for a valid ID with no matching contact', async () => {
  const admin = roleFixtures.find((user) => user.role === 'Admin');
  const missingId = new mongoose.Types.ObjectId().toString();
  const response = await getContact(missingId, `Bearer ${makeToken(admin)}`);

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { message: 'Contact not found.' });
});

test('contact detail requires authentication', async () => {
  const response = await getContact(contactListFixture._id.toString());
  assert.equal(response.status, 401);
});

test('a one-field contact update preserves every field not supplied', async () => {
  const originalContact = await Contact.findById(contactListFixture._id);
  const originalFields = {
    lastName: originalContact.lastName,
    email: originalContact.email,
    phone: originalContact.phone,
    designation: originalContact.designation,
    companyId: originalContact.companyId.toString(),
  };
  const response = await putContact(contactListFixture._id.toString(), {
    firstName: `Renamed ${testToken}`,
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.contact.firstName, `Renamed ${testToken}`);
  assert.deepEqual({
    lastName: body.contact.lastName,
    email: body.contact.email,
    phone: body.contact.phone,
    designation: body.contact.designation,
    companyId: body.contact.companyId,
  }, originalFields);
});

test('each supported contact field can be updated individually', async () => {
  const updates = [
    [{ firstName: `First ${testToken}` }, (contact) => assert.equal(contact.firstName, `First ${testToken}`)],
    [{ lastName: `Last ${testToken}` }, (contact) => assert.equal(contact.lastName, `Last ${testToken}`)],
    [{ email: `  NEW-${testToken}@EXAMPLE.TEST  ` }, (contact) => {
      assert.equal(contact.email, `new-${testToken}@example.test`);
    }],
    [{ phone: '  555-0199  ' }, (contact) => assert.equal(contact.phone, '555-0199')],
    [{ designation: '  Vice President  ' }, (contact) => assert.equal(contact.designation, 'Vice President')],
    [{ companyId: alternateCompanyFixture._id.toString() }, (contact) => {
      assert.equal(contact.companyId, alternateCompanyFixture._id.toString());
    }],
  ];

  for (const [fields, assertUpdated] of updates) {
    const response = await putContact(contactListFixture._id.toString(), fields);
    const body = await response.json();
    assert.equal(response.status, 200);
    assertUpdated(body.contact);
  }
});

test('multiple contact fields can be updated in one request', async () => {
  const response = await putContact(contactListFixture._id.toString(), {
    firstName: `Multi ${testToken}`,
    lastName: 'Updated',
    email: `multi-${testToken}@example.test`,
    phone: '555-0200',
    designation: 'Chief Executive Officer',
    companyId: companyFixture._id.toString(),
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.contact.firstName, `Multi ${testToken}`);
  assert.equal(body.contact.lastName, 'Updated');
  assert.equal(body.contact.email, `multi-${testToken}@example.test`);
  assert.equal(body.contact.phone, '555-0200');
  assert.equal(body.contact.designation, 'Chief Executive Officer');
  assert.equal(body.contact.companyId, companyFixture._id.toString());
});

test('contact update returns HTTP 400 for an invalid ObjectId', async () => {
  const response = await putContact('not-an-object-id', { firstName: 'Not Saved' });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { message: 'A valid contact ID is required.' });
});

test('contact update returns HTTP 404 when the contact does not exist', async () => {
  const missingId = new mongoose.Types.ObjectId().toString();
  const response = await putContact(missingId, { firstName: 'Not Saved' });
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { message: 'Contact not found.' });
});

test('contact update rejects invalid field values', async () => {
  const invalidValues = [
    { firstName: '' },
    { lastName: 5 },
    { email: 'not-an-email' },
    { email: 10 },
    { phone: 123 },
    { designation: { title: 'Director' } },
  ];

  for (const fields of invalidValues) {
    const response = await putContact(contactListFixture._id.toString(), fields);
    assert.equal(response.status, 400);
  }
});

test('contact update validates company references', async () => {
  const invalidIdResponse = await putContact(contactListFixture._id.toString(), { companyId: 'not-an-object-id' });
  const missingCompanyResponse = await putContact(contactListFixture._id.toString(), {
    companyId: new mongoose.Types.ObjectId().toString(),
  });

  assert.equal(invalidIdResponse.status, 400);
  assert.equal(missingCompanyResponse.status, 404);
});

test('contact update rejects unexpected fields', async () => {
  const response = await putContact(contactListFixture._id.toString(), { isActive: false });
  assert.equal(response.status, 400);
});

test('contact update requires authentication and allows only sales/Admin roles', async () => {
  const contactUrl = `${baseUrl}/api/contacts/${contactListFixture._id.toString()}`;
  const unauthenticatedResponse = await fetch(contactUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ firstName: 'Not Saved' }),
  });
  const marketingManagerResponse = await putContact(
    contactListFixture._id.toString(),
    { firstName: 'Not Saved' },
    'Marketing Manager',
  );

  assert.equal(unauthenticatedResponse.status, 401);
  assert.equal(marketingManagerResponse.status, 403);

  for (const role of ['Admin', 'Sales Manager', 'Sales Representative']) {
    const response = await putContact(contactListFixture._id.toString(), {
      firstName: `Allowed ${role} ${testToken}`,
    }, role);
    assert.equal(response.status, 200, `${role} can update contacts`);
  }
});

test('contact deletion removes the contact and returns a clear success message', async () => {
  const response = await deleteContact(contactListFixture._id.toString());

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { message: 'Contact deleted successfully.' });
  assert.equal(await Contact.findById(contactListFixture._id), null);
});

test('contact deletion returns HTTP 400 for an invalid ObjectId', async () => {
  const response = await deleteContact('not-an-object-id');

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { message: 'A valid contact ID is required.' });
});

test('contact deletion returns HTTP 404 when the contact does not exist', async () => {
  const missingId = new mongoose.Types.ObjectId().toString();
  const response = await deleteContact(missingId);

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { message: 'Contact not found.' });
});

test('contact deletion requires authentication and forbids Marketing Managers', async () => {
  const contact = await Contact.create(makeContact({ firstName: `Delete Auth ${testToken}` }));
  contactFirstNames.push(contact.firstName);
  const unauthenticatedResponse = await fetch(`${baseUrl}/api/contacts/${contact._id}`, {
    method: 'DELETE',
  });
  const forbiddenResponse = await deleteContact(contact._id.toString(), 'Marketing Manager');

  assert.equal(unauthenticatedResponse.status, 401);
  assert.equal(forbiddenResponse.status, 403);
  assert.ok(await Contact.findById(contact._id));
});

test('Admin and sales roles can delete contacts', async () => {
  for (const role of ['Admin', 'Sales Manager', 'Sales Representative']) {
    const contact = await Contact.create(makeContact({ firstName: `Delete ${role} ${testToken}` }));
    contactFirstNames.push(contact.firstName);
    const response = await deleteContact(contact._id.toString(), role);

    assert.equal(response.status, 200, `${role} can delete contacts`);
    assert.equal(await Contact.findById(contact._id), null);
  }
});
