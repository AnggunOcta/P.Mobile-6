/*
====================================================================
TABLE OF CONTENTS (MODUL 5 - CAMERA ACCESS)
1.1 IMPORTS SECTION
1.2 EXPORT DEFAULT FUNCTION (KameraProfilScreen)
    2.1 STATE & REF SECTION
    2.2 FUNCTION SECTION (toggleCameraFacing, handleTakePicture, handleSavePhoto)
    2.3 CONDITIONAL RENDERING (Permission Loading, Denied, Preview Foto)
    2.4 MAIN RENDERING (CameraView flex: 1 + Kontrol Kamera)
1.3 STYLESHEET SECTION
====================================================================
*/

// 1.1 IMPORTS SECTION
import { Ionicons } from "@expo/vector-icons";
import { CameraType, CameraView, useCameraPermissions } from "expo-camera";
import { useRouter } from "expo-router";
import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useProfileMedia } from "../context/ProfileMediaContext";
import { colors } from "../theme/styles";

// 1.2 EXPORT DEFAULT FUNCTION
export default function KameraProfilScreen() {
  // 2.1 STATE & REF SECTION
  const router = useRouter();
  const { setProfilePhotoUri } = useProfileMedia();
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>("front");
  const [capturedUri, setCapturedUri] = useState<string | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const cameraRef = useRef<CameraView>(null);

  // 2.2 FUNCTION SECTION
  const handleGoBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/profil");
    }
  };

  // Ganti antara kamera depan ("front") dan kamera belakang ("back")
  const toggleCameraFacing = () => {
    setFacing((current) => (current === "back" ? "front" : "back"));
  };

  // Ambil foto dari CameraView menggunakan ref
  const handleTakePicture = async () => {
    if (!cameraRef.current || isCapturing) return;

    setIsCapturing(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.7,
      });

      if (photo?.uri) {
        setCapturedUri(photo.uri);
      }
    } catch (err: any) {
      const message = err?.message || "Gagal mengambil foto dari kamera.";
      if (Platform.OS === "web") {
        window.alert(message);
      } else {
        Alert.alert("Kamera Error", message);
      }
    } finally {
      setIsCapturing(false);
    }
  };

  // Simpan hasil foto ke profil lalu kembali ke halaman Profil
  const handleSavePhoto = () => {
    if (!capturedUri) return;
    setProfilePhotoUri(capturedUri);
    handleGoBack();
  };

  // 2.3 CONDITIONAL RENDERING
  // Kondisi 1: Status permission kamera masih dimuat
  if (!permission) {
    return (
      <SafeAreaView style={styles.centerContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.infoText}>Memeriksa permission kamera...</Text>
      </SafeAreaView>
    );
  }

  // Kondisi 2: User belum memberikan izin akses kamera
  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.centerContainer}>
        <View style={styles.permissionCard}>
          <View style={styles.permissionIconCircle}>
            <Ionicons name="camera-outline" size={36} color={colors.primary} />
          </View>
          <Text style={styles.permissionTitle}>Izin Kamera Diperlukan</Text>
          <Text style={styles.permissionDesc}>
            Sewakuy membutuhkan akses kamera agar kamu bisa mengambil foto profil secara langsung.
          </Text>
          <Pressable style={styles.primaryBtn} onPress={requestPermission}>
            <Ionicons name="shield-checkmark-outline" size={18} color="#fff" />
            <Text style={styles.primaryBtnText}>Izinkan Kamera</Text>
          </Pressable>
          <Pressable style={styles.secondaryBtn} onPress={handleGoBack}>
            <Text style={styles.secondaryBtnText}>Kembali ke Profil</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // Kondisi 3: Foto berhasil dijepret -> tampilkan preview sebelum dipakai
  if (capturedUri) {
    return (
      <SafeAreaView style={styles.previewContainer}>
        <View style={styles.previewHeader}>
          <Pressable onPress={() => setCapturedUri(null)} style={styles.iconBtn}>
            <Ionicons name="arrow-back" size={22} color="#fff" />
          </Pressable>
          <Text style={styles.previewTitle}>Pratinjau Foto Profil</Text>
          <View style={{ width: 42 }} />
        </View>

        <View style={styles.previewBody}>
          <Image source={{ uri: capturedUri }} style={styles.previewAvatar} />
          <Text style={styles.previewHint}>
            Foto ini akan langsung digunakan sebagai foto profil Sewakuy kamu.
          </Text>
        </View>

        <View style={styles.previewActions}>
          <Pressable
            style={styles.retakeBtn}
            onPress={() => setCapturedUri(null)}
          >
            <Ionicons name="refresh-outline" size={18} color="#fff" />
            <Text style={styles.retakeBtnText}>Foto Ulang</Text>
          </Pressable>

          <Pressable style={styles.usePhotoBtn} onPress={handleSavePhoto}>
            <Ionicons name="checkmark-circle-outline" size={18} color="#fff" />
            <Text style={styles.usePhotoBtnText}>Gunakan Foto</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // 2.4 MAIN RENDERING (flex: 1 wajib agar CameraView tampil di layar)
  return (
    <View style={styles.container}>
      <CameraView
        ref={cameraRef}
        style={styles.camera}
        facing={facing}
      />

      {/* Overlay kontrol kamera (diposisikan absolute di atas CameraView) */}
      <SafeAreaView style={styles.overlay} pointerEvents="box-none">
        {/* Bar Atas: Kembali + Indikator Kamera */}
        <View style={styles.topBar}>
          <Pressable onPress={handleGoBack} style={styles.iconBtn}>
            <Ionicons name="close" size={24} color="#fff" />
          </Pressable>

          <View style={styles.facingBadge}>
            <Ionicons name="camera" size={14} color="#fff" />
            <Text style={styles.facingBadgeText}>
              {facing === "front" ? "Kamera Depan" : "Kamera Belakang"}
            </Text>
          </View>

          <View style={{ width: 42 }} />
        </View>

        {/* Bingkai Panduan Wajah */}
        <View style={styles.guideWrapper} pointerEvents="none">
          <View style={styles.faceGuideCircle} />
          <Text style={styles.guideText}>Posisikan wajah di dalam lingkaran</Text>
        </View>

        {/* Bar Bawah: Ganti Kamera & Tombol Jepret */}
        <View style={styles.bottomControls}>
          <Pressable
            style={styles.flipBtn}
            onPress={toggleCameraFacing}
            accessibilityRole="button"
            accessibilityLabel="Ganti kamera depan atau belakang"
          >
            <Ionicons name="camera-reverse-outline" size={24} color="#fff" />
            <Text style={styles.flipBtnText}>Ganti</Text>
          </Pressable>

          <Pressable
            style={[styles.shutterOuter, isCapturing && { opacity: 0.6 }]}
            onPress={handleTakePicture}
            disabled={isCapturing}
            accessibilityRole="button"
            accessibilityLabel="Ambil foto profil"
          >
            <View style={styles.shutterInner}>
              {isCapturing ? (
                <ActivityIndicator color={colors.primary} />
              ) : null}
            </View>
          </Pressable>

          <View style={{ width: 64 }} />
        </View>
      </SafeAreaView>
    </View>
  );
}

// 1.3 STYLESHEET SECTION
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000",
  },
  camera: {
    flex: 1,
  },
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 12,
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    alignItems: "center",
    justifyContent: "center",
  },
  facingBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  facingBadgeText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "600",
  },
  guideWrapper: {
    alignItems: "center",
    justifyContent: "center",
  },
  faceGuideCircle: {
    width: 240,
    height: 240,
    borderRadius: 120,
    borderWidth: 2.5,
    borderColor: "rgba(255, 255, 255, 0.75)",
    borderStyle: "dashed",
  },
  guideText: {
    color: "#fff",
    marginTop: 14,
    fontSize: 13,
    fontWeight: "600",
    backgroundColor: "rgba(0, 0, 0, 0.45)",
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    overflow: "hidden",
  },
  bottomControls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
  },
  flipBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  flipBtnText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "600",
  },
  shutterOuter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  shutterInner: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  centerContainer: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  infoText: {
    marginTop: 12,
    fontSize: 14,
    color: colors.muted,
    fontWeight: "600",
  },
  permissionCard: {
    backgroundColor: colors.card,
    borderRadius: 24,
    padding: 24,
    width: "100%",
    maxWidth: 420,
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  permissionIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#fde8c4",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  permissionTitle: {
    fontSize: 19,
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
  primaryBtn: {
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
  primaryBtnText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
  },
  secondaryBtn: {
    marginTop: 10,
    paddingVertical: 10,
  },
  secondaryBtnText: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: "600",
  },
  previewContainer: {
    flex: 1,
    backgroundColor: "#111827",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 28,
  },
  previewHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 12,
  },
  previewTitle: {
    color: "#fff",
    fontSize: 17,
    fontWeight: "700",
  },
  previewBody: {
    alignItems: "center",
    justifyContent: "center",
    gap: 18,
  },
  previewAvatar: {
    width: 240,
    height: 240,
    borderRadius: 120,
    borderWidth: 4,
    borderColor: "#fff",
  },
  previewHint: {
    color: "#d1d5db",
    fontSize: 14,
    textAlign: "center",
    paddingHorizontal: 16,
  },
  previewActions: {
    flexDirection: "row",
    gap: 12,
  },
  retakeBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#374151",
    paddingVertical: 14,
    borderRadius: 14,
  },
  retakeBtnText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 14,
  },
  usePhotoBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#2e7d32",
    paddingVertical: 14,
    borderRadius: 14,
  },
  usePhotoBtnText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 14,
  },
});
