import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';
import { DateRange, Product, User } from '../types';

interface AppContextValue {
  user: User | null;
  authLoading: boolean;
  products: Product[];
  activeProduct: Product | null;
  setActiveProductId: (id: string) => void;
  dateRange: DateRange;
  setDateRangePreset: (preset: DateRange['preset']) => void;
  refreshProducts: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    email: string;
    password: string;
    name: string;
    organizationName?: string;
    role?: 'PRODUCT_MANAGER' | 'ANALYST';
  }) => Promise<void>;
  logout: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

function computeDateRange(preset: DateRange['preset']): DateRange {
  if (preset === 'all') return { preset: 'all' };
  const days = preset === '7d' ? 7 : preset === '30d' ? 30 : 60;
  const end = new Date();
  const start = new Date(end.getTime() - days * 24 * 3600 * 1000);
  return {
    preset,
    startDate: start.toISOString(),
    endDate: end.toISOString(),
  };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [activeProductId, setActiveProductId] = useState<string>('');
  const [dateRange, setDateRange] = useState<DateRange>(() => computeDateRange('60d'));

  const refreshProducts = useCallback(async () => {
    try {
      const list = await api.get<Product[]>('/products');
      setProducts(list);
      setActiveProductId((prev) => {
        if (prev && list.some((p) => p.id === prev)) return prev;
        const demo = list.find((p) => p.isDemo);
        return demo?.id ?? list[0]?.id ?? '';
      });
    } catch {
      setProducts([]);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.get<{ user: User | null }>('/auth/me');
        if (res.user) {
          setUser(res.user);
          await refreshProducts();
        }
      } catch {
        setUser(null);
      } finally {
        setAuthLoading(false);
      }
    })();
  }, [refreshProducts]);

  const login = async (email: string, password: string) => {
    const res = await api.post<{ user: User }>('/auth/login', { email, password });
    setUser(res.user);
    await refreshProducts();
  };

  const register = async (payload: {
    email: string;
    password: string;
    name: string;
    organizationName?: string;
    role?: 'PRODUCT_MANAGER' | 'ANALYST';
  }) => {
    const res = await api.post<{ user: User }>('/auth/register', payload);
    setUser(res.user);
    await refreshProducts();
  };

  const logout = async () => {
    await api.post('/auth/logout');
    setUser(null);
    setProducts([]);
    setActiveProductId('');
  };

  const setDateRangePreset = (preset: DateRange['preset']) => {
    setDateRange(computeDateRange(preset));
  };

  const activeProduct = products.find((p) => p.id === activeProductId) ?? products[0] ?? null;

  return (
    <AppContext.Provider
      value={{
        user,
        authLoading,
        products,
        activeProduct,
        setActiveProductId,
        dateRange,
        setDateRangePreset,
        refreshProducts,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
