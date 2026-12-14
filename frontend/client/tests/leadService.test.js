import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addLeadNote,
  buildLeadListPath,
  canManageLeads,
  convertLead,
  createLead,
  deleteLead,
  fetchLeadNotes,
  fetchLeadReferences,
  fetchLeads,
  LEAD_SORT_FIELDS,
  LEAD_STATUSES,
  toLeadPayload,
  updateLead,
  validateLeadInput,
} from '../src/services/leadService.js';

const validLead = {
  title: '  Northwind renewal  ',
  companyId: 'company-1',
  contactId: 'contact-1',
  assignedTo: 'user-1',
  status: 'Qualified',
  estimatedValue: '2500',
};

test('Lead permissions match existing backend roles', () => {
  assert.equal(canManageLeads('Admin'), true);
  assert.equal(canManageLeads('Sales Manager'), true);
  assert.equal(canManageLeads('Sales Representative'), true);
  assert.equal(canManageLeads('Marketing Manager'), false);
});

test('lead validation requires title, company and assignee and rejects invalid values', () => {
  assert.match(validateLeadInput({ ...validLead, title: ' ' }), /Lead name is required/);
  assert.match(validateLeadInput({ ...validLead, companyId: '' }), /select a company/);
  assert.match(validateLeadInput({ ...validLead, assignedTo: '' }), /assigned user/);
  assert.match(validateLeadInput({ ...validLead, status: 'Unknown' }), /valid lead status/);
  assert.match(validateLeadInput({ ...validLead, estimatedValue: '-1' }), /non-negative/);
  assert.match(validateLeadInput({ ...validLead, status: 'Converted' }), /conversion action/);
  assert.equal(validateLeadInput({ ...validLead, estimatedValue: '' }), '');
  assert.equal(validateLeadInput({ ...validLead, status: 'Converted' }, { isUpdate: true }), '');
});

test('lead payload normalizes fields, omits optional create fields, and protects conversion status', () => {
  assert.deepEqual(toLeadPayload({ ...validLead, title: ' Deal ', estimatedValue: '125' }), {
    title: 'Deal', companyId: 'company-1', assignedTo: 'user-1', contactId: 'contact-1',
    status: 'Qualified', estimatedValue: 125,
  });
  assert.deepEqual(toLeadPayload({ ...validLead, contactId: '', estimatedValue: '', status: 'Converted' }), {
    title: 'Northwind renewal', companyId: 'company-1', assignedTo: 'user-1',
  });
  const update = toLeadPayload({ ...validLead, contactId: '', estimatedValue: '', status: 'Converted' }, { isUpdate: true });
  assert.equal(update.contactId, null);
  assert.equal(update.estimatedValue, null);
  assert.equal(Object.hasOwn(update, 'status'), false);
});

test('lead list uses backend search, status, sorting and pagination query names', () => {
  assert.equal(
    buildLeadListPath({ search: 'renewal deal', status: 'Qualified', sortBy: 'estimatedValue', order: 'asc', page: 3, limit: 10 }),
    '/api/leads?sortBy=estimatedValue&order=asc&page=3&limit=10&search=renewal+deal&status=Qualified',
  );
  assert.equal(buildLeadListPath(), '/api/leads?sortBy=createdAt&order=desc&page=1&limit=10');
  assert.deepEqual(LEAD_SORT_FIELDS, ['createdAt', 'updatedAt', 'title', 'status', 'estimatedValue']);
  assert.ok(LEAD_STATUSES.includes('Converted'));
});

test('lead listing retains backend pagination metadata and rejects malformed responses', async () => {
  let path;
  const response = { leads: [{ id: 'lead-1' }], pagination: { total: 21, page: 2, limit: 10, totalPages: 3 } };
  assert.deepEqual(await fetchLeads(async (requestedPath) => { path = requestedPath; return response; }, { page: 2 }), response);
  assert.equal(path, '/api/leads?sortBy=createdAt&order=desc&page=2&limit=10');
  await assert.rejects(fetchLeads(async () => ({ leads: [], pagination: {} })), /leads response was incomplete/);
});

test('reference lists use existing endpoints and only request Users when requested', async () => {
  const paths = [];
  const references = await fetchLeadReferences(async (path) => {
    paths.push(path);
    if (path === '/api/companies') return { companies: [{ id: 'company-1' }] };
    if (path === '/api/contacts') return { contacts: [{ id: 'contact-1' }] };
    return { users: [{ id: 'user-1', isActive: true }, { id: 'user-2', isActive: false }] };
  });
  assert.deepEqual(paths.sort(), ['/api/companies', '/api/contacts']);
  assert.equal(references.companies.length, 1);

  paths.length = 0;
  const adminReferences = await fetchLeadReferences(async (path) => {
    paths.push(path);
    if (path === '/api/companies') return { companies: [] };
    if (path === '/api/contacts') return { contacts: [] };
    return { users: [{ id: 'active', isActive: true }, { id: 'inactive', isActive: false }] };
  }, { includeUsers: true });
  assert.deepEqual(paths.sort(), ['/api/companies', '/api/contacts', '/api/users']);
  assert.deepEqual(adminReferences.users.map((record) => record.id), ['active']);
});

test('create and update use existing endpoints and display server errors unchanged', async () => {
  let request;
  await createLead(async (...args) => { request = args; return { lead: { id: 'lead-1' } }; }, validLead);
  assert.equal(request[0], '/api/leads');
  assert.equal(request[1].method, 'POST');
  assert.deepEqual(JSON.parse(request[1].body), toLeadPayload(validLead));
  await updateLead(async (...args) => { request = args; return { lead: { id: 'lead-1' } }; }, 'lead-1', validLead);
  assert.equal(request[0], '/api/leads/lead-1');
  assert.equal(request[1].method, 'PUT');
  await assert.rejects(createLead(async () => { throw Object.assign(new Error('Company not found.'), { status: 404 }); }, validLead), (error) => error.status === 404);
});

test('delete, notes, and conversion use the existing Lead APIs without client-managed note fields', async () => {
  const requests = [];
  const request = async (...args) => {
    requests.push(args);
    if (args[0].endsWith('/notes') && args[1]?.method === 'POST') return { note: { text: 'Called', addedBy: 'user-1' } };
    if (args[0].endsWith('/notes')) return { notes: [] };
    if (args[0].endsWith('/convert')) return { lead: { id: 'lead-1', status: 'Converted' } };
    return { message: 'Lead deleted successfully.' };
  };

  await deleteLead(request, 'lead-1');
  assert.deepEqual(await fetchLeadNotes(request, 'lead-1'), []);
  const note = await addLeadNote(request, 'lead-1', '  Called  ');
  assert.equal(note.text, 'Called');
  assert.deepEqual(JSON.parse(requests.at(-1)[1].body), { text: 'Called' });
  assert.equal(Object.hasOwn(JSON.parse(requests.at(-1)[1].body), 'addedBy'), false);
  assert.equal((await convertLead(request, 'lead-1')).status, 'Converted');

  assert.deepEqual(requests.map(([path, options]) => [path, options?.method || 'GET']), [
    ['/api/leads/lead-1', 'DELETE'],
    ['/api/leads/lead-1/notes', 'GET'],
    ['/api/leads/lead-1/notes', 'POST'],
    ['/api/leads/lead-1/convert', 'POST'],
  ]);
  await assert.rejects(addLeadNote(request, 'lead-1', '   '), /note text/);
});
