import React, { createContext, useContext, useEffect, useState } from "react";
import type { RentalItem } from "../constants/types";
import { loadPersistentJson, savePersistentJson } from "../lib/storage";

interface FavoriteContextType {
  favorites: RentalItem[];
  isFavorite: (itemId: string) => boolean;
  toggleFavorite: (item: RentalItem) => void;
}

const FavoriteContext = createContext<FavoriteContextType | null>(null);

const STORAGE_KEY = "sewakuy_favorites";

export function FavoriteProvider({ children }: { children: React.ReactNode }) {
  const [favorites, setFavorites] = useState<RentalItem[]>([]);

  useEffect(() => {
    let active = true;
    loadPersistentJson<RentalItem[]>(STORAGE_KEY, []).then((stored) => {
      if (active && Array.isArray(stored)) {
        setFavorites(stored);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const saveFavorites = (items: RentalItem[]) => {
    setFavorites(items);
    void savePersistentJson(STORAGE_KEY, items);
  };

  const isFavorite = (itemId: string) => {
    return favorites.some((fav) => fav.id === itemId);
  };

  const toggleFavorite = (item: RentalItem) => {
    const exists = isFavorite(item.id);
    if (exists) {
      const updated = favorites.filter((fav) => fav.id !== item.id);
      saveFavorites(updated);
    } else {
      const updated = [item, ...favorites];
      saveFavorites(updated);
    }
  };

  return (
    <FavoriteContext.Provider value={{ favorites, isFavorite, toggleFavorite }}>
      {children}
    </FavoriteContext.Provider>
  );
}

export function useFavorites() {
  const context = useContext(FavoriteContext);
  if (!context) {
    throw new Error("useFavorites harus digunakan di dalam FavoriteProvider");
  }
  return context;
}
