import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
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
import QrisPaymentModal from "../../components/QrisPaymentModal";
import { formatRupiah } from "../../constants/data";
import { useAuth } from "../../context/AuthContext";
import {
  buildPrivateChatKey,
  usePlatform,
} from "../../context/PlatformContext";
import { useRentals, type RentalOrder } from "../../context/RentalContext";
import { uploadMediaToCloudStrict } from "../../lib/mediaUpload";
import {
  cancelScheduledRentalReminder,
  clearAllScheduledReminders,
  requestNotificationPermissionDetailed,
  scheduleRentalReturnReminder,
} from "../../lib/notifications";
import {
  assessOrderLateness,
  formatDateTimeWithTimezone,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from "../../lib/rentalDomain";
import { colors, styles } from "../../theme/styles";

export default function SewaSaya() {
  const router = useRouter();
  const { user } = useAuth();
  const {
    orders,
    isLoading,
    refreshOrders,
    verifyOrderPayment,
    resubmitKtpOnOrder,
    renterConfirmReceipt,
    cancelOrder,
  } = useRentals();
  const { getOrderExtra, verifications, submitKtpVerification } = usePlatform();
  const [reminderIdsByOrder, setReminderIdsByOrder] = useState<
    Record<string, string>
  >({});
  const [qrisOrder, setQrisOrder] = useState<RentalOrder | null>(null);
  const [isPayingQris, setIsPayingQris] = useState(false);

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

    const targetDueIso = order.dueAt ?? order.scheduledEndAt;
    if (!targetDueIso) {
      showFeedback(
        "Belum Terjadwal",
        "Batas waktu pengembalian dihitung setelah serah terima barang dimulai."
      );
      return;
    }

    const notificationId = await scheduleRentalReturnReminder({
      orderId: order.id,
      itemName: order.name,
      durationDays: order.durationDays,
      dueAtIso: targetDueIso,
    });

    if (!notificationId) {
      showFeedback(
        "Gagal Menjadwalkan",
        "Pengingat otomatis dijadwalkan untuk pengembalian yang jatuh tempo di masa mendatang."
      );
      return;
    }

    setReminderIdsByOrder((prev) => ({
      ...prev,
      [order.id]: notificationId,
    }));

    showFeedback(
      "Pengingat Dijadwalkan",
      `Pengingat pengembalian ${order.name} telah diatur sesuai batas waktu (${formatDateTimeWithTimezone(targetDueIso)}).`
    );
  };

  const handleResubmitKtp = async (order: RentalOrder) => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (perm.status !== "granted") {
        showFeedback("Izin Ditolak", "Aktifkan izin galeri untuk memilih foto KTP baru.");
        return;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.55,
        base64: true,
      });
      if (picked.canceled || picked.assets.length === 0) return;

      const uploaded = await uploadMediaToCloudStrict(picked.assets[0].uri, "ktp", {
        base64: picked.assets[0].base64 ?? null,
        ownerUserId: user?.id,
      });
      if (!uploaded.ok) {
        showFeedback("Unggah Gagal", uploaded.error);
        return;
      }

      const res = await resubmitKtpOnOrder(order.id);
      if (!res.ok) {
        showFeedback("Pengajuan Ulang Ditolak", res.error);
        return;
      }

      const existingAttempts = verifications.filter(
        (v) => v.orderId === order.id
      ).length;
      const nextAttempt = existingAttempts + 1;

      submitKtpVerification({
        orderId: order.id,
        itemName: order.name,
        selfieKtpUri: uploaded.uri,
        attemptNumber: nextAttempt,
      });
      showFeedback(
        "KTP Diajukan Ulang",
        `Pengajuan verifikasi ke-${nextAttempt} dikirim ke Admin.`
      );
    } catch {
      showFeedback("Gagal", "Tidak dapat memproses foto KTP baru.");
    }
  };

  const handleConfirmQrisOrderPay = async () => {
    if (!qrisOrder || isPayingQris) return;
    setIsPayingQris(true);
    try {
      const refCode = qrisOrder.paymentReference ?? "";
      const res = await verifyOrderPayment(qrisOrder.id, refCode);
      setQrisOrder(null);
      if (res.ok) {
        showFeedback(
          "Pembayaran Terverifikasi",
          `Pesanan ${qrisOrder.name} siap untuk pengambilan sesuai jadwal.`
        );
      } else {
        showFeedback("Pembayaran Gagal", res.error);
      }
    } finally {
      setIsPayingQris(false);
    }
  };

  const handleCancelOrderAction = (order: RentalOrder) => {
    const runCancel = async () => {
      const res = await cancelOrder(order.id, "Dibatalkan oleh penyewa");
      if (res.ok) {
        showFeedback(
          "Pesanan Dibatalkan",
          res.order?.paymentStatus === "refund_pending"
            ? "Pesanan dibatalkan. Pengajuan refund pembayaran sedang diproses."
            : "Pesanan berhasil dibatalkan."
        );
      } else {
        showFeedback("Tidak Dapat Dibatalkan", res.error);
      }
    };
    if (Platform.OS === "web") {
      if (window.confirm(`Batalkan pesanan "${order.name}"?`)) {
        void runCancel();
      }
      return;
    }
    Alert.alert("Batalkan Pesanan", `Batalkan pesanan "${order.name}"?`, [
      { text: "Tidak", style: "cancel" },
      { text: "Ya, Batalkan", style: "destructive", onPress: () => void runCancel() },
    ]);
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
          const orderExtra = getOrderExtra(order.id);
          const isCompleted = order.orderStatus === "completed";
          const isCancelledOrRejected =
            order.orderStatus === "cancelled" ||
            order.orderStatus === "rejected" ||
            order.orderStatus === "expired";
          const lateness = assessOrderLateness({
            dueAtIso: order.dueAt ?? order.scheduledEndAt,
            orderStatus: order.orderStatus,
            referenceAtIso: order.returnRequestedAt ?? order.inspectedAt,
            pricePerDay: order.pricePerDay,
          });
          const statusColor = isCompleted
            ? "#15803d"
            : isCancelledOrRejected
              ? "#b91c1c"
              : order.orderStatus === "disputed"
                ? "#9333ea"
                : colors.primary;
          const statusBg = isCompleted
            ? "#dcfce7"
            : isCancelledOrRejected
              ? "#fee2e2"
              : order.orderStatus === "disputed"
                ? "#f3e8ff"
                : "#fef3c7";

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
                      color: statusColor,
                      backgroundColor: statusBg,
                      paddingHorizontal: 7,
                      paddingVertical: 2,
                      borderRadius: 8,
                    }}
                  >
                    {ORDER_STATUS_LABELS[order.orderStatus]}
                  </Text>
                </View>
                <Text style={styles.nearName} numberOfLines={2}>
                  {order.name}
                </Text>
                <Text style={styles.nearSub}>
                  {formatRupiah(order.pricePerDay)} /hari × {order.durationDays} hari •{" "}
                  {PAYMENT_STATUS_LABELS[order.paymentStatus]}
                </Text>
                {order.dueAt || order.scheduledStartAt ? (
                  <Text style={styles.nearSub}>
                    {order.dueAt
                      ? `Batas Kembali: ${formatDateTimeWithTimezone(order.dueAt)}`
                      : `Jadwal Mulai: ${formatDateTimeWithTimezone(order.scheduledStartAt)}`}
                  </Text>
                ) : null}
                {lateness.isLate ? (
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "700",
                      color: "#b91c1c",
                      marginTop: 2,
                    }}
                  >
                    {lateness.lateLabel}
                    {lateness.policyNote ? ` • ${lateness.policyNote}` : ""}
                  </Text>
                ) : null}
                <View style={styles.rentalOrderTotal}>
                  <Text style={styles.cardMetaText}>Total sewa</Text>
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
                  {order.orderStatus === "ktp_rejected" ? (
                    <Pressable
                      onPress={() => void handleResubmitKtp(order)}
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
                      <Ionicons name="id-card-outline" size={14} color="#b91c1c" />
                      <Text style={{ fontSize: 12, fontWeight: "700", color: "#b91c1c" }}>
                        Ajukan Ulang KTP
                      </Text>
                    </Pressable>
                  ) : null}

                  {order.orderStatus === "awaiting_payment" ? (
                    <Pressable
                      onPress={() => setQrisOrder(order)}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        backgroundColor: "#15803d",
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 10,
                      }}
                    >
                      <Ionicons name="qr-code-outline" size={14} color="#ffffff" />
                      <Text style={{ fontSize: 12, fontWeight: "700", color: "#ffffff" }}>
                        Bayar QRIS
                      </Text>
                    </Pressable>
                  ) : null}

                  {order.orderStatus === "ready_for_pickup" ? (
                    <Pressable
                      onPress={() => {
                        void renterConfirmReceipt(order.id).then((res) => {
                          if (res.ok) {
                            showFeedback(
                              "Sewa Dimulai",
                              `Masa sewa aktif. Batas pengembalian: ${formatDateTimeWithTimezone(res.order?.dueAt ?? order.dueAt)}.`
                            );
                          } else {
                            showFeedback("Menunggu Serah Terima", res.error);
                          }
                        });
                      }}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        backgroundColor: colors.primary,
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 10,
                      }}
                    >
                      <Ionicons name="checkmark-done-outline" size={14} color="#ffffff" />
                      <Text style={{ fontSize: 12, fontWeight: "700", color: "#ffffff" }}>
                        Konfirmasi Terima
                      </Text>
                    </Pressable>
                  ) : null}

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

                  {(order.orderStatus === "pending_verification" ||
                    order.orderStatus === "pending_owner" ||
                    order.orderStatus === "awaiting_payment") ? (
                    <Pressable
                      onPress={() => handleCancelOrderAction(order)}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        backgroundColor: "#f1f5f9",
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 10,
                      }}
                    >
                      <Ionicons name="close-circle-outline" size={14} color={colors.muted} />
                      <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted }}>
                        Batalkan
                      </Text>
                    </Pressable>
                  ) : null}

                  {order.orderStatus === "active" ? (
                    hasReminder ? (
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
                    )
                  ) : null}
                </View>
              </View>
            </View>
          );
        }}
      />

      <QrisPaymentModal
        visible={qrisOrder !== null}
        itemName={qrisOrder?.name ?? ""}
        totalPrice={qrisOrder?.totalPrice ?? 0}
        referenceCode={qrisOrder?.paymentReference ?? ""}
        paymentExpiresAt={qrisOrder?.paymentExpiresAt}
        paymentStatus={qrisOrder?.paymentStatus}
        isSubmitting={isPayingQris}
        onDismiss={() => setQrisOrder(null)}
        onCancel={() => setQrisOrder(null)}
        onConfirmPaid={() => void handleConfirmQrisOrderPay()}
      />
    </SafeAreaView>
  );
}
