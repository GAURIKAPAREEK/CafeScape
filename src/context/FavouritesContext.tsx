import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { env } from '@/config/env';
import { useAuth } from '@/context/AuthContext';
import { customerDataService } from '@/services/customerDataService';

interface FavouritesContextValue {
  favouriteIds: string[];
  source: 'live' | 'sample';
  isFavourite: (cafeId: string) => boolean;
  toggleFavourite: (cafeId: string) => void;
}

const STORAGE_KEY = 'cafescape:favourites';
const DEFAULT_FAVS = env.isSupabaseConfigured || env.isBackendConfigured
  ? []
  : ['cafe-half-light', 'cafe-curious-life'];

const FavouritesContext = createContext<FavouritesContextValue | null>(null);

export function FavouritesProvider({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  const [source, setSource] = useState<'live' | 'sample'>('sample');
  const [favouriteIds, setFavouriteIds] = useState<string[]>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved) as string[];
    } catch {
      // Ignore storage access failures
    }
    return DEFAULT_FAVS;
  });

  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        setFavouriteIds(saved ? (JSON.parse(saved) as string[]) : DEFAULT_FAVS);
      } catch {
        setFavouriteIds(DEFAULT_FAVS);
      }
      setSource('sample');
      return;
    }
    let active = true;
    void customerDataService
      .listFavourites(user.id)
      .then((res) => {
        if (!active) return;
        setFavouriteIds(res.data);
        setSource(res.source);
      })
      .catch(() => {
        // Keep local fallback
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, user?.id]);

  useEffect(() => {
    if (source === 'sample') {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(favouriteIds));
      } catch {
        // Ignore storage write failures
      }
    }
  }, [favouriteIds, source]);

  const isFavourite = useCallback(
    (cafeId: string) => favouriteIds.includes(cafeId),
    [favouriteIds]
  );

  const toggleFavourite = useCallback(
    (cafeId: string) => {
      const saving = !favouriteIds.includes(cafeId);
      setFavouriteIds((prev) =>
        saving ? [...prev, cafeId] : prev.filter((id) => id !== cafeId)
      );
      if (isAuthenticated && user?.id) {
        void customerDataService.setFavourite(user.id, cafeId, saving).catch(() => {
          // Revert on server failure
          setFavouriteIds((prev) =>
            saving ? prev.filter((id) => id !== cafeId) : [...prev, cafeId]
          );
        });
      }
    },
    [favouriteIds, isAuthenticated, user?.id]
  );

  return (
    <FavouritesContext.Provider value={{ favouriteIds, source, isFavourite, toggleFavourite }}>
      {children}
    </FavouritesContext.Provider>
  );
}

export function useFavourites() {
  const ctx = useContext(FavouritesContext);
  if (!ctx) throw new Error('useFavourites must be used within FavouritesProvider');
  return ctx;
}
