import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

const ANDROID_RENTAL_CHANNEL_ID = "default";

export type RentalSuccessNotificationParams = {
  itemName: string;
  categoryName: string;
  rentalDate: string;
  status?: string;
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

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS === "web") {
    return false;
  }

  try {
    if (Platform.OS === "android") {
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
    }

    const { status: existingStatus } =
      await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== Notifications.PermissionStatus.GRANTED) {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    return finalStatus === Notifications.PermissionStatus.GRANTED;
  } catch (error) {
    console.warn("Gagal meminta izin notifikasi:", error);
    return false;
  }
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
