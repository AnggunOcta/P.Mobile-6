import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  Alert,
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { formatRupiah } from "../../constants/data";
import { useAuth } from "../../context/AuthContext";
import { CartItem, useCart } from "../../context/CartContext";
import { useNotifications } from "../../context/NotificationContext";
import {
  generateReceiptNumber,
  usePlatform,
} from "../../context/PlatformContext";
import { useRentals } from "../../context/RentalContext";
import { uploadMediaToCloudStrict } from "../../lib/mediaUpload";
import {
  formatRentalDate,
  notifyOwnerOfIncomingRental,
  requestNotificationPermission,
  sendRentalSuccessNotification,
} from "../../lib/notifications";
import {
  calculateRentalTotal,
  generateUniqueId,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from "../../lib/rentalDomain";
import { colors, styles } from "../../theme/styles";

export default function Keranjang() {
  const { user } = useAuth();
  const {
    cartItems,
    removeFromCart,
    removeCartItems,
    updateCartItemSnapshot,
  } = useCart();
  const { addRentalNotification } = useNotifications();
  const { submitRentalRequest } = useRentals();
  const {
    myListings,
    isCurrentUserBlocked,
    applyItemDiscount,
    saveOrderExtra,
    submitKtpVerification,
  } = usePlatform();
  const router = useRouter();

  const [pendingCheckout, setPendingCheckout] = useState<{
    mode: "single" | "all";
    target?: CartItem;
  } | null>(null);
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [selfieKtpUri, setSelfieKtpUri] = useState<string | null>(null);
  const [selfieKtpBase64, setSelfieKtpBase64] = useState<string | null>(null);
  const [isSubmittingCheckout, setIsSubmittingCheckout] = useState(false);

  const showAlert = (title: string, message: string) => {
    if (Platform.OS === "web") {
      window.alert(`${title}\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const openCheckoutModal = (mode: "single" | "all", target?: CartItem) => {
    if (!user) {
      showAlert(
        "Login Diperlukan",
        "Silakan masuk terlebih dahulu untuk mengajukan penyewaan."
      );
      router.push("/(auth)/login");
      return;
    }
    if (isCurrentUserBlocked) {
      showAlert(
        "Akun Diblokir",
        "Akun Anda sedang diblokir oleh Admin Platform dan tidak dapat melakukan penyewaan."
      );
      return;
    }
    setAgreedTerms(false);
    setSelfieKtpUri(null);
    setSelfieKtpBase64(null);
    setPendingCheckout({ mode, target });
  };

  const handlePickSelfieKtp = async (source: "camera" | "gallery") => {
    try {
      const perm =
        source === "camera"
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (perm.status !== "granted") {
        showAlert(
          "Izin Ditolak",
          `Aktifkan izin ${source === "camera" ? "kamera" : "galeri"} untuk mengunggah selfie + KTP.`
        );
        return;
      }

      const result =
        source === "camera"
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ["images"],
              quality: 0.55,
              base64: true,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ["images"],
              quality: 0.55,
              base64: true,
            });

      if (!result.canceled && result.assets.length > 0) {
        setSelfieKtpUri(result.assets[0].uri);
        setSelfieKtpBase64(result.assets[0].base64 ?? null);
      }
    } catch {
      showAlert("Gagal", "Tidak dapat mengambil foto selfie + KTP.");
    }
  };

  const notifyCheckoutSuccess = async (
    itemsToRecord: { itemName: string; categoryName: string; status: string }[],
    summaryItemName: string,
    summaryCategoryName: string,
    summaryStatus: string
  ) => {
    const rentalDate = formatRentalDate();

    itemsToRecord.forEach(({ itemName, categoryName, status }) => {
      addRentalNotification({
        itemName,
        categoryName,
        rentalDate,
        status,
      });
    });

    const granted = await requestNotificationPermission();
    if (!granted) return;

    await sendRentalSuccessNotification({
      itemName: summaryItemName,
      categoryName: summaryCategoryName,
      rentalDate,
      status: summaryStatus,
    });
  };

  const validateCartSnapshotsBeforeSubmit = (targets: CartItem[]): boolean => {
    const normalizedMe = user?.email?.trim().toLowerCase() ?? "";
    let priceAdjusted = false;

    for (const ci of targets) {
      const matchedListing = myListings.find((l) => l.id === ci.item.id);
      if (matchedListing) {
        if (
          matchedListing.ownerId === user?.id ||
          matchedListing.ownerEmail.trim().toLowerCase() === normalizedMe
        ) {
          showAlert(
            "Akses Ditolak",
            `Anda tidak dapat menyewa barang milik Anda sendiri ("${ci.item.name}").`
          );
          return false;
        }
        if (
          matchedListing.status !== "approved" ||
          matchedListing.availability === "Sedang Disewa"
        ) {
          showAlert(
            "Barang Tidak Tersedia",
            `"${ci.item.name}" saat ini sedang disewa atau menunggu moderasi Admin.`
          );
          return false;
        }
      }

      const freshItem = applyItemDiscount(
        matchedListing
          ? {
              ...ci.item,
              pricePerDay: matchedListing.pricePerDay,
              discountPercent: matchedListing.discountPercent,
            }
          : ci.item
      );
      const freshTotal = calculateRentalTotal(
        freshItem.pricePerDay,
        ci.durationDays
      );
      if (freshTotal !== ci.totalPrice) {
        updateCartItemSnapshot(ci.id, {
          item: freshItem,
          totalPrice: freshTotal,
        });
        priceAdjusted = true;
      }
    }

    if (priceAdjusted) {
      showAlert(
        "Harga Promo / Tarif Diperbarui",
        "Tarif atau diskon barang di keranjang baru saja berubah. Harga keranjang telah diperbarui; silakan periksa kembali lalu kirim ulang pengajuan."
      );
      return false;
    }

    return true;
  };

  const submitCartTargets = async (targets: CartItem[]) => {
    if (!selfieKtpUri || targets.length === 0 || isSubmittingCheckout) return;
    if (!validateCartSnapshotsBeforeSubmit(targets)) return;

    setIsSubmittingCheckout(true);
    try {
      const ktpUpload = await uploadMediaToCloudStrict(selfieKtpUri, "ktp", {
        base64: selfieKtpBase64,
        ownerUserId: user?.id,
      });

      if (!ktpUpload.ok) {
        showAlert("Unggah KTP Gagal", ktpUpload.error);
        return;
      }

      const renterName =
        user?.user_metadata?.full_name ||
        user?.email?.split("@")[0] ||
        "Pengguna";
      const renterEmail = user?.email || "pengguna@sewakuy.id";

      const succeededCartIds: string[] = [];
      const succeededOrders: {
        orderId: string;
        receiptNumber: string;
        itemName: string;
        categoryName: string;
        statusLabel: string;
      }[] = [];
      const failedItems: { name: string; error: string }[] = [];

      for (const cartItem of targets) {
        const ownerListing = myListings.find((l) => l.id === cartItem.item.id);
        const startAt =
          cartItem.scheduledStartAt &&
          Date.parse(cartItem.scheduledStartAt) > Date.now()
            ? cartItem.scheduledStartAt
            : new Date(Date.now() + 20 * 60_000).toISOString();

        const res = await submitRentalRequest({
          item: cartItem.item,
          categoryName: cartItem.categoryName,
          durationDays: cartItem.durationDays,
          scheduledStartAt: startAt,
          agreedTerms: true,
          ownerId: ownerListing?.ownerId,
          ownerEmail:
            ownerListing?.ownerEmail ??
            cartItem.item.storeEmail ??
            "official@sewakuy.id",
          ownerName:
            ownerListing?.ownerName ??
            cartItem.item.storeName ??
            "Mitra Sewakuy Official",
          discountPercent: cartItem.item.discountPercent,
          idempotencyKey: generateUniqueId(`cart_${cartItem.item.id}`),
        });

        if (res.ok) {
          succeededCartIds.push(cartItem.id);
          const officialOrder = res.order;
          const receiptNum =
            officialOrder.receiptNumber || generateReceiptNumber();

          saveOrderExtra({
            orderKey: officialOrder.id,
            receiptNumber: receiptNum,
            itemId: cartItem.item.id,
            itemName: cartItem.item.name,
            categoryName: cartItem.categoryName,
            renterName,
            renterEmail,
            durationDays: cartItem.durationDays,
            pricePerDay: cartItem.item.pricePerDay,
            totalPrice: cartItem.totalPrice,
            rentedAt: officialOrder.confirmedAt,
            agreedTerms: true,
            paymentMethod: PAYMENT_STATUS_LABELS[officialOrder.paymentStatus],
            rentalStatus: "Sedang Disewa",
          });

          submitKtpVerification({
            orderId: officialOrder.id,
            itemName: cartItem.item.name,
            selfieKtpUri: ktpUpload.uri,
            attemptNumber: 1,
          });

          if (
            !res.isDuplicate &&
            ownerListing &&
            ownerListing.ownerEmail.trim().toLowerCase() !==
              renterEmail.trim().toLowerCase()
          ) {
            void notifyOwnerOfIncomingRental({
              ownerEmail: ownerListing.ownerEmail,
              ownerPushToken: ownerListing.ownerPushToken,
              renterName,
              renterEmail,
              itemId: cartItem.item.id,
              itemName: cartItem.item.name,
              categoryName: cartItem.categoryName,
              durationDays: cartItem.durationDays,
              totalPrice: cartItem.totalPrice,
              rentalDate: formatRentalDate(new Date(startAt)),
            });
          }

          succeededOrders.push({
            orderId: officialOrder.id,
            receiptNumber: receiptNum,
            itemName: cartItem.item.name,
            categoryName: cartItem.categoryName,
            statusLabel: ORDER_STATUS_LABELS[officialOrder.orderStatus],
          });
        } else {
          failedItems.push({ name: cartItem.item.name, error: res.error });
        }
      }

      if (succeededCartIds.length > 0) {
        if (targets.length === 1) {
          removeFromCart(succeededCartIds[0]);
        } else {
          removeCartItems(succeededCartIds);
        }

        const itemNames = succeededOrders.map((o) => o.itemName).join(", ");
        const categoryNames = Array.from(
          new Set(succeededOrders.map((o) => o.categoryName))
        ).join(", ");
        await notifyCheckoutSuccess(
          succeededOrders.map((o) => ({
            itemName: o.itemName,
            categoryName: o.categoryName,
            status: o.statusLabel,
          })),
          itemNames,
          categoryNames,
          succeededOrders[0].statusLabel
        );
      }

      setPendingCheckout(null);

      if (succeededOrders.length === 0) {
        showAlert(
          "Pengajuan Sewa Gagal",
          failedItems.map((f) => `• ${f.name}: ${f.error}`).join("\n")
        );
        return;
      }

      if (failedItems.length > 0) {
        showAlert(
          "Sebagian Berhasil Diajukan",
          `${succeededOrders.length} barang berhasil dikirim untuk verifikasi KTP, ${failedItems.length} barang tetap di keranjang karena gagal:\n` +
            failedItems.map((f) => `• ${f.name}: ${f.error}`).join("\n")
        );
        return;
      }

      if (Platform.OS === "web") {
        alert(
          `${succeededOrders.length} pengajuan sewa dikirim!\nNo. Pesanan: ${succeededOrders[0].receiptNumber}\nMenunggu verifikasi KTP Admin & persetujuan pemilik.`
        );
        router.push("/(tabs)/sewa-saya");
      } else {
        Alert.alert(
          "Pengajuan Sewa Terkirim",
          targets.length === 1
            ? `${succeededOrders[0].itemName} diajukan (No. ${succeededOrders[0].receiptNumber}).\nMenunggu verifikasi KTP Admin & persetujuan pemilik sebelum pembayaran QRIS dibuka.`
            : `${succeededOrders.length} barang berhasil diajukan untuk verifikasi KTP & persetujuan pemilik.`,
          [
            {
              text: "Ke Pesanan Saya",
              onPress: () => router.push("/(tabs)/sewa-saya"),
            },
            ...(targets.length === 1
              ? [
                  {
                    text: "Lihat Detail Pesanan",
                    onPress: () =>
                      router.push({
                        pathname: "/receipt/[orderId]",
                        params: { orderId: succeededOrders[0].orderId },
                      }),
                  },
                ]
              : []),
          ]
        );
      }
    } finally {
      setIsSubmittingCheckout(false);
    }
  };

  const handleConfirmModalCheckout = () => {
    if (!pendingCheckout) return;
    if (!agreedTerms) {
      showAlert(
        "Persetujuan Wajib",
        "Centang persetujuan syarat peminjaman & ketentuan denda terlebih dahulu."
      );
      return;
    }
    if (!selfieKtpUri) {
      showAlert(
        "Jaminan KTP Wajib",
        "Unggah foto diri (selfie) bersama KTP sebelum pesanan diproses."
      );
      return;
    }

    const targets =
      pendingCheckout.mode === "single" && pendingCheckout.target
        ? [pendingCheckout.target]
        : cartItems;
    void submitCartTargets(targets);
  };

  const totalAllPrice = cartItems.reduce((sum, item) => sum + item.totalPrice, 0);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <FlatList
        data={cartItems}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.rentalListContent, { paddingBottom: 110 }]}
        ListHeaderComponent={
          <View style={styles.rentalListHeader}>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.greeting}>Keranjang</Text>
                <Text style={styles.subGreeting}>
                  {cartItems.length === 0
                    ? "Keranjang belanja kamu masih kosong"
                    : `${cartItems.length} barang siap disewa`}
                </Text>
              </View>
              <Pressable
                onPress={() => router.push("/notifikasi-keranjang")}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  backgroundColor: "#fde8c4",
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 12,
                }}
              >
                <Ionicons
                  name="notifications-outline"
                  size={16}
                  color={colors.primary}
                />
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "700",
                    color: colors.primary,
                  }}
                >
                  Notifikasi
                </Text>
              </Pressable>
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="cart-outline" size={48} color={colors.muted} />
            <Text style={[styles.nearName, { marginTop: 12 }]}>
              Keranjang Masih Kosong
            </Text>
            <Text style={styles.emptyText}>
              Pilih barang di beranda lalu tekan tombol &quot;+ Keranjang&quot;.
            </Text>
          </View>
        }
        renderItem={({ item: cartItem }) => (
          <View style={[styles.rentalOrderCard, { position: "relative" }]}>
            <Image
              source={{
                uri:
                  cartItem.item.imageUrl ??
                  `https://picsum.photos/seed/${cartItem.item.imageSeed}/400/300`,
              }}
              style={styles.rentalOrderImage}
            />
            <View style={styles.rentalOrderDetails}>
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                }}
              >
                <Text style={styles.nearCategory}>
                  {cartItem.categoryName.toUpperCase()}
                </Text>
                <Pressable
                  onPress={() => removeFromCart(cartItem.id)}
                  hitSlop={8}
                >
                  <Ionicons name="trash-outline" size={18} color="#ef4444" />
                </Pressable>
              </View>

              <Text style={styles.nearName} numberOfLines={2}>
                {cartItem.item.name}
              </Text>
              <Text style={styles.nearSub}>
                {formatRupiah(cartItem.item.pricePerDay)} /hari ×{" "}
                {cartItem.durationDays} hari
              </Text>

              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginTop: 8,
                }}
              >
                <Text style={[styles.price, { fontSize: 16 }]}>
                  {formatRupiah(cartItem.totalPrice)}
                </Text>

                <Pressable
                  style={[styles.ctaBtn, { paddingHorizontal: 14, paddingVertical: 6 }]}
                  onPress={() => openCheckoutModal("single", cartItem)}
                >
                  <Text style={[styles.ctaBtnText, { fontSize: 12 }]}>Sewa</Text>
                </Pressable>
              </View>
            </View>
          </View>
        )}
        ListFooterComponent={
          cartItems.length > 0 ? (
            <View
              style={[
                styles.guarantee,
                { marginTop: 16, alignItems: "center" },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.nearSub}>Total Semua Keranjang</Text>
                <Text style={[styles.price, { fontSize: 18 }]}>
                  {formatRupiah(totalAllPrice)}
                </Text>
              </View>
              <Pressable
                style={[styles.ctaBtn, { paddingHorizontal: 20 }]}
                onPress={() => openCheckoutModal("all")}
              >
                <Text style={styles.ctaBtnText}>Sewa Semua</Text>
              </Pressable>
            </View>
          ) : undefined
        }
      />

      {/* Modal Persyaratan, Ketentuan Denda & Unggah Selfie KTP saat Checkout Keranjang */}
      <Modal
        visible={pendingCheckout !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setPendingCheckout(null)}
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
              maxWidth: 420,
              width: "100%",
              alignSelf: "center",
            }}
          >
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 12,
              }}
            >
              <Text style={{ fontSize: 16, fontWeight: "800", color: colors.text }}>
                Syarat Sewa &amp; Jaminan KTP
              </Text>
              <Pressable onPress={() => setPendingCheckout(null)}>
                <Ionicons name="close" size={22} color={colors.text} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 10 }}>
              <View
                style={{
                  backgroundColor: "#fffbeb",
                  borderRadius: 12,
                  padding: 12,
                  gap: 5,
                  borderWidth: 1,
                  borderColor: "#fde68a",
                }}
              >
                <Text style={{ fontSize: 12, color: colors.text, lineHeight: 18 }}>
                  • <Text style={{ fontWeight: "700" }}>Denda Keterlambatan:</Text>{" "}
                  Rp 25.000/jam (lewat 6 jam dikenakan 100% tarif harian).
                </Text>
                <Text style={{ fontSize: 12, color: colors.text, lineHeight: 18 }}>
                  • <Text style={{ fontWeight: "700" }}>Denda Kerusakan:</Text>{" "}
                  Biaya perbaikan atau ganti rugi ditanggung penyewa.
                </Text>
                <Text style={{ fontSize: 12, color: colors.text, lineHeight: 18 }}>
                  • <Text style={{ fontWeight: "700" }}>Video Pengembalian:</Text>{" "}
                  Wajib unggah video kondisi akhir saat pengembalian.
                </Text>
              </View>

              <Pressable
                onPress={() => setAgreedTerms((prev) => !prev)}
                style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                <Ionicons
                  name={agreedTerms ? "checkbox" : "square-outline"}
                  size={22}
                  color={agreedTerms ? colors.primary : colors.muted}
                />
                <Text style={{ flex: 1, fontSize: 12, fontWeight: "600", color: colors.text }}>
                  Saya menyetujui syarat peminjaman &amp; ketentuan denda di atas.
                </Text>
              </Pressable>

              <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>
                Foto Diri (Selfie) + KTP (Wajib)
              </Text>
              {selfieKtpUri ? (
                <Image
                  source={{ uri: selfieKtpUri }}
                  style={{ width: "100%", height: 130, borderRadius: 12 }}
                />
              ) : null}

              <View style={{ flexDirection: "row", gap: 8 }}>
                <TouchableOpacity
                  style={{
                    flex: 1,
                    backgroundColor: colors.primary,
                    paddingVertical: 10,
                    borderRadius: 12,
                    alignItems: "center",
                  }}
                  onPress={() => void handlePickSelfieKtp("camera")}
                >
                  <Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>
                    Kamera Selfie KTP
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={{
                    flex: 1,
                    backgroundColor: "#fde8c4",
                    paddingVertical: 10,
                    borderRadius: 12,
                    alignItems: "center",
                  }}
                  onPress={() => void handlePickSelfieKtp("gallery")}
                >
                  <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "700" }}>
                    Pilih Galeri
                  </Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={{
                  backgroundColor: colors.accent,
                  paddingVertical: 13,
                  borderRadius: 12,
                  alignItems: "center",
                  marginTop: 6,
                  opacity: isSubmittingCheckout ? 0.5 : 1,
                }}
                disabled={isSubmittingCheckout}
                onPress={handleConfirmModalCheckout}
              >
                <Text style={{ color: "#3b2300", fontSize: 14, fontWeight: "800" }}>
                  {isSubmittingCheckout
                    ? "Mengirim Pengajuan..."
                    : "Ajukan Sewa & Verifikasi"}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
