import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  Alert,
  Image,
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
import { formatRupiah } from "../../constants/data";
import { useAuth } from "../../context/AuthContext";
import {
  generateReceiptNumber,
  usePlatform,
} from "../../context/PlatformContext";
import { useRentals } from "../../context/RentalContext";
import { uploadMediaToCloud } from "../../lib/mediaUpload";
import { colors } from "../../theme/styles";

const ORDER_REPORT_REASONS = [
  "Barang tidak sesuai / bermasalah",
  "Keterlambatan pengembalian",
  "Kerusakan saat pemakaian",
  "Pemilik / penyewa tidak merespons",
];

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ReceiptScreen() {
  const router = useRouter();
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { user } = useAuth();
  const { orders } = useRentals();
  const {
    getOrderExtra,
    saveOrderExtra,
    attachConditionVideo,
    completeOrderReturn,
    submitReport,
  } = usePlatform();

  const matchedOrder = orders.find((o) => o.id === orderId);
  const extra = getOrderExtra(orderId ?? "", matchedOrder?.name);

  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState(ORDER_REPORT_REASONS[0]);
  const [reportDesc, setReportDesc] = useState("");
  const [isUploadingVideo, setIsUploadingVideo] = useState(false);
  const [previewMedia, setPreviewMedia] = useState<MediaPreviewTarget>(null);

  // Buat E-Receipt otomatis jika pesanan lama dari Supabase belum memiliki catatan ekstra
  useEffect(() => {
    if (!orderId || extra || !matchedOrder) return;
    saveOrderExtra({
      orderKey: matchedOrder.id,
      receiptNumber: generateReceiptNumber(),
      itemId: matchedOrder.itemId,
      itemName: matchedOrder.name,
      categoryName: matchedOrder.categoryName,
      renterName:
        user?.user_metadata?.full_name ||
        user?.email?.split("@")[0] ||
        "Pengguna",
      renterEmail: user?.email || "pengguna@sewakuy.id",
      durationDays: matchedOrder.durationDays,
      pricePerDay: matchedOrder.pricePerDay,
      totalPrice: matchedOrder.totalPrice,
      rentedAt: matchedOrder.confirmedAt,
      agreedTerms: true,
      rentalStatus: "Sedang Disewa",
    });
  }, [orderId, extra, matchedOrder, saveOrderExtra, user]);

  const showAlert = (title: string, message: string) => {
    if (Platform.OS === "web") {
      window.alert(`${title}\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const handleUploadVideo = async (
    phase: "before" | "after",
    source: "camera" | "gallery"
  ) => {
    if (!extra) return;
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
          const uploadedUri = await uploadMediaToCloud(asset.uri, "videos", {
            mimeType: asset.mimeType,
          });
          attachConditionVideo(extra.orderKey, phase, uploadedUri);
          showAlert(
            uploadedUri.startsWith("http")
              ? "Video Terunggah ke Cloud"
              : "Video Tersimpan Lokal",
            uploadedUri.startsWith("http")
              ? phase === "before"
                ? "Video kondisi awal (Before) berhasil diunggah dan siap diputar."
                : "Video kondisi akhir (After) berhasil diunggah. Anda kini dapat menyelesaikan pengembalian."
              : "Video tersimpan lokal, namun gagal upload ke cloud. Coba rekam video berdurasi lebih singkat agar bisa diputar langsung."
          );
        } finally {
          setIsUploadingVideo(false);
        }
      }
    } catch {
      showAlert("Gagal", "Tidak dapat mengambil video kondisi barang.");
    }
  };

  const handleCompleteReturn = () => {
    if (!extra) return;
    if (!extra.afterVideoUri) {
      showAlert(
        "Video Kondisi Akhir Wajib",
        "Unggah video kondisi akhir (After) terlebih dahulu sebagai bukti objektif pengembalian barang."
      );
      return;
    }

    const done = completeOrderReturn(extra.orderKey);
    if (done) {
      showAlert(
        "Pengembalian Selesai",
        "Status pesanan diperbarui menjadi Selesai Dikembalikan dengan bukti video kondisi akhir."
      );
    }
  };

  const handleSubmitOrderReport = () => {
    if (!extra) return;
    submitReport({
      targetType: "order",
      targetId: extra.orderKey,
      targetName: `${extra.itemName} (${extra.receiptNumber})`,
      reason: reportReason,
      description:
        reportDesc.trim() ||
        `Laporan transaksi untuk struk ${extra.receiptNumber}.`,
    });
    setReportDesc("");
    setShowReportModal(false);
    showAlert(
      "Laporan Terkirim",
      "Laporan transaksi telah masuk ke Dashboard Admin untuk ditindaklanjuti."
    );
  };

  if (!extra) {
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
          <Text style={styles.emptyTitle}>Bukti sewa tidak ditemukan</Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => router.replace("/(tabs)/sewa-saya")}
          >
            <Text style={styles.primaryBtnText}>Kembali ke Pesanan</Text>
          </TouchableOpacity>
        </View>
        <MediaPreviewModal
        media={previewMedia}
        onClose={() => setPreviewMedia(null)}
      />
    </SafeAreaView>
    );
  }

  const isCompleted = extra.rentalStatus === "Selesai Dikembalikan";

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
              <Text style={styles.receiptNo}>{extra.receiptNumber}</Text>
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
                {extra.rentalStatus}
              </Text>
            </View>
          </View>

          <View style={styles.divider} />

          <View style={styles.row}>
            <Text style={styles.label}>Tanggal &amp; Jam Sewa</Text>
            <Text style={styles.value}>{formatDateTime(extra.rentedAt)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Nama Penyewa</Text>
            <Text style={styles.value}>{extra.renterName}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Barang Disewa</Text>
            <Text style={[styles.value, { flex: 1, textAlign: "right" }]}>
              {extra.itemName}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Kategori</Text>
            <Text style={styles.value}>{extra.categoryName}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Durasi &amp; Tarif</Text>
            <Text style={styles.value}>
              {extra.durationDays} hari × {formatRupiah(extra.pricePerDay)}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Metode Pembayaran</Text>
            <Text style={[styles.value, { color: "#15803d" }]}>
              {extra.paymentMethod ?? "QRIS (Lunas)"}
            </Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.row}>
            <Text style={styles.totalLabel}>Total Pembayaran</Text>
            <Text style={styles.totalValue}>
              {formatRupiah(extra.totalPrice)}
            </Text>
          </View>

          {extra.selfieKtpUri ? (
            <View style={styles.ktpBox}>
              <Text style={styles.ktpLabel}>
                Jaminan Selfie + KTP Terlampir (Ketuk foto untuk buka)
              </Text>
              <TouchableOpacity
                onPress={() =>
                  setPreviewMedia({
                    type: "image",
                    uri: extra.selfieKtpUri!,
                    title: "Jaminan Selfie + KTP",
                  })
                }
                activeOpacity={0.9}
              >
                <Image
                  source={{ uri: extra.selfieKtpUri }}
                  style={styles.ktpThumb}
                />
              </TouchableOpacity>
            </View>
          ) : null}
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
                  { color: extra.beforeVideoUri ? "#15803d" : colors.muted },
                ]}
              >
                {extra.beforeVideoUri ? "✓ Terunggah" : "Opsional Awal"}
              </Text>
            </View>
            {extra.beforeVideoAt ? (
              <Text style={styles.videoTime}>
                Diunggah: {formatDateTime(extra.beforeVideoAt)}
              </Text>
            ) : null}
            {extra.beforeVideoUri ? (
              <TouchableOpacity
                style={styles.openVideoBtn}
                onPress={() =>
                  setPreviewMedia({
                    type: "video",
                    uri: extra.beforeVideoUri!,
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
                  { color: extra.afterVideoUri ? "#15803d" : "#b91c1c" },
                ]}
              >
                {extra.afterVideoUri ? "✓ Terunggah" : "Wajib Pengembalian"}
              </Text>
            </View>
            {extra.afterVideoAt ? (
              <Text style={styles.videoTime}>
                Diunggah: {formatDateTime(extra.afterVideoAt)}
              </Text>
            ) : null}
            {extra.afterVideoUri ? (
              <TouchableOpacity
                style={styles.openVideoBtn}
                onPress={() =>
                  setPreviewMedia({
                    type: "video",
                    uri: extra.afterVideoUri!,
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
          </View>

          {!isCompleted ? (
            <TouchableOpacity
              style={[
                styles.primaryBtn,
                !extra.afterVideoUri && styles.btnDisabled,
              ]}
              onPress={handleCompleteReturn}
            >
              <Ionicons
                name="checkmark-done-circle-outline"
                size={18}
                color="#ffffff"
              />
              <Text style={styles.primaryBtnText}>
                Selesaikan Pengembalian Barang
              </Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.completedBanner}>
              <Ionicons name="checkmark-circle" size={18} color="#15803d" />
              <Text style={styles.completedText}>
                Barang telah dikembalikan dengan bukti video kondisi akhir.
              </Text>
            </View>
          )}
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
