import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { formatRupiah } from "../constants/data";
import type { RentalItem } from "../constants/types";
import { syncCartConditionNotification } from "../lib/notifications";
import { loadPersistentJson, savePersistentJson } from "../lib/storage";

export type CartItem = {
  id: string;
  item: RentalItem;
  categoryName: string;
  durationDays: number;
  totalPrice: number;
  addedAt: string;
};

interface CartContextType {
  cartItems: CartItem[];
  addToCart: (item: RentalItem, categoryName: string, durationDays: number) => void;
  removeFromCart: (cartId: string) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextType | null>(null);

const CART_STORAGE_KEY = "sewakuy_cart";

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    loadPersistentJson<CartItem[]>(CART_STORAGE_KEY, []).then((stored) => {
      if (!active) return;
      if (Array.isArray(stored)) {
        setCartItems(stored);
      }
      setIsHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const isFirstRenderRef = useRef(true);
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

  const saveCart = (items: CartItem[]) => {
    setCartItems(items);
    void savePersistentJson(CART_STORAGE_KEY, items);
  };

  const addToCart = (item: RentalItem, categoryName: string, durationDays: number) => {
    const newItem: CartItem = {
      id: `cart-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      item,
      categoryName,
      durationDays,
      totalPrice: item.pricePerDay * durationDays,
      addedAt: new Date().toISOString(),
    };
    const updated = [newItem, ...cartItems];
    saveCart(updated);
  };

  const removeFromCart = (cartId: string) => {
    const updated = cartItems.filter((i) => i.id !== cartId);
    saveCart(updated);
  };

  const clearCart = () => {
    saveCart([]);
  };

  return (
    <CartContext.Provider value={{ cartItems, addToCart, removeFromCart, clearCart }}>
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
