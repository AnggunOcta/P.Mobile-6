import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { items as catalogItems } from "../constants/data";
import type { CategoryId, RentalItem, UserProfile } from "../constants/types";
import { uploadMediaToCloud } from "../lib/mediaUpload";
import {
  sendPlatformNotification,
  syncAdminWarningNotification,
} from "../lib/notifications";
import {
  canSubmitOrderReview,
  HOLDING_ORDER_STATUSES,
  isCloudMediaUrl,
  isDemoEntityId,
} from "../lib/rentalDomain";
import { loadPersistentJson, savePersistentJson } from "../lib/storage";
import { supabase } from "../lib/supabase";
import { useAuth } from "./AuthContext";
import type { RentalOrder } from "./RentalContext";

export type PlatformActionResult = {
  ok: boolean;
  error?: string;
};

export type ModerationStatus = "approved" | "pending" | "rejected";
export type ListingAvailability = "Aktif" | "Sedang Disewa";

export type OwnerListing = {
  id: string;
  ownerId?: string;
  ownerEmail: string;
  ownerName: string;
  ownerPushToken?: string;
  name: string;
  categoryId: CategoryId;
  pricePerDay: number;
  pickupLocation: string;
  latitude?: number;
  longitude?: number;
  photoUri: string;
  status: ModerationStatus;
  availability: ListingAvailability;
  discountPercent?: number;
  moderationNote?: string;
  createdAt: string;
  isDemo?: boolean;
};

export type KtpVerification = {
  id: string;
  orderId?: string;
  userId?: string;
  userName: string;
  userEmail: string;
  itemName: string;
  selfieKtpUri: string;
  attemptNumber?: number;
  status: "pending" | "verified" | "rejected";
  adminNote?: string;
  submittedAt: string;
  isDemo?: boolean;
};

export type SharedLocation = {
  latitude: number;
  longitude: number;
  address: string;
};

export type ChatMessage = {
  id: string;
  itemId: string;
  senderEmail: string;
  senderName: string;
  senderRole: "renter" | "owner";
  text: string;
  location?: SharedLocation;
  photoUri?: string;
  videoUri?: string;
  videoLabel?: string;
  createdAt: string;
};

export type OrderExtra = {
  orderKey: string;
  receiptNumber: string;
  itemId: string;
  itemName: string;
  categoryName: string;
  renterName: string;
  renterEmail: string;
  durationDays: number;
  pricePerDay: number;
  totalPrice: number;
  rentedAt: string;
  agreedTerms: boolean;
  paymentMethod?: string;
  selfieKtpUri?: string;
  beforeVideoUri?: string;
  beforeVideoAt?: string;
  afterVideoUri?: string;
  afterVideoAt?: string;
  rentalStatus: "Sedang Disewa" | "Selesai Dikembalikan";
  isDemo?: boolean;
};

export type UserReport = {
  id: string;
  targetType: "item" | "order";
  targetId: string;
  targetName: string;
  reason: string;
  description: string;
  reporterEmail: string;
  status: "open" | "reviewed" | "resolved";
  adminAction?: string;
  createdAt: string;
};

export type ManagedUserAccount = UserProfile;

export type OwnerReview = {
  id: string;
  ownerEmail: string;
  itemId?: string;
  itemName?: string;
  reviewerName: string;
  reviewerEmail: string;
  rating: number;
  comment: string;
  createdAt: string;
};

type PersistedPlatformState = {
  myListings: OwnerListing[];
  verifications: KtpVerification[];
  chatsByItem: Record<string, ChatMessage[]>;
  orderExtras: Record<string, OrderExtra>;
  reports: UserReport[];
  managedUsers: UserProfile[];
  itemDiscounts: Record<string, number>;
  ownerReviews: OwnerReview[];
};

function getPlatformStorageKey(userId?: string | null): string {
  const clean = userId?.trim();
  return clean
    ? `sewakuy_platform_state_v3_${clean}`
    : "sewakuy_platform_state_v3_guest";
}

const INITIAL_LISTINGS: OwnerListing[] = [
  {
    id: "own-1",
    ownerEmail: "pengguna@sewakuy.id",
    ownerName: "Pemilik Sewakuy",
    name: "Kamera Fujifilm X-T30 II + Lensa Kit",
    categoryId: "elektronik",
    pricePerDay: 135000,
    pickupLocation: "Jl. Raya Tlogomas No. 45, Lowokwaru, Malang",
    latitude: -7.9218,
    longitude: 112.5994,
    photoUri:
      "https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=800&q=80",
    status: "approved",
    availability: "Aktif",
    createdAt: "2026-12-20T09:00:00.000Z",
    isDemo: true,
  },
  {
    id: "own-2",
    ownerEmail: "pengguna@sewakuy.id",
    ownerName: "Pemilik Sewakuy",
    name: "Tenda Dome Kapasitas 4 Orang + Matras",
    categoryId: "outdoor",
    pricePerDay: 65000,
    pickupLocation: "Jl. Soekarno Hatta Kav. 12, Malang",
    latitude: -7.9438,
    longitude: 112.6164,
    photoUri:
      "https://images.unsplash.com/photo-1504280390367-361c6d9f38f4?auto=format&fit=crop&w=800&q=80",
    status: "approved",
    availability: "Aktif",
    createdAt: "2026-12-21T10:30:00.000Z",
    isDemo: true,
  },
];

const INITIAL_VERIFICATIONS: KtpVerification[] = [
  {
    id: "ver-1",
    orderId: "ord-sample-1",
    userName: "Raka Pratama",
    userEmail: "raka.pratama@mail.com",
    itemName: "Kamera Sony A7 III",
    selfieKtpUri:
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80",
    status: "pending",
    submittedAt: "2026-12-24T08:15:00.000Z",
    isDemo: true,
  },
];

const INITIAL_REPORTS: UserReport[] = [
  {
    id: "rep-1",
    targetType: "item",
    targetId: "e1",
    targetName: "Kamera Sony A7 III",
    reason: "Pemilik lambat merespons",
    description: "Sudah chat sejak pagi untuk konfirmasi jam pengambilan barang.",
    reporterEmail: "dina.putri@mail.com",
    status: "open",
    createdAt: "2026-12-24T11:20:00.000Z",
  },
];

const INITIAL_USERS: UserProfile[] = [
  {
    id: "adm-1",
    name: "Admin Sewakuy",
    email: "admin@sewakuy.id",
    role: "admin",
    warning_count: 0,
    is_blocked: false,
  },
  {
    id: "usr-1",
    name: "Raka Pratama",
    email: "raka.pratama@mail.com",
    role: "user",
    warning_count: 0,
    is_blocked: false,
  },
  {
    id: "usr-2",
    name: "Dina Putri",
    email: "dina.putri@mail.com",
    role: "user",
    warning_count: 1,
    last_warning_reason: "Terlambat mengembalikan barang 2 jam",
    is_blocked: false,
  },
];

const INITIAL_ORDER_EXTRAS: Record<string, OrderExtra> = {
  "ord-overdue-demo": {
    orderKey: "ord-overdue-demo",
    receiptNumber: "SWK-20261223-4021",
    itemId: "own-1",
    itemName: "Kamera Fujifilm X-T30 II + Lensa Kit",
    categoryName: "Elektronik",
    renterName: "Dina Putri",
    renterEmail: "dina.putri@mail.com",
    durationDays: 2,
    pricePerDay: 135000,
    totalPrice: 270000,
    rentedAt: "2026-12-23T09:00:00.000Z",
    agreedTerms: true,
    paymentMethod: "QRIS (Menunggu Pelunasan Denda)",
    rentalStatus: "Sedang Disewa",
  },
};

const INITIAL_REVIEWS: OwnerReview[] = [
  {
    id: "rev-1",
    ownerEmail: "pengguna@sewakuy.id",
    itemId: "own-1",
    itemName: "Kamera Fujifilm X-T30 II + Lensa Kit",
    reviewerName: "Raka Pratama",
    reviewerEmail: "raka.pratama@mail.com",
    rating: 5,
    comment:
      "Barang mulus banget sesuai foto, respon pemilik cepat dan lokasi pengambilan mudah dicari!",
    createdAt: "2026-12-22T14:20:00.000Z",
  },
  {
    id: "rev-2",
    ownerEmail: "pengguna@sewakuy.id",
    itemId: "own-2",
    itemName: "Tenda Dome Kapasitas 4 Orang + Matras",
    reviewerName: "Dina Putri",
    reviewerEmail: "dina.putri@mail.com",
    rating: 5,
    comment:
      "Tenda bersih, lengkap dengan matras & pasak. Pemilik ramah dan sangat membantu saat serah terima.",
    createdAt: "2026-12-24T09:10:00.000Z",
  },
  {
    id: "rev-swandudes-1",
    ownerEmail: "swandudes.camera@sewakuy.id",
    itemId: "e1",
    itemName: "Kamera Sony A7 III",
    reviewerName: "Raka Pratama",
    reviewerEmail: "raka.pratama@mail.com",
    rating: 5,
    comment:
      "Sewa Sony A7 III di Swandudes Suhat selalu memuaskan! Sensor bersih, baterai penuh, dan admin sangat ramah.",
    createdAt: "2026-12-23T16:45:00.000Z",
  },
  {
    id: "rev-swandudes-2",
    ownerEmail: "swandudes.camera@sewakuy.id",
    itemId: "m1",
    itemName: "Canon EOS M50 Mark II",
    reviewerName: "Nadia Aulia",
    reviewerEmail: "nadia@mail.com",
    rating: 5,
    comment:
      "Lokasi di Griya Shanta Suhat gampang banget dicari di Maps. Unit kamera lengkap sama charger & tas.",
    createdAt: "2026-12-24T11:15:00.000Z",
  },
  {
    id: "rev-bhinneka-1",
    ownerEmail: "bhinneka.outdoor@sewakuy.id",
    itemId: "o1",
    itemName: "Tenda Dome 4 Orang",
    reviewerName: "Dina Putri",
    reviewerEmail: "dina.putri@mail.com",
    rating: 5,
    comment:
      "Alat camping di Bhinneka Outdoor Merjosari bersih dan tidak bau apek. Pas banget buat naik ke Panderman!",
    createdAt: "2026-12-23T08:30:00.000Z",
  },
  {
    id: "rev-parvati-1",
    ownerEmail: "parvati.attire@sewakuy.id",
    itemId: "m5",
    itemName: "Kebaya Modern & Beskap Jawa",
    reviewerName: "Salsa Azzahra",
    reviewerEmail: "salsa@mail.com",
    rating: 5,
    comment:
      "Kebaya di Parvati Attire Tlogomas wangi, payet rapi, dan dekat banget dari kampus UMM!",
    createdAt: "2026-12-24T13:40:00.000Z",
  },
  {
    id: "rev-ewardrobe-1",
    ownerEmail: "ewardrobe.malang@sewakuy.id",
    itemId: "f1",
    itemName: "Jas Formal Pria",
    reviewerName: "Fajar Nugroho",
    reviewerEmail: "fajar@mail.com",
    rating: 5,
    comment:
      "Jas wisuda di Ewardrobe pas di badan, setrika licin, dan bisa fitting dulu sebelum ambil.",
    createdAt: "2026-12-22T17:10:00.000Z",
  },
  {
    id: "rev-softmedia-1",
    ownerEmail: "softmedia.malang@sewakuy.id",
    itemId: "e5",
    itemName: "Proyektor Epson Full HD",
    reviewerName: "Bima Sakti",
    reviewerEmail: "bima@mail.com",
    rating: 5,
    comment:
      "Proyektor & sound system dari Softmedia Merjosari terang banget buat acara seminar kampus.",
    createdAt: "2026-12-24T10:05:00.000Z",
  },
  {
    id: "rev-perkap-1",
    ownerEmail: "perkap.malang@sewakuy.id",
    itemId: "p5",
    itemName: "HT (Handy Talky)",
    reviewerName: "Ayu Lestari",
    reviewerEmail: "ayu@mail.com",
    rating: 5,
    comment:
      "Langganan sewa HT panitia di Perkap.com Lowokwaru, sinyal jernih, baterai awet seharian, harga mahasiswa!",
    createdAt: "2026-12-23T19:00:00.000Z",
  },
];

const DEFAULT_STATE: PersistedPlatformState = {
  myListings: INITIAL_LISTINGS,
  verifications: INITIAL_VERIFICATIONS,
  chatsByItem: {},
  orderExtras: INITIAL_ORDER_EXTRAS,
  reports: INITIAL_REPORTS,
  managedUsers: INITIAL_USERS,
  itemDiscounts: {},
  ownerReviews: INITIAL_REVIEWS,
};

type AddOwnerListingInput = {
  name: string;
  categoryId: CategoryId;
  pricePerDay: number;
  pickupLocation: string;
  latitude?: number;
  longitude?: number;
  photoUri: string;
  photoBase64?: string | null;
  availability?: ListingAvailability;
};

type SupabaseListingRow = {
  id: string;
  owner_id?: string | null;
  owner_email: string;
  owner_name: string;
  owner_push_token?: string | null;
  name: string;
  category_id: string;
  price_per_day: number;
  pickup_location: string;
  latitude?: number | null;
  longitude?: number | null;
  photo_url: string;
  status: string;
  availability?: string | null;
  discount_percent?: number | null;
  moderation_note?: string | null;
  created_at: string;
};

const VALID_CATEGORIES: CategoryId[] = [
  "elektronik",
  "fashion",
  "outdoor",
  "aksesoris",
  "acara",
];

function mapSupabaseListing(row: SupabaseListingRow): OwnerListing {
  const categoryId: CategoryId = VALID_CATEGORIES.includes(
    row.category_id as CategoryId
  )
    ? (row.category_id as CategoryId)
    : "elektronik";
  const status: ModerationStatus =
    row.status === "pending" || row.status === "rejected"
      ? row.status
      : "approved";
  const availability: ListingAvailability =
    row.availability === "Sedang Disewa" ? "Sedang Disewa" : "Aktif";

  return {
    id: String(row.id),
    ownerId: row.owner_id ?? undefined,
    ownerEmail: row.owner_email || "pengguna@sewakuy.id",
    ownerName: row.owner_name || "Pemilik Barang",
    ownerPushToken: row.owner_push_token ?? undefined,
    name: row.name,
    categoryId,
    pricePerDay: Number(row.price_per_day) || 0,
    pickupLocation: row.pickup_location || "Malang",
    latitude: typeof row.latitude === "number" ? row.latitude : undefined,
    longitude: typeof row.longitude === "number" ? row.longitude : undefined,
    photoUri: row.photo_url,
    status,
    availability,
    discountPercent:
      typeof row.discount_percent === "number" && row.discount_percent > 0
        ? Math.min(80, Math.max(0, Math.round(row.discount_percent)))
        : undefined,
    moderationNote: row.moderation_note ?? undefined,
    createdAt: row.created_at || new Date().toISOString(),
  };
}

type UpdateOwnerListingInput = Partial<AddOwnerListingInput>;

type SupabaseAppUserRow = {
  id?: string | null;
  auth_id?: string | null;
  email: string;
  name?: string | null;
  role?: string | null;
  is_blocked?: boolean | null;
  warning_count?: number | null;
  last_warning_reason?: string | null;
  last_login_at?: string | null;
  created_at?: string | null;
};

function mapSupabaseAppUser(row: SupabaseAppUserRow): UserProfile {
  const cleanEmail = (row.email || "").trim().toLowerCase();
  // Role admin hanya berasal dari database app_users.role yang terverifikasi, bukan pola email.
  const resolvedRole: UserProfile["role"] =
    row.role === "admin" ? "admin" : "user";

  return {
    id: String(row.auth_id || row.id || cleanEmail),
    name:
      row.name && row.name.trim().length > 0
        ? row.name.trim()
        : cleanEmail.split("@")[0] || "Pengguna",
    email: cleanEmail,
    role: resolvedRole,
    is_blocked: Boolean(row.is_blocked),
    warning_count:
      typeof row.warning_count === "number" ? row.warning_count : 0,
    last_warning_reason: row.last_warning_reason ?? undefined,
    last_login_at: row.last_login_at ?? row.created_at ?? undefined,
  };
}

function mergeManagedUsersList(
  cloudUsers: UserProfile[],
  localUsers: UserProfile[],
  derivedUsers: UserProfile[]
): UserProfile[] {
  const byEmail = new Map<string, UserProfile>();

  const upsertEntry = (
    acc: UserProfile,
    preferIncomingModeration: boolean,
    trustAdminRole: boolean
  ) => {
    const key = acc.email.trim().toLowerCase();
    if (!key || key === "pengguna@sewakuy.id") return;
    const existing = byEmail.get(key);
    const incomingRole: UserProfile["role"] =
      trustAdminRole && acc.role === "admin" ? "admin" : "user";
    if (!existing) {
      byEmail.set(key, { ...acc, email: key, role: incomingRole });
      return;
    }

    const latestLogin =
      acc.last_login_at && existing.last_login_at
        ? acc.last_login_at > existing.last_login_at
          ? acc.last_login_at
          : existing.last_login_at
        : acc.last_login_at ?? existing.last_login_at;

    byEmail.set(key, {
      id: acc.id || existing.id,
      email: key,
      name:
        acc.name && acc.name !== "Pengguna"
          ? acc.name
          : existing.name || key.split("@")[0],
      role: trustAdminRole
        ? incomingRole
        : existing.role === "admin"
          ? "admin"
          : "user",
      is_blocked: preferIncomingModeration
        ? acc.is_blocked
        : existing.is_blocked,
      warning_count: preferIncomingModeration
        ? acc.warning_count
        : Math.max(existing.warning_count, acc.warning_count),
      last_warning_reason: preferIncomingModeration
        ? acc.last_warning_reason ?? existing.last_warning_reason
        : existing.last_warning_reason ?? acc.last_warning_reason,
      last_login_at: latestLogin,
    });
  };

  INITIAL_USERS.forEach((u) => upsertEntry(u, false, u.id === "adm-1"));
  derivedUsers.forEach((u) => upsertEntry(u, false, false));
  localUsers.forEach((u) => upsertEntry(u, true, false));
  cloudUsers.forEach((u) => upsertEntry(u, true, true));

  return [...byEmail.values()].sort((a, b) => {
    if (a.last_login_at && b.last_login_at) {
      return b.last_login_at.localeCompare(a.last_login_at);
    }
    if (a.last_login_at) return -1;
    if (b.last_login_at) return 1;
    return a.name.localeCompare(b.name);
  });
}

type SubmitKtpInput = {
  orderId?: string;
  itemName: string;
  selfieKtpUri: string;
  attemptNumber?: number;
};

type SupabaseChatRow = {
  id: string;
  item_id: string;
  sender_email: string;
  sender_name: string;
  sender_role: string;
  text: string;
  location_lat?: number | null;
  location_lng?: number | null;
  location_address?: string | null;
  photo_url?: string | null;
  video_url?: string | null;
  video_label?: string | null;
  created_at: string;
};

function mapSupabaseChat(row: SupabaseChatRow): ChatMessage {
  const hasLocation =
    typeof row.location_lat === "number" &&
    typeof row.location_lng === "number";
  return {
    id: String(row.id),
    itemId: row.item_id,
    senderEmail: row.sender_email || "pengguna@sewakuy.id",
    senderName: row.sender_name || "Pengguna",
    senderRole: row.sender_role === "owner" ? "owner" : "renter",
    text: row.text || "",
    location: hasLocation
      ? {
          latitude: row.location_lat as number,
          longitude: row.location_lng as number,
          address:
            row.location_address ||
            `${(row.location_lat as number).toFixed(5)}, ${(row.location_lng as number).toFixed(5)}`,
        }
      : undefined,
    photoUri: row.photo_url ?? undefined,
    videoUri: row.video_url ?? undefined,
    videoLabel: row.video_label ?? undefined,
    createdAt: row.created_at || new Date().toISOString(),
  };
}

type SendChatInput = {
  itemId: string;
  senderRole: "renter" | "owner";
  text: string;
  location?: SharedLocation;
  photoUri?: string;
  photoBase64?: string | null;
  videoUri?: string;
  videoLabel?: string;
};

type SubmitReportInput = {
  targetType: "item" | "order";
  targetId: string;
  targetName: string;
  reason: string;
  description: string;
};

export type AddListingResult = {
  ok: boolean;
  syncedToCloud: boolean;
  error?: string;
};

export const CHAT_THREAD_DELIMITER = "::";

export function buildPrivateChatKey(
  baseItemId: string,
  renterEmail: string
): string {
  const cleanItem = baseItemId.split(CHAT_THREAD_DELIMITER)[0].trim();
  const cleanRenter = renterEmail.trim().toLowerCase();
  if (!cleanRenter || cleanRenter === "pengguna@sewakuy.id") {
    return cleanItem;
  }
  return `${cleanItem}${CHAT_THREAD_DELIMITER}${cleanRenter}`;
}

export function parseChatThreadKey(threadKey: string): {
  baseItemId: string;
  renterEmail?: string;
} {
  let decoded = threadKey;
  try {
    decoded = decodeURIComponent(threadKey);
  } catch {
    decoded = threadKey;
  }
  const idx = decoded.indexOf(CHAT_THREAD_DELIMITER);
  if (idx === -1) {
    return { baseItemId: decoded.trim() };
  }
  const baseItemId = decoded.slice(0, idx).trim();
  const renterEmail = decoded
    .slice(idx + CHAT_THREAD_DELIMITER.length)
    .trim()
    .toLowerCase();
  return {
    baseItemId,
    renterEmail: renterEmail || undefined,
  };
}

type PlatformContextValue = {
  myListings: OwnerListing[];
  myOwnListings: OwnerListing[];
  approvedListingRentalItems: RentalItem[];
  isRefreshingListings: boolean;
  isRefreshingUsers: boolean;
  refreshListings: () => Promise<void>;
  refreshManagedUsers: () => Promise<void>;
  refreshVerifications: () => Promise<void>;
  refreshReports: () => Promise<void>;
  currentUserAccount?: ManagedUserAccount;
  isCurrentUserBlocked: boolean;
  verifications: KtpVerification[];
  chatsByItem: Record<string, ChatMessage[]>;
  orderExtras: Record<string, OrderExtra>;
  reports: UserReport[];
  managedUsers: ManagedUserAccount[];
  itemDiscounts: Record<string, number>;
  ownerReviews: OwnerReview[];
  addOwnerReview: (input: {
    ownerEmail: string;
    orderId: string;
    itemId?: string;
    itemName?: string;
    rating: number;
    comment: string;
    order?: RentalOrder | null;
  }) => Promise<PlatformActionResult>;
  applyItemDiscount: (item: RentalItem) => RentalItem;
  setItemDiscount: (
    itemId: string,
    discountPercent: number
  ) => Promise<PlatformActionResult>;
  addOwnerListing: (input: AddOwnerListingInput) => Promise<AddListingResult>;
  updateOwnerListing: (
    id: string,
    updates: UpdateOwnerListingInput
  ) => Promise<PlatformActionResult>;
  deleteOwnerListing: (id: string) => Promise<PlatformActionResult>;
  moderateListing: (
    id: string,
    status: ModerationStatus,
    note?: string
  ) => Promise<PlatformActionResult>;
  submitKtpVerification: (input: SubmitKtpInput) => string;
  reviewKtpVerification: (
    id: string,
    status: "verified" | "rejected",
    note?: string
  ) => Promise<PlatformActionResult>;
  sendChatMessage: (input: SendChatInput) => Promise<void>;
  fetchChatMessages: (itemId: string) => Promise<void>;
  fetchAllChatThreads: () => Promise<void>;
  saveOrderExtra: (extra: OrderExtra) => void;
  getOrderExtra: (orderId: string) => OrderExtra | undefined;
  attachConditionVideo: (
    orderKey: string,
    phase: "before" | "after",
    videoUri: string
  ) => PlatformActionResult;
  completeOrderReturn: (
    orderKey: string,
    actorRole?: "owner" | "admin" | "renter"
  ) => boolean;
  submitReport: (input: SubmitReportInput) => void;
  updateReportStatus: (
    reportId: string,
    status: "reviewed" | "resolved",
    adminAction?: string
  ) => Promise<PlatformActionResult>;
  warnUserAccount: (
    accountId: string,
    reason: string
  ) => Promise<PlatformActionResult>;
  warnUserByEmail: (
    email: string,
    name: string,
    reason: string
  ) => Promise<PlatformActionResult>;
  toggleBlockUserAccount: (accountId: string) => Promise<PlatformActionResult>;
};

const PlatformContext = createContext<PlatformContextValue | null>(null);

export function generateOrderKey(): string {
  return `ord-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
}

export function generateReceiptNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `SWK-${y}${m}${d}-${rand}`;
}

export function PlatformProvider({ children }: { children: React.ReactNode }) {
  const { user, role } = useAuth();
  const [state, setState] = useState<PersistedPlatformState>(DEFAULT_STATE);
  const [isRefreshingListings, setIsRefreshingListings] = useState(false);
  const [isRefreshingUsers, setIsRefreshingUsers] = useState(false);
  const platformEpochRef = useRef(0);
  const currentStorageKey = getPlatformStorageKey(user?.id);
  const currentStorageKeyRef = useRef(currentStorageKey);

  useEffect(() => {
    currentStorageKeyRef.current = currentStorageKey;
  }, [currentStorageKey]);

  const refreshManagedUsers = useCallback(async () => {
    const epoch = platformEpochRef.current;
    const targetStorageKey = currentStorageKeyRef.current;
    setIsRefreshingUsers(true);
    try {
      const [{ data: usersData, error: usersErr }, { data: chatSenders }] =
        await Promise.all([
          supabase
            .from("app_users")
            .select("*")
            .order("last_login_at", { ascending: false }),
          supabase
            .from("chat_messages")
            .select("sender_email, sender_name, created_at")
            .order("created_at", { ascending: false })
            .limit(100),
        ]);

      if (epoch !== platformEpochRef.current) return;

      const cloudUsers: UserProfile[] =
        !usersErr && Array.isArray(usersData)
          ? (usersData as SupabaseAppUserRow[]).map(mapSupabaseAppUser)
          : [];

      if (usersErr) {
        console.warn("Supabase select app_users info:", usersErr.message);
      }

      const chatDerived: UserProfile[] = Array.isArray(chatSenders)
        ? (
            chatSenders as {
              sender_email?: string | null;
              sender_name?: string | null;
              created_at?: string | null;
            }[]
          )
            .filter((row) => Boolean(row.sender_email))
            .map((row) => {
              const cleanEmail = String(row.sender_email).trim().toLowerCase();
              return {
                id: `chat-${cleanEmail}`,
                name:
                  row.sender_name?.trim() ||
                  cleanEmail.split("@")[0] ||
                  "Pengguna",
                email: cleanEmail,
                role: "user",
                is_blocked: false,
                warning_count: 0,
                last_login_at: row.created_at ?? undefined,
              };
            })
        : [];

      setState((prev) => {
        const listingDerived: UserProfile[] = prev.myListings
          .filter(
            (item) =>
              item.ownerEmail &&
              item.ownerEmail.trim().toLowerCase() !== "pengguna@sewakuy.id"
          )
          .map((item) => {
            const cleanEmail = item.ownerEmail.trim().toLowerCase();
            return {
              id: item.ownerId || `owner-${cleanEmail}`,
              name: item.ownerName || cleanEmail.split("@")[0] || "Pengguna",
              email: cleanEmail,
              role: "user",
              is_blocked: false,
              warning_count: 0,
              last_login_at: item.createdAt,
            };
          });

        const mergedUsers = mergeManagedUsersList(
          cloudUsers,
          prev.managedUsers,
          [...listingDerived, ...chatDerived]
        );
        const next: PersistedPlatformState = {
          ...prev,
          managedUsers: mergedUsers,
        };
        void savePersistentJson(targetStorageKey, next);
        return next;
      });
    } catch (error) {
      console.warn("Gagal sinkronisasi daftar akun dari Supabase:", error);
    } finally {
      setIsRefreshingUsers(false);
    }
  }, []);

  const refreshListings = useCallback(async () => {
    const epoch = platformEpochRef.current;
    const targetStorageKey = currentStorageKeyRef.current;
    setIsRefreshingListings(true);
    try {
      const { data, error } = await supabase
        .from("owner_listings")
        .select("*")
        .order("created_at", { ascending: false });

      if (epoch !== platformEpochRef.current) return;

      if (!error && Array.isArray(data)) {
        const cloudListings = (data as SupabaseListingRow[]).map(
          mapSupabaseListing
        );
        setState((prev) => {
          const mergedMap = new Map<string, OwnerListing>();
          cloudListings.forEach((item) => mergedMap.set(item.id, item));
          INITIAL_LISTINGS.forEach((seed) => {
            if (!mergedMap.has(seed.id)) {
              mergedMap.set(seed.id, seed);
            }
          });
          const merged = [...mergedMap.values()];
          const next = { ...prev, myListings: merged };
          void savePersistentJson(targetStorageKey, next);
          return next;
        });
      } else if (error) {
        console.warn("Supabase select owner_listings error:", error.message);
      }
    } catch (error) {
      console.warn("Gagal sinkronisasi owner_listings dari Supabase:", error);
    } finally {
      setIsRefreshingListings(false);
    }
  }, []);

  const refreshVerifications = useCallback(async () => {
    const epoch = platformEpochRef.current;
    const targetStorageKey = currentStorageKeyRef.current;
    try {
      const { data, error } = await supabase
        .from("ktp_verifications")
        .select("*")
        .order("submitted_at", { ascending: false })
        .limit(100);

      if (epoch !== platformEpochRef.current) return;
      if (error || !Array.isArray(data)) return;

      const cloudVerifications: KtpVerification[] = data.map((row) => {
        const r = row as Record<string, unknown>;
        return {
          id: String(r.id),
          orderId: typeof r.order_id === "string" ? r.order_id : undefined,
          userId: typeof r.user_id === "string" ? r.user_id : undefined,
          userName: String(r.user_name ?? "Pengguna"),
          userEmail: String(r.user_email ?? ""),
          itemName: String(r.item_name ?? "Barang Sewa"),
          selfieKtpUri: String(r.selfie_ktp_path ?? ""),
          attemptNumber:
            typeof r.attempt_number === "number" ? r.attempt_number : 1,
          status:
            r.status === "verified" || r.status === "rejected"
              ? r.status
              : "pending",
          adminNote: typeof r.admin_note === "string" ? r.admin_note : undefined,
          submittedAt: String(r.submitted_at ?? new Date().toISOString()),
          isDemo: Boolean(r.is_demo),
        };
      });

      setState((prev) => {
        const byId = new Map<string, KtpVerification>();
        cloudVerifications.forEach((v) => byId.set(v.id, v));
        INITIAL_VERIFICATIONS.forEach((seed) => {
          if (!byId.has(seed.id)) byId.set(seed.id, seed);
        });
        prev.verifications.forEach((local) => {
          if (!byId.has(local.id) && local.id.startsWith("ver-")) {
            byId.set(local.id, local);
          }
        });
        const nextList = [...byId.values()].sort((a, b) =>
          b.submittedAt.localeCompare(a.submittedAt)
        );
        const next = { ...prev, verifications: nextList };
        void savePersistentJson(targetStorageKey, next);
        return next;
      });
    } catch (err) {
      console.warn("Gagal sinkronisasi ktp_verifications:", err);
    }
  }, []);

  const refreshReports = useCallback(async () => {
    const epoch = platformEpochRef.current;
    const targetStorageKey = currentStorageKeyRef.current;
    try {
      const { data, error } = await supabase
        .from("user_reports")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);

      if (epoch !== platformEpochRef.current) return;
      if (error || !Array.isArray(data)) return;

      const cloudReports: UserReport[] = data.map((row) => {
        const r = row as Record<string, unknown>;
        return {
          id: String(r.id),
          targetType: r.target_type === "order" ? "order" : "item",
          targetId: String(r.target_id ?? ""),
          targetName: String(r.target_name ?? "Barang"),
          reason: String(r.reason ?? ""),
          description: String(r.description ?? ""),
          reporterEmail: String(r.reporter_email ?? ""),
          status:
            r.status === "reviewed" || r.status === "resolved"
              ? r.status
              : "open",
          adminAction:
            typeof r.admin_action === "string" ? r.admin_action : undefined,
          createdAt: String(r.created_at ?? new Date().toISOString()),
        };
      });

      setState((prev) => {
        const byId = new Map<string, UserReport>();
        cloudReports.forEach((rep) => byId.set(rep.id, rep));
        INITIAL_REPORTS.forEach((seed) => {
          if (!byId.has(seed.id)) byId.set(seed.id, seed);
        });
        prev.reports.forEach((local) => {
          if (!byId.has(local.id)) byId.set(local.id, local);
        });
        const nextList = [...byId.values()].sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt)
        );
        const next = { ...prev, reports: nextList };
        void savePersistentJson(targetStorageKey, next);
        return next;
      });
    } catch (err) {
      console.warn("Gagal sinkronisasi user_reports:", err);
    }
  }, []);

  useEffect(() => {
    let active = true;
    platformEpochRef.current += 1;
    const epoch = platformEpochRef.current;
    const storageKey = getPlatformStorageKey(user?.id);

    void Promise.resolve().then(() => {
      if (!active || epoch !== platformEpochRef.current) return;
      setState(DEFAULT_STATE);
    });

    loadPersistentJson<PersistedPlatformState | null>(storageKey, null)
      .then((stored) => {
        if (!active || epoch !== platformEpochRef.current || !stored) return;
        setState({
          myListings:
            Array.isArray(stored.myListings) && stored.myListings.length > 0
              ? stored.myListings.map((item) => ({
                  ...item,
                  availability: item.availability ?? "Aktif",
                  isDemo: item.isDemo ?? isDemoEntityId(item.id),
                }))
              : INITIAL_LISTINGS,
          verifications: Array.isArray(stored.verifications)
            ? stored.verifications
            : INITIAL_VERIFICATIONS,
          chatsByItem: stored.chatsByItem ?? {},
          orderExtras:
            stored.orderExtras && Object.keys(stored.orderExtras).length > 0
              ? stored.orderExtras
              : INITIAL_ORDER_EXTRAS,
          reports: Array.isArray(stored.reports)
            ? stored.reports
            : INITIAL_REPORTS,
          managedUsers:
            Array.isArray(stored.managedUsers) && stored.managedUsers.length > 0
              ? stored.managedUsers
              : INITIAL_USERS,
          itemDiscounts: stored.itemDiscounts ?? {},
          ownerReviews:
            Array.isArray(stored.ownerReviews) && stored.ownerReviews.length > 0
              ? [
                  ...stored.ownerReviews,
                  ...INITIAL_REVIEWS.filter(
                    (seed) => !stored.ownerReviews.some((r) => r.id === seed.id)
                  ),
                ]
              : INITIAL_REVIEWS,
        });
      })
      .finally(() => {
        if (active && epoch === platformEpochRef.current) {
          void refreshListings();
          void refreshManagedUsers();
          void refreshVerifications();
          void refreshReports();
        }
      });
    return () => {
      active = false;
    };
  }, [
    user?.id,
    refreshListings,
    refreshManagedUsers,
    refreshVerifications,
    refreshReports,
  ]);

  const updateState = useCallback(
    (updater: (prev: PersistedPlatformState) => PersistedPlatformState) => {
      const targetStorageKey = currentStorageKeyRef.current;
      setState((prev) => {
        const next = updater(prev);
        void savePersistentJson(targetStorageKey, next);
        return next;
      });
    },
    []
  );

  const currentUserId = user?.id ?? "";
  const currentUserName =
    user?.user_metadata?.full_name || user?.email?.split("@")[0] || "Pengguna";
  const currentUserEmail = user?.email || "pengguna@sewakuy.id";
  const normalizedCurrentEmail = user?.email?.trim().toLowerCase() ?? "";

  // Catat & sinkronkan identitas dasar akun ke app_users (tanpa menimpa kolom role/blokir dari klien)
  useEffect(() => {
    if (!currentUserId || !normalizedCurrentEmail) return;
    let active = true;
    const epoch = platformEpochRef.current;
    const nowIso = new Date().toISOString();

    void Promise.resolve().then(async () => {
      if (!active || epoch !== platformEpochRef.current) return;

      setState((prev) => {
        const existing = prev.managedUsers.find(
          (u) => u.email.trim().toLowerCase() === normalizedCurrentEmail
        );
        const updatedProfile: UserProfile = {
          id: currentUserId,
          name: currentUserName,
          email: normalizedCurrentEmail,
          role: existing?.role === "admin" ? "admin" : role,
          is_blocked: existing?.is_blocked ?? false,
          warning_count: existing?.warning_count ?? 0,
          last_warning_reason: existing?.last_warning_reason,
          last_login_at: nowIso,
        };
        const merged = mergeManagedUsersList([], prev.managedUsers, [
          updatedProfile,
        ]).map((u) =>
          u.email.trim().toLowerCase() === normalizedCurrentEmail
            ? {
                ...u,
                id: currentUserId,
                name: currentUserName,
                last_login_at: nowIso,
              }
            : u
        );
        const next: PersistedPlatformState = {
          ...prev,
          managedUsers: merged,
        };
        void savePersistentJson(currentStorageKeyRef.current, next);
        return next;
      });

      try {
        const { data: existingRow, error: selectErr } = await supabase
          .from("app_users")
          .select("*")
          .eq("email", normalizedCurrentEmail)
          .maybeSingle();

        if (!selectErr && existingRow) {
          const { data: updatedRow } = await supabase
            .from("app_users")
            .update({
              auth_id: currentUserId,
              name: currentUserName,
              last_login_at: nowIso,
            })
            .eq("email", normalizedCurrentEmail)
            .select()
            .single();

          if (active && epoch === platformEpochRef.current && updatedRow) {
            const cloudProfile = mapSupabaseAppUser(
              updatedRow as SupabaseAppUserRow
            );
            setState((prev) => {
              const merged = mergeManagedUsersList(
                [cloudProfile],
                prev.managedUsers,
                []
              );
              const next = { ...prev, managedUsers: merged };
              void savePersistentJson(currentStorageKeyRef.current, next);
              return next;
            });
          }
        } else if (!selectErr) {
          await supabase.from("app_users").upsert(
            {
              auth_id: currentUserId,
              email: normalizedCurrentEmail,
              name: currentUserName,
              role: "user",
              is_blocked: false,
              warning_count: 0,
              last_login_at: nowIso,
            },
            { onConflict: "email", ignoreDuplicates: true }
          );
        }

        if (active && epoch === platformEpochRef.current) {
          void refreshManagedUsers();
        }
      } catch (err) {
        console.warn("Gagal sinkronisasi profil login ke app_users:", err);
      }
    });

    return () => {
      active = false;
    };
  }, [
    currentUserId,
    normalizedCurrentEmail,
    currentUserName,
    role,
    refreshManagedUsers,
  ]);

  const managedUsers = useMemo<UserProfile[]>(() => {
    const listingDerived: UserProfile[] = state.myListings
      .filter(
        (item) =>
          item.ownerEmail &&
          item.ownerEmail.trim().toLowerCase() !== "pengguna@sewakuy.id"
      )
      .map((item) => {
        const cleanEmail = item.ownerEmail.trim().toLowerCase();
        return {
          id: item.ownerId || `owner-${cleanEmail}`,
          name: item.ownerName || cleanEmail.split("@")[0] || "Pengguna",
          email: cleanEmail,
          role: "user",
          is_blocked: false,
          warning_count: 0,
          last_login_at: item.createdAt,
        };
      });

    const activeUserList: UserProfile[] =
      currentUserId && normalizedCurrentEmail
        ? [
            {
              id: currentUserId,
              name: currentUserName,
              email: normalizedCurrentEmail,
              role,
              warning_count: 0,
              is_blocked: false,
            },
          ]
        : [];

    return mergeManagedUsersList([], state.managedUsers, [
      ...activeUserList,
      ...listingDerived,
    ]);
  }, [
    state.managedUsers,
    state.myListings,
    currentUserId,
    normalizedCurrentEmail,
    currentUserName,
    role,
  ]);

  const currentUserAccount = useMemo(
    () =>
      managedUsers.find(
        (acc) => acc.email.trim().toLowerCase() === normalizedCurrentEmail
      ),
    [managedUsers, normalizedCurrentEmail]
  );

  const isCurrentUserBlocked = Boolean(currentUserAccount?.is_blocked);
  const currentWarningCount = currentUserAccount?.warning_count ?? 0;
  const currentWarningReason = currentUserAccount?.last_warning_reason ?? "";
  const lastWarningNotifSigRef = useRef<string>("");

  // Sinkronkan notifikasi lokal peringatan (channel & identifier tetap) saat user menerima peringatan / blokir
  useEffect(() => {
    if (!normalizedCurrentEmail || role === "admin") {
      if (lastWarningNotifSigRef.current !== "cleared") {
        lastWarningNotifSigRef.current = "cleared";
        void syncAdminWarningNotification({
          warningCount: 0,
          isBlocked: false,
        });
      }
      return;
    }

    const sig = `${normalizedCurrentEmail}|${currentWarningCount}|${isCurrentUserBlocked ? "1" : "0"}|${currentWarningReason}`;
    if (lastWarningNotifSigRef.current === sig) return;
    lastWarningNotifSigRef.current = sig;

    void syncAdminWarningNotification({
      warningCount: currentWarningCount,
      isBlocked: isCurrentUserBlocked,
      reason: currentWarningReason || undefined,
    });
  }, [
    normalizedCurrentEmail,
    role,
    currentWarningCount,
    isCurrentUserBlocked,
    currentWarningReason,
  ]);

  // Pantau update status peringatan/blokir dari Admin lintas HP setiap 15 detik
  useEffect(() => {
    if (!normalizedCurrentEmail || role === "admin") return;
    const timer = setInterval(() => {
      void refreshManagedUsers();
    }, 15000);
    return () => clearInterval(timer);
  }, [normalizedCurrentEmail, role, refreshManagedUsers]);

  const addOwnerListing = useCallback(
    async (input: AddOwnerListingInput): Promise<AddListingResult> => {
      if (!currentUserId || !normalizedCurrentEmail) {
        return {
          ok: false,
          syncedToCloud: false,
          error: "Anda harus login terlebih dahulu untuk menambahkan barang.",
        };
      }
      if (isCurrentUserBlocked) {
        return {
          ok: false,
          syncedToCloud: false,
          error: "Akun Anda sedang diblokir sementara dan tidak dapat menambah barang.",
        };
      }

      const cloudPhotoUrl = await uploadMediaToCloud(
        input.photoUri,
        "listings",
        { base64: input.photoBase64 }
      );
      if (!isCloudMediaUrl(cloudPhotoUrl)) {
        return {
          ok: false,
          syncedToCloud: false,
          error:
            "Foto barang gagal diunggah ke server. Periksa koneksi internet Anda sebelum mempublikasikan barang.",
        };
      }

      try {
        // Flow A & Temuan 09: Barang baru wajib status pending sampai dimoderasi Admin.
        const { data, error } = await supabase
          .from("owner_listings")
          .insert([
            {
              owner_id: currentUserId,
              owner_email: currentUserEmail,
              owner_name: currentUserName,
              name: input.name.trim(),
              category_id: input.categoryId,
              price_per_day: input.pricePerDay,
              pickup_location: input.pickupLocation.trim(),
              latitude: input.latitude ?? null,
              longitude: input.longitude ?? null,
              photo_url: cloudPhotoUrl,
              status: "pending",
              availability: input.availability ?? "Aktif",
            },
          ])
          .select()
          .single();

        if (!error && data) {
          const saved = mapSupabaseListing(data as SupabaseListingRow);
          updateState((prev) => ({
            ...prev,
            myListings: [saved, ...prev.myListings.filter((i) => i.id !== saved.id)],
          }));
          void sendPlatformNotification({
            recipientEmail: "admin@sewakuy.id",
            senderEmail: currentUserEmail,
            senderName: currentUserName,
            title: "Barang Baru Menunggu Moderasi",
            body: `${currentUserName} mengunggah "${saved.name}". Ketuk untuk meninjau & menyetujui.`,
            status: "Moderasi Baru",
            type: "admin_alert",
            screen: "/(tabs)/admin",
            tab: "barang",
            itemId: saved.id,
            itemName: saved.name,
            categoryName: "Moderasi",
          });
          return { ok: true, syncedToCloud: true };
        }

        return {
          ok: false,
          syncedToCloud: false,
          error: error?.message ?? "Gagal menyimpan barang ke server.",
        };
      } catch (err: unknown) {
        return {
          ok: false,
          syncedToCloud: false,
          error:
            err instanceof Error
              ? err.message
              : "Kesalahan jaringan saat menyimpan ke Supabase.",
        };
      }
    },
    [
      currentUserId,
      normalizedCurrentEmail,
      isCurrentUserBlocked,
      currentUserEmail,
      currentUserName,
      updateState,
    ]
  );

  const updateOwnerListing = useCallback(
    async (
      id: string,
      updates: UpdateOwnerListingInput
    ): Promise<PlatformActionResult> => {
      if (!normalizedCurrentEmail || isCurrentUserBlocked) {
        return {
          ok: false,
          error: "Akun Anda sedang diblokir atau belum login.",
        };
      }

      const target = state.myListings.find((item) => item.id === id);
      if (
        !target ||
        (target.ownerEmail.trim().toLowerCase() !== normalizedCurrentEmail &&
          target.ownerId !== currentUserId)
      ) {
        return { ok: false, error: "Anda tidak memiliki izin mengubah barang ini." };
      }

      // Cek order aktif/tertahan sebelum mengubah detail kritis atau memaksa Aktif
      try {
        const { data: activeRows, error: activeErr } = await supabase
          .from("rentals")
          .select("id, order_status")
          .eq("item_id", id)
          .in("order_status", [...HOLDING_ORDER_STATUSES])
          .limit(1);

        if (!activeErr && Array.isArray(activeRows) && activeRows.length > 0) {
          return {
            ok: false,
            error:
              "Barang sedang terikat pesanan aktif/menunggu pembayaran dan belum dapat diubah atau diaktifkan kembali.",
          };
        }
      } catch (err) {
        console.warn("Cek pesanan aktif sebelum edit barang:", err);
      }

      const payload: Record<string, unknown> = {};
      let requiresRemoderation = false;
      if (updates.name !== undefined && updates.name.trim() !== target.name) {
        payload.name = updates.name.trim();
        requiresRemoderation = true;
      }
      if (updates.categoryId !== undefined && updates.categoryId !== target.categoryId) {
        payload.category_id = updates.categoryId;
        requiresRemoderation = true;
      }
      if (updates.pricePerDay !== undefined && updates.pricePerDay !== target.pricePerDay) {
        payload.price_per_day = updates.pricePerDay;
        requiresRemoderation = true;
      }
      if (
        updates.pickupLocation !== undefined &&
        updates.pickupLocation.trim() !== target.pickupLocation
      ) {
        payload.pickup_location = updates.pickupLocation.trim();
        requiresRemoderation = true;
      }
      if (updates.latitude !== undefined) payload.latitude = updates.latitude;
      if (updates.longitude !== undefined) payload.longitude = updates.longitude;
      if (updates.availability !== undefined) {
        payload.availability = updates.availability;
      }

      let nextPhotoUri = target.photoUri;
      if (updates.photoUri !== undefined && updates.photoUri !== target.photoUri) {
        const uploadedPhoto = await uploadMediaToCloud(
          updates.photoUri,
          "listings",
          { base64: updates.photoBase64 }
        );
        if (!isCloudMediaUrl(uploadedPhoto)) {
          return {
            ok: false,
            error: "Foto baru gagal diunggah ke server. Pembaruan dibatalkan.",
          };
        }
        nextPhotoUri = uploadedPhoto;
        payload.photo_url = uploadedPhoto;
        requiresRemoderation = true;
      }

      if (requiresRemoderation) {
        payload.status = "pending";
        payload.moderation_note =
          "Menunggu moderasi ulang Admin setelah pembaruan pemilik.";
      }

      if (Object.keys(payload).length === 0) {
        return { ok: true };
      }

      try {
        const { data: updatedRow, error } = await supabase
          .from("owner_listings")
          .update(payload)
          .eq("id", id)
          .eq("owner_email", target.ownerEmail)
          .select()
          .maybeSingle();

        if (error) {
          return {
            ok: false,
            error: `Pembaruan gagal di server: ${error.message}`,
          };
        }

        const nextStatus: ModerationStatus = requiresRemoderation
          ? "pending"
          : updatedRow
            ? mapSupabaseListing(updatedRow as SupabaseListingRow).status
            : target.status;

        updateState((prev) => ({
          ...prev,
          myListings: prev.myListings.map((item) =>
            item.id === id
              ? {
                  ...item,
                  name: updates.name !== undefined ? updates.name.trim() : item.name,
                  categoryId: updates.categoryId ?? item.categoryId,
                  pricePerDay: updates.pricePerDay ?? item.pricePerDay,
                  pickupLocation:
                    updates.pickupLocation !== undefined
                      ? updates.pickupLocation.trim()
                      : item.pickupLocation,
                  latitude: updates.latitude ?? item.latitude,
                  longitude: updates.longitude ?? item.longitude,
                  photoUri: nextPhotoUri,
                  availability: updates.availability ?? item.availability,
                  status: nextStatus,
                  moderationNote: requiresRemoderation
                    ? "Menunggu moderasi ulang Admin setelah pembaruan pemilik."
                    : item.moderationNote,
                }
              : item
          ),
        }));

        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Kesalahan jaringan saat memperbarui barang.",
        };
      }
    },
    [
      currentUserId,
      isCurrentUserBlocked,
      normalizedCurrentEmail,
      state.myListings,
      updateState,
    ]
  );

  const deleteOwnerListing = useCallback(
    async (id: string): Promise<PlatformActionResult> => {
      const target = state.myListings.find((item) => item.id === id);
      if (!target) return { ok: false, error: "Barang tidak ditemukan." };

      const isOwner =
        Boolean(normalizedCurrentEmail) &&
        (target.ownerEmail.trim().toLowerCase() === normalizedCurrentEmail ||
          target.ownerId === currentUserId);
      const isPlatformAdmin = role === "admin";

      if (!isPlatformAdmin && (!isOwner || isCurrentUserBlocked)) {
        return {
          ok: false,
          error: "Anda tidak memiliki izin menghapus barang ini.",
        };
      }

      try {
        const { data: activeRows, error: activeErr } = await supabase
          .from("rentals")
          .select("id")
          .eq("item_id", id)
          .in("order_status", [...HOLDING_ORDER_STATUSES])
          .limit(1);

        if (!activeErr && Array.isArray(activeRows) && activeRows.length > 0) {
          return {
            ok: false,
            error:
              "Barang tidak dapat dihapus karena masih ada pesanan sewa yang aktif atau berjalan.",
          };
        }

        const deleteQuery = supabase
          .from("owner_listings")
          .delete()
          .eq("id", id);

        const { error } = await (isPlatformAdmin
          ? deleteQuery
          : deleteQuery.eq("owner_email", target.ownerEmail));

        if (error) {
          return {
            ok: false,
            error: `Gagal menghapus barang dari server: ${error.message}`,
          };
        }

        updateState((prev) => ({
          ...prev,
          myListings: prev.myListings.filter((item) => item.id !== id),
        }));
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Kesalahan jaringan saat menghapus barang.",
        };
      }
    },
    [
      currentUserId,
      isCurrentUserBlocked,
      normalizedCurrentEmail,
      role,
      state.myListings,
      updateState,
    ]
  );

  const moderateListing = useCallback(
    async (
      id: string,
      status: ModerationStatus,
      note?: string
    ): Promise<PlatformActionResult> => {
      if (role !== "admin") {
        return {
          ok: false,
          error: "Hanya Admin terverifikasi yang dapat memoderasi barang.",
        };
      }

      const target = state.myListings.find((item) => item.id === id);
      try {
        const { error } = await supabase
          .from("owner_listings")
          .update({ status, moderation_note: note ?? null })
          .eq("id", id);

        if (error) {
          return {
            ok: false,
            error: `Gagal menyimpan moderasi di server: ${error.message}`,
          };
        }

        updateState((prev) => ({
          ...prev,
          myListings: prev.myListings.map((item) =>
            item.id === id ? { ...item, status, moderationNote: note } : item
          ),
        }));

        if (target?.ownerEmail) {
          void sendPlatformNotification({
            recipientEmail: target.ownerEmail,
            senderEmail: currentUserEmail,
            senderName: "Admin Sewakuy",
            title:
              status === "approved"
                ? "Barang Anda Disetujui & Tayang ✅"
                : "Catatan Moderasi dari Admin",
            body:
              note ??
              (status === "approved"
                ? `Barang "${target.name}" sudah tayang di katalog Sewakuy.`
                : `Mohon periksa catatan moderasi untuk "${target.name}".`),
            status: status === "approved" ? "Disetujui" : "Perlu Revisi",
            type: "moderation_update",
            screen: "/item/[id]",
            itemId: target.id,
            itemName: target.name,
            categoryName: "Moderasi",
          });
        }
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Kesalahan jaringan saat memoderasi barang.",
        };
      }
    },
    [currentUserEmail, role, state.myListings, updateState]
  );

  const submitKtpVerification = useCallback(
    (input: SubmitKtpInput): string => {
      const cleanUri = input.selfieKtpUri.trim();
      if (cleanUri.startsWith("file://")) {
        throw new Error(
          "Berkas KTP lokal tidak valid. Unggah ke penyimpanan privat terlebih dahulu."
        );
      }

      const id = `ver-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();
      const attemptNumber = input.attemptNumber ?? 1;
      const record: KtpVerification = {
        id,
        orderId: input.orderId,
        userId: currentUserId || undefined,
        userName: currentUserName,
        userEmail: currentUserEmail,
        itemName: input.itemName,
        selfieKtpUri: cleanUri,
        attemptNumber,
        status: "pending",
        submittedAt: nowIso,
      };
      updateState((prev) => ({
        ...prev,
        verifications: [record, ...prev.verifications].slice(0, 40),
      }));

      void supabase
        .from("ktp_verifications")
        .insert([
          {
            id,
            order_id: input.orderId ?? null,
            user_id: currentUserId || null,
            user_name: currentUserName,
            user_email: normalizedCurrentEmail || currentUserEmail,
            item_name: input.itemName,
            selfie_ktp_path: cleanUri,
            attempt_number: attemptNumber,
            status: "pending",
            submitted_at: nowIso,
            is_demo: false,
          },
        ])
        .then(() => undefined, () => undefined);

      void sendPlatformNotification({
        recipientEmail: "admin@sewakuy.id",
        senderEmail: currentUserEmail,
        senderName: currentUserName,
        title: "Pengajuan Verifikasi KTP Baru",
        body: `${currentUserName} mengirim selfie & jaminan KTP untuk sewa "${input.itemName}". Ketuk untuk meninjau.`,
        status: "Verifikasi KTP",
        type: "admin_alert",
        screen: "/(tabs)/admin",
        tab: "ktp",
        itemName: input.itemName,
        categoryName: "KTP",
      });
      return id;
    },
    [
      currentUserEmail,
      currentUserId,
      currentUserName,
      normalizedCurrentEmail,
      updateState,
    ]
  );

  const reviewKtpVerification = useCallback(
    async (
      id: string,
      status: "verified" | "rejected",
      note?: string
    ): Promise<PlatformActionResult> => {
      if (role !== "admin") {
        return {
          ok: false,
          error: "Hanya Admin terverifikasi yang dapat meninjau KTP.",
        };
      }
      const target = state.verifications.find((v) => v.id === id);
      const cleanNote = note?.trim() || undefined;
      try {
        const { error } = await supabase
          .from("ktp_verifications")
          .update({
            status,
            admin_note: cleanNote ?? null,
            reviewed_by: currentUserId || null,
            reviewed_at: new Date().toISOString(),
          })
          .eq("id", id);

        if (error) {
          console.warn("Update ktp_verifications server info:", error.message);
        }

        updateState((prev) => ({
          ...prev,
          verifications: prev.verifications.map((v) =>
            v.id === id ? { ...v, status, adminNote: cleanNote } : v
          ),
        }));

        if (target?.userEmail) {
          void sendPlatformNotification({
            recipientEmail: target.userEmail,
            senderEmail: currentUserEmail,
            senderName: "Admin Sewakuy",
            title:
              status === "verified"
                ? "Verifikasi KTP Disetujui ✅"
                : "Verifikasi KTP Ditolak",
            body:
              cleanNote ??
              (status === "verified"
                ? `Identitas Anda untuk sewa "${target.itemName}" telah diverifikasi Admin.`
                : `Pengajuan KTP Anda untuk "${target.itemName}" ditolak. Silakan ajukan ulang foto yang lebih jelas.`),
            status: status === "verified" ? "Terverifikasi" : "Ditolak",
            type: "ktp_update",
            screen: "/(tabs)/sewa-saya",
            itemName: target.itemName,
            categoryName: "Verifikasi KTP",
          });
        }
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Gagal memproses verifikasi KTP.",
        };
      }
    },
    [currentUserEmail, currentUserId, role, state.verifications, updateState]
  );

  const fetchChatMessages = useCallback(async (itemId: string) => {
    const epoch = platformEpochRef.current;
    const targetStorageKey = currentStorageKeyRef.current;
    try {
      const { data, error } = await supabase
        .from("chat_messages")
        .select("*")
        .eq("item_id", itemId)
        .order("created_at", { ascending: true });

      if (epoch !== platformEpochRef.current) return;
      if (!error && Array.isArray(data)) {
        const cloudMessages = (data as SupabaseChatRow[]).map(mapSupabaseChat);
        setState((prev) => {
          const next: PersistedPlatformState = {
            ...prev,
            chatsByItem: {
              ...prev.chatsByItem,
              [itemId]: cloudMessages,
            },
          };
          void savePersistentJson(targetStorageKey, next);
          return next;
        });
      }
    } catch (err) {
      console.warn("Gagal mengambil pesan chat dari Supabase:", err);
    }
  }, []);

  const fetchAllChatThreads = useCallback(async () => {
    const epoch = platformEpochRef.current;
    const targetStorageKey = currentStorageKeyRef.current;
    try {
      const { data, error } = await supabase
        .from("chat_messages")
        .select("*")
        .order("created_at", { ascending: true })
        .limit(300);

      if (epoch !== platformEpochRef.current) return;
      if (!error && Array.isArray(data)) {
        const grouped: Record<string, ChatMessage[]> = {};
        (data as SupabaseChatRow[]).forEach((row) => {
          const mapped = mapSupabaseChat(row);
          if (!grouped[mapped.itemId]) {
            grouped[mapped.itemId] = [];
          }
          grouped[mapped.itemId].push(mapped);
        });

        setState((prev) => {
          const mergedChats: Record<string, ChatMessage[]> = {
            ...prev.chatsByItem,
          };
          Object.entries(grouped).forEach(([itemId, msgs]) => {
            mergedChats[itemId] = msgs.slice(-60);
          });
          const next: PersistedPlatformState = {
            ...prev,
            chatsByItem: mergedChats,
          };
          void savePersistentJson(targetStorageKey, next);
          return next;
        });
      }
    } catch (err) {
      console.warn("Gagal mengambil daftar riwayat chat dari Supabase:", err);
    }
  }, []);

  const sendChatMessage = useCallback(
    async (input: SendChatInput): Promise<void> => {
      const tempId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const uploadedPhoto = input.photoUri
        ? await uploadMediaToCloud(input.photoUri, "chat", {
            base64: input.photoBase64,
          })
        : undefined;

      const message: ChatMessage = {
        id: tempId,
        itemId: input.itemId,
        senderEmail: currentUserEmail,
        senderName: currentUserName,
        senderRole: input.senderRole,
        text: input.text,
        location: input.location,
        photoUri: uploadedPhoto,
        videoUri: input.videoUri,
        videoLabel: input.videoLabel,
        createdAt: new Date().toISOString(),
      };

      updateState((prev) => {
        const existing = prev.chatsByItem[input.itemId] ?? [];
        return {
          ...prev,
          chatsByItem: {
            ...prev.chatsByItem,
            [input.itemId]: [...existing, message].slice(-60),
          },
        };
      });

      try {
        const { data, error } = await supabase
          .from("chat_messages")
          .insert([
            {
              item_id: input.itemId,
              sender_email: currentUserEmail,
              sender_name: currentUserName,
              sender_role: input.senderRole,
              text: input.text,
              location_lat: input.location?.latitude ?? null,
              location_lng: input.location?.longitude ?? null,
              location_address: input.location?.address ?? null,
              photo_url: uploadedPhoto ?? null,
              video_url: input.videoUri ?? null,
              video_label: input.videoLabel ?? null,
            },
          ])
          .select()
          .single();

        if (!error && data) {
          const saved = mapSupabaseChat(data as SupabaseChatRow);
          updateState((prev) => {
            const existing = prev.chatsByItem[input.itemId] ?? [];
            return {
              ...prev,
              chatsByItem: {
                ...prev.chatsByItem,
                [input.itemId]: existing.map((m) =>
                  m.id === tempId ? saved : m
                ),
              },
            };
          });
        } else if (error) {
          console.warn("Gagal menyimpan chat ke Supabase:", error.message);
        }
      } catch (err) {
        console.warn("Kesalahan kirim chat ke Supabase:", err);
      }
    },
    [currentUserEmail, currentUserName, updateState]
  );

  const saveOrderExtra = useCallback(
    (extra: OrderExtra) => {
      updateState((prev) => ({
        ...prev,
        orderExtras: {
          ...prev.orderExtras,
          [extra.orderKey]: extra,
        },
      }));
    },
    [updateState]
  );

  const getOrderExtra = useCallback(
    (orderId: string): OrderExtra | undefined => {
      if (!orderId) return undefined;
      return state.orderExtras[orderId];
    },
    [state.orderExtras]
  );

  const attachConditionVideo = useCallback(
    (
      orderKey: string,
      phase: "before" | "after",
      videoUri: string
    ): PlatformActionResult => {
      if (!isCloudMediaUrl(videoUri)) {
        return {
          ok: false,
          error:
            "Video harus berhasil terunggah ke server (URL https://) dan bukan berkas lokal HP.",
        };
      }
      const current = state.orderExtras[orderKey];
      if (!current) {
        return { ok: false, error: "Data transaksi pesanan tidak ditemukan." };
      }
      if (current.rentalStatus === "Selesai Dikembalikan") {
        return {
          ok: false,
          error: "Pesanan sudah selesai sehingga video bukti terkunci permanen.",
        };
      }
      const nowIso = new Date().toISOString();
      updateState((prev) => {
        const entry = prev.orderExtras[orderKey];
        if (!entry || entry.rentalStatus === "Selesai Dikembalikan") {
          return prev;
        }
        return {
          ...prev,
          orderExtras: {
            ...prev.orderExtras,
            [orderKey]:
              phase === "before"
                ? { ...entry, beforeVideoUri: videoUri, beforeVideoAt: nowIso }
                : { ...entry, afterVideoUri: videoUri, afterVideoAt: nowIso },
          },
        };
      });
      return { ok: true };
    },
    [state.orderExtras, updateState]
  );

  const completeOrderReturn = useCallback(
    (
      orderKey: string,
      actorRole: "owner" | "admin" | "renter" = "renter"
    ): boolean => {
      if (actorRole !== "owner" && actorRole !== "admin") {
        return false;
      }
      const current = state.orderExtras[orderKey];
      if (!current?.afterVideoUri || !isCloudMediaUrl(current.afterVideoUri)) {
        return false;
      }
      updateState((prev) => {
        const entry = prev.orderExtras[orderKey];
        if (!entry) return prev;
        return {
          ...prev,
          orderExtras: {
            ...prev.orderExtras,
            [orderKey]: { ...entry, rentalStatus: "Selesai Dikembalikan" },
          },
        };
      });
      return true;
    },
    [state.orderExtras, updateState]
  );

  const submitReport = useCallback(
    (input: SubmitReportInput) => {
      const reportId = `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();
      const report: UserReport = {
        id: reportId,
        targetType: input.targetType,
        targetId: input.targetId,
        targetName: input.targetName,
        reason: input.reason,
        description: input.description.trim(),
        reporterEmail: currentUserEmail,
        status: "open",
        createdAt: nowIso,
      };
      updateState((prev) => ({
        ...prev,
        reports: [report, ...prev.reports].slice(0, 40),
      }));

      void supabase
        .from("user_reports")
        .insert([
          {
            id: reportId,
            target_type: input.targetType,
            target_id: input.targetId,
            target_name: input.targetName,
            reason: input.reason,
            description: input.description.trim(),
            reporter_id: currentUserId || null,
            reporter_email: normalizedCurrentEmail || currentUserEmail,
            status: "open",
            created_at: nowIso,
          },
        ])
        .then(() => undefined, () => undefined);

      void sendPlatformNotification({
        recipientEmail: "admin@sewakuy.id",
        senderEmail: currentUserEmail,
        senderName: currentUserName,
        title: "Laporan / Komplain Baru ⚠️",
        body: `${currentUserName} melaporkan "${input.targetName}": ${input.reason}. Ketuk untuk tindak lanjut.`,
        status: "Laporan Baru",
        type: "admin_alert",
        screen: "/(tabs)/admin",
        tab: "laporan",
        itemId: input.targetId,
        itemName: input.targetName,
        categoryName: "Laporan",
      });
    },
    [
      currentUserEmail,
      currentUserId,
      currentUserName,
      normalizedCurrentEmail,
      updateState,
    ]
  );

  const updateReportStatus = useCallback(
    async (
      reportId: string,
      status: "reviewed" | "resolved",
      adminAction?: string
    ): Promise<PlatformActionResult> => {
      if (role !== "admin") {
        return {
          ok: false,
          error: "Hanya Admin terverifikasi yang dapat memperbarui laporan.",
        };
      }
      const target = state.reports.find((r) => r.id === reportId);
      try {
        const { error } = await supabase
          .from("user_reports")
          .update({
            status,
            admin_action: adminAction ?? null,
            resolved_by: currentUserId || null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", reportId);

        if (error) {
          console.warn("Update user_reports server info:", error.message);
        }

        updateState((prev) => ({
          ...prev,
          reports: prev.reports.map((r) =>
            r.id === reportId ? { ...r, status, adminAction } : r
          ),
        }));
        if (target?.reporterEmail) {
          void sendPlatformNotification({
            recipientEmail: target.reporterEmail,
            senderEmail: currentUserEmail,
            senderName: "Admin Sewakuy",
            title:
              status === "resolved"
                ? "Laporan Anda Selesai Ditangani ✅"
                : "Laporan Anda Sedang Ditinjau",
            body:
              adminAction ??
              `Update untuk laporan "${target.targetName}" oleh Admin Sewakuy.`,
            status: status === "resolved" ? "Selesai" : "Ditinjau",
            type: "moderation_update",
            screen: "/(tabs)/sewa-saya",
            itemName: target.targetName,
            categoryName: "Laporan",
          });
        }
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Gagal memperbarui status laporan.",
        };
      }
    },
    [currentUserEmail, currentUserId, role, state.reports, updateState]
  );

  const addOwnerReview = useCallback(
    async (input: {
      ownerEmail: string;
      orderId: string;
      itemId?: string;
      itemName?: string;
      rating: number;
      comment: string;
      order?: RentalOrder | null;
    }): Promise<PlatformActionResult> => {
      const cleanOwnerEmail = input.ownerEmail.trim().toLowerCase();
      if (!cleanOwnerEmail) {
        return { ok: false, error: "Identitas pemilik tidak valid." };
      }
      if (!normalizedCurrentEmail) {
        return { ok: false, error: "Silakan login untuk memberi ulasan." };
      }
      if (!input.order) {
        return {
          ok: false,
          error: "Data pesanan selesai tidak ditemukan untuk diberi ulasan.",
        };
      }
      const existingReviews = state.ownerReviews.map((r) => ({
        orderId: (r as OwnerReview & { orderId?: string }).orderId,
      }));
      const check = canSubmitOrderReview({
        orderStatus: input.order.orderStatus,
        orderId: input.orderId,
        orderRenterId: input.order.userId,
        orderRenterEmail: input.order.renterEmail,
        orderOwnerEmail: cleanOwnerEmail,
        viewerUserId: currentUserId,
        viewerEmail: normalizedCurrentEmail,
        existingReviews,
      });
      if (!check.allowed) {
        return { ok: false, error: check.reason };
      }

      const clampedRating = Math.min(5, Math.max(1, Math.round(input.rating)));
      const nowIso = new Date().toISOString();
      const review: OwnerReview & { orderId?: string } = {
        id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        orderId: input.orderId,
        ownerEmail: cleanOwnerEmail,
        itemId: input.itemId ?? input.order.itemId,
        itemName: input.itemName ?? input.order.name,
        reviewerName: currentUserName,
        reviewerEmail: currentUserEmail,
        rating: clampedRating,
        comment: input.comment.trim(),
        createdAt: nowIso,
      };

      const { error } = await supabase.from("owner_reviews").insert([
        {
          id: review.id,
          order_id: input.orderId,
          item_id: review.itemId ?? null,
          item_name: review.itemName ?? null,
          owner_email: cleanOwnerEmail,
          reviewer_id: currentUserId || null,
          reviewer_email: normalizedCurrentEmail,
          reviewer_name: currentUserName,
          rating: clampedRating,
          comment: review.comment,
          created_at: nowIso,
        },
      ]);

      if (error && error.message?.toLowerCase().includes("duplicate")) {
        return { ok: false, error: "Pesanan ini sudah pernah Anda beri ulasan." };
      }

      updateState((prev) => ({
        ...prev,
        ownerReviews: [review, ...prev.ownerReviews].slice(0, 80),
      }));
      return { ok: true };
    },
    [
      currentUserEmail,
      currentUserId,
      currentUserName,
      normalizedCurrentEmail,
      state.ownerReviews,
      updateState,
    ]
  );

  const setItemDiscount = useCallback(
    async (
      itemId: string,
      discountPercent: number
    ): Promise<PlatformActionResult> => {
      if (role !== "admin") {
        return {
          ok: false,
          error: "Hanya Admin terverifikasi yang dapat mengatur diskon katalog.",
        };
      }
      const clamped = Math.min(80, Math.max(0, Math.round(discountPercent)));
      const matchedListing = state.myListings.find((i) => i.id === itemId);
      const matchedCatalog = catalogItems.find((i) => i.id === itemId);
      const productName =
        matchedListing?.name ?? matchedCatalog?.name ?? "Produk Sewakuy";

      try {
        await supabase
          .from("owner_listings")
          .update({ discount_percent: clamped })
          .eq("id", itemId);

        updateState((prev) => {
          const nextDiscounts = { ...prev.itemDiscounts };
          if (clamped > 0) {
            nextDiscounts[itemId] = clamped;
          } else {
            delete nextDiscounts[itemId];
          }
          return {
            ...prev,
            itemDiscounts: nextDiscounts,
            myListings: prev.myListings.map((item) =>
              item.id === itemId
                ? { ...item, discountPercent: clamped > 0 ? clamped : undefined }
                : item
            ),
          };
        });

        if (clamped > 0) {
          void sendPlatformNotification({
            recipientEmail: "all",
            senderEmail: currentUserEmail,
            senderName: "Promo Sewakuy",
            title: `Promo Diskon ${clamped}%! 🔥`,
            body: `${productName} kini diskon ${clamped}%. Ketuk untuk lihat harga promo & sewa sekarang!`,
            status: `Diskon ${clamped}%`,
            type: "promo_discount",
            screen: "/item/[id]",
            itemId,
            itemName: productName,
            categoryName: "Promo",
          });
        }
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error ? err.message : "Gagal menyimpan diskon.",
        };
      }
    },
    [currentUserEmail, role, state.myListings, updateState]
  );

  const applyItemDiscount = useCallback(
    (item: RentalItem): RentalItem => {
      const listingMatch = state.myListings.find((l) => l.id === item.id);
      const pct =
        state.itemDiscounts[item.id] ??
        listingMatch?.discountPercent ??
        item.discountPercent ??
        0;
      if (pct <= 0) {
        if (item.originalPricePerDay) {
          return {
            ...item,
            pricePerDay: item.originalPricePerDay,
            originalPricePerDay: undefined,
            discountPercent: undefined,
          };
        }
        return item;
      }
      const basePrice = item.originalPricePerDay ?? item.pricePerDay;
      const discountedPrice = Math.max(
        1000,
        Math.round((basePrice * (100 - pct)) / 100)
      );
      return {
        ...item,
        originalPricePerDay: basePrice,
        pricePerDay: discountedPrice,
        discountPercent: pct,
      };
    },
    [state.itemDiscounts, state.myListings]
  );

  const warnUserByEmail = useCallback(
    async (
      email: string,
      name: string,
      reason: string
    ): Promise<PlatformActionResult> => {
      if (role !== "admin") {
        return {
          ok: false,
          error: "Hanya Admin terverifikasi yang dapat mengirim peringatan.",
        };
      }
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail) return { ok: false, error: "Email pengguna tidak valid." };

      const existing = managedUsers.find(
        (acc) => acc.email.trim().toLowerCase() === cleanEmail
      );
      const nextWarningCount = (existing?.warning_count ?? 0) + 1;
      const targetName =
        existing?.name || name.trim() || cleanEmail.split("@")[0] || "Pengguna";

      const { error } = await supabase.from("app_users").upsert(
        {
          auth_id: existing?.id ?? null,
          email: cleanEmail,
          name: targetName,
          role: existing?.role ?? "user",
          is_blocked: existing?.is_blocked ?? false,
          warning_count: nextWarningCount,
          last_warning_reason: reason,
          last_login_at: existing?.last_login_at ?? new Date().toISOString(),
        },
        { onConflict: "email" }
      );

      if (error) {
        return {
          ok: false,
          error: `Gagal menyimpan peringatan ke server: ${error.message}`,
        };
      }

      updateState((prev) => {
        const hasMatch = prev.managedUsers.some(
          (acc) => acc.email.trim().toLowerCase() === cleanEmail
        );
        const nextUsers: UserProfile[] = hasMatch
          ? prev.managedUsers.map((acc) =>
              acc.email.trim().toLowerCase() === cleanEmail
                ? {
                    ...acc,
                    warning_count: acc.warning_count + 1,
                    last_warning_reason: reason,
                  }
                : acc
            )
          : [
              {
                id: existing?.id ?? `usr-${Date.now()}`,
                name: targetName,
                email: cleanEmail,
                role: existing?.role ?? "user",
                is_blocked: existing?.is_blocked ?? false,
                warning_count: nextWarningCount,
                last_warning_reason: reason,
                last_login_at: existing?.last_login_at,
              },
              ...prev.managedUsers,
            ];
        return { ...prev, managedUsers: nextUsers };
      });

      void sendPlatformNotification({
        recipientEmail: cleanEmail,
        senderEmail: currentUserEmail,
        senderName: "Admin Sewakuy",
        title: `Peringatan Admin (${nextWarningCount}x) ⚠️`,
        body: `${reason} Ketuk untuk melihat detail peringatan.`,
        status: "Peringatan",
        type: "admin_warning",
        screen: "/peringatan",
        itemName: "Peringatan Batas Waktu / Akun",
        categoryName: "Admin",
      });
      return { ok: true };
    },
    [currentUserEmail, managedUsers, role, updateState]
  );

  const warnUserAccount = useCallback(
    async (
      accountId: string,
      reason: string
    ): Promise<PlatformActionResult> => {
      if (role !== "admin") {
        return {
          ok: false,
          error: "Hanya Admin terverifikasi yang dapat mengirim peringatan.",
        };
      }
      const target = managedUsers.find((acc) => acc.id === accountId);
      if (!target?.email) {
        return { ok: false, error: "Akun pengguna tidak ditemukan." };
      }

      const nextCount = target.warning_count + 1;
      const { error } = await supabase.from("app_users").upsert(
        {
          auth_id: target.id,
          email: target.email.trim().toLowerCase(),
          name: target.name,
          role: target.role,
          is_blocked: target.is_blocked,
          warning_count: nextCount,
          last_warning_reason: reason,
          last_login_at: target.last_login_at ?? new Date().toISOString(),
        },
        { onConflict: "email" }
      );

      if (error) {
        return {
          ok: false,
          error: `Gagal memperbarui status peringatan: ${error.message}`,
        };
      }

      updateState((prev) => {
        const base = prev.managedUsers.some((a) => a.id === accountId)
          ? prev.managedUsers
          : managedUsers;
        return {
          ...prev,
          managedUsers: base.map((acc) =>
            acc.id === accountId
              ? {
                  ...acc,
                  warning_count: acc.warning_count + 1,
                  last_warning_reason: reason,
                }
              : acc
          ),
        };
      });

      void sendPlatformNotification({
        recipientEmail: target.email,
        senderEmail: currentUserEmail,
        senderName: "Admin Sewakuy",
        title: `Peringatan Admin (${nextCount}x) ⚠️`,
        body: `${reason} Ketuk untuk melihat detail peringatan.`,
        status: "Peringatan",
        type: "admin_warning",
        screen: "/peringatan",
        itemName: "Status Akun Sewakuy",
        categoryName: "Admin",
      });
      return { ok: true };
    },
    [currentUserEmail, managedUsers, role, updateState]
  );

  const toggleBlockUserAccount = useCallback(
    async (accountId: string): Promise<PlatformActionResult> => {
      if (role !== "admin") {
        return {
          ok: false,
          error: "Hanya Admin terverifikasi yang dapat memblokir atau memulihkan akun.",
        };
      }
      const target = managedUsers.find((acc) => acc.id === accountId);
      if (!target?.email) {
        return { ok: false, error: "Akun pengguna tidak ditemukan." };
      }

      const nextBlocked = !target.is_blocked;
      const { error } = await supabase.from("app_users").upsert(
        {
          auth_id: target.id,
          email: target.email.trim().toLowerCase(),
          name: target.name,
          role: target.role,
          is_blocked: nextBlocked,
          warning_count: target.warning_count,
          last_warning_reason: target.last_warning_reason ?? null,
          last_login_at: target.last_login_at ?? new Date().toISOString(),
        },
        { onConflict: "email" }
      );

      if (error) {
        return {
          ok: false,
          error: `Gagal menyimpan status blokir di server: ${error.message}`,
        };
      }

      updateState((prev) => {
        const base = prev.managedUsers.some((a) => a.id === accountId)
          ? prev.managedUsers
          : managedUsers;
        return {
          ...prev,
          managedUsers: base.map((acc) =>
            acc.id === accountId
              ? { ...acc, is_blocked: nextBlocked }
              : acc
          ),
        };
      });

      void sendPlatformNotification({
        recipientEmail: target.email,
        senderEmail: currentUserEmail,
        senderName: "Admin Sewakuy",
        title: nextBlocked
          ? "Akun Anda Diblokir Admin ⛔"
          : "Akun Anda Dipulihkan ✅",
        body: nextBlocked
          ? "Akun Anda diblokir sementara karena pelanggaran aturan Sewakuy. Ketuk untuk melihat detail peringatan."
          : "Akun Anda telah diaktifkan kembali oleh Admin Sewakuy. Ketuk untuk melihat detail.",
        status: nextBlocked ? "Diblokir" : "Dipulihkan",
        type: "admin_warning",
        screen: "/peringatan",
        itemName: "Status Akun Sewakuy",
        categoryName: "Admin",
      });
      return { ok: true };
    },
    [currentUserEmail, managedUsers, role, updateState]
  );

  // Hanya tampilkan barang milik akun yang sedang login (penyewa tidak melihat/mengedit barang pemilik lain)
  const myOwnListings = useMemo<OwnerListing[]>(() => {
    if (!normalizedCurrentEmail) return [];
    return state.myListings.filter(
      (listing) =>
        listing.ownerEmail.trim().toLowerCase() === normalizedCurrentEmail
    );
  }, [state.myListings, normalizedCurrentEmail]);

  const approvedListingRentalItems = useMemo<RentalItem[]>(
    () =>
      state.myListings
        .filter((listing) => listing.status === "approved")
        .map((listing) => {
          const itemReviews = state.ownerReviews.filter(
            (r) =>
              (r.itemId && r.itemId === listing.id) ||
              (!r.itemId &&
                r.ownerEmail.trim().toLowerCase() ===
                  listing.ownerEmail.trim().toLowerCase())
          );
          const avgRating =
            itemReviews.length > 0
              ? Number(
                  (
                    itemReviews.reduce((sum, r) => sum + r.rating, 0) /
                    itemReviews.length
                  ).toFixed(1)
                )
              : 0;
          return applyItemDiscount({
            id: listing.id,
            name: listing.name,
            categoryId: listing.categoryId,
            pricePerDay: listing.pricePerDay,
            discountPercent: listing.discountPercent,
            rating: avgRating,
            area: listing.pickupLocation,
            address: listing.pickupLocation,
            latitude: listing.latitude,
            longitude: listing.longitude,
            imageSeed: listing.id,
            imageUrl: listing.photoUri,
            badge: `Disewakan oleh ${listing.ownerName}`,
          });
        }),
    [state.myListings, state.ownerReviews, applyItemDiscount]
  );

  const value = useMemo<PlatformContextValue>(
    () => ({
      myListings: state.myListings,
      myOwnListings,
      approvedListingRentalItems,
      isRefreshingListings,
      isRefreshingUsers,
      refreshListings,
      refreshManagedUsers,
      refreshVerifications,
      refreshReports,
      currentUserAccount,
      isCurrentUserBlocked,
      verifications: state.verifications,
      chatsByItem: state.chatsByItem,
      orderExtras: state.orderExtras,
      reports: state.reports,
      managedUsers,
      itemDiscounts: state.itemDiscounts,
      ownerReviews: state.ownerReviews,
      addOwnerReview,
      applyItemDiscount,
      setItemDiscount,
      addOwnerListing,
      updateOwnerListing,
      deleteOwnerListing,
      moderateListing,
      submitKtpVerification,
      reviewKtpVerification,
      sendChatMessage,
      fetchChatMessages,
      fetchAllChatThreads,
      saveOrderExtra,
      getOrderExtra,
      attachConditionVideo,
      completeOrderReturn,
      submitReport,
      updateReportStatus,
      warnUserAccount,
      warnUserByEmail,
      toggleBlockUserAccount,
    }),
    [
      state,
      myOwnListings,
      approvedListingRentalItems,
      isRefreshingListings,
      isRefreshingUsers,
      refreshListings,
      refreshManagedUsers,
      refreshVerifications,
      refreshReports,
      currentUserAccount,
      isCurrentUserBlocked,
      managedUsers,
      addOwnerReview,
      applyItemDiscount,
      setItemDiscount,
      addOwnerListing,
      updateOwnerListing,
      deleteOwnerListing,
      moderateListing,
      submitKtpVerification,
      reviewKtpVerification,
      sendChatMessage,
      fetchChatMessages,
      fetchAllChatThreads,
      saveOrderExtra,
      getOrderExtra,
      attachConditionVideo,
      completeOrderReturn,
      submitReport,
      updateReportStatus,
      warnUserAccount,
      warnUserByEmail,
      toggleBlockUserAccount,
    ]
  );

  return (
    <PlatformContext.Provider value={value}>
      {children}
    </PlatformContext.Provider>
  );
}

export function usePlatform(): PlatformContextValue {
  const ctx = useContext(PlatformContext);
  if (!ctx) {
    throw new Error("usePlatform harus digunakan di dalam PlatformProvider.");
  }
  return ctx;
}
