import * as Location from "expo-location";
import { Linking, Platform } from "react-native";
import type { RentalItem } from "../constants/types";

export async function openLocationInMaps(params: {
  latitude?: number;
  longitude?: number;
  address?: string | null;
  preferAddress?: boolean;
}): Promise<boolean> {
  const hasCoords =
    typeof params.latitude === "number" &&
    typeof params.longitude === "number" &&
    Number.isFinite(params.latitude) &&
    Number.isFinite(params.longitude);

  const cleanAddr = params.address?.trim();
  const query =
    params.preferAddress && cleanAddr
      ? cleanAddr
      : hasCoords
        ? `${params.latitude},${params.longitude}`
        : cleanAddr || "Malang, Jawa Timur";

  const encoded = encodeURIComponent(query);
  const url = `https://www.google.com/maps/search/?api=1&query=${encoded}`;

  try {
    await Linking.openURL(url);
    return true;
  } catch (error) {
    console.warn("Gagal membuka Google Maps:", error);
    return false;
  }
}

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export type UserLocationResult =
  | {
      status: "granted";
      label: string | null;
      coords: Coordinates;
      warning?: string;
    }
  | {
      status: "denied";
      canAskAgain: boolean;
      message: string;
    }
  | {
      status: "unavailable";
      message: string;
    };

export const LOCATION_AREAS: Record<string, string[]> = {
  "Jakarta Selatan": [
    "tebet",
    "cilandak",
    "jagakarsa",
    "kemang",
    "pasar minggu",
  ],
  "Jakarta Pusat": ["menteng"],
  Malang: [
    "tlogomas",
    "dinoyo",
    "soekarno hatta",
    "merjosari",
    "tulusrejo",
    "sumbersari",
    "oro-oro dowo",
    "rampal",
    "arjosari",
    "purwodadi",
    "gadang",
    "bandungrejosari",
    "sawojajar",
    "madyopuro",
    "mulyoagung",
    "landungsari",
    "lowokwaru",
    "klojen",
    "blimbing",
    "sukun",
    "kedungkandang",
    "dau",
  ],
};

function cleanLocationPart(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Mengambil nama kota dari mapping wilayah yang sudah tersedia berdasarkan area produk.
 */
export function getCityForArea(area?: string | null): string | null {
  const cleaned = cleanLocationPart(area);
  if (!cleaned) return null;

  const normalized = cleaned.toLowerCase();
  const matchedCity = Object.keys(LOCATION_AREAS).find((city) =>
    LOCATION_AREAS[city].includes(normalized),
  );
  return matchedCity ?? null;
}

/**
 * Menghasilkan label lokasi pemilik barang (kecamatan/area + kota jika tersedia)
 * hanya dari data produk yang sebenarnya.
 */
export function getItemLocationLabel(
  item: Pick<RentalItem, "area" | "city" | "address">,
): string | null {
  const area = cleanLocationPart(item.area);
  const explicitCity = cleanLocationPart(item.city);
  const city = explicitCity ?? getCityForArea(area);
  const address = cleanLocationPart(item.address);

  if (area && city) {
    if (area.toLowerCase().includes(city.toLowerCase())) {
      return area;
    }
    return `${area}, ${city}`;
  }

  return area ?? city ?? address ?? null;
}

/**
 * Menghitung jarak dua koordinat geografis menggunakan rumus Haversine (dalam km).
 */
export function calculateHaversineDistanceKm(
  from: Coordinates,
  to: Coordinates,
): number {
  const EARTH_RADIUS_KM = 6371;
  const toRadians = (deg: number) => (deg * Math.PI) / 180;

  const dLat = toRadians(to.latitude - from.latitude);
  const dLon = toRadians(to.longitude - from.longitude);
  const lat1 = toRadians(from.latitude);
  const lat2 = toRadians(to.latitude);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * Memformat jarak dari lokasi pengguna dengan format yang rapi.
 */
export function formatDistanceFromUser(distanceKm: number): string {
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m dari kamu`;
  }
  return `${distanceKm.toFixed(1).replace(".", ",")} km dari kamu`;
}

/**
 * Mengubah hasil reverseGeocodeAsync menjadi nama kecamatan, kota, atau wilayah yang mudah dibaca.
 */
export function formatLocationAddress(
  address?: Location.LocationGeocodedAddress | null,
): string | null {
  if (!address) return null;

  const district = cleanLocationPart(address.district);
  const city = cleanLocationPart(address.city);
  const subregion = cleanLocationPart(address.subregion);
  const region = cleanLocationPart(address.region);

  // Di Indonesia, subregion sering berisi kota administratif (mis. "Jakarta Selatan")
  // sedangkan city hanya "Jakarta". Gunakan subregion bila city terlalu umum.
  const primaryArea =
    city && subregion && city.toLowerCase() === "jakarta"
      ? subregion
      : (city ?? subregion);

  const parts: string[] = [];

  if (district) {
    parts.push(district);
  }

  if (
    primaryArea &&
    !parts.some((part) => part.toLowerCase() === primaryArea.toLowerCase())
  ) {
    parts.push(primaryArea);
  }

  if (parts.length > 0) {
    return parts.join(", ");
  }

  return region ?? cleanLocationPart(address.country) ?? null;
}

/**
 * Mengambil lokasi GPS pengguna saat ini dengan penanganan izin dan fallback aman.
 */
export async function fetchCurrentUserLocation(options?: {
  requestPermission?: boolean;
}): Promise<UserLocationResult> {
  const shouldRequestPermission = options?.requestPermission ?? false;

  try {
    //Cek izin lokasi yang sudah ada
    let permission = await Location.getForegroundPermissionsAsync();

    if (permission.status !== "granted") {
      if (!shouldRequestPermission || !permission.canAskAgain) {
        return {
          status: "denied",
          canAskAgain: permission.canAskAgain,
          message:
            permission.status === "denied"
              ? "Izin akses lokasi ditolak."
              : "Izin akses lokasi belum diberikan.",
        };
      }

      permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") {
        return {
          status: "denied",
          canAskAgain: permission.canAskAgain,
          message: "Izin akses lokasi ditolak.",
        };
      }
    }
    //Cek apakah layanan lokasi GPS aktif (untuk Android/iOS)
    if (Platform.OS !== "web") {
      const servicesEnabled = await Location.hasServicesEnabledAsync();
      if (!servicesEnabled) {
        return {
          status: "unavailable",
          message:
            "GPS perangkat tidak aktif. Aktifkan layanan lokasi lalu coba lagi.",
        };
      }
    }
    //Mengambil koordinat lokasi pengguna
    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });

    const coords: Coordinates = {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
    };

    try {
      // Reverse geocoding untuk mendapatkan nama wilayah dari koordinat
      const geocodedAddresses = await Location.reverseGeocodeAsync(coords);
      const readableLocation = formatLocationAddress(geocodedAddresses[0]);
      if (!readableLocation) {
        return {
          status: "granted",
          label: null,
          coords,
          warning: "Nama wilayah tidak tersedia untuk koordinat saat ini.",
        };
      }

      return {
        status: "granted",
        label: readableLocation,
        coords,
      };
    } catch {
      return {
        status: "granted",
        label: null,
        coords,
        warning: "Nama wilayah tidak dapat dimuat dari koordinat saat ini.",
      };
    }
  } catch {
    return {
      status: "unavailable",
      message: "Lokasi GPS tidak tersedia saat ini.",
    };
  }
}

/**
 * Melakukan geocoding untuk daftar alamat/wilayah produk yang belum memiliki koordinat.
 * Hanya dijalankan untuk wilayah unik dan tidak mengarang koordinat jika gagal.
 */
export async function resolveLocationsCoordinates(
  locationLabels: string[],
  existingCache: Record<string, Coordinates | null>,
): Promise<Record<string, Coordinates | null>> {
  const uniqueLabels = Array.from(
    new Set(locationLabels.map((label) => label.trim()).filter(Boolean)),
  ).filter((label) => !(label in existingCache));

  if (uniqueLabels.length === 0) {
    return existingCache;
  }

  const nextCache: Record<string, Coordinates | null> = { ...existingCache };

  if (Platform.OS === "web") {
    uniqueLabels.forEach((label) => {
      nextCache[label] = null;
    });
    return nextCache;
  }

  for (const label of uniqueLabels) {
    try {
      const results = await Location.geocodeAsync(`${label}, Indonesia`);
      const first = results[0];
      if (
        first &&
        Number.isFinite(first.latitude) &&
        Number.isFinite(first.longitude)
      ) {
        nextCache[label] = {
          latitude: first.latitude,
          longitude: first.longitude,
        };
      } else {
        nextCache[label] = null;
      }
    } catch {
      nextCache[label] = null;
    }
  }

  return nextCache;
}
