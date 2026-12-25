import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import type { Href } from "expo-router";
import { Platform } from "react-native";

const ANDROID_RENTAL_CHANNEL_ID = "default";
const DEFAULT_NOTIFICATION_ROUTE: Href = "/(tabs)";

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
  delaySeconds?: number;
};

// Konfigurasikan handler agar banner & suara tetap tampil saat aplikasi di foreground.
if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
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
    const seconds = Math.max(1, Math.round(params.delaySeconds ?? 10));

    return await Notifications.scheduleNotificationAsync({
      content: {
        title: "Pengingat Pengembalian Sewa ⏰",
        body: `Jangan lupa cek jadwal pengembalian ${params.itemName} (durasi sewa ${params.durationDays} hari).`,
        sound: "default",
        data: {
          screen: "/(tabs)/sewa-saya",
          orderId: params.orderId,
          itemName: params.itemName,
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds,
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
    console.log("Sewakuy Device Push Token:", token);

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
    const fallbackId = data.id ?? data.itemId;
    if (typeof fallbackId === "string" || typeof fallbackId === "number") {
      normalized.id = String(fallbackId);
    }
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

  if (normalizedScreen === "/item/[id]" && !routeParams.id) {
    router.push(DEFAULT_NOTIFICATION_ROUTE);
    return DEFAULT_NOTIFICATION_ROUTE;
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
