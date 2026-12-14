import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  fetchDashboardData,
  getActivityCompanyName,
  summarizeCompanies,
} from '../src/services/dashboardService.js';

test('company metrics classify intent boundaries and count high-intent companies', () => {
  const summary = summarizeCompanies([
    { intentScore: 0 }, { intentScore: 39 }, { intentScore: 40 },
    { intentScore: 69 }, { intentScore: 70 }, { intentScore: 100 }, { name: 'Legacy' },
  ]);

  assert.deepEqual(summary, {
    total: 7,
    highIntent: 2,
    distribution: { Low: 3, Medium: 2, High: 2 },
  });
});

test('dashboard uses complete list responses and the lead pagination total', async () => {
  const paths = [];
  const dashboard = await fetchDashboardData(async (path) => {
    paths.push(path);
    if (path === '/api/companies') {
      return { companies: [{ id: 'c1', name: 'Northwind', intentScore: 70 }] };
    }
    if (path === '/api/contacts') return { contacts: [{ id: 'p1' }, { id: 'p2' }] };
    if (path === '/api/leads?page=1&limit=1') {
      return { leads: [{ id: 'l1' }], pagination: { total: 24, page: 1, limit: 1, totalPages: 24 } };
    }
    return { activities: [{ id: 'a1', companyId: 'c1' }], pagination: { total: 1 } };
  });

  assert.deepEqual(paths.sort(), [
    '/api/activities?page=1&limit=8',
    '/api/companies',
    '/api/contacts',
    '/api/leads?page=1&limit=1',
  ].sort());
  assert.equal(dashboard.companies.value.summary.total, 1);
  assert.equal(dashboard.contacts.value, 2);
  assert.equal(dashboard.leads.value, 24);
  assert.equal(dashboard.activities.value[0].id, 'a1');
});

test('dashboard handles empty records and keeps independent API failures visible', async () => {
  const dashboard = await fetchDashboardData(async (path) => {
    if (path === '/api/companies') return { companies: [] };
    if (path === '/api/contacts') return { contacts: [] };
    if (path.startsWith('/api/leads')) throw Object.assign(new Error('Forbidden.'), { status: 403 });
    return { activities: [], pagination: { total: 0 } };
  });

  assert.deepEqual(dashboard.companies.value.summary, {
    total: 0,
    highIntent: 0,
    distribution: { Low: 0, Medium: 0, High: 0 },
  });
  assert.equal(dashboard.contacts.value, 0);
  assert.equal(dashboard.leads.error.status, 403);
  assert.deepEqual(dashboard.activities.value, []);
});

test('malformed responses and network failures are represented without losing other sections', async () => {
  const dashboard = await fetchDashboardData(async (path) => {
    if (path === '/api/companies') throw new Error('Network unavailable.');
    if (path === '/api/contacts') return {};
    if (path.startsWith('/api/leads')) return { leads: [] };
    return { activities: [] };
  });

  assert.match(dashboard.companies.error.message, /Network unavailable/);
  assert.match(dashboard.contacts.error.message, /contacts response/);
  assert.match(dashboard.leads.error.message, /reliable total/);
  assert.deepEqual(dashboard.activities.value, []);
});

test('visitor-only activities are labeled separately from company-linked activities', () => {
  const companies = [{ id: 'c1', name: 'Northwind' }];
  assert.equal(getActivityCompanyName({ companyId: 'c1' }, companies), 'Northwind');
  assert.equal(getActivityCompanyName({ visitorId: 'visitor-1' }, companies), 'Visitor only');
});
