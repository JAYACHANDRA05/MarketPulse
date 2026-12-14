import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  fetchCompanyActivities,
  getActivityLabel,
} from '../src/services/activityService.js';

test('activity service requests only the selected company with backend pagination params', async () => {
  let requestedPath;
  const response = {
    activities: [
      { id: 'newer', companyId: 'company-123', eventType: 'PRICING_PAGE_VISIT', timestamp: '2026-01-02' },
      { id: 'older', companyId: 'company-123', eventType: 'HOMEPAGE_VISIT', timestamp: '2026-01-01' },
    ],
    pagination: { total: 2, page: 2, limit: 20, totalPages: 2 },
  };

  const result = await fetchCompanyActivities(async (path) => {
    requestedPath = path;
    return response;
  }, 'company-123', 2);

  assert.equal(requestedPath, '/api/activities?companyId=company-123&page=2&limit=20');
  assert.deepEqual(result.activities.map((activity) => activity.id), ['newer', 'older']);
  assert.equal(result.pagination.page, 2);
});

test('activity service returns an empty company-specific activity response', async () => {
  const result = await fetchCompanyActivities(async () => ({
    activities: [],
    pagination: { total: 0, page: 1, limit: 20, totalPages: 0 },
  }), 'company-123');

  assert.deepEqual(result.activities, []);
  assert.equal(result.pagination.total, 0);
});

test('activity service requires a company ID and propagates API errors', async () => {
  let called = false;
  await assert.rejects(
    fetchCompanyActivities(async () => { called = true; }, ''),
    /company ID is required/,
  );
  assert.equal(called, false);

  for (const status of [401, 404, 500]) {
    await assert.rejects(
      fetchCompanyActivities(async () => {
        const error = new Error(`Request failed: ${status}`);
        error.status = status;
        throw error;
      }, 'company-123'),
      (error) => error.status === status,
    );
  }
});

test('activity labels are readable for known event identifiers', () => {
  assert.equal(getActivityLabel('CONTACT_FORM_SUBMISSION'), 'Contact form submission');
  assert.equal(getActivityLabel('UNKNOWN_EVENT'), 'Activity');
});
