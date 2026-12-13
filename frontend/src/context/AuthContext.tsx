import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ApiError, apiFetch, getStoredToken, setStoredToken } from '../api/client';
import { UserInfo } from '../types/models';

interface AuthContextValue {
  user: UserInfo | null;
  loading: boolean;
  loginWithToken: (token: string, user: UserInfo) => void;
  logout: () => void;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  loginWithToken: () => {},
  logout: () => {},
  refreshMe: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const refreshMe = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await apiFetch<UserInfo>('/auth/me');
      setUser(me);
    } catch (err) {
      // Only clear stored token on explicit auth failures (401/403), not transient 502/network glitches
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setStoredToken(null);
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
    const onExpired = () => setUser(null);
    window.addEventListener('dd-auth-expired', onExpired);
    return () => window.removeEventListener('dd-auth-expired', onExpired);
  }, [refreshMe]);

  const loginWithToken = (token: string, u: UserInfo) => {
    setStoredToken(token);
    setUser(u);
  };

  const logout = () => {
    apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
    setStoredToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, loginWithToken, logout, refreshMe }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
