import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useFocusEffect, useRouter } from "expo-router";
import {
  Baby,
  Camera,
  Gamepad2,
  Laptop,
  LayoutGrid,
  PartyPopper,
  Shirt,
  Tent,
  Wrench,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  UIManager,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import ItemCard from "../../components/ItemCard";
import {
  BrowseCategoryId,
  categoryFallbackItems,
  getItemBrowseCategory,
} from "../../constants/categoryCatalog";
import {
  formatDistance,
  formatRupiah,
  getCategory,
  items,
} from "../../constants/data";
import { fetchExternalRentalItems } from "../../constants/externalApi";
import { RentalItem } from "../../constants/types";
import { colors, styles } from "../../theme/styles";
import { useAuth } from "../../context/AuthContext";
import { useNotifications } from "../../context/NotificationContext";
import { usePlatform } from "../../context/PlatformContext";
import { useProfileMedia } from "../../context/ProfileMediaContext";
import {
  calculateHaversineDistanceKm,
  Coordinates,
  fetchCurrentUserLocation,
  getItemLocationLabel,
  LOCATION_AREAS,
  resolveLocationsCoordinates,
} from "../../lib/location";

// Custom function: judul section yang bisa dipakai ulang
const renderSectionHeader = (title: string, link?: string) => (
  <View style={styles.sectionHeader}>
    <Text style={styles.sectionTitle}>{title}</Text>
    {link ? <Text style={styles.sectionLink}>{link}</Text> : null}
  </View>
);

type CategoryFilter = BrowseCategoryId | "semua";

type Recommendation =
  | "Rekomendasi"
  | "Harga terendah"
  | "Harga tertinggi"
  | "Rating tertinggi"
  | "Terdekat dari Kamu";
type LocationFilter = string;

const sortOptions: {
  value: Recommendation;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { value: "Rating tertinggi", label: "Rating Tertinggi", icon: "star-outline" },
  { value: "Harga terendah", label: "Harga Terendah", icon: "pricetag-outline" },
  { value: "Rekomendasi", label: "Rekomendasi", icon: "sparkles-outline" },
  {
    value: "Terdekat dari Kamu",
    label: "Terdekat dari Kamu",
    icon: "navigate-outline",
  },
];

type FeaturedCategory = {
  id: CategoryFilter;
  label: string;
  backgroundColor: string;
  iconColor: string;
  iconFill: string;
  iconFillOpacity: number;
  fallbackIcon: keyof typeof Ionicons.glyphMap;
  renderLucide: (props: {
    size: number;
    strokeWidth: number;
    color: string;
    fill: string;
    fillOpacity: number;
  }) => React.ReactNode;
};

const CATEGORY_ICON_SIZE = 26;
const CATEGORY_ICON_STROKE_WIDTH = 2.35;
const HAS_NATIVE_SVG =
  Platform.OS === "web" ||
  Boolean(UIManager.getViewManagerConfig?.("RNSVGSvgView"));

const featuredCategories: FeaturedCategory[] = [
  {
    id: "outdoor",
    label: "Outdoor",
    backgroundColor: "#DCFCE7",
    iconColor: "#15803D",
    iconFill: "#86EFAC",
    iconFillOpacity: 0.55,
    fallbackIcon: "bonfire-outline",
    renderLucide: (props) => <Tent {...props} />,
  },
  {
    id: "fashion",
    label: "Fashion",
    backgroundColor: "#F1F5F9",
    iconColor: "#334155",
    iconFill: "#94A3B8",
    iconFillOpacity: 0.35,
    fallbackIcon: "shirt-outline",
    renderLucide: (props) => <Shirt {...props} />,
  },
  {
    id: "elektronik",
    label: "Elektronik",
    backgroundColor: "#ECFDF5",
    iconColor: "#0F766E",
    iconFill: "#5EEAD4",
    iconFillOpacity: 0.42,
    fallbackIcon: "laptop-outline",
    renderLucide: (props) => <Laptop {...props} />,
  },
];

const renderCategoryLucideIcon = (
  category: FeaturedCategory,
  size: number = CATEGORY_ICON_SIZE
) =>
  HAS_NATIVE_SVG ? (
    category.renderLucide({
      size,
      strokeWidth: CATEGORY_ICON_STROKE_WIDTH,
      color: category.iconColor,
      fill: category.iconFill,
      fillOpacity: category.iconFillOpacity,
    })
  ) : (
    <Ionicons
      name={category.fallbackIcon}
      size={size}
      color={category.iconColor}
    />
  );

const modalCategories: FeaturedCategory[] = [
  ...featuredCategories.map((cat) =>
    cat.id === "outdoor"
      ? { ...cat, label: "Outdoor & Camping" }
      : cat.id === "fashion"
        ? { ...cat, label: "Fashion & Kostum" }
        : cat
  ),
  {
    id: "kamera",
    label: "Kamera & Fotografi",
    backgroundColor: "#E0F2FE",
    iconColor: "#0369A1",
    iconFill: "#7DD3FC",
    iconFillOpacity: 0.45,
    fallbackIcon: "camera-outline",
    renderLucide: (props) => <Camera {...props} />,
  },
  {
    id: "hiburan",
    label: "Mainan & Hiburan",
    backgroundColor: "#EDE9FE",
    iconColor: "#6D28D9",
    iconFill: "#C4B5FD",
    iconFillOpacity: 0.45,
    fallbackIcon: "game-controller-outline",
    renderLucide: (props) => <Gamepad2 {...props} />,
  },
  {
    id: "acara",
    label: "Event & Pesta",
    backgroundColor: "#FEF3C7",
    iconColor: "#B45309",
    iconFill: "#FCD34D",
    iconFillOpacity: 0.45,
    fallbackIcon: "sparkles-outline",
    renderLucide: (props) => <PartyPopper {...props} />,
  },
  {
    id: "perkakas",
    label: "Alat & Perkakas",
    backgroundColor: "#FFEDD5",
    iconColor: "#C2410C",
    iconFill: "#FDBA74",
    iconFillOpacity: 0.45,
    fallbackIcon: "build-outline",
    renderLucide: (props) => <Wrench {...props} />,
  },
  {
    id: "bayi",
    label: "Bayi & Anak",
    backgroundColor: "#FCE7F3",
    iconColor: "#BE185D",
    iconFill: "#F9A8D4",
    iconFillOpacity: 0.45,
    fallbackIcon: "happy-outline",
    renderLucide: (props) => <Baby {...props} />,
  },
];

function matchesCategory(item: RentalItem, category: CategoryFilter): boolean {
  return category === "semua" || getItemBrowseCategory(item) === category;
}

export default function Index() {
  const router = useRouter();
  const { user } = useAuth();
  const { profilePhotoUri } = useProfileMedia();
  const {
    notifications,
    unreadCount,
    unreadChatCount,
    markNotificationAsRead,
    markAllAsRead,
    refreshNotifications,
  } = useNotifications();
  const {
    approvedListingRentalItems,
    isRefreshingListings,
    refreshListings,
    refreshManagedUsers,
    applyItemDiscount,
    currentUserAccount,
    isCurrentUserBlocked,
  } = usePlatform();

  useFocusEffect(
    useCallback(() => {
      void refreshListings();
      void refreshManagedUsers();
      void refreshNotifications();
    }, [refreshListings, refreshManagedUsers, refreshNotifications])
  );
  const displayName = user?.user_metadata?.full_name || user?.email?.split("@")[0] || "User";
  const userInitial = displayName.charAt(0).toUpperCase();
  const [selected, setSelected] = useState<CategoryFilter>("semua");
  const [isCategoryModalVisible, setCategoryModalVisible] = useState(false);
  const [isNotificationModalVisible, setNotificationModalVisible] =
    useState(false);
  const [query, setQuery] = useState<string>("");
  const [selectedLocation, setSelectedLocation] =
    useState<LocationFilter>("Semua lokasi");
  const [isLocationModalVisible, setLocationModalVisible] = useState(false);
  const [isSortModalVisible, setSortModalVisible] = useState(false);
  const [userLocation, setUserLocation] = useState<string>("Jakarta Selatan");
  const [userCoords, setUserCoords] = useState<Coordinates | null>(null);
  const [locationPermissionDenied, setLocationPermissionDenied] =
    useState(false);
  const [productCoordsByLabel, setProductCoordsByLabel] = useState<
    Record<string, Coordinates | null>
  >({});
  const [isGeocodingProducts, setIsGeocodingProducts] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const flatListRef = useRef<FlatList<RentalItem>>(null);
  const productsSectionYRef = useRef(0);
  const [locationStatusMessage, setLocationStatusMessage] = useState<
    string | null
  >(null);
  const hasRequestedLocationOnMountRef = useRef(false);
  const [recommendation, setRecommendation] =
    useState<Recommendation>("Rekomendasi");
  const [catalogItems, setCatalogItems] = useState<RentalItem[]>(items);
  const [apiState, setApiState] = useState<"loading" | "success" | "error">(
    "loading",
  );
  const [apiError, setApiError] = useState<string | null>(null);

  // Modul 3: Mengambil katalog External API saat halaman dibuka dan menyimpannya sebagai object RentalItem.
  const loadExternalItems = useCallback(() => fetchExternalRentalItems(), []);
  const handleExternalItemsLoaded = useCallback(
    (externalItems: RentalItem[]) => {
      setCatalogItems(externalItems);
      setApiError(null);
      setApiState("success");
    },
    [],
  );
  const handleExternalItemsError = useCallback((error: unknown) => {
    setApiError(
      error instanceof Error
        ? error.message
        : "Terjadi kesalahan saat mengambil data API.",
    );
    setApiState("error");
  }, []);

  useEffect(() => {
    let isActive = true;
    loadExternalItems() //promise
      .then((externalItems) => { // then Callback: dijalankan saat data berhasil diterima
        if (isActive) handleExternalItemsLoaded(externalItems);
      })
      .catch((error: unknown) => {
        if (isActive) handleExternalItemsError(error);
      });

    return () => {
      isActive = false;
    };
  }, [loadExternalItems, handleExternalItemsLoaded, handleExternalItemsError]);

  const retryExternalItems = () => {
    setApiState("loading");
    setApiError(null);
    loadExternalItems()
      .then(handleExternalItemsLoaded)
      .catch(handleExternalItemsError);
  };

  useEffect(() => {
    let isActive = true;

    const initUserLocation = async () => {
      try {
        const currentPermission =
          await Location.getForegroundPermissionsAsync();
        if (!isActive) return;

        // Minta izin lokasi maksimal satu kali otomatis saat awal jika statusnya belum ditentukan.
        const shouldRequest =
          currentPermission.status === "undetermined" &&
          !hasRequestedLocationOnMountRef.current;

        if (currentPermission.status !== "granted" && !shouldRequest) {
          if (currentPermission.status === "denied") {
            setLocationPermissionDenied(true);
            setLocationStatusMessage("Izin lokasi ditolak.");
          }
          return;
        }

        if (shouldRequest) {
          hasRequestedLocationOnMountRef.current = true;
        }

        setIsLocating(true);
        const result = await fetchCurrentUserLocation({
          requestPermission: shouldRequest,
        });
        if (!isActive) return;

        if (result.status === "granted") {
          setUserCoords(result.coords);
          setLocationPermissionDenied(false);
          if (result.label) {
            setUserLocation(result.label);
            setLocationStatusMessage(null);
          } else if (result.warning) {
            setLocationStatusMessage(result.warning);
          }
        } else {
          setLocationPermissionDenied(result.status === "denied");
          setLocationStatusMessage(result.message);
        }
      } catch {
        // Pertahankan lokasi sebelumnya agar aplikasi tidak crash.
      } finally {
        if (isActive) setIsLocating(false);
      }
    };

    initUserLocation();

    return () => {
      isActive = false;
    };
  }, []);

  const handleRefreshUserLocation = useCallback(async () => {
    if (isLocating) return;

    setIsLocating(true);
    try {
      const result = await fetchCurrentUserLocation({
        requestPermission: true,
      });

      if (result.status === "granted") {
        setUserCoords(result.coords);
        setLocationPermissionDenied(false);
        if (result.label) {
          setUserLocation(result.label);
          setLocationStatusMessage(null);
        } else if (result.warning) {
          setLocationStatusMessage(result.warning);
        }
        return;
      }

      setLocationPermissionDenied(result.status === "denied");
      setLocationStatusMessage(result.message);

      if (result.status === "denied") {
        const deniedDetail = result.canAskAgain
          ? `Izin lokasi ditolak. Lokasi tetap menampilkan ${userLocation}.`
          : `Izin lokasi ditolak. Aktifkan izin lokasi di pengaturan perangkat untuk memperbarui lokasi GPS.\n\nLokasi saat ini: ${userLocation}.`;

        if (Platform.OS === "web") {
          if (typeof window !== "undefined" && typeof window.alert === "function") {
            window.alert(deniedDetail);
          }
        } else {
          Alert.alert("Izin Lokasi Ditolak", deniedDetail);
        }
        return;
      }

      const unavailableDetail = `${result.message} Lokasi tetap menampilkan ${userLocation}.`;
      if (Platform.OS === "web") {
        if (typeof window !== "undefined" && typeof window.alert === "function") {
          window.alert(unavailableDetail);
        }
      } else {
        Alert.alert("Lokasi Tidak Tersedia", unavailableDetail);
      }
    } finally {
      setIsLocating(false);
    }
  }, [isLocating, userLocation]);

  const handleLocationPress = () => {
    const statusLine = locationStatusMessage
      ? `\nStatus: ${locationStatusMessage}`
      : "";
    const message = `Lokasi saat ini: ${userLocation}${statusLine}`;

    if (Platform.OS === "web") {
      if (
        typeof window !== "undefined" &&
        typeof window.confirm === "function" &&
        window.confirm(`${message}\n\nPerbarui lokasi menggunakan GPS?`)
      ) {
        void handleRefreshUserLocation();
      }
      return;
    }

    Alert.alert("Lokasi Anda", message, [
      {
        text: "Perbarui Lokasi (GPS)",
        onPress: () => {
          void handleRefreshUserLocation();
        },
      },
      { text: "Tutup", style: "cancel" },
    ]);
  };

  const browseItems = useMemo(() => {
    const uniqueItems = new Map<string, RentalItem>();
    [
      ...approvedListingRentalItems,
      ...catalogItems,
      ...items,
      ...categoryFallbackItems,
    ].forEach((item) => {
      uniqueItems.set(item.id, applyItemDiscount(item));
    });
    return [...uniqueItems.values()];
  }, [approvedListingRentalItems, catalogItems, applyItemDiscount]);

  useEffect(() => {
    if (!userCoords) return;

    const labelsToResolve = Array.from(
      new Set(
        browseItems
          .filter(
            (item) =>
              item.latitude === undefined || item.longitude === undefined,
          )
          .map((item) => getItemLocationLabel(item))
          .filter((label): label is string => Boolean(label))
          .filter((label) => !(label in productCoordsByLabel)),
      ),
    );

    if (labelsToResolve.length === 0) return;

    let isActive = true;
    const resolveCoords = async () => {
      setIsGeocodingProducts(true);
      try {
        const nextCache = await resolveLocationsCoordinates(
          labelsToResolve,
          productCoordsByLabel,
        );
        if (isActive) {
          setProductCoordsByLabel(nextCache);
        }
      } finally {
        if (isActive) {
          setIsGeocodingProducts(false);
        }
      }
    };

    void resolveCoords();

    return () => {
      isActive = false;
    };
  }, [userCoords, browseItems, productCoordsByLabel]);

  const getItemDistanceKm = useCallback(
    (item: RentalItem): number | null => {
      if (!userCoords) return null;

      const explicitCoords =
        typeof item.latitude === "number" && typeof item.longitude === "number"
          ? { latitude: item.latitude, longitude: item.longitude }
          : null;
      const locationLabel = getItemLocationLabel(item);
      const geocodedCoords = locationLabel
        ? (productCoordsByLabel[locationLabel] ?? null)
        : null;
      const targetCoords = explicitCoords ?? geocodedCoords;

      if (!targetCoords) return null;
      return calculateHaversineDistanceKm(userCoords, targetCoords);
    },
    [userCoords, productCoordsByLabel],
  );

  const availableLocations = useMemo(() => {
    const productAreas = Array.from(
      new Set(
        browseItems
          .flatMap((item) => [
            item.area?.trim(),
            item.district?.trim(),
            item.city?.trim(),
          ])
          .filter((value): value is string => Boolean(value)),
      ),
    ).sort((a, b) => a.localeCompare(b, "id"));

    const areaSet = new Set(productAreas.map((area) => area.toLowerCase()));
    const regionGroups = Object.keys(LOCATION_AREAS).filter((region) =>
      LOCATION_AREAS[region].some((area) => areaSet.has(area)),
    );

    return Array.from(
      new Set(["Semua lokasi", ...regionGroups, ...productAreas]),
    );
  }, [browseItems]);

  //synchronous programming
  const filtered: RentalItem[] = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    const normalizedSelectedLocation = selectedLocation.trim().toLowerCase();
    const mappedRegionAreas = LOCATION_AREAS[selectedLocation];

    const result = browseItems.filter((item) => {
      const normalizedItemArea = item.area?.trim().toLowerCase();
      const normalizedItemDistrict = item.district?.trim().toLowerCase();
      const normalizedItemCity = item.city?.trim().toLowerCase();
      const normalizedItemAddress = item.address?.trim().toLowerCase();
      const hasAnyLocation = Boolean(
        normalizedItemArea ||
          normalizedItemDistrict ||
          normalizedItemCity ||
          normalizedItemAddress,
      );

      const matchesLocation =
        selectedLocation === "Semua lokasi"
          ? true
          : hasAnyLocation &&
            (mappedRegionAreas
              ? (normalizedItemArea
                  ? mappedRegionAreas.includes(normalizedItemArea)
                  : false) ||
                (normalizedItemDistrict
                  ? mappedRegionAreas.includes(normalizedItemDistrict)
                  : false) ||
                normalizedItemCity === normalizedSelectedLocation
              : normalizedItemArea === normalizedSelectedLocation ||
                normalizedItemDistrict === normalizedSelectedLocation ||
                normalizedItemCity === normalizedSelectedLocation ||
                normalizedItemAddress === normalizedSelectedLocation);

      return (
        matchesCategory(item, selected) &&
        item.name.toLowerCase().includes(keyword) &&
        matchesLocation
      );
    });

    if (recommendation === "Harga terendah") {
      return result.sort((a, b) => a.pricePerDay - b.pricePerDay);
    }
    if (recommendation === "Harga tertinggi") {
      return result.sort((a, b) => b.pricePerDay - a.pricePerDay);
    }
    if (recommendation === "Rating tertinggi") {
      return result.sort((a, b) => b.rating - a.rating);
    }
    if (recommendation === "Terdekat dari Kamu") {
      if (!userCoords) return result;

      return result.sort((a, b) => {
        const distA = getItemDistanceKm(a);
        const distB = getItemDistanceKm(b);
        if (distA !== null && distB !== null) return distA - distB;
        if (distA !== null) return -1;
        if (distB !== null) return 1;
        return 0;
      });
    }

    return result;
  }, [
    browseItems,
    selected,
    query,
    selectedLocation,
    recommendation,
    userCoords,
    getItemDistanceKm,
  ]);
  const handleOpenNotifications = () => {
    setNotificationModalVisible(true);
    void refreshNotifications();
    markAllAsRead();
  };

  const handleCloseNotifications = () => {
    setNotificationModalVisible(false);
  };

  const selectedCategoryLabel =
    selected === "semua"
      ? "Semua Produk"
      : (modalCategories.find((category) => category.id === selected)?.label ??
        "Kategori");

  const chooseLocation = () => {
    setLocationModalVisible(true);
  };

  const chooseRecommendation = () => {
    setSortModalVisible(true);
  };

  const handleSelectRecommendation = (option: Recommendation) => {
    setRecommendation(option);
    setSortModalVisible(false);

    if (option === "Terdekat dari Kamu" && !userCoords) {
      const infoMessage =
        "Lokasi GPS pengguna diperlukan untuk mengurutkan produk berdasarkan jarak terdekat.";

      if (Platform.OS === "web") {
        if (
          typeof window !== "undefined" &&
          typeof window.confirm === "function" &&
          window.confirm(`${infoMessage}\n\nAktifkan atau perbarui lokasi sekarang?`)
        ) {
          void handleRefreshUserLocation();
        }
      } else {
        Alert.alert("Lokasi Diperlukan", infoMessage, [
          {
            text: "Aktifkan Lokasi",
            onPress: () => {
              void handleRefreshUserLocation();
            },
          },
          { text: "Nanti", style: "cancel" },
        ]);
      }
    }
  };

  // 2 barang terdekat
  const nearby: RentalItem[] = [...items]
    .sort(
      (a, b) =>
        (a.distanceKm ?? Number.MAX_VALUE) - (b.distanceKm ?? Number.MAX_VALUE),
    )
    .slice(0, 2);

  const header = (
    <View>
      {/* Greeting */}
      <View style={styles.greetingRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.greeting} numberOfLines={1}>
            Halo, {displayName}! 👋
          </Text>
          <Text style={styles.subGreeting}>Mau sewa barang apa hari ini?</Text>
        </View>
      </View>

      {/* Search */}
      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={20} color={colors.muted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Cari kamera, tenda, gaun, HT..."
            placeholderTextColor="#9ca3af"
            value={query}
            onChangeText={setQuery}
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery("")}>
              <Ionicons name="close-circle" size={18} color={colors.muted} />
            </Pressable>
          )}
        </View>
        <Pressable
          style={styles.filterBtn}
          onPress={() => setSortModalVisible(true)}
        >
          <Ionicons name="options-outline" size={22} color={colors.text} />
        </Pressable>
      </View>

      <View style={styles.categoryCard}>
        {featuredCategories.map((category) => (
          <Pressable
            key={category.id}
            style={styles.featuredCategory}
            onPress={() => setSelected(category.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: selected === category.id }}
          >
            <View
              style={[
                styles.featuredCategoryIcon,
                { backgroundColor: category.backgroundColor },
              ]}
            >
              {renderCategoryLucideIcon(category, CATEGORY_ICON_SIZE)}
            </View>
            <Text style={styles.featuredCategoryLabel} numberOfLines={1}>
              {category.label}
            </Text>
          </Pressable>
        ))}
        <Pressable
          style={styles.featuredCategory}
          onPress={() => setCategoryModalVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Pilih semua kategori"
        >
          <View
            style={[
              styles.featuredCategoryIcon,
              { backgroundColor: "#D1FAE5" },
            ]}
          >
            {HAS_NATIVE_SVG ? (
              <LayoutGrid
                size={CATEGORY_ICON_SIZE}
                strokeWidth={CATEGORY_ICON_STROKE_WIDTH}
                color="#065F46"
                fill="#34D399"
                fillOpacity={0.45}
              />
            ) : (
              <Ionicons
                name="grid-outline"
                size={CATEGORY_ICON_SIZE}
                color="#065F46"
              />
            )}
          </View>
          <Text style={styles.featuredCategoryLabel} numberOfLines={1}>
            Semua
          </Text>
        </Pressable>
      </View>

      {/* Peringatan / Blokir dari Admin (ketuk langsung buka halaman /peringatan) */}
      {isCurrentUserBlocked ? (
        <Pressable
          onPress={() => router.push("/peringatan")}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            backgroundColor: "#fee2e2",
            borderWidth: 1,
            borderColor: "#fca5a5",
            borderRadius: 16,
            padding: 12,
            marginBottom: 12,
          }}
        >
          <Ionicons name="ban" size={20} color="#b91c1c" />
          <Text
            style={{
              flex: 1,
              fontSize: 12,
              fontWeight: "700",
              color: "#991b1b",
              lineHeight: 18,
            }}
          >
            Akun Anda sedang diblokir Admin Platform. Ketuk untuk lihat detail
            peringatan.
          </Text>
          <Ionicons name="chevron-forward" size={18} color="#b91c1c" />
        </Pressable>
      ) : currentUserAccount && currentUserAccount.warning_count > 0 ? (
        <Pressable
          onPress={() => router.push("/peringatan")}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            backgroundColor: "#fff7ed",
            borderWidth: 1,
            borderColor: "#fdba74",
            borderRadius: 16,
            padding: 12,
            marginBottom: 12,
          }}
        >
          <Ionicons name="warning" size={20} color="#c2410c" />
          <Text
            style={{
              flex: 1,
              fontSize: 12,
              fontWeight: "700",
              color: "#9a3412",
              lineHeight: 18,
            }}
          >
            Peringatan Admin ({currentUserAccount.warning_count}x):{" "}
            {currentUserAccount.last_warning_reason ??
              "Mohon segera selesaikan kewajiban pembayaran/pengembalian sewa."}
          </Text>
          <Ionicons name="chevron-forward" size={18} color="#c2410c" />
        </Pressable>
      ) : null}

      {/* Banner */}
      <View style={styles.banner}>
        <View style={{ flex: 1 }}>
          <Text style={styles.bannerTag}>SEWA MUDAH &amp; HEMAT</Text>
          <Text style={styles.bannerTitle}>Sewa Apa Aja Tanpa Ribet</Text>
          <Text style={styles.bannerDesc}>
            Ratusan gadget, outdoor, dan perlengkapan acara siap dipakai kapan saja.
          </Text>
          <Pressable
            style={styles.bannerBtn}
            onPress={() => {
              setSelected("semua");
              requestAnimationFrame(() => {
                flatListRef.current?.scrollToOffset({
                  offset: Math.max(0, productsSectionYRef.current - 8),
                  animated: true,
                });
              });
            }}
          >
            <Text style={styles.bannerBtnText}>Sewa Sekarang</Text>
            <Ionicons name="arrow-forward" size={16} color="#ffffff" />
          </Pressable>
        </View>
        <View
          style={styles.bannerIllustration}
          accessible
          accessibilityLabel="Ilustrasi sewa gadget, perlengkapan outdoor, dan acara Sewakuy"
        >
          <Image
            source={require("../../../assets/images/sewakuy-splash-illustration.png")}
            style={styles.bannerImg}
            resizeMode="contain"
          />
          <View style={styles.bannerSubBadgeTop}>
            <Ionicons name="shield-checkmark" size={13} color={colors.accent} />
          </View>
        </View>
      </View>

      <View style={styles.homeFilters}>
        <Pressable
          style={styles.homeFilterButton}
          onPress={chooseLocation}
          accessibilityRole="button"
          accessibilityLabel={`Lokasi: ${selectedLocation}`}
        >
          <View style={styles.homeFilterTextGroup}>
            <Text style={styles.homeFilterCaption}>Lokasi</Text>
            <Text style={styles.homeFilterValue} numberOfLines={1}>
              {selectedLocation}
            </Text>
          </View>
          <Ionicons name="chevron-down" size={18} color={colors.text} />
        </Pressable>
        <Pressable
          style={styles.homeFilterButton}
          onPress={chooseRecommendation}
          accessibilityRole="button"
          accessibilityLabel={`Urutan: ${recommendation}`}
        >
          <View style={styles.homeFilterTextGroup}>
            <Text style={styles.homeFilterCaption}>Urutkan</Text>
            <Text style={styles.homeFilterValue} numberOfLines={1}>
              {recommendation}
            </Text>
          </View>
          <Ionicons name="chevron-down" size={18} color={colors.text} />
        </Pressable>
      </View>

      {recommendation === "Terdekat dari Kamu" && !userCoords ? (
        <View style={styles.sortGpsNotice}>
          <Ionicons name="location-outline" size={18} color={colors.primary} />
          <Text style={styles.sortGpsNoticeText}>
            {locationPermissionDenied
              ? "Izin lokasi diperlukan untuk mengurutkan produk terdekat."
              : "Lokasi GPS belum tersedia untuk menghitung jarak terdekat."}
          </Text>
          <Pressable
            style={styles.sortGpsNoticeBtn}
            onPress={() => {
              void handleRefreshUserLocation();
            }}
            accessibilityRole="button"
            accessibilityLabel="Aktifkan lokasi GPS"
          >
            <Text style={styles.sortGpsNoticeBtnText}>
              {isLocating ? "Memuat..." : "Aktifkan"}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {recommendation === "Terdekat dari Kamu" &&
      userCoords &&
      isGeocodingProducts ? (
        <View style={styles.sortGpsNotice}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.sortGpsNoticeText}>
            Menghitung jarak produk dari lokasimu...
          </Text>
        </View>
      ) : null}

      {/* Judul list */}
      <View
        onLayout={(event) => {
          productsSectionYRef.current = event.nativeEvent.layout.y;
        }}
      >
        {renderSectionHeader(selectedCategoryLabel, `${filtered.length} produk`)}
      </View>
    </View>
  );

  const footer = (
    <View>
      {renderSectionHeader("Dekat Lokasimu", "Peta")}
      {nearby.map((item) => (
        <View key={item.id} style={styles.nearCard}>
          <Image
            source={{
              uri:
                item.imageUrl ??
                `https://picsum.photos/seed/${item.imageSeed}/200/200`,
            }}
            style={styles.nearImage}
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.nearCategory}>
              {getCategory(item.categoryId)?.name.toUpperCase()}
            </Text>
            <Text style={styles.nearName}>{item.name}</Text>
            <Text style={styles.nearSub}>
              {item.distanceKm !== undefined && item.area
                ? `${formatDistance(item.distanceKm)} • ${item.area}`
                : (item.area ?? "Lokasi tidak tersedia")}
            </Text>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                marginTop: 6,
              }}
            >
              <Text style={styles.price}>
                {formatRupiah(item.pricePerDay)}
                <Text style={styles.priceUnit}>/hari</Text>
              </Text>
              <Pressable
                style={styles.nearBtn}
                onPress={() => Alert.alert("Chat", `Chat pemilik ${item.name}`)}
              >
                <Text style={styles.nearBtnText}>Chat & Sewa</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ))}

      <View style={styles.cta}>
        <View style={{ flex: 1 }}>
          <Text style={styles.ctaTitle}>Punya barang jarang terpakai?</Text>
          <Text style={styles.ctaDesc}>
            Sewakan ke tetangga terdekat & hasilkan pasif income.
          </Text>
        </View>
        <Pressable
          style={styles.ctaBtn}
          onPress={() => router.push(user ? "/(tabs)/profil" : "/(auth)/login")}
        >
          <Text style={styles.ctaBtnText}>Mulai Sewakan</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <Modal
        visible={isSortModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setSortModalVisible(false)}
      >
        <View style={styles.categoryModalRoot}>
          <Pressable
            style={styles.categoryModalBackdrop}
            onPress={() => setSortModalVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Tutup urutan produk"
          />
          <View style={styles.categoryModalSheet}>
            <View style={styles.categoryModalHeader}>
              <View style={styles.categoryModalHeading}>
                <Text style={styles.categoryModalTitle}>Urutkan Produk</Text>
                <Text style={styles.categoryModalSubtitle}>
                  Pilih cara menampilkan produk.
                </Text>
              </View>
              <Pressable
                style={styles.categoryModalClose}
                onPress={() => setSortModalVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Tutup"
              >
                <Ionicons name="close" size={22} color={colors.text} />
              </Pressable>
            </View>
            {sortOptions.map((option) => {
              const isActive = recommendation === option.value;
              return (
                <Pressable
                  key={option.value}
                  style={[
                    styles.locationOptionItem,
                    isActive && styles.locationOptionItemActive,
                  ]}
                  onPress={() => handleSelectRecommendation(option.value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <Ionicons
                      name={option.icon}
                      size={18}
                      color={isActive ? colors.primary : colors.muted}
                    />
                    <Text
                      style={[
                        styles.locationOptionText,
                        isActive && styles.locationOptionTextActive,
                      ]}
                    >
                      {option.label}
                    </Text>
                  </View>
                  {isActive ? (
                    <Ionicons
                      name="checkmark-circle"
                      size={20}
                      color={colors.primary}
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      </Modal>
      <Modal
        visible={isLocationModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setLocationModalVisible(false)}
      >
        <View style={styles.categoryModalRoot}>
          <Pressable
            style={styles.categoryModalBackdrop}
            onPress={() => setLocationModalVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Tutup filter lokasi"
          />
          <View style={styles.categoryModalSheet}>
            <View style={styles.categoryModalHeader}>
              <View style={styles.categoryModalHeading}>
                <Text style={styles.categoryModalTitle}>
                  Filter Lokasi Produk
                </Text>
                <Text style={styles.categoryModalSubtitle}>
                  Pilih wilayah pemilik barang yang tersedia
                </Text>
              </View>
              <Pressable
                style={styles.categoryModalClose}
                onPress={() => setLocationModalVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Tutup"
              >
                <Ionicons name="close" size={22} color={colors.text} />
              </Pressable>
            </View>
            <ScrollView
              style={{ maxHeight: 340 }}
              showsVerticalScrollIndicator={false}
            >
              {availableLocations.map((locationOption) => {
                const isActive = selectedLocation === locationOption;
                return (
                  <Pressable
                    key={locationOption}
                    style={[
                      styles.locationOptionItem,
                      isActive && styles.locationOptionItemActive,
                    ]}
                    onPress={() => {
                      setSelectedLocation(locationOption);
                      setLocationModalVisible(false);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isActive }}
                  >
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <Ionicons
                        name={
                          locationOption === "Semua lokasi"
                            ? "globe-outline"
                            : "location-outline"
                        }
                        size={18}
                        color={isActive ? colors.primary : colors.muted}
                      />
                      <Text
                        style={[
                          styles.locationOptionText,
                          isActive && styles.locationOptionTextActive,
                        ]}
                      >
                        {locationOption}
                      </Text>
                    </View>
                    {isActive ? (
                      <Ionicons
                        name="checkmark-circle"
                        size={20}
                        color={colors.primary}
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
      <Modal
        visible={isCategoryModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCategoryModalVisible(false)}
      >
        <View style={styles.categoryModalRoot}>
          <Pressable
            style={styles.categoryModalBackdrop}
            onPress={() => setCategoryModalVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Tutup pilihan kategori"
          />
          <View style={styles.categoryModalSheet}>
            <View style={styles.categoryModalHeader}>
              <View style={styles.categoryModalHeading}>
                <Text style={styles.categoryModalTitle}>
                  Pilih Kategori Rental
                </Text>
                <Text style={styles.categoryModalSubtitle}>
                  Temukan barang & perlengkapan sesuai kebutuhanmu
                </Text>
              </View>
              <Pressable
                style={styles.categoryModalClose}
                onPress={() => setCategoryModalVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Tutup"
              >
                <Ionicons name="close" size={22} color={colors.text} />
              </Pressable>
            </View>
            <View style={styles.categoryGrid}>
              {modalCategories.map((category) => (
                <Pressable
                  key={category.id}
                  style={styles.categoryGridItem}
                  onPress={() => {
                    setSelected(category.id);
                    setCategoryModalVisible(false);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: selected === category.id }}
                >
                  <View
                    style={[
                      styles.categoryGridIcon,
                      { backgroundColor: category.backgroundColor },
                    ]}
                  >
                    {renderCategoryLucideIcon(category, 28)}
                  </View>
                  <Text style={styles.categoryGridLabel}>{category.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      </Modal>
      <Modal
        visible={isNotificationModalVisible}
        transparent
        animationType="slide"
        onRequestClose={handleCloseNotifications}
      >
        <View style={styles.categoryModalRoot}>
          <Pressable
            style={styles.categoryModalBackdrop}
            onPress={handleCloseNotifications}
            accessibilityRole="button"
            accessibilityLabel="Tutup daftar notifikasi"
          />
          <View style={styles.categoryModalSheet}>
            <View style={styles.categoryModalHeader}>
              <View style={styles.categoryModalHeading}>
                <Text style={styles.categoryModalTitle}>Notifikasi</Text>
                <Text style={styles.categoryModalSubtitle}>
                  {notifications.length === 0
                    ? "Belum ada riwayat notifikasi penyewaan"
                    : `${notifications.length} riwayat notifikasi penyewaan`}
                </Text>
              </View>
              <Pressable
                style={styles.categoryModalClose}
                onPress={handleCloseNotifications}
                accessibilityRole="button"
                accessibilityLabel="Tutup"
              >
                <Ionicons name="close" size={22} color={colors.text} />
              </Pressable>
            </View>

            <FlatList
              data={notifications}
              keyExtractor={(item) => item.id}
              style={{ maxHeight: 380 }}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={
                <View style={[styles.empty, { paddingVertical: 28 }]}>
                  <Ionicons
                    name="notifications-off-outline"
                    size={40}
                    color={colors.muted}
                  />
                  <Text style={[styles.nearName, { marginTop: 10 }]}>
                    Belum ada notifikasi
                  </Text>
                  <Text style={styles.emptyText}>
                    Notifikasi akan muncul di sini setelah kamu berhasil menyewa
                    barang.
                  </Text>
                </View>
              }
              renderItem={({ item: notif }) => {
                const isIncomingOrder = notif.type === "incoming_order";
                const isChatMessage = notif.type === "chat_message";
                const isAdminWarning = notif.type === "admin_warning";
                const isPromoDiscount = notif.type === "promo_discount";
                const isModerationOrKtp =
                  notif.type === "moderation_update" ||
                  notif.type === "ktp_update";

                const notifIconName: keyof typeof Ionicons.glyphMap =
                  isAdminWarning
                    ? "warning"
                    : isPromoDiscount
                      ? "pricetag"
                      : isChatMessage
                        ? "chatbubble-ellipses"
                        : isIncomingOrder
                          ? "notifications"
                          : isModerationOrKtp
                            ? "shield-checkmark"
                            : "checkmark-circle";
                const notifIconColor = isAdminWarning
                  ? "#b91c1c"
                  : isPromoDiscount
                    ? "#7c3aed"
                    : isChatMessage
                      ? colors.indigo
                      : isIncomingOrder
                        ? colors.primary
                        : isModerationOrKtp
                          ? "#1d4ed8"
                          : "#16a34a";
                const badgeBg = isAdminWarning
                  ? "#fee2e2"
                  : isPromoDiscount
                    ? "#ede9fe"
                    : isChatMessage
                      ? "#e0e7ff"
                      : isIncomingOrder
                        ? "#fef3c7"
                        : isModerationOrKtp
                          ? "#dbeafe"
                          : "#dcfce7";
                const badgeTextColor = isAdminWarning
                  ? "#b91c1c"
                  : isPromoDiscount
                    ? "#6d28d9"
                    : isChatMessage
                      ? colors.indigo
                      : isIncomingOrder
                        ? colors.primary
                        : isModerationOrKtp
                          ? "#1d4ed8"
                          : "#166534";
                const cardBorderColor = isAdminWarning
                  ? "#fca5a5"
                  : isPromoDiscount
                    ? "#ddd6fe"
                    : isChatMessage
                      ? "#c7d2fe"
                      : isIncomingOrder
                        ? "#fed7aa"
                        : isModerationOrKtp
                          ? "#bfdbfe"
                          : "#e5e7eb";
                const ctaLabel = isAdminWarning
                  ? "Cek Status ›"
                  : isPromoDiscount
                    ? "Lihat Promo ›"
                    : isChatMessage
                      ? "Buka Chat ›"
                      : isIncomingOrder
                        ? "Kelola Barang ›"
                        : isModerationOrKtp
                          ? "Lihat Detail ›"
                          : "Lihat Pesanan ›";

                return (
                  <Pressable
                    onPress={() => {
                      markNotificationAsRead(notif.id);
                      handleCloseNotifications();
                      if (
                        notif.screen === "/peringatan" ||
                        notif.type === "admin_warning"
                      ) {
                        router.push("/peringatan");
                      } else if (
                        notif.screen === "/chat/[itemId]" &&
                        notif.itemId
                      ) {
                        router.push({
                          pathname: "/chat/[itemId]",
                          params: {
                            itemId: notif.itemId,
                            itemName: notif.itemName || "Pesan Sewakuy",
                          },
                        });
                      } else if (notif.screen === "/item/[id]" && notif.itemId) {
                        router.push({
                          pathname: "/item/[id]",
                          params: { id: notif.itemId },
                        });
                      } else if (
                        notif.screen === "/receipt/[orderId]" &&
                        notif.orderId
                      ) {
                        router.push({
                          pathname: "/receipt/[orderId]",
                          params: { orderId: notif.orderId },
                        });
                      } else if (notif.screen === "/(tabs)/profil") {
                        router.push("/(tabs)/profil");
                      } else if (notif.screen === "/(tabs)/keranjang") {
                        router.push("/(tabs)/keranjang");
                      } else {
                        router.push("/(tabs)/sewa-saya");
                      }
                    }}
                    style={{
                      backgroundColor: colors.bg,
                      borderRadius: 18,
                      padding: 14,
                      marginBottom: 10,
                      borderWidth: 1,
                      borderColor: cardBorderColor,
                    }}
                  >
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                          flex: 1,
                        }}
                      >
                        <Ionicons
                          name={notifIconName}
                          size={18}
                          color={notifIconColor}
                        />
                        <Text
                          style={[styles.nearName, { flex: 1, marginTop: 0 }]}
                          numberOfLines={1}
                        >
                          {notif.title}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.badge,
                          {
                            marginTop: 0,
                            backgroundColor: badgeBg,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgeText,
                            { color: badgeTextColor },
                          ]}
                        >
                          {notif.status}
                        </Text>
                      </View>
                    </View>

                    <Text
                      style={[
                        styles.nearCategory,
                        { marginTop: 8 },
                      ]}
                    >
                      {notif.categoryName.toUpperCase()}
                    </Text>
                    <Text
                      style={[
                        styles.nearName,
                        { marginTop: 2 },
                      ]}
                    >
                      {notif.itemName}
                    </Text>
                    {notif.body ? (
                      <Text
                        style={[
                          styles.cardMetaText,
                          { marginTop: 4, lineHeight: 17 },
                        ]}
                      >
                        {notif.body}
                      </Text>
                    ) : null}

                    <View
                      style={{
                        flexDirection: "row",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginTop: 10,
                        paddingTop: 8,
                        borderTopWidth: 1,
                        borderTopColor: "#e5e7eb",
                      }}
                    >
                      <Text style={styles.cardMetaText}>
                        {isChatMessage
                          ? `Tanggal: ${notif.rentalDate}`
                          : `Tanggal Sewa: ${notif.rentalDate}`}
                      </Text>
                      <Text style={[styles.sectionLink, { fontSize: 12 }]}>
                        {ctaLabel}
                      </Text>
                    </View>
                  </Pressable>
                );
              }}
            />
          </View>
        </View>
      </Modal>
      <View style={styles.wrapper}>
        {/* Header */}
        <View style={styles.header}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={styles.homeBrandRow} accessibilityLabel="Logo Sewakuy">
              <Image
                source={require("../../../assets/images/splash-icon.png")}
                style={styles.homeLogo}
                resizeMode="contain"
              />
              <Text style={styles.homeBrandText}>
                Sewakuy<Text style={styles.homeBrandDot}>.</Text>
              </Text>
            </View>
            <Pressable
              style={styles.locationRow}
              onPress={handleLocationPress}
              disabled={isLocating}
              accessibilityRole="button"
              accessibilityLabel={`Lokasi saat ini: ${userLocation}`}
            >
              <Ionicons name="location" size={16} color={colors.primary} />
              <Text
                style={[styles.locationText, { flexShrink: 1 }]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {userLocation}
              </Text>
              {isLocating ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Ionicons name="chevron-down" size={15} color={colors.text} />
              )}
            </Pressable>
          </View>
          <View style={styles.headerRight}>
            <Pressable
              onPress={handleOpenNotifications}
              accessibilityRole="button"
              accessibilityLabel="Notifikasi"
              hitSlop={8}
              style={styles.headerIconBtn}
            >
              <Ionicons
                name="notifications-outline"
                size={23}
                color={colors.text}
              />
              {unreadCount > 0 ? (
                <View
                  style={{
                    position: "absolute",
                    top: -2,
                    right: -2,
                    minWidth: 16,
                    height: 16,
                    borderRadius: 8,
                    backgroundColor: "#ef4444",
                    alignItems: "center",
                    justifyContent: "center",
                    paddingHorizontal: 3,
                  }}
                >
                  <Text
                    style={{
                      color: "#fff",
                      fontSize: 10,
                      fontWeight: "800",
                    }}
                  >
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </Text>
                </View>
              ) : null}
            </Pressable>
            <Pressable
              onPress={() => router.push(user ? "/chats" : "/(auth)/login")}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Riwayat Chat"
              style={styles.headerIconBtn}
            >
              <Ionicons name="chatbox-outline" size={23} color={colors.text} />
              {unreadChatCount > 0 ? (
                <View
                  style={{
                    position: "absolute",
                    top: -2,
                    right: -2,
                    minWidth: 16,
                    height: 16,
                    borderRadius: 8,
                    backgroundColor: "#ef4444",
                    alignItems: "center",
                    justifyContent: "center",
                    paddingHorizontal: 3,
                  }}
                >
                  <Text
                    style={{
                      color: "#fff",
                      fontSize: 10,
                      fontWeight: "800",
                    }}
                  >
                    {unreadChatCount > 9 ? "9+" : unreadChatCount}
                  </Text>
                </View>
              ) : null}
            </Pressable>
            <Pressable
              style={styles.avatar}
              onPress={() =>
                router.push(user ? "/(tabs)/profil" : "/(auth)/login")
              }
            >
              {profilePhotoUri ? (
                <Image
                  source={{ uri: profilePhotoUri }}
                  style={{ width: 38, height: 38, borderRadius: 19 }}
                />
              ) : (
                <Text style={styles.avatarText}>
                  {user ? userInitial : "M"}
                </Text>
              )}
            </Pressable>
          </View>
        </View>

        {apiState !== "success" ? (
          <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
            {apiState === "loading" ? (
              <Text style={styles.cardMetaText}>
                Mengambil katalog dari External API...
              </Text>
            ) : (
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                <Text style={[styles.cardMetaText, { flex: 1 }]}>
                  {apiError} Menampilkan katalog lokal.
                </Text>
                <Pressable
                  onPress={retryExternalItems}
                  accessibilityRole="button"
                >
                  <Text style={styles.sectionLink}>Coba lagi</Text>
                </Pressable>
              </View>
            )}
          </View>
        ) : null}

        <FlatList
          ref={flatListRef}
          data={filtered}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshingListings}
              onRefresh={() => {
                void refreshListings();
              }}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          ListHeaderComponent={header}
          ListFooterComponent={footer}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="search-outline" size={40} color={colors.muted} />
              <Text style={styles.emptyText}>
                {selected === "semua"
                  ? selectedLocation === "Semua lokasi"
                    ? "Barang tidak ditemukan."
                    : `Belum ada produk di wilayah ${selectedLocation}.`
                  : `Belum ada produk untuk kategori ${selectedCategoryLabel}.`}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <ItemCard
              item={item}
              calculatedDistanceKm={
                recommendation === "Terdekat dari Kamu"
                  ? getItemDistanceKm(item)
                  : undefined
              }
            />
          )}
        />
      </View>
    </SafeAreaView>
  );
}
