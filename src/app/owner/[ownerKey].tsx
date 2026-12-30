import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Alert,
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
import ItemCard from "../../components/ItemCard";
import {
  items as catalogItems,
  PARTNER_STORES,
} from "../../constants/data";
import type { RentalItem } from "../../constants/types";
import { useAuth } from "../../context/AuthContext";
import {
  buildPrivateChatKey,
  usePlatform,
} from "../../context/PlatformContext";
import { useRentals } from "../../context/RentalContext";
import { openLocationInMaps } from "../../lib/location";
import { canSubmitOrderReview } from "../../lib/rentalDomain";
import { colors } from "../../theme/styles";

type OwnerTab = "produk" | "penilaian";

export default function OwnerProfileScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const {
    ownerKey,
    ownerName: ownerNameParam,
    location: locationParam,
    fromItemId,
    fromItemName,
  } = useLocalSearchParams<{
    ownerKey: string;
    ownerName?: string;
    location?: string;
    fromItemId?: string;
    fromItemName?: string;
  }>();

  const {
    myListings,
    managedUsers,
    ownerReviews,
    addOwnerReview,
    applyItemDiscount,
  } = usePlatform();
  const { orders } = useRentals();

  const normalizedOwnerEmail = useMemo(() => {
    try {
      return decodeURIComponent(ownerKey || "official@sewakuy.id")
        .trim()
        .toLowerCase();
    } catch {
      return (ownerKey || "official@sewakuy.id").trim().toLowerCase();
    }
  }, [ownerKey]);

  const normalizedUserEmail = user?.email?.trim().toLowerCase() ?? "";
  const isViewingSelf =
    Boolean(normalizedUserEmail) &&
    normalizedUserEmail === normalizedOwnerEmail;

  const isOfficial = normalizedOwnerEmail === "official@sewakuy.id";

  const matchedPartnerStore = useMemo(
    () =>
      Object.values(PARTNER_STORES).find(
        (store) => store.email.trim().toLowerCase() === normalizedOwnerEmail
      ),
    [normalizedOwnerEmail]
  );

  const matchedUser = useMemo(
    () =>
      managedUsers.find(
        (u) => u.email.trim().toLowerCase() === normalizedOwnerEmail
      ),
    [managedUsers, normalizedOwnerEmail]
  );

  const ownerListings = useMemo(
    () =>
      myListings.filter(
        (l) =>
          l.status === "approved" &&
          l.ownerEmail.trim().toLowerCase() === normalizedOwnerEmail
      ),
    [myListings, normalizedOwnerEmail]
  );

  const reviews = useMemo(
    () =>
      ownerReviews.filter(
        (rev) => rev.ownerEmail.trim().toLowerCase() === normalizedOwnerEmail
      ),
    [ownerReviews, normalizedOwnerEmail]
  );

  const averageRating = useMemo(() => {
    if (reviews.length === 0) return 0;
    const total = reviews.reduce((sum, rev) => sum + rev.rating, 0);
    return total / reviews.length;
  }, [reviews]);

  const ownerProducts = useMemo<RentalItem[]>(() => {
    if (matchedPartnerStore) {
      return catalogItems
        .filter(
          (prod) =>
            prod.storeEmail?.trim().toLowerCase() === normalizedOwnerEmail
        )
        .map((prod) => applyItemDiscount(prod));
    }
    if (isOfficial) {
      return catalogItems.map((prod) => applyItemDiscount(prod));
    }
    return ownerListings.map((listing) =>
      applyItemDiscount({
        id: listing.id,
        name: listing.name,
        categoryId: listing.categoryId,
        pricePerDay: listing.pricePerDay,
        discountPercent: listing.discountPercent,
        rating: averageRating > 0 ? Number(averageRating.toFixed(1)) : 0,
        area: listing.pickupLocation,
        address: listing.pickupLocation,
        latitude: listing.latitude,
        longitude: listing.longitude,
        imageSeed: listing.id,
        imageUrl: listing.photoUri,
        badge: `Disewakan oleh ${listing.ownerName}`,
      })
    );
  }, [
    matchedPartnerStore,
    normalizedOwnerEmail,
    isOfficial,
    ownerListings,
    applyItemDiscount,
    averageRating,
  ]);

  const ratingBreakdown = useMemo(() => {
    return [5, 4, 3, 2, 1].map((star) => {
      const count = reviews.filter((r) => Math.round(r.rating) === star).length;
      const pct = reviews.length > 0 ? Math.round((count / reviews.length) * 100) : 0;
      return { star, count, pct };
    });
  }, [reviews]);

  const [activeTab, setActiveTab] = useState<OwnerTab>("produk");
  const [draftRating, setDraftRating] = useState<number>(5);
  const [draftComment, setDraftComment] = useState("");
  const [selectedReviewItemName, setSelectedReviewItemName] = useState<string>(
    fromItemName || ownerProducts[0]?.name || ""
  );

  const showNotice = (title: string, message: string) => {
    if (Platform.OS === "web") {
      window.alert(`${title}\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const resolvedOwnerName =
    matchedPartnerStore?.name ||
    ownerNameParam ||
    ownerListings[0]?.ownerName ||
    matchedUser?.name ||
    (isOfficial
      ? "Mitra Sewakuy Official"
      : normalizedOwnerEmail.split("@")[0] || "Pemilik Barang");

  const resolvedLocation =
    matchedPartnerStore?.address ||
    locationParam ||
    ownerListings[0]?.pickupLocation ||
    ownerProducts[0]?.address ||
    ownerProducts[0]?.area ||
    "Malang, Jawa Timur";

  const resolvedLat =
    matchedPartnerStore?.latitude ??
    ownerListings[0]?.latitude ??
    ownerProducts[0]?.latitude;
  const resolvedLng =
    matchedPartnerStore?.longitude ??
    ownerListings[0]?.longitude ??
    ownerProducts[0]?.longitude;

  const eligibleReviewOrder = useMemo(() => {
    if (!normalizedUserEmail || isViewingSelf) return null;
    const existingReviews = ownerReviews.map((r) => ({
      orderId: (r as typeof r & { orderId?: string }).orderId,
    }));
    return (
      orders.find((order) => {
        if (
          (order.ownerEmail ?? "").trim().toLowerCase() !== normalizedOwnerEmail
        ) {
          return false;
        }
        return canSubmitOrderReview({
          orderStatus: order.orderStatus,
          orderId: order.id,
          orderRenterId: order.userId,
          orderRenterEmail: order.renterEmail,
          orderOwnerEmail: order.ownerEmail,
          viewerUserId: user?.id,
          viewerEmail: normalizedUserEmail,
          existingReviews,
        }).allowed;
      }) ?? null
    );
  }, [
    orders,
    normalizedUserEmail,
    isViewingSelf,
    normalizedOwnerEmail,
    ownerReviews,
    user?.id,
  ]);

  const handleSubmitReview = async () => {
    if (!user) {
      showNotice("Login Diperlukan", "Silakan login untuk memberi penilaian.");
      router.push("/(auth)/login");
      return;
    }
    if (isViewingSelf) {
      showNotice(
        "Tidak Diizinkan",
        "Anda tidak dapat memberi penilaian pada akun Anda sendiri."
      );
      return;
    }
    if (!eligibleReviewOrder) {
      showNotice(
        "Belum Memenuhi Syarat Ulasan",
        "Penilaian hanya dapat dikirim setelah Anda memiliki transaksi sewa berstatus Selesai Dikembalikan yang belum diulas."
      );
      return;
    }
    const cleanComment = draftComment.trim();
    if (!cleanComment) {
      showNotice("Ulasan Kosong", "Tuliskan komentar penilaian terlebih dahulu.");
      return;
    }

    const res = await addOwnerReview({
      ownerEmail: normalizedOwnerEmail,
      orderId: eligibleReviewOrder.id,
      itemId: eligibleReviewOrder.itemId,
      itemName: selectedReviewItemName || eligibleReviewOrder.name,
      rating: draftRating,
      comment: cleanComment,
      order: eligibleReviewOrder,
    });

    if (!res.ok) {
      showNotice("Penilaian Ditolak", res.error ?? "Gagal menyimpan penilaian.");
      return;
    }

    setDraftComment("");
    setDraftRating(5);
    showNotice(
      "Penilaian Terkirim",
      `Terima kasih! Rating ${draftRating}★ untuk ${resolvedOwnerName} telah ditambahkan.`
    );
  };

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)");
    }
  };

  const formatDate = (iso: string): string => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "-";
    return d.toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };

  const chatTargetItemId = fromItemId || ownerProducts[0]?.id || "general";
  const chatTargetItemName =
    fromItemName || ownerProducts[0]?.name || resolvedOwnerName;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {/* Top Bar */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={handleBack}>
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            Profil Pemilik Barang
          </Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {resolvedOwnerName}
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* Kartu Identitas Akun Pemilik */}
        <View style={styles.ownerCard}>
          <View style={styles.ownerTopRow}>
            <View style={styles.ownerAvatar}>
              <Text style={styles.ownerAvatarText}>
                {resolvedOwnerName.charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={styles.nameRow}>
                <Text style={styles.ownerName} numberOfLines={1}>
                  {resolvedOwnerName}
                </Text>
                <Ionicons name="checkmark-circle" size={16} color="#1d4ed8" />
              </View>
              <Text style={styles.ownerEmail} numberOfLines={1}>
                {normalizedOwnerEmail}
              </Text>
              <TouchableOpacity
                style={styles.locationRow}
                onPress={() =>
                  void openLocationInMaps({
                    latitude: resolvedLat,
                    longitude: resolvedLng,
                    address: resolvedLocation,
                    preferAddress: Boolean(matchedPartnerStore),
                  })
                }
              >
                <Ionicons name="location" size={14} color="#dc2626" />
                <Text style={styles.locationLink} numberOfLines={1}>
                  {resolvedLocation} (Buka Maps)
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <View style={styles.starStatLine}>
                <Ionicons name="star" size={15} color="#f59e0b" />
                <Text style={styles.statValue}>{averageRating.toFixed(1)}</Text>
              </View>
              <Text style={styles.statLabel}>Rating</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statValue}>{ownerProducts.length}</Text>
              <Text style={styles.statLabel}>Produk</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statValue}>{reviews.length}</Text>
              <Text style={styles.statLabel}>Penilaian</Text>
            </View>
          </View>

          {!isViewingSelf ? (
            <TouchableOpacity
              style={styles.chatOwnerBtn}
              onPress={() => {
                if (!user) {
                  router.push("/(auth)/login");
                  return;
                }
                router.push({
                  pathname: "/chat/[itemId]",
                  params: {
                    itemId: buildPrivateChatKey(
                      chatTargetItemId,
                      normalizedUserEmail
                    ),
                    itemName: chatTargetItemName,
                    area: resolvedLocation,
                  },
                });
              }}
            >
              <Ionicons
                name="chatbubble-ellipses-outline"
                size={18}
                color="#ffffff"
              />
              <Text style={styles.chatOwnerBtnText}>
                Chat Pemilik Sekarang
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Tab Produk vs Penilaian & Rating */}
        <View style={styles.tabRow}>
          <TouchableOpacity
            style={[
              styles.tabBtn,
              activeTab === "produk" && styles.tabBtnActive,
            ]}
            onPress={() => setActiveTab("produk")}
          >
            <Ionicons
              name="cube-outline"
              size={16}
              color={activeTab === "produk" ? "#ffffff" : colors.muted}
            />
            <Text
              style={[
                styles.tabBtnText,
                activeTab === "produk" && styles.tabBtnTextActive,
              ]}
            >
              Produk ({ownerProducts.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.tabBtn,
              activeTab === "penilaian" && styles.tabBtnActive,
            ]}
            onPress={() => setActiveTab("penilaian")}
          >
            <Ionicons
              name="star-outline"
              size={16}
              color={activeTab === "penilaian" ? "#ffffff" : colors.muted}
            />
            <Text
              style={[
                styles.tabBtnText,
                activeTab === "penilaian" && styles.tabBtnTextActive,
              ]}
            >
              Penilaian ({reviews.length})
            </Text>
          </TouchableOpacity>
        </View>

        {/* Konten Tab 1: Daftar Produk Pemilik */}
        {activeTab === "produk" ? (
          ownerProducts.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="cube-outline" size={34} color={colors.muted} />
              <Text style={styles.emptyText}>
                Pemilik ini belum memiliki produk aktif yang disewakan.
              </Text>
            </View>
          ) : (
            <View style={styles.productsGrid}>
              {ownerProducts.map((prod) => (
                <View key={prod.id} style={styles.gridCol}>
                  <ItemCard item={prod} />
                </View>
              ))}
            </View>
          )
        ) : (
          /* Konten Tab 2: Penilaian & Rating */
          <View style={{ gap: 14 }}>
            {/* Ringkasan Rating */}
            <View style={styles.ratingSummaryCard}>
              <View style={styles.ratingScoreCol}>
                <Text style={styles.bigScore}>{averageRating.toFixed(1)}</Text>
                <View style={styles.starsRow}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Ionicons
                      key={star}
                      name={
                        star <= Math.round(averageRating)
                          ? "star"
                          : "star-outline"
                      }
                      size={14}
                      color="#f59e0b"
                    />
                  ))}
                </View>
                <Text style={styles.ratingCountText}>
                  {reviews.length} penilaian
                </Text>
              </View>

              <View style={styles.ratingBarsCol}>
                {ratingBreakdown.map((row) => (
                  <View key={row.star} style={styles.barRow}>
                    <Text style={styles.barStarLabel}>{row.star}★</Text>
                    <View style={styles.barTrack}>
                      <View
                        style={[styles.barFill, { width: `${row.pct}%` }]}
                      />
                    </View>
                    <Text style={styles.barCountLabel}>{row.count}</Text>
                  </View>
                ))}
              </View>
            </View>

            {/* Form Tulis Penilaian (hanya terbuka untuk pesanan selesai yang terverifikasi) */}
            {!isViewingSelf && eligibleReviewOrder ? (
              <View style={styles.reviewFormCard}>
                <Text style={styles.formTitle}>
                  Beri Penilaian &amp; Rating untuk {resolvedOwnerName}
                </Text>
                <View style={styles.starPickerRow}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Pressable
                      key={star}
                      onPress={() => setDraftRating(star)}
                      style={styles.starTap}
                    >
                      <Ionicons
                        name={star <= draftRating ? "star" : "star-outline"}
                        size={28}
                        color="#f59e0b"
                      />
                    </Pressable>
                  ))}
                  <Text style={styles.starPickerText}>{draftRating} / 5</Text>
                </View>

                {ownerProducts.length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 6 }}
                  >
                    {ownerProducts.slice(0, 6).map((prod) => {
                      const active = selectedReviewItemName === prod.name;
                      return (
                        <Pressable
                          key={prod.id}
                          style={[
                            styles.itemChip,
                            active && styles.itemChipActive,
                          ]}
                          onPress={() => setSelectedReviewItemName(prod.name)}
                        >
                          <Text
                            style={[
                              styles.itemChipText,
                              active && styles.itemChipTextActive,
                            ]}
                            numberOfLines={1}
                          >
                            {prod.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                ) : null}

                <TextInput
                  style={styles.commentInput}
                  placeholder="Tulis pengalaman sewa, kondisi barang, atau keramahan pemilik..."
                  placeholderTextColor="#9ca3af"
                  multiline
                  value={draftComment}
                  onChangeText={setDraftComment}
                />

                <TouchableOpacity
                  style={styles.submitReviewBtn}
                  onPress={() => void handleSubmitReview()}
                >
                  <Ionicons name="send" size={16} color="#ffffff" />
                  <Text style={styles.submitReviewBtnText}>
                    Kirim Penilaian
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {/* Daftar Ulasan */}
            <Text style={styles.listHeading}>
              Ulasan Penyewa ({reviews.length})
            </Text>
            {reviews.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons
                  name="chatbubble-outline"
                  size={30}
                  color={colors.muted}
                />
                <Text style={styles.emptyText}>
                  Belum ada penilaian untuk pemilik ini. Jadilah yang pertama
                  memberi ulasan!
                </Text>
              </View>
            ) : (
              reviews.map((rev) => (
                <View key={rev.id} style={styles.reviewCard}>
                  <View style={styles.reviewTop}>
                    <View style={styles.reviewerAvatar}>
                      <Text style={styles.reviewerAvatarText}>
                        {rev.reviewerName.charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.reviewerName}>
                        {rev.reviewerName}
                      </Text>
                      <View style={styles.starsRow}>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Ionicons
                            key={star}
                            name={star <= rev.rating ? "star" : "star-outline"}
                            size={13}
                            color="#f59e0b"
                          />
                        ))}
                        <Text style={styles.reviewDate}>
                          • {formatDate(rev.createdAt)}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {rev.itemName ? (
                    <View style={styles.reviewedItemTag}>
                      <Ionicons
                        name="cube-outline"
                        size={12}
                        color={colors.primary}
                      />
                      <Text style={styles.reviewedItemText} numberOfLines={1}>
                        Barang: {rev.itemName}
                      </Text>
                    </View>
                  ) : null}

                  <Text style={styles.reviewComment}>{rev.comment}</Text>
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 16, fontWeight: "800", color: colors.text },
  headerSub: { fontSize: 12, color: colors.muted },
  container: { padding: 16, gap: 14, paddingBottom: 40 },
  ownerCard: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 16,
    gap: 14,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  ownerTopRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  ownerAvatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: "#fde8c4",
    alignItems: "center",
    justifyContent: "center",
  },
  ownerAvatarText: {
    fontSize: 24,
    fontWeight: "800",
    color: colors.primary,
  },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  ownerName: { fontSize: 17, fontWeight: "800", color: colors.text },
  ownerEmail: { fontSize: 12, color: colors.muted },
  locationRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  locationLink: { fontSize: 12, fontWeight: "700", color: "#1d4ed8", flex: 1 },
  statsRow: { flexDirection: "row", gap: 8 },
  statBox: {
    flex: 1,
    backgroundColor: colors.bg,
    borderRadius: 14,
    paddingVertical: 10,
    alignItems: "center",
    gap: 2,
  },
  starStatLine: { flexDirection: "row", alignItems: "center", gap: 4 },
  statValue: { fontSize: 16, fontWeight: "800", color: colors.text },
  statLabel: { fontSize: 11, fontWeight: "600", color: colors.muted },
  chatOwnerBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.primary,
    paddingVertical: 12,
    borderRadius: 14,
  },
  chatOwnerBtnText: { color: "#ffffff", fontSize: 14, fontWeight: "800" },
  tabRow: { flexDirection: "row", gap: 10 },
  tabBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.card,
    borderRadius: 14,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  tabBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  tabBtnText: { fontSize: 13, fontWeight: "700", color: colors.muted },
  tabBtnTextActive: { color: "#ffffff" },
  productsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 12,
  },
  gridCol: { width: "48.5%" },
  emptyCard: {
    backgroundColor: colors.card,
    borderRadius: 18,
    padding: 24,
    alignItems: "center",
    gap: 8,
  },
  emptyText: { fontSize: 13, color: colors.muted, textAlign: "center" },
  ratingSummaryCard: {
    flexDirection: "row",
    gap: 16,
    backgroundColor: colors.card,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    alignItems: "center",
  },
  ratingScoreCol: { alignItems: "center", gap: 4, minWidth: 86 },
  bigScore: { fontSize: 32, fontWeight: "800", color: colors.text },
  starsRow: { flexDirection: "row", alignItems: "center", gap: 2 },
  ratingCountText: { fontSize: 11, color: colors.muted, fontWeight: "600" },
  ratingBarsCol: { flex: 1, gap: 5 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  barStarLabel: { width: 22, fontSize: 11, fontWeight: "700", color: colors.text },
  barTrack: {
    flex: 1,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#e5e7eb",
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
    backgroundColor: "#f59e0b",
    borderRadius: 4,
  },
  barCountLabel: {
    width: 20,
    textAlign: "right",
    fontSize: 11,
    color: colors.muted,
  },
  reviewFormCard: {
    backgroundColor: colors.card,
    borderRadius: 18,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: "#fde68a",
  },
  formTitle: { fontSize: 14, fontWeight: "800", color: colors.text },
  starPickerRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  starTap: { padding: 2 },
  starPickerText: {
    fontSize: 13,
    fontWeight: "800",
    color: colors.primary,
    marginLeft: 6,
  },
  itemChip: {
    backgroundColor: colors.bg,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    maxWidth: 180,
  },
  itemChipActive: {
    backgroundColor: "#fde8c4",
    borderColor: colors.primary,
  },
  itemChipText: { fontSize: 11, fontWeight: "600", color: colors.muted },
  itemChipTextActive: { color: colors.primary, fontWeight: "700" },
  commentInput: {
    backgroundColor: colors.bg,
    borderRadius: 12,
    padding: 12,
    minHeight: 74,
    textAlignVertical: "top",
    fontSize: 13,
    color: colors.text,
  },
  submitReviewBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.primary,
    paddingVertical: 12,
    borderRadius: 12,
  },
  submitReviewBtnText: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
  listHeading: { fontSize: 14, fontWeight: "800", color: colors.text },
  reviewCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  reviewTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  reviewerAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#e0e7ff",
    alignItems: "center",
    justifyContent: "center",
  },
  reviewerAvatarText: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.indigo,
  },
  reviewerName: { fontSize: 13, fontWeight: "800", color: colors.text },
  reviewDate: { fontSize: 11, color: colors.muted, marginLeft: 4 },
  reviewedItemTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#fff7ed",
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  reviewedItemText: { fontSize: 11, fontWeight: "700", color: colors.primary },
  reviewComment: { fontSize: 13, color: colors.text, lineHeight: 19 },
});
