import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { formatRupiah } from "../constants/data";
import { useCart } from "../context/CartContext";
import { CART_CHANNEL_ID, CART_NOTIF_ID } from "../lib/notifications";
import { colors } from "../theme/styles";

export default function NotifikasiKeranjangScreen() {
  const router = useRouter();
  const { cartItems, clearCart } = useCart();

  const isActive = cartItems.length > 0;
  const totalPrice = cartItems.reduce((sum, i) => sum + i.totalPrice, 0);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>Notifikasi Keranjang</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.body}>
        <View style={styles.card}>
          <View
            style={[
              styles.iconCircle,
              { backgroundColor: isActive ? "#fef3c7" : "#f3f4f6" },
            ]}
          >
            <Ionicons
              name={isActive ? "notifications" : "notifications-off-outline"}
              size={30}
              color={isActive ? colors.primary : colors.muted}
            />
          </View>

          <Text style={styles.status}>
            {isActive
              ? "Pengingat Keranjang Aktif"
              : "Tidak Ada Pengingat Aktif"}
          </Text>
          <Text style={styles.desc}>
            {isActive
              ? `Terdapat ${cartItems.length} barang (${formatRupiah(totalPrice)}) yang belum disewa. Notifikasi akan otomatis hilang saat keranjang kosong.`
              : "Keranjang Anda saat ini kosong. Tambahkan barang dari katalog untuk mengaktifkan pengingat otomatis."}
          </Text>

          <View style={styles.metaBox}>
            <Text style={styles.meta}>Channel Android: {CART_CHANNEL_ID}</Text>
            <Text style={styles.meta}>Identifier: {CART_NOTIF_ID}</Text>
          </View>

          <View style={styles.row}>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => router.push("/(tabs)/keranjang")}
            >
              <Text style={styles.primaryText}>Lihat Keranjang</Text>
            </TouchableOpacity>
            {isActive ? (
              <TouchableOpacity style={styles.dangerBtn} onPress={clearCart}>
                <Text style={styles.dangerText}>Kosongkan</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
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
  title: { fontSize: 18, fontWeight: "700", color: colors.text },
  body: { padding: 20, maxWidth: 600, width: "100%", alignSelf: "center" },
  card: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 20,
    gap: 10,
    elevation: 3,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  status: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
    textAlign: "center",
  },
  desc: {
    fontSize: 13,
    color: colors.muted,
    textAlign: "center",
    lineHeight: 19,
  },
  metaBox: {
    backgroundColor: "#f8f9fc",
    borderRadius: 12,
    padding: 12,
    gap: 4,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  meta: { fontSize: 12, color: colors.indigo },
  row: { flexDirection: "row", gap: 10, marginTop: 6 },
  primaryBtn: {
    flex: 1,
    backgroundColor: colors.primary,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
  },
  primaryText: { color: "#fff", fontWeight: "700" },
  dangerBtn: {
    flex: 1,
    backgroundColor: "#fee2e2",
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
  },
  dangerText: { color: "#b91c1c", fontWeight: "700" },
});
