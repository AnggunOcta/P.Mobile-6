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
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../../context/AuthContext";
import { useProfileMedia } from "../../context/ProfileMediaContext";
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
  const { user, signOut } = useAuth();
  const { profilePhotoUri, setProfilePhotoUri } = useProfileMedia();
  const router = useRouter();

  // State izin akses galeri (muncul saat tombol "Pilih Galeri" diklik)
  const [hasGalleryAccess, setHasGalleryAccess] = useState(false);
  const [showGalleryPermissionModal, setShowGalleryPermissionModal] =
    useState(false);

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
    } catch (err: any) {
      // Penanganan error agar aplikasi tidak crash jika galeri gagal dibuka
      const msg = err?.message || "Gagal membuka galeri perangkat.";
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
    backgroundColor: "#fde8c4",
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
    backgroundColor: colors.primary,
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
    backgroundColor: colors.primary,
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
    backgroundColor: "#fde8c4",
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
    backgroundColor: "#fde8c4",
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
    backgroundColor: "#fde8c4",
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
    backgroundColor: colors.primary,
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
});
