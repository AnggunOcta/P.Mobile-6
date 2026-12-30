import { MaterialCommunityIcons } from "@expo/vector-icons";

// Union type: id kategori hanya boleh salah satu dari 5 nilai ini
export type CategoryId =
  | "elektronik"
  | "fashion"
  | "outdoor"
  | "aksesoris"
  | "acara";
export type BrowseCategoryId =
  | "outdoor"
  | "fashion"
  | "elektronik"
  | "kamera"
  | "hiburan"
  | "acara"
  | "perkakas"
  | "bayi";

export type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

export interface Category {
  readonly id: CategoryId;
  name: string;
  shortName: string;
  icon: IconName;
  color: string; // warna icon
  bg: string; // warna latar bulatan icon
}

export interface RentalItem {
  readonly id: string;
  name: string;
  categoryId: CategoryId;
  browseCategoryId?: BrowseCategoryId;
  pricePerDay: number;
  originalPricePerDay?: number;
  discountPercent?: number;
  rating: number;
  distanceKm?: number;
  area?: string;
  district?: string;
  city?: string;
  province?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  storeName?: string;
  storeEmail?: string;
  imageSeed: string;
  imageUrl?: string;
  badge?: string; // opsional
}

//  Interface untuk mendefinisikan bentuk data produk dari External API.
export interface ExternalProduct {
  id: number;
  title: string;
  category: string;
  price: number;
  rating: number;
  thumbnail: string;
}

export interface ExternalProductsResponse {
  products: ExternalProduct[];
}

export type UserRole = "user" | "admin";

export type ModerationStatus = "approved" | "pending" | "rejected";
export type ListingAvailability = "Aktif" | "Sedang Disewa" | "Rusak / Perawatan";

export type OrderStatus =
  | "pending_verification"
  | "ktp_rejected"
  | "pending_owner"
  | "awaiting_payment"
  | "ready_for_pickup"
  | "active"
  | "return_requested"
  | "disputed"
  | "completed"
  | "rejected"
  | "cancelled"
  | "expired";

export type PaymentStatus =
  | "unpaid"
  | "pending_confirmation"
  | "paid"
  | "failed"
  | "expired"
  | "refund_pending"
  | "refunded";

export type DisputeStatus = "none" | "open" | "reviewed" | "resolved";

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  is_blocked: boolean;
  warning_count: number;
  last_warning_reason?: string;
  last_login_at?: string;
}
