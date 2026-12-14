import { clearToken } from './authStorage.js';
import { getCurrentUser } from '../services/apiClient.js';

export async function restoreSession(token) {
  if (!token) {
    return { status: 'anonymous', token: null, user: null, error: null, storageWarning: false };
  }

  try {
    const user = await getCurrentUser(token);
    return { status: 'authenticated', token, user, error: null, storageWarning: false };
  } catch (error) {
    if (error.status === 401) {
      clearToken();
      return { status: 'anonymous', token: null, user: null, error: null, storageWarning: false };
    }

    return {
      status: 'error',
      token,
      user: null,
      error: error.message,
      storageWarning: false,
    };
  }
}
