import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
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
import {
  formatRupiah,
  getCategory,
  items as catalogProducts,
} from "../constants/data";
import { useAuth } from "../context/AuthContext";
import {
  useNotifications,
  type RentalNotificationItem,
} from "../context/NotificationContext";
import { usePlatform } from "../context/PlatformContext";
import { useRentals, type RentalOrder } from "../context/RentalContext";
import { openLocationInMaps } from "../lib/location";
import {
  PRIVATE_KTP_PREFIX,
  resolveSignedPrivateMediaUrl,
} from "../lib/mediaUpload";
import {
  assessOrderLateness,
  isDemoEntityId,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from "../lib/rentalDomain";
import { colors } from "../theme/styles";

type AdminTab = "ktp" | "barang" | "laporan" | "akun";
type AccountFilter = "semua" | "penyewa" | "pemilik" | "admin";

type AdminInputModalState =
  | { type: "reject_ktp"; id: string; title: string }
  | { type: "note_listing"; id: string; title: string }
  | { type: "warn_user"; id: string; title: string }
  | { type: "warn_email"; email: string; name: string; title: string }
  | null;

type DiscountModalState = {
  id: string;
  name: string;
  basePrice: number;
  currentDiscount: number;
} | null;

type MonitoredTransaction = {
  id: string;
  receiptNumber?: string;
  itemId: string;
  itemName: string;
  renterUserId?: string;
  renterName: string;
  renterEmail: string;
  ownerName: string;
  ownerEmail: string;
  pricePerDay: number;
  durationDays: number;
  totalPrice: number;
  rentedAt: string;
  dueDateIso: string;
  isOverdue: boolean;
  overdueHours: number;
  overdueDays: number;
  rentalStatus: "Sedang Disewa" | "Selesai Dikembalikan";
  orderStatusLabel: string;
  paymentStatus: string;
  paymentMethod?: string;
  isDemo: boolean;
  rawOrder?: RentalOrder;
};

const DISCOUNT_PRESETS = [0, 10, 15, 20, 30, 50];

interface AdminPanelProps {
  isTabView?: boolean;
}

export default function AdminPanelScreen({ isTabView = false }: AdminPanelProps) {
  const router = useRouter();
  const { tab: tabParam } = useLocalSearchParams<{ tab?: string }>();
  const { user, isAdmin, isRoleLoading } = useAuth();
  const {
    notifications,
    unreadCount,
    markNotificationAsRead,
    markAllAsRead,
    refreshNotifications,
  } = useNotifications();
  const {
    orders,
    allOrders,
    isLoading: isRefreshingOrders,
    refreshOrders,
    applyKtpDecisionOnOrder,
    adminResolveDispute,
  } = useRentals();
  const {
    verifications,
    reviewKtpVerification,
    refreshVerifications,
    myListings,
    isRefreshingListings,
    isRefreshingUsers,
    refreshListings,
    refreshManagedUsers,
    refreshReports,
    moderateListing,
    deleteOwnerListing,
    orderExtras,
    reports,
    updateReportStatus,
    managedUsers,
    itemDiscounts,
    setItemDiscount,
    warnUserAccount,
    warnUserByEmail,
    toggleBlockUserAccount,
  } = usePlatform();

  const [activeTab, setActiveTab] = useState<AdminTab>("ktp");
  const [accountFilter, setAccountFilter] = useState<AccountFilter>("semua");
  const [searchQuery, setSearchQuery] = useState("");
  const [inputModal, setInputModal] = useState<AdminInputModalState>(null);
  const [modalReasonText, setModalReasonText] = useState("");
  const [discountModal, setDiscountModal] = useState<DiscountModalState>(null);
  const [customDiscountText, setCustomDiscountText] = useState("");
  const [selectedAccountEmail, setSelectedAccountEmail] = useState<
    string | null
  >(null);
  const [showNotifModal, setShowNotifModal] = useState(false);
  const [previewMedia, setPreviewMedia] = useState<MediaPreviewTarget>(null);
  const [resolvedKtpUrls, setResolvedKtpUrls] = useState<Record<string, string>>(
    {}
  );
  const [referenceTimeMs, setReferenceTimeMs] = useState<number>(() =>
    Date.now()
  );

  // Selesaikan signed URL privat untuk antrean verifikasi KTP khusus Admin
  useEffect(() => {
    if (!isAdmin || isRoleLoading) return;
    let active = true;

    void Promise.all(
      verifications.map(async (ver) => {
        if (!ver.selfieKtpUri) return [ver.id, ""] as const;
        if (ver.selfieKtpUri.startsWith(PRIVATE_KTP_PREFIX)) {
          const signed = await resolveSignedPrivateMediaUrl(ver.selfieKtpUri);
          return [ver.id, signed ?? ""] as const;
        }
        return [ver.id, ver.selfieKtpUri] as const;
      })
    ).then((pairs) => {
      if (!active) return;
      const next: Record<string, string> = {};
      pairs.forEach(([id, url]) => {
        if (url) next[id] = url;
      });
      setResolvedKtpUrls(next);
    });

    return () => {
      active = false;
    };
  }, [isAdmin, isRoleLoading, verifications]);

  // Jika Admin masuk lewat klik notifikasi (?tab=ktp|barang|laporan|akun), langsung buka tab terkait
  useEffect(() => {
    if (
      tabParam === "ktp" ||
      tabParam === "barang" ||
      tabParam === "laporan" ||
      tabParam === "akun"
    ) {
      const targetTab: AdminTab = tabParam;
      void Promise.resolve().then(() => setActiveTab(targetTab));
    }
  }, [tabParam]);

  const isRefreshing =
    isRefreshingListings || isRefreshingOrders || isRefreshingUsers;

  const handleRefreshAll = async () => {
    setReferenceTimeMs(Date.now());
    await Promise.all([
      refreshListings(),
      refreshOrders(),
      refreshManagedUsers(),
      refreshVerifications(),
      refreshReports(),
      refreshNotifications(),
    ]);
  };

  const handleOpenAdminNotif = (notif: RentalNotificationItem) => {
    markNotificationAsRead(notif.id);
    setShowNotifModal(false);

    if (
      notif.tab === "ktp" ||
      notif.tab === "barang" ||
      notif.tab === "laporan" ||
      notif.tab === "akun"
    ) {
      setActiveTab(notif.tab);
      return;
    }
    if (notif.categoryName === "KTP") {
      setActiveTab("ktp");
    } else if (notif.categoryName === "Moderasi") {
      setActiveTab("barang");
    } else if (notif.categoryName === "Laporan") {
      setActiveTab("laporan");
    } else {
      setActiveTab("akun");
    }
  };

  const formatLastLogin = (iso?: string): string | null => {
    if (!iso) return null;
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toLocaleString("id-ID", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const showNotice = (title: string, message: string) => {
    if (Platform.OS === "web") {
      window.alert(`${title}\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const openInputModal = (
    state: NonNullable<AdminInputModalState>,
    defaultReason = ""
  ) => {
    setModalReasonText(defaultReason);
    setInputModal(state);
  };

  const openDiscountModal = (
    id: string,
    name: string,
    basePrice: number,
    currentDiscount: number
  ) => {
    setDiscountModal({ id, name, basePrice, currentDiscount });
    setCustomDiscountText(currentDiscount > 0 ? String(currentDiscount) : "");
  };

  const handleApplyDiscount = async (percent: number) => {
    if (!discountModal) return;
    const clamped = Math.min(80, Math.max(0, Math.round(percent)));
    const target = discountModal;
    const res = await setItemDiscount(target.id, clamped);
    setDiscountModal(null);
    setCustomDiscountText("");
    if (!res.ok) {
      showNotice("Gagal Mengatur Diskon", res.error ?? "Terjadi kesalahan.");
      return;
    }
    showNotice(
      clamped > 0 ? "Diskon Promo Aktif" : "Diskon Dihapus",
      clamped > 0
        ? `Produk "${target.name}" kini mendapat diskon ${clamped}% di katalog Sewakuy.`
        : `Promo diskon untuk "${target.name}" telah dinonaktifkan.`
    );
  };

  const handleConfirmModalInput = async () => {
    if (!inputModal) return;
    const cleaned = modalReasonText.trim();
    if (!cleaned) {
      showNotice("Alasan Wajib", "Tuliskan alasan atau catatan terlebih dahulu.");
      return;
    }

    const currentModal = inputModal;
    setInputModal(null);
    setModalReasonText("");

    if (currentModal.type === "reject_ktp") {
      const ver = verifications.find((v) => v.id === currentModal.id);
      const res = await reviewKtpVerification(
        currentModal.id,
        "rejected",
        cleaned
      );
      if (ver?.orderId) {
        await applyKtpDecisionOnOrder(ver.orderId, "rejected", cleaned);
      }
      if (!res.ok) {
        showNotice("Gagal Menolak KTP", res.error ?? "Gagal memproses di server.");
        return;
      }
      showNotice(
        "Pengajuan KTP Ditolak",
        `Penolakan untuk ${currentModal.title} dicatat dengan alasan: "${cleaned}".`
      );
    } else if (currentModal.type === "note_listing") {
      const res = await moderateListing(currentModal.id, "rejected", cleaned);
      if (!res.ok) {
        showNotice("Gagal Moderasi", res.error ?? "Gagal menyimpan moderasi.");
        return;
      }
      showNotice(
        "Catatan Moderasi Tersimpan",
        `Catatan untuk ${currentModal.title}: "${cleaned}".`
      );
    } else if (currentModal.type === "warn_user") {
      const res = await warnUserAccount(currentModal.id, cleaned);
      if (!res.ok) {
        showNotice("Gagal Mengirim Peringatan", res.error ?? "Gagal di server.");
        return;
      }
      showNotice(
        "Peringatan Dikirim",
        `Akun ${currentModal.title} diberi peringatan (+1): "${cleaned}".`
      );
    } else if (currentModal.type === "warn_email") {
      const res = await warnUserByEmail(
        currentModal.email,
        currentModal.name,
        cleaned
      );
      if (!res.ok) {
        showNotice("Gagal Mengirim Peringatan", res.error ?? "Gagal di server.");
        return;
      }
      showNotice(
        "Peringatan Terkirim ke Akun",
        `Peringatan batas waktu/sewa dikirim ke akun ${currentModal.name} (${currentModal.email}).`
      );
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const monitoredTransactions = useMemo<MonitoredTransaction[]>(() => {
    const result: MonitoredTransaction[] = [];
    const seenIds = new Set<string>();

    const findOwnerInfo = (itemId: string) => {
      const matchedListing = myListings.find((l) => l.id === itemId);
      if (matchedListing) {
        return {
          ownerName: matchedListing.ownerName,
          ownerEmail: matchedListing.ownerEmail,
        };
      }
      return {
        ownerName: "Mitra Sewakuy Official",
        ownerEmail: "official@sewakuy.id",
      };
    };

    const sourceOrders = allOrders.length > 0 ? allOrders : orders;
    sourceOrders.forEach((order) => {
      seenIds.add(order.id);
      const dueIso = order.dueAt ?? order.scheduledEndAt ?? order.confirmedAt;
      const lateness = assessOrderLateness({
        dueAtIso: order.dueAt ?? order.scheduledEndAt,
        orderStatus: order.orderStatus,
        referenceAtIso: order.returnRequestedAt ?? order.inspectedAt,
        pricePerDay: order.pricePerDay,
        nowMs: referenceTimeMs,
      });
      const overdueDays =
        lateness.lateHours > 0 ? Math.ceil(lateness.lateHours / 24) : 0;

      result.push({
        id: order.id,
        receiptNumber: order.receiptNumber,
        itemId: order.itemId,
        itemName: order.name,
        renterUserId: order.userId || undefined,
        renterName: order.renterName ?? "Penyewa Sewakuy",
        renterEmail: order.renterEmail ?? "penyewa@sewakuy.id",
        ownerName: order.ownerName ?? "Mitra Sewakuy Official",
        ownerEmail: order.ownerEmail ?? "official@sewakuy.id",
        pricePerDay: order.pricePerDay,
        durationDays: order.durationDays,
        totalPrice: order.totalPrice,
        rentedAt: order.confirmedAt,
        dueDateIso: dueIso,
        isOverdue: lateness.isLate,
        overdueHours: lateness.lateHours,
        overdueDays,
        rentalStatus:
          order.orderStatus === "completed"
            ? "Selesai Dikembalikan"
            : "Sedang Disewa",
        orderStatusLabel: ORDER_STATUS_LABELS[order.orderStatus],
        paymentStatus: order.paymentStatus,
        paymentMethod: PAYMENT_STATUS_LABELS[order.paymentStatus],
        isDemo: Boolean(order.isDemo || isDemoEntityId(order.id)),
        rawOrder: order,
      });
    });

    Object.values(orderExtras).forEach((extra) => {
      if (seenIds.has(extra.orderKey)) return;
      const rentedMs = new Date(extra.rentedAt).getTime();
      const safeRentedMs = Number.isNaN(rentedMs) ? referenceTimeMs : rentedMs;
      const dueMs = safeRentedMs + extra.durationDays * 24 * 60 * 60 * 1000;
      const lateness = assessOrderLateness({
        dueAtIso: new Date(dueMs).toISOString(),
        orderStatus:
          extra.rentalStatus === "Selesai Dikembalikan"
            ? "completed"
            : "active",
        pricePerDay: extra.pricePerDay,
        nowMs: referenceTimeMs,
      });
      const overdueDays =
        lateness.lateHours > 0 ? Math.ceil(lateness.lateHours / 24) : 0;
      const owner = findOwnerInfo(extra.itemId);

      seenIds.add(extra.orderKey);
      result.push({
        id: extra.orderKey,
        receiptNumber: extra.receiptNumber,
        itemId: extra.itemId,
        itemName: extra.itemName,
        renterName: extra.renterName,
        renterEmail: extra.renterEmail,
        ownerName: owner.ownerName,
        ownerEmail: owner.ownerEmail,
        pricePerDay: extra.pricePerDay,
        durationDays: extra.durationDays,
        totalPrice: extra.totalPrice,
        rentedAt: extra.rentedAt,
        dueDateIso: new Date(dueMs).toISOString(),
        isOverdue: lateness.isLate,
        overdueHours: lateness.lateHours,
        overdueDays,
        rentalStatus: extra.rentalStatus,
        orderStatusLabel: extra.rentalStatus,
        paymentStatus: extra.paymentMethod?.includes("Lunas") ? "paid" : "unpaid",
        paymentMethod: extra.paymentMethod,
        isDemo: Boolean(extra.isDemo || isDemoEntityId(extra.orderKey)),
      });
    });

    return result.sort((a, b) => {
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
      return b.rentedAt.localeCompare(a.rentedAt);
    });
  }, [allOrders, orders, orderExtras, myListings, referenceTimeMs]);

  const selectedAccount = useMemo(() => {
    if (!selectedAccountEmail) return null;
    const key = selectedAccountEmail.trim().toLowerCase();
    return (
      managedUsers.find((acc) => acc.email.trim().toLowerCase() === key) ?? null
    );
  }, [managedUsers, selectedAccountEmail]);

  const selectedAccountListings = useMemo(() => {
    if (!selectedAccount) return [];
    const key = selectedAccount.email.trim().toLowerCase();
    return myListings.filter(
      (item) => item.ownerEmail.trim().toLowerCase() === key
    );
  }, [myListings, selectedAccount]);

  const selectedAccountRentals = useMemo(() => {
    if (!selectedAccount) return [];
    const key = selectedAccount.email.trim().toLowerCase();
    return monitoredTransactions.filter(
      (tx) =>
        tx.renterEmail.trim().toLowerCase() === key ||
        (tx.renterUserId && tx.renterUserId === selectedAccount.id)
    );
  }, [monitoredTransactions, selectedAccount]);

  const selectedAccountTotalTxValue = useMemo(() => {
    if (!selectedAccount) return 0;
    const key = selectedAccount.email.trim().toLowerCase();
    const renterSum = selectedAccountRentals.reduce(
      (sum, tx) => sum + tx.totalPrice,
      0
    );
    const ownerSum = monitoredTransactions
      .filter((tx) => tx.ownerEmail.trim().toLowerCase() === key)
      .reduce((sum, tx) => sum + tx.totalPrice, 0);
    return renterSum + ownerSum;
  }, [selectedAccount, selectedAccountRentals, monitoredTransactions]);

  const ownerCountByEmail = useMemo(() => {
    const map = new Map<string, number>();
    myListings.forEach((listing) => {
      const key = listing.ownerEmail.trim().toLowerCase();
      map.set(key, (map.get(key) ?? 0) + 1);
    });
    return map;
  }, [myListings]);

  const renterCountByEmail = useMemo(() => {
    const map = new Map<string, number>();
    monitoredTransactions.forEach((tx) => {
      const key = tx.renterEmail.trim().toLowerCase();
      map.set(key, (map.get(key) ?? 0) + 1);
    });
    return map;
  }, [monitoredTransactions]);

  const filteredListings = useMemo(() => {
    if (!normalizedQuery) return myListings;
    return myListings.filter(
      (item) =>
        item.name.toLowerCase().includes(normalizedQuery) ||
        item.ownerName.toLowerCase().includes(normalizedQuery) ||
        item.pickupLocation.toLowerCase().includes(normalizedQuery)
    );
  }, [myListings, normalizedQuery]);

  const filteredCatalogProducts = useMemo(() => {
    if (!normalizedQuery) return catalogProducts;
    return catalogProducts.filter(
      (item) =>
        item.name.toLowerCase().includes(normalizedQuery) ||
        (item.area ?? "").toLowerCase().includes(normalizedQuery) ||
        item.categoryId.toLowerCase().includes(normalizedQuery)
    );
  }, [normalizedQuery]);

  const filteredUsers = useMemo(() => {
    return managedUsers.filter((acc) => {
      const key = acc.email.trim().toLowerCase();
      const isOwnerAcc = (ownerCountByEmail.get(key) ?? 0) > 0;
      const isRenterAcc =
        acc.role !== "admin" &&
        ((renterCountByEmail.get(key) ?? 0) > 0 || !isOwnerAcc);

      if (accountFilter === "admin" && acc.role !== "admin") return false;
      if (accountFilter === "pemilik" && !isOwnerAcc) return false;
      if (accountFilter === "penyewa" && !isRenterAcc) return false;

      if (!normalizedQuery) return true;
      return (
        acc.name.toLowerCase().includes(normalizedQuery) ||
        acc.email.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [
    managedUsers,
    accountFilter,
    normalizedQuery,
    ownerCountByEmail,
    renterCountByEmail,
  ]);

  if (isRoleLoading) {
    return (
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <View style={styles.deniedBox}>
          <View style={styles.deniedIcon}>
            <Ionicons name="shield-checkmark-outline" size={34} color="#1d4ed8" />
          </View>
          <Text style={styles.deniedTitle}>Memverifikasi Akses Admin...</Text>
          <Text style={styles.deniedDesc}>
            Sedang memeriksa peran akun Anda langsung dari server Supabase.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!isAdmin) {
    return (
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <View style={styles.deniedBox}>
          <View style={styles.deniedIcon}>
            <Ionicons name="lock-closed" size={34} color="#b91c1c" />
          </View>
          <Text style={styles.deniedTitle}>Akses Ditolak</Text>
          <Text style={styles.deniedDesc}>
            Halaman ini khusus untuk Admin Platform Sewakuy.
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => router.replace("/(tabs)")}
          >
            <Text style={styles.primaryBtnText}>Kembali ke Beranda</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const realTransactions = monitoredTransactions.filter((t) => !t.isDemo);
  const demoCount = monitoredTransactions.length - realTransactions.length;
  const pendingKtpCount = verifications.filter(
    (v) => v.status === "pending" && !v.isDemo && !isDemoEntityId(v.id)
  ).length;
  const openReportCount = reports.filter(
    (r) => r.status !== "resolved" && !isDemoEntityId(r.id)
  ).length;
  const overdueTxCount = realTransactions.filter((t) => t.isOverdue).length;
  const activeDiscountCount = Object.values(itemDiscounts).filter(
    (pct) => pct > 0
  ).length;
  const paidRevenue = realTransactions
    .filter((tx) => tx.paymentStatus === "paid")
    .reduce((sum, tx) => sum + tx.totalPrice, 0);
  const bookedRevenue = realTransactions
    .filter(
      (tx) =>
        tx.rawOrder?.orderStatus !== "cancelled" &&
        tx.rawOrder?.orderStatus !== "rejected" &&
        tx.rawOrder?.orderStatus !== "expired"
    )
    .reduce((sum, tx) => sum + tx.totalPrice, 0);

  const navCards: {
    id: AdminTab;
    title: string;
    subtitle: string;
    count: number;
    icon: keyof typeof Ionicons.glyphMap;
    accent: string;
    bg: string;
  }[] = [
    {
      id: "ktp",
      title: "Verifikasi KTP",
      subtitle: `${pendingKtpCount} menunggu`,
      count: verifications.length,
      icon: "id-card-outline",
      accent: "#1d4ed8",
      bg: "#dbeafe",
    },
    {
      id: "barang",
      title: "Produk & Diskon",
      subtitle: `${activeDiscountCount} promo aktif`,
      count: myListings.length + catalogProducts.length,
      icon: "pricetag-outline",
      accent: "#7c2d12",
      bg: "#ffedd5",
    },
    {
      id: "laporan",
      title: "Transaksi & Batas",
      subtitle:
        overdueTxCount > 0
          ? `${overdueTxCount} lewat batas • ${openReportCount} lapor`
          : `${openReportCount} komplain aktif`,
      count: monitoredTransactions.length + reports.length,
      icon: "warning-outline",
      accent: "#b91c1c",
      bg: "#fee2e2",
    },
    {
      id: "akun",
      title: "Penyewa & Pemilik",
      subtitle: "Peringatan & blokir",
      count: managedUsers.length,
      icon: "people-outline",
      accent: "#4338ca",
      bg: "#e0e7ff",
    },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {/* Header Console Gelap Khusus Admin */}
      <View style={styles.topConsoleBar}>
        {!isTabView ? (
          <TouchableOpacity
            style={styles.consoleBackBtn}
            onPress={() => router.back()}
          >
            <Ionicons name="arrow-back" size={20} color="#ffffff" />
          </TouchableOpacity>
        ) : (
          <View style={styles.consoleShieldBox}>
            <Ionicons name="shield-checkmark" size={20} color="#60a5fa" />
          </View>
        )}

        <View style={{ flex: 1 }}>
          <Text style={styles.consoleEyebrow}>SEWAKUY ADMIN CONSOLE</Text>
          <Text style={styles.consoleTitle} numberOfLines={1}>
            Pusat Pengawasan Platform
          </Text>
        </View>

        <TouchableOpacity
          style={styles.consoleRefreshBtn}
          onPress={() => {
            setShowNotifModal(true);
            void refreshNotifications();
            markAllAsRead();
          }}
          accessibilityLabel="Buka notifikasi Admin"
        >
          <Ionicons name="notifications-outline" size={18} color="#bfdbfe" />
          {unreadCount > 0 ? (
            <View style={styles.consoleNotifBadge}>
              <Text style={styles.consoleNotifBadgeText}>
                {unreadCount > 9 ? "9+" : unreadCount}
              </Text>
            </View>
          ) : null}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.consoleRefreshBtn}
          onPress={() => void handleRefreshAll()}
          accessibilityLabel="Segarkan data Admin"
        >
          <Ionicons name="refresh" size={18} color="#bfdbfe" />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.container,
          isTabView && { paddingBottom: 110 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void handleRefreshAll()}
            colors={["#1e3a8a"]}
            tintColor="#1e3a8a"
          />
        }
      >
        {/* Kartu Ringkasan Operasional Admin */}
        <View style={styles.overviewCard}>
          <View style={styles.rowBetween}>
            <View>
              <Text style={styles.overviewLabel}>
                Pendapatan Lunas (Non-Demo)
              </Text>
              <Text style={styles.overviewAmount}>
                {formatRupiah(paidRevenue)}
              </Text>
            </View>
            <View style={styles.liveBadge}>
              <View style={styles.liveDot} />
              <Text style={styles.liveBadgeText}>Admin Aktif</Text>
            </View>
          </View>
          <Text style={styles.overviewSub}>
            {user?.email ?? "admin@sewakuy.id"} • {realTransactions.length}{" "}
            transaksi nyata (Booked: {formatRupiah(bookedRevenue)} • {demoCount}{" "}
            demo dikecualikan)
          </Text>
        </View>

        {/* Grid 2x2 Menu Utama Admin (semua langsung terlihat tanpa geser) */}
        <View style={styles.menuGrid}>
          {navCards.map((card) => {
            const active = activeTab === card.id;
            return (
              <TouchableOpacity
                key={card.id}
                style={[styles.menuTile, active && styles.menuTileActive]}
                onPress={() => {
                  setActiveTab(card.id);
                  setSearchQuery("");
                  if (card.id === "akun") {
                    void refreshManagedUsers();
                  }
                }}
                activeOpacity={0.85}
              >
                <View style={styles.rowBetween}>
                  <View
                    style={[
                      styles.tileIconBox,
                      {
                        backgroundColor: active
                          ? "rgba(255,255,255,0.18)"
                          : card.bg,
                      },
                    ]}
                  >
                    <Ionicons
                      name={card.icon}
                      size={18}
                      color={active ? "#ffffff" : card.accent}
                    />
                  </View>
                  <Text
                    style={[
                      styles.tileCount,
                      { color: active ? "#93c5fd" : card.accent },
                    ]}
                  >
                    {card.count}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.tileTitle,
                    { color: active ? "#ffffff" : "#0f172a" },
                  ]}
                  numberOfLines={1}
                >
                  {card.title}
                </Text>
                <Text
                  style={[
                    styles.tileSub,
                    { color: active ? "#cbd5e1" : colors.muted },
                  ]}
                  numberOfLines={1}
                >
                  {card.subtitle}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Search Box untuk tab Moderasi Barang & Manajemen Akun */}
        {activeTab === "barang" || activeTab === "akun" ? (
          <View style={styles.searchBar}>
            <Ionicons name="search" size={18} color={colors.muted} />
            <TextInput
              style={styles.searchInput}
              placeholder={
                activeTab === "barang"
                  ? "Cari nama barang, pemilik, atau lokasi..."
                  : "Cari nama atau email pengguna..."
              }
              placeholderTextColor="#94a3b8"
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery.length > 0 ? (
              <Pressable onPress={() => setSearchQuery("")}>
                <Ionicons name="close-circle" size={18} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* 1. Verifikasi KTP */}
        {activeTab === "ktp" && (
          <View style={styles.sectionList}>
            <Text style={styles.sectionHeading}>
              Antrean Verifikasi Foto Diri &amp; KTP ({verifications.length})
            </Text>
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

                  {resolvedKtpUrls[ver.id] ? (
                    <TouchableOpacity
                      onPress={() =>
                        setPreviewMedia({
                          type: "image",
                          uri: resolvedKtpUrls[ver.id],
                          title: `Selfie + KTP: ${ver.userName}`,
                        })
                      }
                      activeOpacity={0.9}
                    >
                      <Image
                        source={{ uri: resolvedKtpUrls[ver.id] }}
                        style={styles.previewImg}
                      />
                    </TouchableOpacity>
                  ) : (
                    <Text style={styles.adminActionNote}>
                      Memuat tautan foto KTP privat berbatas waktu...
                    </Text>
                  )}

                  {ver.adminNote ? (
                    <Text style={styles.adminActionNote}>
                      Catatan Admin: {ver.adminNote}
                    </Text>
                  ) : null}

                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.approveBtn}
                      onPress={async () => {
                        const res = await reviewKtpVerification(
                          ver.id,
                          "verified",
                          "Foto diri & jaminan KTP valid."
                        );
                        if (ver.orderId) {
                          await applyKtpDecisionOnOrder(
                            ver.orderId,
                            "verified",
                            "Foto diri & jaminan KTP valid."
                          );
                        }
                        if (!res.ok) {
                          showNotice("Gagal", res.error ?? "Gagal memverifikasi.");
                          return;
                        }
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

        {/* 2. Moderasi Barang & Promo Diskon */}
        {activeTab === "barang" && (
          <View style={styles.sectionList}>
            <Text style={styles.sectionHeading}>
              Barang Disewakan Pemilik ({filteredListings.length})
            </Text>
            {filteredListings.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.emptyText}>
                  Tidak ada barang pemilik yang cocok dengan pencarian.
                </Text>
              </View>
            ) : (
              filteredListings.map((listing) => {
                const activePct =
                  itemDiscounts[listing.id] ?? listing.discountPercent ?? 0;
                const discountedPrice =
                  activePct > 0
                    ? Math.max(
                        1000,
                        Math.round(
                          (listing.pricePerDay * (100 - activePct)) / 100
                        )
                      )
                    : listing.pricePerDay;

                return (
                  <View key={listing.id} style={styles.card}>
                    <View style={styles.rowBetween}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.itemTitle}>{listing.name}</Text>
                        <Text style={styles.itemSub}>
                          Pemilik: {listing.ownerName} •{" "}
                          {activePct > 0
                            ? `${formatRupiah(discountedPrice)}/hari (Diskon ${activePct}% dari ${formatRupiah(listing.pricePerDay)})`
                            : `${formatRupiah(listing.pricePerDay)}/hari`}
                        </Text>
                      </View>
                      <View style={{ alignItems: "flex-end", gap: 4 }}>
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
                        {activePct > 0 ? (
                          <View style={styles.discountBadge}>
                            <Text style={styles.discountBadgeText}>
                              DISKON {activePct}%
                            </Text>
                          </View>
                        ) : null}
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
                      <Text style={[styles.itemSub, { color: "#1d4ed8" }]}>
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
                        style={styles.discountBtn}
                        onPress={() =>
                          openDiscountModal(
                            listing.id,
                            listing.name,
                            listing.pricePerDay,
                            activePct
                          )
                        }
                      >
                        <Text style={styles.discountBtnText}>
                          {activePct > 0 ? `Diskon ${activePct}%` : "Atur Diskon"}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.approveBtn}
                        onPress={async () => {
                          const res = await moderateListing(
                            listing.id,
                            "approved",
                            "Foto asli, harga & lokasi sesuai."
                          );
                          if (!res.ok) {
                            showNotice("Gagal", res.error ?? "Gagal memoderasi.");
                            return;
                          }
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
                        <Text style={styles.warnBtnText}>Catatan</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.rejectBtn}
                        onPress={async () => {
                          const res = await deleteOwnerListing(listing.id);
                          if (!res.ok) {
                            showNotice("Gagal Menghapus", res.error ?? "Tidak dapat dihapus.");
                            return;
                          }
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
                );
              })
            )}

            <Text style={[styles.sectionHeading, { marginTop: 8 }]}>
              Katalog Produk Sewakuy — Promo Diskon ({filteredCatalogProducts.length})
            </Text>
            {filteredCatalogProducts.map((prod) => {
              const activePct = itemDiscounts[prod.id] ?? 0;
              const discountedPrice =
                activePct > 0
                  ? Math.max(
                      1000,
                      Math.round((prod.pricePerDay * (100 - activePct)) / 100)
                    )
                  : prod.pricePerDay;

              return (
                <View key={prod.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{prod.name}</Text>
                      <Text style={styles.itemSub}>
                        {prod.area ?? "Sewakuy Official"} •{" "}
                        {activePct > 0
                          ? `${formatRupiah(discountedPrice)}/hari (Awal ${formatRupiah(prod.pricePerDay)})`
                          : `${formatRupiah(prod.pricePerDay)}/hari`}
                      </Text>
                    </View>
                    {activePct > 0 ? (
                      <View style={styles.discountBadge}>
                        <Text style={styles.discountBadgeText}>
                          DISKON {activePct}%
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.discountBtn}
                      onPress={() =>
                        openDiscountModal(
                          prod.id,
                          prod.name,
                          prod.pricePerDay,
                          activePct
                        )
                      }
                    >
                      <Text style={styles.discountBtnText}>
                        {activePct > 0
                          ? `Ubah Diskon (${activePct}%)`
                          : "+ Beri Diskon Promo"}
                      </Text>
                    </TouchableOpacity>
                    {activePct > 0 ? (
                      <TouchableOpacity
                        style={styles.rejectBtn}
                        onPress={() => {
                          setItemDiscount(prod.id, 0);
                          showNotice(
                            "Diskon Dihapus",
                            `Harga "${prod.name}" dikembalikan ke normal.`
                          );
                        }}
                      >
                        <Text style={styles.rejectBtnText}>Hapus Diskon</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {/* 3. Monitoring Transaksi (Penyewa & Pemilik + Batas Waktu) & Laporan */}
        {activeTab === "laporan" && (
          <View style={styles.sectionList}>
            <Text style={styles.sectionHeading}>
              Monitoring Penyewa &amp; Pemilik — Batas Pembayaran/Sewa (
              {monitoredTransactions.length})
            </Text>
            {monitoredTransactions.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.emptyText}>Belum ada transaksi sewa.</Text>
              </View>
            ) : (
              monitoredTransactions.map((tx) => {
                const dueLabel = formatLastLogin(tx.dueDateIso) ?? "-";
                const defaultWarningMsg = tx.isOverdue
                  ? `Melewati batas waktu pembayaran/pengembalian (${tx.overdueDays} hari) untuk "${tx.itemName}". Segera lunasi atau kembalikan barang untuk menghindari denda tambahan & pemblokiran akun.`
                  : `Pengingat pembayaran & jadwal pengembalian untuk "${tx.itemName}" sebelum batas waktu ${dueLabel}.`;

                return (
                  <View
                    key={tx.id}
                    style={[
                      styles.card,
                      tx.isOverdue && styles.overdueCardBorder,
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.itemTitle}>{tx.itemName}</Text>
                        <Text style={styles.itemSub}>
                          {tx.durationDays} hari •{" "}
                          {formatRupiah(tx.totalPrice)}
                          {tx.receiptNumber ? ` • ${tx.receiptNumber}` : ""}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.statusPill,
                          {
                            backgroundColor: tx.isOverdue
                              ? "#fee2e2"
                              : tx.rentalStatus === "Selesai Dikembalikan"
                                ? "#dcfce7"
                                : "#dbeafe",
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusPillText,
                            {
                              color: tx.isOverdue
                                ? "#b91c1c"
                                : tx.rentalStatus === "Selesai Dikembalikan"
                                  ? "#15803d"
                                  : "#1d4ed8",
                            },
                          ]}
                        >
                          {tx.isOverdue
                            ? `Lewat ${tx.overdueHours} Jam`
                            : tx.orderStatusLabel}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.partyBox}>
                      <Text style={styles.partyLine}>
                        <Text style={styles.partyLabel}>Penyewa: </Text>
                        {tx.renterName} ({tx.renterEmail})
                      </Text>
                      <Text style={styles.partyLine}>
                        <Text style={styles.partyLabel}>Pemilik Barang: </Text>
                        {tx.ownerName} ({tx.ownerEmail})
                      </Text>
                      <Text style={styles.partyLine}>
                        <Text style={styles.partyLabel}>Batas Waktu: </Text>
                        {dueLabel}
                        {tx.paymentMethod ? ` • ${tx.paymentMethod}` : ""}
                      </Text>
                      {tx.isDemo ? (
                        <Text style={[styles.partyLine, { color: colors.muted }]}>
                          [Data Demo — Tidak dihitung dalam omzet real]
                        </Text>
                      ) : null}
                    </View>

                    <View style={styles.actionRow}>
                      <TouchableOpacity
                        style={tx.isOverdue ? styles.rejectBtn : styles.warnBtn}
                        onPress={() =>
                          openInputModal(
                            {
                              type: "warn_email",
                              email: tx.renterEmail,
                              name: tx.renterName,
                              title: `${tx.renterName} (Penyewa)`,
                            },
                            defaultWarningMsg
                          )
                        }
                      >
                        <Text
                          style={
                            tx.isOverdue
                              ? styles.rejectBtnText
                              : styles.warnBtnText
                          }
                        >
                          {tx.isOverdue
                            ? "Peringatkan Batas Bayar"
                            : "Beri Peringatan Penyewa"}
                        </Text>
                      </TouchableOpacity>
                      {tx.rawOrder?.orderStatus === "disputed" ? (
                        <TouchableOpacity
                          style={styles.approveBtn}
                          onPress={() =>
                            void adminResolveDispute(
                              tx.id,
                              "Sengketa diselesaikan oleh Admin"
                            ).then((res) => {
                              if (res.ok) {
                                showNotice(
                                  "Sengketa Ditutup",
                                  `Pesanan ${tx.itemName} diselesaikan.`
                                );
                              } else {
                                showNotice("Gagal", res.error);
                              }
                            })
                          }
                        >
                          <Text style={styles.approveBtnText}>
                            Selesaikan Sengketa
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity
                        style={styles.linkChipBtn}
                        onPress={() =>
                          router.push({
                            pathname: "/receipt/[orderId]",
                            params: { orderId: tx.id },
                          })
                        }
                      >
                        <Text style={styles.linkChipText}>Cek Struk</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}

            <Text style={styles.sectionHeading}>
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
                        void updateReportStatus(
                          rep.id,
                          "reviewed",
                          "Laporan sedang ditinjau oleh Admin."
                        ).then((res) => {
                          if (!res.ok) showNotice("Gagal", res.error ?? "Gagal.");
                        })
                      }
                    >
                      <Text style={styles.warnBtnText}>Tinjau</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.approveBtn}
                      onPress={() =>
                        void updateReportStatus(
                          rep.id,
                          "resolved",
                          "Laporan telah ditindaklanjuti dan diselesaikan."
                        ).then((res) => {
                          if (!res.ok) showNotice("Gagal", res.error ?? "Gagal.");
                        })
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

        {/* 4. Manajemen Akun (Penyewa, Pemilik Barang & Admin) */}
        {activeTab === "akun" && (
          <View style={styles.sectionList}>
            <View style={styles.filterChipRow}>
              {(
                [
                  { id: "semua", label: "Semua" },
                  { id: "penyewa", label: "Penyewa" },
                  { id: "pemilik", label: "Pemilik" },
                  { id: "admin", label: "Admin" },
                ] as { id: AccountFilter; label: string }[]
              ).map((chip) => {
                const selected = accountFilter === chip.id;
                return (
                  <TouchableOpacity
                    key={chip.id}
                    style={[
                      styles.filterChip,
                      selected && styles.filterChipActive,
                    ]}
                    onPress={() => setAccountFilter(chip.id)}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        selected && styles.filterChipTextActive,
                      ]}
                    >
                      {chip.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.sectionHeading}>
              Daftar Akun ({filteredUsers.length})
            </Text>
            {filteredUsers.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.emptyText}>
                  Tidak ada akun yang cocok dengan filter atau pencarian.
                </Text>
              </View>
            ) : (
              filteredUsers.map((acc) => {
                const key = acc.email.trim().toLowerCase();
                const ownedCount = ownerCountByEmail.get(key) ?? 0;
                const rentedCount = renterCountByEmail.get(key) ?? 0;
                const lastLoginText = formatLastLogin(acc.last_login_at);

                return (
                  <View key={acc.email} style={styles.card}>
                    <TouchableOpacity
                      activeOpacity={acc.role === "admin" ? 1 : 0.8}
                      disabled={acc.role === "admin"}
                      onPress={() => {
                        if (acc.role !== "admin") {
                          setSelectedAccountEmail(acc.email);
                        }
                      }}
                    >
                      <View style={styles.rowBetween}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.itemTitle}>{acc.name}</Text>
                          <Text style={styles.itemSub}>
                            {acc.email}
                            {acc.role !== "admin"
                              ? ` • Peringatan: ${acc.warning_count}x`
                              : ""}
                          </Text>
                          <View style={styles.roleTagRow}>
                            {acc.role === "admin" ? (
                              <View style={styles.roleTagAdmin}>
                                <Text style={styles.roleTagAdminText}>
                                  Admin Platform
                                </Text>
                              </View>
                            ) : (
                              <>
                                <View style={styles.roleTagRenter}>
                                  <Text style={styles.roleTagRenterText}>
                                    Penyewa ({rentedCount} sewa)
                                  </Text>
                                </View>
                                {ownedCount > 0 ? (
                                  <View style={styles.roleTagOwner}>
                                    <Text style={styles.roleTagOwnerText}>
                                      Pemilik ({ownedCount} barang)
                                    </Text>
                                  </View>
                                ) : null}
                              </>
                            )}
                          </View>
                          {lastLoginText ? (
                            <Text style={styles.itemSub}>
                              Login terakhir: {lastLoginText}
                            </Text>
                          ) : null}
                        </View>
                        <View
                          style={[
                            styles.statusPill,
                            {
                              backgroundColor: acc.is_blocked
                                ? "#fee2e2"
                                : "#dcfce7",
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

                      {acc.role !== "admin" ? (
                        <View style={styles.detailTapCueRow}>
                          <Ionicons
                            name="document-text-outline"
                            size={14}
                            color="#1d4ed8"
                          />
                          <Text style={styles.detailTapCueText}>
                            Ketuk untuk lihat detail barang disewakan &amp;
                            riwayat sewa ›
                          </Text>
                        </View>
                      ) : null}
                    </TouchableOpacity>

                    {acc.last_warning_reason ? (
                      <Text style={styles.warningNoteText}>
                        Peringatan terakhir: {acc.last_warning_reason}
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
                          <Text style={styles.warnBtnText}>
                            Beri Peringatan
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={
                            acc.is_blocked
                              ? styles.approveBtn
                              : styles.rejectBtn
                          }
                          onPress={async () => {
                            const res = await toggleBlockUserAccount(acc.id);
                            if (!res.ok) {
                              showNotice("Gagal", res.error ?? "Gagal memproses blokir.");
                              return;
                            }
                            showNotice(
                              acc.is_blocked
                                ? "Akun Dipulihkan"
                                : "Akun Diblokir",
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
                );
              })
            )}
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

      {/* Modal Atur Diskon Promo Produk */}
      <Modal
        visible={discountModal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setDiscountModal(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionTitle}>Atur Diskon Promo Produk</Text>
              <Pressable onPress={() => setDiscountModal(null)}>
                <Ionicons name="close" size={22} color={colors.text} />
              </Pressable>
            </View>
            <Text style={styles.itemSub}>
              Produk: {discountModal?.name} • Harga normal:{" "}
              {discountModal ? formatRupiah(discountModal.basePrice) : "-"}/hari
            </Text>

            <View style={styles.presetRow}>
              {DISCOUNT_PRESETS.map((pct) => {
                const active = discountModal?.currentDiscount === pct;
                return (
                  <TouchableOpacity
                    key={pct}
                    style={[
                      styles.presetChip,
                      active && styles.presetChipActive,
                    ]}
                    onPress={() => handleApplyDiscount(pct)}
                  >
                    <Text
                      style={[
                        styles.presetChipText,
                        active && styles.presetChipTextActive,
                      ]}
                    >
                      {pct === 0 ? "Normal (0%)" : `${pct}%`}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.itemSub}>Atau masukkan persen kustom (1–80%):</Text>
            <TextInput
              style={styles.discountInput}
              placeholder="Contoh: 25"
              placeholderTextColor="#9ca3af"
              keyboardType="numeric"
              value={customDiscountText}
              onChangeText={setCustomDiscountText}
            />
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => {
                const parsed = Number(customDiscountText.replace(/[^0-9]/g, ""));
                if (Number.isNaN(parsed) || parsed < 0 || parsed > 80) {
                  showNotice(
                    "Diskon Tidak Valid",
                    "Masukkan angka diskon antara 0 sampai 80%."
                  );
                  return;
                }
                handleApplyDiscount(parsed);
              }}
            >
              <Text style={styles.primaryBtnText}>Terapkan Diskon</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Modal Detail Akun Pengguna (Barang Disewakan & Riwayat Sewa) */}
      <Modal
        visible={selectedAccount !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedAccountEmail(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: "86%" }]}>
            {selectedAccount ? (
              <>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sectionTitle}>
                      {selectedAccount.name}
                    </Text>
                    <Text style={styles.itemSub}>
                      {selectedAccount.email} •{" "}
                      {selectedAccount.role.toUpperCase()}
                    </Text>
                  </View>
                  <Pressable onPress={() => setSelectedAccountEmail(null)}>
                    <Ionicons name="close" size={22} color={colors.text} />
                  </Pressable>
                </View>

                <View style={styles.accountKpiRow}>
                  <View style={styles.accountKpiBox}>
                    <Text style={styles.accountKpiValue}>
                      {selectedAccountListings.length}
                    </Text>
                    <Text style={styles.accountKpiLabel}>Disewakan</Text>
                  </View>
                  <View style={styles.accountKpiBox}>
                    <Text style={styles.accountKpiValue}>
                      {selectedAccountRentals.length}
                    </Text>
                    <Text style={styles.accountKpiLabel}>Riwayat Sewa</Text>
                  </View>
                  <View style={styles.accountKpiBox}>
                    <Text
                      style={[styles.accountKpiValue, { fontSize: 12 }]}
                      numberOfLines={1}
                    >
                      {formatRupiah(selectedAccountTotalTxValue)}
                    </Text>
                    <Text style={styles.accountKpiLabel}>Nilai Transaksi</Text>
                  </View>
                </View>

                <ScrollView
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={{ gap: 12, paddingBottom: 8 }}
                >
                  {/* Bagian 1: Barang yang Disewakan (Pemilik) */}
                  <View style={{ gap: 8 }}>
                    <Text style={styles.detailSubHeading}>
                      📦 Barang yang Disewakan ({selectedAccountListings.length})
                    </Text>
                    {selectedAccountListings.length === 0 ? (
                      <View style={styles.detailEmptyBox}>
                        <Text style={styles.itemSub}>
                          Akun ini belum mengunggah barang untuk disewakan.
                        </Text>
                      </View>
                    ) : (
                      selectedAccountListings.map((item) => {
                        const pct =
                          itemDiscounts[item.id] ?? item.discountPercent ?? 0;
                        const finalPrice =
                          pct > 0
                            ? Math.max(
                                1000,
                                Math.round(
                                  (item.pricePerDay * (100 - pct)) / 100
                                )
                              )
                            : item.pricePerDay;
                        const categoryLabel =
                          getCategory(item.categoryId)?.name ?? item.categoryId;
                        const itemTxCount = monitoredTransactions.filter(
                          (tx) => tx.itemId === item.id
                        ).length;

                        return (
                          <View key={item.id} style={styles.detailItemCard}>
                            <View style={styles.detailItemTop}>
                              <TouchableOpacity
                                onPress={() =>
                                  setPreviewMedia({
                                    type: "image",
                                    uri: item.photoUri,
                                    title: item.name,
                                  })
                                }
                              >
                                <Image
                                  source={{ uri: item.photoUri }}
                                  style={styles.detailThumb}
                                />
                              </TouchableOpacity>
                              <View style={{ flex: 1, gap: 2 }}>
                                <Text style={styles.itemTitle}>
                                  {item.name}
                                </Text>
                                <Text style={styles.itemSub}>
                                  Kategori: {categoryLabel} • Status:{" "}
                                  {item.availability}
                                </Text>
                                <Text style={styles.detailPriceText}>
                                  {formatRupiah(finalPrice)}/hari
                                  {pct > 0
                                    ? ` (Diskon ${pct}% dari ${formatRupiah(item.pricePerDay)})`
                                    : ""}
                                </Text>
                              </View>
                            </View>

                            <View style={styles.detailEstimateBox}>
                              <Text style={styles.partyLine}>
                                <Text style={styles.partyLabel}>
                                  Estimasi 3 hari:{" "}
                                </Text>
                                {formatRupiah(finalPrice * 3)} •{" "}
                                <Text style={styles.partyLabel}>7 hari: </Text>
                                {formatRupiah(finalPrice * 7)}
                              </Text>
                              <Text style={styles.partyLine}>
                                <Text style={styles.partyLabel}>
                                  Total disewa:{" "}
                                </Text>
                                {itemTxCount}x transaksi
                              </Text>
                              <TouchableOpacity
                                onPress={() =>
                                  void openLocationInMaps({
                                    latitude: item.latitude,
                                    longitude: item.longitude,
                                    address: item.pickupLocation,
                                  })
                                }
                              >
                                <Text
                                  style={[styles.partyLine, { color: "#1d4ed8" }]}
                                >
                                  📍 {item.pickupLocation} (Buka Maps)
                                </Text>
                              </TouchableOpacity>
                            </View>

                            <View style={styles.actionRow}>
                              <TouchableOpacity
                                style={styles.discountBtn}
                                onPress={() => {
                                  setSelectedAccountEmail(null);
                                  openDiscountModal(
                                    item.id,
                                    item.name,
                                    item.pricePerDay,
                                    pct
                                  );
                                }}
                              >
                                <Text style={styles.discountBtnText}>
                                  {pct > 0
                                    ? `Ubah Diskon (${pct}%)`
                                    : "Atur Diskon"}
                                </Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        );
                      })
                    )}
                  </View>

                  {/* Bagian 2: Daftar Barang yang Pernah / Sedang Disewa (Penyewa) */}
                  <View style={{ gap: 8 }}>
                    <Text style={styles.detailSubHeading}>
                      🧾 Riwayat Barang yang Disewa (
                      {selectedAccountRentals.length})
                    </Text>
                    {selectedAccountRentals.length === 0 ? (
                      <View style={styles.detailEmptyBox}>
                        <Text style={styles.itemSub}>
                          Akun ini belum memiliki riwayat penyewaan barang.
                        </Text>
                      </View>
                    ) : (
                      selectedAccountRentals.map((tx) => {
                        const rentedLabel =
                          formatLastLogin(tx.rentedAt) ?? "-";
                        const dueLabel = formatLastLogin(tx.dueDateIso) ?? "-";
                        const defaultWarn = tx.isOverdue
                          ? `Melewati batas waktu pembayaran/pengembalian (${tx.overdueDays} hari) untuk "${tx.itemName}". Segera selesaikan untuk menghindari denda.`
                          : `Pengingat batas pembayaran & pengembalian untuk "${tx.itemName}" sebelum ${dueLabel}.`;

                        return (
                          <View
                            key={tx.id}
                            style={[
                              styles.detailItemCard,
                              tx.isOverdue && styles.overdueCardBorder,
                            ]}
                          >
                            <View style={styles.rowBetween}>
                              <View style={{ flex: 1 }}>
                                <Text style={styles.itemTitle}>
                                  {tx.itemName}
                                </Text>
                                <Text style={styles.itemSub}>
                                  Pemilik: {tx.ownerName}
                                  {tx.receiptNumber
                                    ? ` • ${tx.receiptNumber}`
                                    : ""}
                                </Text>
                              </View>
                              <View
                                style={[
                                  styles.statusPill,
                                  {
                                    backgroundColor: tx.isOverdue
                                      ? "#fee2e2"
                                      : tx.rentalStatus ===
                                          "Selesai Dikembalikan"
                                        ? "#dcfce7"
                                        : "#dbeafe",
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.statusPillText,
                                    {
                                      color: tx.isOverdue
                                        ? "#b91c1c"
                                        : tx.rentalStatus ===
                                            "Selesai Dikembalikan"
                                          ? "#15803d"
                                          : "#1d4ed8",
                                    },
                                  ]}
                                >
                                  {tx.isOverdue
                                    ? `Lewat ${tx.overdueDays} Hari`
                                    : tx.rentalStatus}
                                </Text>
                              </View>
                            </View>

                            <View style={styles.detailEstimateBox}>
                              <Text style={styles.partyLine}>
                                <Text style={styles.partyLabel}>
                                  Harga &amp; Durasi:{" "}
                                </Text>
                                {formatRupiah(tx.pricePerDay)}/hari ×{" "}
                                {tx.durationDays} hari ={" "}
                                <Text style={styles.partyLabel}>
                                  {formatRupiah(tx.totalPrice)}
                                </Text>
                              </Text>
                              <Text style={styles.partyLine}>
                                <Text style={styles.partyLabel}>
                                  Mulai Sewa:{" "}
                                </Text>
                                {rentedLabel}
                              </Text>
                              <Text style={styles.partyLine}>
                                <Text style={styles.partyLabel}>
                                  Estimasi / Batas Kembali:{" "}
                                </Text>
                                {dueLabel}
                              </Text>
                            </View>

                            <View style={styles.actionRow}>
                              <TouchableOpacity
                                style={
                                  tx.isOverdue
                                    ? styles.rejectBtn
                                    : styles.warnBtn
                                }
                                onPress={() => {
                                  setSelectedAccountEmail(null);
                                  openInputModal(
                                    {
                                      type: "warn_email",
                                      email: tx.renterEmail,
                                      name: tx.renterName,
                                      title: `${tx.renterName} (Penyewa)`,
                                    },
                                    defaultWarn
                                  );
                                }}
                              >
                                <Text
                                  style={
                                    tx.isOverdue
                                      ? styles.rejectBtnText
                                      : styles.warnBtnText
                                  }
                                >
                                  {tx.isOverdue
                                    ? "Peringatkan Batas Bayar"
                                    : "Beri Peringatan"}
                                </Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={styles.linkChipBtn}
                                onPress={() => {
                                  setSelectedAccountEmail(null);
                                  router.push({
                                    pathname: "/receipt/[orderId]",
                                    params: { orderId: tx.id },
                                  });
                                }}
                              >
                                <Text style={styles.linkChipText}>
                                  Cek Struk
                                </Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        );
                      })
                    )}
                  </View>
                </ScrollView>

                {selectedAccount.role !== "admin" ? (
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.warnBtn}
                      onPress={() => {
                        const acc = selectedAccount;
                        setSelectedAccountEmail(null);
                        openInputModal({
                          type: "warn_user",
                          id: acc.id,
                          title: acc.name,
                        });
                      }}
                    >
                      <Text style={styles.warnBtnText}>Beri Peringatan</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={
                        selectedAccount.is_blocked
                          ? styles.approveBtn
                          : styles.rejectBtn
                      }
                      onPress={async () => {
                        const res = await toggleBlockUserAccount(selectedAccount.id);
                        if (!res.ok) {
                          showNotice("Gagal", res.error ?? "Gagal memproses blokir.");
                          return;
                        }
                        showNotice(
                          selectedAccount.is_blocked
                            ? "Akun Dipulihkan"
                            : "Akun Diblokir",
                          `Status akun ${selectedAccount.name} kini ${selectedAccount.is_blocked ? "Aktif" : "Diblokir"}.`
                        );
                      }}
                    >
                      <Text
                        style={
                          selectedAccount.is_blocked
                            ? styles.approveBtnText
                            : styles.rejectBtnText
                        }
                      >
                        {selectedAccount.is_blocked
                          ? "Pulihkan Akun"
                          : "Blokir Akun"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </>
            ) : null}
          </View>
        </View>
      </Modal>

      {/* Modal Kotak Masuk Notifikasi Khusus Admin */}
      <Modal
        visible={showNotifModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowNotifModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: "75%" }]}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionTitle}>Notifikasi Admin</Text>
                <Text style={styles.itemSub}>
                  Ketuk notifikasi untuk langsung menuju menu terkait
                </Text>
              </View>
              <Pressable onPress={() => setShowNotifModal(false)}>
                <Ionicons name="close" size={22} color={colors.text} />
              </Pressable>
            </View>

            <FlatList
              data={notifications}
              keyExtractor={(item) => item.id}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={
                <View style={{ paddingVertical: 24, alignItems: "center" }}>
                  <Ionicons
                    name="notifications-off-outline"
                    size={36}
                    color={colors.muted}
                  />
                  <Text style={[styles.itemSub, { marginTop: 8 }]}>
                    Belum ada notifikasi masuk untuk Admin.
                  </Text>
                </View>
              }
              renderItem={({ item: notif }) => (
                <TouchableOpacity
                  style={styles.adminNotifRow}
                  onPress={() => handleOpenAdminNotif(notif)}
                  activeOpacity={0.85}
                >
                  <View style={styles.rowBetween}>
                    <Text style={[styles.itemTitle, { flex: 1 }]} numberOfLines={1}>
                      {notif.title}
                    </Text>
                    <View style={styles.linkChip}>
                      <Text style={styles.linkChipText}>{notif.status}</Text>
                    </View>
                  </View>
                  <Text style={styles.itemSub} numberOfLines={3}>
                    {notif.body || notif.itemName}
                  </Text>
                  <Text style={styles.adminNotifCta}>Ketuk untuk buka ›</Text>
                </TouchableOpacity>
              )}
            />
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
  safe: { flex: 1, backgroundColor: "#f1f5f9" },
  topConsoleBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#0f172a",
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  consoleBackBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#1e293b",
    alignItems: "center",
    justifyContent: "center",
  },
  consoleShieldBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#1e293b",
    alignItems: "center",
    justifyContent: "center",
  },
  consoleEyebrow: {
    fontSize: 10,
    fontWeight: "800",
    color: "#60a5fa",
    letterSpacing: 1.1,
  },
  consoleTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#ffffff",
    marginTop: 1,
  },
  consoleRefreshBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#1e293b",
    alignItems: "center",
    justifyContent: "center",
  },
  container: {
    padding: 16,
    paddingBottom: 40,
    gap: 14,
    maxWidth: 680,
    width: "100%",
    alignSelf: "center",
  },
  overviewCard: {
    backgroundColor: "#1e3a8a",
    borderRadius: 20,
    padding: 18,
    gap: 8,
    elevation: 4,
  },
  overviewLabel: { color: "#bfdbfe", fontSize: 12, fontWeight: "600" },
  overviewAmount: {
    color: "#ffffff",
    fontSize: 24,
    fontWeight: "800",
    marginTop: 2,
  },
  overviewSub: { color: "#dbeafe", fontSize: 12 },
  liveBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.16)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#4ade80",
  },
  liveBadgeText: { color: "#ffffff", fontSize: 11, fontWeight: "700" },
  menuGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  menuTile: {
    width: "48%",
    flexGrow: 1,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 14,
    gap: 6,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    elevation: 2,
  },
  menuTileActive: {
    backgroundColor: "#0f172a",
    borderColor: "#0f172a",
  },
  tileIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  tileCount: { fontSize: 18, fontWeight: "800" },
  tileTitle: { fontSize: 13, fontWeight: "800", marginTop: 2 },
  tileSub: { fontSize: 11 },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 44,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  searchInput: { flex: 1, fontSize: 13, color: colors.text },
  sectionHeading: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0f172a",
    marginTop: 2,
  },
  sectionList: { gap: 12 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    elevation: 2,
  },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: colors.text },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
  },
  itemTitle: { fontSize: 14, fontWeight: "700", color: "#0f172a" },
  itemSub: { fontSize: 12, color: colors.muted, marginTop: 2 },
  descText: { fontSize: 13, color: colors.text, lineHeight: 19 },
  adminActionNote: { fontSize: 12, fontWeight: "700", color: "#1d4ed8" },
  adminTagText: { fontSize: 12, fontWeight: "600", color: "#1d4ed8" },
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
    backgroundColor: "#dbeafe",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  linkChipBtn: {
    backgroundColor: "#dbeafe",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  linkChipText: { fontSize: 12, fontWeight: "700", color: "#1d4ed8" },
  discountBadge: {
    backgroundColor: "#dc2626",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  discountBadgeText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#ffffff",
  },
  discountBtn: {
    flex: 1,
    backgroundColor: "#ede9fe",
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  discountBtnText: { fontSize: 12, fontWeight: "700", color: "#6d28d9" },
  overdueCardBorder: {
    borderColor: "#fca5a5",
    backgroundColor: "#fffafa",
  },
  partyBox: {
    backgroundColor: "#f8fafc",
    borderRadius: 12,
    padding: 10,
    gap: 4,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  partyLine: { fontSize: 12, color: "#334155" },
  partyLabel: { fontWeight: "700", color: "#0f172a" },
  filterChipRow: {
    flexDirection: "row",
    gap: 8,
  },
  filterChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    alignItems: "center",
  },
  filterChipActive: {
    backgroundColor: "#0f172a",
    borderColor: "#0f172a",
  },
  filterChipText: { fontSize: 12, fontWeight: "700", color: "#475569" },
  filterChipTextActive: { color: "#ffffff" },
  roleTagRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 6,
  },
  roleTagRenter: {
    backgroundColor: "#dbeafe",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  roleTagRenterText: { fontSize: 11, fontWeight: "700", color: "#1d4ed8" },
  roleTagOwner: {
    backgroundColor: "#ffedd5",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  roleTagOwnerText: { fontSize: 11, fontWeight: "700", color: "#c2410c" },
  roleTagAdmin: {
    backgroundColor: "#e0e7ff",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  roleTagAdminText: { fontSize: 11, fontWeight: "700", color: "#4338ca" },
  warningNoteText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#b45309",
    backgroundColor: "#fffbeb",
    padding: 8,
    borderRadius: 10,
  },
  presetRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  presetChipActive: {
    backgroundColor: "#6d28d9",
    borderColor: "#6d28d9",
  },
  presetChipText: { fontSize: 12, fontWeight: "700", color: "#334155" },
  presetChipTextActive: { color: "#ffffff" },
  discountInput: {
    backgroundColor: colors.bg,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 14,
    color: colors.text,
  },
  consoleNotifBadge: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#ef4444",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  consoleNotifBadgeText: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "800",
  },
  adminNotifRow: {
    backgroundColor: "#f8fafc",
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    gap: 4,
  },
  adminNotifCta: {
    fontSize: 11,
    fontWeight: "700",
    color: "#1d4ed8",
    marginTop: 2,
  },
  detailTapCueRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  detailTapCueText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#1d4ed8",
  },
  accountKpiRow: {
    flexDirection: "row",
    gap: 8,
  },
  accountKpiBox: {
    flex: 1,
    backgroundColor: "#f1f5f9",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: "center",
  },
  accountKpiValue: {
    fontSize: 15,
    fontWeight: "800",
    color: "#0f172a",
  },
  accountKpiLabel: {
    fontSize: 10,
    fontWeight: "600",
    color: colors.muted,
    marginTop: 2,
  },
  detailSubHeading: {
    fontSize: 13,
    fontWeight: "800",
    color: "#0f172a",
  },
  detailEmptyBox: {
    backgroundColor: "#f8fafc",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  detailItemCard: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  detailItemTop: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
  },
  detailThumb: {
    width: 60,
    height: 60,
    borderRadius: 10,
    backgroundColor: "#e2e8f0",
  },
  detailPriceText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#1d4ed8",
    marginTop: 2,
  },
  detailEstimateBox: {
    backgroundColor: "#f8fafc",
    borderRadius: 10,
    padding: 8,
    gap: 3,
  },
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
    backgroundColor: "#1e3a8a",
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
