import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../context/AuthContext";
import { useNotifications } from "../context/NotificationContext";
import { usePlatform } from "../context/PlatformContext";
import { colors } from "../theme/styles";

export default function PeringatanScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { notifications, refreshNotifications } = useNotifications();
  const {
    currentUserAccount,
    isCurrentUserBlocked,
    refreshManagedUsers,
  } = usePlatform();
  const [refreshing, setRefreshing] = useState(false);

  const warningCount = currentUserAccount?.warning_count ?? 0;
  const lastReason = currentUserAccount?.last_warning_reason;

  const warningNotifications = useMemo(
    () => notifications.filter((n) => n.type === "admin_warning"),
    [notifications]
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([refreshManagedUsers(), refreshNotifications()]);
    } finally {
      setRefreshing(false);
    }
  };

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)");
    }
  };

  const formatTime = (iso: string): string => {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return "-";
    return parsed.toLocaleString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={handleBack}>
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Peringatan Admin</Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {user?.email ?? "Akun Sewakuy"}
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            colors={[colors.primary]}
          />
        }
      >
        {/* Status Utama Peringatan / Blokir */}
        {isCurrentUserBlocked ? (
          <View style={[styles.statusCard, styles.statusCardBlocked]}>
            <View style={[styles.statusIconCircle, { backgroundColor: "#fecaca" }]}>
              <Ionicons name="ban" size={30} color="#b91c1c" />
            </View>
            <Text style={[styles.statusTitle, { color: "#991b1b" }]}>
              Akun Anda Diblokir Sementara
            </Text>
            <Text style={[styles.statusDesc, { color: "#7f1d1d" }]}>
              Admin Platform menonaktifkan sementara fitur transaksi sewa dan
              unggah barang karena pelanggaran aturan Sewakuy.
            </Text>
            {lastReason ? (
              <View style={styles.reasonBoxBlocked}>
                <Text style={styles.reasonLabelBlocked}>Alasan Terakhir:</Text>
                <Text style={styles.reasonValueBlocked}>{lastReason}</Text>
              </View>
            ) : null}
          </View>
        ) : warningCount > 0 ? (
          <View style={[styles.statusCard, styles.statusCardWarning]}>
            <View style={[styles.statusIconCircle, { backgroundColor: "#fed7aa" }]}>
              <Ionicons name="warning" size={30} color="#c2410c" />
            </View>
            <Text style={[styles.statusTitle, { color: "#9a3412" }]}>
              Peringatan Aktif ({warningCount}x)
            </Text>
            <Text style={[styles.statusDesc, { color: "#7c2d12" }]}>
              Mohon segera tindak lanjuti peringatan dari Admin di bawah ini agar
              terhindar dari denda keterlambatan maupun pemblokiran akun.
            </Text>
            <View style={styles.reasonBoxWarning}>
              <Text style={styles.reasonLabelWarning}>
                Detail Peringatan Terbaru:
              </Text>
              <Text style={styles.reasonValueWarning}>
                {lastReason ??
                  "Harap segera menyelesaikan kewajiban pembayaran atau pengembalian barang sewa."}
              </Text>
            </View>
          </View>
        ) : (
          <View style={[styles.statusCard, styles.statusCardSafe]}>
            <View style={[styles.statusIconCircle, { backgroundColor: "#bbf7d0" }]}>
              <Ionicons name="shield-checkmark" size={30} color="#15803d" />
            </View>
            <Text style={[styles.statusTitle, { color: "#166534" }]}>
              Akun Anda Dalam Kondisi Aman
            </Text>
            <Text style={[styles.statusDesc, { color: "#14532d" }]}>
              Tidak ada peringatan aktif atau pemblokiran dari Admin Sewakuy.
            </Text>
          </View>
        )}

        {/* Riwayat Notifikasi Peringatan */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Riwayat Notifikasi Peringatan ({warningNotifications.length})
          </Text>
          {warningNotifications.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons
                name="checkmark-circle-outline"
                size={28}
                color={colors.muted}
              />
              <Text style={styles.emptyText}>
                Belum ada riwayat notifikasi peringatan dari Admin.
              </Text>
            </View>
          ) : (
            warningNotifications.map((notif) => (
              <View key={notif.id} style={styles.historyCard}>
                <View style={styles.rowBetween}>
                  <Text style={styles.historyTitle} numberOfLines={1}>
                    {notif.title}
                  </Text>
                  <View style={styles.historyBadge}>
                    <Text style={styles.historyBadgeText}>{notif.status}</Text>
                  </View>
                </View>
                <Text style={styles.historyBody}>
                  {notif.body || notif.itemName}
                </Text>
                <Text style={styles.historyTime}>
                  {formatTime(notif.createdAt)}
                </Text>
              </View>
            ))
          )}
        </View>

        {/* Tombol Tindak Lanjut */}
        <View style={styles.actionGroup}>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => router.push("/(tabs)/sewa-saya")}
          >
            <Ionicons name="receipt-outline" size={18} color="#ffffff" />
            <Text style={styles.primaryBtnText}>
              Cek Pesanan &amp; Batas Waktu
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => router.push("/(tabs)/profil")}
          >
            <Ionicons name="person-outline" size={18} color={colors.primary} />
            <Text style={styles.secondaryBtnText}>Lihat Status Profil</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 17, fontWeight: "800", color: colors.text },
  headerSub: { fontSize: 12, color: colors.muted },
  container: { padding: 16, gap: 16, paddingBottom: 40 },
  statusCard: {
    borderRadius: 20,
    padding: 18,
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
  },
  statusCardBlocked: {
    backgroundColor: "#fef2f2",
    borderColor: "#fca5a5",
  },
  statusCardWarning: {
    backgroundColor: "#fff7ed",
    borderColor: "#fdba74",
  },
  statusCardSafe: {
    backgroundColor: "#f0fdf4",
    borderColor: "#86efac",
  },
  statusIconCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  statusTitle: { fontSize: 18, fontWeight: "800", textAlign: "center" },
  statusDesc: { fontSize: 13, textAlign: "center", lineHeight: 19 },
  reasonBoxWarning: {
    width: "100%",
    backgroundColor: "#ffedd5",
    borderRadius: 14,
    padding: 12,
    marginTop: 6,
    gap: 4,
  },
  reasonLabelWarning: { fontSize: 11, fontWeight: "800", color: "#9a3412" },
  reasonValueWarning: {
    fontSize: 13,
    fontWeight: "600",
    color: "#7c2d12",
    lineHeight: 19,
  },
  reasonBoxBlocked: {
    width: "100%",
    backgroundColor: "#fee2e2",
    borderRadius: 14,
    padding: 12,
    marginTop: 6,
    gap: 4,
  },
  reasonLabelBlocked: { fontSize: 11, fontWeight: "800", color: "#991b1b" },
  reasonValueBlocked: {
    fontSize: 13,
    fontWeight: "600",
    color: "#7f1d1d",
    lineHeight: 19,
  },
  section: { gap: 10 },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: colors.text },
  emptyCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 20,
    alignItems: "center",
    gap: 8,
  },
  emptyText: { fontSize: 13, color: colors.muted, textAlign: "center" },
  historyCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 14,
    gap: 6,
    borderWidth: 1,
    borderColor: "#fed7aa",
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  historyTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: "800",
    color: colors.text,
  },
  historyBadge: {
    backgroundColor: "#fee2e2",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  historyBadgeText: { fontSize: 11, fontWeight: "700", color: "#b91c1c" },
  historyBody: { fontSize: 13, color: colors.text, lineHeight: 19 },
  historyTime: { fontSize: 11, color: colors.muted },
  actionGroup: { gap: 10, marginTop: 4 },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.primary,
    paddingVertical: 14,
    borderRadius: 14,
  },
  primaryBtnText: { color: "#ffffff", fontSize: 14, fontWeight: "800" },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.primary,
    paddingVertical: 13,
    borderRadius: 14,
  },
  secondaryBtnText: { color: colors.primary, fontSize: 14, fontWeight: "800" },
});
