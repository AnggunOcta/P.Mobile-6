import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router"; // Modul 2: Router untuk navigasi
import { useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { colors, styles } from "../theme/styles";
import { formatDistance, formatRupiah } from "../constants/data";
import { CategoryId, RentalItem } from "../constants/types";
import { formatDistanceFromUser, getItemLocationLabel } from "../lib/location";

const categoryPlaceholderIcon: Record<CategoryId, keyof typeof Ionicons.glyphMap> = {
  elektronik: "hardware-chip-outline",
  fashion: "shirt-outline",
  outdoor: "trail-sign-outline",
  aksesoris: "cube-outline",
  acara: "sparkles-outline",
};

interface Props {
  item: RentalItem;
  calculatedDistanceKm?: number | null;
}

export default function ItemCard({ item, calculatedDistanceKm }: Props) {
  const router = useRouter();
  const locationLabel = getItemLocationLabel(item);
  const imageUri = item.imageUrl?.trim() || null;
  const [failedImageUri, setFailedImageUri] = useState<string | null>(null);
  const shouldShowImage = Boolean(imageUri) && failedImageUri !== imageUri;

  // Modul 2: Navigasi menggunakan router.push() ke Dynamic Route
  const handleOpenDetail = () => {
    router.push({
      pathname: "/item/[id]",
      params: { id: item.id, item: JSON.stringify(item) },
    });
  };

  return (
    <Pressable style={styles.card} onPress={handleOpenDetail}>
      {shouldShowImage && imageUri ? (
        <Image
          source={{ uri: imageUri }}
          style={styles.cardImage}
          onError={() => setFailedImageUri(imageUri)}
        />
      ) : (
        <View style={[styles.cardImage, styles.cardImagePlaceholder]}>
          <Ionicons
            name={categoryPlaceholderIcon[item.categoryId] ?? "image-outline"}
            size={36}
            color={colors.muted}
          />
        </View>
      )}
      <View style={styles.ratingPill}>
        <Ionicons name="star" size={12} color={colors.primary} />
        <Text style={styles.ratingText}>{item.rating.toFixed(1)}</Text>
      </View>

      <View style={styles.cardMeta}>
        <Ionicons name="navigate" size={12} color={colors.primary} />
        <Text style={styles.cardMetaText} numberOfLines={1}>
          {typeof calculatedDistanceKm === "number"
            ? formatDistanceFromUser(calculatedDistanceKm)
            : item.distanceKm !== undefined && item.area
              ? `${formatDistance(item.distanceKm)} • ${item.area}`
              : item.area
                ? item.area
                : "Data dari External API"}
        </Text>
      </View>
      <Text style={styles.cardName} numberOfLines={2}>{item.name}</Text>
      <View style={styles.cardLocationRow}>
        <Ionicons
          name={locationLabel ? "location" : "location-outline"}
          size={12}
          color={locationLabel ? colors.primary : colors.muted}
        />
        <Text style={styles.cardLocationText} numberOfLines={1}>
          {locationLabel ?? "Lokasi tidak tersedia"}
        </Text>
      </View>

      {item.badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{item.badge}</Text>
        </View>
      ) : null}

      <View style={styles.cardFooter}>
        <Text style={styles.price}>
          {formatRupiah(item.pricePerDay)}
          <Text style={styles.priceUnit}>/hari</Text>
        </Text>
        <View style={styles.goBtn}>
          <Ionicons name="arrow-forward" size={16} color="#fff" style={{ transform: [{ rotate: "-45deg" }] }} />
        </View>
      </View>
    </Pressable>
  );
}