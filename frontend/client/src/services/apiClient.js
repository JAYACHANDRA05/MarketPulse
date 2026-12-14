const DEFAULT_API_BASE_URL = '';

const API_BASE_URL = (
  import.meta.env?.VITE_API_BASE_URL || DEFAULT_API_BASE_URL
).replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiRequest(path, options = {}) {
  const { token, headers: suppliedHeaders, ...requestOptions } = options;
  const headers = new Headers(suppliedHeaders || {});

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (requestOptions.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...requestOptions,
      headers,
    });
  } catch {
    throw new ApiError('Unable to connect to MarketPulse. Check the API and try again.');
  }

  let responseBody;
  try {
    responseBody = await response.json();
  } catch {
    responseBody = null;
  }

  if (!response.ok) {
    throw new ApiError(
      responseBody?.message || 'The request could not be completed.',
      response.status,
    );
  }

  return responseBody;
}

export async function loginUser(email, password) {
  const response = await apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });

  if (typeof response?.token !== 'string' || !response.token || !response.user) {
    throw new ApiError('The login response was incomplete.', 500);
  }

  return response;
}

export async function getCurrentUser(token) {
  const response = await apiRequest('/api/auth/me', { token });
  if (!response?.user) {
    throw new ApiError('The current-user response was incomplete.', 500);
  }
  return response.user;
}
