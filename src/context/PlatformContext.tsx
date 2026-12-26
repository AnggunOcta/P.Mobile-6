import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { CategoryId, RentalItem, UserProfile } from "../constants/types";
import { uploadMediaToCloud } from "../lib/mediaUpload";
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

type PersistedPlatformState = {
  myListings: OwnerListing[];
  verifications: KtpVerification[];
  chatsByItem: Record<string, ChatMessage[]>;
  orderExtras: Record<string, OrderExtra>;
  reports: UserReport[];
  managedUsers: UserProfile[];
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

const DEFAULT_STATE: PersistedPlatformState = {
  myListings: INITIAL_LISTINGS,
  verifications: INITIAL_VERIFICATIONS,
  chatsByItem: {},
  orderExtras: {},
  reports: INITIAL_REPORTS,
  managedUsers: INITIAL_USERS,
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
    moderationNote: row.moderation_note ?? undefined,
    createdAt: row.created_at || new Date().toISOString(),
  };
}

type UpdateOwnerListingInput = Partial<AddOwnerListingInput>;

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

type PlatformContextValue = {
  myListings: OwnerListing[];
  myOwnListings: OwnerListing[];
  approvedListingRentalItems: RentalItem[];
  isRefreshingListings: boolean;
  refreshListings: () => Promise<void>;
  currentUserAccount?: ManagedUserAccount;
  isCurrentUserBlocked: boolean;
  verifications: KtpVerification[];
  chatsByItem: Record<string, ChatMessage[]>;
  orderExtras: Record<string, OrderExtra>;
  reports: UserReport[];
  managedUsers: ManagedUserAccount[];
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
          orderExtras: stored.orderExtras ?? {},
          reports: Array.isArray(stored.reports)
            ? stored.reports
            : INITIAL_REPORTS,
          managedUsers:
            Array.isArray(stored.managedUsers) && stored.managedUsers.length > 0
              ? stored.managedUsers
              : INITIAL_USERS,
        });
      })
      .finally(() => {
        if (active) {
          void refreshListings();
        }
      });
    return () => {
      active = false;
    };
  }, [refreshListings]);

  // Refresh otomatis dari Supabase setiap kali akun yang login berganti
  useEffect(() => {
    void Promise.resolve().then(() => refreshListings());
  }, [user?.id, refreshListings]);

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

  const currentUserName =
    user?.user_metadata?.full_name || user?.email?.split("@")[0] || "Pengguna";
  const currentUserEmail = user?.email || "pengguna@sewakuy.id";
  const normalizedCurrentEmail = user?.email?.trim().toLowerCase() ?? "";

  const managedUsers = useMemo<UserProfile[]>(() => {
    if (!user?.email) return state.managedUsers;
    if (state.managedUsers.some((u) => u.email === user.email)) {
      return state.managedUsers;
    }
    return [
      {
        id: user.id,
        name: currentUserName,
        email: user.email,
        role,
        warning_count: 0,
        is_blocked: false,
      },
      ...state.managedUsers,
    ];
  }, [state.managedUsers, user, currentUserName, role]);

  const currentUserAccount = useMemo(
    () =>
      managedUsers.find(
        (acc) => acc.email.trim().toLowerCase() === normalizedCurrentEmail
      ),
    [managedUsers, normalizedCurrentEmail]
  );

  const isCurrentUserBlocked = Boolean(currentUserAccount?.is_blocked);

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
    },
    [updateState]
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
      return id;
    },
    [currentUserEmail, currentUserName, updateState]
  );

  const reviewKtpVerification = useCallback(
    (id: string, status: "verified" | "rejected", note?: string) => {
      updateState((prev) => ({
        ...prev,
        verifications: prev.verifications.map((v) =>
          v.id === id ? { ...v, status, adminNote: note } : v
        ),
      }));
    },
    [updateState]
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
    },
    [currentUserEmail, updateState]
  );

  const updateReportStatus = useCallback(
    (reportId: string, status: "reviewed" | "resolved", adminAction?: string) => {
      updateState((prev) => ({
        ...prev,
        reports: prev.reports.map((r) =>
          r.id === reportId ? { ...r, status, adminAction } : r
        ),
      }));
    },
    [updateState]
  );

  const warnUserAccount = useCallback(
    (accountId: string, reason: string) => {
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
    },
    [managedUsers, updateState]
  );

  const toggleBlockUserAccount = useCallback(
    (accountId: string) => {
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
    },
    [managedUsers, updateState]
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
        .map((listing) => ({
          id: listing.id,
          name: listing.name,
          categoryId: listing.categoryId,
          pricePerDay: listing.pricePerDay,
          rating: 5.0,
          area: listing.pickupLocation,
          address: listing.pickupLocation,
          latitude: listing.latitude,
          longitude: listing.longitude,
          imageSeed: listing.id,
          imageUrl: listing.photoUri,
          badge: `Disewakan oleh ${listing.ownerName}`,
        })),
    [state.myListings]
  );

  const value = useMemo<PlatformContextValue>(
    () => ({
      myListings: state.myListings,
      myOwnListings,
      approvedListingRentalItems,
      isRefreshingListings,
      refreshListings,
      currentUserAccount,
      isCurrentUserBlocked,
      verifications: state.verifications,
      chatsByItem: state.chatsByItem,
      orderExtras: state.orderExtras,
      reports: state.reports,
      managedUsers,
      addOwnerListing,
      updateOwnerListing,
      deleteOwnerListing,
      moderateListing,
      submitKtpVerification,
      reviewKtpVerification,
      sendChatMessage,
      fetchChatMessages,
      saveOrderExtra,
      getOrderExtra,
      attachConditionVideo,
      completeOrderReturn,
      submitReport,
      updateReportStatus,
      warnUserAccount,
      toggleBlockUserAccount,
    }),
    [
      state,
      myOwnListings,
      approvedListingRentalItems,
      isRefreshingListings,
      refreshListings,
      currentUserAccount,
      isCurrentUserBlocked,
      managedUsers,
      addOwnerListing,
      updateOwnerListing,
      deleteOwnerListing,
      moderateListing,
      submitKtpVerification,
      reviewKtpVerification,
      sendChatMessage,
      fetchChatMessages,
      saveOrderExtra,
      getOrderExtra,
      attachConditionVideo,
      completeOrderReturn,
      submitReport,
      updateReportStatus,
      warnUserAccount,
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
