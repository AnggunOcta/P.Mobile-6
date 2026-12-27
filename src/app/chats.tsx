import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { items as catalogItems } from "../constants/data";
import { useAuth } from "../context/AuthContext";
import { useNotifications } from "../context/NotificationContext";
import {
  parseChatThreadKey,
  usePlatform,
  type ChatMessage,
} from "../context/PlatformContext";
import { colors } from "../theme/styles";

type ChatThreadSummary = {
  itemId: string;
  itemName: string;
  area: string;
  imageUri?: string;
  counterpartName: string;
  counterpartEmail?: string;
  myRoleLabel: "Pemilik" | "Penyewa";
  lastMessageText: string;
  lastMessageAt: string;
  unreadCount: number;
};

function formatMessagePreview(msg: ChatMessage): string {
  const cleanText = msg.text.trim();
  if (cleanText.length > 0) {
    if (msg.location) return `📍 ${cleanText}`;
    if (msg.photoUri) return `📷 ${cleanText}`;
    if (msg.videoUri) return `🎥 ${cleanText}`;
    return cleanText;
  }
  if (msg.location) return "📍 Mengirim lokasi pengambilan";
  if (msg.photoUri) return "📷 Mengirim foto";
  if (msg.videoUri) return "🎥 Mengirim video kondisi barang";
  return "Pesan baru";
}

function formatThreadTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const isSameDay =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  if (isSameDay) {
    return date.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return date.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
  });
}

export default function ChatInboxScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { notifications, refreshNotifications } = useNotifications();
  const {
    chatsByItem,
    myListings,
    fetchAllChatThreads,
    refreshListings,
  } = usePlatform();

  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const normalizedEmail = user?.email?.trim().toLowerCase() ?? "";

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        fetchAllChatThreads(),
        refreshListings(),
        refreshNotifications(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [fetchAllChatThreads, refreshListings, refreshNotifications]);

  useFocusEffect(
    useCallback(() => {
      void fetchAllChatThreads();
      void refreshNotifications();
    }, [fetchAllChatThreads, refreshNotifications])
  );

  const threads = useMemo<ChatThreadSummary[]>(() => {
    const threadKeys = new Set<string>();

    // 1. Kumpulkan hanya percakapan privat yang melibatkan user ini (Pemilik Barang atau Penyewa terkait)
    Object.entries(chatsByItem).forEach(([threadKey, msgs]) => {
      if (!Array.isArray(msgs) || msgs.length === 0) return;
      const { baseItemId, renterEmail: threadRenterEmail } =
        parseChatThreadKey(threadKey);
      const listing = myListings.find((l) => l.id === baseItemId);
      const isOwnerOfItem =
        Boolean(listing) &&
        Boolean(normalizedEmail) &&
        listing?.ownerEmail.trim().toLowerCase() === normalizedEmail;

      if (threadRenterEmail) {
        // Ruang privat 1-on-1: hanya boleh muncul untuk pemilik barang ATAU penyewa pemilik thread
        if (isOwnerOfItem || threadRenterEmail === normalizedEmail) {
          threadKeys.add(threadKey);
        }
        return;
      }

      // Ruang legacy (tanpa ::renterEmail): hanya untuk pemilik barang atau pengirim asli
      const hasParticipated =
        Boolean(normalizedEmail) &&
        msgs.some(
          (m) => m.senderEmail.trim().toLowerCase() === normalizedEmail
        );
      if (isOwnerOfItem || hasParticipated) {
        threadKeys.add(threadKey);
      }
    });

    // 2. Sertakan juga thread yang datang dari notifikasi chat masuk untuk user ini
    notifications.forEach((notif) => {
      if (notif.type === "chat_message" && notif.itemId) {
        threadKeys.add(notif.itemId);
      }
    });

    const summaries: ChatThreadSummary[] = [];

    threadKeys.forEach((threadKey) => {
      const { baseItemId, renterEmail: threadRenterEmail } =
        parseChatThreadKey(threadKey);
      const msgs = chatsByItem[threadKey] ?? [];
      const listing = myListings.find((l) => l.id === baseItemId);
      const catalogMatch = catalogItems.find((i) => i.id === baseItemId);
      const itemNotifs = notifications.filter(
        (n) => n.type === "chat_message" && n.itemId === threadKey
      );
      const unreadForItem = itemNotifs.filter((n) => !n.isRead).length;

      const isOwnerOfItem =
        Boolean(listing) &&
        Boolean(normalizedEmail) &&
        listing?.ownerEmail.trim().toLowerCase() === normalizedEmail;

      const lastMsg = msgs.length > 0 ? msgs[msgs.length - 1] : undefined;
      const latestNotif = itemNotifs[0];

      // Cari nama lawan bicara (pengguna lain) dari pesan yang bukan dari kita
      const otherMessage = [...msgs]
        .reverse()
        .find(
          (m) =>
            m.senderEmail.trim().toLowerCase() !== normalizedEmail &&
            m.senderEmail.trim().toLowerCase() !== "system@sewakuy.id" &&
            m.senderName.trim().length > 0
        );

      const counterpartName =
        otherMessage?.senderName ||
        latestNotif?.renterName ||
        (isOwnerOfItem && threadRenterEmail
          ? threadRenterEmail.split("@")[0]
          : undefined) ||
        (!isOwnerOfItem ? listing?.ownerName : undefined) ||
        (isOwnerOfItem ? "Calon Penyewa" : "Pemilik Barang");

      const counterpartEmail =
        otherMessage?.senderEmail ||
        (isOwnerOfItem ? threadRenterEmail : listing?.ownerEmail);

      const itemName =
        listing?.name ||
        catalogMatch?.name ||
        latestNotif?.itemName ||
        "Percakapan Sewakuy";

      const area =
        listing?.pickupLocation || catalogMatch?.area || "Malang";

      const imageUri =
        listing?.photoUri ||
        catalogMatch?.imageUrl ||
        (catalogMatch
          ? `https://picsum.photos/seed/${catalogMatch.imageSeed}/200/200`
          : undefined);

      const lastMessageText = lastMsg
        ? formatMessagePreview(lastMsg)
        : latestNotif?.body || "Ketuk untuk melanjutkan percakapan";

      const lastMessageAt =
        lastMsg?.createdAt ||
        latestNotif?.createdAt ||
        new Date().toISOString();

      summaries.push({
        itemId: threadKey,
        itemName,
        area,
        imageUri,
        counterpartName,
        counterpartEmail,
        myRoleLabel: isOwnerOfItem ? "Pemilik" : "Penyewa",
        lastMessageText,
        lastMessageAt,
        unreadCount: unreadForItem,
      });
    });

    return summaries.sort(
      (a, b) =>
        new Date(b.lastMessageAt).getTime() -
        new Date(a.lastMessageAt).getTime()
    );
  }, [chatsByItem, myListings, normalizedEmail, notifications]);

  const filteredThreads = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return threads;
    return threads.filter(
      (t) =>
        t.counterpartName.toLowerCase().includes(keyword) ||
        t.itemName.toLowerCase().includes(keyword) ||
        t.lastMessageText.toLowerCase().includes(keyword)
    );
  }, [threads, query]);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)");
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={handleBack}>
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Riwayat Chat</Text>
          <Text style={styles.headerSub}>
            {threads.length === 0
              ? "Belum ada percakapan"
              : `${threads.length} percakapan dengan pengguna lain`}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.refreshBtn}
          onPress={() => void handleRefresh()}
          accessibilityLabel="Segarkan riwayat chat"
        >
          <Ionicons name="refresh" size={18} color={colors.primary} />
        </TouchableOpacity>
      </View>

      <View style={styles.searchWrap}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Cari nama pengguna, barang, atau pesan..."
            placeholderTextColor="#9ca3af"
            value={query}
            onChangeText={setQuery}
          />
          {query.length > 0 ? (
            <Pressable onPress={() => setQuery("")}>
              <Ionicons name="close-circle" size={18} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <FlatList
        data={filteredThreads}
        keyExtractor={(item) => item.itemId}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            colors={[colors.primary]}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <View style={styles.emptyIconCircle}>
              <Ionicons
                name="chatbubbles-outline"
                size={38}
                color={colors.primary}
              />
            </View>
            <Text style={styles.emptyTitle}>Belum Ada Riwayat Chat</Text>
            <Text style={styles.emptyDesc}>
              Mulai chat dengan pemilik barang dari halaman detail produk untuk
              tanya ketersediaan, kirim lokasi (shareloc), atau foto kondisi.
            </Text>
            <TouchableOpacity
              style={styles.browseBtn}
              onPress={() => router.replace("/(tabs)")}
            >
              <Text style={styles.browseBtnText}>Jelajahi Barang Sewa</Text>
            </TouchableOpacity>
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={[
              styles.threadCard,
              item.unreadCount > 0 && styles.threadCardUnread,
            ]}
            activeOpacity={0.85}
            onPress={() =>
              router.push({
                pathname: "/chat/[itemId]",
                params: {
                  itemId: item.itemId,
                  itemName: item.itemName,
                  area: item.area,
                },
              })
            }
          >
            {item.imageUri ? (
              <Image
                source={{ uri: item.imageUri }}
                style={styles.threadThumb}
              />
            ) : (
              <View style={styles.threadAvatarFallback}>
                <Text style={styles.threadAvatarText}>
                  {item.counterpartName.charAt(0).toUpperCase()}
                </Text>
              </View>
            )}

            <View style={{ flex: 1, gap: 3 }}>
              <View style={styles.rowBetween}>
                <Text style={styles.counterpartName} numberOfLines={1}>
                  {item.counterpartName}
                </Text>
                <Text style={styles.timeText}>
                  {formatThreadTime(item.lastMessageAt)}
                </Text>
              </View>

              <View style={styles.metaRow}>
                <View
                  style={[
                    styles.roleChip,
                    item.myRoleLabel === "Pemilik"
                      ? styles.roleChipOwner
                      : styles.roleChipRenter,
                  ]}
                >
                  <Text
                    style={[
                      styles.roleChipText,
                      {
                        color:
                          item.myRoleLabel === "Pemilik"
                            ? "#c2410c"
                            : colors.indigo,
                      },
                    ]}
                  >
                    {item.myRoleLabel === "Pemilik"
                      ? "Barang Anda"
                      : "Tanya Pemilik"}
                  </Text>
                </View>
                <Text style={styles.itemLabel} numberOfLines={1}>
                  {item.itemName}
                </Text>
              </View>

              <View style={styles.rowBetween}>
                <Text
                  style={[
                    styles.previewText,
                    item.unreadCount > 0 && styles.previewTextUnread,
                  ]}
                  numberOfLines={1}
                >
                  {item.lastMessageText}
                </Text>
                {item.unreadCount > 0 ? (
                  <View style={styles.unreadBadge}>
                    <Text style={styles.unreadBadgeText}>
                      {item.unreadCount > 9 ? "9+" : item.unreadCount}
                    </Text>
                  </View>
                ) : (
                  <Ionicons
                    name="chevron-forward"
                    size={16}
                    color={colors.muted}
                  />
                )}
              </View>
            </View>
          </TouchableOpacity>
        )}
      />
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
  refreshBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#fff7ed",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 17, fontWeight: "800", color: colors.text },
  headerSub: { fontSize: 12, color: colors.muted },
  searchWrap: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.card,
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 44,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  searchInput: { flex: 1, fontSize: 13, color: colors.text },
  listContent: { padding: 16, gap: 10, paddingBottom: 40 },
  threadCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: 18,
    padding: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  threadCardUnread: {
    borderColor: "#c7d2fe",
    backgroundColor: "#f8faff",
  },
  threadThumb: {
    width: 54,
    height: 54,
    borderRadius: 14,
    backgroundColor: "#e5e7eb",
  },
  threadAvatarFallback: {
    width: 54,
    height: 54,
    borderRadius: 14,
    backgroundColor: "#fde8c4",
    alignItems: "center",
    justifyContent: "center",
  },
  threadAvatarText: {
    fontSize: 20,
    fontWeight: "800",
    color: colors.primary,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  counterpartName: {
    flex: 1,
    fontSize: 14,
    fontWeight: "800",
    color: colors.text,
  },
  timeText: { fontSize: 11, color: colors.muted, fontWeight: "600" },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  roleChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  roleChipOwner: { backgroundColor: "#ffedd5" },
  roleChipRenter: { backgroundColor: "#e0e7ff" },
  roleChipText: { fontSize: 10, fontWeight: "700" },
  itemLabel: { flex: 1, fontSize: 12, fontWeight: "600", color: colors.muted },
  previewText: { flex: 1, fontSize: 13, color: colors.muted },
  previewTextUnread: { color: colors.text, fontWeight: "700" },
  unreadBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#ef4444",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  unreadBadgeText: { color: "#ffffff", fontSize: 11, fontWeight: "800" },
  emptyBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
    paddingHorizontal: 24,
    gap: 10,
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#fde8c4",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 17, fontWeight: "800", color: colors.text },
  emptyDesc: {
    fontSize: 13,
    color: colors.muted,
    textAlign: "center",
    lineHeight: 20,
  },
  browseBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
    marginTop: 6,
  },
  browseBtnText: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
});
