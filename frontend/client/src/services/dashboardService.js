const RECENT_ACTIVITY_LIMIT = 8;

function resultFrom(request, transform) {
  return Promise.resolve()
    .then(request)
    .then(transform)
    .then((value) => ({ value, error: null }))
    .catch((error) => ({ value: null, error }));
}

export function summarizeCompanies(companies) {
  if (!Array.isArray(companies)) {
    throw new Error('The companies response was incomplete. Please try again.');
  }

  const summary = {
    total: companies.length,
    highIntent: 0,
    distribution: { Low: 0, Medium: 0, High: 0 },
  };

  for (const company of companies) {
    const score = company.intentScore ?? 0;
    if (score < 40) summary.distribution.Low += 1;
    else if (score < 70) summary.distribution.Medium += 1;
    else summary.distribution.High += 1;
    if (score >= 70) summary.highIntent += 1;
  }

  return summary;
}

export async function fetchDashboardData(authenticatedRequest) {
  const activitiesQuery = new URLSearchParams({ page: '1', limit: String(RECENT_ACTIVITY_LIMIT) });

  const [companies, contacts, leads, activities] = await Promise.all([
    resultFrom(
      () => authenticatedRequest('/api/companies'),
      (response) => {
        if (!Array.isArray(response?.companies)) {
          throw new Error('The companies response was incomplete. Please try again.');
        }
        return {
          records: response.companies,
          summary: summarizeCompanies(response.companies),
        };
      },
    ),
    resultFrom(
      () => authenticatedRequest('/api/contacts'),
      (response) => {
        if (!Array.isArray(response?.contacts)) {
          throw new Error('The contacts response was incomplete. Please try again.');
        }
        return response.contacts.length;
      },
    ),
    resultFrom(
      () => authenticatedRequest('/api/leads?page=1&limit=1'),
      (response) => {
        if (!Array.isArray(response?.leads) || !Number.isSafeInteger(response?.pagination?.total)) {
          throw new Error('The leads response did not include a reliable total.');
        }
        return response.pagination.total;
      },
    ),
    resultFrom(
      () => authenticatedRequest(`/api/activities?${activitiesQuery.toString()}`),
      (response) => {
        if (!Array.isArray(response?.activities)) {
          throw new Error('The activities response was incomplete. Please try again.');
        }
        return response.activities;
      },
    ),
  ]);

  return { companies, contacts, leads, activities };
}

export function getActivityCompanyName(activity, companies) {
  if (!activity?.companyId) return 'Visitor only';
  const company = companies.find((record) => record.id === activity.companyId);
  return company?.name || 'Company';
}
