import { Ionicons } from "@expo/vector-icons";
import React from "react";
import {
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { colors } from "../theme/styles";

export type MediaPreviewTarget = {
  type: "image" | "video";
  uri: string;
  title?: string;
} | null;

interface Props {
  media: MediaPreviewTarget;
  onClose: () => void;
}

export default function MediaPreviewModal({ media, onClose }: Props) {
  const handleOpenExternalVideo = async () => {
    if (!media) return;
    if (!media.uri.startsWith("http://") && !media.uri.startsWith("https://")) {
      const msg =
        "Video ini masih tersimpan sebagai file lokal (belum terunggah ke cloud). Kirim ulang video baru agar otomatis terunggah ke Supabase Storage dan bisa diputar langsung.";
      if (Platform.OS === "web") {
        window.alert(msg);
      } else {
        Alert.alert("Kirim Ulang Video", msg);
      }
      return;
    }

    try {
      await Linking.openURL(media.uri);
    } catch {
      const msg = "Tidak dapat membuka pemutar video di perangkat ini.";
      if (Platform.OS === "web") {
        window.alert(msg);
      } else {
        Alert.alert("Info Pemutar Video", msg);
      }
    }
  };

  return (
    <Modal
      visible={media !== null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.topBar}>
          <Text style={styles.title} numberOfLines={1}>
            {media?.title ?? (media?.type === "video" ? "Pratinjau Video" : "Pratinjau Foto")}
          </Text>
          <Pressable style={styles.closeBtn} onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={24} color="#ffffff" />
          </Pressable>
        </View>

        <View style={styles.content}>
          {media?.type === "image" ? (
            <Image
              source={{ uri: media.uri }}
              style={styles.fullImage}
              resizeMode="contain"
            />
          ) : media?.type === "video" ? (
            Platform.OS === "web" ? (
              <View style={styles.webVideoWrap}>
                {React.createElement("video", {
                  src: media.uri,
                  controls: true,
                  playsInline: true,
                  autoPlay: true,
                  style: {
                    width: "100%",
                    maxHeight: 420,
                    borderRadius: 14,
                    backgroundColor: "#000",
                  },
                })}
              </View>
            ) : (
              <View style={styles.videoCard}>
                <View style={styles.videoIconCircle}>
                  <Ionicons name="videocam" size={40} color="#ffffff" />
                </View>
                <Text style={styles.videoHeading}>
                  {media.title ?? "Video Kondisi Barang"}
                </Text>
                <Text style={styles.videoUri} numberOfLines={2}>
                  {media.uri}
                </Text>
                <TouchableOpacity
                  style={styles.playBtn}
                  onPress={() => void handleOpenExternalVideo()}
                  activeOpacity={0.85}
                >
                  <Ionicons name="play-circle" size={20} color="#ffffff" />
                  <Text style={styles.playBtnText}>Buka &amp; Putar Video</Text>
                </TouchableOpacity>
              </View>
            )
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.92)",
    paddingTop: 42,
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
    gap: 12,
  },
  title: {
    flex: 1,
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "700",
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  fullImage: {
    width: "100%",
    height: "85%",
    borderRadius: 12,
  },
  webVideoWrap: {
    width: "100%",
    maxWidth: 560,
  },
  videoCard: {
    backgroundColor: colors.card,
    borderRadius: 22,
    padding: 24,
    width: "100%",
    maxWidth: 380,
    alignItems: "center",
    gap: 12,
  },
  videoIconCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.indigo,
    alignItems: "center",
    justifyContent: "center",
  },
  videoHeading: {
    fontSize: 17,
    fontWeight: "800",
    color: colors.text,
    textAlign: "center",
  },
  videoUri: {
    fontSize: 11,
    color: colors.muted,
    textAlign: "center",
  },
  playBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.primary,
    paddingVertical: 13,
    paddingHorizontal: 20,
    borderRadius: 14,
    width: "100%",
    marginTop: 4,
  },
  playBtnText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "700",
  },
});
