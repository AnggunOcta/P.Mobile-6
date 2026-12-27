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
import { loadPersistentJson, savePersistentJson } from "../lib/storage";
import { supabase } from "../lib/supabase";
import { useAuth } from "./AuthContext";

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
};

export type KtpVerification = {
  id: string;
  orderId?: string;
  userName: string;
  userEmail: string;
  itemName: string;
  selfieKtpUri: string;
  status: "pending" | "verified" | "rejected";
  adminNote?: string;
  submittedAt: string;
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

const STORAGE_KEY = "sewakuy_platform_state_v2";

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
  const resolvedRole: UserProfile["role"] =
    row.role === "admin" ||
    cleanEmail.startsWith("admin@") ||
    cleanEmail.includes(".admin@")
      ? "admin"
      : "user";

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

  const upsertEntry = (acc: UserProfile, preferIncomingModeration: boolean) => {
    const key = acc.email.trim().toLowerCase();
    if (!key || key === "pengguna@sewakuy.id") return;
    const existing = byEmail.get(key);
    if (!existing) {
      byEmail.set(key, { ...acc, email: key });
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
      role: acc.role === "admin" || existing.role === "admin" ? "admin" : "user",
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

  INITIAL_USERS.forEach((u) => upsertEntry(u, false));
  derivedUsers.forEach((u) => upsertEntry(u, false));
  localUsers.forEach((u) => upsertEntry(u, true));
  cloudUsers.forEach((u) => upsertEntry(u, true));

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
    itemId?: string;
    itemName?: string;
    rating: number;
    comment: string;
  }) => void;
  applyItemDiscount: (item: RentalItem) => RentalItem;
  setItemDiscount: (itemId: string, discountPercent: number) => void;
  addOwnerListing: (input: AddOwnerListingInput) => Promise<AddListingResult>;
  updateOwnerListing: (id: string, updates: UpdateOwnerListingInput) => boolean;
  deleteOwnerListing: (id: string) => boolean;
  moderateListing: (id: string, status: ModerationStatus, note?: string) => void;
  submitKtpVerification: (input: SubmitKtpInput) => string;
  reviewKtpVerification: (
    id: string,
    status: "verified" | "rejected",
    note?: string
  ) => void;
  sendChatMessage: (input: SendChatInput) => Promise<void>;
  fetchChatMessages: (itemId: string) => Promise<void>;
  fetchAllChatThreads: () => Promise<void>;
  saveOrderExtra: (extra: OrderExtra) => void;
  getOrderExtra: (orderId: string, itemName?: string) => OrderExtra | undefined;
  attachConditionVideo: (
    orderKey: string,
    phase: "before" | "after",
    videoUri: string
  ) => void;
  completeOrderReturn: (orderKey: string) => boolean;
  submitReport: (input: SubmitReportInput) => void;
  updateReportStatus: (
    reportId: string,
    status: "reviewed" | "resolved",
    adminAction?: string
  ) => void;
  warnUserAccount: (accountId: string, reason: string) => void;
  warnUserByEmail: (email: string, name: string, reason: string) => void;
  toggleBlockUserAccount: (accountId: string) => void;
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

  const refreshManagedUsers = useCallback(async () => {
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
                role: cleanEmail.startsWith("admin@") ? "admin" : "user",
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
              role: cleanEmail.startsWith("admin@") ? "admin" : "user",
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
        void savePersistentJson(STORAGE_KEY, next);
        return next;
      });
    } catch (error) {
      console.warn("Gagal sinkronisasi daftar akun dari Supabase:", error);
    } finally {
      setIsRefreshingUsers(false);
    }
  }, []);

  const refreshListings = useCallback(async () => {
    setIsRefreshingListings(true);
    try {
      const { data, error } = await supabase
        .from("owner_listings")
        .select("*")
        .order("created_at", { ascending: false });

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
          prev.myListings.forEach((item) => {
            if (!mergedMap.has(item.id) && item.id.startsWith("own-")) {
              mergedMap.set(item.id, item);
            }
          });
          const merged = [...mergedMap.values()];
          const next = { ...prev, myListings: merged };
          void savePersistentJson(STORAGE_KEY, next);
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

  useEffect(() => {
    let active = true;
    loadPersistentJson<PersistedPlatformState | null>(STORAGE_KEY, null)
      .then((stored) => {
        if (!active || !stored) return;
        setState({
          myListings:
            Array.isArray(stored.myListings) && stored.myListings.length > 0
              ? stored.myListings.map((item) => ({
                  ...item,
                  availability: item.availability ?? "Aktif",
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
        if (active) {
          void refreshListings();
          void refreshManagedUsers();
        }
      });
    return () => {
      active = false;
    };
  }, [refreshListings, refreshManagedUsers]);

  // Refresh otomatis dari Supabase setiap kali akun yang login berganti
  useEffect(() => {
    void Promise.resolve().then(() => {
      void refreshListings();
      void refreshManagedUsers();
    });
  }, [user?.id, refreshListings, refreshManagedUsers]);

  const updateState = useCallback(
    (updater: (prev: PersistedPlatformState) => PersistedPlatformState) => {
      setState((prev) => {
        const next = updater(prev);
        void savePersistentJson(STORAGE_KEY, next);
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

  // Catat & sinkronkan setiap akun yang login ke penyimpanan lokal + Supabase app_users
  useEffect(() => {
    if (!currentUserId || !normalizedCurrentEmail) return;
    let active = true;
    const nowIso = new Date().toISOString();

    void Promise.resolve().then(async () => {
      if (!active) return;

      // 1. Langsung simpan ke state lokal agar tidak hilang saat ganti akun di HP yang sama
      setState((prev) => {
        const existing = prev.managedUsers.find(
          (u) => u.email.trim().toLowerCase() === normalizedCurrentEmail
        );
        const updatedProfile: UserProfile = {
          id: currentUserId,
          name: currentUserName,
          email: normalizedCurrentEmail,
          role,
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
                role,
                last_login_at: nowIso,
              }
            : u
        );
        const next: PersistedPlatformState = {
          ...prev,
          managedUsers: merged,
        };
        void savePersistentJson(STORAGE_KEY, next);
        return next;
      });

      // 2. Sinkronkan ke Supabase tabel public.app_users agar muncul di Admin semua HP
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
              role,
              last_login_at: nowIso,
            })
            .eq("email", normalizedCurrentEmail)
            .select()
            .single();

          if (active && updatedRow) {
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
              void savePersistentJson(STORAGE_KEY, next);
              return next;
            });
          }
        } else if (!selectErr) {
          await supabase.from("app_users").upsert(
            {
              auth_id: currentUserId,
              email: normalizedCurrentEmail,
              name: currentUserName,
              role,
              is_blocked: false,
              warning_count: 0,
              last_login_at: nowIso,
            },
            { onConflict: "email" }
          );
        }

        if (active) {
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
          role: cleanEmail.startsWith("admin@") ? "admin" : "user",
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
      const tempId = `own-${Date.now()}`;
      const cloudPhotoUrl = await uploadMediaToCloud(
        input.photoUri,
        "listings",
        { base64: input.photoBase64 }
      );

      const listing: OwnerListing = {
        id: tempId,
        ownerEmail: currentUserEmail,
        ownerName: currentUserName,
        name: input.name.trim(),
        categoryId: input.categoryId,
        pricePerDay: input.pricePerDay,
        pickupLocation: input.pickupLocation.trim(),
        latitude: input.latitude,
        longitude: input.longitude,
        photoUri: cloudPhotoUrl,
        status: "approved",
        availability: input.availability ?? "Aktif",
        createdAt: new Date().toISOString(),
      };

      try {
        const { data, error } = await supabase
          .from("owner_listings")
          .insert([
            {
              owner_email: currentUserEmail,
              owner_name: currentUserName,
              name: listing.name,
              category_id: listing.categoryId,
              price_per_day: listing.pricePerDay,
              pickup_location: listing.pickupLocation,
              latitude: listing.latitude ?? null,
              longitude: listing.longitude ?? null,
              photo_url: cloudPhotoUrl,
              status: listing.status,
              availability: listing.availability,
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
            title: "Barang Baru Diunggah Pemilik",
            body: `${currentUserName} mengunggah "${saved.name}". Ketuk untuk moderasi atau atur promo diskon.`,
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

        updateState((prev) => ({
          ...prev,
          myListings: [listing, ...prev.myListings],
        }));
        return {
          ok: true,
          syncedToCloud: false,
          error: error?.message ?? "Gagal menyimpan ke tabel owner_listings.",
        };
      } catch (err: unknown) {
        updateState((prev) => ({
          ...prev,
          myListings: [listing, ...prev.myListings],
        }));
        return {
          ok: true,
          syncedToCloud: false,
          error:
            err instanceof Error
              ? err.message
              : "Kesalahan jaringan saat menyimpan ke Supabase.",
        };
      }
    },
    [currentUserEmail, currentUserName, updateState]
  );

  const updateOwnerListing = useCallback(
    (id: string, updates: UpdateOwnerListingInput): boolean => {
      if (!normalizedCurrentEmail || isCurrentUserBlocked) {
        return false;
      }

      const target = state.myListings.find((item) => item.id === id);
      if (
        !target ||
        target.ownerEmail.trim().toLowerCase() !== normalizedCurrentEmail
      ) {
        return false;
      }

      updateState((prev) => ({
        ...prev,
        myListings: prev.myListings.map((item) =>
          item.id === id &&
          item.ownerEmail.trim().toLowerCase() === normalizedCurrentEmail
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
                photoUri: updates.photoUri ?? item.photoUri,
                availability: updates.availability ?? item.availability,
              }
            : item
        ),
      }));

      void (async () => {
        try {
          const payload: Record<string, unknown> = {};
          if (updates.name !== undefined) payload.name = updates.name.trim();
          if (updates.categoryId !== undefined)
            payload.category_id = updates.categoryId;
          if (updates.pricePerDay !== undefined)
            payload.price_per_day = updates.pricePerDay;
          if (updates.pickupLocation !== undefined)
            payload.pickup_location = updates.pickupLocation.trim();
          if (updates.latitude !== undefined) payload.latitude = updates.latitude;
          if (updates.longitude !== undefined)
            payload.longitude = updates.longitude;
          if (updates.availability !== undefined)
            payload.availability = updates.availability;
          if (updates.photoUri !== undefined) {
            payload.photo_url = await uploadMediaToCloud(
              updates.photoUri,
              "listings",
              { base64: updates.photoBase64 }
            );
          }
          if (Object.keys(payload).length > 0) {
            await supabase
              .from("owner_listings")
              .update(payload)
              .eq("id", id)
              .eq("owner_email", target.ownerEmail);
          }
        } catch (err) {
          console.warn("Update owner_listings ke Supabase gagal:", err);
        }
      })();

      return true;
    },
    [isCurrentUserBlocked, normalizedCurrentEmail, state.myListings, updateState]
  );

  const deleteOwnerListing = useCallback(
    (id: string): boolean => {
      const target = state.myListings.find((item) => item.id === id);
      if (!target) return false;

      const isOwner =
        Boolean(normalizedCurrentEmail) &&
        target.ownerEmail.trim().toLowerCase() === normalizedCurrentEmail;
      const isPlatformAdmin = role === "admin";

      if (!isPlatformAdmin && (!isOwner || isCurrentUserBlocked)) {
        return false;
      }

      updateState((prev) => ({
        ...prev,
        myListings: prev.myListings.filter((item) => item.id !== id),
      }));

      const deleteQuery = supabase
        .from("owner_listings")
        .delete()
        .eq("id", id);

      void (isPlatformAdmin
        ? deleteQuery
        : deleteQuery.eq("owner_email", target.ownerEmail)
      ).then(() => undefined, () => undefined);

      return true;
    },
    [
      isCurrentUserBlocked,
      normalizedCurrentEmail,
      role,
      state.myListings,
      updateState,
    ]
  );

  const moderateListing = useCallback(
    (id: string, status: ModerationStatus, note?: string) => {
      const target = state.myListings.find((item) => item.id === id);
      updateState((prev) => ({
        ...prev,
        myListings: prev.myListings.map((item) =>
          item.id === id ? { ...item, status, moderationNote: note } : item
        ),
      }));
      void supabase
        .from("owner_listings")
        .update({ status, moderation_note: note ?? null })
        .eq("id", id)
        .then(() => undefined, () => undefined);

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
    },
    [currentUserEmail, state.myListings, updateState]
  );

  const submitKtpVerification = useCallback(
    (input: SubmitKtpInput): string => {
      const id = `ver-${Date.now()}`;
      const record: KtpVerification = {
        id,
        orderId: input.orderId,
        userName: currentUserName,
        userEmail: currentUserEmail,
        itemName: input.itemName,
        selfieKtpUri: input.selfieKtpUri,
        status: "pending",
        submittedAt: new Date().toISOString(),
      };
      updateState((prev) => ({
        ...prev,
        verifications: [record, ...prev.verifications].slice(0, 20),
      }));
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
    [currentUserEmail, currentUserName, updateState]
  );

  const reviewKtpVerification = useCallback(
    (id: string, status: "verified" | "rejected", note?: string) => {
      const target = state.verifications.find((v) => v.id === id);
      updateState((prev) => ({
        ...prev,
        verifications: prev.verifications.map((v) =>
          v.id === id ? { ...v, status, adminNote: note } : v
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
            note ??
            (status === "verified"
              ? `Identitas Anda untuk sewa "${target.itemName}" telah diverifikasi Admin.`
              : `Pengajuan KTP Anda untuk "${target.itemName}" ditolak. Silakan cek detailnya.`),
          status: status === "verified" ? "Terverifikasi" : "Ditolak",
          type: "ktp_update",
          screen: "/(tabs)/sewa-saya",
          itemName: target.itemName,
          categoryName: "Verifikasi KTP",
        });
      }
    },
    [currentUserEmail, state.verifications, updateState]
  );

  const fetchChatMessages = useCallback(async (itemId: string) => {
    try {
      const { data, error } = await supabase
        .from("chat_messages")
        .select("*")
        .eq("item_id", itemId)
        .order("created_at", { ascending: true });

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
          void savePersistentJson(STORAGE_KEY, next);
          return next;
        });
      }
    } catch (err) {
      console.warn("Gagal mengambil pesan chat dari Supabase:", err);
    }
  }, []);

  const fetchAllChatThreads = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from("chat_messages")
        .select("*")
        .order("created_at", { ascending: true })
        .limit(300);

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
          void savePersistentJson(STORAGE_KEY, next);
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
    (orderId: string, itemName?: string): OrderExtra | undefined => {
      if (state.orderExtras[orderId]) return state.orderExtras[orderId];
      if (!itemName) return undefined;
      return Object.values(state.orderExtras).find(
        (extra) => extra.itemName === itemName
      );
    },
    [state.orderExtras]
  );

  const attachConditionVideo = useCallback(
    (orderKey: string, phase: "before" | "after", videoUri: string) => {
      const nowIso = new Date().toISOString();
      updateState((prev) => {
        const current = prev.orderExtras[orderKey];
        if (!current) return prev;
        return {
          ...prev,
          orderExtras: {
            ...prev.orderExtras,
            [orderKey]:
              phase === "before"
                ? { ...current, beforeVideoUri: videoUri, beforeVideoAt: nowIso }
                : { ...current, afterVideoUri: videoUri, afterVideoAt: nowIso },
          },
        };
      });
    },
    [updateState]
  );

  const completeOrderReturn = useCallback(
    (orderKey: string): boolean => {
      const current = state.orderExtras[orderKey];
      if (!current?.afterVideoUri) return false;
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
      const report: UserReport = {
        id: `rep-${Date.now()}`,
        targetType: input.targetType,
        targetId: input.targetId,
        targetName: input.targetName,
        reason: input.reason,
        description: input.description.trim(),
        reporterEmail: currentUserEmail,
        status: "open",
        createdAt: new Date().toISOString(),
      };
      updateState((prev) => ({
        ...prev,
        reports: [report, ...prev.reports].slice(0, 30),
      }));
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
    [currentUserEmail, currentUserName, updateState]
  );

  const updateReportStatus = useCallback(
    (reportId: string, status: "reviewed" | "resolved", adminAction?: string) => {
      const target = state.reports.find((r) => r.id === reportId);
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
    },
    [currentUserEmail, state.reports, updateState]
  );

  const addOwnerReview = useCallback(
    (input: {
      ownerEmail: string;
      itemId?: string;
      itemName?: string;
      rating: number;
      comment: string;
    }) => {
      const cleanOwnerEmail = input.ownerEmail.trim().toLowerCase();
      if (!cleanOwnerEmail) return;
      const clampedRating = Math.min(5, Math.max(1, Math.round(input.rating)));
      const review: OwnerReview = {
        id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ownerEmail: cleanOwnerEmail,
        itemId: input.itemId,
        itemName: input.itemName,
        reviewerName: currentUserName,
        reviewerEmail: currentUserEmail,
        rating: clampedRating,
        comment: input.comment.trim(),
        createdAt: new Date().toISOString(),
      };
      updateState((prev) => ({
        ...prev,
        ownerReviews: [review, ...prev.ownerReviews].slice(0, 60),
      }));
    },
    [currentUserEmail, currentUserName, updateState]
  );

  const setItemDiscount = useCallback(
    (itemId: string, discountPercent: number) => {
      const clamped = Math.min(80, Math.max(0, Math.round(discountPercent)));
      const matchedListing = state.myListings.find((i) => i.id === itemId);
      const matchedCatalog = catalogItems.find((i) => i.id === itemId);
      const productName =
        matchedListing?.name ?? matchedCatalog?.name ?? "Produk Sewakuy";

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

      void supabase
        .from("owner_listings")
        .update({ discount_percent: clamped })
        .eq("id", itemId)
        .then(() => undefined, () => undefined);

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
    },
    [currentUserEmail, state.myListings, updateState]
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
    (email: string, name: string, reason: string) => {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail) return;

      const existing = managedUsers.find(
        (acc) => acc.email.trim().toLowerCase() === cleanEmail
      );
      const nextWarningCount = (existing?.warning_count ?? 0) + 1;
      const targetName =
        existing?.name || name.trim() || cleanEmail.split("@")[0] || "Pengguna";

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

      void supabase
        .from("app_users")
        .upsert(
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
        )
        .then(() => undefined, () => undefined);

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
    },
    [currentUserEmail, managedUsers, updateState]
  );

  const warnUserAccount = useCallback(
    (accountId: string, reason: string) => {
      const target = managedUsers.find((acc) => acc.id === accountId);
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

      if (target?.email) {
        const nextCount = target.warning_count + 1;
        void supabase
          .from("app_users")
          .upsert(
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
          )
          .then(() => undefined, () => undefined);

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
      }
    },
    [currentUserEmail, managedUsers, updateState]
  );

  const toggleBlockUserAccount = useCallback(
    (accountId: string) => {
      const target = managedUsers.find((acc) => acc.id === accountId);
      updateState((prev) => {
        const base = prev.managedUsers.some((a) => a.id === accountId)
          ? prev.managedUsers
          : managedUsers;
        return {
          ...prev,
          managedUsers: base.map((acc) =>
            acc.id === accountId
              ? { ...acc, is_blocked: !acc.is_blocked }
              : acc
          ),
        };
      });

      if (target?.email) {
        const nextBlocked = !target.is_blocked;
        void supabase
          .from("app_users")
          .upsert(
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
          )
          .then(() => undefined, () => undefined);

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
      }
    },
    [currentUserEmail, managedUsers, updateState]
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
        .map((listing) =>
          applyItemDiscount({
            id: listing.id,
            name: listing.name,
            categoryId: listing.categoryId,
            pricePerDay: listing.pricePerDay,
            discountPercent: listing.discountPercent,
            rating: 5.0,
            area: listing.pickupLocation,
            address: listing.pickupLocation,
            latitude: listing.latitude,
            longitude: listing.longitude,
            imageSeed: listing.id,
            imageUrl: listing.photoUri,
            badge: `Disewakan oleh ${listing.ownerName}`,
          })
        ),
    [state.myListings, applyItemDiscount]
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
