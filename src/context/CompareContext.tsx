import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { env } from '@/config/env';
import type { Cafe } from '@/types';

const MAX_COMPARE = 3;

interface CompareContextValue {
  compareCafes: Cafe[];
  isCompared: (cafeId: string) => boolean;
  toggleCompare: (cafe: Cafe) => { added: boolean; limitReached?: boolean };
  removeCompare: (cafeId: string) => void;
  clearCompare: () => void;
}

const CompareContext = createContext<CompareContextValue | null>(null);

export function CompareProvider({ children }: { children: React.ReactNode }) {
  // Never leak sample cafés when live Supabase/backend is configured
  const [compareCafes, setCompareCafes] = useState<Cafe[]>([]);

  useEffect(() => {
    if (env.isSupabaseConfigured || env.isBackendConfigured) return;
    let active = true;
    void import('@/data/jaipurData').then(({ JAIPUR_CAFES }) => {
      if (active) setCompareCafes(JAIPUR_CAFES.slice(0, 2));
    });
    return () => {
      active = false;
    };
  }, []);

  const isCompared = useCallback(
    (cafeId: string) => compareCafes.some((c) => c.id === cafeId),
    [compareCafes]
  );

  const toggleCompare = useCallback(
    (cafe: Cafe) => {
      let added = false;
      let limitReached = false;
      setCompareCafes((prev) => {
        if (prev.some((c) => c.id === cafe.id)) {
          added = false;
          return prev.filter((c) => c.id !== cafe.id);
        }
        if (prev.length >= MAX_COMPARE) {
          limitReached = true;
          return prev;
        }
        added = true;
        return [...prev, cafe];
      });
      return { added, limitReached };
    },
    []
  );

  const removeCompare = useCallback((cafeId: string) => {
    setCompareCafes((prev) => prev.filter((c) => c.id !== cafeId));
  }, []);

  const clearCompare = useCallback(() => {
    setCompareCafes([]);
  }, []);

  return (
    <CompareContext.Provider
      value={{ compareCafes, isCompared, toggleCompare, removeCompare, clearCompare }}
    >
      {children}
    </CompareContext.Provider>
  );
}

export function useCompare() {
  const ctx = useContext(CompareContext);
  if (!ctx) throw new Error('useCompare must be used within CompareProvider');
  return ctx;
}
