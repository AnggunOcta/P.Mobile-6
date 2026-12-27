import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  Alert,
  FlatList,
  Image,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../../context/AuthContext";
import {
  buildPrivateChatKey,
  usePlatform,
} from "../../context/PlatformContext";
import { useRentals, type RentalOrder } from "../../context/RentalContext";
import { formatRupiah } from "../../constants/data";
import {
  cancelScheduledRentalReminder,
  clearAllScheduledReminders,
  requestNotificationPermissionDetailed,
  scheduleRentalReturnReminder,
} from "../../lib/notifications";
import { colors, styles } from "../../theme/styles";

const REMINDER_DELAY_SECONDS = 10;

export default function SewaSaya() {
  const router = useRouter();
  const { user } = useAuth();
  const { orders, isLoading, refreshOrders } = useRentals();
  const { getOrderExtra } = usePlatform();
  const [reminderIdsByOrder, setReminderIdsByOrder] = useState<
    Record<string, string>
  >({});

  const activeReminderCount = Object.keys(reminderIdsByOrder).length;

  const showFeedback = (title: string, message: string) => {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && typeof window.alert === "function") {
        window.alert(`${title}\n${message}`);
      }
    } else {
      Alert.alert(title, message);
    }
  };

  const handleScheduleReminder = async (order: RentalOrder) => {
    if (Platform.OS === "web") {
      showFeedback(
        "Tidak Didukung di Web",
        "Notifikasi terjadwal hanya tersedia pada perangkat Android dan iOS."
      );
      return;
    }

    const permission = await requestNotificationPermissionDetailed();
    if (!permission.granted) {
      if (permission.reason === "error") {
        showFeedback(
          "Gagal Memeriksa Izin Notifikasi",
          permission.errorMessage ??
            "Terjadi kesalahan saat memeriksa izin notifikasi."
        );
        return;
      }

      Alert.alert(
        "Izin Notifikasi Ditolak",
        permission.canAskAgain
          ? "Aktifkan izin notifikasi agar pengingat pengembalian sewa dapat dijadwalkan."
          : "Izin notifikasi sedang nonaktif di pengaturan perangkat. Buka Pengaturan lalu aktifkan Pemberitahuan untuk aplikasi ini.",
        [
          {
            text: "Buka Pengaturan",
            onPress: () => {
              void Linking.openSettings();
            },
          },
          { text: "Tutup", style: "cancel" },
        ]
      );
      return;
    }

    const notificationId = await scheduleRentalReturnReminder({
      orderId: order.id,
      itemName: order.name,
      durationDays: order.durationDays,
      delaySeconds: REMINDER_DELAY_SECONDS,
    });

    if (!notificationId) {
      showFeedback(
        "Gagal Menjadwalkan",
        "Pengingat tidak dapat dijadwalkan saat ini. Coba lagi nanti."
      );
      return;
    }

    setReminderIdsByOrder((prev) => ({
      ...prev,
      [order.id]: notificationId,
    }));

    showFeedback(
      "Pengingat Dijadwalkan",
      `Pengingat untuk ${order.name} akan muncul dalam ${REMINDER_DELAY_SECONDS} detik.`
    );
  };

  const handleCancelReminder = async (order: RentalOrder) => {
    const notificationId = reminderIdsByOrder[order.id];
    if (!notificationId) return;

    const cancelled = await cancelScheduledRentalReminder(notificationId);
    if (!cancelled) {
      showFeedback(
        "Gagal Membatalkan",
        "Pengingat tidak dapat dibatalkan saat ini."
      );
      return;
    }

    setReminderIdsByOrder((prev) => {
      const next = { ...prev };
      delete next[order.id];
      return next;
    });

    showFeedback(
      "Pengingat Dibatalkan",
      `Pengingat terjadwal untuk ${order.name} telah dibatalkan.`
    );
  };

  const handleClearAllReminders = async () => {
    const cleared = await clearAllScheduledReminders();
    if (!cleared) {
      showFeedback(
        "Gagal Menghapus",
        "Seluruh pengingat tidak dapat dihapus saat ini."
      );
      return;
    }

    setReminderIdsByOrder({});
    showFeedback(
      "Semua Pengingat Dihapus",
      "Seluruh notifikasi terjadwal dan notifikasi aktif telah dibersihkan."
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <FlatList
        data={orders}
        keyExtractor={(order) => order.id}
        contentContainerStyle={[styles.rentalListContent, { paddingBottom: 100 }]}
        refreshControl={
          <RefreshControl
            refreshing={isLoading}
            onRefresh={refreshOrders}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
        ListHeaderComponent={
          <View style={styles.rentalListHeader}>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.greeting}>Sewa Saya</Text>
                <Text style={styles.subGreeting}>
                  {orders.length === 1
                    ? "1 pesanan terkonfirmasi"
                    : `${orders.length} pesanan terkonfirmasi`}
                </Text>
              </View>
              {activeReminderCount > 0 ? (
                <Pressable
                  onPress={() => {
                    void handleClearAllReminders();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Hapus semua pengingat terjadwal"
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                    backgroundColor: "#fee2e2",
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    borderRadius: 12,
                  }}
                >
                  <Ionicons name="trash-outline" size={14} color="#b91c1c" />
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "700",
                      color: "#b91c1c",
                    }}
                  >
                    Hapus Semua
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="receipt-outline" size={44} color={colors.muted} />
            <Text style={styles.nearName}>Belum ada penyewaan</Text>
            <Text style={styles.emptyText}>Pesanan yang dikonfirmasi di Supabase akan tampil di sini.</Text>
          </View>
        }
        renderItem={({ item: order }) => {
          const hasReminder = Boolean(reminderIdsByOrder[order.id]);
          const orderExtra = getOrderExtra(order.id, order.name);
          const isCompleted =
            orderExtra?.rentalStatus === "Selesai Dikembalikan";
          return (
            <View style={styles.rentalOrderCard}>
              <Image
                source={{
                  uri: order.imageUrl ?? `https://picsum.photos/seed/${order.imageSeed}/400/300`,
                }}
                style={styles.rentalOrderImage}
              />
              <View style={styles.rentalOrderDetails}>
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Text style={styles.nearCategory}>
                    {order.categoryName.toUpperCase()}
                  </Text>
                  <Text
                    style={{
                      fontSize: 10,
                      fontWeight: "700",
                      color: isCompleted ? "#15803d" : colors.primary,
                      backgroundColor: isCompleted ? "#dcfce7" : "#fef3c7",
                      paddingHorizontal: 7,
                      paddingVertical: 2,
                      borderRadius: 8,
                    }}
                  >
                    {isCompleted ? "Selesai" : "Berjalan"}
                  </Text>
                </View>
                <Text style={styles.nearName} numberOfLines={2}>
                  {order.name}
                </Text>
                <Text style={styles.nearSub}>
                  {formatRupiah(order.pricePerDay)} /hari × {order.durationDays} hari
                </Text>
                <View style={styles.rentalOrderTotal}>
                  <Text style={styles.cardMetaText}>Total estimasi</Text>
                  <Text style={styles.price}>{formatRupiah(order.totalPrice)}</Text>
                </View>
                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    gap: 6,
                    marginTop: 8,
                  }}
                >
                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: "/chat/[itemId]",
                        params: {
                          itemId: buildPrivateChatKey(
                            order.itemId || order.id,
                            user?.email ?? ""
                          ),
                          itemName: order.name,
                          orderKey: orderExtra?.orderKey ?? order.id,
                        },
                      })
                    }
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 5,
                      backgroundColor: "#dcfce7",
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 10,
                    }}
                  >
                    <Ionicons
                      name="chatbubble-ellipses-outline"
                      size={14}
                      color="#15803d"
                    />
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "700",
                        color: "#15803d",
                      }}
                    >
                      Chat
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: "/receipt/[orderId]",
                        params: { orderId: orderExtra?.orderKey ?? order.id },
                      })
                    }
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 5,
                      backgroundColor: "#eef2ff",
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 10,
                    }}
                  >
                    <Ionicons
                      name="receipt-outline"
                      size={14}
                      color={colors.indigo}
                    />
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "700",
                        color: colors.indigo,
                      }}
                    >
                      E-Receipt &amp; Video
                    </Text>
                  </Pressable>

                  {hasReminder ? (
                    <Pressable
                      onPress={() => {
                        void handleCancelReminder(order);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Batalkan pengingat ${order.name}`}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        backgroundColor: "#fee2e2",
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 10,
                      }}
                    >
                      <Ionicons
                        name="notifications-off-outline"
                        size={14}
                        color="#b91c1c"
                      />
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "700",
                          color: "#b91c1c",
                        }}
                      >
                        Batalkan Pengingat
                      </Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={() => {
                        void handleScheduleReminder(order);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Atur pengingat ${order.name}`}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        backgroundColor: "#fef3c7",
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 10,
                      }}
                    >
                      <Ionicons
                        name="alarm-outline"
                        size={14}
                        color={colors.primary}
                      />
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "700",
                          color: colors.primary,
                        }}
                      >
                        Atur Pengingat
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            </View>
          );
        }}
      />
    </SafeAreaView>
  );
}
