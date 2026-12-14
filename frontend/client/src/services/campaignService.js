export const CAMPAIGN_TYPES = Object.freeze(['Email', 'Event', 'Advertisement', 'Social Media', 'Other']);
export const CAMPAIGN_STATUSES = Object.freeze(['Draft', 'Active', 'Paused', 'Completed']);

const CAMPAIGN_WRITE_ROLES = new Set(['Admin', 'Marketing Manager']);
const CAMPAIGN_READ_ROLES = new Set(['Admin', 'Marketing Manager', 'Sales Manager', 'Sales Representative']);

export function canViewCampaigns(role) {
  return CAMPAIGN_READ_ROLES.has(role);
}

export function canManageCampaigns(role) {
  return CAMPAIGN_WRITE_ROLES.has(role);
}

export function validateCampaignInput(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) return 'Campaign details are required.';
  if (typeof values.name !== 'string' || !values.name.trim()) return 'Campaign name is required.';
  if (values.description !== undefined && typeof values.description !== 'string') return 'Description must be text.';
  if (values.type && !CAMPAIGN_TYPES.includes(values.type)) return 'Select a valid campaign type.';
  if (values.status && !CAMPAIGN_STATUSES.includes(values.status)) return 'Select a valid campaign status.';
  for (const field of ['startDate', 'endDate']) {
    const value = values[field];
    const parsed = typeof value === 'string' ? new Date(`${value}T00:00:00.000Z`) : null;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(parsed?.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
      return `A valid ${field === 'startDate' ? 'start' : 'end'} date is required.`;
    }
  }
  if (values.endDate < values.startDate) return 'End date must be on or after the start date.';
  return '';
}

export function toCampaignPayload(values) {
  const payload = {
    name: values.name.trim(),
    description: (values.description || '').trim(),
    startDate: `${values.startDate}T00:00:00.000Z`,
    endDate: `${values.endDate}T00:00:00.000Z`,
  };
  if (values.type) payload.type = values.type;
  if (values.status) payload.status = values.status;
  return payload;
}

function getIdPath(id, suffix = '') {
  if (typeof id !== 'string' || !id.trim()) throw new Error('A campaign ID is required.');
  return `/api/campaigns/${encodeURIComponent(id)}${suffix}`;
}

export async function fetchCampaigns(authenticatedRequest) {
  const response = await authenticatedRequest('/api/campaigns');
  if (!Array.isArray(response?.campaigns)) throw new Error('The campaigns response was incomplete. Please try again.');
  return response.campaigns;
}

export async function fetchCampaign(authenticatedRequest, campaignId) {
  const response = await authenticatedRequest(getIdPath(campaignId));
  if (!response?.campaign) throw new Error('The campaign response was incomplete. Please try again.');
  return response.campaign;
}

export async function fetchCampaignCompanies(authenticatedRequest) {
  const response = await authenticatedRequest('/api/companies');
  if (!Array.isArray(response?.companies)) throw new Error('The companies response was incomplete. Please try again.');
  return response.companies;
}

export async function createCampaign(authenticatedRequest, values) {
  const message = validateCampaignInput(values);
  if (message) throw new Error(message);
  const response = await authenticatedRequest('/api/campaigns', { method: 'POST', body: JSON.stringify(toCampaignPayload(values)) });
  if (!response?.campaign) throw new Error('The created campaign response was incomplete.');
  return response.campaign;
}

export async function updateCampaign(authenticatedRequest, campaignId, values) {
  const message = validateCampaignInput(values);
  if (message) throw new Error(message);
  const response = await authenticatedRequest(getIdPath(campaignId), { method: 'PUT', body: JSON.stringify(toCampaignPayload(values)) });
  if (!response?.campaign) throw new Error('The updated campaign response was incomplete.');
  return response.campaign;
}

export async function deleteCampaign(authenticatedRequest, campaignId) {
  return authenticatedRequest(getIdPath(campaignId), { method: 'DELETE' });
}

export async function assignCampaignCompanies(authenticatedRequest, campaignId, companyIds) {
  if (!Array.isArray(companyIds) || companyIds.length === 0) throw new Error('Select at least one company.');
  const response = await authenticatedRequest(getIdPath(campaignId, '/companies'), {
    method: 'POST', body: JSON.stringify({ companyIds }),
  });
  if (!response?.campaign) throw new Error('The campaign assignment response was incomplete.');
  return response.campaign;
}

export async function removeCampaignCompany(authenticatedRequest, campaignId, companyId) {
  if (typeof companyId !== 'string' || !companyId.trim()) throw new Error('A company ID is required.');
  return authenticatedRequest(getIdPath(campaignId, `/companies/${encodeURIComponent(companyId)}`), { method: 'DELETE' });
}
