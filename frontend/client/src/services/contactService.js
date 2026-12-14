const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTACT_WRITE_ROLES = new Set(['Admin', 'Sales Manager', 'Sales Representative']);

export function canManageContacts(role) {
  return CONTACT_WRITE_ROLES.has(role);
}

export function validateContactInput(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    return 'Contact details are required.';
  }
  if (typeof values.firstName !== 'string' || values.firstName.trim().length === 0) {
    return 'First name is required.';
  }
  if (typeof values.lastName !== 'string' || values.lastName.trim().length === 0) {
    return 'Last name is required.';
  }
  if (typeof values.companyId !== 'string' || values.companyId.trim().length === 0) {
    return 'Please select a company.';
  }
  for (const field of ['email', 'phone', 'designation']) {
    if (values[field] !== undefined && typeof values[field] !== 'string') {
      return `${field} must be text.`;
    }
  }
  if (values.email?.trim() && !EMAIL_PATTERN.test(values.email.trim())) {
    return 'Enter a valid email address or leave the email field blank.';
  }
  return '';
}

export function toContactPayload(values) {
  return {
    firstName: values.firstName.trim(),
    lastName: values.lastName.trim(),
    email: (values.email || '').trim().toLowerCase(),
    phone: (values.phone || '').trim(),
    designation: (values.designation || '').trim(),
    companyId: values.companyId,
  };
}

export async function fetchContacts(authenticatedRequest) {
  const response = await authenticatedRequest('/api/contacts');
  if (!Array.isArray(response?.contacts)) {
    throw new Error('The contacts response was incomplete. Please try again.');
  }
  return response.contacts;
}

export async function createContact(authenticatedRequest, values) {
  const message = validateContactInput(values);
  if (message) throw new Error(message);
  const response = await authenticatedRequest('/api/contacts', {
    method: 'POST',
    body: JSON.stringify(toContactPayload(values)),
  });
  if (!response?.contact) throw new Error('The created contact response was incomplete.');
  return response.contact;
}

export async function updateContact(authenticatedRequest, contactId, values) {
  if (typeof contactId !== 'string' || contactId.trim().length === 0) {
    throw new Error('A contact ID is required.');
  }
  const message = validateContactInput(values);
  if (message) throw new Error(message);
  const response = await authenticatedRequest(`/api/contacts/${encodeURIComponent(contactId)}`, {
    method: 'PUT',
    body: JSON.stringify(toContactPayload(values)),
  });
  if (!response?.contact) throw new Error('The updated contact response was incomplete.');
  return response.contact;
}

export async function deleteContact(authenticatedRequest, contactId) {
  if (typeof contactId !== 'string' || contactId.trim().length === 0) {
    throw new Error('A contact ID is required.');
  }
  return authenticatedRequest(`/api/contacts/${encodeURIComponent(contactId)}`, {
    method: 'DELETE',
  });
}
