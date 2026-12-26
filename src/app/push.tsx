import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Device from "expo-device";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../context/AuthContext";
import {
  registerForPushNotificationsAsync,
  syncUserPushTokenToSupabase,
} from "../lib/notifications";
import { colors } from "../theme/styles";

const EXPO_PUSH_TOOL_URL = "https://expo.dev/notifications";
const SAMPLE_PAYLOAD_JSON = JSON.stringify(
  { screen: "/(tabs)/sewa-saya", orderId: "ORD-771" },
  null,
  2
);

/**
 * Layar Token Push & Uji Push Jarak Jauh (Modul 6 Bagian 3.4 & 3.5)
 * Menampilkan status perangkat, mengambil ExponentPushToken, menyalin token
 * ke clipboard (expo-clipboard), dan memandu pengujian via Expo Push Tool.
 */
export default function PushTokenScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [expoPushToken, setExpoPushToken] = useState<string>("");
  const [isLoading, setIsLoading] = useState(false);
  const [registrationStatus, setRegistrationStatus] = useState<string>(
    "Belum terdaftar. Tekan tombol di bawah untuk mengambil ExponentPushToken."
  );
  const [isSuccess, setIsSuccess] = useState(false);

  const showAlert = (title: string, message: string) => {
    if (Platform.OS === "web") {
      window.alert(`${title}\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  // Mendaftarkan perangkat dan mengambil ExponentPushToken
  const handleRegisterToken = async () => {
    try {
      setIsLoading(true);
      setRegistrationStatus("Memeriksa perangkat, izin, dan mengambil token...");

      const result = await registerForPushNotificationsAsync();
      setRegistrationStatus(result.message);

      if (result.token) {
        setExpoPushToken(result.token);
        setIsSuccess(true);
        void syncUserPushTokenToSupabase(user?.email, user?.id, result.token);
      } else {
        setExpoPushToken("");
        setIsSuccess(false);
        showAlert("Pendaftaran Token", result.message);
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Menyalin ExponentPushToken ke clipboard perangkat (expo-clipboard)
  const handleCopyToken = async () => {
    if (!expoPushToken) return;
    await Clipboard.setStringAsync(expoPushToken);
    showAlert(
      "Token Disalin",
      "ExponentPushToken berhasil disalin. Tempelkan di expo.dev/notifications untuk pengujian push jarak jauh."
    );
  };

  // Menyalin contoh muatan JSON untuk diisi di Expo Push Tool
  const handleCopySampleJson = async () => {
    await Clipboard.setStringAsync(
      JSON.stringify({ screen: "/(tabs)/sewa-saya", orderId: "ORD-771" })
    );
    showAlert("Data JSON Disalin", "Contoh payload JSON berhasil disalin ke clipboard.");
  };

  // Membuka konsol Expo Push Notifications Tool di browser
  const handleOpenPushTool = async () => {
    try {
      await Linking.openURL(EXPO_PUSH_TOOL_URL);
    } catch {
      showAlert("Gagal Membuka Tautan", `Buka manual di browser: ${EXPO_PUSH_TOOL_URL}`);
    }
  };

  const deviceLabel =
    Platform.OS === "web"
      ? "Browser Web"
      : `${Device.brand ?? "Perangkat"} ${Device.modelName ?? ""}`.trim();

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
          activeOpacity={0.8}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Token Push Notifikasi</Text>
        <View style={styles.headerPlaceholder} />
      </View>

      <ScrollView contentContainerStyle={styles.container}>
        {/* Kartu Status Perangkat & Pendaftaran Token */}
        <View style={styles.card}>
          <View
            style={[
              styles.iconCircle,
              { backgroundColor: isSuccess ? "#dcfce7" : "#fde8c4" },
            ]}
          >
            <Ionicons
              name={isSuccess ? "notifications" : "notifications-outline"}
              size={36}
              color={isSuccess ? "#15803d" : colors.primary}
            />
          </View>

          <Text style={styles.cardTitle}>Pendaftaran Push Jarak Jauh</Text>
          <Text style={styles.statusText}>{registrationStatus}</Text>

          {/* Info validasi perangkat fisik (expo-device) */}
          <View style={styles.deviceRow}>
            <View style={styles.deviceChip}>
              <Ionicons
                name={Device.isDevice ? "phone-portrait-outline" : "desktop-outline"}
                size={15}
                color={colors.primary}
              />
              <Text style={styles.deviceChipText}>{deviceLabel}</Text>
            </View>
            <View
              style={[
                styles.deviceChip,
                { backgroundColor: Device.isDevice ? "#dcfce7" : "#fee2e2" },
              ]}
            >
              <Text
                style={[
                  styles.deviceChipText,
                  { color: Device.isDevice ? "#15803d" : "#b91c1c" },
                ]}
              >
                {Device.isDevice ? "Perangkat Fisik" : "Bukan Fisik"}
              </Text>
            </View>
          </View>

          {/* Tombol Daftarkan / Ambil Token */}
          <TouchableOpacity
            style={[styles.primaryBtn, isLoading && styles.disabledBtn]}
            onPress={handleRegisterToken}
            disabled={isLoading}
            activeOpacity={0.85}
          >
            {isLoading ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Ionicons name="key-outline" size={18} color="#ffffff" />
            )}
            <Text style={styles.primaryBtnText}>
              {expoPushToken ? "Perbarui Token Push" : "Ambil ExponentPushToken"}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Kotak Tampilan Token & Tombol Salin Token */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>ExponentPushToken Perangkat</Text>
          <View style={styles.tokenBox}>
            <Text style={styles.tokenText} selectable>
              {expoPushToken || "Token belum tersedia..."}
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.secondaryBtn, !expoPushToken && styles.disabledBtn]}
            onPress={handleCopyToken}
            disabled={!expoPushToken}
            activeOpacity={0.8}
          >
            <Ionicons name="copy-outline" size={18} color={colors.primary} />
            <Text style={styles.secondaryBtnText}>Salin Token</Text>
          </TouchableOpacity>
        </View>

        {/* Panduan Pengujian Push Jarak Jauh via Expo Push Tool */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Uji Push Jarak Jauh (Expo Push Tool)</Text>
          <Text style={styles.guideText}>
            1. Salin ExponentPushToken di atas dari HP fisik (Expo Go).{"\n"}
            2. Buka expo.dev/notifications di browser komputer.{"\n"}
            3. Tempel Token, isi Judul & Isi pesan Sewakuy, lalu masukkan Data JSON berikut:
          </Text>

          <View style={styles.tokenBox}>
            <Text style={styles.codeText} selectable>
              {SAMPLE_PAYLOAD_JSON}
            </Text>
          </View>

          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[styles.secondaryBtn, { flex: 1 }]}
              onPress={handleCopySampleJson}
              activeOpacity={0.8}
            >
              <Ionicons name="code-slash-outline" size={16} color={colors.primary} />
              <Text style={styles.secondaryBtnText}>Salin JSON</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.primaryBtn, { flex: 1, marginTop: 0 }]}
              onPress={handleOpenPushTool}
              activeOpacity={0.85}
            >
              <Ionicons name="open-outline" size={16} color="#ffffff" />
              <Text style={styles.primaryBtnText}>Buka Tool</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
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
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
  },
  headerPlaceholder: {
    width: 40,
  },
  container: {
    padding: 20,
    paddingBottom: 40,
    gap: 16,
    maxWidth: 600,
    width: "100%",
    alignSelf: "center",
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 20,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 3,
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 12,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
    textAlign: "center",
  },
  statusText: {
    fontSize: 13,
    color: colors.muted,
    textAlign: "center",
    marginTop: 6,
    lineHeight: 19,
  },
  deviceRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 8,
    marginTop: 14,
  },
  deviceChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#f3f4f6",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  deviceChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.text,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
    marginBottom: 10,
  },
  tokenBox: {
    backgroundColor: "#f8f9fc",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  tokenText: {
    fontSize: 13,
    color: colors.text,
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  },
  codeText: {
    fontSize: 12,
    color: colors.indigo,
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  },
  guideText: {
    fontSize: 13,
    color: colors.muted,
    lineHeight: 20,
    marginBottom: 12,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.primary,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 12,
    marginTop: 16,
  },
  primaryBtnText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "700",
  },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#fde8c4",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  secondaryBtnText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: "700",
  },
  disabledBtn: {
    opacity: 0.5,
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
  },
});
