import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveRoute } from '../src/auth/routeAccess.js';
import {
  assignCampaignCompanies,
  canManageCampaigns,
  canViewCampaigns,
  CAMPAIGN_STATUSES,
  CAMPAIGN_TYPES,
  createCampaign,
  deleteCampaign,
  fetchCampaign,
  fetchCampaignCompanies,
  fetchCampaigns,
  removeCampaignCompany,
  toCampaignPayload,
  updateCampaign,
  validateCampaignInput,
} from '../src/services/campaignService.js';

const validCampaign = {
  name: '  Spring outreach ', description: '  Product news  ', type: 'Email', status: 'Active',
  startDate: '2026-04-01', endDate: '2026-04-30',
};

test('campaign route is protected for anonymous users and readable by all authenticated roles', () => {
  assert.deepEqual(resolveRoute('/campaigns', 'anonymous'), { type: 'redirect', to: '/login' });
  assert.deepEqual(resolveRoute('/campaigns', 'authenticated'), { type: 'campaigns' });
  for (const role of ['Admin', 'Marketing Manager', 'Sales Manager', 'Sales Representative']) {
    assert.equal(canViewCampaigns(role), true);
  }
  assert.equal(canViewCampaigns('Unknown'), false);
});

test('campaign write controls match backend role permissions', () => {
  assert.equal(canManageCampaigns('Admin'), true);
  assert.equal(canManageCampaigns('Marketing Manager'), true);
  assert.equal(canManageCampaigns('Sales Manager'), false);
  assert.equal(canManageCampaigns('Sales Representative'), false);
});

test('campaign validation enforces required fields, allowed values, and ordered real dates', () => {
  assert.match(validateCampaignInput({ ...validCampaign, name: '  ' }), /name is required/);
  assert.match(validateCampaignInput({ ...validCampaign, startDate: '' }), /start date is required/);
  assert.match(validateCampaignInput({ ...validCampaign, endDate: '2026-02-30' }), /end date is required/);
  assert.match(validateCampaignInput({ ...validCampaign, endDate: '2026-03-31' }), /on or after/);
  assert.match(validateCampaignInput({ ...validCampaign, type: 'Webinar' }), /campaign type/);
  assert.match(validateCampaignInput({ ...validCampaign, status: 'Live' }), /campaign status/);
  assert.equal(validateCampaignInput(validCampaign), '');
  assert.deepEqual(CAMPAIGN_TYPES, ['Email', 'Event', 'Advertisement', 'Social Media', 'Other']);
  assert.deepEqual(CAMPAIGN_STATUSES, ['Draft', 'Active', 'Paused', 'Completed']);
});

test('campaign payload trims text and sends UTC calendar dates without client-managed creator', () => {
  assert.deepEqual(toCampaignPayload(validCampaign), {
    name: 'Spring outreach', description: 'Product news', type: 'Email', status: 'Active',
    startDate: '2026-04-01T00:00:00.000Z', endDate: '2026-04-30T00:00:00.000Z',
  });
  assert.equal(Object.hasOwn(toCampaignPayload(validCampaign), 'createdBy'), false);
});

test('campaign listing and detail use the existing authenticated endpoints and response properties', async () => {
  const paths = [];
  const records = [{ id: 'campaign-1', companies: [] }];
  assert.deepEqual(await fetchCampaigns(async (path) => { paths.push(path); return { campaigns: records }; }), records);
  assert.deepEqual(await fetchCampaign(async (path) => { paths.push(path); return { campaign: records[0] }; }, 'campaign/1'), records[0]);
  assert.deepEqual(paths, ['/api/campaigns', '/api/campaigns/campaign%2F1']);
  await assert.rejects(fetchCampaigns(async () => ({})), /campaigns response was incomplete/);
  await assert.rejects(fetchCampaign(async () => ({}), 'campaign-1'), /campaign response was incomplete/);
});

test('company selector uses existing Companies API and validates its response', async () => {
  let path;
  const companies = [{ id: 'company-1', name: 'Northwind' }];
  assert.deepEqual(await fetchCampaignCompanies(async (requestedPath) => { path = requestedPath; return { companies }; }), companies);
  assert.equal(path, '/api/companies');
  await assert.rejects(fetchCampaignCompanies(async () => ({})), /companies response was incomplete/);
});

test('campaign create and update use supported API payloads and surface server errors', async () => {
  let request;
  await createCampaign(async (...args) => { request = args; return { campaign: { id: 'campaign-1' } }; }, validCampaign);
  assert.equal(request[0], '/api/campaigns');
  assert.equal(request[1].method, 'POST');
  assert.deepEqual(JSON.parse(request[1].body), toCampaignPayload(validCampaign));
  await updateCampaign(async (...args) => { request = args; return { campaign: { id: 'campaign-1' } }; }, 'campaign-1', validCampaign);
  assert.equal(request[0], '/api/campaigns/campaign-1');
  assert.equal(request[1].method, 'PUT');
  await assert.rejects(createCampaign(async () => { throw Object.assign(new Error('Forbidden.'), { status: 403 }); }, validCampaign), (error) => error.status === 403);
  await assert.rejects(updateCampaign(async () => assert.fail('request should not run'), '', validCampaign), /campaign ID is required/);
});

test('campaign deletion and company assignment actions use the documented routes', async () => {
  const requests = [];
  const request = async (...args) => { requests.push(args); return args[0].endsWith('/companies') ? { campaign: { id: 'c1' } } : { message: 'ok' }; };
  await deleteCampaign(request, 'c1');
  await assignCampaignCompanies(request, 'c1', ['co1', 'co2']);
  await removeCampaignCompany(request, 'c1', 'co1');
  assert.deepEqual(requests.map(([path, options]) => [path, options.method]), [
    ['/api/campaigns/c1', 'DELETE'],
    ['/api/campaigns/c1/companies', 'POST'],
    ['/api/campaigns/c1/companies/co1', 'DELETE'],
  ]);
  assert.deepEqual(JSON.parse(requests[1][1].body), { companyIds: ['co1', 'co2'] });
  await assert.rejects(assignCampaignCompanies(request, 'c1', []), /at least one company/);
  await assert.rejects(removeCampaignCompany(request, 'c1', ''), /company ID is required/);
});
