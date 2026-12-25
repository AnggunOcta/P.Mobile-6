import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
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
import { formatDistance, formatRupiah, getCategory, items } from "../../constants/data";
import { fetchExternalRentalItem } from "../../constants/externalApi";
import type { CategoryId, RentalItem } from "../../constants/types";
import { useAuth } from "../../context/AuthContext";
import { useCart } from "../../context/CartContext";
import { useFavorites } from "../../context/FavoriteContext";
import { useNotifications } from "../../context/NotificationContext";
import {
  generateOrderKey,
  generateReceiptNumber,
  usePlatform,
} from "../../context/PlatformContext";
import { createRentalOrder, useRentals } from "../../context/RentalContext";
import { getItemLocationLabel, openLocationInMaps } from "../../lib/location";
import {
  formatRentalDate,
  requestNotificationPermission,
  sendRentalSuccessNotification,
} from "../../lib/notifications";
import { colors, styles } from "../../theme/styles";

const categoryIds: CategoryId[] = ["elektronik", "fashion", "outdoor", "aksesoris", "acara"];

function isCategoryId(value: string): value is CategoryId {
  return categoryIds.some((categoryId) => categoryId === value);
}

function isRentalItem(value: unknown): value is RentalItem {
  if (
    typeof value !== "object" ||
    value === null ||
    !("id" in value) ||
    typeof value.id !== "string" ||
    !("name" in value) ||
    typeof value.name !== "string" ||
    !("categoryId" in value) ||
    typeof value.categoryId !== "string" ||
    !isCategoryId(value.categoryId) ||
    !("pricePerDay" in value) ||
    typeof value.pricePerDay !== "number" ||
    !("rating" in value) ||
    typeof value.rating !== "number" ||
    !("imageSeed" in value) ||
    typeof value.imageSeed !== "string"
  ) {
    return false;
  }
  //mahasiswa-device.
  return (
    (!("distanceKm" in value) || value.distanceKm === undefined || typeof value.distanceKm === "number") &&
    (!("area" in value) || value.area === undefined || typeof value.area === "string") &&
    (!("imageUrl" in value) || value.imageUrl === undefined || typeof value.imageUrl === "string") &&
    (!("badge" in value) || value.badge === undefined || typeof value.badge === "string")
  );
}

function parseRentalItem(value: string | string[] | undefined): RentalItem | null {
  if (typeof value !== "string") return null;

  try {
    const parsed: unknown = JSON.parse(value);
    return isRentalItem(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

const REPORT_REASONS = [
  "Barang tidak sesuai foto",
  "Pemilik tidak merespons",
  "Harga atau lokasi tidak sesuai",
  "Indikasi pelanggaran / penipuan",
];

export default function ItemDetail() {
  const router = useRouter();
  const { user } = useAuth();
  const { addOrder } = useRentals();
  const { isFavorite, toggleFavorite } = useFavorites();
  const { addRentalNotification } = useNotifications();
  const { addToCart } = useCart();
  const {
    approvedListingRentalItems,
    isCurrentUserBlocked,
    saveOrderExtra,
    submitKtpVerification,
    submitReport,
  } = usePlatform();

  // Modul 2: useLocalSearchParams untuk mengambil parameter URL aktif
  const { id, days, item: itemParam } = useLocalSearchParams<{
    id: string;
    days?: string;
    item?: string;
  }>();

  // Modul 2: useState untuk state re-render
  const [rentalDays, setRentalDays] = useState<number>(Number(days) || 1);
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [selfieKtpUri, setSelfieKtpUri] = useState<string | null>(null);
  const [showQrisModal, setShowQrisModal] = useState(false);
  const [qrisReferenceCode, setQrisReferenceCode] = useState("");
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [previewMedia, setPreviewMedia] = useState<MediaPreviewTarget>(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportDesc, setReportDesc] = useState("");
  const [externalRequest, setExternalRequest] = useState<{
    id: string;
    item?: RentalItem;
    error?: string;
  } | null>(null);

  // Modul 2: useRef untuk menyimpan nilai tanpa re-render
  const adjustCountRef = useRef<number>(0);

  const passedItem = parseRentalItem(itemParam);
  const matchingPassedItem = passedItem?.id === id ? passedItem : null;
  const userListedItem = approvedListingRentalItems.find((i) => i.id === id);
  const localItem = userListedItem ?? items.find((i) => i.id === id);
  const isExternalApiRoute = typeof id === "string" && id.startsWith("api-");
  const externalProductId = isExternalApiRoute ? Number(id.slice(4)) : NaN;
  const hasValidExternalProductId = Number.isInteger(externalProductId) && externalProductId > 0;
  const matchingExternalRequest = externalRequest?.id === id ? externalRequest : null;
  const externalItem = matchingExternalRequest?.item;
  const externalItemError = matchingPassedItem || localItem
    ? null
    : hasValidExternalProductId
      ? matchingExternalRequest?.error
      : isExternalApiRoute
        ? "ID produk dari External API tidak valid."
        : null;
  const externalItemLoading =
    !matchingPassedItem &&
    !localItem &&
    isExternalApiRoute &&
    hasValidExternalProductId &&
    matchingExternalRequest === null;
  const item = matchingPassedItem ?? localItem ?? externalItem;

  // Modul 3: Mengambil detail dari External API untuk produk yang berasal dari katalog API.
  useEffect(() => {
    if (matchingPassedItem || localItem || !isExternalApiRoute || !hasValidExternalProductId) return;

    let isActive = true;
    fetchExternalRentalItem(externalProductId)
      .then((result) => {
        if (isActive) setExternalRequest({ id, item: result });
      })
      .catch((error: unknown) => {
        if (isActive) {
          setExternalRequest({
            id,
            error: error instanceof Error ? error.message : "Gagal mengambil detail produk.",
          });
        }
      });

    return () => {
      isActive = false;
    };
  }, [id, matchingPassedItem, localItem, isExternalApiRoute, hasValidExternalProductId, externalProductId]);

  // Modul 2: useEffect untuk side effect saat state rentalDays berubah
  useEffect(() => {
    // Modul 2: router.setParams untuk mengubah parameter URL aktif tanpa pindah halaman
    router.setParams({ days: String(rentalDays) });
  }, [rentalDays, router]);

  // Modul 2: useMemo untuk memoize hasil perhitungan harga
  const totalPrice = useMemo(() => {
    if (!item) return 0;
    return item.pricePerDay * rentalDays;
  }, [item, rentalDays]);

  // Modul 2: canGoBack() & back() untuk navigasi aman
  const handleGoBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/"); // Modul 2: replace fallback
    }
  };

  if (!item) {
    return (
      <SafeAreaView style={styles.safe}>
        <Stack.Screen options={{ title: externalItemLoading ? "Memuat Produk" : "Tidak Ditemukan", headerShown: true }} />
        <View style={styles.empty}>
          <Ionicons
            name={externalItemLoading ? "cloud-download-outline" : "alert-circle-outline"}
            size={40}
            color={colors.muted}
          />
          <Text style={styles.emptyText}>
            {externalItemLoading ? "Mengambil produk dari External API..." : externalItemError ?? "Barang tidak ditemukan"}
          </Text>
          <Pressable style={[styles.bannerBtn, { marginTop: 12 }]} onPress={handleGoBack}>
            <Text style={styles.bannerBtnText}>Kembali ke Beranda</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const category = getCategory(item.categoryId);

  const handleChangeDays = (delta: number) => {
    adjustCountRef.current += 1;
    setRentalDays((prev) => Math.max(1, prev + delta));
  };

  const requireAuthenticatedUser = (actionLabel: string): boolean => {
    if (user) return true;
    if (Platform.OS === "web") {
      window.alert(`Silakan login terlebih dahulu untuk ${actionLabel}.`);
      router.push("/(auth)/login");
    } else {
      Alert.alert(
        "Login Diperlukan",
        `Silakan masuk ke akun Sewakuy terlebih dahulu untuk ${actionLabel}.`,
        [
          { text: "Login Sekarang", onPress: () => router.push("/(auth)/login") },
          { text: "Batal", style: "cancel" },
        ]
      );
    }
    return false;
  };

  const handleAddToCart = () => {
    if (!item) return;
    if (!requireAuthenticatedUser("menambahkan barang ke keranjang")) return;
    if (isCurrentUserBlocked) {
      const msg =
        "Akun Anda sedang diblokir oleh Admin Platform dan tidak dapat melakukan transaksi.";
      if (Platform.OS === "web") {
        window.alert(msg);
      } else {
        Alert.alert("Akun Diblokir", msg);
      }
      return;
    }
    addToCart(item, category?.name ?? "Kategori lainnya", rentalDays);
    if (Platform.OS === "web") {
      alert(`${item.name} berhasil ditambahkan ke Keranjang!`);
    } else {
      Alert.alert(
        "Berhasil",
        `${item.name} berhasil ditambahkan ke Keranjang.`,
        [
          {
            text: "Lihat Keranjang",
            onPress: () => router.push("/(tabs)/keranjang"),
          },
          { text: "Lanjut", style: "cancel" },
        ]
      );
    }
  };

  const handlePickSelfieKtp = async (source: "camera" | "gallery") => {
    try {
      const perm =
        source === "camera"
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (perm.status !== "granted") {
        const msg = `Aktifkan izin ${source === "camera" ? "kamera" : "galeri"} untuk mengunggah foto diri bersama KTP.`;
        if (Platform.OS === "web") {
          window.alert(msg);
        } else {
          Alert.alert("Izin Ditolak", msg);
        }
        return;
      }

      const result =
        source === "camera"
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ["images"],
              quality: 0.7,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ["images"],
              quality: 0.7,
            });

      if (!result.canceled && result.assets.length > 0) {
        setSelfieKtpUri(result.assets[0].uri);
      }
    } catch {
      const msg = "Gagal mengambil foto selfie + KTP.";
      if (Platform.OS === "web") {
        window.alert(msg);
      } else {
        Alert.alert("Gagal", msg);
      }
    }
  };

  const handleSubmitItemReport = () => {
    if (!item) return;
    submitReport({
      targetType: "item",
      targetId: item.id,
      targetName: item.name,
      reason: reportReason,
      description:
        reportDesc.trim() || `Laporan pengguna terkait barang ${item.name}.`,
    });
    setReportDesc("");
    setShowReportModal(false);
    const msg =
      "Laporan Anda telah dikirim ke Dashboard Admin untuk ditinjau.";
    if (Platform.OS === "web") {
      window.alert(msg);
    } else {
      Alert.alert("Laporan Terkirim", msg);
    }
  };

  const handleConfirmRent = () => {
    if (!item) return;
    if (!requireAuthenticatedUser("menyewa barang")) return;

    if (isCurrentUserBlocked) {
      const msg =
        "Akun Anda sedang diblokir oleh Admin Platform karena pelanggaran aturan dan tidak dapat melakukan penyewaan.";
      if (Platform.OS === "web") {
        window.alert(msg);
      } else {
        Alert.alert("Akun Diblokir", msg);
      }
      return;
    }

    if (!agreedTerms) {
      const msg =
        "Anda wajib membaca dan mencentang persetujuan syarat peminjaman serta ketentuan denda terlebih dahulu.";
      if (Platform.OS === "web") {
        window.alert(msg);
      } else {
        Alert.alert("Persetujuan Diperlukan", msg);
      }
      return;
    }

    if (!selfieKtpUri) {
      const msg =
        "Unggah foto diri (selfie) bersama KTP sebagai jaminan identitas sebelum pesanan diproses.";
      if (Platform.OS === "web") {
        window.alert(msg);
      } else {
        Alert.alert("Jaminan KTP Wajib", msg);
      }
      return;
    }

    setQrisReferenceCode(generateReceiptNumber());
    setShowQrisModal(true);
  };

  const handleConfirmQrisPaid = async () => {
    if (!item || !selfieKtpUri) return;
    setIsProcessingPayment(true);
    try {
      const categoryName = category?.name ?? "Kategori lainnya";
      const createdOrderId = await addOrder(
        createRentalOrder(item, categoryName, rentalDays)
      );

      const receiptOrderKey = createdOrderId ?? generateOrderKey();
      const receiptNumber = qrisReferenceCode || generateReceiptNumber();
      const renterName =
        user?.user_metadata?.full_name ||
        user?.email?.split("@")[0] ||
        "Pengguna";
      const renterEmail = user?.email || "pengguna@sewakuy.id";

      saveOrderExtra({
        orderKey: receiptOrderKey,
        receiptNumber,
        itemId: item.id,
        itemName: item.name,
        categoryName,
        renterName,
        renterEmail,
        durationDays: rentalDays,
        pricePerDay: item.pricePerDay,
        totalPrice,
        rentedAt: new Date().toISOString(),
        agreedTerms: true,
        paymentMethod: "QRIS (Lunas)",
        selfieKtpUri,
        rentalStatus: "Sedang Disewa",
      });

      submitKtpVerification({
        orderId: receiptOrderKey,
        itemName: item.name,
        selfieKtpUri,
      });

      if (createdOrderId) {
        const rentalDate = formatRentalDate();
        addRentalNotification({
          itemName: item.name,
          categoryName,
          rentalDate,
          status: "Lunas via QRIS",
        });

        const granted = await requestNotificationPermission();
        if (granted) {
          await sendRentalSuccessNotification({
            itemName: item.name,
            categoryName,
            rentalDate,
            status: "Lunas via QRIS",
          });
        }
      }

      setShowQrisModal(false);

      if (Platform.OS === "web") {
        alert(
          `Pembayaran QRIS berhasil!\nNo. Bukti Sewa: ${receiptNumber}`
        );
        router.replace("/(tabs)/sewa-saya");
      } else {
        Alert.alert(
          "Pembayaran QRIS Berhasil",
          `${item.name} berhasil dipesan.\nNo. Bukti Sewa: ${receiptNumber}\nTotal: ${formatRupiah(totalPrice)} (QRIS Lunas)`,
          [
            {
              text: "Ke Pesanan Saya",
              onPress: () => router.replace("/(tabs)/sewa-saya"),
            },
            {
              text: "Lihat Bukti Sewa",
              onPress: () =>
                router.push({
                  pathname: "/receipt/[orderId]",
                  params: { orderId: receiptOrderKey },
                }),
            },
          ]
        );
      }
    } finally {
      setIsProcessingPayment(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["bottom"]}>
      {/* Modul 2: Stack.Screen kustomisasi header dinamis */}
      <Stack.Screen
        options={{
          headerShown: true,
          title: item.name,
          headerLeft: () => (
            <Pressable onPress={handleGoBack} style={{ marginRight: 12 }}>
              <Ionicons name="arrow-back" size={24} color={colors.text} />
            </Pressable>
          ),
          headerRight: () => {
            const isFav = isFavorite(item.id);
            return (
              <Pressable onPress={() => toggleFavorite(item)}>
                <Ionicons
                  name={isFav ? "heart" : "heart-outline"}
                  size={24}
                  color={isFav ? "#ef4444" : colors.text}
                />
              </Pressable>
            );
          },
        }}
      />

      <ScrollView style={styles.wrapper} contentContainerStyle={styles.listContent}>
        <Pressable
          onPress={() =>
            setPreviewMedia({
              type: "image",
              uri:
                item.imageUrl ??
                `https://picsum.photos/seed/${item.imageSeed}/600/400`,
              title: item.name,
            })
          }
        >
          <Image
            source={{
              uri:
                item.imageUrl ??
                `https://picsum.photos/seed/${item.imageSeed}/600/400`,
            }}
            style={[
              styles.cardImage,
              { height: 240, borderRadius: 16, marginTop: 12 },
            ]}
          />
        </Pressable>

        <View style={{ marginTop: 16, gap: 6 }}>
          <Text style={styles.nearCategory}>{category?.name.toUpperCase()}</Text>
          <Text style={styles.greeting}>{item.name}</Text>
          <Text style={styles.nearSub}>
            {item.distanceKm !== undefined && item.area
              ? `${formatDistance(item.distanceKm)} • ${item.area} • `
              : ""}
            ★ {item.rating.toFixed(1)}
          </Text>
          <Text style={[styles.price, { fontSize: 20, marginTop: 4 }]}>
            {formatRupiah(item.pricePerDay)}
            <Text style={styles.priceUnit}>/hari</Text>
          </Text>

          {/* Klik Lokasi Barang -> Buka Google Maps Otomatis */}
          <TouchableOpacity
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              marginTop: 10,
              backgroundColor: "#fff7ed",
              borderWidth: 1,
              borderColor: "#fed7aa",
              borderRadius: 14,
              paddingHorizontal: 12,
              paddingVertical: 10,
            }}
            onPress={() =>
              void openLocationInMaps({
                latitude: item.latitude,
                longitude: item.longitude,
                address: item.address ?? getItemLocationLabel(item) ?? item.area,
              })
            }
            activeOpacity={0.85}
          >
            <Ionicons name="location" size={20} color="#dc2626" />
            <View style={{ flex: 1 }}>
              <Text
                style={{ fontSize: 12, fontWeight: "700", color: colors.text }}
                numberOfLines={2}
              >
                {item.address ?? getItemLocationLabel(item) ?? "Lokasi Pemilik Barang"}
              </Text>
              <Text style={{ fontSize: 11, fontWeight: "700", color: colors.indigo }}>
                Ketuk untuk buka Google Maps otomatis →
              </Text>
            </View>
          </TouchableOpacity>

          {/* Fitur 3 & 7: Chat + Shareloc Pemilik & Laporkan Barang */}
          <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
            <TouchableOpacity
              style={{
                flex: 1,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                backgroundColor: "#eef2ff",
                paddingVertical: 11,
                borderRadius: 14,
              }}
              onPress={() => {
                if (!requireAuthenticatedUser("menghubungi pemilik barang")) {
                  return;
                }
                router.push({
                  pathname: "/chat/[itemId]",
                  params: {
                    itemId: item.id,
                    itemName: item.name,
                    area: item.area ?? "Malang",
                  },
                });
              }}
            >
              <Ionicons
                name="chatbubble-ellipses-outline"
                size={18}
                color={colors.indigo}
              />
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: "700",
                  color: colors.indigo,
                }}
              >
                Chat &amp; Shareloc
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 5,
                backgroundColor: "#fee2e2",
                paddingHorizontal: 14,
                paddingVertical: 11,
                borderRadius: 14,
              }}
              onPress={() => {
                if (!requireAuthenticatedUser("melaporkan barang")) return;
                setShowReportModal(true);
              }}
            >
              <Ionicons name="flag-outline" size={16} color="#b91c1c" />
              <Text
                style={{ fontSize: 13, fontWeight: "700", color: "#b91c1c" }}
              >
                Laporkan
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.durationCard}>
          <View style={styles.durationInfo}>
            <Text style={styles.nearName}>Durasi Sewa</Text>
            <Text style={styles.nearSub}>Atur durasi sewa yang kamu butuhkan</Text>
          </View>

          <View style={styles.durationControls}>
            <Pressable
              style={styles.durationControlButton}
              onPress={() => handleChangeDays(-1)}
              accessibilityRole="button"
              accessibilityLabel="Kurangi durasi sewa"
            >
              <Ionicons name="remove" size={20} color={colors.text} />
            </Pressable>
            <Text style={styles.durationValue}>{rentalDays} Hari</Text>
            <Pressable
              style={styles.durationControlButton}
              onPress={() => handleChangeDays(1)}
              accessibilityRole="button"
              accessibilityLabel="Tambah durasi sewa"
            >
              <Ionicons name="add" size={20} color={colors.text} />
            </Pressable>
          </View>
        </View>

        {/* Fitur 4: Persyaratan Peminjaman, Ketentuan Denda & Jaminan Selfie KTP */}
        <View
          style={{
            marginTop: 16,
            backgroundColor: colors.card,
            borderRadius: 18,
            padding: 16,
            gap: 10,
            borderWidth: 1,
            borderColor: "#e5e7eb",
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Ionicons
              name="document-text-outline"
              size={20}
              color={colors.primary}
            />
            <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>
              Syarat Peminjaman &amp; Ketentuan Denda
            </Text>
          </View>

          <View
            style={{
              backgroundColor: "#fffbeb",
              borderRadius: 12,
              padding: 12,
              gap: 6,
              borderWidth: 1,
              borderColor: "#fde68a",
            }}
          >
            <Text style={{ fontSize: 12, color: colors.text, lineHeight: 18 }}>
              • <Text style={{ fontWeight: "700" }}>Denda Keterlambatan:</Text>{" "}
              Rp 25.000/jam keterlambatan pengembalian (lewat 6 jam dikenakan
              100% tarif sewa harian).
            </Text>
            <Text style={{ fontSize: 12, color: colors.text, lineHeight: 18 }}>
              • <Text style={{ fontWeight: "700" }}>Denda Kerusakan / Hilang:</Text>{" "}
              Biaya perbaikan ditanggung penyewa; kerusakan berat/hilang wajib
              ganti rugi sesuai nilai barang.
            </Text>
            <Text style={{ fontSize: 12, color: colors.text, lineHeight: 18 }}>
              • <Text style={{ fontWeight: "700" }}>Dokumentasi Video:</Text>{" "}
              Wajib kirim video kondisi akhir saat pengembalian barang.
            </Text>
          </View>

          {/* Checkbox Persetujuan */}
          <Pressable
            onPress={() => setAgreedTerms((prev) => !prev)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingVertical: 4,
            }}
          >
            <Ionicons
              name={agreedTerms ? "checkbox" : "square-outline"}
              size={22}
              color={agreedTerms ? colors.primary : colors.muted}
            />
            <Text
              style={{
                flex: 1,
                fontSize: 12,
                fontWeight: "600",
                color: colors.text,
                lineHeight: 17,
              }}
            >
              Saya telah membaca dan menyetujui syarat peminjaman serta
              ketentuan denda keterlambatan &amp; kerusakan.
            </Text>
          </Pressable>

          {/* Tepat di bawah persetujuan: Unggah Foto Diri (Selfie) + KTP */}
          <View
            style={{
              borderTopWidth: 1,
              borderTopColor: "#f1f5f9",
              paddingTop: 12,
              gap: 8,
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>
              Jaminan Identitas: Foto Diri (Selfie) + KTP (Wajib)
            </Text>

            {selfieKtpUri ? (
              <View style={{ gap: 6 }}>
                <Pressable
                  onPress={() =>
                    setPreviewMedia({
                      type: "image",
                      uri: selfieKtpUri,
                      title: "Foto Selfie + KTP",
                    })
                  }
                >
                  <Image
                    source={{ uri: selfieKtpUri }}
                    style={{
                      width: "100%",
                      height: 150,
                      borderRadius: 12,
                      backgroundColor: "#e5e7eb",
                    }}
                  />
                </Pressable>
                <Text
                  style={{ fontSize: 12, fontWeight: "700", color: "#15803d" }}
                >
                  ✓ Foto selfie + KTP siap (ketuk foto untuk perbesar)
                </Text>
              </View>
            ) : (
              <Text style={{ fontSize: 12, color: colors.muted }}>
                Unggah foto diri memegang KTP dengan jelas agar pesanan dapat
                diproses.
              </Text>
            )}

            <View style={{ flexDirection: "row", gap: 8 }}>
              <TouchableOpacity
                style={{
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  backgroundColor: colors.primary,
                  paddingVertical: 10,
                  borderRadius: 12,
                }}
                onPress={() => void handlePickSelfieKtp("camera")}
              >
                <Ionicons name="camera-outline" size={16} color="#fff" />
                <Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>
                  Ambil Selfie KTP
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  backgroundColor: "#fde8c4",
                  paddingVertical: 10,
                  borderRadius: 12,
                }}
                onPress={() => void handlePickSelfieKtp("gallery")}
              >
                <Ionicons
                  name="images-outline"
                  size={16}
                  color={colors.primary}
                />
                <Text
                  style={{
                    color: colors.primary,
                    fontSize: 12,
                    fontWeight: "700",
                  }}
                >
                  Pilih Galeri
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {isCurrentUserBlocked ? (
          <View
            style={{
              marginTop: 14,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              backgroundColor: "#fee2e2",
              borderRadius: 14,
              padding: 12,
            }}
          >
            <Ionicons name="ban" size={18} color="#b91c1c" />
            <Text
              style={{
                flex: 1,
                fontSize: 12,
                fontWeight: "700",
                color: "#b91c1c",
              }}
            >
              Akun Anda diblokir oleh Admin. Tombol transaksi sewa dinonaktifkan.
            </Text>
          </View>
        ) : null}

        <View style={[styles.guarantee, { marginTop: 16, alignItems: "center" }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.nearSub}>Total Estimasi Biaya</Text>
            <Text style={[styles.price, { fontSize: 18 }]}>{formatRupiah(totalPrice)}</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Pressable
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                backgroundColor: "#fff",
                borderWidth: 1.5,
                borderColor: colors.accent,
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderRadius: 18,
                opacity: isCurrentUserBlocked ? 0.45 : 1,
              }}
              onPress={handleAddToCart}
              disabled={isCurrentUserBlocked}
              accessibilityRole="button"
              accessibilityLabel="Tambah ke Keranjang"
            >
              <Ionicons name="cart-outline" size={16} color={colors.primary} />
              <Text style={{ fontWeight: "800", color: colors.primary, fontSize: 13 }}>
                + Keranjang
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.ctaBtn,
                {
                  paddingHorizontal: 18,
                  opacity: isCurrentUserBlocked ? 0.45 : 1,
                },
              ]}
              onPress={handleConfirmRent}
              disabled={isCurrentUserBlocked}
              accessibilityRole="button"
              accessibilityLabel="Sewa Sekarang"
            >
              <Text style={styles.ctaBtnText}>Sewa</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>

      {/* Modal Pelaporan Barang Bermasalah (Fitur 7) */}
      <Modal
        visible={showReportModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowReportModal(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.5)",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <View
            style={{
              backgroundColor: colors.card,
              borderRadius: 20,
              padding: 20,
              gap: 12,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <Text style={{ fontSize: 17, fontWeight: "800", color: colors.text }}>
                Laporkan Barang
              </Text>
              <Pressable onPress={() => setShowReportModal(false)}>
                <Ionicons name="close" size={22} color={colors.text} />
              </Pressable>
            </View>

            <View style={{ gap: 6 }}>
              {REPORT_REASONS.map((reason) => {
                const selected = reportReason === reason;
                return (
                  <Pressable
                    key={reason}
                    onPress={() => setReportReason(reason)}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                      padding: 10,
                      borderRadius: 12,
                      backgroundColor: selected ? "#fee2e2" : colors.bg,
                    }}
                  >
                    <Ionicons
                      name={selected ? "radio-button-on" : "radio-button-off"}
                      size={18}
                      color={selected ? "#b91c1c" : colors.muted}
                    />
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: selected ? "700" : "500",
                        color: colors.text,
                      }}
                    >
                      {reason}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <TextInput
              style={{
                backgroundColor: colors.bg,
                borderRadius: 12,
                padding: 12,
                minHeight: 72,
                textAlignVertical: "top",
                fontSize: 13,
                color: colors.text,
              }}
              placeholder="Jelaskan detail masalah (opsional)..."
              placeholderTextColor="#9ca3af"
              multiline
              value={reportDesc}
              onChangeText={setReportDesc}
            />

            <TouchableOpacity
              style={{
                backgroundColor: "#b91c1c",
                paddingVertical: 12,
                borderRadius: 12,
                alignItems: "center",
              }}
              onPress={handleSubmitItemReport}
            >
              <Text style={{ color: "#fff", fontWeight: "700", fontSize: 14 }}>
                Kirim Laporan ke Admin
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <QrisPaymentModal
        visible={showQrisModal}
        itemName={item.name}
        totalPrice={totalPrice}
        referenceCode={qrisReferenceCode}
        isSubmitting={isProcessingPayment}
        onCancel={() => setShowQrisModal(false)}
        onConfirmPaid={() => void handleConfirmQrisPaid()}
      />

      <MediaPreviewModal
        media={previewMedia}
        onClose={() => setPreviewMedia(null)}
      />
    </SafeAreaView>
  );
}