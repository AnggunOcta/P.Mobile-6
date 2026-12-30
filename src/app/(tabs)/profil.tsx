import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useState } from "react";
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
import { categories, formatRupiah } from "../../constants/data";
import type { CategoryId } from "../../constants/types";
import { useAuth } from "../../context/AuthContext";
import { useNotifications } from "../../context/NotificationContext";
import {
  parseChatThreadKey,
  usePlatform,
  type ListingAvailability,
  type OwnerListing,
} from "../../context/PlatformContext";
import { useProfileMedia } from "../../context/ProfileMediaContext";
import {
  fetchCurrentUserLocation,
  openLocationInMaps,
} from "../../lib/location";
import { colors } from "../../theme/styles";

// Fungsi Document Picker tetap tersedia untuk kebutuhan unggah dokumen jaminan
export async function pickVerificationDocument(): Promise<DocumentPicker.DocumentPickerAsset | null> {
  const result = await DocumentPicker.getDocumentAsync({
    copyToCacheDirectory: true,
  });

  if (!result.canceled && result.assets.length > 0) {
    return result.assets[0];
  }
  return null;
}

export default function Profil() {
  const { user, isAdmin, signOut } = useAuth();
  const { profilePhotoUri, setProfilePhotoUri } = useProfileMedia();
  const { notifications } = useNotifications();
  const {
    myListings,
    myOwnListings,
    verifications,
    reports,
    managedUsers,
    currentUserAccount,
    isCurrentUserBlocked,
    addOwnerListing,
    updateOwnerListing,
    deleteOwnerListing,
  } = usePlatform();
  const router = useRouter();

  // State izin akses galeri (muncul saat tombol "Pilih Galeri" diklik)
  const [hasGalleryAccess, setHasGalleryAccess] = useState(false);
  const [showGalleryPermissionModal, setShowGalleryPermissionModal] =
    useState(false);

  // State modal tambah & edit barang yang disewakan (Pengguna sebagai Pemilik Barang)
  const [showAddListingModal, setShowAddListingModal] = useState(false);
  const [editingListingId, setEditingListingId] = useState<string | null>(null);
  const [listingName, setListingName] = useState("");
  const [listingCategory, setListingCategory] =
    useState<CategoryId>("elektronik");
  const [listingPrice, setListingPrice] = useState("");
  const [listingLocation, setListingLocation] = useState("");
  const [listingCoords, setListingCoords] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [listingPhotoUri, setListingPhotoUri] = useState<string | null>(null);
  const [listingPhotoBase64, setListingPhotoBase64] = useState<string | null>(
    null
  );
  const [listingAvailability, setListingAvailability] =
    useState<ListingAvailability>("Aktif");
  const [isFetchingGps, setIsFetchingGps] = useState(false);
  const [isSavingListing, setIsSavingListing] = useState(false);
  const [previewMedia, setPreviewMedia] = useState<MediaPreviewTarget>(null);

  const normalizedUserEmail = user?.email?.trim().toLowerCase() ?? "";
  const isListingOwner = (item: OwnerListing): boolean =>
    Boolean(normalizedUserEmail) &&
    item.ownerEmail.trim().toLowerCase() === normalizedUserEmail;

  const openAddListingModal = () => {
    if (isCurrentUserBlocked) {
      showNotice(
        "Akun Diblokir",
        "Akun yang diblokir Admin tidak dapat mengunggah barang baru."
      );
      return;
    }
    setEditingListingId(null);
    setListingName("");
    setListingCategory("elektronik");
    setListingPrice("");
    setListingLocation("");
    setListingCoords(null);
    setListingPhotoUri(null);
    setListingPhotoBase64(null);
    setListingAvailability("Aktif");
    setShowAddListingModal(true);
  };

  const openEditListingModal = (item: OwnerListing) => {
    if (isCurrentUserBlocked) {
      showNotice(
        "Akun Diblokir",
        "Akun yang diblokir Admin tidak dapat mengedit barang."
      );
      return;
    }
    if (!isListingOwner(item)) {
      showNotice(
        "Akses Ditolak",
        "Hanya pemilik barang yang dapat mengedit barang ini."
      );
      return;
    }
    setEditingListingId(item.id);
    setListingName(item.name);
    setListingCategory(item.categoryId);
    setListingPrice(String(item.pricePerDay));
    setListingLocation(item.pickupLocation);
    setListingCoords(
      typeof item.latitude === "number" && typeof item.longitude === "number"
        ? { latitude: item.latitude, longitude: item.longitude }
        : null
    );
    setListingPhotoUri(item.photoUri);
    setListingPhotoBase64(null);
    setListingAvailability(item.availability ?? "Aktif");
    setShowAddListingModal(true);
  };

  const handleConfirmDeleteListing = (item: OwnerListing) => {
    if (isCurrentUserBlocked) {
      showNotice(
        "Akun Diblokir",
        "Akun yang diblokir Admin tidak dapat menghapus barang."
      );
      return;
    }
    if (!isListingOwner(item)) {
      showNotice(
        "Akses Ditolak",
        "Hanya pemilik barang yang dapat menghapus barang ini."
      );
      return;
    }
    if (Platform.OS === "web") {
      if (window.confirm(`Hapus "${item.name}" dari daftar barang disewakan?`)) {
        void deleteOwnerListing(item.id).then((res) => {
          if (!res.ok) {
            showNotice(
              "Gagal Menghapus",
              res.error ?? "Barang tidak dapat dihapus saat ini."
            );
          }
        });
      }
      return;
    }
    Alert.alert(
      "Hapus Barang",
      `Apakah kamu yakin ingin menghapus "${item.name}"?`,
      [
        { text: "Batal", style: "cancel" },
        {
          text: "Hapus",
          style: "destructive",
          onPress: () =>
            void deleteOwnerListing(item.id).then((res) => {
              if (!res.ok) {
                showNotice(
                  "Gagal Menghapus",
                  res.error ?? "Barang tidak dapat dihapus saat ini."
                );
              }
            }),
        },
      ]
    );
  };

  const showNotice = (title: string, message: string) => {
    if (Platform.OS === "web") {
      window.alert(`${title}\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const handlePickListingPhoto = async (source: "camera" | "gallery") => {
    try {
      const perm =
        source === "camera"
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (perm.status !== "granted") {
        showNotice(
          "Izin Ditolak",
          `Aktifkan izin ${source === "camera" ? "kamera" : "galeri"} untuk mengunggah bukti foto asli barang.`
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
        setListingPhotoUri(result.assets[0].uri);
        setListingPhotoBase64(result.assets[0].base64 ?? null);
      }
    } catch {
      showNotice("Gagal", "Tidak dapat mengambil foto barang.");
    }
  };

  const handleFillGpsPickup = async () => {
    setIsFetchingGps(true);
    try {
      const loc = await fetchCurrentUserLocation();
      if (loc.status === "granted") {
        setListingCoords(loc.coords);
        setListingLocation(
          loc.label ||
            `${loc.coords.latitude.toFixed(5)}, ${loc.coords.longitude.toFixed(5)}`
        );
      } else {
        showNotice("Lokasi Gagal", loc.message);
      }
    } finally {
      setIsFetchingGps(false);
    }
  };

  const handleSubmitListing = async () => {
    const parsedPrice = Number(listingPrice.replace(/[^0-9]/g, ""));
    if (!listingPhotoUri) {
      showNotice("Foto Wajib", "Unggah bukti foto asli barang terlebih dahulu.");
      return;
    }
    if (!listingName.trim() || !listingLocation.trim() || parsedPrice <= 0) {
      showNotice(
        "Data Belum Lengkap",
        "Lengkapi nama barang, lokasi pengambilan, dan harga sewa yang valid."
      );
      return;
    }

    if (editingListingId) {
      setIsSavingListing(true);
      try {
        const res = await updateOwnerListing(editingListingId, {
          name: listingName,
          categoryId: listingCategory,
          pricePerDay: parsedPrice,
          pickupLocation: listingLocation,
          latitude: listingCoords?.latitude,
          longitude: listingCoords?.longitude,
          photoUri: listingPhotoUri,
          photoBase64: listingPhotoBase64,
          availability: listingAvailability,
        });
        if (res.ok) {
          setShowAddListingModal(false);
          setEditingListingId(null);
          showNotice(
            "Barang Diperbarui",
            `Perubahan pada "${listingName.trim()}" berhasil disimpan di server.`
          );
        } else {
          showNotice(
            "Pembaruan Ditolak",
            res.error ?? "Gagal memperbarui barang."
          );
        }
      } finally {
        setIsSavingListing(false);
      }
      return;
    }

    setIsSavingListing(true);
    try {
      const result = await addOwnerListing({
        name: listingName,
        categoryId: listingCategory,
        pricePerDay: parsedPrice,
        pickupLocation: listingLocation,
        latitude: listingCoords?.latitude,
        longitude: listingCoords?.longitude,
        photoUri: listingPhotoUri,
        photoBase64: listingPhotoBase64,
        availability: listingAvailability,
      });

      if (result.ok && result.syncedToCloud) {
        setListingName("");
        setListingPrice("");
        setListingLocation("");
        setListingCoords(null);
        setListingPhotoUri(null);
        setListingPhotoBase64(null);
        setShowAddListingModal(false);
        showNotice(
          "Terkirim untuk Moderasi Admin!",
          "Barang Anda tersimpan di Supabase dengan status Menunggu Moderasi. Setelah disetujui Admin, barang otomatis tayang di Beranda."
        );
      } else {
        showNotice(
          "Gagal Mempublikasikan Barang",
          result.error ??
            "Periksa koneksi internet & konfigurasi Supabase sebelum mengunggah barang."
        );
      }
    } finally {
      setIsSavingListing(false);
    }
  };

  // Membuka galeri perangkat (expo-image-picker) setelah izin diberikan
  const openGalleryPicker = async () => {
    try {
      // 1. Minta izin akses galeri (media library) dari sistem operasi
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();

      // 2. Jika izin ditolak (status !== "granted"), tampilkan pesan error & hentikan proses
      if (status !== "granted") {
        const msg =
          "Izin akses galeri ditolak. Aktifkan izin galeri di pengaturan perangkat.";
        if (Platform.OS === "web") {
          window.alert(msg);
        } else {
          Alert.alert("Izin Ditolak", msg);
        }
        return;
      }

      setHasGalleryAccess(true);

      // 3. Jika izin diberikan, buka galeri perangkat untuk memilih 1 gambar (rasio 1:1)
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
      });

      // 4. Cek apakah user membatalkan pemilihan (canceled) atau berhasil memilih gambar
      if (!result.canceled && result.assets.length > 0) {
        // 5. Ambil URI gambar pertama dari array assets dan simpan ke state global foto profil
        setProfilePhotoUri(result.assets[0].uri);
      }
    } catch (err: unknown) {
      // Penanganan error agar aplikasi tidak crash jika galeri gagal dibuka
      const msg =
        err instanceof Error ? err.message : "Gagal membuka galeri perangkat.";
      if (Platform.OS === "web") {
        window.alert(msg);
      } else {
        Alert.alert("Galeri Error", msg);
      }
    }
  };

  // Modul 5 (Library di luar modul): Saat "Pilih Galeri" diklik, cek izin terlebih dahulu
  const handlePickFromGallery = async () => {
    if (!hasGalleryAccess) {
      setShowGalleryPermissionModal(true);
      return;
    }
    await openGalleryPicker();
  };

  // Handler saat user menekan tombol "Izinkan Galeri" pada modal izin
  const handleAllowGallery = async () => {
    setShowGalleryPermissionModal(false);
    await openGalleryPicker();
  };

  //signout
  const handleSignOut = async () => {
    const doLogout = async () => {
      try {
        await signOut();
        router.replace("/(auth)/login");
      } catch (err) {
        console.warn("Logout error:", err);
      }
    };

    if (Platform.OS === "web") {
      const confirmed =
        typeof window !== "undefined"
          ? window.confirm("Apakah Anda yakin ingin keluar dari akun Anda?")
          : true;
      if (confirmed) {
        await doLogout();
      }
    } else {
      Alert.alert(
        "Konfirmasi Keluar",
        "Apakah Anda yakin ingin keluar dari akun Anda?",
        [
          { text: "Batal", style: "cancel" },
          {
            text: "Keluar",
            style: "destructive",
            onPress: doLogout,
          },
        ]
      );
    }
  };

  const displayName = user?.user_metadata?.full_name || "Pengguna Sewakuy";
  const email = user?.email || "-";
  const initial = displayName.charAt(0).toUpperCase();

  if (isAdmin) {
    const pendingKtp = verifications.filter((v) => v.status === "pending").length;
    const openReports = reports.filter((r) => r.status !== "resolved").length;

    return (
      <SafeAreaView style={styles.adminSafe} edges={["top"]}>
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.adminProfileCard}>
            <View style={styles.adminConsoleTag}>
              <Ionicons name="shield-checkmark" size={13} color="#93c5fd" />
              <Text style={styles.adminConsoleTagText}>ADMIN CONSOLE</Text>
            </View>

            <View style={styles.avatarWrapper}>
              {profilePhotoUri ? (
                <Image
                  source={{ uri: profilePhotoUri }}
                  style={[styles.avatarImage, { borderColor: "#60a5fa" }]}
                />
              ) : (
                <View style={styles.adminAvatar}>
                  <Text style={styles.adminAvatarText}>{initial}</Text>
                </View>
              )}
              <TouchableOpacity
                style={[styles.cameraMiniBadge, { backgroundColor: "#2563eb" }]}
                onPress={() => router.push("/kamera-profil")}
                activeOpacity={0.85}
              >
                <Ionicons name="camera" size={16} color="#fff" />
              </TouchableOpacity>
            </View>

            <Text style={styles.adminName}>{displayName}</Text>
            <Text style={styles.adminEmail}>{email}</Text>
            <View style={styles.adminRoleChip}>
              <Ionicons name="key-outline" size={13} color="#bfdbfe" />
              <Text style={styles.adminRoleChipText}>
                Administrator Platform Sewakuy
              </Text>
            </View>

            <View style={styles.adminSummaryRow}>
              <View style={styles.adminSummaryItem}>
                <Text style={styles.adminSummaryValue}>{pendingKtp}</Text>
                <Text style={styles.adminSummaryLabel}>KTP Pending</Text>
              </View>
              <View style={styles.adminSummaryItem}>
                <Text style={styles.adminSummaryValue}>{myListings.length}</Text>
                <Text style={styles.adminSummaryLabel}>Moderasi</Text>
              </View>
              <View style={styles.adminSummaryItem}>
                <Text style={styles.adminSummaryValue}>{openReports}</Text>
                <Text style={styles.adminSummaryLabel}>Laporan</Text>
              </View>
              <View style={styles.adminSummaryItem}>
                <Text style={styles.adminSummaryValue}>
                  {managedUsers.length}
                </Text>
                <Text style={styles.adminSummaryLabel}>Pengguna</Text>
              </View>
            </View>
          </View>

          <TouchableOpacity
            style={styles.adminMenuBtn}
            onPress={() => router.push("/(tabs)/admin")}
            activeOpacity={0.8}
          >
            <View style={styles.pushMenuLeft}>
              <View
                style={[
                  styles.pushMenuIconBox,
                  { backgroundColor: "#dbeafe" },
                ]}
              >
                <Ionicons
                  name="grid-outline"
                  size={20}
                  color="#1e3a8a"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.pushMenuTitle}>Buka Dashboard Admin</Text>
                <Text style={styles.pushMenuSub}>
                  Verifikasi KTP, moderasi barang, laporan &amp; manajemen akun
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.muted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.adminMenuBtn}
            onPress={() => router.push("/push")}
            activeOpacity={0.8}
          >
            <View style={styles.pushMenuLeft}>
              <View
                style={[
                  styles.pushMenuIconBox,
                  { backgroundColor: "#e0e7ff" },
                ]}
              >
                <Ionicons
                  name="notifications-outline"
                  size={20}
                  color={colors.indigo}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.pushMenuTitle}>Token Push Notifikasi</Text>
                <Text style={styles.pushMenuSub}>
                  Kelola ExponentPushToken &amp; uji notifikasi perangkat
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.muted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.logoutBtn}
            onPress={handleSignOut}
            activeOpacity={0.8}
          >
            <Ionicons name="log-out-outline" size={20} color="#b91c1c" />
            <Text style={styles.logoutBtnText}>Keluar dari Akun Admin</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.container}>
        {/* User Card + Ganti Foto Profil (Kamera & Galeri) */}
        <View style={styles.profileCard}>
          <View style={styles.avatarWrapper}>
            {profilePhotoUri ? (
              <Image
                source={{ uri: profilePhotoUri }}
                style={styles.avatarImage}
              />
            ) : (
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initial}</Text>
              </View>
            )}
            <TouchableOpacity
              style={styles.cameraMiniBadge}
              onPress={() => router.push("/kamera-profil")}
              activeOpacity={0.85}
              accessibilityLabel="Ambil foto profil dengan kamera"
            >
              <Ionicons name="camera" size={16} color="#fff" />
            </TouchableOpacity>
          </View>

          <Text style={styles.name}>{displayName}</Text>
          <Text style={styles.email}>{email}</Text>
          <View
            style={[
              styles.roleBadge,
              isAdmin ? styles.roleBadgeAdmin : styles.roleBadgeUser,
            ]}
          >
            <Ionicons
              name={isAdmin ? "shield-checkmark" : "person"}
              size={13}
              color={isAdmin ? colors.indigo : colors.primary}
            />
            <Text
              style={[
                styles.roleBadgeText,
                { color: isAdmin ? colors.indigo : colors.primary },
              ]}
            >
              {isAdmin ? "Admin Platform" : "Pengguna (Penyewa & Pemilik)"}
            </Text>
          </View>

          {isCurrentUserBlocked ? (
            <TouchableOpacity
              style={styles.blockedBanner}
              onPress={() => router.push("/peringatan")}
              activeOpacity={0.85}
            >
              <Ionicons name="ban" size={18} color="#b91c1c" />
              <Text style={styles.blockedBannerText}>
                Akun Anda diblokir oleh Admin Platform. Ketuk untuk detail
                peringatan ›
              </Text>
            </TouchableOpacity>
          ) : currentUserAccount && currentUserAccount.warning_count > 0 ? (
            <TouchableOpacity
              style={styles.warningBanner}
              onPress={() => router.push("/peringatan")}
              activeOpacity={0.85}
            >
              <Ionicons name="warning-outline" size={18} color="#9a3412" />
              <Text style={styles.warningBannerText}>
                Peringatan Admin ({currentUserAccount.warning_count}x):{" "}
                {currentUserAccount.last_warning_reason ??
                  "Harap patuhi aturan sewa Sewakuy."}{" "}
                (Ketuk lihat detail ›)
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* Tombol Ganti Foto Profil: Kamera (expo-camera) & Galeri (expo-image-picker) */}
          <View style={styles.photoActionRow}>
            {/* Navigasi ke layar kamera (src/app/kamera-profil.tsx) */}
            <TouchableOpacity
              style={styles.cameraBtn}
              onPress={() => router.push("/kamera-profil")}
              activeOpacity={0.8}
            >
              <Ionicons name="camera-outline" size={16} color="#fff" />
              <Text style={styles.cameraBtnText}>Foto Kamera</Text>
            </TouchableOpacity>

            {/* Memanggil fungsi pilih foto dari galeri perangkat */}
            <TouchableOpacity
              style={styles.galleryBtn}
              onPress={handlePickFromGallery}
              activeOpacity={0.8}
            >
              <Ionicons
                name="images-outline"
                size={16}
                color={colors.primary}
              />
              <Text style={styles.galleryBtnText}>Pilih Galeri</Text>
            </TouchableOpacity>
          </View>

          {profilePhotoUri ? (
            <TouchableOpacity
              style={styles.removePhotoBtn}
              onPress={() => setProfilePhotoUri(null)}
            >
              <Text style={styles.removePhotoText}>Hapus Foto Profil</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Role-Based Access Control: Menu Panel Admin khusus peran Admin */}
        {isAdmin ? (
          <TouchableOpacity
            style={styles.pushMenuBtn}
            onPress={() => router.push("/admin-panel")}
            activeOpacity={0.8}
          >
            <View style={styles.pushMenuLeft}>
              <View
                style={[
                  styles.pushMenuIconBox,
                  { backgroundColor: "#e0e7ff" },
                ]}
              >
                <Ionicons
                  name="shield-checkmark-outline"
                  size={20}
                  color={colors.indigo}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.pushMenuTitle}>Panel Admin Sewakuy</Text>
                <Text style={styles.pushMenuSub}>
                  Ringkasan katalog, pesanan & kontrol pengelola
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.muted} />
          </TouchableOpacity>
        ) : (
          <View style={styles.roleInfoCard}>
            <Ionicons name="lock-closed-outline" size={18} color={colors.muted} />
            <Text style={styles.roleInfoText}>
              Peran Pengguna (fleksibel sebagai Penyewa & Pemilik Barang). Menu Panel Admin hanya untuk Admin Platform.
            </Text>
          </View>
        )}

        {/* Fitur 2: Kelola Barang Saya / Barang yang Disewakan */}
        <View style={styles.listingsSection}>
          <View style={styles.listingsHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.listingsTitle}>
                Barang Saya / Disewakan ({myOwnListings.length})
              </Text>
              <Text style={styles.listingsSub}>
                Kelola bukti foto asli, lokasi pengambilan, harga &amp; status
              </Text>
            </View>
            <TouchableOpacity
              style={[
                styles.addListingBtn,
                isCurrentUserBlocked && { opacity: 0.45 },
              ]}
              disabled={isCurrentUserBlocked}
              onPress={openAddListingModal}
              activeOpacity={0.85}
            >
              <Ionicons name="add" size={16} color="#fff" />
              <Text style={styles.addListingBtnText}>Tambah Barang</Text>
            </TouchableOpacity>
          </View>

          {myOwnListings.length === 0 ? (
            <Text style={styles.listingsSub}>
              Belum ada barang yang Anda unggah untuk disewakan.
            </Text>
          ) : (
            myOwnListings.map((item) => {
            const canManageListing = isListingOwner(item);
            const statusColor =
              item.status === "pending"
                ? { bg: "#fef3c7", text: colors.primary, label: "Menunggu Moderasi" }
                : item.status === "rejected"
                  ? { bg: "#fee2e2", text: "#b91c1c", label: "Perlu Perbaikan" }
                  : item.availability === "Sedang Disewa"
                    ? { bg: "#e0e7ff", text: colors.indigo, label: "Sedang Disewa" }
                    : { bg: "#dcfce7", text: "#15803d", label: "Aktif" };
            return (
              <Pressable
                key={item.id}
                style={styles.listingCard}
                onPress={() => {
                  if (item.status === "approved") {
                    router.push({
                      pathname: "/item/[id]",
                      params: { id: item.id },
                    });
                  }
                }}
              >
                <TouchableOpacity
                  onPress={() =>
                    setPreviewMedia({
                      type: "image",
                      uri: item.photoUri,
                      title: item.name,
                    })
                  }
                  activeOpacity={0.9}
                >
                  <Image
                    source={{ uri: item.photoUri }}
                    style={styles.listingThumb}
                  />
                </TouchableOpacity>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={styles.listingTopRow}>
                    <View
                      style={[
                        styles.listingStatusPill,
                        { backgroundColor: statusColor.bg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.listingStatusText,
                          { color: statusColor.text },
                        ]}
                      >
                        {statusColor.label}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.listingName} numberOfLines={2}>
                    {item.name}
                  </Text>
                  <TouchableOpacity
                    style={styles.listingMetaRow}
                    onPress={() =>
                      void openLocationInMaps({
                        latitude: item.latitude,
                        longitude: item.longitude,
                        address: item.pickupLocation,
                      })
                    }
                  >
                    <Ionicons
                      name="location"
                      size={13}
                      color="#dc2626"
                    />
                    <Text
                      style={[styles.listingLoc, { color: colors.indigo }]}
                      numberOfLines={2}
                    >
                      {item.pickupLocation} (Buka Maps)
                    </Text>
                  </TouchableOpacity>
                  <Text style={styles.listingPrice}>
                    {formatRupiah(item.pricePerDay)}{" "}
                    <Text style={styles.listingPriceUnit}>/ hari</Text>
                  </Text>
                  {item.moderationNote ? (
                    <Text style={styles.moderationNote}>
                      Catatan Admin: {item.moderationNote}
                    </Text>
                  ) : null}

                  <View style={styles.listingActionRow}>
                    <TouchableOpacity
                      style={styles.chatListingBtn}
                      onPress={() => router.push("/chats")}
                      activeOpacity={0.8}
                    >
                      <Ionicons
                        name="chatbubble-ellipses-outline"
                        size={14}
                        color="#15803d"
                      />
                      <Text style={styles.chatListingBtnText}>
                        {(() => {
                          const unreadItemChats = notifications.filter(
                            (n) =>
                              !n.isRead &&
                              n.type === "chat_message" &&
                              Boolean(n.itemId) &&
                              parseChatThreadKey(n.itemId ?? "").baseItemId ===
                                item.id
                          ).length;
                          return unreadItemChats > 0
                            ? `Chat (${unreadItemChats})`
                            : "Chat";
                        })()}
                      </Text>
                    </TouchableOpacity>
                    {canManageListing ? (
                      <>
                        <TouchableOpacity
                          style={styles.editListingBtn}
                          onPress={() => openEditListingModal(item)}
                          activeOpacity={0.8}
                        >
                          <Ionicons
                            name="create-outline"
                            size={14}
                            color={colors.primary}
                          />
                          <Text style={styles.editListingBtnText}>Edit</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.deleteListingBtn}
                          onPress={() => handleConfirmDeleteListing(item)}
                          activeOpacity={0.8}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={14}
                            color="#b91c1c"
                          />
                          <Text style={styles.deleteListingBtnText}>Hapus</Text>
                        </TouchableOpacity>
                      </>
                    ) : null}
                  </View>
                </View>
              </Pressable>
            );
          })
          )}
        </View>

        {/* Modul 6: Menu Navigasi ke Layar Token Push Notifikasi (src/app/push.tsx) */}
        <TouchableOpacity
          style={styles.pushMenuBtn}
          onPress={() => router.push("/push")}
          activeOpacity={0.8}
        >
          <View style={styles.pushMenuLeft}>
            <View style={styles.pushMenuIconBox}>
              <Ionicons
                name="notifications-outline"
                size={20}
                color={colors.primary}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.pushMenuTitle}>Token Push Notifikasi</Text>
              <Text style={styles.pushMenuSub}>
                Daftar ExponentPushToken & uji push jarak jauh
              </Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.muted} />
        </TouchableOpacity>

        {/* Action Button: Sign Out */}
        <TouchableOpacity
          style={styles.logoutBtn}
          onPress={handleSignOut}
          activeOpacity={0.8}
        >
          <Ionicons name="log-out-outline" size={20} color="#b91c1c" />
          <Text style={styles.logoutBtnText}>Keluar dari Akun</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Modal Tambah Barang yang Disewakan */}
      <Modal
        visible={showAddListingModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowAddListingModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.addModalCard}>
            <View style={styles.addModalHeader}>
              <Text style={styles.permissionTitle}>
                {editingListingId ? "Edit Barang Disewakan" : "Tambah Barang Baru"}
              </Text>
              <Pressable onPress={() => setShowAddListingModal(false)}>
                <Ionicons name="close" size={22} color={colors.text} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 440 }} contentContainerStyle={{ gap: 12 }}>
              <View>
                <Text style={styles.fieldLabel}>Bukti Foto Asli Barang (Wajib)</Text>
                {listingPhotoUri ? (
                  <Image
                    source={{ uri: listingPhotoUri }}
                    style={styles.listingPreviewImg}
                  />
                ) : null}
                <View style={styles.photoActionRow}>
                  <TouchableOpacity
                    style={styles.cameraBtn}
                    onPress={() => void handlePickListingPhoto("camera")}
                  >
                    <Ionicons name="camera-outline" size={16} color="#fff" />
                    <Text style={styles.cameraBtnText}>Foto Kamera</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.galleryBtn}
                    onPress={() => void handlePickListingPhoto("gallery")}
                  >
                    <Ionicons name="images-outline" size={16} color={colors.primary} />
                    <Text style={styles.galleryBtnText}>Dari Galeri</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View>
                <Text style={styles.fieldLabel}>Nama Barang</Text>
                <TextInput
                  style={styles.fieldInput}
                  placeholder="Contoh: Proyektor Epson Mini HD"
                  placeholderTextColor="#9ca3af"
                  value={listingName}
                  onChangeText={setListingName}
                />
              </View>

              <View>
                <Text style={styles.fieldLabel}>Kategori</Text>
                <View style={styles.categoryChipRow}>
                  {categories.map((cat) => (
                    <Pressable
                      key={cat.id}
                      style={[
                        styles.catChip,
                        listingCategory === cat.id && styles.catChipActive,
                      ]}
                      onPress={() => setListingCategory(cat.id)}
                    >
                      <Text
                        style={[
                          styles.catChipText,
                          listingCategory === cat.id && styles.catChipTextActive,
                        ]}
                      >
                        {cat.shortName}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View>
                <Text style={styles.fieldLabel}>Harga Sewa per Hari (Rp)</Text>
                <TextInput
                  style={styles.fieldInput}
                  placeholder="Contoh: 75000"
                  placeholderTextColor="#9ca3af"
                  keyboardType="numeric"
                  value={listingPrice}
                  onChangeText={setListingPrice}
                />
              </View>

              <View>
                <View style={styles.listingTopRow}>
                  <Text style={styles.fieldLabel}>Lokasi Pengambilan Barang</Text>
                  <TouchableOpacity
                    onPress={() => void handleFillGpsPickup()}
                    disabled={isFetchingGps}
                  >
                    <Text style={styles.gpsLink}>
                      {isFetchingGps ? "Mencari GPS..." : "Ambil Lokasi GPS"}
                    </Text>
                  </TouchableOpacity>
                </View>
                <TextInput
                  style={styles.fieldInput}
                  placeholder="Alamat lengkap titik pengambilan barang"
                  placeholderTextColor="#9ca3af"
                  value={listingLocation}
                  onChangeText={setListingLocation}
                />
              </View>

              {editingListingId ? (
                <View>
                  <Text style={styles.fieldLabel}>Status Ketersediaan</Text>
                  <View style={styles.categoryChipRow}>
                    {(["Aktif", "Sedang Disewa"] as const).map((statusVal) => (
                      <Pressable
                        key={statusVal}
                        style={[
                          styles.catChip,
                          listingAvailability === statusVal &&
                            styles.catChipActive,
                        ]}
                        onPress={() => setListingAvailability(statusVal)}
                      >
                        <Text
                          style={[
                            styles.catChipText,
                            listingAvailability === statusVal &&
                              styles.catChipTextActive,
                          ]}
                        >
                          {statusVal}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}

              <TouchableOpacity
                style={[
                  styles.permissionPrimaryBtn,
                  isSavingListing && { opacity: 0.6 },
                ]}
                onPress={() => void handleSubmitListing()}
                disabled={isSavingListing}
              >
                <Ionicons name="checkmark-circle-outline" size={18} color="#fff" />
                <Text style={styles.permissionPrimaryBtnText}>
                  {isSavingListing
                    ? "Menyimpan ke Supabase..."
                    : editingListingId
                      ? "Simpan Perubahan"
                      : "Simpan & Publikasikan"}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal Permintaan Izin Galeri (muncul saat "Pilih Galeri" diklik) */}
      <Modal
        visible={showGalleryPermissionModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowGalleryPermissionModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.permissionCard}>
            <View style={styles.permissionIconCircle}>
              <Ionicons name="images-outline" size={34} color={colors.primary} />
            </View>
            <Text style={styles.permissionTitle}>Izin Galeri Diperlukan</Text>
            <Text style={styles.permissionDesc}>
              Sewakuy membutuhkan akses galeri agar kamu bisa memilih foto profil dari perangkat.
            </Text>
            <Pressable
              style={styles.permissionPrimaryBtn}
              onPress={handleAllowGallery}
            >
              <Ionicons name="shield-checkmark-outline" size={18} color="#fff" />
              <Text style={styles.permissionPrimaryBtnText}>Izinkan Galeri</Text>
            </Pressable>
            <Pressable
              style={styles.permissionSecondaryBtn}
              onPress={() => setShowGalleryPermissionModal(false)}
            >
              <Text style={styles.permissionSecondaryBtnText}>Batal</Text>
            </Pressable>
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
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  container: {
    padding: 20,
    paddingBottom: 110,
    gap: 16,
    maxWidth: 600,
    width: "100%",
    alignSelf: "center",
  },
  profileCard: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 24,
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 3,
  },
  avatarWrapper: {
    position: "relative",
    marginBottom: 12,
  },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: "#ECFDF5",
    borderWidth: 2,
    borderColor: "#A7F3D0",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarImage: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 2.5,
    borderColor: colors.accent,
  },
  cameraMiniBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.accent,
    borderWidth: 2,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontSize: 32,
    fontWeight: "800",
    color: colors.primary,
  },
  name: {
    fontSize: 20,
    fontWeight: "700",
    color: colors.text,
  },
  email: {
    fontSize: 14,
    color: colors.muted,
    marginTop: 4,
  },
  roleBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 16,
    marginTop: 8,
  },
  roleBadgeAdmin: {
    backgroundColor: "#e0e7ff",
  },
  roleBadgeUser: {
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  roleBadgeText: {
    fontSize: 12,
    fontWeight: "700",
  },
  roleInfoCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#F1F5F9",
    borderRadius: 14,
    padding: 14,
  },
  roleInfoText: {
    flex: 1,
    fontSize: 12,
    color: colors.muted,
    lineHeight: 17,
  },
  photoActionRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 16,
    width: "100%",
  },
  cameraBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.accent,
    paddingVertical: 10,
    borderRadius: 12,
  },
  cameraBtnText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "700",
  },
  galleryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingVertical: 10,
    borderRadius: 12,
  },
  galleryBtnText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: "700",
  },
  removePhotoBtn: {
    marginTop: 10,
    paddingVertical: 4,
  },
  removePhotoText: {
    fontSize: 12,
    color: "#b91c1c",
    fontWeight: "600",
  },
  pushMenuBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 16,
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  pushMenuLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  pushMenuIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#ECFDF5",
    alignItems: "center",
    justifyContent: "center",
  },
  pushMenuTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
  },
  pushMenuSub: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fee2e2",
    borderRadius: 14,
    paddingVertical: 14,
    gap: 8,
    marginTop: 8,
  },
  logoutBtnText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#b91c1c",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  permissionCard: {
    backgroundColor: colors.card,
    borderRadius: 24,
    padding: 24,
    width: "100%",
    maxWidth: 380,
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 8,
  },
  permissionIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "#ECFDF5",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  permissionTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: colors.text,
  },
  permissionDesc: {
    fontSize: 14,
    color: colors.muted,
    textAlign: "center",
    marginTop: 8,
    marginBottom: 20,
    lineHeight: 20,
  },
  permissionPrimaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.accent,
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 20,
    width: "100%",
  },
  permissionPrimaryBtnText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
  },
  permissionSecondaryBtn: {
    marginTop: 10,
    paddingVertical: 8,
  },
  permissionSecondaryBtnText: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: "600",
  },
  listingsSection: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 16,
    gap: 12,
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  listingsHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  listingsTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.text,
  },
  listingsSub: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  addListingBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  addListingBtnText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "700",
  },
  listingCard: {
    flexDirection: "row",
    gap: 12,
    backgroundColor: colors.bg,
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  listingThumb: {
    width: 84,
    height: 92,
    borderRadius: 10,
    backgroundColor: "#e5e7eb",
  },
  listingTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  listingStatusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  listingStatusText: {
    fontSize: 10,
    fontWeight: "700",
  },
  listingName: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.text,
  },
  listingMetaRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 4,
  },
  listingLoc: {
    flex: 1,
    fontSize: 11,
    color: colors.muted,
    lineHeight: 15,
  },
  listingPrice: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.primary,
  },
  listingPriceUnit: {
    fontSize: 11,
    fontWeight: "500",
    color: colors.muted,
  },
  moderationNote: {
    fontSize: 11,
    color: "#b91c1c",
    fontWeight: "600",
  },
  listingActionRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 6,
  },
  chatListingBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    backgroundColor: "#DCFCE7",
    paddingVertical: 6,
    borderRadius: 8,
  },
  chatListingBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#047857",
  },
  editListingBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    backgroundColor: "#F1F5F9",
    paddingVertical: 6,
    borderRadius: 8,
  },
  editListingBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#334155",
  },
  deleteListingBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    backgroundColor: "#fee2e2",
    paddingVertical: 6,
    borderRadius: 8,
  },
  deleteListingBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#b91c1c",
  },
  addModalCard: {
    backgroundColor: colors.card,
    borderRadius: 22,
    padding: 20,
    width: "100%",
    maxWidth: 420,
    elevation: 8,
  },
  addModalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.text,
    marginBottom: 6,
  },
  fieldInput: {
    backgroundColor: "#f3f4f6",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: colors.text,
  },
  listingPreviewImg: {
    width: "100%",
    height: 130,
    borderRadius: 12,
    marginBottom: 8,
    backgroundColor: "#e5e7eb",
  },
  categoryChipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  catChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "#f3f4f6",
  },
  catChipActive: {
    backgroundColor: "#DCFCE7",
  },
  catChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.muted,
  },
  catChipTextActive: {
    color: colors.primary,
    fontWeight: "700",
  },
  gpsLink: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.indigo,
  },
  blockedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fee2e2",
    borderRadius: 12,
    padding: 10,
    marginTop: 12,
    width: "100%",
  },
  blockedBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "700",
    color: "#b91c1c",
  },
  warningBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFF7ED",
    borderWidth: 1,
    borderColor: "#FED7AA",
    borderRadius: 12,
    padding: 10,
    marginTop: 12,
    width: "100%",
  },
  warningBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "700",
    color: "#9a3412",
  },
  adminSafe: {
    flex: 1,
    backgroundColor: "#f1f5f9",
  },
  adminProfileCard: {
    backgroundColor: "#0f172a",
    borderRadius: 24,
    padding: 24,
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 6,
  },
  adminConsoleTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(59, 130, 246, 0.2)",
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    marginBottom: 14,
  },
  adminConsoleTagText: {
    color: "#93c5fd",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
  },
  adminAvatar: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: "#1e3a8a",
    borderWidth: 2.5,
    borderColor: "#60a5fa",
    alignItems: "center",
    justifyContent: "center",
  },
  adminAvatarText: {
    fontSize: 32,
    fontWeight: "800",
    color: "#ffffff",
  },
  adminName: {
    fontSize: 20,
    fontWeight: "800",
    color: "#ffffff",
  },
  adminEmail: {
    fontSize: 13,
    color: "#94a3b8",
    marginTop: 4,
  },
  adminRoleChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#1e293b",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    marginTop: 10,
  },
  adminRoleChipText: {
    color: "#bfdbfe",
    fontSize: 12,
    fontWeight: "700",
  },
  adminSummaryRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 18,
    width: "100%",
  },
  adminSummaryItem: {
    flex: 1,
    backgroundColor: "#1e293b",
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
  },
  adminSummaryValue: {
    fontSize: 18,
    fontWeight: "800",
    color: "#60a5fa",
  },
  adminSummaryLabel: {
    fontSize: 10,
    color: "#cbd5e1",
    marginTop: 2,
    fontWeight: "600",
  },
  adminMenuBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    elevation: 2,
  },
});
