import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import { Platform } from "react-native";

export type RentalNotificationItem = {
  id: string;
  title: string;
  status: string;
  itemName: string;
  categoryName: string;
  rentalDate: string;
  createdAt: string;
  isRead: boolean;
};

export type AddRentalNotificationInput = {
  itemName: string;
  categoryName: string;
  rentalDate: string;
  status?: string;
  title?: string;
};

type NotificationContextValue = {
  notifications: RentalNotificationItem[];
  unreadCount: number;
  addRentalNotification: (input: AddRentalNotificationInput) => void;
  markAllAsRead: () => void;
};

const NotificationContext = createContext<NotificationContextValue | null>(
  null
);

const STORAGE_KEY = "@sewakuy_notifications";

function loadInitialNotifications(): RentalNotificationItem[] {
  try {
    if (Platform.OS === "web" && typeof localStorage !== "undefined") {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed as RentalNotificationItem[];
        }
      }
    }
  } catch (error) {
    console.warn("Gagal memuat riwayat notifikasi:", error);
  }
  return [];
}

function persistNotifications(items: RentalNotificationItem[]): void {
  try {
    if (Platform.OS === "web" && typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    }
  } catch (error) {
    console.warn("Gagal menyimpan riwayat notifikasi:", error);
  }
}

export function NotificationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [notifications, setNotifications] = useState<RentalNotificationItem[]>(
    loadInitialNotifications
  );

  const addRentalNotification = useCallback(
    (input: AddRentalNotificationInput) => {
      const newNotification: RentalNotificationItem = {
        id: `notif-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        title: input.title ?? "Sewa Berhasil Dikonfirmasi! ✅",
        status: input.status ?? "Berhasil Disewa",
        itemName: input.itemName,
        categoryName: input.categoryName,
        rentalDate: input.rentalDate,
        createdAt: new Date().toISOString(),
        isRead: false,
      };

      setNotifications((prev) => {
        const updated = [newNotification, ...prev];
        persistNotifications(updated);
        return updated;
      });
    },
    []
  );

  const markAllAsRead = useCallback(() => {
    setNotifications((prev) => {
      if (prev.every((item) => item.isRead)) return prev;
      const updated = prev.map((item) =>
        item.isRead ? item : { ...item, isRead: true }
      );
      persistNotifications(updated);
      return updated;
    });
  }, []);

  const unreadCount = useMemo(
    () => notifications.filter((item) => !item.isRead).length,
    [notifications]
  );

  const value = useMemo(
    () => ({
      notifications,
      unreadCount,
      addRentalNotification,
      markAllAsRead,
    }),
    [notifications, unreadCount, addRentalNotification, markAllAsRead]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications(): NotificationContextValue {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error(
      "useNotifications harus digunakan di dalam NotificationProvider."
    );
  }
  return context;
}
