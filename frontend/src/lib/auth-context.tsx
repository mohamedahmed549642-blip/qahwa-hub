'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, setAccessToken, setRefreshToken } from './api';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: 'OWNER' | 'MANAGER' | 'CASHIER' | 'KITCHEN' | null;
  businessName: string;
  subscriptionStatus: string | null;
  trialEndsAt: string | null;
  plan: { code: string; name: string } | null;
}

interface ProfileResponse {
  id: string;
  email: string;
  fullName: string;
  memberships: {
    tenantId: string;
    role: AuthUser['role'];
    businessName: string;
    subscriptionStatus: string;
    trialEndsAt: string | null;
    plan: { code: string; name: string } | null;
  }[];
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (fullName: string, email: string, password: string, businessName: string) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (): Promise<AuthUser | null> => {
    try {
      const me = await api.get<ProfileResponse>('/auth/me');
      const membership = me.memberships[0] ?? null;
      const mapped: AuthUser = {
        id: me.id,
        email: me.email,
        fullName: me.fullName,
        role: membership?.role ?? null,
        businessName: membership?.businessName ?? '',
        subscriptionStatus: membership?.subscriptionStatus ?? null,
        trialEndsAt: membership?.trialEndsAt ?? null,
        plan: membership?.plan ?? null,
      };
      setUser(mapped);
      return mapped;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    // Restore the session from the stored refresh token
    (async () => {
      const { getRefreshToken } = await import('./api');
      if (!getRefreshToken()) {
        setLoading(false);
        return;
      }
      try {
        const res = await api.post<{ accessToken: string; refreshToken: string }>('/auth/refresh', {
          refreshToken: getRefreshToken(),
        });
        setAccessToken(res.accessToken);
        setRefreshToken(res.refreshToken);
        await loadProfile();
      } catch {
        setAccessToken(null);
        setRefreshToken(null);
      } finally {
        setLoading(false);
      }
    })();

    // Register the service worker (PWA)
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // SW registration is best-effort; the app works without it
      });
    }

    const onSessionExpired = () => setUser(null);
    window.addEventListener('qahwa:session-expired', onSessionExpired);
    return () => window.removeEventListener('qahwa:session-expired', onSessionExpired);
  }, [loadProfile]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.post<{ accessToken: string; refreshToken: string }>('/auth/login', {
        email,
        password,
      });
      setAccessToken(res.accessToken);
      setRefreshToken(res.refreshToken);
      await loadProfile();
    },
    [loadProfile],
  );

  const register = useCallback(
    async (fullName: string, email: string, password: string, businessName: string) => {
      const res = await api.post<{ accessToken: string; refreshToken: string }>('/auth/register', {
        fullName,
        email,
        password,
        businessName,
      });
      setAccessToken(res.accessToken);
      setRefreshToken(res.refreshToken);
      await loadProfile();
    },
    [loadProfile],
  );

  const logout = useCallback(() => {
    setAccessToken(null);
    setRefreshToken(null);
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    await loadProfile();
  }, [loadProfile]);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return context;
}