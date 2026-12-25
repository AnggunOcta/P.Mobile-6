import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useState } from "react";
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
} from "../components/MediaPreviewModal";
import { formatRupiah } from "../constants/data";
import { useAuth } from "../context/AuthContext";
import { usePlatform } from "../context/PlatformContext";
import { useRentals } from "../context/RentalContext";
import { openLocationInMaps } from "../lib/location";
import { colors } from "../theme/styles";

type AdminTab = "ktp" | "barang" | "laporan" | "akun";

type AdminInputModalState =
  | { type: "reject_ktp"; id: string; title: string }
  | { type: "note_listing"; id: string; title: string }
  | { type: "warn_user"; id: string; title: string }
  | null;

interface AdminPanelProps {
  isTabView?: boolean;
}

export default function AdminPanelScreen({ isTabView = false }: AdminPanelProps) {
  const router = useRouter();
  const { user, isAdmin } = useAuth();
  const { orders } = useRentals();
  const {
    verifications,
    reviewKtpVerification,
    myListings,
    moderateListing,
    deleteOwnerListing,
    reports,
    updateReportStatus,
    managedUsers,
    warnUserAccount,
    toggleBlockUserAccount,
  } = usePlatform();

  const [activeTab, setActiveTab] = useState<AdminTab>("ktp");
  const [inputModal, setInputModal] = useState<AdminInputModalState>(null);
  const [modalReasonText, setModalReasonText] = useState("");
  const [previewMedia, setPreviewMedia] = useState<MediaPreviewTarget>(null);

  const showNotice = (title: string, message: string) => {
    if (Platform.OS === "web") {
      window.alert(`${title}\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const openInputModal = (state: NonNullable<AdminInputModalState>) => {
    setModalReasonText("");
    setInputModal(state);
  };

  const handleConfirmModalInput = () => {
    if (!inputModal) return;
    const cleaned = modalReasonText.trim();
    if (!cleaned) {
      showNotice("Alasan Wajib", "Tuliskan alasan atau catatan terlebih dahulu.");
      return;
    }

    if (inputModal.type === "reject_ktp") {
      reviewKtpVerification(inputModal.id, "rejected", cleaned);
      showNotice(
        "Pengajuan KTP Ditolak",
        `Penolakan untuk ${inputModal.title} dicatat dengan alasan: "${cleaned}".`
      );
    } else if (inputModal.type === "note_listing") {
      moderateListing(inputModal.id, "rejected", cleaned);
      showNotice(
        "Catatan Moderasi Tersimpan",
        `Catatan untuk ${inputModal.title}: "${cleaned}".`
      );
    } else if (inputModal.type === "warn_user") {
      warnUserAccount(inputModal.id, cleaned);
      showNotice(
        "Peringatan Dikirim",
        `Akun ${inputModal.title} diberi peringatan (+1): "${cleaned}".`
      );
    }

    setInputModal(null);
    setModalReasonText("");
  };

  if (!isAdmin) {
    return (
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <View style={styles.header}>
          {!isTabView ? (
            <TouchableOpacity
              style={styles.backBtn}
              onPress={() => router.back()}
            >
              <Ionicons name="arrow-back" size={22} color={colors.text} />
            </TouchableOpacity>
          ) : (
            <View style={{ width: 40 }} />
          )}
          <Text style={styles.headerTitle}>Admin Dashboard</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.deniedBox}>
          <View style={styles.deniedIcon}>
            <Ionicons name="lock-closed" size={34} color="#b91c1c" />
          </View>
          <Text style={styles.deniedTitle}>Akses Ditolak</Text>
          <Text style={styles.deniedDesc}>
            Halaman ini hanya dapat diakses oleh pengguna dengan peran Admin
            Platform.
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => router.replace("/(tabs)")}
          >
            <Text style={styles.primaryBtnText}>Kembali ke Beranda</Text>
          </TouchableOpacity>
        </View>
        <MediaPreviewModal
        media={previewMedia}
        onClose={() => setPreviewMedia(null)}
      />
    </SafeAreaView>
    );
  }

  const pendingKtpCount = verifications.filter(
    (v) => v.status === "pending"
  ).length;
  const openReportCount = reports.filter((r) => r.status !== "resolved").length;
  const totalRevenue = orders.reduce((sum, order) => sum + order.totalPrice, 0);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        {!isTabView ? (
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
          >
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 40 }} />
        )}
        <Text style={styles.headerTitle}>Admin Dashboard</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.container,
          isTabView && { paddingBottom: 110 },
        ]}
      >
        <View style={styles.adminBanner}>
          <Ionicons name="shield-checkmark" size={24} color="#ffffff" />
          <View style={{ flex: 1 }}>
            <Text style={styles.bannerTitle}>Admin Platform Sewakuy</Text>
            <Text style={styles.bannerSub}>
              {user?.email ?? "admin@sewakuy.id"} • Transaksi:{" "}
              {formatRupiah(totalRevenue)}
            </Text>
          </View>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{pendingKtpCount}</Text>
            <Text style={styles.statLabel}>KTP Pending</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{myListings.length}</Text>
            <Text style={styles.statLabel}>Barang User</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{openReportCount}</Text>
            <Text style={styles.statLabel}>Laporan Aktif</Text>
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabRow}
        >
          {(
            [
              { id: "ktp", label: `Verifikasi KTP (${verifications.length})` },
              { id: "barang", label: `Moderasi Barang (${myListings.length})` },
              {
                id: "laporan",
                label: `Transaksi & Laporan (${reports.length})`,
              },
              { id: "akun", label: `Manajemen Akun (${managedUsers.length})` },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                style={[styles.tabChip, active && styles.tabChipActive]}
                onPress={() => setActiveTab(tab.id)}
              >
                <Text
                  style={[
                    styles.tabChipText,
                    active && styles.tabChipTextActive,
                  ]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* 1. Verifikasi KTP */}
        {activeTab === "ktp" && (
          <View style={styles.sectionList}>
            {verifications.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.emptyText}>
                  Belum ada pengajuan verifikasi selfie + KTP.
                </Text>
              </View>
            ) : (
              verifications.map((ver) => (
                <View key={ver.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{ver.userName}</Text>
                      <Text style={styles.itemSub}>
                        {ver.userEmail} • Sewa: {ver.itemName}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.statusPill,
                        {
                          backgroundColor:
                            ver.status === "verified"
                              ? "#dcfce7"
                              : ver.status === "rejected"
                                ? "#fee2e2"
                                : "#fef3c7",
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusPillText,
                          {
                            color:
                              ver.status === "verified"
                                ? "#15803d"
                                : ver.status === "rejected"
                                  ? "#b91c1c"
                                  : colors.primary,
                          },
                        ]}
                      >
                        {ver.status === "verified"
                          ? "Disetujui"
                          : ver.status === "rejected"
                            ? "Ditolak"
                            : "Menunggu"}
                      </Text>
                    </View>
                  </View>

                  <TouchableOpacity
                    onPress={() =>
                      setPreviewMedia({
                        type: "image",
                        uri: ver.selfieKtpUri,
                        title: `Selfie + KTP: ${ver.userName}`,
                      })
                    }
                    activeOpacity={0.9}
                  >
                    <Image
                      source={{ uri: ver.selfieKtpUri }}
                      style={styles.previewImg}
                    />
                  </TouchableOpacity>

                  {ver.adminNote ? (
                    <Text style={styles.adminActionNote}>
                      Catatan Admin: {ver.adminNote}
                    </Text>
                  ) : null}

                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.approveBtn}
                      onPress={() => {
                        reviewKtpVerification(
                          ver.id,
                          "verified",
                          "Foto diri & jaminan KTP valid."
                        );
                        showNotice(
                          "KTP Disetujui",
                          `Identitas ${ver.userName} berhasil diverifikasi.`
                        );
                      }}
                    >
                      <Text style={styles.approveBtnText}>Setujui</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.rejectBtn}
                      onPress={() =>
                        openInputModal({
                          type: "reject_ktp",
                          id: ver.id,
                          title: ver.userName,
                        })
                      }
                    >
                      <Text style={styles.rejectBtnText}>Tolak</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
          </View>
        )}

        {/* 2. Moderasi Barang */}
        {activeTab === "barang" && (
          <View style={styles.sectionList}>
            {myListings.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.emptyText}>
                  Tidak ada barang yang sedang dimoderasi.
                </Text>
              </View>
            ) : (
              myListings.map((listing) => (
                <View key={listing.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{listing.name}</Text>
                      <Text style={styles.itemSub}>
                        Pemilik: {listing.ownerName} •{" "}
                        {formatRupiah(listing.pricePerDay)}/hari
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.statusPill,
                        {
                          backgroundColor:
                            listing.status === "approved"
                              ? "#dcfce7"
                              : listing.status === "rejected"
                                ? "#fee2e2"
                                : "#fef3c7",
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusPillText,
                          {
                            color:
                              listing.status === "approved"
                                ? "#15803d"
                                : listing.status === "rejected"
                                  ? "#b91c1c"
                                  : colors.primary,
                          },
                        ]}
                      >
                        {listing.status === "approved"
                          ? "Tayang"
                          : listing.status === "rejected"
                            ? "Catatan"
                            : "Menunggu"}
                      </Text>
                    </View>
                  </View>

                  <TouchableOpacity
                    onPress={() =>
                      setPreviewMedia({
                        type: "image",
                        uri: listing.photoUri,
                        title: listing.name,
                      })
                    }
                    activeOpacity={0.9}
                  >
                    <Image
                      source={{ uri: listing.photoUri }}
                      style={styles.previewImg}
                    />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() =>
                      void openLocationInMaps({
                        latitude: listing.latitude,
                        longitude: listing.longitude,
                        address: listing.pickupLocation,
                      })
                    }
                  >
                    <Text style={[styles.itemSub, { color: colors.indigo }]}>
                      📍 Lokasi: {listing.pickupLocation} (Ketuk buka Maps)
                    </Text>
                  </TouchableOpacity>
                  {listing.moderationNote ? (
                    <Text style={styles.adminActionNote}>
                      Catatan Moderasi: {listing.moderationNote}
                    </Text>
                  ) : null}

                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.approveBtn}
                      onPress={() => {
                        moderateListing(
                          listing.id,
                          "approved",
                          "Foto asli, harga & lokasi sesuai."
                        );
                        showNotice(
                          "Barang Ditayangkan",
                          `${listing.name} kini tayang di katalog Beranda.`
                        );
                      }}
                    >
                      <Text style={styles.approveBtnText}>Tayangkan</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.warnBtn}
                      onPress={() =>
                        openInputModal({
                          type: "note_listing",
                          id: listing.id,
                          title: listing.name,
                        })
                      }
                    >
                      <Text style={styles.warnBtnText}>Beri Catatan</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.rejectBtn}
                      onPress={() => {
                        deleteOwnerListing(listing.id);
                        showNotice(
                          "Barang Dihapus",
                          `${listing.name} telah dihapus oleh Admin.`
                        );
                      }}
                    >
                      <Text style={styles.rejectBtnText}>Hapus</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
          </View>
        )}

        {/* 3. Monitoring Transaksi & Laporan */}
        {activeTab === "laporan" && (
          <View style={styles.sectionList}>
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>
                Transaksi Berjalan ({orders.length})
              </Text>
              {orders.length === 0 ? (
                <Text style={styles.emptyText}>Belum ada transaksi.</Text>
              ) : (
                orders.slice(0, 6).map((order) => (
                  <View key={order.id} style={styles.compactRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle} numberOfLines={1}>
                        {order.name}
                      </Text>
                      <Text style={styles.itemSub}>
                        {order.durationDays} hari •{" "}
                        {formatRupiah(order.totalPrice)}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.linkChip}
                      onPress={() =>
                        router.push({
                          pathname: "/receipt/[orderId]",
                          params: { orderId: order.id },
                        })
                      }
                    >
                      <Text style={styles.linkChipText}>Cek Struk</Text>
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </View>

            <Text style={styles.groupHeading}>
              Laporan &amp; Komplain Pengguna ({reports.length})
            </Text>
            {reports.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.emptyText}>Tidak ada laporan masuk.</Text>
              </View>
            ) : (
              reports.map((rep) => (
                <View key={rep.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{rep.targetName}</Text>
                      <Text style={styles.itemSub}>
                        Alasan: {rep.reason} • Pelapor: {rep.reporterEmail}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.statusPill,
                        {
                          backgroundColor:
                            rep.status === "resolved"
                              ? "#dcfce7"
                              : rep.status === "reviewed"
                                ? "#e0e7ff"
                                : "#fee2e2",
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusPillText,
                          {
                            color:
                              rep.status === "resolved"
                                ? "#15803d"
                                : rep.status === "reviewed"
                                  ? colors.indigo
                                  : "#b91c1c",
                          },
                        ]}
                      >
                        {rep.status === "resolved"
                          ? "Selesai"
                          : rep.status === "reviewed"
                            ? "Ditinjau"
                            : "Baru"}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.descText}>{rep.description}</Text>
                  {rep.adminAction ? (
                    <Text style={styles.adminActionNote}>
                      Tindakan Admin: {rep.adminAction}
                    </Text>
                  ) : null}

                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.warnBtn}
                      onPress={() =>
                        updateReportStatus(
                          rep.id,
                          "reviewed",
                          "Laporan sedang ditinjau oleh Admin."
                        )
                      }
                    >
                      <Text style={styles.warnBtnText}>Tinjau</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.approveBtn}
                      onPress={() =>
                        updateReportStatus(
                          rep.id,
                          "resolved",
                          "Laporan telah ditindaklanjuti dan diselesaikan."
                        )
                      }
                    >
                      <Text style={styles.approveBtnText}>
                        Selesaikan Laporan
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
          </View>
        )}

        {/* 4. Manajemen Akun Pengguna */}
        {activeTab === "akun" && (
          <View style={styles.sectionList}>
            {managedUsers.map((acc) => (
              <View key={acc.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{acc.name}</Text>
                    <Text style={styles.itemSub}>
                      {acc.email} • Role: {acc.role.toUpperCase()} • Peringatan:{" "}
                      {acc.warning_count}x
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusPill,
                      {
                        backgroundColor: acc.is_blocked ? "#fee2e2" : "#dcfce7",
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusPillText,
                        { color: acc.is_blocked ? "#b91c1c" : "#15803d" },
                      ]}
                    >
                      {acc.is_blocked ? "Diblokir" : "Aktif"}
                    </Text>
                  </View>
                </View>

                {acc.last_warning_reason ? (
                  <Text style={styles.itemSub}>
                    Alasan peringatan: {acc.last_warning_reason}
                  </Text>
                ) : null}

                {acc.role !== "admin" ? (
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.warnBtn}
                      onPress={() =>
                        openInputModal({
                          type: "warn_user",
                          id: acc.id,
                          title: acc.name,
                        })
                      }
                    >
                      <Text style={styles.warnBtnText}>Beri Peringatan</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={
                        acc.is_blocked ? styles.approveBtn : styles.rejectBtn
                      }
                      onPress={() => {
                        toggleBlockUserAccount(acc.id);
                        showNotice(
                          acc.is_blocked ? "Akun Dipulihkan" : "Akun Diblokir",
                          `Status akun ${acc.name} kini ${acc.is_blocked ? "Aktif" : "Diblokir"}.`
                        );
                      }}
                    >
                      <Text
                        style={
                          acc.is_blocked
                            ? styles.approveBtnText
                            : styles.rejectBtnText
                        }
                      >
                        {acc.is_blocked ? "Pulihkan Akun" : "Blokir Akun"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <Text style={styles.adminTagText}>
                    Akun pengelola platform (dilindungi)
                  </Text>
                )}
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Modal Input Alasan Penolakan KTP / Catatan Moderasi / Peringatan Akun */}
      <Modal
        visible={inputModal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setInputModal(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionTitle}>
                {inputModal?.type === "reject_ktp"
                  ? "Alasan Penolakan KTP"
                  : inputModal?.type === "note_listing"
                    ? "Catatan Moderasi Barang"
                    : "Alasan Peringatan Akun"}
              </Text>
              <Pressable onPress={() => setInputModal(null)}>
                <Ionicons name="close" size={22} color={colors.text} />
              </Pressable>
            </View>
            <Text style={styles.itemSub}>Target: {inputModal?.title}</Text>
            <TextInput
              style={styles.textArea}
              placeholder={
                inputModal?.type === "reject_ktp"
                  ? "Contoh: Foto KTP buram atau wajah tidak terlihat jelas..."
                  : inputModal?.type === "note_listing"
                    ? "Contoh: Lengkapi foto barang dari sudut samping & alamat jelas..."
                    : "Contoh: Terlambat mengembalikan barang atau tidak merespons..."
              }
              placeholderTextColor="#9ca3af"
              multiline
              value={modalReasonText}
              onChangeText={setModalReasonText}
            />
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleConfirmModalInput}
            >
              <Text style={styles.primaryBtnText}>Simpan &amp; Terapkan</Text>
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
  headerTitle: { fontSize: 17, fontWeight: "700", color: colors.text },
  container: {
    padding: 18,
    paddingBottom: 40,
    gap: 14,
    maxWidth: 640,
    width: "100%",
    alignSelf: "center",
  },
  adminBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.indigo,
    borderRadius: 18,
    padding: 16,
  },
  bannerTitle: { color: "#ffffff", fontSize: 16, fontWeight: "700" },
  bannerSub: { color: "#e0e7ff", fontSize: 12, marginTop: 2 },
  statsRow: { flexDirection: "row", gap: 10 },
  statCard: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 12,
    alignItems: "center",
    elevation: 2,
  },
  statValue: { fontSize: 20, fontWeight: "800", color: colors.primary },
  statLabel: { fontSize: 11, color: colors.muted, marginTop: 2 },
  tabRow: { gap: 8, paddingVertical: 2 },
  tabChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 18,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  tabChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  tabChipText: { fontSize: 12, fontWeight: "700", color: colors.text },
  tabChipTextActive: { color: "#ffffff" },
  sectionList: { gap: 12 },
  groupHeading: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.text,
    marginTop: 4,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 18,
    padding: 16,
    gap: 10,
    elevation: 2,
  },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: colors.text },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
  },
  itemTitle: { fontSize: 14, fontWeight: "700", color: colors.text },
  itemSub: { fontSize: 12, color: colors.muted, marginTop: 2 },
  descText: { fontSize: 13, color: colors.text, lineHeight: 19 },
  adminActionNote: { fontSize: 12, fontWeight: "700", color: colors.indigo },
  adminTagText: { fontSize: 12, fontWeight: "600", color: colors.indigo },
  statusPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
  },
  statusPillText: { fontSize: 11, fontWeight: "700" },
  previewImg: {
    width: "100%",
    height: 150,
    borderRadius: 12,
    backgroundColor: "#e5e7eb",
  },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  approveBtn: {
    flex: 1,
    backgroundColor: "#dcfce7",
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  approveBtnText: { fontSize: 12, fontWeight: "700", color: "#15803d" },
  warnBtn: {
    flex: 1,
    backgroundColor: "#fef3c7",
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  warnBtnText: { fontSize: 12, fontWeight: "700", color: colors.primary },
  rejectBtn: {
    flex: 1,
    backgroundColor: "#fee2e2",
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  rejectBtnText: { fontSize: 12, fontWeight: "700", color: "#b91c1c" },
  compactRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  linkChip: {
    backgroundColor: "#eef2ff",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  linkChipText: { fontSize: 11, fontWeight: "700", color: colors.indigo },
  emptyText: { fontSize: 13, color: colors.muted },
  deniedBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    gap: 10,
  },
  deniedIcon: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "#fee2e2",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  deniedTitle: { fontSize: 20, fontWeight: "800", color: colors.text },
  deniedDesc: { fontSize: 14, color: colors.muted, textAlign: "center" },
  primaryBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 4,
  },
  primaryBtnText: { color: "#ffffff", fontWeight: "700" },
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
    gap: 10,
  },
  textArea: {
    backgroundColor: colors.bg,
    borderRadius: 12,
    padding: 12,
    minHeight: 80,
    textAlignVertical: "top",
    fontSize: 13,
    color: colors.text,
  },
});
