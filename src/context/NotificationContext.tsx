import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  getOwnerInboxStorageKey,
  type OwnerInboxNotificationRecord,
} from "../lib/notifications";
import { loadPersistentJson, savePersistentJson } from "../lib/storage";
import { supabase } from "../lib/supabase";
import { useAuth } from "./AuthContext";

export type RentalNotificationItem = {
  id: string;
  title: string;
  body?: string;
  status: string;
  itemName: string;
  categoryName: string;
  rentalDate: string;
  createdAt: string;
  isRead: boolean;
  screen?: string;
  itemId?: string;
  renterName?: string;
  durationDays?: number;
  totalPrice?: number;
  type?: "rental_success" | "incoming_order" | "chat_message";
};

export type AddRentalNotificationInput = {
  itemName: string;
  categoryName: string;
  rentalDate: string;
  status?: string;
  title?: string;
  body?: string;
  screen?: string;
  itemId?: string;
  renterName?: string;
  durationDays?: number;
  totalPrice?: number;
  type?: "rental_success" | "incoming_order" | "chat_message";
};

type SupabaseNotificationRow = {
  id: string;
  recipient_email?: string | null;
  sender_name?: string | null;
  item_id?: string | null;
  item_name?: string | null;
  category_name?: string | null;
  rental_date?: string | null;
  duration_days?: number | null;
  total_price?: number | null;
  title?: string | null;
  body?: string | null;
  status?: string | null;
  screen?: string | null;
  type?: string | null;
  is_read?: boolean | null;
  created_at?: string | null;
};

type NotificationContextValue = {
  notifications: RentalNotificationItem[];
  unreadCount: number;
  unreadChatCount: number;
  latestUnreadChat: RentalNotificationItem | undefined;
  addRentalNotification: (input: AddRentalNotificationInput) => void;
  markAllAsRead: () => void;
  markChatNotificationsAsRead: (itemId: string) => void;
  refreshNotifications: () => Promise<void>;
};

const NotificationContext = createContext<NotificationContextValue | null>(
  null
);

const STORAGE_KEY_PREFIX = "sewakuy_notifications_";

function getUserStorageKey(userId: string | undefined): string {
  return userId ? `${STORAGE_KEY_PREFIX}${userId}` : "sewakuy_notifications";
}

function mapSupabaseNotification(
  row: SupabaseNotificationRow
): RentalNotificationItem {
  return {
    id: String(row.id),
    title: row.title || "Notifikasi Sewakuy",
    body: row.body ?? undefined,
    status: row.status || "Pesanan Masuk",
    itemName: row.item_name || "Barang Sewakuy",
    categoryName: row.category_name || "Umum",
    rentalDate: row.rental_date || "-",
    createdAt: row.created_at || new Date().toISOString(),
    isRead: Boolean(row.is_read),
    screen: row.screen ?? undefined,
    itemId: row.item_id ?? undefined,
    renterName: row.sender_name ?? undefined,
    durationDays:
      typeof row.duration_days === "number" ? row.duration_days : undefined,
    totalPrice:
      typeof row.total_price === "number" ? row.total_price : undefined,
    type:
      row.type === "incoming_order"
        ? "incoming_order"
        : row.type === "chat_message"
          ? "chat_message"
          : "rental_success",
  };
}

function mapOwnerInboxRecord(
  record: OwnerInboxNotificationRecord
): RentalNotificationItem {
  return {
    id: record.id,
    title: record.title,
    body: record.body,
    status: record.status,
    itemName: record.itemName,
    categoryName: record.categoryName,
    rentalDate: record.rentalDate,
    createdAt: record.createdAt,
    isRead: record.isRead,
    screen: record.screen,
    itemId: record.itemId,
    renterName: record.senderName,
    durationDays: record.durationDays,
    totalPrice: record.totalPrice,
    type: record.type,
  };
}

function mergeNotifications(
  ...lists: RentalNotificationItem[][]
): RentalNotificationItem[] {
  const seenIds = new Set<string>();
  const seenIncomingKeys = new Set<string>();
  const seenChatKeys = new Set<string>();
  const combined: RentalNotificationItem[] = [];

  for (const list of lists) {
    for (const item of list) {
      if (seenIds.has(item.id)) continue;
      if (item.type === "incoming_order") {
        const dedupeKey = `${item.itemId ?? item.itemName}|${item.renterName ?? ""}|${item.durationDays ?? ""}|${item.rentalDate}`;
        if (seenIncomingKeys.has(dedupeKey)) continue;
        seenIncomingKeys.add(dedupeKey);
      } else if (item.type === "chat_message") {
        const chatKey = `${item.itemId ?? ""}|${item.renterName ?? ""}|${item.body ?? ""}|${item.createdAt.slice(0, 16)}`;
        if (seenChatKeys.has(chatKey)) continue;
        seenChatKeys.add(chatKey);
      }
      seenIds.add(item.id);
      combined.push(item);
    }
  }

  return combined
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )
    .slice(0, 40);
}

export function NotificationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  const storageKey = getUserStorageKey(user?.id);
  const normalizedEmail = user?.email?.trim().toLowerCase() ?? "";
  const [notifications, setNotifications] = useState<RentalNotificationItem[]>(
    []
  );

  const refreshNotifications = useCallback(async () => {
    const localOwn = await loadPersistentJson<RentalNotificationItem[]>(
      storageKey,
      []
    );
    const localInbox = normalizedEmail
      ? await loadPersistentJson<OwnerInboxNotificationRecord[]>(
          getOwnerInboxStorageKey(normalizedEmail),
          []
        )
      : [];

    let cloudNotifications: RentalNotificationItem[] = [];
    if (normalizedEmail) {
      try {
        const { data, error } = await supabase
          .from("notifications")
          .select("*")
          .eq("recipient_email", normalizedEmail)
          .order("created_at", { ascending: false })
          .limit(30);

        if (!error && Array.isArray(data)) {
          cloudNotifications = (data as SupabaseNotificationRow[]).map(
            mapSupabaseNotification
          );
        }
      } catch (err) {
        console.warn("Fetch tabel notifications dilewati:", err);
      }
    }

    const mappedInbox = Array.isArray(localInbox)
      ? localInbox.map(mapOwnerInboxRecord)
      : [];
    const safeLocalOwn = Array.isArray(localOwn) ? localOwn : [];

    setNotifications(
      mergeNotifications(cloudNotifications, mappedInbox, safeLocalOwn)
    );
  }, [normalizedEmail, storageKey]);

  useEffect(() => {
    let active = true;
    void Promise.resolve()
      .then(() => refreshNotifications())
      .catch(() => {
        if (active) setNotifications([]);
      });

    if (!normalizedEmail) {
      return () => {
        active = false;
      };
    }

    const channel = supabase
      .channel(`notif-${normalizedEmail}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `recipient_email=eq.${normalizedEmail}`,
        },
        () => {
          void refreshNotifications();
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [normalizedEmail, refreshNotifications]);

  const addRentalNotification = useCallback(
    (input: AddRentalNotificationInput) => {
      const newNotification: RentalNotificationItem = {
        id: `notif-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        title: input.title ?? "Sewa Berhasil Dikonfirmasi! ✅",
        body: input.body,
        status: input.status ?? "Berhasil Disewa",
        itemName: input.itemName,
        categoryName: input.categoryName,
        rentalDate: input.rentalDate,
        createdAt: new Date().toISOString(),
        isRead: false,
        screen: input.screen,
        itemId: input.itemId,
        renterName: input.renterName,
        durationDays: input.durationDays,
        totalPrice: input.totalPrice,
        type: input.type ?? "rental_success",
      };

      setNotifications((prev) => {
        const updated = [newNotification, ...prev].slice(0, 40);
        const ownOnly = updated.filter(
          (n) => n.type !== "incoming_order" && n.type !== "chat_message"
        );
        void savePersistentJson(storageKey, ownOnly);
        return updated;
      });
    },
    [storageKey]
  );

  const markAllAsRead = useCallback(() => {
    setNotifications((prev) => {
      if (prev.every((item) => item.isRead)) return prev;
      const updated = prev.map((item) =>
        item.isRead ? item : { ...item, isRead: true }
      );
      const ownOnly = updated.filter(
        (n) => n.type !== "incoming_order" && n.type !== "chat_message"
      );
      void savePersistentJson(storageKey, ownOnly);
      return updated;
    });

    if (normalizedEmail) {
      const inboxKey = getOwnerInboxStorageKey(normalizedEmail);
      void loadPersistentJson<OwnerInboxNotificationRecord[]>(inboxKey, []).then(
        (inbox) => {
          if (Array.isArray(inbox) && inbox.some((n) => !n.isRead)) {
            void savePersistentJson(
              inboxKey,
              inbox.map((n) => ({ ...n, isRead: true }))
            );
          }
        }
      );

      void (async () => {
        try {
          await supabase
            .from("notifications")
            .update({ is_read: true })
            .eq("recipient_email", normalizedEmail)
            .eq("is_read", false);
        } catch {
          // Abaikan jika tabel notifications belum tersedia
        }
      })();
    }
  }, [normalizedEmail, storageKey]);

  const markChatNotificationsAsRead = useCallback(
    (itemId: string) => {
      const targetId = itemId.trim();
      if (!targetId) return;

      setNotifications((prev) => {
        const hasUnreadForItem = prev.some(
          (n) =>
            !n.isRead && n.type === "chat_message" && n.itemId === targetId
        );
        if (!hasUnreadForItem) return prev;
        return prev.map((n) =>
          n.type === "chat_message" && n.itemId === targetId && !n.isRead
            ? { ...n, isRead: true }
            : n
        );
      });

      if (normalizedEmail) {
        const inboxKey = getOwnerInboxStorageKey(normalizedEmail);
        void loadPersistentJson<OwnerInboxNotificationRecord[]>(
          inboxKey,
          []
        ).then((inbox) => {
          if (
            Array.isArray(inbox) &&
            inbox.some(
              (n) =>
                !n.isRead && n.type === "chat_message" && n.itemId === targetId
            )
          ) {
            void savePersistentJson(
              inboxKey,
              inbox.map((n) =>
                n.type === "chat_message" && n.itemId === targetId
                  ? { ...n, isRead: true }
                  : n
              )
            );
          }
        });

        void (async () => {
          try {
            await supabase
              .from("notifications")
              .update({ is_read: true })
              .eq("recipient_email", normalizedEmail)
              .eq("item_id", targetId)
              .eq("type", "chat_message")
              .eq("is_read", false);
          } catch {
            // Abaikan jika tabel notifications belum tersedia
          }
        })();
      }
    },
    [normalizedEmail]
  );

  const unreadCount = useMemo(
    () => notifications.filter((item) => !item.isRead).length,
    [notifications]
  );

  const unreadChatCount = useMemo(
    () =>
      notifications.filter(
        (item) => !item.isRead && item.type === "chat_message"
      ).length,
    [notifications]
  );

  const latestUnreadChat = useMemo(
    () =>
      notifications.find(
        (item) => !item.isRead && item.type === "chat_message"
      ) ?? notifications.find((item) => item.type === "chat_message"),
    [notifications]
  );

  const value = useMemo(
    () => ({
      notifications,
      unreadCount,
      unreadChatCount,
      latestUnreadChat,
      addRentalNotification,
      markAllAsRead,
      markChatNotificationsAsRead,
      refreshNotifications,
    }),
    [
      notifications,
      unreadCount,
      unreadChatCount,
      latestUnreadChat,
      addRentalNotification,
      markAllAsRead,
      markChatNotificationsAsRead,
      refreshNotifications,
    ]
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
