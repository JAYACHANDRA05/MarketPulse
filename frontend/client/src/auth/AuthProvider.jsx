import { useCallback, useEffect, useMemo, useState } from 'react';
import { clearToken, getStoredToken, saveToken } from './authStorage.js';
import { AuthContext } from './authContext.js';
import { restoreSession } from './authSession.js';
import { apiRequest, loginUser } from '../services/apiClient.js';

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState({
    status: 'checking',
    token: null,
    user: null,
    error: null,
    storageWarning: false,
  });
  const [restoreAttempt, setRestoreAttempt] = useState(0);

  useEffect(() => {
    const token = getStoredToken();
    let active = true;
    restoreSession(token)
      .then((session) => {
        if (active) {
          setAuth(session);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [restoreAttempt]);

  const signIn = useCallback(async (email, password) => {
    const response = await loginUser(email, password);
    const tokenStored = saveToken(response.token);
    setAuth({
      status: 'authenticated',
      token: response.token,
      user: response.user,
      error: null,
      storageWarning: !tokenStored,
    });
  }, []);

  const signOut = useCallback(() => {
    clearToken();
    setAuth({ status: 'anonymous', token: null, user: null, error: null, storageWarning: false });
  }, []);

  const authenticatedRequest = useCallback(async (path, options = {}) => {
    try {
      return await apiRequest(path, { ...options, token: auth.token });
    } catch (error) {
      if (error.status === 401) {
        signOut();
      }
      throw error;
    }
  }, [auth.token, signOut]);

  const retryRestore = useCallback(() => setRestoreAttempt((attempt) => attempt + 1), []);
  const value = useMemo(() => ({
    ...auth,
    signIn,
    signOut,
    authenticatedRequest,
    retryRestore,
  }), [auth, signIn, signOut, authenticatedRequest, retryRestore]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
