import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canManageContacts,
  createContact,
  deleteContact,
  fetchContacts,
  toContactPayload,
  updateContact,
  validateContactInput,
} from '../src/services/contactService.js';

const contactInput = {
  firstName: ' Ada ',
  lastName: ' Lovelace ',
  email: ' ADA@EXAMPLE.COM ',
  phone: ' 123456 ',
  designation: ' Analyst ',
  companyId: 'company-1',
};

test('contact mutation controls match backend role permissions', () => {
  assert.equal(canManageContacts('Admin'), true);
  assert.equal(canManageContacts('Sales Manager'), true);
  assert.equal(canManageContacts('Sales Representative'), true);
  assert.equal(canManageContacts('Marketing Manager'), false);
});

test('contact validation requires names and a selected company and validates optional email', () => {
  assert.match(validateContactInput({ ...contactInput, firstName: '  ' }), /First name is required/);
  assert.match(validateContactInput({ ...contactInput, lastName: '' }), /Last name is required/);
  assert.match(validateContactInput({ ...contactInput, companyId: '' }), /select a company/);
  assert.match(validateContactInput({ ...contactInput, email: 'invalid' }), /valid email/);
  assert.match(validateContactInput({ ...contactInput, phone: 123 }), /phone must be text/);
  assert.equal(validateContactInput({ ...contactInput, email: '' }), '');
});

test('contact payload trims text and normalizes optional email', () => {
  assert.deepEqual(toContactPayload(contactInput), {
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada@example.com',
    phone: '123456',
    designation: 'Analyst',
    companyId: 'company-1',
  });
});

test('contact list uses the existing authenticated GET endpoint', async () => {
  let path;
  const contacts = await fetchContacts(async (requestPath) => {
    path = requestPath;
    return { contacts: [{ id: 'contact-1', firstName: 'Ada' }] };
  });

  assert.equal(path, '/api/contacts');
  assert.equal(contacts[0].id, 'contact-1');
  assert.deepEqual(await fetchContacts(async () => ({ contacts: [] })), []);
  await assert.rejects(fetchContacts(async () => ({})), /contacts response was incomplete/);
});

test('contact creation posts only supported normalized fields', async () => {
  let request;
  const contact = await createContact(async (...args) => {
    request = args;
    return { contact: { id: 'contact-1', firstName: 'Ada' } };
  }, contactInput);

  assert.equal(request[0], '/api/contacts');
  assert.equal(request[1].method, 'POST');
  assert.deepEqual(JSON.parse(request[1].body), toContactPayload(contactInput));
  assert.equal(contact.id, 'contact-1');
  await assert.rejects(createContact(async () => assert.fail('request should not run'), { ...contactInput, email: 'nope' }), /valid email/);
});

test('contact update uses the existing ID endpoint and preserves the selected company relationship', async () => {
  let request;
  const contact = await updateContact(async (...args) => {
    request = args;
    return { contact: { id: 'contact/1', companyId: 'company-2' } };
  }, 'contact/1', { ...contactInput, companyId: 'company-2' });

  assert.equal(request[0], '/api/contacts/contact%2F1');
  assert.equal(request[1].method, 'PUT');
  assert.equal(JSON.parse(request[1].body).companyId, 'company-2');
  assert.equal(contact.companyId, 'company-2');
  await assert.rejects(updateContact(async () => assert.fail('request should not run'), '', contactInput), /contact ID is required/);
});

test('contact deletion uses the existing DELETE endpoint and returns backend result', async () => {
  let request;
  const result = await deleteContact(async (...args) => {
    request = args;
    return { message: 'Contact deleted successfully.' };
  }, 'contact-1');

  assert.equal(request[0], '/api/contacts/contact-1');
  assert.equal(request[1].method, 'DELETE');
  assert.equal(result.message, 'Contact deleted successfully.');
});
