import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState } from "react-native";
import {
  getOwnerInboxStorageKey,
  showInstantLocalNotification,
  type InboxNotificationType,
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
  tab?: string;
  orderId?: string;
  itemId?: string;
  renterName?: string;
  durationDays?: number;
  totalPrice?: number;
  type?: InboxNotificationType;
};

export type AddRentalNotificationInput = {
  itemName: string;
  categoryName: string;
  rentalDate: string;
  status?: string;
  title?: string;
  body?: string;
  screen?: string;
  tab?: string;
  orderId?: string;
  itemId?: string;
  renterName?: string;
  durationDays?: number;
  totalPrice?: number;
  type?: InboxNotificationType;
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
  markNotificationAsRead: (notifId: string) => void;
  markAllAsRead: () => void;
  markChatNotificationsAsRead: (itemId: string) => void;
  refreshNotifications: () => Promise<void>;
};

const NotificationContext = createContext<NotificationContextValue | null>(
  null
);

const STORAGE_KEY_PREFIX = "sewakuy_notifications_";
const READ_BROADCAST_KEY_PREFIX = "sewakuy_read_broadcast_";

const VALID_TYPES: InboxNotificationType[] = [
  "rental_success",
  "incoming_order",
  "chat_message",
  "admin_warning",
  "promo_discount",
  "moderation_update",
  "ktp_update",
  "admin_alert",
];

function parseScreenAndTab(rawScreen?: string | null): {
  screen?: string;
  tab?: string;
  orderId?: string;
} {
  if (!rawScreen) return {};
  const [basePath, queryStr] = rawScreen.split("?");
  let tab: string | undefined;
  let orderId: string | undefined;
  if (queryStr) {
    const match = /(?:^|&)tab=([^&]+)/.exec(queryStr);
    if (match?.[1]) {
      tab = decodeURIComponent(match[1]);
    }
    const orderMatch = /(?:^|&)orderId=([^&]+)/.exec(queryStr);
    if (orderMatch?.[1]) {
      orderId = decodeURIComponent(orderMatch[1]);
    }
  }
  return { screen: basePath || undefined, tab, orderId };
}

function getUserStorageKey(userId: string | undefined): string {
  return userId ? `${STORAGE_KEY_PREFIX}${userId}` : "sewakuy_notifications";
}

function getReadBroadcastKey(userId: string | undefined): string {
  return `${READ_BROADCAST_KEY_PREFIX}${userId ?? "guest"}`;
}

function resolveNotificationType(rawType?: string | null): InboxNotificationType {
  if (rawType && VALID_TYPES.includes(rawType as InboxNotificationType)) {
    return rawType as InboxNotificationType;
  }
  return "rental_success";
}

function mapSupabaseNotification(
  row: SupabaseNotificationRow,
  readBroadcastIds: Set<string>
): RentalNotificationItem {
  const { screen, tab, orderId } = parseScreenAndTab(row.screen);
  const id = String(row.id);
  const isBroadcast = row.recipient_email?.trim().toLowerCase() === "all";
  return {
    id,
    title: row.title || "Notifikasi Sewakuy",
    body: row.body ?? undefined,
    status: row.status || "Info",
    itemName: row.item_name || "Sewakuy",
    categoryName: row.category_name || "Umum",
    rentalDate: row.rental_date || "-",
    createdAt: row.created_at || new Date().toISOString(),
    isRead: isBroadcast ? readBroadcastIds.has(id) : Boolean(row.is_read),
    screen,
    tab,
    orderId,
    itemId: row.item_id ?? undefined,
    renterName: row.sender_name ?? undefined,
    durationDays:
      typeof row.duration_days === "number" ? row.duration_days : undefined,
    totalPrice:
      typeof row.total_price === "number" ? row.total_price : undefined,
    type: resolveNotificationType(row.type),
  };
}

function mapOwnerInboxRecord(
  record: OwnerInboxNotificationRecord,
  readBroadcastIds: Set<string>
): RentalNotificationItem {
  const { screen, tab } = parseScreenAndTab(record.screen);
  const isBroadcast = record.recipientEmail.trim().toLowerCase() === "all";
  return {
    id: record.id,
    title: record.title,
    body: record.body,
    status: record.status,
    itemName: record.itemName,
    categoryName: record.categoryName,
    rentalDate: record.rentalDate,
    createdAt: record.createdAt,
    isRead: isBroadcast ? readBroadcastIds.has(record.id) : record.isRead,
    screen,
    tab: record.tab ?? tab,
    orderId: record.orderId,
    itemId: record.itemId || undefined,
    renterName: record.senderName,
    durationDays: record.durationDays,
    totalPrice: record.totalPrice,
    type: resolveNotificationType(record.type),
  };
}

function mergeNotifications(
  ...lists: RentalNotificationItem[][]
): RentalNotificationItem[] {
  const seenIds = new Set<string>();
  const seenDedupeKeys = new Set<string>();
  const combined: RentalNotificationItem[] = [];

  for (const list of lists) {
    for (const item of list) {
      if (seenIds.has(item.id)) continue;
      const minuteKey = item.createdAt.slice(0, 16);
      const dedupeKey = `${item.type ?? ""}|${item.title}|${item.body ?? ""}|${item.itemId ?? ""}|${minuteKey}`;
      if (seenDedupeKeys.has(dedupeKey)) continue;
      seenDedupeKeys.add(dedupeKey);
      seenIds.add(item.id);
      combined.push(item);
    }
  }

  return combined
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )
    .slice(0, 45);
}

export function NotificationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, isAdmin } = useAuth();
  const storageKey = getUserStorageKey(user?.id);
  const readBroadcastKey = getReadBroadcastKey(user?.id);
  const normalizedEmail = user?.email?.trim().toLowerCase() ?? "";
  const [notifications, setNotifications] = useState<RentalNotificationItem[]>(
    []
  );

  const hasHydratedRef = useRef(false);
  const poppedIdsRef = useRef<Set<string>>(new Set());
  const accountEpochRef = useRef(0);

  const triggerPopupIfNew = useCallback(
    (merged: RentalNotificationItem[]) => {
      if (!hasHydratedRef.current) {
        merged.forEach((n) => poppedIdsRef.current.add(n.id));
        hasHydratedRef.current = true;
        return;
      }

      const newlyArrivedUnread = merged.filter(
        (n) => !n.isRead && !poppedIdsRef.current.has(n.id)
      );

      newlyArrivedUnread.slice(0, 2).forEach((n) => {
        poppedIdsRef.current.add(n.id);
        void showInstantLocalNotification({
          title: n.title,
          body: n.body || `${n.status}: ${n.itemName}`,
          data: {
            screen: n.screen || (isAdmin ? "/(tabs)/admin" : "/(tabs)/sewa-saya"),
            ...(n.itemId ? { id: n.itemId, itemId: n.itemId } : {}),
            ...(n.itemName ? { itemName: n.itemName } : {}),
            ...(n.tab ? { tab: n.tab } : {}),
            ...(n.orderId ? { orderId: n.orderId } : {}),
            type: n.type ?? "rental_success",
          },
        });
      });

      merged.forEach((n) => poppedIdsRef.current.add(n.id));
    },
    [isAdmin]
  );

  const refreshNotifications = useCallback(async () => {
    const requestEpoch = accountEpochRef.current;
    if (!normalizedEmail) {
      setNotifications([]);
      return;
    }

    const [localOwn, readBroadcastArr, localInbox, localBroadcastInbox] =
      await Promise.all([
        loadPersistentJson<RentalNotificationItem[]>(storageKey, []),
        loadPersistentJson<string[]>(readBroadcastKey, []),
        loadPersistentJson<OwnerInboxNotificationRecord[]>(
          getOwnerInboxStorageKey(normalizedEmail),
          []
        ),
        !isAdmin
          ? loadPersistentJson<OwnerInboxNotificationRecord[]>(
              getOwnerInboxStorageKey("all"),
              []
            )
          : Promise.resolve<OwnerInboxNotificationRecord[]>([]),
      ]);

    if (requestEpoch !== accountEpochRef.current) return;

    const readBroadcastIds = new Set(
      Array.isArray(readBroadcastArr) ? readBroadcastArr : []
    );

    let cloudNotifications: RentalNotificationItem[] = [];
    const targetRecipients = isAdmin
      ? [normalizedEmail, "admin@sewakuy.id"]
      : [normalizedEmail, "all"];
    const uniqueRecipients = Array.from(new Set(targetRecipients));

    try {
      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .in("recipient_email", uniqueRecipients)
        .order("created_at", { ascending: false })
        .limit(35);

      if (!error && Array.isArray(data)) {
        cloudNotifications = (data as SupabaseNotificationRow[]).map((row) =>
          mapSupabaseNotification(row, readBroadcastIds)
        );
      }
    } catch (err) {
      console.warn("Fetch tabel notifications dilewati:", err);
    }

    if (requestEpoch !== accountEpochRef.current) return;

    const mappedInbox = Array.isArray(localInbox)
      ? localInbox.map((rec) => mapOwnerInboxRecord(rec, readBroadcastIds))
      : [];
    const mappedBroadcast = Array.isArray(localBroadcastInbox)
      ? localBroadcastInbox.map((rec) =>
          mapOwnerInboxRecord(rec, readBroadcastIds)
        )
      : [];
    const safeLocalOwn = Array.isArray(localOwn) ? localOwn : [];

    const merged = mergeNotifications(
      cloudNotifications,
      mappedInbox,
      mappedBroadcast,
      safeLocalOwn
    );
    setNotifications(merged);
    triggerPopupIfNew(merged);
  }, [
    isAdmin,
    normalizedEmail,
    readBroadcastKey,
    storageKey,
    triggerPopupIfNew,
  ]);

  useEffect(() => {
    accountEpochRef.current += 1;
    hasHydratedRef.current = false;
    poppedIdsRef.current = new Set();
    let active = true;

    void Promise.resolve()
      .then(() => {
        if (!normalizedEmail) {
          setNotifications([]);
          return;
        }
        return refreshNotifications();
      })
      .catch(() => {
        if (active) setNotifications([]);
      });

    if (!normalizedEmail) {
      return () => {
        active = false;
      };
    }

    const appStateSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active" && active) {
        void refreshNotifications();
      }
    });

    const channel = supabase
      .channel(`notif-${normalizedEmail}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
        },
        (payload) => {
          const recEmail =
            typeof payload.new?.recipient_email === "string"
              ? payload.new.recipient_email.trim().toLowerCase()
              : "";
          const isForMe =
            recEmail === normalizedEmail ||
            (isAdmin && recEmail === "admin@sewakuy.id") ||
            (!isAdmin && recEmail === "all");
          if (isForMe) {
            void refreshNotifications();
          }
        }
      )
      .subscribe();

    // Fallback sinkronisasi ringan tiap 12 detik agar notifikasi lintas HP tetap masuk walau Realtime belum aktif
    const pollTimer = setInterval(() => {
      if (active) {
        void refreshNotifications();
      }
    }, 12000);

    return () => {
      active = false;
      clearInterval(pollTimer);
      appStateSub.remove();
      void supabase.removeChannel(channel);
    };
  }, [isAdmin, normalizedEmail, refreshNotifications]);

  const addRentalNotification = useCallback(
    (input: AddRentalNotificationInput) => {
      const id = `notif-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      poppedIdsRef.current.add(id);

      const newNotification: RentalNotificationItem = {
        id,
        title: input.title ?? "Sewa Berhasil Dikonfirmasi! ✅",
        body: input.body,
        status: input.status ?? "Berhasil Disewa",
        itemName: input.itemName,
        categoryName: input.categoryName,
        rentalDate: input.rentalDate,
        createdAt: new Date().toISOString(),
        isRead: false,
        screen: input.screen,
        tab: input.tab,
        orderId: input.orderId,
        itemId: input.itemId,
        renterName: input.renterName,
        durationDays: input.durationDays,
        totalPrice: input.totalPrice,
        type: input.type ?? "rental_success",
      };

      setNotifications((prev) => {
        const updated = [newNotification, ...prev].slice(0, 45);
        const ownOnly = updated.filter((n) => n.type === "rental_success");
        void savePersistentJson(storageKey, ownOnly);
        return updated;
      });
    },
    [storageKey]
  );

  const markNotificationAsRead = useCallback(
    (notifId: string) => {
      setNotifications((prev) => {
        const updated = prev.map((item) =>
          item.id === notifId ? { ...item, isRead: true } : item
        );
        const ownOnly = updated.filter((n) => n.type === "rental_success");
        void savePersistentJson(storageKey, ownOnly);
        return updated;
      });

      void loadPersistentJson<string[]>(readBroadcastKey, []).then((ids) => {
        const next = Array.from(
          new Set([...(Array.isArray(ids) ? ids : []), notifId])
        ).slice(-60);
        void savePersistentJson(readBroadcastKey, next);
      });

      if (normalizedEmail) {
        void supabase
          .from("notifications")
          .update({ is_read: true })
          .eq("id", notifId)
          .eq("recipient_email", normalizedEmail)
          .then(() => undefined, () => undefined);
      }
    },
    [normalizedEmail, readBroadcastKey, storageKey]
  );

  const markAllAsRead = useCallback(() => {
    const allIds = notifications.map((n) => n.id);

    setNotifications((prev) => {
      if (prev.every((item) => item.isRead)) return prev;
      const updated = prev.map((item) =>
        item.isRead ? item : { ...item, isRead: true }
      );
      const ownOnly = updated.filter((n) => n.type === "rental_success");
      void savePersistentJson(storageKey, ownOnly);
      return updated;
    });

    if (allIds.length > 0) {
      void loadPersistentJson<string[]>(readBroadcastKey, []).then((ids) => {
        const next = Array.from(
          new Set([...(Array.isArray(ids) ? ids : []), ...allIds])
        ).slice(-80);
        void savePersistentJson(readBroadcastKey, next);
      });
    }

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

      const targetRecipients = isAdmin
        ? Array.from(new Set([normalizedEmail, "admin@sewakuy.id"]))
        : [normalizedEmail];

      void (async () => {
        try {
          await supabase
            .from("notifications")
            .update({ is_read: true })
            .in("recipient_email", targetRecipients)
            .eq("is_read", false);
        } catch {
          // Abaikan jika tabel notifications belum tersedia
        }
      })();
    }
  }, [isAdmin, normalizedEmail, notifications, readBroadcastKey, storageKey]);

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
      markNotificationAsRead,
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
      markNotificationAsRead,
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
