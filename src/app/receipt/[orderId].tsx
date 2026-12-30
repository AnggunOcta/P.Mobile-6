import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MediaPreviewModal, {
  type MediaPreviewTarget,
} from "../../components/MediaPreviewModal";
import QrisPaymentModal from "../../components/QrisPaymentModal";
import { formatRupiah } from "../../constants/data";
import { useAuth } from "../../context/AuthContext";
import { usePlatform } from "../../context/PlatformContext";
import { useRentals } from "../../context/RentalContext";
import { uploadMediaToCloudStrict } from "../../lib/mediaUpload";
import {
  assessOrderLateness,
  formatDateTimeWithTimezone,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from "../../lib/rentalDomain";
import { colors } from "../../theme/styles";

const ORDER_REPORT_REASONS = [
  "Barang tidak sesuai / bermasalah",
  "Keterlambatan pengembalian",
  "Kerusakan saat pemakaian",
  "Pemilik / penyewa tidak merespons",
];

function formatDateTime(iso: string): string {
  return formatDateTimeWithTimezone(iso);
}

export default function ReceiptScreen() {
  const router = useRouter();
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { user, isAdmin, isRoleLoading } = useAuth();
  const {
    orders,
    ownerOrders,
    allOrders,
    isLoading,
    refreshOrders,
    verifyOrderPayment,
    ownerAcceptOrder,
    ownerRejectOrder,
    ownerRecordHandover,
    renterConfirmReceipt,
    renterRequestReturn,
    ownerInspectReturn,
    adminResolveDispute,
    attachVideoToOrder,
  } = useRentals();
  const {
    verifications,
    getOrderExtra,
    attachConditionVideo,
    completeOrderReturn,
    submitReport,
  } = usePlatform();

  const matchedOrder = useMemo(
    () =>
      allOrders.find((o) => o.id === orderId) ??
      ownerOrders.find((o) => o.id === orderId) ??
      orders.find((o) => o.id === orderId),
    [allOrders, ownerOrders, orders, orderId]
  );
  const extra = getOrderExtra(orderId ?? "");

  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState(ORDER_REPORT_REASONS[0]);
  const [reportDesc, setReportDesc] = useState("");
  const [disputeNote, setDisputeNote] = useState("");
  const [isUploadingVideo, setIsUploadingVideo] = useState(false);
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);
  const [showQrisModal, setShowQrisModal] = useState(false);
  const [previewMedia, setPreviewMedia] = useState<MediaPreviewTarget>(null);

  const normalizedMe = user?.email?.trim().toLowerCase() ?? "";
  const isRenter = Boolean(
    matchedOrder
      ? (matchedOrder.userId && user?.id === matchedOrder.userId) ||
          (normalizedMe &&
            (matchedOrder.renterEmail ?? "").trim().toLowerCase() === normalizedMe)
      : extra &&
          normalizedMe &&
          extra.renterEmail.trim().toLowerCase() === normalizedMe
  );
  const isOwner = Boolean(
    matchedOrder &&
      ((matchedOrder.ownerId && user?.id === matchedOrder.ownerId) ||
        (normalizedMe &&
          (matchedOrder.ownerEmail ?? "").trim().toLowerCase() === normalizedMe))
  );
  const canViewReceipt = Boolean(
    user && !isRoleLoading && (isAdmin || isRenter || isOwner)
  );

  const showAlert = (title: string, message: string) => {
    if (Platform.OS === "web") {
      window.alert(`${title}\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const effectiveOrderKey = matchedOrder?.id ?? extra?.orderKey ?? orderId ?? "";
  const isCompleted = matchedOrder
    ? matchedOrder.orderStatus === "completed"
    : extra?.rentalStatus === "Selesai Dikembalikan";
  const isEvidenceLocked =
    isCompleted ||
    matchedOrder?.orderStatus === "disputed" ||
    matchedOrder?.orderStatus === "cancelled" ||
    matchedOrder?.orderStatus === "rejected" ||
    matchedOrder?.orderStatus === "expired";

  const beforeVideoUri =
    matchedOrder?.beforeVideoUrl ?? extra?.beforeVideoUri;
  const beforeVideoAt = matchedOrder?.beforeVideoAt ?? extra?.beforeVideoAt;
  const afterVideoUri = matchedOrder?.afterVideoUrl ?? extra?.afterVideoUri;
  const afterVideoAt = matchedOrder?.afterVideoAt ?? extra?.afterVideoAt;

  const handleUploadVideo = async (
    phase: "before" | "after",
    source: "camera" | "gallery"
  ) => {
    if (!effectiveOrderKey || (!matchedOrder && !extra)) return;
    if (isEvidenceLocked) {
      showAlert(
        "Bukti Terkunci",
        "Video bukti kondisi tidak dapat diubah setelah transaksi selesai atau dalam sengketa."
      );
      return;
    }

    try {
      const perm =
        source === "camera"
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (perm.status !== "granted") {
        showAlert(
          "Izin Ditolak",
          `Aktifkan izin ${source === "camera" ? "kamera" : "galeri"} untuk mengunggah video kondisi barang.`
        );
        return;
      }

      const result =
        source === "camera"
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ["videos"],
              videoMaxDuration: 60,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ["videos"],
            });

      if (!result.canceled && result.assets.length > 0) {
        setIsUploadingVideo(true);
        try {
          const asset = result.assets[0];
          const uploadRes = await uploadMediaToCloudStrict(
            asset.uri,
            "videos",
            { mimeType: asset.mimeType }
          );
          if (!uploadRes.ok) {
            showAlert("Unggahan Video Gagal", uploadRes.error);
            return;
          }

          if (matchedOrder) {
            const attachRes = await attachVideoToOrder(
              matchedOrder.id,
              phase,
              uploadRes.uri
            );
            if (!attachRes.ok) {
              showAlert("Gagal Menyimpan Video", attachRes.error);
              return;
            }
          }
          if (extra) {
            attachConditionVideo(extra.orderKey, phase, uploadRes.uri);
          }

          showAlert(
            "Video Terunggah ke Cloud",
            phase === "before"
              ? "Video kondisi awal (Before) berhasil disimpan ke server."
              : "Video kondisi akhir (After) berhasil disimpan ke server. Silakan ajukan pengembalian barang."
          );
        } finally {
          setIsUploadingVideo(false);
        }
      }
    } catch {
      showAlert("Gagal", "Tidak dapat mengambil video kondisi barang.");
    }
  };

  const handleRenterRequestReturn = async () => {
    if (!matchedOrder) return;
    if (!afterVideoUri) {
      showAlert(
        "Video Kondisi Akhir Wajib",
        "Unggah video kondisi akhir (After) yang valid ke cloud terlebih dahulu sebelum mengajukan pengembalian."
      );
      return;
    }
    setIsSubmittingAction(true);
    try {
      const res = await renterRequestReturn(matchedOrder.id, afterVideoUri);
      if (res.ok) {
        showAlert(
          "Pengajuan Pengembalian Terkirim",
          "Pemilik barang telah diberitahu. Tunggu pemilik memeriksa fisik barang untuk menyelesaikan sewa."
        );
      } else {
        showAlert("Gagal Mengajukan Pengembalian", res.error);
      }
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleOwnerApproveReturn = async () => {
    if (!matchedOrder || !isOwner) return;
    setIsSubmittingAction(true);
    try {
      const res = await ownerInspectReturn(matchedOrder.id, "normal");
      if (res.ok) {
        if (extra) {
          completeOrderReturn(extra.orderKey, "owner");
        }
        showAlert(
          "Pengembalian Diterima & Selesai",
          "Barang diterima kembali dan unit otomatis kembali berstatus Aktif."
        );
      } else {
        showAlert("Gagal Menyelesaikan", res.error);
      }
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleOwnerDisputeReturn = async () => {
    if (!matchedOrder || !isOwner) return;
    if (!disputeNote.trim()) {
      showAlert(
        "Catatan Sengketa Wajib",
        "Tuliskan keluhan kerusakan atau kekurangan pengembalian di kolom catatan."
      );
      return;
    }
    setIsSubmittingAction(true);
    try {
      const res = await ownerInspectReturn(
        matchedOrder.id,
        "damaged",
        disputeNote.trim()
      );
      if (res.ok) {
        setDisputeNote("");
        showAlert(
          "Sengketa Dibuka",
          "Laporan sengketa diteruskan ke Admin untuk penyelesaian resmi."
        );
      } else {
        showAlert("Gagal Membuka Sengketa", res.error);
      }
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleSubmitOrderReport = () => {
    const targetName = matchedOrder?.name ?? extra?.itemName ?? "Pesanan";
    const receiptNo =
      matchedOrder?.receiptNumber ?? extra?.receiptNumber ?? effectiveOrderKey;
    submitReport({
      targetType: "order",
      targetId: effectiveOrderKey,
      targetName: `${targetName} (${receiptNo})`,
      reason: reportReason,
      description:
        reportDesc.trim() || `Laporan transaksi untuk struk ${receiptNo}.`,
    });
    setReportDesc("");
    setShowReportModal(false);
    showAlert(
      "Laporan Terkirim",
      "Laporan transaksi telah masuk ke Dashboard Admin untuk ditindaklanjuti."
    );
  };

  if (!matchedOrder && !extra) {
    return (
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
          >
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Bukti Sewa Digital</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.centerBox}>
          <Ionicons name="receipt-outline" size={44} color={colors.muted} />
          <Text style={styles.emptyTitle}>
            {isLoading
              ? "Memuat data transaksi..."
              : "Data transaksi belum tersedia atau tidak ditemukan"}
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => void refreshOrders()}
          >
            <Text style={styles.primaryBtnText}>Muat Ulang Data</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => router.replace("/(tabs)/sewa-saya")}
          >
            <Text style={styles.secondaryBtnText}>Kembali ke Pesanan</Text>
          </TouchableOpacity>
        </View>
        <MediaPreviewModal
          media={previewMedia}
          onClose={() => setPreviewMedia(null)}
        />
      </SafeAreaView>
    );
  }

  if (!canViewReceipt) {
    return (
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
          >
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Bukti Sewa Digital</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.centerBox}>
          <Ionicons name="lock-closed-outline" size={44} color="#b91c1c" />
          <Text style={styles.emptyTitle}>Akses Bukti Sewa Ditolak</Text>
          <Text style={styles.sectionSub}>
            Bukti sewa ini hanya dapat dilihat oleh penyewa, pemilik barang terkait, atau Admin terverifikasi.
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => router.replace("/(tabs)/sewa-saya")}
          >
            <Text style={styles.primaryBtnText}>Kembali ke Pesanan Saya</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const displayReceiptNo =
    matchedOrder?.receiptNumber ?? extra?.receiptNumber ?? effectiveOrderKey;
  const displayStatusText = matchedOrder
    ? ORDER_STATUS_LABELS[matchedOrder.orderStatus]
    : extra?.rentalStatus ?? "Sedang Disewa";
  const displayPaymentText = matchedOrder
    ? PAYMENT_STATUS_LABELS[matchedOrder.paymentStatus]
    : extra?.paymentMethod ?? "Belum Dibayar";
  const displayRentedAt = matchedOrder?.confirmedAt ?? extra?.rentedAt ?? "";
  const displayRenterName =
    matchedOrder?.renterName ?? extra?.renterName ?? "Penyewa";
  const displayItemName =
    matchedOrder?.name ?? extra?.itemName ?? "Barang Sewa";
  const displayCategoryName =
    matchedOrder?.categoryName ?? extra?.categoryName ?? "Sewakuy";
  const displayDuration = matchedOrder?.durationDays ?? extra?.durationDays ?? 1;
  const displayPricePerDay =
    matchedOrder?.pricePerDay ?? extra?.pricePerDay ?? 0;
  const displayTotalPrice = matchedOrder?.totalPrice ?? extra?.totalPrice ?? 0;
  const lateness = assessOrderLateness({
    dueAtIso: matchedOrder?.dueAt ?? matchedOrder?.scheduledEndAt,
    orderStatus: matchedOrder?.orderStatus ?? "active",
    referenceAtIso:
      matchedOrder?.returnRequestedAt ?? matchedOrder?.inspectedAt,
    pricePerDay: displayPricePerDay,
  });
  const latestOrderKtp = matchedOrder
    ? verifications.find((v) => v.orderId === matchedOrder.id)
    : undefined;
  const ktpStatusLabel =
    matchedOrder?.orderStatus === "ktp_rejected" || latestOrderKtp?.status === "rejected"
      ? `Ditolak Admin${latestOrderKtp?.adminNote ? `: ${latestOrderKtp.adminNote}` : ""}`
      : matchedOrder?.orderStatus === "pending_verification" &&
          latestOrderKtp?.status !== "verified"
        ? "Menunggu Verifikasi Admin (KTP Privat)"
        : "Terverifikasi Admin (KTP Privat)";

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Bukti Sewa Digital</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.container}>
        {/* Fitur 5: Bukti Sewa Digital (E-Receipt) */}
        <View style={styles.receiptCard}>
          <View style={styles.receiptHeader}>
            <View style={styles.receiptIcon}>
              <Ionicons name="receipt" size={24} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.receiptBrand}>E-RECEIPT SEWAKUY</Text>
              <Text style={styles.receiptNo}>{displayReceiptNo}</Text>
            </View>
            <View
              style={[
                styles.statusBadge,
                { backgroundColor: isCompleted ? "#dcfce7" : "#fef3c7" },
              ]}
            >
              <Text
                style={[
                  styles.statusBadgeText,
                  { color: isCompleted ? "#15803d" : colors.primary },
                ]}
              >
                {displayStatusText}
              </Text>
            </View>
          </View>

          <View style={styles.divider} />

          <View style={styles.row}>
            <Text style={styles.label}>Tanggal &amp; Jam Pengajuan</Text>
            <Text style={styles.value}>
              {displayRentedAt ? formatDateTime(displayRentedAt) : "-"}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Nama Penyewa</Text>
            <Text style={styles.value}>{displayRenterName}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Barang Disewa</Text>
            <Text style={[styles.value, { flex: 1, textAlign: "right" }]}>
              {displayItemName}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Kategori</Text>
            <Text style={styles.value}>{displayCategoryName}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Durasi &amp; Tarif</Text>
            <Text style={styles.value}>
              {displayDuration} hari × {formatRupiah(displayPricePerDay)}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Status Pembayaran</Text>
            <Text
              style={[
                styles.value,
                {
                  color:
                    matchedOrder?.paymentStatus === "paid"
                      ? "#15803d"
                      : colors.primary,
                },
              ]}
            >
              {displayPaymentText}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Verifikasi KTP</Text>
            <Text style={[styles.value, { flex: 1, textAlign: "right" }]}>
              {ktpStatusLabel}
            </Text>
          </View>
          {matchedOrder?.scheduledStartAt ? (
            <View style={styles.row}>
              <Text style={styles.label}>Jadwal Mulai Sewa</Text>
              <Text style={styles.value}>
                {formatDateTime(matchedOrder.scheduledStartAt)}
              </Text>
            </View>
          ) : null}
          {matchedOrder?.dueAt ? (
            <View style={styles.row}>
              <Text style={styles.label}>Batas Pengembalian</Text>
              <Text style={styles.value}>
                {formatDateTime(matchedOrder.dueAt)}
              </Text>
            </View>
          ) : null}
          {lateness.isLate ? (
            <View style={styles.row}>
              <Text style={[styles.label, { color: "#b91c1c" }]}>
                Catatan Keterlambatan
              </Text>
              <Text
                style={[
                  styles.value,
                  { color: "#b91c1c", flex: 1, textAlign: "right" },
                ]}
              >
                {lateness.lateLabel}
                {lateness.policyNote ? ` • ${lateness.policyNote}` : ""}
              </Text>
            </View>
          ) : null}

          <View style={styles.divider} />

          <View style={styles.row}>
            <Text style={styles.totalLabel}>Total Tagihan Sewa</Text>
            <Text style={styles.totalValue}>
              {formatRupiah(displayTotalPrice)}
            </Text>
          </View>
        </View>

        {/* Fitur 6: Dokumentasi Video Kondisi Barang (Before & After) */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>
            Dokumentasi Video Kondisi Barang
          </Text>
          <Text style={styles.sectionSub}>
            Bukti objektif kondisi barang saat serah terima awal (Before) dan
            saat pengembalian (After).
          </Text>

          {/* Video Before */}
          <View style={styles.videoBlock}>
            <View style={styles.videoTopRow}>
              <Text style={styles.videoTitle}>1. Kondisi Awal (Before)</Text>
              <Text
                style={[
                  styles.videoBadge,
                  { color: beforeVideoUri ? "#15803d" : colors.muted },
                ]}
              >
                {beforeVideoUri ? "✓ Terunggah" : "Opsional Awal"}
              </Text>
            </View>
            {beforeVideoAt ? (
              <Text style={styles.videoTime}>
                Diunggah: {formatDateTime(beforeVideoAt)}
              </Text>
            ) : null}
            {beforeVideoUri ? (
              <TouchableOpacity
                style={styles.openVideoBtn}
                onPress={() =>
                  setPreviewMedia({
                    type: "video",
                    uri: beforeVideoUri,
                    title: "Video Kondisi Awal (Before)",
                  })
                }
              >
                <Ionicons name="play-circle" size={16} color="#ffffff" />
                <Text style={styles.openVideoBtnText}>
                  Buka / Putar Video Kondisi Awal
                </Text>
              </TouchableOpacity>
            ) : null}
            {!isEvidenceLocked ? (
              <View style={styles.btnRow}>
                <TouchableOpacity
                  style={[styles.secondaryBtn, isUploadingVideo && styles.btnDisabled]}
                  onPress={() => void handleUploadVideo("before", "camera")}
                  disabled={isUploadingVideo}
                >
                  <Ionicons name="videocam-outline" size={16} color={colors.primary} />
                  <Text style={styles.secondaryBtnText}>
                    {isUploadingVideo ? "Mengunggah..." : "Rekam Video"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.secondaryBtn, isUploadingVideo && styles.btnDisabled]}
                  onPress={() => void handleUploadVideo("before", "gallery")}
                  disabled={isUploadingVideo}
                >
                  <Ionicons name="folder-open-outline" size={16} color={colors.primary} />
                  <Text style={styles.secondaryBtnText}>Pilih Video</Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>

          {/* Video After (Wajib saat pengembalian) */}
          <View style={styles.videoBlock}>
            <View style={styles.videoTopRow}>
              <Text style={styles.videoTitle}>
                2. Kondisi Akhir (After — Wajib)
              </Text>
              <Text
                style={[
                  styles.videoBadge,
                  { color: afterVideoUri ? "#15803d" : "#b91c1c" },
                ]}
              >
                {afterVideoUri ? "✓ Terunggah" : "Wajib Pengembalian"}
              </Text>
            </View>
            {afterVideoAt ? (
              <Text style={styles.videoTime}>
                Diunggah: {formatDateTime(afterVideoAt)}
              </Text>
            ) : null}
            {afterVideoUri ? (
              <TouchableOpacity
                style={styles.openVideoBtn}
                onPress={() =>
                  setPreviewMedia({
                    type: "video",
                    uri: afterVideoUri,
                    title: "Video Kondisi Akhir (After)",
                  })
                }
              >
                <Ionicons name="play-circle" size={16} color="#ffffff" />
                <Text style={styles.openVideoBtnText}>
                  Buka / Putar Video Kondisi Akhir
                </Text>
              </TouchableOpacity>
            ) : null}
            {!isEvidenceLocked ? (
              <View style={styles.btnRow}>
                <TouchableOpacity
                  style={[styles.secondaryBtn, isUploadingVideo && styles.btnDisabled]}
                  onPress={() => void handleUploadVideo("after", "camera")}
                  disabled={isUploadingVideo}
                >
                  <Ionicons name="videocam-outline" size={16} color={colors.primary} />
                  <Text style={styles.secondaryBtnText}>
                    {isUploadingVideo ? "Mengunggah..." : "Rekam Video"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.secondaryBtn, isUploadingVideo && styles.btnDisabled]}
                  onPress={() => void handleUploadVideo("after", "gallery")}
                  disabled={isUploadingVideo}
                >
                  <Ionicons name="folder-open-outline" size={16} color={colors.primary} />
                  <Text style={styles.secondaryBtnText}>Pilih Video</Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>

          {isCompleted ? (
            <View style={styles.completedBanner}>
              <Ionicons name="checkmark-circle" size={18} color="#15803d" />
              <Text style={styles.completedText}>
                Barang telah dikembalikan &amp; disetujui Pemilik dengan bukti video kondisi akhir.
              </Text>
            </View>
          ) : matchedOrder ? (
            <View style={{ gap: 8 }}>
              {isRenter && matchedOrder.orderStatus === "awaiting_payment" ? (
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => setShowQrisModal(true)}
                >
                  <Ionicons name="qr-code-outline" size={18} color="#ffffff" />
                  <Text style={styles.primaryBtnText}>
                    Bayar Sewa via QRIS Sekarang
                  </Text>
                </TouchableOpacity>
              ) : null}

              {isRenter && matchedOrder.orderStatus === "ready_for_pickup" ? (
                <TouchableOpacity
                  style={styles.primaryBtn}
                  disabled={isSubmittingAction}
                  onPress={() =>
                    void renterConfirmReceipt(matchedOrder.id).then((res) => {
                      if (res.ok) {
                        showAlert(
                          "Barang Diterima",
                          `Masa sewa aktif! Batas kembali: ${formatDateTime(res.order?.dueAt ?? matchedOrder.dueAt ?? "")}`
                        );
                      } else {
                        showAlert("Menunggu Serah Terima", res.error);
                      }
                    })
                  }
                >
                  <Ionicons name="checkmark-done-circle-outline" size={18} color="#ffffff" />
                  <Text style={styles.primaryBtnText}>
                    Konfirmasi Barang Sudah Diterima
                  </Text>
                </TouchableOpacity>
              ) : null}

              {isRenter && matchedOrder.orderStatus === "active" ? (
                <TouchableOpacity
                  style={[
                    styles.primaryBtn,
                    (!afterVideoUri || isSubmittingAction) && styles.btnDisabled,
                  ]}
                  disabled={isSubmittingAction}
                  onPress={() => void handleRenterRequestReturn()}
                >
                  <Ionicons
                    name="return-up-back-outline"
                    size={18}
                    color="#ffffff"
                  />
                  <Text style={styles.primaryBtnText}>
                    Ajukan Pengembalian Barang
                  </Text>
                </TouchableOpacity>
              ) : null}

              {isRenter && matchedOrder.orderStatus === "return_requested" ? (
                <View style={styles.completedBanner}>
                  <Ionicons name="hourglass-outline" size={18} color={colors.primary} />
                  <Text style={styles.completedText}>
                    Pengembalian telah diajukan. Menunggu konfirmasi penerimaan fisik oleh Pemilik.
                  </Text>
                </View>
              ) : null}

              {isOwner && matchedOrder.orderStatus === "pending_owner" ? (
                <View style={styles.btnRow}>
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    disabled={isSubmittingAction}
                    onPress={() =>
                      void ownerAcceptOrder(matchedOrder.id).then((res) => {
                        if (res.ok) {
                          showAlert(
                            "Pesanan Disetujui",
                            "Tagihan QRIS penyewa telah diaktifkan."
                          );
                        } else {
                          showAlert("Gagal", res.error);
                        }
                      })
                    }
                  >
                    <Text style={styles.primaryBtnText}>Setujui Sewa</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.dangerSubmitBtn}
                    disabled={isSubmittingAction}
                    onPress={() =>
                      void ownerRejectOrder(
                        matchedOrder.id,
                        "Jadwal / unit belum tersedia"
                      ).then((res) => {
                        if (!res.ok) showAlert("Gagal", res.error);
                      })
                    }
                  >
                    <Text style={styles.primaryBtnText}>Tolak</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {isOwner && matchedOrder.orderStatus === "ready_for_pickup" ? (
                <TouchableOpacity
                  style={styles.primaryBtn}
                  disabled={isSubmittingAction}
                  onPress={() =>
                    void ownerRecordHandover(matchedOrder.id).then((res) => {
                      if (res.ok) {
                        showAlert(
                          "Serah Terima Dicatat",
                          "Menunggu penyewa menekan konfirmasi penerimaan barang."
                        );
                      } else {
                        showAlert("Gagal", res.error);
                      }
                    })
                  }
                >
                  <Text style={styles.primaryBtnText}>
                    Catat Barang Diserahkan
                  </Text>
                </TouchableOpacity>
              ) : null}

              {isOwner && matchedOrder.orderStatus === "return_requested" ? (
                <View style={{ gap: 8 }}>
                  <TouchableOpacity
                    style={[
                      styles.primaryBtn,
                      isSubmittingAction && styles.btnDisabled,
                    ]}
                    disabled={isSubmittingAction}
                    onPress={() => void handleOwnerApproveReturn()}
                  >
                    <Ionicons
                      name="checkmark-done-circle-outline"
                      size={18}
                      color="#ffffff"
                    />
                    <Text style={styles.primaryBtnText}>
                      Terima &amp; Setujui Pengembalian
                    </Text>
                  </TouchableOpacity>

                  <TextInput
                    style={styles.textArea}
                    placeholder="Catat alasan sengketa/kerusakan (jika bermasalah)..."
                    placeholderTextColor="#9ca3af"
                    value={disputeNote}
                    onChangeText={setDisputeNote}
                  />
                  <TouchableOpacity
                    style={[
                      styles.dangerSubmitBtn,
                      isSubmittingAction && styles.btnDisabled,
                    ]}
                    disabled={isSubmittingAction}
                    onPress={() => void handleOwnerDisputeReturn()}
                  >
                    <Text style={styles.primaryBtnText}>
                      Laporkan Masalah / Buka Sengketa
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {isAdmin && matchedOrder.orderStatus === "disputed" ? (
                <View style={{ gap: 8 }}>
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    disabled={isSubmittingAction}
                    onPress={() =>
                      void adminResolveDispute(
                        matchedOrder.id,
                        "Diselesaikan Admin — pengembalian disetujui dan transaksi ditutup."
                      ).then((res) => {
                        if (!res.ok) showAlert("Gagal", res.error);
                      })
                    }
                  >
                    <Text style={styles.primaryBtnText}>
                      Selesaikan Sengketa (Tutup Selesai)
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* Fitur 7: Pelaporan Transaksi */}
        <TouchableOpacity
          style={styles.reportBtn}
          onPress={() => setShowReportModal(true)}
        >
          <Ionicons name="flag-outline" size={18} color="#b91c1c" />
          <Text style={styles.reportBtnText}>Laporkan Masalah Transaksi</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal
        visible={showReportModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowReportModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.videoTopRow}>
              <Text style={styles.sectionTitle}>Laporkan Transaksi</Text>
              <Pressable onPress={() => setShowReportModal(false)}>
                <Ionicons name="close" size={22} color={colors.text} />
              </Pressable>
            </View>

            <View style={{ gap: 6 }}>
              {ORDER_REPORT_REASONS.map((reason) => {
                const selected = reportReason === reason;
                return (
                  <Pressable
                    key={reason}
                    onPress={() => setReportReason(reason)}
                    style={[
                      styles.reasonRow,
                      selected && styles.reasonRowActive,
                    ]}
                  >
                    <Ionicons
                      name={selected ? "radio-button-on" : "radio-button-off"}
                      size={18}
                      color={selected ? "#b91c1c" : colors.muted}
                    />
                    <Text style={styles.reasonText}>{reason}</Text>
                  </Pressable>
                );
              })}
            </View>

            <TextInput
              style={styles.textArea}
              placeholder="Tuliskan kronologi atau detail komplain..."
              placeholderTextColor="#9ca3af"
              multiline
              value={reportDesc}
              onChangeText={setReportDesc}
            />

            <TouchableOpacity
              style={styles.dangerSubmitBtn}
              onPress={handleSubmitOrderReport}
            >
              <Text style={styles.primaryBtnText}>Kirim Laporan ke Admin</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      <QrisPaymentModal
        visible={showQrisModal && Boolean(matchedOrder)}
        itemName={matchedOrder?.name ?? ""}
        totalPrice={matchedOrder?.totalPrice ?? 0}
        referenceCode={matchedOrder?.paymentReference ?? ""}
        paymentExpiresAt={matchedOrder?.paymentExpiresAt}
        paymentStatus={matchedOrder?.paymentStatus}
        isSubmitting={isSubmittingAction}
        onDismiss={() => setShowQrisModal(false)}
        onCancel={() => setShowQrisModal(false)}
        onConfirmPaid={() => {
          if (!matchedOrder) return;
          setIsSubmittingAction(true);
          void verifyOrderPayment(
            matchedOrder.id,
            matchedOrder.paymentReference ?? ""
          )
            .then((res) => {
              setShowQrisModal(false);
              if (res.ok) {
                showAlert(
                  "Pembayaran Terverifikasi",
                  "Pesanan siap diambil sesuai jadwal."
                );
              } else {
                showAlert("Pembayaran Gagal", res.error);
              }
            })
            .finally(() => setIsSubmittingAction(false));
        }}
      />
      <MediaPreviewModal
        media={previewMedia}
        onClose={() => setPreviewMedia(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
    elevation: 2,
  },
  headerTitle: { fontSize: 18, fontWeight: "700", color: colors.text },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  emptyTitle: { fontSize: 16, fontWeight: "700", color: colors.text },
  container: {
    padding: 20,
    paddingBottom: 40,
    gap: 16,
    maxWidth: 600,
    width: "100%",
    alignSelf: "center",
  },
  receiptCard: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 20,
    gap: 10,
    elevation: 3,
    borderWidth: 1,
    borderColor: "#fde68a",
  },
  receiptHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  receiptIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#fde8c4",
    alignItems: "center",
    justifyContent: "center",
  },
  receiptBrand: {
    fontSize: 11,
    fontWeight: "800",
    color: colors.primary,
    letterSpacing: 0.6,
  },
  receiptNo: { fontSize: 15, fontWeight: "800", color: colors.text },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusBadgeText: { fontSize: 11, fontWeight: "700" },
  divider: { height: 1, backgroundColor: "#f1f5f9", marginVertical: 4 },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  label: { fontSize: 12, color: colors.muted },
  value: { fontSize: 13, fontWeight: "600", color: colors.text },
  totalLabel: { fontSize: 14, fontWeight: "700", color: colors.text },
  totalValue: { fontSize: 18, fontWeight: "800", color: colors.primary },
  ktpBox: { marginTop: 6, gap: 6 },
  ktpLabel: { fontSize: 12, fontWeight: "700", color: "#15803d" },
  ktpThumb: {
    width: "100%",
    height: 120,
    borderRadius: 12,
    backgroundColor: "#e5e7eb",
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 20,
    gap: 12,
    elevation: 2,
  },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: colors.text },
  sectionSub: { fontSize: 12, color: colors.muted, lineHeight: 18 },
  videoBlock: {
    backgroundColor: colors.bg,
    borderRadius: 14,
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  videoTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  videoTitle: { fontSize: 13, fontWeight: "700", color: colors.text },
  videoBadge: { fontSize: 11, fontWeight: "700" },
  videoTime: { fontSize: 11, color: colors.muted },
  openVideoBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.indigo,
    paddingVertical: 9,
    borderRadius: 10,
  },
  openVideoBtnText: { fontSize: 12, fontWeight: "700", color: "#ffffff" },
  btnRow: { flexDirection: "row", gap: 8 },
  secondaryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#fde8c4",
    paddingVertical: 10,
    borderRadius: 10,
  },
  secondaryBtnText: { fontSize: 12, fontWeight: "700", color: colors.primary },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.primary,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  primaryBtnText: { color: "#ffffff", fontSize: 14, fontWeight: "700" },
  btnDisabled: { opacity: 0.5 },
  completedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#dcfce7",
    borderRadius: 12,
    padding: 12,
  },
  completedText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "700",
    color: "#15803d",
  },
  reportBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#fee2e2",
    paddingVertical: 13,
    borderRadius: 14,
  },
  reportBtnText: { fontSize: 14, fontWeight: "700", color: "#b91c1c" },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 20,
    gap: 12,
  },
  reasonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.bg,
  },
  reasonRowActive: { backgroundColor: "#fee2e2" },
  reasonText: { fontSize: 13, color: colors.text, fontWeight: "600" },
  textArea: {
    backgroundColor: colors.bg,
    borderRadius: 12,
    padding: 12,
    minHeight: 72,
    textAlignVertical: "top",
    fontSize: 13,
    color: colors.text,
  },
  dangerSubmitBtn: {
    backgroundColor: "#b91c1c",
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
  },
});
