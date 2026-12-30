import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { formatRupiah } from "../constants/data";
import type { RentalItem } from "../constants/types";
import { syncCartConditionNotification } from "../lib/notifications";
import {
  calculateRentalTotal,
  generateUniqueId,
  intervalsOverlap,
  validateScheduleWindow,
} from "../lib/rentalDomain";
import { loadPersistentJson, savePersistentJson } from "../lib/storage";
import { useAuth } from "./AuthContext";

export type CartItem = {
  id: string;
  item: RentalItem;
  categoryName: string;
  durationDays: number;
  scheduledStartAt: string;
  scheduledEndAt: string;
  totalPrice: number;
  addedAt: string;
};

export type AddToCartResult =
  | { ok: true; cartId: string }
  | { ok: false; reason: string; existingCartId?: string };

interface CartContextType {
  cartItems: CartItem[];
  addToCart: (
    item: RentalItem,
    categoryName: string,
    durationDays: number,
    scheduledStartAt?: string
  ) => AddToCartResult;
  removeFromCart: (cartId: string) => void;
  removeCartItems: (cartIds: string[]) => void;
  updateCartItemSnapshot: (
    cartId: string,
    updates: Partial<
      Pick<
        CartItem,
        | "item"
        | "durationDays"
        | "scheduledStartAt"
        | "scheduledEndAt"
        | "totalPrice"
      >
    >
  ) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextType | null>(null);

function getCartStorageKey(userId: string | undefined): string | null {
  if (!userId) return null;
  return `sewakuy_cart_${userId}`;
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id;
  const storageKey = getCartStorageKey(userId);

  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);
  const authEpochRef = useRef(0);
  const isFirstRenderRef = useRef(true);

  // Isolasi keranjang per user.id + bersihkan state saat ganti akun / logout
  useEffect(() => {
    authEpochRef.current += 1;
    const currentEpoch = authEpochRef.current;
    let active = true;

    void Promise.resolve().then(() => {
      if (!active || currentEpoch !== authEpochRef.current) return;
      setCartItems([]);
      if (!storageKey) {
        setIsHydrated(true);
        return;
      }
      setIsHydrated(false);
    });

    if (!storageKey) {
      return () => {
        active = false;
      };
    }

    loadPersistentJson<CartItem[]>(storageKey, []).then((stored) => {
      if (!active || currentEpoch !== authEpochRef.current) return;
      if (Array.isArray(stored)) {
        const sanitized = stored.map((entry) => {
          const fallbackStart = entry.scheduledStartAt || entry.addedAt || new Date().toISOString();
          const startMs = Date.parse(fallbackStart);
          const safeStart = Number.isFinite(startMs) ? startMs : Date.now();
          const days = Math.max(1, Math.round(entry.durationDays || 1));
          const fallbackEnd =
            entry.scheduledEndAt ||
            new Date(safeStart + days * 24 * 60 * 60 * 1000).toISOString();
          return {
            ...entry,
            durationDays: days,
            scheduledStartAt: new Date(safeStart).toISOString(),
            scheduledEndAt: fallbackEnd,
            totalPrice: calculateRentalTotal(entry.item.pricePerDay, days),
          };
        });
        setCartItems(sanitized);
      }
      setIsHydrated(true);
    });

    return () => {
      active = false;
    };
  }, [storageKey]);

  const itemCount = cartItems.length;
  const totalPrice = cartItems.reduce((sum, i) => sum + i.totalPrice, 0);
  const firstItemName = cartItems[0]?.item.name;

  useEffect(() => {
    if (!isHydrated) return;
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      if (itemCount === 0) return;
    }
    void syncCartConditionNotification(
      itemCount,
      formatRupiah(totalPrice),
      firstItemName
    );
  }, [isHydrated, itemCount, totalPrice, firstItemName]);

  const persistCart = useCallback(
    (items: CartItem[]) => {
      setCartItems(items);
      if (storageKey) {
        void savePersistentJson(storageKey, items);
      }
    },
    [storageKey]
  );

  const addToCart = useCallback(
    (
      item: RentalItem,
      categoryName: string,
      durationDays: number,
      scheduledStartAt?: string
    ): AddToCartResult => {
      if (!userId || !storageKey) {
        return {
          ok: false,
          reason: "Silakan login terlebih dahulu untuk menambahkan ke keranjang.",
        };
      }

      const startIso = scheduledStartAt ?? new Date().toISOString();
      const scheduleCheck = validateScheduleWindow(startIso, durationDays);
      if (!scheduleCheck.valid) {
        return { ok: false, reason: scheduleCheck.error };
      }

      const duplicate = cartItems.find(
        (existing) =>
          existing.item.id === item.id &&
          intervalsOverlap(
            existing.scheduledStartAt,
            existing.scheduledEndAt,
            scheduleCheck.startAtIso,
            scheduleCheck.endAtIso
          )
      );

      if (duplicate) {
        return {
          ok: false,
          reason: `"${item.name}" untuk periode yang bertumpang tindih sudah ada di keranjang.`,
          existingCartId: duplicate.id,
        };
      }

      const cartId = generateUniqueId("cart");
      const newItem: CartItem = {
        id: cartId,
        item,
        categoryName,
        durationDays,
        scheduledStartAt: scheduleCheck.startAtIso,
        scheduledEndAt: scheduleCheck.endAtIso,
        totalPrice: calculateRentalTotal(item.pricePerDay, durationDays),
        addedAt: new Date().toISOString(),
      };
      persistCart([newItem, ...cartItems]);
      return { ok: true, cartId };
    },
    [cartItems, persistCart, storageKey, userId]
  );

  const removeFromCart = useCallback(
    (cartId: string) => {
      persistCart(cartItems.filter((i) => i.id !== cartId));
    },
    [cartItems, persistCart]
  );

  const removeCartItems = useCallback(
    (cartIds: string[]) => {
      if (cartIds.length === 0) return;
      const toRemove = new Set(cartIds);
      persistCart(cartItems.filter((i) => !toRemove.has(i.id)));
    },
    [cartItems, persistCart]
  );

  const updateCartItemSnapshot = useCallback(
    (
      cartId: string,
      updates: Partial<
        Pick<
          CartItem,
          | "item"
          | "durationDays"
          | "scheduledStartAt"
          | "scheduledEndAt"
          | "totalPrice"
        >
      >
    ) => {
      persistCart(
        cartItems.map((entry) =>
          entry.id === cartId ? { ...entry, ...updates } : entry
        )
      );
    },
    [cartItems, persistCart]
  );

  const clearCart = useCallback(() => {
    persistCart([]);
  }, [persistCart]);

  return (
    <CartContext.Provider
      value={{
        cartItems,
        addToCart,
        removeFromCart,
        removeCartItems,
        updateCartItemSnapshot,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart harus digunakan di dalam CartProvider");
  }
  return context;
}
