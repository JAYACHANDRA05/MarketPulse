export const LEAD_STATUSES = Object.freeze([
  'New',
  'Contacted',
  'Qualified',
  'Proposal',
  'Negotiation',
  'Converted',
  'Lost',
]);

export const LEAD_SORT_FIELDS = Object.freeze([
  'createdAt',
  'updatedAt',
  'title',
  'status',
  'estimatedValue',
]);

const LEAD_WRITE_ROLES = new Set(['Admin', 'Sales Manager', 'Sales Representative']);

export function canManageLeads(role) {
  return LEAD_WRITE_ROLES.has(role);
}

export function validateLeadInput(values, { isUpdate = false } = {}) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    return 'Lead details are required.';
  }
  if (typeof values.title !== 'string' || values.title.trim().length === 0) {
    return 'Lead name is required.';
  }
  if (typeof values.companyId !== 'string' || values.companyId.trim().length === 0) {
    return 'Please select a company.';
  }
  if (typeof values.assignedTo !== 'string' || values.assignedTo.trim().length === 0) {
    return 'Please select an assigned user.';
  }
  if (values.contactId && typeof values.contactId !== 'string') {
    return 'Contact selection is invalid.';
  }
  if (values.status && !LEAD_STATUSES.includes(values.status)) {
    return 'Please select a valid lead status.';
  }
  if (values.status === 'Converted' && !isUpdate) {
    return 'Use the conversion action to convert a lead.';
  }
  if (values.estimatedValue !== '' && values.estimatedValue !== undefined && values.estimatedValue !== null) {
    const value = Number(values.estimatedValue);
    if (!Number.isFinite(value) || value < 0) {
      return 'Estimated value must be a non-negative number.';
    }
  }
  return '';
}

export function toLeadPayload(values, { isUpdate = false } = {}) {
  const payload = {
    title: values.title.trim(),
    companyId: values.companyId,
    assignedTo: values.assignedTo,
  };

  if (values.contactId) payload.contactId = values.contactId;
  else if (isUpdate) payload.contactId = null;

  if (values.status && values.status !== 'Converted') payload.status = values.status;

  if (values.estimatedValue !== '' && values.estimatedValue !== undefined && values.estimatedValue !== null) {
    payload.estimatedValue = Number(values.estimatedValue);
  } else if (isUpdate) {
    payload.estimatedValue = null;
  }

  return payload;
}

export function buildLeadListPath({ search = '', status = '', sortBy = 'createdAt', order = 'desc', page = 1, limit = 10 } = {}) {
  const query = new URLSearchParams({ sortBy, order, page: String(page), limit: String(limit) });
  if (search.trim()) query.set('search', search.trim());
  if (status) query.set('status', status);
  return `/api/leads?${query.toString()}`;
}

export async function fetchLeads(authenticatedRequest, options = {}) {
  const response = await authenticatedRequest(buildLeadListPath(options));
  if (
    !Array.isArray(response?.leads)
    || !response.pagination
    || !Number.isSafeInteger(response.pagination.total)
    || !Number.isSafeInteger(response.pagination.page)
    || !Number.isSafeInteger(response.pagination.limit)
    || !Number.isSafeInteger(response.pagination.totalPages)
  ) {
    throw new Error('The leads response was incomplete. Please try again.');
  }
  return response;
}

export async function fetchLeadReferences(authenticatedRequest, { includeUsers = false } = {}) {
  const requests = [
    authenticatedRequest('/api/companies').then((response) => {
      if (!Array.isArray(response?.companies)) throw new Error('The companies response was incomplete.');
      return response.companies;
    }),
    authenticatedRequest('/api/contacts').then((response) => {
      if (!Array.isArray(response?.contacts)) throw new Error('The contacts response was incomplete.');
      return response.contacts;
    }),
  ];
  if (includeUsers) {
    requests.push(authenticatedRequest('/api/users').then((response) => {
      if (!Array.isArray(response?.users)) throw new Error('The users response was incomplete.');
      return response.users.filter((record) => record.isActive);
    }));
  }

  const results = await Promise.allSettled(requests);
  return {
    companies: results[0].status === 'fulfilled'
      ? results[0].value
      : [],
    contacts: results[1].status === 'fulfilled'
      ? results[1].value
      : [],
    users: includeUsers && results[2]?.status === 'fulfilled'
      ? results[2].value
      : [],
    errors: {
      companies: results[0].status === 'rejected' ? results[0].reason : null,
      contacts: results[1].status === 'rejected' ? results[1].reason : null,
      users: includeUsers && results[2]?.status === 'rejected' ? results[2].reason : null,
    },
  };
}

export async function createLead(authenticatedRequest, values) {
  const message = validateLeadInput(values);
  if (message) throw new Error(message);
  const response = await authenticatedRequest('/api/leads', {
    method: 'POST',
    body: JSON.stringify(toLeadPayload(values)),
  });
  if (!response?.lead) throw new Error('The created lead response was incomplete.');
  return response.lead;
}

export async function updateLead(authenticatedRequest, leadId, values) {
  if (typeof leadId !== 'string' || !leadId.trim()) throw new Error('A lead ID is required.');
  const message = validateLeadInput(values, { isUpdate: true });
  if (message) throw new Error(message);
  const response = await authenticatedRequest(`/api/leads/${encodeURIComponent(leadId)}`, {
    method: 'PUT',
    body: JSON.stringify(toLeadPayload(values, { isUpdate: true })),
  });
  if (!response?.lead) throw new Error('The updated lead response was incomplete.');
  return response.lead;
}

export async function deleteLead(authenticatedRequest, leadId) {
  if (typeof leadId !== 'string' || !leadId.trim()) throw new Error('A lead ID is required.');
  return authenticatedRequest(`/api/leads/${encodeURIComponent(leadId)}`, { method: 'DELETE' });
}

export async function fetchLeadNotes(authenticatedRequest, leadId) {
  const response = await authenticatedRequest(`/api/leads/${encodeURIComponent(leadId)}/notes`);
  if (!Array.isArray(response?.notes)) throw new Error('The lead notes response was incomplete.');
  return response.notes;
}

export async function addLeadNote(authenticatedRequest, leadId, text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('Enter note text before saving.');
  const response = await authenticatedRequest(`/api/leads/${encodeURIComponent(leadId)}/notes`, {
    method: 'POST',
    body: JSON.stringify({ text: text.trim() }),
  });
  if (!response?.note) throw new Error('The new note response was incomplete.');
  return response.note;
}

export async function convertLead(authenticatedRequest, leadId) {
  if (typeof leadId !== 'string' || !leadId.trim()) throw new Error('A lead ID is required.');
  const response = await authenticatedRequest(`/api/leads/${encodeURIComponent(leadId)}/convert`, {
    method: 'POST',
  });
  if (!response?.lead) throw new Error('The converted lead response was incomplete.');
  return response.lead;
}
