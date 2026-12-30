import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, getToken, setToken } from '../api/client.js';

const AuthContext = createContext(null);

const DEFAULT_SYSTEM_CONFIG = {
  projectName: 'CampusDrive',
  quotaMB: 15,
  quotaBytes: 15 * 1024 * 1024,
  shareLinkExpiryMinutes: 10,
  maxVersionsKept: 3,
  allowedTypes: ['PDF', 'PNG', 'JPG', 'DOCX'],
  deduplicationEnabled: true,
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [tenant, setTenant] = useState(null);
  const [systemConfig, setSystemConfig] = useState(DEFAULT_SYSTEM_CONFIG);
  const [loading, setLoading] = useState(true);

  const loadConfig = useCallback(async () => {
    try {
      const cfg = await apiRequest('/api/config');
      setSystemConfig(cfg);
    } catch {
      // Keep default mirror values if API is unreachable during boot
    }
  }, []);

  const refreshSession = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setUser(null);
      setTenant(null);
      setLoading(false);
      return;
    }

    try {
      const data = await apiRequest('/api/auth/me');
      setUser(data.user);
      setTenant(data.tenant);
    } catch {
      setToken(null);
      setUser(null);
      setTenant(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
    refreshSession();
  }, [loadConfig, refreshSession]);

  const applySession = useCallback((data) => {
    setToken(data.token);
    setUser(data.user);
    setTenant(data.tenant);
  }, []);

  const updateTenantInviteCode = useCallback((inviteCode) => {
    setTenant((prev) => (prev ? { ...prev, inviteCode } : prev));
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    setTenant(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        tenant,
        systemConfig,
        loading,
        applySession,
        updateTenantInviteCode,
        refreshSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
