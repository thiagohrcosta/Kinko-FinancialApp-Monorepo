import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { listenToSessionEnd } from '@/services/api';
import { authService, type Session } from '@/services/auth';

type AuthContextType = {
  user: Session['user'] | null;
  token: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  /** Why the session ended, for the login screen. */
  notice: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const end = useCallback(async (reason: string | null) => {
    setNotice(reason);
    setSession(null);
    await authService.logout();
  }, []);

  useEffect(() => {
    listenToSessionEnd(end);
    authService.restore().then((stored) => {
      setSession(stored);
      setIsLoading(false);
    });
  }, [end]);

  const login = useCallback(async (email: string, password: string) => {
    setSession(await authService.login(email, password));
    setNotice(null);
  }, []);

  const logout = useCallback(() => end(null), [end]);

  const value = useMemo(
    () => ({ user: session?.user ?? null, token: session?.token ?? null, isLoading, isAuthenticated: session !== null, notice, login, logout }),
    [session, isLoading, notice, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
