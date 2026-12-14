import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  fetchCompany,
  fetchCompanies,
  getCompanyDetailsPath,
  getIntentLevel,
  toCompanyDisplayRecord,
} from '../src/services/companyService.js';

test('intent levels use the requested score boundaries', () => {
  const cases = [
    [0, 'Low'],
    [39, 'Low'],
    [40, 'Medium'],
    [69, 'Medium'],
    [70, 'High'],
    [100, 'High'],
  ];

  for (const [score, expectedLevel] of cases) {
    assert.equal(getIntentLevel(score), expectedLevel);
  }
});

test('company display uses the backend score and handles missing score as the schema default', () => {
  const record = toCompanyDisplayRecord({ id: 'company-1', name: 'Northwind', intentScore: 70 });
  const missingScoreRecord = toCompanyDisplayRecord({ id: 'company-2', name: 'Contoso' });

  assert.equal(record.intentScore, 70);
  assert.equal(record.intentLevel, 'High');
  assert.equal(missingScoreRecord.intentScore, 0);
  assert.equal(missingScoreRecord.intentLevel, 'Low');
});

test('company listing uses the protected API client and maps its companies response', async () => {
  let requestedPath;
  const companies = await fetchCompanies(async (path) => {
    requestedPath = path;
    return {
      companies: [
        { id: 'company-1', name: 'Northwind', industry: 'Technology', intentScore: 40 },
      ],
    };
  });

  assert.equal(requestedPath, '/api/companies');
  assert.equal(companies.length, 1);
  assert.equal(companies[0].industry, 'Technology');
  assert.equal(companies[0].intentScore, 40);
  assert.equal(companies[0].intentLevel, 'Medium');
});

test('empty company response stays empty and API errors propagate to the page', async () => {
  assert.deepEqual(await fetchCompanies(async () => ({ companies: [] })), []);

  await assert.rejects(
    fetchCompanies(async () => {
      throw new Error('Unable to connect to MarketPulse. Check the API and try again.');
    }),
    /Unable to connect to MarketPulse/,
  );

  await assert.rejects(
    fetchCompanies(async () => {
      const error = new Error('Authentication required.');
      error.status = 401;
      throw error;
    }),
    (error) => error.status === 401,
  );
});

test('malformed list responses produce a clear error', async () => {
  await assert.rejects(fetchCompanies(async () => ({})), /companies response was incomplete/);
});

test('company details use the selected company ID and backend response', async () => {
  let requestedPath;
  const company = await fetchCompany(async (path) => {
    requestedPath = path;
    return {
      company: {
        id: 'company-123',
        name: 'Northwind',
        location: { city: 'Toronto', country: 'Canada' },
        intentScore: 69,
      },
    };
  }, 'company-123');

  assert.equal(requestedPath, '/api/companies/company-123');
  assert.equal(company.id, 'company-123');
  assert.equal(company.intentScore, 69);
  assert.equal(company.intentLevel, 'Medium');
  assert.equal(getCompanyDetailsPath('company-123'), '/companies/company-123');
});

test('company details reject empty IDs, preserve not-found errors, and reject malformed responses', async () => {
  let called = false;
  await assert.rejects(fetchCompany(async () => { called = true; }, ''), /company ID is required/);
  assert.equal(called, false);

  await assert.rejects(
    fetchCompany(async () => {
      const error = new Error('Company not found.');
      error.status = 404;
      throw error;
    }, 'missing-id'),
    (error) => error.status === 404,
  );
  await assert.rejects(fetchCompany(async () => ({}), 'company-123'), /company response was incomplete/);
});
