import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import type { DataSource } from '@/services/customerDataService';
import { ownerService } from '@/services/ownerService';
import type { AsyncViewStatus, OwnerCafeRecord } from '@/types';

interface OwnerCafeContextValue {
  cafes: OwnerCafeRecord[];
  activeCafe: OwnerCafeRecord | null;
  source: DataSource;
  status: AsyncViewStatus;
  selectCafe: (cafeId: string) => void;
  refreshCafes: (preferredCafeId?: string) => Promise<void>;
}

const OwnerCafeContext = createContext<OwnerCafeContextValue | undefined>(undefined);

const SELECTED_CAFE_KEY = 'cafescape:owner_selected_cafe';

export function OwnerCafeProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [cafes, setCafes] = useState<OwnerCafeRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>(() => {
    try {
      return window.localStorage.getItem(SELECTED_CAFE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [source, setSource] = useState<DataSource>('sample');
  const [status, setStatus] = useState<AsyncViewStatus>('loading');

  const refreshCafes = useCallback(
    async (preferredCafeId?: string) => {
      setStatus('loading');
      try {
        const res = await ownerService.listMyCafes(user?.id);
        setSource(res.source);
        setCafes(res.data);
        if (res.data.length === 0) {
          setSelectedId('');
          setStatus('empty');
          return;
        }
        setSelectedId((prev) => {
          const target = preferredCafeId || prev;
          const exists = res.data.some((c) => c.id === target);
          const next = exists ? target : res.data[0].id;
          try {
            window.localStorage.setItem(SELECTED_CAFE_KEY, next);
          } catch {
            // ignore
          }
          return next;
        });
        setStatus('ready');
      } catch {
        setStatus('error');
      }
    },
    [user?.id]
  );

  useEffect(() => {
    void refreshCafes();
  }, [refreshCafes]);

  const selectCafe = useCallback((cafeId: string) => {
    setSelectedId(cafeId);
    try {
      window.localStorage.setItem(SELECTED_CAFE_KEY, cafeId);
    } catch {
      // ignore
    }
  }, []);

  const activeCafe = cafes.find((c) => c.id === selectedId) ?? cafes[0] ?? null;

  return (
    <OwnerCafeContext.Provider
      value={{ cafes, activeCafe, source, status, selectCafe, refreshCafes }}
    >
      {children}
    </OwnerCafeContext.Provider>
  );
}

export function useOwnerCafe() {
  const ctx = useContext(OwnerCafeContext);
  if (!ctx) throw new Error('useOwnerCafe must be used within OwnerCafeProvider');
  return ctx;
}
