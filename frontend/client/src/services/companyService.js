export function getIntentLevel(intentScore) {
  if (intentScore < 40) {
    return 'Low';
  }
  if (intentScore < 70) {
    return 'Medium';
  }
  return 'High';
}

export function toCompanyDisplayRecord(company) {
  const intentScore = company.intentScore ?? 0;
  return {
    ...company,
    intentScore,
    intentLevel: getIntentLevel(intentScore),
  };
}

export function getCompanyDetailsPath(companyId) {
  return `/companies/${encodeURIComponent(companyId)}`;
}

export async function fetchCompanies(authenticatedRequest) {
  const response = await authenticatedRequest('/api/companies');
  if (!Array.isArray(response?.companies)) {
    throw new Error('The companies response was incomplete. Please try again.');
  }
  return response.companies.map(toCompanyDisplayRecord);
}

export async function fetchCompany(authenticatedRequest, companyId) {
  if (typeof companyId !== 'string' || companyId.trim().length === 0) {
    throw new Error('A company ID is required.');
  }

  const response = await authenticatedRequest(`/api/companies/${encodeURIComponent(companyId)}`);
  if (!response?.company) {
    throw new Error('The company response was incomplete. Please try again.');
  }
  return toCompanyDisplayRecord(response.company);
}
