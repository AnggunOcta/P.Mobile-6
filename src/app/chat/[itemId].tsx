import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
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
import { useAuth } from "../../context/AuthContext";
import { useNotifications } from "../../context/NotificationContext";
import {
  buildPrivateChatKey,
  parseChatThreadKey,
  usePlatform,
  type ChatMessage,
  type SharedLocation,
} from "../../context/PlatformContext";
import {
  fetchCurrentUserLocation,
  openLocationInMaps,
} from "../../lib/location";
import { uploadMediaToCloudStrict } from "../../lib/mediaUpload";
import {
  notifyChatRecipient,
  setActiveChatItemId,
} from "../../lib/notifications";
import { supabase } from "../../lib/supabase";
import { colors } from "../../theme/styles";

function formatClock(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

type PendingAttachment =
  | {
      type: "photo";
      uri: string;
      base64?: string | null;
    }
  | {
      type: "video";
      uri: string;
      mimeType?: string | null;
      phase: "before" | "after" | "general";
      label: string;
    }
  | {
      type: "location";
      location: SharedLocation;
    }
  | null;

export default function ChatItemScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { itemId, itemName, area, orderKey, role } = useLocalSearchParams<{
    itemId: string;
    itemName?: string;
    area?: string;
    orderKey?: string;
    role?: string;
  }>();

  const rawParamKey = itemId || "general";
  const currentUserEmail = user?.email || "pengguna@sewakuy.id";
  const normalizedCurrentEmail = currentUserEmail.trim().toLowerCase();
  const currentUserName =
    user?.user_metadata?.full_name ||
    currentUserEmail.split("@")[0] ||
    "Pengguna";
  const {
    myListings,
    orderExtras,
    chatsByItem,
    sendChatMessage,
    fetchChatMessages,
    attachConditionVideo,
  } = usePlatform();
  const { markChatNotificationsAsRead } = useNotifications();

  const parsedThread = useMemo(
    () => parseChatThreadKey(rawParamKey),
    [rawParamKey]
  );
  const baseItemId = parsedThread.baseItemId || "general";

  const ownerListing = useMemo(
    () => myListings.find((listing) => listing.id === baseItemId),
    [myListings, baseItemId]
  );
  const normalizedOwnerEmail =
    ownerListing?.ownerEmail.trim().toLowerCase() ?? "";
  const isListingOwner = Boolean(
    ownerListing && normalizedOwnerEmail === normalizedCurrentEmail
  );

  // Kunci ruang chat privat 1-on-1: hanya Pemilik Barang + Penyewa terkait yang bisa mengakses
  const key = useMemo(() => {
    if (parsedThread.renterEmail) {
      const isAuthorized =
        isListingOwner || parsedThread.renterEmail === normalizedCurrentEmail;
      if (isAuthorized) {
        return buildPrivateChatKey(baseItemId, parsedThread.renterEmail);
      }
      // Pihak ke-3 tidak boleh melihat chat orang lain -> arahkan ke ruang privat miliknya sendiri
      return buildPrivateChatKey(baseItemId, normalizedCurrentEmail);
    }

    // Kompatibilitas ruang lama (tanpa ::renterEmail): hanya untuk pemilik atau peserta asli yang pernah kirim pesan di situ
    if (isListingOwner) {
      return baseItemId;
    }

    const legacyMessages = chatsByItem[baseItemId] ?? [];
    const hasLegacyParticipation =
      Boolean(normalizedCurrentEmail) &&
      legacyMessages.some(
        (m) => m.senderEmail.trim().toLowerCase() === normalizedCurrentEmail
      );

    if (hasLegacyParticipation) {
      return baseItemId;
    }

    // Penyewa baru selalu masuk ke ruang privat <itemId>::<emailPenyewa> agar tidak melihat chat penyewa lain
    return buildPrivateChatKey(baseItemId, normalizedCurrentEmail);
  }, [
    parsedThread.renterEmail,
    baseItemId,
    isListingOwner,
    normalizedCurrentEmail,
    chatsByItem,
  ]);

  const activeRenterEmail = useMemo(
    () => parseChatThreadKey(key).renterEmail,
    [key]
  );

  const mySenderRole: "renter" | "owner" =
    role === "owner" || isListingOwner ? "owner" : "renter";
  const [draft, setDraft] = useState("");
  const [isSendingLocation, setIsSendingLocation] = useState(false);
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [pendingAttachment, setPendingAttachment] =
    useState<PendingAttachment>(null);
  const [showMediaSheet, setShowMediaSheet] = useState<"photo" | "video" | null>(
    null
  );
  const [videoPhase, setVideoPhase] = useState<"before" | "after" | "general">(
    "before"
  );
  const [previewMedia, setPreviewMedia] = useState<MediaPreviewTarget>(null);

  // Tandai ruang chat aktif agar banner notifikasi ruang yang sama tidak spam saat terbuka
  useFocusEffect(
    useCallback(() => {
      setActiveChatItemId(key);
      markChatNotificationsAsRead(key);
      return () => {
        setActiveChatItemId(null);
      };
    }, [key, markChatNotificationsAsRead])
  );

  // Sinkronisasi chat real-time antar HP via Supabase + polling ringan 3 detik
  useEffect(() => {
    void fetchChatMessages(key);

    const channel = supabase
      .channel(`chat-${key}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_messages",
          filter: `item_id=eq.${key}`,
        },
        () => {
          void fetchChatMessages(key);
        }
      )
      .subscribe();

    const interval = setInterval(() => {
      void fetchChatMessages(key);
    }, 3000);

    return () => {
      clearInterval(interval);
      void supabase.removeChannel(channel);
    };
  }, [key, fetchChatMessages]);

  const messages = useMemo<ChatMessage[]>(() => {
    const rawStored = chatsByItem[key] ?? [];
    const stored = rawStored.filter((msg) => {
      const sender = msg.senderEmail.trim().toLowerCase();
      if (sender === "system@sewakuy.id") return true;
      if (sender === normalizedCurrentEmail) return true;
      if (activeRenterEmail) {
        if (isListingOwner) return sender === activeRenterEmail;
        if (normalizedCurrentEmail === activeRenterEmail) {
          return !normalizedOwnerEmail || sender === normalizedOwnerEmail;
        }
        return false;
      }
      if (isListingOwner) return true;
      // Ruang legacy hanya tampilkan pesan dari pemilik barang jika user ini peserta asli
      return Boolean(normalizedOwnerEmail) && sender === normalizedOwnerEmail;
    });

    if (stored.length > 0) return stored;
    return [
      {
        id: "welcome-owner",
        itemId: key,
        senderEmail: "system@sewakuy.id",
        senderName: "Sewakuy Chat",
        senderRole: "owner",
        text: `Mulai obrolan privat untuk ${itemName ?? ownerListing?.name ?? "barang ini"} (area ${area ?? ownerListing?.pickupLocation ?? "Malang"}). Percakapan ini hanya dapat dilihat oleh kamu dan lawan bicaramu.`,
        createdAt: new Date().toISOString(),
      },
    ];
  }, [
    chatsByItem,
    key,
    normalizedCurrentEmail,
    activeRenterEmail,
    isListingOwner,
    normalizedOwnerEmail,
    itemName,
    ownerListing?.name,
    area,
    ownerListing?.pickupLocation,
  ]);

  const showAlert = (title: string, message: string) => {
    if (Platform.OS === "web") {
      window.alert(`${title}\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const resolveChatRecipient = useCallback((): {
    email: string;
    pushToken?: string;
    recipientRole: "renter" | "owner";
  } | null => {
    if (ownerListing && !isListingOwner) {
      return {
        email: ownerListing.ownerEmail,
        pushToken: ownerListing.ownerPushToken,
        recipientRole: "owner",
      };
    }

    if (
      isListingOwner &&
      activeRenterEmail &&
      activeRenterEmail !== normalizedCurrentEmail
    ) {
      return {
        email: activeRenterEmail,
        recipientRole: "renter",
      };
    }

    const stored = chatsByItem[key] ?? [];
    for (let idx = stored.length - 1; idx >= 0; idx -= 1) {
      const candidateEmail = stored[idx].senderEmail?.trim().toLowerCase();
      if (
        candidateEmail &&
        candidateEmail !== "system@sewakuy.id" &&
        candidateEmail !== normalizedCurrentEmail
      ) {
        return {
          email: stored[idx].senderEmail,
          recipientRole: "renter",
        };
      }
    }

    if (isListingOwner) {
      const matchingOrder = Object.values(orderExtras).find(
        (extra) =>
          extra.itemId === baseItemId &&
          extra.renterEmail.trim().toLowerCase() !== normalizedCurrentEmail
      );
      if (matchingOrder) {
        return {
          email: matchingOrder.renterEmail,
          recipientRole: "renter",
        };
      }
    }

    return null;
  }, [
    ownerListing,
    isListingOwner,
    activeRenterEmail,
    chatsByItem,
    key,
    baseItemId,
    normalizedCurrentEmail,
    orderExtras,
  ]);

  const handleSendMessage = async () => {
    const text = draft.trim();
    const attachment = pendingAttachment;
    if (!text && !attachment) return;
    if (isSendingMessage) return;

    setIsSendingMessage(true);
    setDraft("");
    setPendingAttachment(null);

    let sentMeta: {
      hasLocation?: boolean;
      hasPhoto?: boolean;
      hasVideo?: boolean;
    } | null = null;

    try {
      if (!attachment) {
        await sendChatMessage({
          itemId: key,
          senderRole: mySenderRole,
          text,
        });
        sentMeta = {};
      } else if (attachment.type === "location") {
        await sendChatMessage({
          itemId: key,
          senderRole: mySenderRole,
          text,
          location: attachment.location,
        });
        sentMeta = { hasLocation: true };
      } else if (attachment.type === "photo") {
        await sendChatMessage({
          itemId: key,
          senderRole: mySenderRole,
          text,
          photoUri: attachment.uri,
          photoBase64: attachment.base64 ?? null,
        });
        sentMeta = { hasPhoto: true };
      } else if (attachment.type === "video") {
        const uploadRes = await uploadMediaToCloudStrict(
          attachment.uri,
          "videos",
          { mimeType: attachment.mimeType }
        );

        if (!uploadRes.ok) {
          showAlert("Unggahan Video Gagal", uploadRes.error);
          return;
        }

        await sendChatMessage({
          itemId: key,
          senderRole: mySenderRole,
          text,
          videoUri: uploadRes.uri,
          videoLabel: attachment.label,
        });

        if (
          orderKey &&
          (attachment.phase === "before" || attachment.phase === "after")
        ) {
          const attachRes = attachConditionVideo(
            orderKey,
            attachment.phase,
            uploadRes.uri
          );
          if (!attachRes.ok) {
            showAlert(
              "Catatan Video Bukti",
              attachRes.error ??
                "Video terkirim di chat, namun bukti kondisi pesanan sudah terkunci."
            );
          }
        }
        sentMeta = { hasVideo: true };
      }

      if (sentMeta) {
        const recipient = resolveChatRecipient();
        if (recipient) {
          void notifyChatRecipient({
            recipientEmail: recipient.email,
            recipientPushToken: recipient.pushToken,
            recipientRole: recipient.recipientRole,
            senderId: user?.id,
            senderEmail: currentUserEmail,
            senderName: currentUserName,
            itemId: key,
            itemName: itemName ?? ownerListing?.name ?? "Barang Sewakuy",
            area: area ?? ownerListing?.pickupLocation,
            text,
            ...sentMeta,
          });
        }
      }
    } finally {
      setIsSendingMessage(false);
    }
  };

  const handleShareLocation = async () => {
    setIsSendingLocation(true);
    try {
      const result = await fetchCurrentUserLocation();
      if (result.status !== "granted") {
        showAlert("Shareloc Gagal", result.message);
        return;
      }

      const { latitude, longitude } = result.coords;
      const address =
        result.label || `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;

      setPendingAttachment({
        type: "location",
        location: { latitude, longitude, address },
      });
    } finally {
      setIsSendingLocation(false);
    }
  };

  const handlePickPhoto = async (source: "camera" | "gallery") => {
    setShowMediaSheet(null);
    try {
      const perm =
        source === "camera"
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (perm.status !== "granted") {
        showAlert(
          "Izin Ditolak",
          `Aktifkan izin ${source === "camera" ? "kamera" : "galeri"} untuk mengirim foto di chat.`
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
        setPendingAttachment({
          type: "photo",
          uri: result.assets[0].uri,
          base64: result.assets[0].base64 ?? null,
        });
      }
    } catch {
      showAlert("Gagal", "Tidak dapat mengambil foto.");
    }
  };

  const handlePickVideo = async (source: "camera" | "gallery") => {
    setShowMediaSheet(null);
    try {
      const perm =
        source === "camera"
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (perm.status !== "granted") {
        showAlert(
          "Izin Ditolak",
          `Aktifkan izin ${source === "camera" ? "kamera" : "galeri"} untuk mengirim video kondisi barang.`
        );
        return;
      }

      const result =
        source === "camera"
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ["videos"],
              videoMaxDuration: 60,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ["videos"],
            });

      if (!result.canceled && result.assets.length > 0) {
        const asset = result.assets[0];
        const label =
          videoPhase === "before"
            ? "Video Kondisi Awal (Before)"
            : videoPhase === "after"
              ? "Video Kondisi Akhir (After)"
              : "Video Lampiran";

        setPendingAttachment({
          type: "video",
          uri: asset.uri,
          mimeType: asset.mimeType,
          phase: videoPhase,
          label,
        });
      }
    } catch {
      showAlert("Gagal", "Tidak dapat mengambil video.");
    }
  };

  const handleOpenMap = (lat: number, lng: number, address?: string) => {
    void openLocationInMaps({ latitude: lat, longitude: lng, address }).then(
      (opened) => {
        if (!opened) {
          showAlert("Gagal Membuka Peta", `Koordinat: ${lat}, ${lng}`);
        }
      }
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {mySenderRole === "owner"
              ? "Chat Masuk Penyewa"
              : "Chat Pemilik Barang"}
          </Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {itemName ?? "Chat, Shareloc, Foto & Video Kondisi"}
          </Text>
        </View>
        {orderKey ? (
          <TouchableOpacity
            style={styles.receiptChip}
            onPress={() =>
              router.push({
                pathname: "/receipt/[orderId]",
                params: { orderId: orderKey },
              })
            }
          >
            <Ionicons name="receipt-outline" size={16} color={colors.indigo} />
            <Text style={styles.receiptChipText}>Struk</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <FlatList
          data={messages}
          keyExtractor={(msg) => msg.id}
          contentContainerStyle={styles.listContent}
          renderItem={({ item: msg }) => {
            const isMine = msg.senderEmail === currentUserEmail;
            return (
              <View
                style={[
                  styles.bubbleWrap,
                  isMine ? styles.bubbleWrapMine : styles.bubbleWrapOther,
                ]}
              >
                <Text style={styles.senderLabel}>{msg.senderName}</Text>
                <View
                  style={[
                    styles.bubble,
                    isMine ? styles.bubbleMine : styles.bubbleOther,
                  ]}
                >
                  {msg.location ? (
                    <TouchableOpacity
                      style={styles.locCard}
                      onPress={() =>
                        handleOpenMap(
                          msg.location!.latitude,
                          msg.location!.longitude,
                          msg.location!.address
                        )
                      }
                      activeOpacity={0.85}
                    >
                      <View style={styles.locHeader}>
                        <Ionicons name="location" size={18} color="#dc2626" />
                        <Text style={styles.locTitle}>
                          Lokasi Dibagikan (Shareloc)
                        </Text>
                      </View>
                      <Text style={styles.locAddress}>
                        {msg.location.address}
                      </Text>
                      <Text style={styles.locCoord}>
                        {msg.location.latitude.toFixed(5)},{" "}
                        {msg.location.longitude.toFixed(5)} • Ketuk buka Google
                        Maps
                      </Text>
                    </TouchableOpacity>
                  ) : null}

                  {msg.photoUri ? (
                    <TouchableOpacity
                      onPress={() =>
                        setPreviewMedia({
                          type: "image",
                          uri: msg.photoUri!,
                          title: "Foto Chat Sewakuy",
                        })
                      }
                      activeOpacity={0.9}
                    >
                      <Image
                        source={{ uri: msg.photoUri }}
                        style={styles.chatPhoto}
                      />
                    </TouchableOpacity>
                  ) : null}

                  {msg.videoUri ? (
                    <TouchableOpacity
                      style={styles.videoCard}
                      onPress={() =>
                        setPreviewMedia({
                          type: "video",
                          uri: msg.videoUri!,
                          title: msg.videoLabel ?? "Video Kondisi Barang",
                        })
                      }
                      activeOpacity={0.85}
                    >
                      <View style={styles.videoIconBox}>
                        <Ionicons name="play" size={20} color="#ffffff" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.videoCardTitle}>
                          {msg.videoLabel ?? "Video Kondisi Barang"}
                        </Text>
                        <Text style={styles.videoCardSub} numberOfLines={1}>
                          Ketuk untuk membuka &amp; memutar video →
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ) : null}

                  {msg.text ? (
                    <Text
                      style={[
                        styles.msgText,
                        isMine ? styles.msgTextMine : styles.msgTextOther,
                      ]}
                    >
                      {msg.text}
                    </Text>
                  ) : null}
                  <Text
                    style={[
                      styles.timeText,
                      { color: isMine ? "#fde68a" : colors.muted },
                    ]}
                  >
                    {formatClock(msg.createdAt)}
                  </Text>
                </View>
              </View>
            );
          }}
        />

        {/* Bar Pratinjau Lampiran Sebelum Dikirim (bisa tambah deskripsi/caption sendiri) */}
        {pendingAttachment ? (
          <View style={styles.pendingBar}>
            {pendingAttachment.type === "photo" ? (
              <Image
                source={{ uri: pendingAttachment.uri }}
                style={styles.pendingThumb}
              />
            ) : pendingAttachment.type === "video" ? (
              <View style={styles.pendingIconBox}>
                <Ionicons name="videocam" size={20} color="#ffffff" />
              </View>
            ) : (
              <View
                style={[styles.pendingIconBox, { backgroundColor: "#dc2626" }]}
              >
                <Ionicons name="location" size={20} color="#ffffff" />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.pendingTitle} numberOfLines={1}>
                {pendingAttachment.type === "photo"
                  ? "Foto siap dikirim"
                  : pendingAttachment.type === "video"
                    ? pendingAttachment.label
                    : "Shareloc siap dikirim"}
              </Text>
              <Text style={styles.pendingSub} numberOfLines={1}>
                {pendingAttachment.type === "location"
                  ? pendingAttachment.location.address
                  : "Ketik keterangan/pesan di bawah lalu tekan kirim"}
              </Text>
            </View>
            <Pressable
              onPress={() => setPendingAttachment(null)}
              hitSlop={8}
              style={styles.pendingClose}
            >
              <Ionicons name="close" size={18} color={colors.muted} />
            </Pressable>
          </View>
        ) : null}

        {/* Bar Aksi Cepat: Shareloc, Foto, Video */}
        <View style={styles.quickActionBar}>
          <TouchableOpacity
            style={styles.quickPill}
            onPress={() => void handleShareLocation()}
            disabled={isSendingLocation || isSendingMessage}
          >
            {isSendingLocation ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Ionicons name="location-outline" size={15} color={colors.primary} />
            )}
            <Text style={styles.quickPillText}>Shareloc</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.quickPill}
            onPress={() => setShowMediaSheet("photo")}
            disabled={isSendingMessage}
          >
            <Ionicons name="camera-outline" size={15} color={colors.primary} />
            <Text style={styles.quickPillText}>Foto</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.quickPill}
            onPress={() => setShowMediaSheet("video")}
            disabled={isSendingMessage}
          >
            <Ionicons name="videocam-outline" size={15} color={colors.primary} />
            <Text style={styles.quickPillText}>Video Kondisi</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.inputBar}>
          <TextInput
            style={styles.input}
            placeholder={
              pendingAttachment
                ? "Tulis keterangan (mis. Posisi saya di sini ya pak)..."
                : "Tulis pesan..."
            }
            placeholderTextColor="#9ca3af"
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={() => void handleSendMessage()}
            returnKeyType="send"
          />

          <TouchableOpacity
            style={[
              styles.sendBtn,
              (!draft.trim() && !pendingAttachment) || isSendingMessage
                ? styles.sendBtnDisabled
                : undefined,
            ]}
            onPress={() => void handleSendMessage()}
            disabled={(!draft.trim() && !pendingAttachment) || isSendingMessage}
          >
            {isSendingMessage ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Ionicons name="send" size={18} color="#ffffff" />
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      {/* Modal Pilih Sumber Foto / Video */}
      <Modal
        visible={showMediaSheet !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setShowMediaSheet(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {showMediaSheet === "photo"
                  ? "Kirim Foto di Chat"
                  : "Kirim Video Kondisi di Chat"}
              </Text>
              <Pressable onPress={() => setShowMediaSheet(null)}>
                <Ionicons name="close" size={22} color={colors.text} />
              </Pressable>
            </View>

            {showMediaSheet === "video" ? (
              <View style={styles.phaseRow}>
                {(
                  [
                    { id: "before", label: "Awal (Before)" },
                    { id: "after", label: "Akhir (After)" },
                    { id: "general", label: "Umum" },
                  ] as const
                ).map((p) => (
                  <Pressable
                    key={p.id}
                    style={[
                      styles.phaseChip,
                      videoPhase === p.id && styles.phaseChipActive,
                    ]}
                    onPress={() => setVideoPhase(p.id)}
                  >
                    <Text
                      style={[
                        styles.phaseText,
                        videoPhase === p.id && styles.phaseTextActive,
                      ]}
                    >
                      {p.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={styles.modalPrimaryBtn}
                onPress={() =>
                  void (showMediaSheet === "photo"
                    ? handlePickPhoto("camera")
                    : handlePickVideo("camera"))
                }
              >
                <Ionicons
                  name={
                    showMediaSheet === "photo"
                      ? "camera-outline"
                      : "videocam-outline"
                  }
                  size={18}
                  color="#fff"
                />
                <Text style={styles.modalPrimaryText}>
                  {showMediaSheet === "photo" ? "Kamera" : "Rekam Video"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.modalSecondaryBtn}
                onPress={() =>
                  void (showMediaSheet === "photo"
                    ? handlePickPhoto("gallery")
                    : handlePickVideo("gallery"))
                }
              >
                <Ionicons
                  name="images-outline"
                  size={18}
                  color={colors.primary}
                />
                <Text style={styles.modalSecondaryText}>Dari Galeri</Text>
              </TouchableOpacity>
            </View>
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
    borderRadius: 12,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 16, fontWeight: "700", color: colors.text },
  headerSub: { fontSize: 12, color: colors.muted, marginTop: 1 },
  receiptChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#eef2ff",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  receiptChipText: { fontSize: 12, fontWeight: "700", color: colors.indigo },
  listContent: {
    padding: 16,
    gap: 12,
    flexGrow: 1,
  },
  bubbleWrap: {
    maxWidth: "84%",
  },
  bubbleWrapMine: {
    alignSelf: "flex-end",
    alignItems: "flex-end",
  },
  bubbleWrapOther: {
    alignSelf: "flex-start",
    alignItems: "flex-start",
  },
  senderLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.muted,
    marginBottom: 3,
    paddingHorizontal: 4,
  },
  bubble: {
    borderRadius: 16,
    padding: 12,
    gap: 8,
  },
  bubbleMine: {
    backgroundColor: colors.primary,
    borderBottomRightRadius: 4,
  },
  bubbleOther: {
    backgroundColor: colors.card,
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  msgText: { fontSize: 14, lineHeight: 20 },
  msgTextMine: { color: "#ffffff" },
  msgTextOther: { color: colors.text },
  timeText: { fontSize: 10, alignSelf: "flex-end" },
  locCard: {
    backgroundColor: "#fff7ed",
    borderRadius: 12,
    padding: 10,
    gap: 4,
    borderWidth: 1,
    borderColor: "#fed7aa",
  },
  locHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  locTitle: { fontSize: 12, fontWeight: "800", color: "#9a3412" },
  locAddress: { fontSize: 12, color: colors.text, lineHeight: 17 },
  locCoord: { fontSize: 11, fontWeight: "700", color: colors.indigo },
  chatPhoto: {
    width: 210,
    height: 150,
    borderRadius: 12,
    backgroundColor: "#e5e7eb",
  },
  videoCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#eef2ff",
    borderRadius: 12,
    padding: 10,
    minWidth: 200,
  },
  videoIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.indigo,
    alignItems: "center",
    justifyContent: "center",
  },
  videoCardTitle: { fontSize: 12, fontWeight: "800", color: colors.text },
  videoCardSub: { fontSize: 11, color: "#15803d", fontWeight: "600" },
  pendingBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#fffbeb",
    borderTopWidth: 1,
    borderTopColor: "#fde68a",
  },
  pendingThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: "#e5e7eb",
  },
  pendingIconBox: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: colors.indigo,
    alignItems: "center",
    justifyContent: "center",
  },
  pendingTitle: { fontSize: 12, fontWeight: "700", color: colors.text },
  pendingSub: { fontSize: 11, color: colors.muted, marginTop: 1 },
  pendingClose: { padding: 4 },
  quickActionBar: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 4,
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: "#e5e7eb",
  },
  quickPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    backgroundColor: "#fde8c4",
    paddingVertical: 8,
    borderRadius: 12,
  },
  quickPillText: { fontSize: 12, fontWeight: "700", color: colors.primary },
  inputBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.card,
  },
  input: {
    flex: 1,
    backgroundColor: colors.bg,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.text,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  sendBtnDisabled: { opacity: 0.45 },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 20,
    gap: 14,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  modalTitle: { fontSize: 16, fontWeight: "800", color: colors.text },
  phaseRow: { flexDirection: "row", gap: 6 },
  phaseChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.bg,
    alignItems: "center",
  },
  phaseChipActive: { backgroundColor: "#fde8c4" },
  phaseText: { fontSize: 11, fontWeight: "600", color: colors.muted },
  phaseTextActive: { color: colors.primary, fontWeight: "700" },
  modalBtnRow: { flexDirection: "row", gap: 10 },
  modalPrimaryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.primary,
    paddingVertical: 12,
    borderRadius: 12,
  },
  modalPrimaryText: { color: "#fff", fontSize: 13, fontWeight: "700" },
  modalSecondaryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#fde8c4",
    paddingVertical: 12,
    borderRadius: 12,
  },
  modalSecondaryText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: "700",
  },
});
