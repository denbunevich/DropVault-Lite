import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { PlayerDto } from '@dropvault/shared';
import { api } from '../api/client';

interface AuthContextValue {
  player: PlayerDto | null;
  loading: boolean;
  login(username: string, password: string): Promise<void>;
  logout(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [player, setPlayer] = useState<PlayerDto | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    api
      .me()
      .then((me) => {
        if (!cancelled) {
          setPlayer(me);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPlayer(null);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function login(username: string, password: string): Promise<void> {
    const me = await api.login(username, password);
    setPlayer(me);
  }

  async function logout(): Promise<void> {
    try {
      await api.logout();
    } finally {
      setPlayer(null);
    }
  }

  return (
    <AuthContext.Provider value={{ player, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }

  return context;
}
