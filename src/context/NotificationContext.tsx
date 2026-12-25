import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { loadPersistentJson, savePersistentJson } from "../lib/storage";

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

const STORAGE_KEY = "sewakuy_notifications";

export function NotificationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [notifications, setNotifications] = useState<RentalNotificationItem[]>(
    []
  );

  useEffect(() => {
    let active = true;
    loadPersistentJson<RentalNotificationItem[]>(STORAGE_KEY, []).then(
      (stored) => {
        if (active && Array.isArray(stored)) {
          setNotifications(stored);
        }
      }
    );
    return () => {
      active = false;
    };
  }, []);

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
        const updated = [newNotification, ...prev].slice(0, 30);
        void savePersistentJson(STORAGE_KEY, updated);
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
      void savePersistentJson(STORAGE_KEY, updated);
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
