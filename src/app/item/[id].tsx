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
import { categories, formatDistance, formatRupiah, getCategory, items } from "../../constants/data";
import { fetchExternalRentalItem } from "../../constants/externalApi";
import type { CategoryId, RentalItem } from "../../constants/types";
import { useAuth } from "../../context/AuthContext";
import { useCart } from "../../context/CartContext";
import { useNotifications } from "../../context/NotificationContext";
import {
  buildPrivateChatKey,
  generateOrderKey,
  generateReceiptNumber,
  usePlatform,
  type ListingAvailability,
} from "../../context/PlatformContext";
import { createRentalOrder, useRentals } from "../../context/RentalContext";
import {
  fetchCurrentUserLocation,
  getItemLocationLabel,
  openLocationInMaps,
} from "../../lib/location";
import {
  formatRentalDate,
  notifyOwnerOfIncomingRental,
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

function buildOsmMapTileUrls(
  latitude: number,
  longitude: number,
  zoom = 15
): string[] {
  const n = 2 ** zoom;
  const xTile = Math.floor(((longitude + 180) / 360) * n);
  const latRad = (latitude * Math.PI) / 180;
  const yTile = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return [xTile - 1, xTile, xTile + 1].map(
    (x) => `https://tile.openstreetmap.org/${zoom}/${x}/${yTile}.png`
  );
}

export default function ItemDetail() {
  const router = useRouter();
  const { user } = useAuth();
  const { addOrder } = useRentals();
  const { addRentalNotification, notifications, refreshNotifications } =
    useNotifications();
  const { addToCart } = useCart();
  const {
    myListings,
    approvedListingRentalItems,
    orderExtras,
    ownerReviews,
    isCurrentUserBlocked,
    applyItemDiscount,
    saveOrderExtra,
    submitKtpVerification,
    submitReport,
    updateOwnerListing,
    deleteOwnerListing,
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
  const [showOwnerEditModal, setShowOwnerEditModal] = useState(false);
  const [editName, setEditName] = useState("");
  const [editCategory, setEditCategory] = useState<CategoryId>("elektronik");
  const [editPrice, setEditPrice] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editCoords, setEditCoords] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [editPhotoUri, setEditPhotoUri] = useState<string | null>(null);
  const [editPhotoBase64, setEditPhotoBase64] = useState<string | null>(null);
  const [editAvailability, setEditAvailability] =
    useState<ListingAvailability>("Aktif");
  const [isFetchingEditGps, setIsFetchingEditGps] = useState(false);
  const [externalRequest, setExternalRequest] = useState<{
    id: string;
    item?: RentalItem;
    error?: string;
  } | null>(null);

  // Modul 2: useRef untuk menyimpan nilai tanpa re-render
  const adjustCountRef = useRef<number>(0);

  const normalizedUserEmail = user?.email?.trim().toLowerCase() ?? "";
  const ownerListing = useMemo(
    () => myListings.find((listing) => listing.id === id),
    [myListings, id]
  );
  const isOwner = Boolean(
    ownerListing &&
      user &&
      ((ownerListing.ownerId && user.id === ownerListing.ownerId) ||
        (normalizedUserEmail &&
          ownerListing.ownerEmail.trim().toLowerCase() === normalizedUserEmail))
  );

  const ownerRentalItem = useMemo<RentalItem | undefined>(() => {
    if (!ownerListing) return undefined;
    return {
      id: ownerListing.id,
      name: ownerListing.name,
      categoryId: ownerListing.categoryId,
      pricePerDay: ownerListing.pricePerDay,
      rating: 5.0,
      area: ownerListing.pickupLocation,
      address: ownerListing.pickupLocation,
      latitude: ownerListing.latitude,
      longitude: ownerListing.longitude,
      imageSeed: ownerListing.id,
      imageUrl: ownerListing.photoUri,
      badge: `Disewakan oleh ${ownerListing.ownerName}`,
    };
  }, [ownerListing]);

  const passedItem = parseRentalItem(itemParam);
  const matchingPassedItem = passedItem?.id === id ? passedItem : null;
  const userListedItem = isOwner
    ? ownerRentalItem
    : approvedListingRentalItems.find((i) => i.id === id);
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
  const rawItem = matchingPassedItem ?? localItem ?? externalItem;
  const item = useMemo(
    () => (rawItem ? applyItemDiscount(rawItem) : undefined),
    [rawItem, applyItemDiscount]
  );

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

  useEffect(() => {
    if (isOwner) {
      void refreshNotifications();
    }
  }, [isOwner, refreshNotifications]);

  // Ringkasan permintaan sewa masuk khusus untuk pemilik barang ini
  const incomingRequests = useMemo(() => {
    if (!isOwner || !item) return [];

    type IncomingRentalSummary = {
      id: string;
      renterName: string;
      durationDays: number;
      totalPrice?: number;
      dateLabel: string;
      statusLabel: string;
    };

    const list: IncomingRentalSummary[] = [];
    const seen = new Set<string>();

    Object.values(orderExtras)
      .filter((extra) => extra.itemId === item.id || extra.itemName === item.name)
      .forEach((extra) => {
        const key = `${extra.renterName}|${extra.durationDays}|${extra.totalPrice}`;
        if (seen.has(key)) return;
        seen.add(key);
        list.push({
          id: extra.orderKey,
          renterName: extra.renterName,
          durationDays: extra.durationDays,
          totalPrice: extra.totalPrice,
          dateLabel: formatRentalDate(new Date(extra.rentedAt)),
          statusLabel: extra.rentalStatus,
        });
      });

    notifications
      .filter(
        (notif) =>
          notif.type === "incoming_order" &&
          (notif.itemId === item.id || notif.itemName === item.name)
      )
      .forEach((notif) => {
        const renter = notif.renterName ?? "Penyewa";
        const daysCount = notif.durationDays ?? 1;
        const key = `${renter}|${daysCount}|${notif.totalPrice ?? ""}`;
        if (seen.has(key)) return;
        seen.add(key);
        list.push({
          id: notif.id,
          renterName: renter,
          durationDays: daysCount,
          totalPrice: notif.totalPrice,
          dateLabel: notif.rentalDate,
          statusLabel: notif.status,
        });
      });

    return list;
  }, [isOwner, item, orderExtras, notifications]);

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

        // Kirim notifikasi & remote push ke pemilik barang (jika bukan milik sendiri)
        if (ownerListing && !isOwner) {
          void notifyOwnerOfIncomingRental({
            ownerEmail: ownerListing.ownerEmail,
            ownerPushToken: ownerListing.ownerPushToken,
            renterName,
            renterEmail,
            itemId: item.id,
            itemName: item.name,
            categoryName,
            durationDays: rentalDays,
            totalPrice,
            rentalDate,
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

  const showOwnerAlert = (title: string, message: string) => {
    if (Platform.OS === "web") {
      window.alert(`${title}\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const handleOpenOwnerEdit = () => {
    if (!ownerListing || !isOwner) return;
    if (isCurrentUserBlocked) {
      showOwnerAlert(
        "Akun Diblokir",
        "Akun yang diblokir Admin tidak dapat mengedit barang."
      );
      return;
    }
    setEditName(ownerListing.name);
    setEditCategory(ownerListing.categoryId);
    setEditPrice(String(ownerListing.pricePerDay));
    setEditLocation(ownerListing.pickupLocation);
    setEditCoords(
      typeof ownerListing.latitude === "number" &&
        typeof ownerListing.longitude === "number"
        ? {
            latitude: ownerListing.latitude,
            longitude: ownerListing.longitude,
          }
        : null
    );
    setEditPhotoUri(ownerListing.photoUri);
    setEditPhotoBase64(null);
    setEditAvailability(ownerListing.availability ?? "Aktif");
    setShowOwnerEditModal(true);
  };

  const handlePickEditPhoto = async (source: "camera" | "gallery") => {
    try {
      const perm =
        source === "camera"
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (perm.status !== "granted") {
        showOwnerAlert(
          "Izin Ditolak",
          `Aktifkan izin ${source === "camera" ? "kamera" : "galeri"} untuk mengubah foto barang.`
        );
        return;
      }

      const result =
        source === "camera"
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ["images"],
              quality: 0.45,
              base64: true,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ["images"],
              quality: 0.45,
              base64: true,
            });

      if (!result.canceled && result.assets.length > 0) {
        setEditPhotoUri(result.assets[0].uri);
        setEditPhotoBase64(result.assets[0].base64 ?? null);
      }
    } catch {
      showOwnerAlert("Gagal", "Tidak dapat mengambil foto barang.");
    }
  };

  const handleFillEditGps = async () => {
    setIsFetchingEditGps(true);
    try {
      const loc = await fetchCurrentUserLocation();
      if (loc.status === "granted") {
        setEditCoords(loc.coords);
        setEditLocation(
          loc.label ||
            `${loc.coords.latitude.toFixed(5)}, ${loc.coords.longitude.toFixed(5)}`
        );
      } else {
        showOwnerAlert("Lokasi Gagal", loc.message);
      }
    } finally {
      setIsFetchingEditGps(false);
    }
  };

  const handleSaveOwnerEdit = () => {
    if (!ownerListing || !isOwner) return;
    const parsedPrice = Number(editPrice.replace(/[^0-9]/g, ""));
    if (!editPhotoUri) {
      showOwnerAlert("Foto Wajib", "Foto barang tidak boleh kosong.");
      return;
    }
    if (!editName.trim() || !editLocation.trim() || parsedPrice <= 0) {
      showOwnerAlert(
        "Data Belum Lengkap",
        "Lengkapi nama barang, lokasi pengambilan, dan harga sewa yang valid."
      );
      return;
    }

    const updated = updateOwnerListing(ownerListing.id, {
      name: editName,
      categoryId: editCategory,
      pricePerDay: parsedPrice,
      pickupLocation: editLocation,
      latitude: editCoords?.latitude,
      longitude: editCoords?.longitude,
      photoUri: editPhotoUri,
      photoBase64: editPhotoBase64,
      availability: editAvailability,
    });

    setShowOwnerEditModal(false);
    if (updated) {
      showOwnerAlert(
        "Barang Diperbarui",
        `Perubahan pada "${editName.trim()}" berhasil disimpan.`
      );
    } else {
      showOwnerAlert(
        "Akses Ditolak",
        "Anda tidak memiliki izin untuk mengubah barang ini."
      );
    }
  };

  const handleOwnerDeleteListing = () => {
    if (!ownerListing || !isOwner) return;
    if (isCurrentUserBlocked) {
      showOwnerAlert(
        "Akun Diblokir",
        "Akun yang diblokir Admin tidak dapat menghapus barang."
      );
      return;
    }

    const performDelete = () => {
      const deleted = deleteOwnerListing(ownerListing.id);
      if (deleted) {
        showOwnerAlert(
          "Barang Dihapus",
          `"${ownerListing.name}" berhasil dihapus dari daftar barang disewakan.`
        );
        handleGoBack();
      } else {
        showOwnerAlert(
          "Akses Ditolak",
          "Anda tidak memiliki izin untuk menghapus barang ini."
        );
      }
    };

    if (Platform.OS === "web") {
      if (
        window.confirm(
          `Apakah kamu yakin ingin menghapus "${ownerListing.name}"?`
        )
      ) {
        performDelete();
      }
      return;
    }

    Alert.alert(
      "Hapus Barang",
      `Apakah kamu yakin ingin menghapus "${ownerListing.name}"?`,
      [
        { text: "Batal", style: "cancel" },
        { text: "Hapus", style: "destructive", onPress: performDelete },
      ]
    );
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
          {item.discountPercent && item.discountPercent > 0 ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                marginTop: 4,
              }}
            >
              <View
                style={{
                  backgroundColor: "#dc2626",
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 999,
                }}
              >
                <Text
                  style={{ color: "#ffffff", fontSize: 11, fontWeight: "800" }}
                >
                  PROMO DISKON {item.discountPercent}%
                </Text>
              </View>
              {item.originalPricePerDay ? (
                <Text
                  style={{
                    fontSize: 14,
                    color: colors.muted,
                    textDecorationLine: "line-through",
                    fontWeight: "600",
                  }}
                >
                  {formatRupiah(item.originalPricePerDay)}/hari
                </Text>
              ) : null}
            </View>
          ) : null}
          <Text style={[styles.price, { fontSize: 20, marginTop: 4 }]}>
            {formatRupiah(item.pricePerDay)}
            <Text style={styles.priceUnit}>/hari</Text>
          </Text>

          {/* Lokasi Barang + Preview Peta (Maps) Interaktif */}
          {(() => {
            const locationText =
              item.address ??
              getItemLocationLabel(item) ??
              item.area ??
              "Malang, Jawa Timur";
            const mapLat =
              typeof item.latitude === "number" ? item.latitude : -7.9438;
            const mapLng =
              typeof item.longitude === "number" ? item.longitude : 112.6164;
            const hasExactCoords =
              typeof item.latitude === "number" &&
              typeof item.longitude === "number";
            const tileUrls = buildOsmMapTileUrls(mapLat, mapLng, 15);

            const itemOwnerEmail = (
              ownerListing?.ownerEmail ??
              item.storeEmail ??
              "official@sewakuy.id"
            )
              .trim()
              .toLowerCase();
            const itemOwnerName =
              ownerListing?.ownerName ??
              item.storeName ??
              "Mitra Sewakuy Official";
            const itemOwnerProductCount = ownerListing
              ? myListings.filter(
                  (l) =>
                    l.status === "approved" &&
                    l.ownerEmail.trim().toLowerCase() === itemOwnerEmail
                ).length
              : item.storeEmail
                ? items.filter(
                    (p) =>
                      p.storeEmail?.trim().toLowerCase() === itemOwnerEmail
                  ).length
                : items.length;
            const matchingOwnerReviews = ownerReviews.filter(
              (r) => r.ownerEmail.trim().toLowerCase() === itemOwnerEmail
            );
            const itemOwnerRating =
              matchingOwnerReviews.length > 0
                ? matchingOwnerReviews.reduce((s, r) => s + r.rating, 0) /
                  matchingOwnerReviews.length
                : item.rating;

            return (
              <View style={{ marginTop: 12, gap: 12 }}>
                {/* Kartu Lokasi & Preview Maps */}
                <TouchableOpacity
                  style={{
                    backgroundColor: colors.card,
                    borderWidth: 1,
                    borderColor: "#fed7aa",
                    borderRadius: 18,
                    overflow: "hidden",
                  }}
                  onPress={() =>
                    void openLocationInMaps({
                      latitude: item.latitude,
                      longitude: item.longitude,
                      address: locationText,
                      preferAddress: Boolean(!ownerListing && item.storeName),
                    })
                  }
                  activeOpacity={0.9}
                >
                  <View
                    style={{
                      height: 138,
                      backgroundColor: "#e2e8f0",
                      position: "relative",
                      overflow: "hidden",
                    }}
                  >
                    <View style={{ flexDirection: "row", flex: 1 }}>
                      {tileUrls.map((tileUri) => (
                        <Image
                          key={tileUri}
                          source={{ uri: tileUri }}
                          style={{ flex: 1, height: "100%" }}
                          resizeMode="cover"
                        />
                      ))}
                    </View>
                    <View
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <View
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 18,
                          backgroundColor: "rgba(220,38,38,0.22)",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Ionicons name="location" size={26} color="#dc2626" />
                      </View>
                    </View>
                    <View
                      style={{
                        position: "absolute",
                        top: 10,
                        left: 10,
                        backgroundColor: "rgba(15,23,42,0.82)",
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 999,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                      }}
                    >
                      <Ionicons name="map-outline" size={13} color="#93c5fd" />
                      <Text
                        style={{
                          color: "#ffffff",
                          fontSize: 11,
                          fontWeight: "700",
                        }}
                      >
                        Peta Lokasi Barang
                      </Text>
                    </View>
                    <View
                      style={{
                        position: "absolute",
                        bottom: 10,
                        right: 10,
                        backgroundColor: "#1d4ed8",
                        paddingHorizontal: 11,
                        paddingVertical: 6,
                        borderRadius: 999,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                      }}
                    >
                      <Ionicons name="navigate" size={12} color="#ffffff" />
                      <Text
                        style={{
                          color: "#ffffff",
                          fontSize: 11,
                          fontWeight: "800",
                        }}
                      >
                        Buka Google Maps
                      </Text>
                    </View>
                  </View>

                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                      paddingHorizontal: 12,
                      paddingVertical: 11,
                      backgroundColor: "#fff7ed",
                    }}
                  >
                    <Ionicons name="location" size={20} color="#dc2626" />
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "800",
                          color: colors.text,
                        }}
                        numberOfLines={2}
                      >
                        {locationText}
                      </Text>
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: "600",
                          color: colors.muted,
                          marginTop: 2,
                        }}
                      >
                        {hasExactCoords
                          ? `Koordinat: ${mapLat.toFixed(4)}, ${mapLng.toFixed(4)} • Ketuk buka Maps`
                          : "Ketuk peta untuk arah lokasi di Google Maps →"}
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>

                {/* Kartu Akun Pemilik Barang (Klik -> Produk & Penilaian / Rating) */}
                <TouchableOpacity
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    backgroundColor: colors.card,
                    borderWidth: 1,
                    borderColor: "#e2e8f0",
                    borderRadius: 18,
                    padding: 13,
                  }}
                  activeOpacity={0.85}
                  onPress={() =>
                    router.push({
                      pathname: "/owner/[ownerKey]",
                      params: {
                        ownerKey: itemOwnerEmail,
                        ownerName: itemOwnerName,
                        location: locationText,
                        fromItemId: item.id,
                        fromItemName: item.name,
                      },
                    })
                  }
                >
                  <View
                    style={{
                      width: 46,
                      height: 46,
                      borderRadius: 23,
                      backgroundColor: "#fde8c4",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 19,
                        fontWeight: "800",
                        color: colors.primary,
                      }}
                    >
                      {itemOwnerName.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: "800",
                          color: colors.text,
                        }}
                        numberOfLines={1}
                      >
                        {itemOwnerName}
                      </Text>
                      <Ionicons
                        name="checkmark-circle"
                        size={15}
                        color="#1d4ed8"
                      />
                    </View>
                    <Text
                      style={{
                        fontSize: 12,
                        color: colors.muted,
                        fontWeight: "600",
                      }}
                    >
                      ★ {itemOwnerRating.toFixed(1)} ({matchingOwnerReviews.length}{" "}
                      penilaian) • {itemOwnerProductCount} produk
                    </Text>
                  </View>
                  <View
                    style={{
                      backgroundColor: "#eef2ff",
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 10,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "800",
                        color: colors.indigo,
                      }}
                    >
                      Lihat Akun ›
                    </Text>
                  </View>
                </TouchableOpacity>
              </View>
            );
          })()}

          {/* Fitur 3 & 7: Khusus Penyewa = Chat Pemilik + Laporkan; Khusus Pemilik = Mode Kelola Barang */}
          {!isOwner ? (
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
                      itemId: buildPrivateChatKey(
                        item.id,
                        normalizedUserEmail
                      ),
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
          ) : null}
        </View>

        {isOwner && ownerListing ? (
          <View style={{ marginTop: 16, gap: 14 }}>
            {/* Mode Kelola Barang Milik Anda */}
            <View
              style={{
                backgroundColor: colors.card,
                borderRadius: 18,
                padding: 16,
                gap: 10,
                borderWidth: 1,
                borderColor: "#fed7aa",
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    flex: 1,
                  }}
                >
                  <Ionicons
                    name="briefcase-outline"
                    size={20}
                    color={colors.primary}
                  />
                  <Text
                    style={{
                      fontSize: 15,
                      fontWeight: "800",
                      color: colors.text,
                    }}
                  >
                    Kelola Barang Milik Anda
                  </Text>
                </View>

                <View
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    borderRadius: 10,
                    backgroundColor:
                      ownerListing.availability === "Sedang Disewa"
                        ? "#e0e7ff"
                        : "#dcfce7",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "800",
                      color:
                        ownerListing.availability === "Sedang Disewa"
                          ? colors.indigo
                          : "#15803d",
                    }}
                  >
                    {ownerListing.availability ?? "Aktif"}
                  </Text>
                </View>
              </View>

              <Text style={{ fontSize: 12, color: colors.muted, lineHeight: 18 }}>
                Anda sedang melihat barang yang Anda sewakan sendiri. Fitur
                penyewaan (keranjang, form sewa, jaminan KTP, dan laporan)
                disembunyikan dalam mode pemilik.
              </Text>

              {ownerListing.status !== "approved" ? (
                <View
                  style={{
                    backgroundColor:
                      ownerListing.status === "rejected"
                        ? "#fee2e2"
                        : "#fef3c7",
                    borderRadius: 10,
                    padding: 10,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "700",
                      color:
                        ownerListing.status === "rejected"
                          ? "#b91c1c"
                          : colors.primary,
                    }}
                  >
                    Status Moderasi:{" "}
                    {ownerListing.status === "rejected"
                      ? "Perlu Perbaikan"
                      : "Menunggu Moderasi"}
                    {ownerListing.moderationNote
                      ? ` — ${ownerListing.moderationNote}`
                      : ""}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Ringkasan / Daftar Permintaan Sewa Masuk */}
            <View
              style={{
                backgroundColor: colors.card,
                borderRadius: 18,
                padding: 16,
                gap: 10,
                borderWidth: 1,
                borderColor: "#e5e7eb",
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Text
                  style={{
                    fontSize: 15,
                    fontWeight: "800",
                    color: colors.text,
                  }}
                >
                  Permintaan Sewa Masuk ({incomingRequests.length})
                </Text>
                <Ionicons
                  name="receipt-outline"
                  size={18}
                  color={colors.indigo}
                />
              </View>

              {incomingRequests.length === 0 ? (
                <Text style={{ fontSize: 13, color: colors.muted, lineHeight: 19 }}>
                  Belum ada permintaan sewa masuk untuk barang ini. Notifikasi
                  otomatis akan muncul saat ada penyewa yang mengajukan sewa.
                </Text>
              ) : (
                incomingRequests.map((req) => (
                  <View
                    key={req.id}
                    style={{
                      backgroundColor: colors.bg,
                      borderRadius: 12,
                      padding: 12,
                      gap: 4,
                      borderWidth: 1,
                      borderColor: "#e5e7eb",
                    }}
                  >
                    <View
                      style={{
                        flexDirection: "row",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: "700",
                          color: colors.text,
                          flex: 1,
                        }}
                      >
                        {req.renterName}
                      </Text>
                      <View
                        style={{
                          backgroundColor: "#e0e7ff",
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 8,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 10,
                            fontWeight: "700",
                            color: colors.indigo,
                          }}
                        >
                          {req.statusLabel}
                        </Text>
                      </View>
                    </View>
                    <Text style={{ fontSize: 12, color: colors.muted }}>
                      Durasi: {req.durationDays} hari • Tanggal: {req.dateLabel}
                    </Text>
                    {typeof req.totalPrice === "number" ? (
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: "800",
                          color: colors.primary,
                        }}
                      >
                        Total: {formatRupiah(req.totalPrice)}
                      </Text>
                    ) : null}
                  </View>
                ))
              )}
            </View>

            {/* Tombol Aksi Khusus Pemilik di bagian bawah */}
            <View style={{ gap: 10, marginTop: 4, marginBottom: 12 }}>
              <TouchableOpacity
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  backgroundColor: "#dcfce7",
                  paddingVertical: 13,
                  borderRadius: 14,
                }}
                onPress={() => router.push("/chats")}
                activeOpacity={0.85}
              >
                <Ionicons
                  name="chatbubbles-outline"
                  size={18}
                  color="#15803d"
                />
                <Text
                  style={{ fontSize: 14, fontWeight: "800", color: "#15803d" }}
                >
                  Lihat Chat Masuk
                </Text>
              </TouchableOpacity>

              <View style={{ flexDirection: "row", gap: 10 }}>
                <TouchableOpacity
                  style={{
                    flex: 1,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    backgroundColor: "#fde8c4",
                    paddingVertical: 13,
                    borderRadius: 14,
                  }}
                  onPress={handleOpenOwnerEdit}
                  activeOpacity={0.85}
                >
                  <Ionicons
                    name="create-outline"
                    size={18}
                    color={colors.primary}
                  />
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: "800",
                      color: colors.primary,
                    }}
                  >
                    Edit Barang
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={{
                    flex: 1,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    backgroundColor: "#fee2e2",
                    paddingVertical: 13,
                    borderRadius: 14,
                  }}
                  onPress={handleOwnerDeleteListing}
                  activeOpacity={0.85}
                >
                  <Ionicons name="trash-outline" size={18} color="#b91c1c" />
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: "800",
                      color: "#b91c1c",
                    }}
                  >
                    Hapus Barang
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        ) : (
          <>
            <View style={styles.durationCard}>
              <View style={styles.durationInfo}>
                <Text style={styles.nearName}>Durasi Sewa</Text>
                <Text style={styles.nearSub}>
                  Atur durasi sewa yang kamu butuhkan
                </Text>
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
                <Text style={[styles.price, { fontSize: 18 }]}>
                  {formatRupiah(totalPrice)}
                </Text>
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
                  <Text
                    style={{
                      fontWeight: "800",
                      color: colors.primary,
                      fontSize: 13,
                    }}
                  >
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
          </>
        )}
      </ScrollView>

      {/* Modal Edit Barang Khusus Pemilik */}
      <Modal
        visible={showOwnerEditModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowOwnerEditModal(false)}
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
              borderRadius: 22,
              padding: 20,
              width: "100%",
              maxWidth: 420,
              alignSelf: "center",
            }}
          >
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 14,
              }}
            >
              <Text
                style={{ fontSize: 17, fontWeight: "800", color: colors.text }}
              >
                Edit Barang Disewakan
              </Text>
              <Pressable onPress={() => setShowOwnerEditModal(false)}>
                <Ionicons name="close" size={22} color={colors.text} />
              </Pressable>
            </View>

            <ScrollView
              style={{ maxHeight: 440 }}
              contentContainerStyle={{ gap: 12 }}
            >
              <View>
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "700",
                    color: colors.text,
                    marginBottom: 6,
                  }}
                >
                  Foto Barang
                </Text>
                {editPhotoUri ? (
                  <Image
                    source={{ uri: editPhotoUri }}
                    style={{
                      width: "100%",
                      height: 130,
                      borderRadius: 12,
                      marginBottom: 8,
                      backgroundColor: "#e5e7eb",
                    }}
                  />
                ) : null}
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
                    onPress={() => void handlePickEditPhoto("camera")}
                  >
                    <Ionicons name="camera-outline" size={16} color="#fff" />
                    <Text
                      style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}
                    >
                      Foto Kamera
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
                    onPress={() => void handlePickEditPhoto("gallery")}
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
                      Dari Galeri
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View>
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "700",
                    color: colors.text,
                    marginBottom: 6,
                  }}
                >
                  Nama Barang
                </Text>
                <TextInput
                  style={{
                    backgroundColor: "#f3f4f6",
                    borderRadius: 12,
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    fontSize: 13,
                    color: colors.text,
                  }}
                  value={editName}
                  onChangeText={setEditName}
                  placeholder="Nama barang"
                  placeholderTextColor="#9ca3af"
                />
              </View>

              <View>
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "700",
                    color: colors.text,
                    marginBottom: 6,
                  }}
                >
                  Kategori
                </Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {categories.map((cat) => (
                    <Pressable
                      key={cat.id}
                      onPress={() => setEditCategory(cat.id)}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 10,
                        backgroundColor:
                          editCategory === cat.id ? "#fde8c4" : "#f3f4f6",
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: editCategory === cat.id ? "700" : "600",
                          color:
                            editCategory === cat.id
                              ? colors.primary
                              : colors.muted,
                        }}
                      >
                        {cat.shortName}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View>
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "700",
                    color: colors.text,
                    marginBottom: 6,
                  }}
                >
                  Harga Sewa per Hari (Rp)
                </Text>
                <TextInput
                  style={{
                    backgroundColor: "#f3f4f6",
                    borderRadius: 12,
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    fontSize: 13,
                    color: colors.text,
                  }}
                  value={editPrice}
                  onChangeText={setEditPrice}
                  keyboardType="numeric"
                  placeholder="Contoh: 150000"
                  placeholderTextColor="#9ca3af"
                />
              </View>

              <View>
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: 6,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "700",
                      color: colors.text,
                    }}
                  >
                    Lokasi Pengambilan
                  </Text>
                  <TouchableOpacity
                    onPress={() => void handleFillEditGps()}
                    disabled={isFetchingEditGps}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "700",
                        color: colors.indigo,
                      }}
                    >
                      {isFetchingEditGps ? "Mencari GPS..." : "Ambil Lokasi GPS"}
                    </Text>
                  </TouchableOpacity>
                </View>
                <TextInput
                  style={{
                    backgroundColor: "#f3f4f6",
                    borderRadius: 12,
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    fontSize: 13,
                    color: colors.text,
                  }}
                  value={editLocation}
                  onChangeText={setEditLocation}
                  placeholder="Lokasi pengambilan"
                  placeholderTextColor="#9ca3af"
                />
              </View>

              <View>
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "700",
                    color: colors.text,
                    marginBottom: 6,
                  }}
                >
                  Status Ketersediaan
                </Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {(["Aktif", "Sedang Disewa"] as const).map((statusVal) => (
                    <Pressable
                      key={statusVal}
                      onPress={() => setEditAvailability(statusVal)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 7,
                        borderRadius: 10,
                        backgroundColor:
                          editAvailability === statusVal
                            ? "#fde8c4"
                            : "#f3f4f6",
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight:
                            editAvailability === statusVal ? "700" : "600",
                          color:
                            editAvailability === statusVal
                              ? colors.primary
                              : colors.muted,
                        }}
                      >
                        {statusVal}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <TouchableOpacity
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  backgroundColor: colors.primary,
                  borderRadius: 14,
                  paddingVertical: 13,
                  marginTop: 4,
                }}
                onPress={handleSaveOwnerEdit}
              >
                <Ionicons
                  name="checkmark-circle-outline"
                  size={18}
                  color="#fff"
                />
                <Text
                  style={{ color: "#fff", fontSize: 15, fontWeight: "700" }}
                >
                  Simpan Perubahan
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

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