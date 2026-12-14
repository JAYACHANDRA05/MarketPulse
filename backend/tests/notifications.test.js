const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { after, before, test } = require('node:test');

const testMongoUri = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/marketpulse_test';
if (new URL(testMongoUri).pathname.replace(/^\//, '') !== 'marketpulse_test') {
  throw new Error('Notification tests only run against the marketpulse_test database.');
}
process.env.MONGO_URI = testMongoUri;
const previousJwtSecret = process.env.JWT_SECRET;
const testJwtSecret = randomBytes(48).toString('base64url');
process.env.JWT_SECRET = testJwtSecret;

const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const connectDB = require('../src/config/db');
const app = require('../src/app');
const Company = require('../src/models/Company');
const Lead = require('../src/models/Lead');
const Notification = require('../src/models/Notification');
const User = require('../src/models/User');
const { createSocketAuthMiddleware } = require('../src/middleware/socketAuthMiddleware');
const { emitNotificationTo, joinAuthenticatedUserRoom } = require('../src/realtime/notificationSocket');

const fixtureKey = randomBytes(8).toString('hex');
const users = ['Admin', 'Sales Representative', 'Sales Manager'].map((role) => ({
  _id: new mongoose.Types.ObjectId(), name: `Notification ${role}`, email: `${role.replaceAll(' ', '-')}-${fixtureKey}@example.test`, role, isActive: true,
}));
const inactiveUser = { _id: new mongoose.Types.ObjectId(), isActive: false };
const leadIds = [];
const notificationIds = [];
let company;
let originalFindById;
let server;
let baseUrl;

function token(user) { return jwt.sign({ id: user._id.toString(), role: user.role }, testJwtSecret); }

async function request(path, user, options = {}) {
  const headers = { Authorization: `Bearer ${token(user)}` };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  return fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET', headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
}

async function createTestLead(assignedTo = users[1]) {
  const response = await request('/api/leads', users[0], {
    method: 'POST', body: { title: `Assigned ${fixtureKey}`, companyId: company._id.toString(), assignedTo: assignedTo._id.toString() },
  });
  const body = await response.json();
  assert.equal(response.status, 201);
  leadIds.push(body.lead.id);
  return body.lead;
}

before(async () => {
  await connectDB();
  await User.init();
  await Company.init();
  await Lead.init();
  await Notification.init();
  company = await Company.create({
    name: `Notification company ${fixtureKey}`, industry: 'Technology', location: { city: 'Oslo', country: 'Norway' }, companySize: 'Small', status: 'Prospect',
  });
  originalFindById = User.findById;
  User.findById = function findNotificationTestUser(id) {
    const user = users.find((fixture) => fixture._id.toString() === id.toString());
    return user ? { select: async () => user } : originalFindById.call(this, id);
  };
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (originalFindById) User.findById = originalFindById;
  if (server) await new Promise((resolve) => server.close(resolve));
  if (mongoose.connection.readyState === 1) {
    await Notification.deleteMany({ _id: { $in: notificationIds } });
    await Notification.deleteMany({ relatedLead: { $in: leadIds } });
    await Lead.deleteMany({ _id: { $in: leadIds } });
    if (company) await Company.deleteOne({ _id: company._id });
    await mongoose.disconnect();
  }
  if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousJwtSecret;
});

test('Notification model requires recipient, type, title, and message with unread default', async () => {
  const notification = new Notification({ recipient: users[0]._id, type: 'LEAD_ASSIGNED', title: 'Assigned', message: 'A lead was assigned.' });
  await notification.validate();
  assert.equal(notification.isRead, false);
  await assert.rejects(new Notification({}).validate(), (error) => error.name === 'ValidationError');
  await assert.rejects(new Notification({ recipient: users[0]._id, type: 'OTHER', title: 'x', message: 'y' }).validate(), (error) => error.name === 'ValidationError');
});

test('Socket JWT middleware rejects missing, invalid and expired tokens and accepts active users', async () => {
  const userModel = { findById: (id) => ({ select: async () => [...users, inactiveUser].find((user) => user._id.toString() === id) || null }) };
  const middleware = createSocketAuthMiddleware({ userModel, getConfiguration: () => ({ secret: testJwtSecret }) });
  async function authenticate(handshake) {
    const socket = { handshake, data: {} };
    let error;
    await middleware(socket, (nextError) => { error = nextError; });
    return { socket, error };
  }
  assert.match((await authenticate({ auth: {} })).error.message, /Authentication required/);
  assert.match((await authenticate({ auth: { token: 'bad-token' } })).error.message, /Authentication required/);
  const expiredToken = jwt.sign({ id: users[0]._id.toString() }, testJwtSecret, { expiresIn: -1 });
  assert.match((await authenticate({ auth: { token: expiredToken } })).error.message, /Authentication required/);
  assert.match((await authenticate({ auth: { token: jwt.sign({ id: inactiveUser._id.toString() }, testJwtSecret) } })).error.message, /Authentication required/);
  const valid = await authenticate({ auth: { token: token(users[1]) } });
  assert.equal(valid.error, undefined);
  assert.equal(valid.socket.data.userId, users[1]._id.toString());
  const rooms = [];
  joinAuthenticatedUserRoom({ data: valid.socket.data, join: (room) => rooms.push(room) });
  assert.deepEqual(rooms, [`user:${users[1]._id}`]);
  let emitted;
  emitNotificationTo({ to: (room) => ({ emit: (event, payload) => { emitted = { room, event, payload }; } }) }, {
    _id: new mongoose.Types.ObjectId(), recipient: users[1]._id, relatedLead: new mongoose.Types.ObjectId(),
    type: 'LEAD_ASSIGNED', title: 'Assigned', message: 'A lead was assigned.', isRead: false, createdAt: new Date(),
  });
  assert.equal(emitted.room, `user:${users[1]._id}`);
  assert.equal(emitted.event, 'notification:new');
  assert.equal(Object.hasOwn(emitted.payload, 'recipient'), false);
});

test('notification history, unread count and read mutations are scoped to the authenticated recipient', async () => {
  const own = await Notification.create({ recipient: users[1]._id, type: 'LEAD_ASSIGNED', title: 'Own', message: 'Own message' });
  const foreign = await Notification.create({ recipient: users[2]._id, type: 'LEAD_ASSIGNED', title: 'Private', message: 'Private message' });
  notificationIds.push(own._id, foreign._id);
  const unauthenticated = await fetch(`${baseUrl}/api/notifications`);
  assert.equal(unauthenticated.status, 401);
  const listResponse = await request('/api/notifications', users[1]);
  const listBody = await listResponse.json();
  assert.equal(listResponse.status, 200);
  assert.deepEqual(listBody.notifications.map((item) => item.id), [own._id.toString()]);
  assert.equal(Object.hasOwn(listBody.notifications[0], 'recipient'), false);
  assert.equal((await (await request('/api/notifications/unread-count', users[1])).json()).unreadCount, 1);
  assert.equal((await request(`/api/notifications/${foreign._id}/read`, users[1], { method: 'PATCH' })).status, 404);
  const marked = await request(`/api/notifications/${own._id}/read`, users[1], { method: 'PATCH' });
  assert.equal((await marked.json()).notification.isRead, true);
  const ownUnread = await Notification.create({ recipient: users[1]._id, type: 'LEAD_ASSIGNED', title: 'Second', message: 'Second message' });
  notificationIds.push(ownUnread._id);
  const allRead = await request('/api/notifications/read-all', users[1], { method: 'PATCH' });
  assert.equal((await allRead.json()).modifiedCount, 1);
  assert.equal(await Notification.countDocuments({ recipient: users[1]._id, isRead: false }), 0);
  assert.equal(await Notification.countDocuments({ recipient: users[2]._id, isRead: false }), 1);
  assert.equal((await request('/api/notifications/not-an-id/read', users[1], { method: 'PATCH' })).status, 400);
});

test('Lead assignment notifies the new assignee only and unrelated edits do not duplicate notifications', async () => {
  const lead = await createTestLead(users[1]);
  assert.equal(await Notification.countDocuments({ recipient: users[1]._id, relatedLead: lead.id }), 1);
  assert.equal(await Notification.countDocuments({ recipient: users[0]._id, relatedLead: lead.id }), 0);
  const originalNotification = await Notification.findOne({ recipient: users[1]._id, relatedLead: lead.id });
  notificationIds.push(originalNotification._id);

  const unrelated = await request(`/api/leads/${lead.id}`, users[0], { method: 'PUT', body: { title: 'Edited title' } });
  assert.equal(unrelated.status, 200);
  assert.equal(await Notification.countDocuments({ relatedLead: lead.id }), 1);
  const sameAssignee = await request(`/api/leads/${lead.id}`, users[0], { method: 'PUT', body: { assignedTo: users[1]._id.toString() } });
  assert.equal(sameAssignee.status, 200);
  assert.equal(await Notification.countDocuments({ relatedLead: lead.id }), 1);

  const reassigned = await request(`/api/leads/${lead.id}`, users[0], { method: 'PUT', body: { assignedTo: users[2]._id.toString() } });
  assert.equal(reassigned.status, 200);
  assert.equal(await Notification.countDocuments({ recipient: users[1]._id, relatedLead: lead.id }), 1);
  const newNotification = await Notification.findOne({ recipient: users[2]._id, relatedLead: lead.id });
  assert.ok(newNotification);
  notificationIds.push(newNotification._id);
  assert.equal(newNotification.type, 'LEAD_ASSIGNED');
});

test('assigning a Lead to oneself does not notify the acting user', async () => {
  const lead = await createTestLead(users[0]);
  assert.equal(await Notification.countDocuments({ recipient: users[0]._id, relatedLead: lead.id }), 0);
});
