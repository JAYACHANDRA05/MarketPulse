const DEFAULT_ACTIVITY_PAGE_SIZE = 20;

const EVENT_LABELS = Object.freeze({
  HOMEPAGE_VISIT: 'Homepage visit',
  PRODUCT_PAGE_VISIT: 'Product page visit',
  PRICING_PAGE_VISIT: 'Pricing page visit',
  BROCHURE_DOWNLOAD: 'Brochure download',
  CONTACT_FORM_SUBMISSION: 'Contact form submission',
  REPEATED_VISIT: 'Repeated visit',
});

export function getActivityLabel(eventType) {
  return EVENT_LABELS[eventType] || 'Activity';
}

export async function fetchCompanyActivities(
  authenticatedRequest,
  companyId,
  page = 1,
  limit = DEFAULT_ACTIVITY_PAGE_SIZE,
) {
  if (typeof companyId !== 'string' || companyId.trim().length === 0) {
    throw new Error('A company ID is required to load its activity timeline.');
  }

  const query = new URLSearchParams({
    companyId,
    page: String(page),
    limit: String(limit),
  });
  const response = await authenticatedRequest(`/api/activities?${query.toString()}`);

  if (!Array.isArray(response?.activities) || !response.pagination) {
    throw new Error('The activity response was incomplete. Please try again.');
  }

  return response;
}
