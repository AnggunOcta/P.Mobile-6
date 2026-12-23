import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

const ANDROID_RENTAL_CHANNEL_ID = "default";

export type RentalSuccessNotificationParams = {
  itemName: string;
  categoryName: string;
  rentalDate: string;
  status?: string;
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
  params: RentalSuccessNotificationParams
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

    const isAlreadyGranted =
      existing.granted || existing.status === "granted";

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
            sound: "default",
          }
        );
      } catch (channelError) {
        console.warn("Gagal menyiapkan channel notifikasi Android:", channelError);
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

export async function sendRentalSuccessNotification(
  params: RentalSuccessNotificationParams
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
      },
      trigger: null,
    });
  } catch (error) {
    console.warn("Gagal mengirim notifikasi lokal:", error);
    return null;
  }
}

export async function scheduleRentalReturnReminder(
  params: RentalReminderNotificationParams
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
  notificationId: string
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
