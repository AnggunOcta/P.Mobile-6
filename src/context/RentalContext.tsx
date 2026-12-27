import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { RentalItem } from "../constants/types";
import { supabase } from "../lib/supabase";
import { useAuth } from "./AuthContext";

export type RentalOrder = {
  id: string;
  userId?: string;
  itemId: string;
  name: string;
  imageSeed: string;
  imageUrl?: string;
  categoryName: string;
  pricePerDay: number;
  durationDays: number;
  totalPrice: number;
  confirmedAt: string;
};

type SupabaseRentalRow = {
  id: string;
  user_id?: string | null;
  item_id?: string | null;
  name?: string | null;
  image_seed?: string | null;
  image_url?: string | null;
  category_name?: string | null;
  price_per_day?: number | null;
  duration_days?: number | null;
  total_price?: number | null;
  created_at?: string | null;
};

type NewRentalOrder = Omit<RentalOrder, "id" | "confirmedAt" | "userId">;

type RentalContextValue = {
  orders: RentalOrder[];
  isLoading: boolean;
  addOrder: (order: NewRentalOrder) => Promise<string | null>;
  refreshOrders: () => Promise<void>;
};

const RentalContext = createContext<RentalContextValue | null>(null);

export function RentalProvider({ children }: React.PropsWithChildren) {
  const { user, isAdmin } = useAuth();
  const [orders, setOrders] = useState<RentalOrder[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Admin melihat seluruh transaksi semua pengguna; pengguna biasa hanya melihat pesanannya sendiri
  const fetchOrders = useCallback(async () => {
    if (!user) {
      setOrders([]);
      return;
    }

    setIsLoading(true);
    try {
      const baseQuery = supabase
        .from("rentals")
        .select("*")
        .order("created_at", { ascending: false });

      const { data, error } = isAdmin
        ? await baseQuery
        : await baseQuery.eq("user_id", user.id);

      if (error) {
        console.warn("Gagal memuat rentals dari Supabase:", error.message);
      } else if (Array.isArray(data)) {
        const mapped: RentalOrder[] = (data as SupabaseRentalRow[]).map(
          (row) => ({
            id: String(row.id),
            userId: row.user_id ?? undefined,
            itemId: row.item_id || "",
            name: row.name || "Barang Sewa",
            imageSeed: row.image_seed || "item",
            imageUrl: row.image_url || undefined,
            categoryName: row.category_name || "Umum",
            pricePerDay: Number(row.price_per_day) || 0,
            durationDays: Number(row.duration_days) || 1,
            totalPrice: Number(row.total_price) || 0,
            confirmedAt: row.created_at || new Date().toISOString(),
          })
        );
        setOrders(mapped);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn("Kesalahan fetch rentals:", message);
    } finally {
      setIsLoading(false);
    }
  }, [user, isAdmin]);

  useEffect(() => {
    void Promise.resolve().then(() => fetchOrders());
  }, [fetchOrders]);

  // Tambah pesanan sewa ke Supabase dengan Optimistic UI
  const addOrder = useCallback(
    async (order: NewRentalOrder): Promise<string | null> => {
      const tempId = `temp-${Date.now()}`;
      const optimisticOrder: RentalOrder = {
        ...order,
        id: tempId,
        confirmedAt: new Date().toISOString(),
      };

      // Optimistic update
      setOrders((prev) => [optimisticOrder, ...prev]);

      if (!user) return tempId;

      try {
        const { data, error } = await supabase
          .from("rentals")
          .insert([
            {
              user_id: user.id,
              item_id: order.itemId,
              name: order.name,
              image_seed: order.imageSeed,
              image_url: order.imageUrl,
              category_name: order.categoryName,
              price_per_day: order.pricePerDay,
              duration_days: order.durationDays,
              total_price: order.totalPrice,
            },
          ])
          .select()
          .single();

        if (error) {
          console.warn("Gagal menyimpan rental ke Supabase:", error.message);
          return tempId;
        } else if (data) {
          // Ganti tempId dengan id dari database
          setOrders((prev) =>
            prev.map((o) =>
              o.id === tempId
                ? {
                    ...o,
                    id: data.id,
                    confirmedAt: data.created_at,
                  }
                : o
            )
          );
          return data.id as string;
        }
        return tempId;
      } catch (err: any) {
        console.warn("Kesalahan insert rental:", err.message);
        return tempId;
      }
    },
    [user]
  );

  const value = useMemo(
    () => ({ orders, isLoading, addOrder, refreshOrders: fetchOrders }),
    [orders, isLoading, addOrder, fetchOrders]
  );

  return <RentalContext.Provider value={value}>{children}</RentalContext.Provider>;
}

export function useRentals(): RentalContextValue {
  const context = useContext(RentalContext);
  if (!context) {
    throw new Error("useRentals harus digunakan di dalam RentalProvider.");
  }
  return context;
}

export function createRentalOrder(
  item: RentalItem,
  categoryName: string,
  durationDays: number
): NewRentalOrder {
  return {
    itemId: item.id,
    name: item.name,
    imageSeed: item.imageSeed,
    imageUrl: item.imageUrl,
    categoryName,
    pricePerDay: item.pricePerDay,
    durationDays,
    totalPrice: item.pricePerDay * durationDays,
  };
}
