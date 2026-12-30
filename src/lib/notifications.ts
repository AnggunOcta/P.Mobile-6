import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import type { Href } from "expo-router";
import { Platform } from "react-native";
import { loadPersistentJson, savePersistentJson } from "./storage";
import { supabase } from "./supabase";

const ANDROID_RENTAL_CHANNEL_ID = "default";
const DEFAULT_NOTIFICATION_ROUTE: Href = "/(tabs)";
const PUSH_TOKEN_STORAGE_KEY = "sewakuy_expo_push_token";
const OWNER_INBOX_STORAGE_PREFIX = "sewakuy_owner_inbox_";
const EXPO_PUSH_SEND_URL = "https://exp.host/--/api/v2/push/send";

export type NotificationRouter = {
  push: (href: Href) => void;
};

export type RentalSuccessNotificationParams = {
  itemName: string;
  categoryName: string;
  rentalDate: string;
  status?: string;
  screen?: string;
  itemId?: string;
};

export type RentalReminderNotificationParams = {
  orderId: string;
  itemName: string;
  durationDays: number;
  dueAtIso?: string | null;
  delaySeconds?: number;
};

let activeChatItemId: string | null = null;

export function setActiveChatItemId(itemId: string | null): void {
  activeChatItemId = itemId ? itemId.trim() : null;
}

// Konfigurasikan handler agar banner & suara tetap tampil saat aplikasi di foreground,
// namun disembunyikan jika user sedang membuka ruang chat barang yang sama.
if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const rawData = notification.request.content.data;
      const data = isPlainRecord(rawData) ? rawData : {};
      const incomingChatItemId =
        typeof data.itemId === "string"
          ? data.itemId
          : typeof data.productId === "string"
            ? data.productId
            : null;
      const isSameActiveChat =
        Boolean(activeChatItemId) &&
        (data.type === "chat_message" || data.screen === "/chat/[itemId]") &&
        incomingChatItemId === activeChatItemId;

      return {
        shouldShowBanner: !isSameActiveChat,
        shouldShowList: !isSameActiveChat,
        shouldPlaySound: !isSameActiveChat,
        shouldSetBadge: false,
      };
    },
  });
}

export function formatRentalDate(date: Date = new Date()): string {
  return date.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function buildRentalSuccessNotificationContent(
  params: RentalSuccessNotificationParams,
): { title: string; body: string } {
  const statusText = params.status ?? "Berhasil Disewa";
  return {
    title: "Sewa Berhasil Dikonfirmasi! ✅",
    body: `Status: ${statusText} | Barang: ${params.itemName} (${params.categoryName}) | Tanggal Sewa: ${params.rentalDate}`,
  };
}

export type NotificationPermissionResult = {
  granted: boolean;
  canAskAgain: boolean;
  reason?: "web" | "denied" | "error";
  errorMessage?: string;
};

export async function requestNotificationPermissionDetailed(): Promise<NotificationPermissionResult> {
  if (Platform.OS === "web") {
    return { granted: false, canAskAgain: false, reason: "web" };
  }

  try {
    const existing = await Notifications.getPermissionsAsync();
    let finalPermission = existing;

    const isAlreadyGranted = existing.granted || existing.status === "granted";

    if (!isAlreadyGranted) {
      finalPermission = await Notifications.requestPermissionsAsync();
    }

    const isGranted =
      finalPermission.granted || finalPermission.status === "granted";

    if (!isGranted) {
      return {
        granted: false,
        canAskAgain: finalPermission.canAskAgain ?? true,
        reason: "denied",
      };
    }

    if (Platform.OS === "android") {
      try {
        await Notifications.setNotificationChannelAsync(
          ANDROID_RENTAL_CHANNEL_ID,
          {
            name: "Konfirmasi Sewa",
            // eslint-disable-next-line import/namespace
            importance: Notifications.AndroidImportance.MAX,
            vibrationPattern: [0, 250, 250, 250],
            lightColor: "#1e3a8a",
          },
        );
      } catch (channelError) {
        console.warn(
          "Gagal menyiapkan channel notifikasi Android:",
          channelError,
        );
      }
    }

    return { granted: true, canAskAgain: true };
  } catch (error) {
    console.warn("Gagal meminta izin notifikasi:", error);
    return {
      granted: false,
      canAskAgain: true,
      reason: "error",
      errorMessage: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  const result = await requestNotificationPermissionDetailed();
  return result.granted;
}
//lokal notification
export async function sendRentalSuccessNotification(
  params: RentalSuccessNotificationParams,
): Promise<string | null> {
  if (Platform.OS === "web") {
    return null;
  }

  try {
    const content = buildRentalSuccessNotificationContent(params);

    return await Notifications.scheduleNotificationAsync({
      content: {
        title: content.title,
        body: content.body,
        sound: "default",
        data: {
          screen: params.screen ?? "/(tabs)/sewa-saya",
          itemName: params.itemName,
          categoryName: params.categoryName,
          rentalDate: params.rentalDate,
          status: params.status ?? "Berhasil Disewa",
          ...(params.itemId ? { itemId: params.itemId } : {}),
        },
      },
      trigger: null,
    });
  } catch (error) {
    console.warn("Gagal mengirim notifikasi lokal:", error);
    return null;
  }
}

export async function scheduleRentalReturnReminder(
  params: RentalReminderNotificationParams,
): Promise<string | null> {
  if (Platform.OS === "web") {
    return null;
  }

  try {
    let triggerSeconds = 0;

    if (params.dueAtIso) {
      const dueMs = Date.parse(params.dueAtIso);
      const nowMs = Date.now();
      if (!Number.isFinite(dueMs) || dueMs <= nowMs) {
        return null;
      }
      const oneHourBeforeMs = dueMs - 60 * 60 * 1000;
      const targetMs =
        oneHourBeforeMs > nowMs + 60 * 1000 ? oneHourBeforeMs : dueMs;
      triggerSeconds = Math.max(60, Math.round((targetMs - nowMs) / 1000));
    } else if (
      typeof params.delaySeconds === "number" &&
      Number.isFinite(params.delaySeconds)
    ) {
      triggerSeconds = Math.max(60, Math.round(params.delaySeconds));
    } else {
      return null;
    }

    const dueFormatted = params.dueAtIso
      ? new Date(params.dueAtIso).toLocaleString("id-ID", {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })
      : `${params.durationDays} hari`;

    return await Notifications.scheduleNotificationAsync({
      content: {
        title: "Pengingat Jatuh Tempo Sewa ⏰",
        body: `Batas pengembalian ${params.itemName}: ${dueFormatted} WIB. Segera siapkan video kondisi akhir.`,
        sound: "default",
        data: {
          screen: "/receipt/[orderId]",
          orderId: params.orderId,
          itemName: params.itemName,
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: triggerSeconds,
        repeats: false,
        ...(Platform.OS === "android"
          ? { channelId: ANDROID_RENTAL_CHANNEL_ID }
          : {}),
      },
    });
  } catch (error) {
    console.warn("Gagal menjadwalkan pengingat sewa:", error);
    return null;
  }
}

export async function cancelScheduledRentalReminder(
  notificationId: string,
): Promise<boolean> {
  if (Platform.OS === "web" || !notificationId.trim()) {
    return false;
  }

  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
    return true;
  } catch (error) {
    console.warn("Gagal membatalkan pengingat sewa:", error);
    return false;
  }
}

export async function clearAllScheduledReminders(): Promise<boolean> {
  if (Platform.OS === "web") {
    return false;
  }

  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    await Notifications.dismissAllNotificationsAsync();
    return true;
  } catch (error) {
    console.warn("Gagal menghapus seluruh pengingat:", error);
    return false;
  }
}

export type PushTokenRegistrationResult = {
  token: string | null;
  status:
    | "granted"
    | "unsupported_web"
    | "not_physical_device"
    | "denied"
    | "error";
  message: string;
};

/**
 * Modul 6 (Bagian 3.2 & 3.3):
 * 1. Validasi perangkat fisik (Device.isDevice)
 * 2. Konfigurasi saluran Android & minta izin notifikasi (requestNotificationPermissionDetailed)
 * 3. Ambil ExponentPushToken unik menggunakan projectId dari expo-constants
 */
export async function registerForPushNotificationsAsync(): Promise<PushTokenRegistrationResult> {
  if (Platform.OS === "web") {
    return {
      token: null,
      status: "unsupported_web",
      message:
        "Push Token jarak jauh hanya dapat dibuat pada perangkat fisik Android atau iOS (Expo Go).",
    };
  }

  // Langkah 1: Validasi perangkat keras fisik (emulator tidak dapat menghasilkan token valid)
  if (!Device.isDevice) {
    return {
      token: null,
      status: "not_physical_device",
      message:
        "Gunakan perangkat fisik Android/iOS untuk mendapatkan ExponentPushToken. Emulator tidak mendukung push jarak jauh.",
    };
  }

  // Langkah 2: Konfigurasi channel Android 8.0+ & minta izin notifikasi pengguna
  const permission = await requestNotificationPermissionDetailed();
  if (!permission.granted) {
    return {
      token: null,
      status: "denied",
      message:
        permission.errorMessage ??
        "Izin notifikasi ditolak. Aktifkan izin notifikasi di pengaturan perangkat untuk menerima push jarak jauh.",
    };
  }

  // Langkah 3: Ambil ExponentPushToken unik dari Expo Push Server
  try {
    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ??
      Constants?.easConfig?.projectId;

    const pushTokenData = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined,
    );

    const token = pushTokenData.data;

    return {
      token,
      status: "granted",
      message: "ExponentPushToken berhasil didaftarkan dan siap diuji.",
    };
  } catch (error) {
    console.warn("Gagal mengambil ExponentPushToken:", error);
    return {
      token: null,
      status: "error",
      message:
        error instanceof Error
          ? error.message
          : "Gagal mengambil ExponentPushToken dari layanan Expo.",
    };
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeRouteParams(
  data: Record<string, unknown>,
): Record<string, string> {
  const normalized: Record<string, string> = {};

  if (isPlainRecord(data.params)) {
    for (const [key, value] of Object.entries(data.params)) {
      if (
        typeof value === "string" ||
        typeof value === "number" ||
        typeof value === "boolean"
      ) {
        normalized[key] = String(value);
      }
    }
  }

  if (!normalized.id) {
    const fallbackId = data.id ?? data.itemId ?? data.productId;
    if (typeof fallbackId === "string" || typeof fallbackId === "number") {
      normalized.id = String(fallbackId);
    }
  }
  if (!normalized.itemId) {
    const fallbackItemId = data.itemId ?? data.productId ?? data.id;
    if (
      typeof fallbackItemId === "string" ||
      typeof fallbackItemId === "number"
    ) {
      normalized.itemId = String(fallbackItemId);
    }
  }
  if (!normalized.itemName && typeof data.itemName === "string") {
    normalized.itemName = data.itemName;
  }
  if (!normalized.area && typeof data.area === "string") {
    normalized.area = data.area;
  }
  if (!normalized.role && typeof data.role === "string") {
    normalized.role = data.role;
  }
  if (
    !normalized.days &&
    (typeof data.days === "string" || typeof data.days === "number")
  ) {
    normalized.days = String(data.days);
  }
  if (!normalized.orderId && typeof data.orderId === "string") {
    normalized.orderId = data.orderId;
  }
  if (!normalized.tab && typeof data.tab === "string") {
    normalized.tab = data.tab;
  }

  return normalized;
}

/**
 * Modul 6 (Bagian 4.2):
 * Membaca payload `data` notifikasi (`screen` beserta `params` bila ada)
 * lalu mengarahkan pengguna via `router.push(...)` dengan fallback aman ke "/(tabs)".
 */
export function routeFromNotificationResponse(
  response: Notifications.NotificationResponse | null | undefined,
  router: NotificationRouter,
  options?: { isAdmin?: boolean },
): Href {
  const rawData = response?.notification?.request?.content?.data;
  const data = isPlainRecord(rawData) ? rawData : {};
  const rawScreen = typeof data.screen === "string" ? data.screen.trim() : "";

  if (!rawScreen) {
    router.push(DEFAULT_NOTIFICATION_ROUTE);
    return DEFAULT_NOTIFICATION_ROUTE;
  }

  const normalizedScreen = rawScreen.startsWith("/")
    ? rawScreen
    : `/${rawScreen}`;
  const routeParams = normalizeRouteParams(data);

  // Lindungi rute Admin dari pengguna biasa yang mengetuk notifikasi langsung
  const isAdminTarget =
    normalizedScreen === "/admin-panel" ||
    normalizedScreen === "/(tabs)/admin";
  if (isAdminTarget && !options?.isAdmin) {
    router.push(DEFAULT_NOTIFICATION_ROUTE);
    return DEFAULT_NOTIFICATION_ROUTE;
  }

  if (normalizedScreen === "/item/[id]" && !routeParams.id) {
    router.push(DEFAULT_NOTIFICATION_ROUTE);
    return DEFAULT_NOTIFICATION_ROUTE;
  }
  if (normalizedScreen === "/chat/[itemId]" && !routeParams.itemId) {
    router.push(DEFAULT_NOTIFICATION_ROUTE);
    return DEFAULT_NOTIFICATION_ROUTE;
  }
  if (normalizedScreen === "/receipt/[orderId]" && !routeParams.orderId) {
    router.push("/(tabs)/sewa-saya");
    return "/(tabs)/sewa-saya";
  }

  try {
    if (Object.keys(routeParams).length > 0) {
      const target = {
        pathname: normalizedScreen,
        params: routeParams,
      } as Href;
      router.push(target);
      return target;
    }

    const target = normalizedScreen as Href;
    router.push(target);
    return target;
  } catch (error) {
    console.warn(
      "Gagal mengarahkan rute dari notifikasi, kembali ke beranda:",
      error,
    );
    router.push(DEFAULT_NOTIFICATION_ROUTE);
    return DEFAULT_NOTIFICATION_ROUTE;
  }
}

export const CART_CHANNEL_ID = "cart-pending-alert";
export const CART_NOTIF_ID = "sewakuy-cart-pending-alert";

export async function syncCartConditionNotification(
  itemCount: number,
  totalPriceText: string,
  firstItemName?: string,
): Promise<void> {
  if (Platform.OS === "web") return;

  try {
    if (itemCount <= 0) {
      await Notifications.dismissNotificationAsync(CART_NOTIF_ID).catch(
        () => {},
      );
      return;
    }

    const granted = await requestNotificationPermission();
    if (!granted) return;

    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync(CART_CHANNEL_ID, {
        name: "Pengingat Keranjang Sewa",
        importance: AndroidImportance.HIGH,
      });
    }

    const preview =
      itemCount === 1
        ? (firstItemName ?? "1 barang")
        : `${firstItemName ?? "Barang"} (+${itemCount - 1} lainnya)`;

    await Notifications.scheduleNotificationAsync({
      identifier: CART_NOTIF_ID,
      content: {
        title: "Keranjang Belum Checkout",
        body: `${itemCount} barang (${preview}) - ${totalPriceText}. Ketuk untuk lanjut sewa.`,
        sound: "default",
        data: { screen: "/(tabs)/keranjang" },
      },
      trigger:
        Platform.OS === "android" ? { channelId: CART_CHANNEL_ID } : null,
    });
  } catch (error) {
    console.warn("Gagal sinkronisasi notifikasi keranjang:", error);
  }
}

export const WARNING_CHANNEL_ID = "admin-warning-alert";
export const WARNING_NOTIF_ID = "sewakuy-admin-warning-alert";

export async function syncAdminWarningNotification(params: {
  warningCount: number;
  isBlocked: boolean;
  reason?: string;
}): Promise<void> {
  if (Platform.OS === "web") return;

  try {
    if (!params.isBlocked && params.warningCount <= 0) {
      await Notifications.dismissNotificationAsync(WARNING_NOTIF_ID).catch(
        () => {},
      );
      return;
    }

    const granted = await requestNotificationPermission();
    if (!granted) return;

    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync(WARNING_CHANNEL_ID, {
        name: "Peringatan Admin Sewakuy",
        importance: AndroidImportance.HIGH,
      });
    }

    const title = params.isBlocked
      ? "Akun Anda Diblokir Admin ⛔"
      : `Peringatan Admin (${params.warningCount}x) ⚠️`;
    const body = params.isBlocked
      ? "Akun Anda sedang diblokir sementara. Ketuk untuk melihat detail peringatan."
      : `${params.reason ?? "Anda menerima peringatan dari Admin Sewakuy."} Ketuk untuk melihat detail peringatan.`;

    await Notifications.scheduleNotificationAsync({
      identifier: WARNING_NOTIF_ID,
      content: {
        title,
        body,
        sound: "default",
        data: {
          screen: "/peringatan",
          type: "admin_warning",
        },
      },
      trigger:
        Platform.OS === "android" ? { channelId: WARNING_CHANNEL_ID } : null,
    });
  } catch (error) {
    console.warn("Gagal sinkronisasi notifikasi peringatan:", error);
  }
}

export type SendRemotePushParams = {
  expoPushToken: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
};

export type NotifyOwnerRentalParams = {
  ownerEmail: string;
  ownerPushToken?: string;
  renterName: string;
  renterEmail: string;
  itemId: string;
  itemName: string;
  categoryName: string;
  durationDays: number;
  totalPrice: number;
  rentalDate: string;
};

export type InboxNotificationType =
  | "rental_success"
  | "incoming_order"
  | "chat_message"
  | "admin_warning"
  | "promo_discount"
  | "moderation_update"
  | "ktp_update"
  | "admin_alert";

export type OwnerInboxNotificationRecord = {
  id: string;
  recipientEmail: string;
  senderEmail: string;
  senderName: string;
  itemId: string;
  itemName: string;
  categoryName: string;
  rentalDate: string;
  durationDays?: number;
  totalPrice?: number;
  title: string;
  body: string;
  status: string;
  screen: string;
  tab?: string;
  orderId?: string;
  type: InboxNotificationType;
  isRead: boolean;
  createdAt: string;
};

export type SendPlatformNotificationParams = {
  recipientEmail: string;
  senderEmail?: string;
  senderName?: string;
  title: string;
  body: string;
  status: string;
  type: InboxNotificationType;
  screen: string;
  itemId?: string;
  itemName?: string;
  categoryName?: string;
  tab?: "ktp" | "barang" | "laporan" | "akun";
  orderId?: string;
};

export type NotifyChatRecipientParams = {
  recipientEmail: string;
  recipientPushToken?: string;
  recipientRole?: "renter" | "owner";
  senderId?: string;
  senderEmail: string;
  senderName: string;
  itemId: string;
  itemName: string;
  area?: string;
  text: string;
  hasLocation?: boolean;
  hasPhoto?: boolean;
  hasVideo?: boolean;
};

export function buildChatNotificationBody(params: {
  text: string;
  hasLocation?: boolean;
  hasPhoto?: boolean;
  hasVideo?: boolean;
}): string {
  if (params.hasLocation) return "Mengirim lokasi pengambilan";
  if (params.hasPhoto) return "Mengirim foto";
  if (params.hasVideo) return "Mengirim video kondisi barang";
  const trimmed = params.text.trim();
  if (!trimmed) return "Mengirim pesan baru";
  return trimmed.length > 120 ? `${trimmed.slice(0, 117)}...` : trimmed;
}

export function getOwnerInboxStorageKey(ownerEmail: string): string {
  return `${OWNER_INBOX_STORAGE_PREFIX}${ownerEmail.trim().toLowerCase()}`;
}

/**
 * Menyimpan ExponentPushToken user secara lokal dan menyinkronkan ke Supabase
 * (`user_push_tokens` / `owner_listings`) secara aman tanpa mengganggu fitur lain.
 */
export async function syncUserPushTokenToSupabase(
  email: string | null | undefined,
  userId: string | null | undefined,
  token: string
): Promise<void> {
  const cleanToken = token.trim();
  if (!cleanToken) return;

  const normalizedEmail = email?.trim().toLowerCase() ?? "";
  try {
    await savePersistentJson(PUSH_TOKEN_STORAGE_KEY, {
      email: normalizedEmail,
      token: cleanToken,
    });
  } catch (storageErr) {
    console.warn("Gagal menyimpan token push lokal:", storageErr);
  }

  if (!normalizedEmail) return;

  try {
    await supabase.from("user_push_tokens").upsert(
      {
        email: normalizedEmail,
        user_id: userId ?? null,
        expo_push_token: cleanToken,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "email" }
    );
  } catch (err) {
    console.warn("Sinkronisasi ke user_push_tokens dilewati:", err);
  }

  try {
    await supabase
      .from("owner_listings")
      .update({ owner_push_token: cleanToken })
      .eq("owner_email", email?.trim() ?? normalizedEmail);
  } catch (err) {
    console.warn("Sinkronisasi owner_push_token ke owner_listings dilewati:", err);
  }
}

/**
 * Menyinkronkan ExponentPushToken secara diam-diam apabila izin notifikasi sudah diberikan.
 */
export async function syncExistingPushTokenIfGranted(
  email: string | null | undefined,
  userId: string | null | undefined
): Promise<string | null> {
  if (Platform.OS === "web" || !Device.isDevice || !email) {
    return null;
  }

  try {
    const existing = await Notifications.getPermissionsAsync();
    const isGranted = existing.granted || existing.status === "granted";
    if (!isGranted) return null;

    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ??
      Constants?.easConfig?.projectId;

    const pushTokenData = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );
    const token = pushTokenData.data;
    if (token) {
      await syncUserPushTokenToSupabase(email, userId, token);
      return token;
    }
    return null;
  } catch (err) {
    console.warn("Sinkronisasi otomatis push token dilewati:", err);
    return null;
  }
}

/**
 * Mengambil ExponentPushToken milik pemilik barang dari listing atau tabel `user_push_tokens`.
 */
export async function resolveOwnerPushToken(
  ownerEmail: string,
  listingPushToken?: string
): Promise<string | null> {
  if (listingPushToken && listingPushToken.startsWith("ExponentPushToken[")) {
    return listingPushToken;
  }

  const normalizedOwnerEmail = ownerEmail.trim().toLowerCase();
  if (!normalizedOwnerEmail) return null;

  try {
    const { data, error } = await supabase
      .from("user_push_tokens")
      .select("expo_push_token")
      .eq("email", normalizedOwnerEmail)
      .maybeSingle();

    const tokenFromTable =
      !error && data && typeof data.expo_push_token === "string"
        ? data.expo_push_token
        : null;
    if (tokenFromTable && tokenFromTable.startsWith("ExponentPushToken[")) {
      return tokenFromTable;
    }
  } catch (err) {
    console.warn("Query user_push_tokens dilewati:", err);
  }

  try {
    const { data, error } = await supabase
      .from("owner_listings")
      .select("owner_push_token")
      .eq("owner_email", ownerEmail.trim())
      .not("owner_push_token", "is", null)
      .limit(1)
      .maybeSingle();

    const tokenFromListing =
      !error && data && typeof data.owner_push_token === "string"
        ? data.owner_push_token
        : null;
    if (tokenFromListing && tokenFromListing.startsWith("ExponentPushToken[")) {
      return tokenFromListing;
    }
  } catch (err) {
    console.warn("Query owner_push_token dari owner_listings dilewati:", err);
  }

  try {
    const localSaved = await loadPersistentJson<{
      email?: string;
      token?: string;
    } | null>(PUSH_TOKEN_STORAGE_KEY, null);
    if (
      localSaved?.email?.toLowerCase() === normalizedOwnerEmail &&
      localSaved.token?.startsWith("ExponentPushToken[")
    ) {
      return localSaved.token;
    }
  } catch {
    // Abaikan jika gagal membaca cache lokal
  }

  return null;
}

/**
 * Mengirim Remote Push Notification melalui Expo Push API (`https://exp.host/--/api/v2/push/send`).
 */
export async function sendExpoRemotePushNotification(
  params: SendRemotePushParams
): Promise<boolean> {
  const token = params.expoPushToken.trim();
  if (!token || !token.startsWith("ExponentPushToken[")) {
    return false;
  }

  try {
    const response = await fetch(EXPO_PUSH_SEND_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Accept-encoding": "gzip, deflate",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        to: token,
        sound: "default",
        title: params.title,
        body: params.body,
        data: params.data ?? {},
      }),
    });

    if (!response.ok) {
      console.warn("Expo Push API mengembalikan status:", response.status);
      return false;
    }

    return true;
  } catch (err) {
    console.warn("Gagal mengirim remote push ke Expo Push API:", err);
    return false;
  }
}

/**
 * Menyimpan notifikasi pesanan masuk ke tabel `notifications` Supabase (jika ada),
 * menyimpan fallback inbox lokal pemilik, serta mengirim Remote Push Notification
 * ke ExponentPushToken milik pemilik barang.
 */
export async function notifyOwnerOfIncomingRental(
  params: NotifyOwnerRentalParams
): Promise<void> {
  const title = "Pesanan Sewa Baru!";
  const body = `${params.renterName} ingin menyewa ${params.itemName} selama ${params.durationDays} hari.`;
  const normalizedOwnerEmail = params.ownerEmail.trim().toLowerCase();
  if (!normalizedOwnerEmail) return;

  const nowIso = new Date().toISOString();
  const localRecord: OwnerInboxNotificationRecord = {
    id: `owner-notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    recipientEmail: normalizedOwnerEmail,
    senderEmail: params.renterEmail.trim().toLowerCase(),
    senderName: params.renterName,
    itemId: params.itemId,
    itemName: params.itemName,
    categoryName: params.categoryName,
    rentalDate: params.rentalDate,
    durationDays: params.durationDays,
    totalPrice: params.totalPrice,
    title,
    body,
    status: "Pesanan Masuk",
    screen: "/item/[id]",
    type: "incoming_order",
    isRead: false,
    createdAt: nowIso,
  };

  try {
    const inboxKey = getOwnerInboxStorageKey(normalizedOwnerEmail);
    const existingInbox = await loadPersistentJson<OwnerInboxNotificationRecord[]>(
      inboxKey,
      []
    );
    await savePersistentJson(
      inboxKey,
      [localRecord, ...(Array.isArray(existingInbox) ? existingInbox : [])].slice(
        0,
        30
      )
    );
  } catch (storageErr) {
    console.warn("Gagal menyimpan inbox lokal pemilik:", storageErr);
  }

  try {
    const { error } = await supabase.from("notifications").insert([
      {
        recipient_email: normalizedOwnerEmail,
        sender_email: localRecord.senderEmail,
        sender_name: params.renterName,
        item_id: params.itemId,
        item_name: params.itemName,
        category_name: params.categoryName,
        rental_date: params.rentalDate,
        duration_days: params.durationDays,
        total_price: params.totalPrice,
        title,
        body,
        status: "Pesanan Masuk",
        screen: "/item/[id]",
        type: "incoming_order",
        is_read: false,
      },
    ]);

    if (error) {
      console.warn("Insert ke tabel notifications dilewati:", error.message);
    }
  } catch (err) {
    console.warn("Gagal menyimpan notifikasi pemilik ke Supabase:", err);
  }

  try {
    const ownerToken = await resolveOwnerPushToken(
      params.ownerEmail,
      params.ownerPushToken
    );
    if (!ownerToken) {
      return;
    }

    await sendExpoRemotePushNotification({
      expoPushToken: ownerToken,
      title,
      body,
      data: {
        screen: "/item/[id]",
        productId: params.itemId,
        id: params.itemId,
      },
    });
  } catch (err) {
    console.warn("Gagal mengirim remote push ke pemilik barang:", err);
  }
}

/**
 * Mengirim notifikasi pesan chat masuk ke penerima (pemilik barang / penyewa)
 * melalui tabel `notifications` Supabase, cache inbox lokal, dan Remote Push API Expo.
 * Seluruh proses aman dalam try-catch dan tidak mengirim notifikasi ke pengirim sendiri.
 */
export async function notifyChatRecipient(
  params: NotifyChatRecipientParams
): Promise<void> {
  const normalizedRecipientEmail = params.recipientEmail.trim().toLowerCase();
  const normalizedSenderEmail = params.senderEmail.trim().toLowerCase();
  if (
    !normalizedRecipientEmail ||
    normalizedRecipientEmail === normalizedSenderEmail
  ) {
    return;
  }

  const title = `Pesan Baru dari ${params.senderName}`;
  const body = buildChatNotificationBody({
    text: params.text,
    hasLocation: params.hasLocation,
    hasPhoto: params.hasPhoto,
    hasVideo: params.hasVideo,
  });
  const nowIso = new Date().toISOString();
  const rentalDate = formatRentalDate();

  const localRecord: OwnerInboxNotificationRecord = {
    id: `chat-notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    recipientEmail: normalizedRecipientEmail,
    senderEmail: normalizedSenderEmail,
    senderName: params.senderName,
    itemId: params.itemId,
    itemName: params.itemName,
    categoryName: "Chat",
    rentalDate,
    title,
    body,
    status: "Pesan Baru",
    screen: "/chat/[itemId]",
    type: "chat_message",
    isRead: false,
    createdAt: nowIso,
  };

  try {
    const inboxKey = getOwnerInboxStorageKey(normalizedRecipientEmail);
    const existingInbox = await loadPersistentJson<OwnerInboxNotificationRecord[]>(
      inboxKey,
      []
    );
    await savePersistentJson(
      inboxKey,
      [localRecord, ...(Array.isArray(existingInbox) ? existingInbox : [])].slice(
        0,
        30
      )
    );
  } catch (storageErr) {
    console.warn("Gagal menyimpan notifikasi chat lokal:", storageErr);
  }

  try {
    const { error } = await supabase.from("notifications").insert([
      {
        recipient_email: normalizedRecipientEmail,
        sender_email: normalizedSenderEmail,
        sender_name: params.senderName,
        item_id: params.itemId,
        item_name: params.itemName,
        category_name: "Chat",
        rental_date: rentalDate,
        title,
        body,
        status: "Pesan Baru",
        screen: "/chat/[itemId]",
        type: "chat_message",
        is_read: false,
      },
    ]);

    if (error) {
      console.warn("Insert notifikasi chat ke Supabase dilewati:", error.message);
    }
  } catch (err) {
    console.warn("Gagal menyimpan notifikasi chat ke Supabase:", err);
  }

  try {
    const recipientToken = await resolveOwnerPushToken(
      params.recipientEmail,
      params.recipientPushToken
    );
    if (!recipientToken) {
      return;
    }

    await sendExpoRemotePushNotification({
      expoPushToken: recipientToken,
      title,
      body,
      data: {
        screen: "/chat/[itemId]",
        itemId: params.itemId,
        productId: params.itemId,
        itemName: params.itemName,
        senderId: params.senderId ?? "",
        ...(params.area ? { area: params.area } : {}),
        ...(params.recipientRole ? { role: params.recipientRole } : {}),
        type: "chat_message",
      },
    });
  } catch (err) {
    console.warn("Gagal mengirim remote push chat ke penerima:", err);
  }
}

/**
 * Menampilkan notifikasi lokal instan di perangkat penerima saat ada notifikasi baru masuk
 * (termasuk di Expo Go), lengkap dengan payload `data` agar bisa langsung diklik ke halaman tujuan.
 */
export async function showInstantLocalNotification(params: {
  title: string;
  body: string;
  data?: Record<string, unknown>;
}): Promise<boolean> {
  if (Platform.OS === "web") return false;

  try {
    const granted = await requestNotificationPermission();
    if (!granted) return false;

    await Notifications.scheduleNotificationAsync({
      content: {
        title: params.title,
        body: params.body,
        sound: "default",
        data: params.data ?? { screen: "/(tabs)" },
      },
      trigger:
        Platform.OS === "android"
          ? { channelId: ANDROID_RENTAL_CHANNEL_ID }
          : null,
    });
    return true;
  } catch (err) {
    console.warn("Gagal menampilkan notifikasi lokal instan:", err);
    return false;
  }
}

/**
 * Mengirim notifikasi platform lintas peran (Admin <-> Penyewa <-> Pemilik, atau broadcast `"all"`):
 * menyimpan ke cache lokal penerima, insert ke tabel `notifications` Supabase,
 * serta mengirim Expo Remote Push jika token penerima tersedia.
 */
export async function sendPlatformNotification(
  params: SendPlatformNotificationParams
): Promise<void> {
  const normalizedRecipient = params.recipientEmail.trim().toLowerCase();
  const normalizedSender = (params.senderEmail ?? "system@sewakuy.id")
    .trim()
    .toLowerCase();
  if (!normalizedRecipient) return;

  const nowIso = new Date().toISOString();
  const rentalDate = formatRentalDate();
  const targetScreen = params.tab
    ? `${params.screen}?tab=${params.tab}`
    : params.screen;

  const localRecord: OwnerInboxNotificationRecord = {
    id: `plat-notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    recipientEmail: normalizedRecipient,
    senderEmail: normalizedSender,
    senderName: params.senderName ?? "Admin Sewakuy",
    itemId: params.itemId ?? "",
    itemName: params.itemName ?? "Sewakuy",
    categoryName: params.categoryName ?? "Platform",
    rentalDate,
    title: params.title,
    body: params.body,
    status: params.status,
    screen: targetScreen,
    tab: params.tab,
    orderId: params.orderId,
    type: params.type,
    isRead: false,
    createdAt: nowIso,
  };

  try {
    const inboxKey = getOwnerInboxStorageKey(normalizedRecipient);
    const existingInbox = await loadPersistentJson<
      OwnerInboxNotificationRecord[]
    >(inboxKey, []);
    await savePersistentJson(
      inboxKey,
      [
        localRecord,
        ...(Array.isArray(existingInbox) ? existingInbox : []),
      ].slice(0, 35)
    );
  } catch (storageErr) {
    console.warn("Gagal menyimpan notifikasi lokal:", storageErr);
  }

  try {
    const { error } = await supabase.from("notifications").insert([
      {
        recipient_email: normalizedRecipient,
        sender_email: normalizedSender,
        sender_name: localRecord.senderName,
        item_id: params.itemId ?? null,
        item_name: params.itemName ?? "Sewakuy",
        category_name: params.categoryName ?? "Platform",
        rental_date: rentalDate,
        title: params.title,
        body: params.body,
        status: params.status,
        screen: targetScreen,
        type: params.type,
        is_read: false,
      },
    ]);
    if (error) {
      console.warn("Insert notifikasi platform ke Supabase dilewati:", error.message);
    }
  } catch (err) {
    console.warn("Gagal insert notifikasi platform:", err);
  }

  if (normalizedRecipient !== "all") {
    try {
      const token = await resolveOwnerPushToken(normalizedRecipient);
      if (token) {
        await sendExpoRemotePushNotification({
          expoPushToken: token,
          title: params.title,
          body: params.body,
          data: {
            screen: params.screen,
            ...(params.itemId ? { id: params.itemId, itemId: params.itemId } : {}),
            ...(params.itemName ? { itemName: params.itemName } : {}),
            ...(params.tab ? { tab: params.tab } : {}),
            ...(params.orderId ? { orderId: params.orderId } : {}),
            type: params.type,
          },
        });
      }
    } catch (err) {
      console.warn("Gagal kirim remote push platform:", err);
    }
  }
}

export async function notifyRenterOfOrderDecision(params: {
  renterEmail: string;
  senderEmail?: string;
  senderName?: string;
  orderId: string;
  itemId: string;
  itemName: string;
  title: string;
  body: string;
  status: string;
  screen?: string;
}): Promise<void> {
  await sendPlatformNotification({
    recipientEmail: params.renterEmail,
    senderEmail: params.senderEmail,
    senderName: params.senderName ?? "Sewakuy",
    title: params.title,
    body: params.body,
    status: params.status,
    type: "ktp_update",
    screen: params.screen ?? "/receipt/[orderId]",
    orderId: params.orderId,
    itemId: params.itemId,
    itemName: params.itemName,
    categoryName: "Pesanan",
  });
}
