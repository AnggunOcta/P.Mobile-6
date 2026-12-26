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
import QrisPaymentModal from "../../components/QrisPaymentModal";
import { formatRupiah } from "../../constants/data";
import { useAuth } from "../../context/AuthContext";
import { CartItem, useCart } from "../../context/CartContext";
import { useNotifications } from "../../context/NotificationContext";
import {
  generateOrderKey,
  generateReceiptNumber,
  usePlatform,
} from "../../context/PlatformContext";
import { createRentalOrder, useRentals } from "../../context/RentalContext";
import {
  formatRentalDate,
  notifyOwnerOfIncomingRental,
  requestNotificationPermission,
  sendRentalSuccessNotification,
} from "../../lib/notifications";
import { colors, styles } from "../../theme/styles";

export default function Keranjang() {
  const { user } = useAuth();
  const { cartItems, removeFromCart, clearCart } = useCart();
  const { addRentalNotification } = useNotifications();
  const { addOrder } = useRentals();
  const {
    myListings,
    isCurrentUserBlocked,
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
  const [qrisCheckout, setQrisCheckout] = useState<{
    mode: "single" | "all";
    target?: CartItem;
    ktpPhotoUri: string;
    refCode: string;
  } | null>(null);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);

  const showAlert = (title: string, message: string) => {
    if (Platform.OS === "web") {
      window.alert(`${title}\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const openCheckoutModal = (mode: "single" | "all", target?: CartItem) => {
    if (isCurrentUserBlocked) {
      showAlert(
        "Akun Diblokir",
        "Akun Anda sedang diblokir oleh Admin Platform dan tidak dapat melakukan penyewaan."
      );
      return;
    }
    setAgreedTerms(false);
    setSelfieKtpUri(null);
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
      showAlert("Gagal", "Tidak dapat mengambil foto selfie + KTP.");
    }
  };

  const notifyCheckoutSuccess = async (
    itemsToRecord: { itemName: string; categoryName: string }[],
    summaryItemName: string,
    summaryCategoryName: string
  ) => {
    const rentalDate = formatRentalDate();

    itemsToRecord.forEach(({ itemName, categoryName }) => {
      addRentalNotification({
        itemName,
        categoryName,
        rentalDate,
        status: "Berhasil Disewa",
      });
    });

    const granted = await requestNotificationPermission();
    if (!granted) return;

    await sendRentalSuccessNotification({
      itemName: summaryItemName,
      categoryName: summaryCategoryName,
      rentalDate,
      status: "Berhasil Disewa",
    });
  };

  const processCheckoutSingle = async (
    cartItem: CartItem,
    ktpPhotoUri: string
  ) => {
    const createdId = await addOrder(
      createRentalOrder(
        cartItem.item,
        cartItem.categoryName,
        cartItem.durationDays
      )
    );
    const orderKey = createdId ?? generateOrderKey();
    const receiptNumber = generateReceiptNumber();
    const renterName =
      user?.user_metadata?.full_name || user?.email?.split("@")[0] || "Pengguna";
    const renterEmail = user?.email || "pengguna@sewakuy.id";

    saveOrderExtra({
      orderKey,
      receiptNumber,
      itemId: cartItem.item.id,
      itemName: cartItem.item.name,
      categoryName: cartItem.categoryName,
      renterName,
      renterEmail,
      durationDays: cartItem.durationDays,
      pricePerDay: cartItem.item.pricePerDay,
      totalPrice: cartItem.totalPrice,
      rentedAt: new Date().toISOString(),
      agreedTerms: true,
      paymentMethod: "QRIS (Lunas)",
      selfieKtpUri: ktpPhotoUri,
      rentalStatus: "Sedang Disewa",
    });

    submitKtpVerification({
      orderId: orderKey,
      itemName: cartItem.item.name,
      selfieKtpUri: ktpPhotoUri,
    });

    if (createdId) {
      await notifyCheckoutSuccess(
        [{ itemName: cartItem.item.name, categoryName: cartItem.categoryName }],
        cartItem.item.name,
        cartItem.categoryName
      );

      const ownerListing = myListings.find(
        (listing) => listing.id === cartItem.item.id
      );
      if (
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
          rentalDate: formatRentalDate(),
        });
      }
    }

    removeFromCart(cartItem.id);

    if (Platform.OS === "web") {
      alert(
        `${cartItem.item.name} berhasil disewa!\nNo. Bukti Sewa: ${receiptNumber}`
      );
      router.push("/(tabs)/sewa-saya");
    } else {
      Alert.alert(
        "Sewa Berhasil",
        `${cartItem.item.name} berhasil disewa.\nNo. Bukti Sewa: ${receiptNumber}`,
        [
          {
            text: "Ke Pesanan Saya",
            onPress: () => router.push("/(tabs)/sewa-saya"),
          },
          {
            text: "Lihat Bukti Sewa",
            onPress: () =>
              router.push({
                pathname: "/receipt/[orderId]",
                params: { orderId: orderKey },
              }),
          },
        ]
      );
    }
  };

  const processCheckoutAll = async (ktpPhotoUri: string) => {
    const renterName =
      user?.user_metadata?.full_name || user?.email?.split("@")[0] || "Pengguna";
    const renterEmail = user?.email || "pengguna@sewakuy.id";

    const createdIds = await Promise.all(
      cartItems.map((cartItem) =>
        addOrder(
          createRentalOrder(
            cartItem.item,
            cartItem.categoryName,
            cartItem.durationDays
          )
        )
      )
    );

    cartItems.forEach((cartItem, index) => {
      const orderKey = createdIds[index] ?? generateOrderKey();
      saveOrderExtra({
        orderKey,
        receiptNumber: generateReceiptNumber(),
        itemId: cartItem.item.id,
        itemName: cartItem.item.name,
        categoryName: cartItem.categoryName,
        renterName,
        renterEmail,
        durationDays: cartItem.durationDays,
        pricePerDay: cartItem.item.pricePerDay,
        totalPrice: cartItem.totalPrice,
        rentedAt: new Date().toISOString(),
        agreedTerms: true,
        paymentMethod: "QRIS (Lunas)",
        selfieKtpUri: ktpPhotoUri,
        rentalStatus: "Sedang Disewa",
      });

      submitKtpVerification({
        orderId: orderKey,
        itemName: cartItem.item.name,
        selfieKtpUri: ktpPhotoUri,
      });
    });

    const savedItems = cartItems.filter((_, index) => Boolean(createdIds[index]));
    if (savedItems.length > 0) {
      const itemNames = savedItems.map((c) => c.item.name).join(", ");
      const categoryNames = Array.from(
        new Set(savedItems.map((c) => c.categoryName))
      ).join(", ");
      await notifyCheckoutSuccess(
        savedItems.map((c) => ({
          itemName: c.item.name,
          categoryName: c.categoryName,
        })),
        itemNames,
        categoryNames
      );

      const rentalDate = formatRentalDate();
      savedItems.forEach((cartItem) => {
        const ownerListing = myListings.find(
          (listing) => listing.id === cartItem.item.id
        );
        if (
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
            rentalDate,
          });
        }
      });
    }

    clearCart();

    if (Platform.OS === "web") {
      alert("Semua barang di keranjang berhasil disewa!");
      router.push("/(tabs)/sewa-saya");
    } else {
      Alert.alert(
        "Sewa Berhasil",
        "Semua barang di keranjang berhasil dipesan dan E-Receipt telah dibuat.",
        [
          {
            text: "Ke Pesanan Saya",
            onPress: () => router.push("/(tabs)/sewa-saya"),
          },
          { text: "Tutup", style: "cancel" },
        ]
      );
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

    const current = pendingCheckout;
    const photo = selfieKtpUri;
    setPendingCheckout(null);
    setQrisCheckout({
      mode: current.mode,
      target: current.target,
      ktpPhotoUri: photo,
      refCode: generateReceiptNumber(),
    });
  };

  const handleConfirmQrisCartPayment = async () => {
    if (!qrisCheckout) return;
    setIsProcessingPayment(true);
    try {
      const current = qrisCheckout;
      setQrisCheckout(null);
      if (current.mode === "single" && current.target) {
        await processCheckoutSingle(current.target, current.ktpPhotoUri);
      } else {
        await processCheckoutAll(current.ktpPhotoUri);
      }
    } finally {
      setIsProcessingPayment(false);
    }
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
                }}
                onPress={handleConfirmModalCheckout}
              >
                <Text style={{ color: "#3b2300", fontSize: 14, fontWeight: "800" }}>
                  Lanjut ke Pembayaran QRIS
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <QrisPaymentModal
        visible={qrisCheckout !== null}
        itemName={
          qrisCheckout?.mode === "single" && qrisCheckout.target
            ? qrisCheckout.target.item.name
            : `${cartItems.length} Barang di Keranjang`
        }
        totalPrice={
          qrisCheckout?.mode === "single" && qrisCheckout.target
            ? qrisCheckout.target.totalPrice
            : totalAllPrice
        }
        referenceCode={qrisCheckout?.refCode ?? ""}
        isSubmitting={isProcessingPayment}
        onCancel={() => setQrisCheckout(null)}
        onConfirmPaid={() => void handleConfirmQrisCartPayment()}
      />
    </SafeAreaView>
  );
}
