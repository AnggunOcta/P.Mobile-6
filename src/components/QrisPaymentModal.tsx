import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { formatRupiah } from "../constants/data";
import { colors } from "../theme/styles";

interface Props {
  visible: boolean;
  itemName: string;
  totalPrice: number;
  referenceCode: string;
  isSubmitting?: boolean;
  onCancel: () => void;
  onConfirmPaid: () => void;
}

export default function QrisPaymentModal({
  visible,
  itemName,
  totalPrice,
  referenceCode,
  isSubmitting = false,
  onCancel,
  onConfirmPaid,
}: Props) {
  const [secondsLeft, setSecondsLeft] = useState(900);
  const [failedRefCode, setFailedRefCode] = useState<string | null>(null);
  const qrFailed = failedRefCode === referenceCode;

  useEffect(() => {
    if (!visible) return;
    let remaining = 900;
    const interval = setInterval(() => {
      remaining = remaining > 0 ? remaining - 1 : 0;
      setSecondsLeft(remaining);
    }, 1000);
    return () => clearInterval(interval);
  }, [visible, referenceCode]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  const qrisPayload = `00020101021226620014ID.CO.SEWAKUY.WWW01189360091430000123450210${referenceCode}52045999530336054${String(
    totalPrice
  )}5802ID5915SEWAKUY RENTAL6006MALANG6304ABCD`;
  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=10&data=${encodeURIComponent(
    qrisPayload
  )}`;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onCancel}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.qrisBadge}>
              <Text style={styles.qrisBadgeText}>QRIS</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Pembayaran QRIS Sewakuy</Text>
              <Text style={styles.subtitle}>
                Scan dengan GoPay, OVO, DANA, ShopeePay, atau Mobile Banking
              </Text>
            </View>
            <Pressable onPress={onCancel} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.text} />
            </Pressable>
          </View>

          <ScrollView
            style={{ maxHeight: 460 }}
            contentContainerStyle={styles.body}
          >
            <View style={styles.timerRow}>
              <Ionicons name="time-outline" size={16} color="#b91c1c" />
              <Text style={styles.timerText}>
                Selesaikan pembayaran dalam {mins}:{secs}
              </Text>
            </View>

            <View style={styles.qrFrame}>
              <Text style={styles.merchantName}>SEWAKUY RENTAL MALANG</Text>
              <Text style={styles.nmid}>NMID: ID1026000012345</Text>

              {!qrFailed ? (
                <Image
                  source={{ uri: qrImageUrl }}
                  style={styles.qrImage}
                  onError={() => setFailedRefCode(referenceCode)}
                />
              ) : (
                <View style={styles.qrFallback}>
                  <Ionicons name="qr-code" size={130} color={colors.text} />
                  <Text style={styles.fallbackNote}>
                    Kode QRIS: {referenceCode}
                  </Text>
                </View>
              )}

              <Text style={styles.refCode}>Ref: {referenceCode}</Text>
            </View>

            <View style={styles.summaryBox}>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Barang</Text>
                <Text style={styles.summaryValue} numberOfLines={1}>
                  {itemName}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Total Tagihan</Text>
                <Text style={styles.totalAmount}>
                  {formatRupiah(totalPrice)}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={[styles.confirmBtn, isSubmitting && styles.disabledBtn]}
              onPress={onConfirmPaid}
              disabled={isSubmitting}
              activeOpacity={0.85}
            >
              {isSubmitting ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Ionicons
                  name="checkmark-circle-outline"
                  size={20}
                  color="#ffffff"
                />
              )}
              <Text style={styles.confirmBtnText}>
                Saya Sudah Bayar (Konfirmasi)
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={onCancel}
              disabled={isSubmitting}
            >
              <Text style={styles.cancelBtnText}>Batalkan Pembayaran</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    justifyContent: "center",
    padding: 18,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 24,
    padding: 20,
    maxWidth: 420,
    width: "100%",
    alignSelf: "center",
    elevation: 10,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 12,
  },
  qrisBadge: {
    backgroundColor: "#b91c1c",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  qrisBadgeText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 1,
  },
  title: { fontSize: 16, fontWeight: "800", color: colors.text },
  subtitle: { fontSize: 11, color: colors.muted, marginTop: 1 },
  body: { gap: 12, alignItems: "center" },
  timerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#fee2e2",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  timerText: { fontSize: 12, fontWeight: "700", color: "#b91c1c" },
  qrFrame: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: "#e5e7eb",
    width: "100%",
    gap: 4,
  },
  merchantName: { fontSize: 14, fontWeight: "800", color: colors.text },
  nmid: { fontSize: 11, color: colors.muted, marginBottom: 6 },
  qrImage: { width: 210, height: 210, backgroundColor: "#ffffff" },
  qrFallback: {
    width: 210,
    height: 210,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  fallbackNote: { fontSize: 11, color: colors.muted, fontWeight: "600" },
  refCode: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.indigo,
    marginTop: 4,
  },
  summaryBox: {
    width: "100%",
    backgroundColor: colors.bg,
    borderRadius: 14,
    padding: 12,
    gap: 6,
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  summaryLabel: { fontSize: 12, color: colors.muted },
  summaryValue: {
    flex: 1,
    textAlign: "right",
    fontSize: 13,
    fontWeight: "700",
    color: colors.text,
  },
  totalAmount: { fontSize: 18, fontWeight: "800", color: colors.primary },
  confirmBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#15803d",
    paddingVertical: 13,
    borderRadius: 14,
    width: "100%",
  },
  confirmBtnText: { color: "#ffffff", fontSize: 14, fontWeight: "700" },
  disabledBtn: { opacity: 0.5 },
  cancelBtn: { paddingVertical: 8 },
  cancelBtnText: { fontSize: 13, fontWeight: "600", color: colors.muted },
});
