import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState } from "react-native";
import type {
  DisputeStatus,
  OrderStatus,
  PaymentStatus,
  RentalItem,
} from "../constants/types";
import {
  calculateDiscountedDailyPrice,
  calculateRentalTotal,
  canTransitionOrderStatus,
  computeOrderDueAtIso,
  generateOfficialReceiptNumber,
  generatePaymentReferenceCode,
  generateUniqueId,
  intervalsOverlap,
  isDemoEntityId,
  isHoldingUnitStatus,
  PAYMENT_WINDOW_SECONDS,
  validateScheduleWindow,
} from "../lib/rentalDomain";
import { loadPersistentJson, savePersistentJson } from "../lib/storage";
import { supabase } from "../lib/supabase";
import { useAuth } from "./AuthContext";

export type RentalOrder = {
  id: string;
  userId?: string;
  ownerId?: string;
  ownerEmail?: string;
  ownerName?: string;
  renterName?: string;
  renterEmail?: string;
  itemId: string;
  name: string;
  imageSeed: string;
  imageUrl?: string;
  categoryName: string;
  pricePerDay: number;
  agreedOriginalPrice?: number;
  agreedDiscountPercent?: number;
  durationDays: number;
  totalPrice: number;
  receiptNumber: string;
  idempotencyKey?: string;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentReference?: string;
  paymentMethod?: string;
  paymentExpiresAt?: string;
  paidAt?: string;
  scheduledStartAt: string;
  scheduledEndAt: string;
  ownerHandoverAt?: string;
  renterReceivedAt?: string;
  actualHandoverAt?: string;
  dueAt?: string;
  returnRequestedAt?: string;
  physicalReceivedAt?: string;
  inspectedAt?: string;
  beforeVideoUrl?: string;
  beforeVideoAt?: string;
  afterVideoUrl?: string;
  afterVideoAt?: string;
  disputeStatus: DisputeStatus;
  disputeReason?: string;
  refundStatus: "none" | "needed" | "completed";
  rejectionReason?: string;
  cancellationReason?: string;
  agreedTerms: boolean;
  isDemo: boolean;
  confirmedAt: string;
};

type SupabaseRentalRow = {
  id: string;
  user_id?: string | null;
  owner_id?: string | null;
  owner_email?: string | null;
  owner_name?: string | null;
  renter_name?: string | null;
  renter_email?: string | null;
  item_id?: string | null;
  name?: string | null;
  image_seed?: string | null;
  image_url?: string | null;
  category_name?: string | null;
  price_per_day?: number | null;
  agreed_original_price?: number | null;
  agreed_discount_percent?: number | null;
  duration_days?: number | null;
  total_price?: number | null;
  receipt_number?: string | null;
  idempotency_key?: string | null;
  order_status?: string | null;
  payment_status?: string | null;
  payment_reference?: string | null;
  payment_method?: string | null;
  payment_expires_at?: string | null;
  paid_at?: string | null;
  scheduled_start_at?: string | null;
  scheduled_end_at?: string | null;
  owner_handover_at?: string | null;
  renter_received_at?: string | null;
  actual_handover_at?: string | null;
  due_at?: string | null;
  return_requested_at?: string | null;
  physical_received_at?: string | null;
  inspected_at?: string | null;
  before_video_url?: string | null;
  before_video_at?: string | null;
  after_video_url?: string | null;
  after_video_at?: string | null;
  dispute_status?: string | null;
  dispute_reason?: string | null;
  refund_status?: string | null;
  rejection_reason?: string | null;
  cancellation_reason?: string | null;
  agreed_terms?: boolean | null;
  is_demo?: boolean | null;
  created_at?: string | null;
};

const VALID_ORDER_STATUSES = new Set<OrderStatus>([
  "pending_verification",
  "ktp_rejected",
  "pending_owner",
  "awaiting_payment",
  "ready_for_pickup",
  "active",
  "return_requested",
  "disputed",
  "completed",
  "rejected",
  "cancelled",
  "expired",
]);

const VALID_PAYMENT_STATUSES = new Set<PaymentStatus>([
  "unpaid",
  "pending_confirmation",
  "paid",
  "failed",
  "expired",
  "refund_pending",
  "refunded",
]);

function mapSupabaseRentalRow(row: SupabaseRentalRow): RentalOrder {
  const createdAt = row.created_at || new Date().toISOString();
  const durationDays = Math.max(1, Math.round(Number(row.duration_days) || 1));
  const scheduledStartAt = row.scheduled_start_at || createdAt;
  const scheduledEndAt =
    row.scheduled_end_at ||
    computeOrderDueAtIso({ scheduledStartAt, durationDays }) ||
    createdAt;

  const orderStatus: OrderStatus = VALID_ORDER_STATUSES.has(
    row.order_status as OrderStatus
  )
    ? (row.order_status as OrderStatus)
    : "pending_verification";

  const paymentStatus: PaymentStatus = VALID_PAYMENT_STATUSES.has(
    row.payment_status as PaymentStatus
  )
    ? (row.payment_status as PaymentStatus)
    : "unpaid";

  const disputeStatus: DisputeStatus =
    row.dispute_status === "open" ||
    row.dispute_status === "reviewed" ||
    row.dispute_status === "resolved"
      ? row.dispute_status
      : "none";

  const refundStatus: "none" | "needed" | "completed" =
    row.refund_status === "needed" || row.refund_status === "completed"
      ? row.refund_status
      : "none";

  return {
    id: String(row.id),
    userId: row.user_id ?? undefined,
    ownerId: row.owner_id ?? undefined,
    ownerEmail: row.owner_email ?? undefined,
    ownerName: row.owner_name ?? undefined,
    renterName: row.renter_name ?? undefined,
    renterEmail: row.renter_email ?? undefined,
    itemId: row.item_id || "",
    name: row.name || "Barang Sewa",
    imageSeed: row.image_seed || "item",
    imageUrl: row.image_url || undefined,
    categoryName: row.category_name || "Umum",
    pricePerDay: Number(row.price_per_day) || 0,
    agreedOriginalPrice:
      typeof row.agreed_original_price === "number"
        ? Number(row.agreed_original_price)
        : undefined,
    agreedDiscountPercent:
      typeof row.agreed_discount_percent === "number"
        ? Number(row.agreed_discount_percent)
        : 0,
    durationDays,
    totalPrice: Number(row.total_price) || 0,
    receiptNumber: row.receipt_number || "",
    idempotencyKey: row.idempotency_key ?? undefined,
    orderStatus,
    paymentStatus,
    paymentReference: row.payment_reference ?? undefined,
    paymentMethod: row.payment_method ?? undefined,
    paymentExpiresAt: row.payment_expires_at ?? undefined,
    paidAt: row.paid_at ?? undefined,
    scheduledStartAt,
    scheduledEndAt,
    ownerHandoverAt: row.owner_handover_at ?? undefined,
    renterReceivedAt: row.renter_received_at ?? undefined,
    actualHandoverAt: row.actual_handover_at ?? undefined,
    dueAt:
      row.due_at ||
      computeOrderDueAtIso({
        actualHandoverAt: row.actual_handover_at,
        scheduledStartAt,
        durationDays,
      }) ||
      undefined,
    returnRequestedAt: row.return_requested_at ?? undefined,
    physicalReceivedAt: row.physical_received_at ?? undefined,
    inspectedAt: row.inspected_at ?? undefined,
    beforeVideoUrl: row.before_video_url ?? undefined,
    beforeVideoAt: row.before_video_at ?? undefined,
    afterVideoUrl: row.after_video_url ?? undefined,
    afterVideoAt: row.after_video_at ?? undefined,
    disputeStatus,
    disputeReason: row.dispute_reason ?? undefined,
    refundStatus,
    rejectionReason: row.rejection_reason ?? undefined,
    cancellationReason: row.cancellation_reason ?? undefined,
    agreedTerms: Boolean(row.agreed_terms),
    isDemo: Boolean(row.is_demo) || isDemoEntityId(row.item_id),
    confirmedAt: createdAt,
  };
}

export type SubmitRentalRequestInput = {
  item: RentalItem;
  categoryName: string;
  durationDays: number;
  scheduledStartAt: string;
  agreedTerms: boolean;
  idempotencyKey: string;
  ownerId?: string;
  ownerEmail?: string;
  ownerName?: string;
  discountPercent?: number;
  isDemo?: boolean;
};

export type SubmitRentalRequestResult =
  | { ok: true; order: RentalOrder; isDuplicate: boolean }
  | { ok: false; error: string };

export type OrderMutationResult =
  | { ok: true; order?: RentalOrder }
  | { ok: false; error: string };

type RentalContextValue = {
  orders: RentalOrder[];
  ownerOrders: RentalOrder[];
  allOrders: RentalOrder[];
  isLoading: boolean;
  submitRentalRequest: (
    input: SubmitRentalRequestInput
  ) => Promise<SubmitRentalRequestResult>;
  addOrder: (order: {
    itemId: string;
    name: string;
    imageSeed: string;
    imageUrl?: string;
    categoryName: string;
    pricePerDay: number;
    durationDays: number;
    totalPrice: number;
    scheduledStartAt?: string;
    agreedTerms?: boolean;
    idempotencyKey?: string;
    ownerId?: string;
    ownerEmail?: string;
    ownerName?: string;
  }) => Promise<string | null>;
  applyKtpDecisionOnOrder: (
    orderId: string,
    status: "verified" | "rejected",
    note?: string
  ) => Promise<OrderMutationResult>;
  resubmitKtpOnOrder: (orderId: string) => Promise<OrderMutationResult>;
  ownerAcceptOrder: (orderId: string) => Promise<OrderMutationResult>;
  ownerRejectOrder: (
    orderId: string,
    reason: string
  ) => Promise<OrderMutationResult>;
  verifyOrderPayment: (
    orderId: string,
    paymentReference: string,
    options?: { simulateOutcome?: "paid" | "pending" | "expired" }
  ) => Promise<
    | { ok: true; paymentStatus: PaymentStatus; order: RentalOrder; alreadyPaid?: boolean }
    | { ok: false; error: string }
  >;
  cancelOrder: (
    orderId: string,
    reason: string
  ) => Promise<OrderMutationResult>;
  ownerRecordHandover: (orderId: string) => Promise<OrderMutationResult>;
  renterConfirmReceipt: (orderId: string) => Promise<OrderMutationResult>;
  renterRequestReturn: (
    orderId: string,
    afterVideoUrl: string
  ) => Promise<OrderMutationResult>;
  ownerInspectReturn: (
    orderId: string,
    outcome: "normal" | "damaged",
    note?: string
  ) => Promise<OrderMutationResult>;
  adminResolveDispute: (
    orderId: string,
    note?: string
  ) => Promise<OrderMutationResult>;
  attachVideoToOrder: (
    orderId: string,
    phase: "before" | "after",
    videoUrl: string
  ) => Promise<OrderMutationResult>;
  checkItemScheduleConflict: (
    itemId: string,
    startAtIso: string,
    endAtIso: string,
    excludeOrderId?: string
  ) => boolean;
  refreshOrders: () => Promise<void>;
};

const RentalContext = createContext<RentalContextValue | null>(null);

function getOrdersCacheKey(userId: string | undefined): string | null {
  if (!userId) return null;
  return `sewakuy_orders_cache_${userId}`;
}

export function RentalProvider({ children }: React.PropsWithChildren) {
  const { user, isAdmin, userProfile } = useAuth();
  const [allOrders, setAllOrders] = useState<RentalOrder[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const authEpochRef = useRef(0);

  const cacheKey = getOrdersCacheKey(user?.id);
  const normalizedUserEmail = user?.email?.trim().toLowerCase() ?? "";

  const persistCache = useCallback(
    (items: RentalOrder[]) => {
      if (cacheKey) {
        void savePersistentJson(cacheKey, items);
      }
    },
    [cacheKey]
  );

  const fetchOrders = useCallback(async () => {
    const requestEpoch = authEpochRef.current;
    if (!user) {
      setAllOrders([]);
      return;
    }

    setIsLoading(true);
    try {
      const baseQuery = supabase
        .from("rentals")
        .select("*")
        .order("created_at", { ascending: false });

      const { data, error } = isAdmin
        ? await baseQuery
        : await baseQuery.or(
            normalizedUserEmail
              ? `user_id.eq.${user.id},owner_id.eq.${user.id},owner_email.eq.${normalizedUserEmail}`
              : `user_id.eq.${user.id},owner_id.eq.${user.id}`
          );

      if (requestEpoch !== authEpochRef.current) return;

      if (!error && Array.isArray(data)) {
        const mapped = (data as SupabaseRentalRow[]).map(mapSupabaseRentalRow);
        setAllOrders(mapped);
        persistCache(mapped);
      } else if (error) {
        console.warn("Gagal memuat rentals dari Supabase:", error.message);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn("Kesalahan fetch rentals:", message);
    } finally {
      if (requestEpoch === authEpochRef.current) {
        setIsLoading(false);
      }
    }
  }, [user, isAdmin, normalizedUserEmail, persistCache]);

  useEffect(() => {
    authEpochRef.current += 1;
    const currentEpoch = authEpochRef.current;
    let active = true;

    void Promise.resolve().then(() => {
      if (!active || currentEpoch !== authEpochRef.current) return;
      setAllOrders([]);
    });

    if (!user || !cacheKey) {
      return () => {
        active = false;
      };
    }

    loadPersistentJson<RentalOrder[]>(cacheKey, [])
      .then((cached) => {
        if (!active || currentEpoch !== authEpochRef.current) return;
        if (Array.isArray(cached) && cached.length > 0) {
          setAllOrders(cached);
        }
      })
      .finally(() => {
        if (active && currentEpoch === authEpochRef.current) {
          void fetchOrders();
        }
      });

    const appStateSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active" && active) {
        void fetchOrders();
      }
    });

    const channel = supabase
      .channel(`rentals-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "rentals",
        },
        () => {
          void fetchOrders();
        }
      )
      .subscribe();

    return () => {
      active = false;
      appStateSub.remove();
      void supabase.removeChannel(channel);
    };
  }, [user, cacheKey, fetchOrders]);

  const checkItemScheduleConflict = useCallback(
    (
      itemId: string,
      startAtIso: string,
      endAtIso: string,
      excludeOrderId?: string
    ): boolean => {
      return allOrders.some(
        (o) =>
          o.id !== excludeOrderId &&
          o.itemId === itemId &&
          isHoldingUnitStatus(o.orderStatus) &&
          intervalsOverlap(
            o.scheduledStartAt,
            o.scheduledEndAt,
            startAtIso,
            endAtIso
          )
      );
    },
    [allOrders]
  );

  const patchOrderRow = useCallback(
    async (
      orderId: string,
      localPatch: Partial<RentalOrder>,
      dbPatch: Record<string, unknown>
    ): Promise<OrderMutationResult> => {
      try {
        const { data, error } = await supabase
          .from("rentals")
          .update({
            ...dbPatch,
            updated_at: new Date().toISOString(),
          })
          .eq("id", orderId)
          .select()
          .single();

        if (error) {
          return { ok: false, error: error.message };
        }

        const updatedOrder = data
          ? mapSupabaseRentalRow(data as SupabaseRentalRow)
          : undefined;

        setAllOrders((prev) => {
          const next = prev.map((o) =>
            o.id === orderId ? (updatedOrder ?? { ...o, ...localPatch }) : o
          );
          persistCache(next);
          return next;
        });

        return { ok: true, order: updatedOrder };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Gagal memperbarui status pesanan ke server.",
        };
      }
    },
    [persistCache]
  );

  const submitRentalRequest = useCallback(
    async (
      input: SubmitRentalRequestInput
    ): Promise<SubmitRentalRequestResult> => {
      if (!user) {
        return {
          ok: false,
          error: "Autentikasi diperlukan untuk mengajukan sewa.",
        };
      }

      if (userProfile?.is_blocked) {
        return {
          ok: false,
          error:
            "Akun Anda sedang diblokir oleh Admin dan tidak dapat memulai transaksi baru.",
        };
      }

      if (!input.agreedTerms) {
        return {
          ok: false,
          error: "Syarat peminjaman dan ketentuan denda wajib disetujui.",
        };
      }

      const schedule = validateScheduleWindow(
        input.scheduledStartAt,
        input.durationDays
      );
      if (!schedule.valid) {
        return { ok: false, error: schedule.error };
      }

      const ownerEmailLower = input.ownerEmail?.trim().toLowerCase() ?? "";
      if (
        (input.ownerId && input.ownerId === user.id) ||
        (ownerEmailLower && ownerEmailLower === normalizedUserEmail)
      ) {
        return {
          ok: false,
          error: "Anda tidak dapat menyewa barang milik Anda sendiri.",
        };
      }

      // Cek idempotensi di memori terlebih dahulu
      const existingLocal = allOrders.find(
        (o) =>
          o.idempotencyKey === input.idempotencyKey && o.userId === user.id
      );
      if (existingLocal) {
        return { ok: true, order: existingLocal, isDuplicate: true };
      }

      // Cek idempotensi di server sebelum insert baru (antisipasi putus koneksi setelah pengiriman)
      try {
        const { data: existingRemote } = await supabase
          .from("rentals")
          .select("*")
          .eq("idempotency_key", input.idempotencyKey)
          .eq("user_id", user.id)
          .maybeSingle();

        if (existingRemote) {
          const mapped = mapSupabaseRentalRow(
            existingRemote as SupabaseRentalRow
          );
          setAllOrders((prev) => {
            const next = prev.some((o) => o.id === mapped.id)
              ? prev
              : [mapped, ...prev];
            persistCache(next);
            return next;
          });
          return { ok: true, order: mapped, isDuplicate: true };
        }
      } catch {
        // Lanjutkan pemeriksaan insert
      }

      // Cek bentrok jadwal di server + cache lokal untuk interval [start, end)
      try {
        const { data: conflictingRows } = await supabase
          .from("rentals")
          .select("id, scheduled_start_at, scheduled_end_at, order_status")
          .eq("item_id", input.item.id)
          .in("order_status", [
            "awaiting_payment",
            "ready_for_pickup",
            "active",
            "return_requested",
            "disputed",
          ]);

        if (Array.isArray(conflictingRows)) {
          const hasRemoteOverlap = conflictingRows.some((row) =>
            row.scheduled_start_at && row.scheduled_end_at
              ? intervalsOverlap(
                  row.scheduled_start_at,
                  row.scheduled_end_at,
                  schedule.startAtIso,
                  schedule.endAtIso
                )
              : false
          );
          if (hasRemoteOverlap) {
            return {
              ok: false,
              error:
                "Unit sudah ditahan atau disewa pada periode tersebut. Silakan pilih jadwal lain.",
            };
          }
        }
      } catch {
        // Tetap cek lokal bila query konflik tidak tersedia
      }

      if (
        checkItemScheduleConflict(
          input.item.id,
          schedule.startAtIso,
          schedule.endAtIso
        )
      ) {
        return {
          ok: false,
          error:
            "Unit sudah ditahan atau disewa pada periode tersebut. Silakan pilih jadwal lain.",
        };
      }

      const origPrice =
        input.item.originalPricePerDay ?? input.item.pricePerDay;
      const effectiveDiscount =
        input.discountPercent ?? input.item.discountPercent ?? 0;
      const unitPrice = calculateDiscountedDailyPrice(
        origPrice,
        effectiveDiscount
      );
      const totalPrice = calculateRentalTotal(unitPrice, input.durationDays);
      const receiptNumber = generateOfficialReceiptNumber();
      const renterName =
        userProfile?.name ||
        (typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name.trim()
          : "") ||
        normalizedUserEmail.split("@")[0] ||
        "Pengguna";

      const isDemo =
        Boolean(input.isDemo) || isDemoEntityId(input.item.id);

      try {
        const { data, error } = await supabase
          .from("rentals")
          .insert([
            {
              user_id: user.id,
              owner_id: input.ownerId ?? null,
              owner_email: ownerEmailLower || null,
              owner_name: input.ownerName ?? input.item.storeName ?? null,
              renter_name: renterName,
              renter_email: normalizedUserEmail,
              item_id: input.item.id,
              name: input.item.name,
              image_seed: input.item.imageSeed,
              image_url: input.item.imageUrl ?? null,
              category_name: input.categoryName,
              price_per_day: unitPrice,
              agreed_original_price: origPrice,
              agreed_discount_percent: effectiveDiscount,
              duration_days: input.durationDays,
              total_price: totalPrice,
              receipt_number: receiptNumber,
              idempotency_key: input.idempotencyKey,
              order_status: "pending_verification",
              payment_status: "unpaid",
              scheduled_start_at: schedule.startAtIso,
              scheduled_end_at: schedule.endAtIso,
              due_at: schedule.endAtIso,
              agreed_terms: true,
              is_demo: isDemo,
            },
          ])
          .select()
          .single();

        if (error || !data) {
          return {
            ok: false,
            error:
              error?.message ??
              "Gagal menyimpan pengajuan sewa ke server. Coba lagi.",
          };
        }

        const createdOrder = mapSupabaseRentalRow(data as SupabaseRentalRow);
        setAllOrders((prev) => {
          const next = [
            createdOrder,
            ...prev.filter((o) => o.id !== createdOrder.id),
          ];
          persistCache(next);
          return next;
        });

        return { ok: true, order: createdOrder, isDuplicate: false };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Koneksi gagal saat menyimpan pengajuan sewa.",
        };
      }
    },
    [
      allOrders,
      checkItemScheduleConflict,
      normalizedUserEmail,
      persistCache,
      user,
      userProfile,
    ]
  );

  // Wrapper kompatibilitas dengan signature lama tanpa mengembalikan fake temp-ID pada kegagalan
  const addOrder = useCallback(
    async (order: {
      itemId: string;
      name: string;
      imageSeed: string;
      imageUrl?: string;
      categoryName: string;
      pricePerDay: number;
      durationDays: number;
      totalPrice: number;
      scheduledStartAt?: string;
      agreedTerms?: boolean;
      idempotencyKey?: string;
      ownerId?: string;
      ownerEmail?: string;
      ownerName?: string;
    }): Promise<string | null> => {
      const res = await submitRentalRequest({
        item: {
          id: order.itemId,
          name: order.name,
          categoryId: "elektronik",
          pricePerDay: order.pricePerDay,
          rating: 5,
          imageSeed: order.imageSeed,
          imageUrl: order.imageUrl,
        },
        categoryName: order.categoryName,
        durationDays: order.durationDays,
        scheduledStartAt: order.scheduledStartAt ?? new Date().toISOString(),
        agreedTerms: order.agreedTerms ?? true,
        idempotencyKey: order.idempotencyKey ?? generateUniqueId("idem"),
        ownerId: order.ownerId,
        ownerEmail: order.ownerEmail,
        ownerName: order.ownerName,
      });
      return res.ok ? res.order.id : null;
    },
    [submitRentalRequest]
  );

  const applyKtpDecisionOnOrder = useCallback(
    async (
      orderId: string,
      status: "verified" | "rejected",
      note?: string
    ): Promise<OrderMutationResult> => {
      if (!isAdmin) {
        return { ok: false, error: "Hanya Admin yang dapat memverifikasi KTP." };
      }

      const target = allOrders.find((o) => o.id === orderId);
      const nextStatus: OrderStatus =
        status === "verified" ? "pending_owner" : "ktp_rejected";

      if (
        target &&
        !canTransitionOrderStatus(target.orderStatus, nextStatus, "admin")
      ) {
        return {
          ok: false,
          error: `Transisi status dari "${target.orderStatus}" ke "${nextStatus}" tidak diizinkan.`,
        };
      }

      return patchOrderRow(
        orderId,
        {
          orderStatus: nextStatus,
          rejectionReason: status === "rejected" ? note : undefined,
        },
        {
          order_status: nextStatus,
          rejection_reason: status === "rejected" ? note ?? null : null,
        }
      );
    },
    [allOrders, isAdmin, patchOrderRow]
  );

  const resubmitKtpOnOrder = useCallback(
    async (orderId: string): Promise<OrderMutationResult> => {
      const target = allOrders.find((o) => o.id === orderId);
      if (!target) return { ok: false, error: "Pesanan tidak ditemukan." };
      if (target.userId !== user?.id) {
        return { ok: false, error: "Hanya penyewa terkait yang bisa mengunggah ulang KTP." };
      }
      if (
        !canTransitionOrderStatus(
          target.orderStatus,
          "pending_verification",
          "renter"
        )
      ) {
        return { ok: false, error: "Pesanan tidak dalam status ditolak KTP." };
      }

      return patchOrderRow(
        orderId,
        {
          orderStatus: "pending_verification",
          rejectionReason: undefined,
        },
        {
          order_status: "pending_verification",
          rejection_reason: null,
        }
      );
    },
    [allOrders, patchOrderRow, user?.id]
  );

  const ownerAcceptOrder = useCallback(
    async (orderId: string): Promise<OrderMutationResult> => {
      const target = allOrders.find((o) => o.id === orderId);
      if (!target) return { ok: false, error: "Pesanan tidak ditemukan." };

      const isOwnerMatch =
        (Boolean(target.ownerId) && target.ownerId === user?.id) ||
        (Boolean(target.ownerEmail) &&
          target.ownerEmail?.trim().toLowerCase() === normalizedUserEmail);

      if (!isOwnerMatch) {
        return {
          ok: false,
          error: "Hanya pemilik barang yang dapat menerima pesanan ini.",
        };
      }

      if (
        !canTransitionOrderStatus(target.orderStatus, "awaiting_payment", "owner")
      ) {
        return {
          ok: false,
          error: "Pesanan belum lolos verifikasi KTP atau sudah diproses.",
        };
      }

      // Coba RPC atomik bila sudah terpasang di Supabase
      try {
        const { data: rpcData, error: rpcErr } = await supabase.rpc(
          "accept_rental_order_atomic",
          { p_order_id: orderId }
        );
        if (!rpcErr && rpcData) {
          const updated = mapSupabaseRentalRow(rpcData as SupabaseRentalRow);
          setAllOrders((prev) => {
            const next = prev.map((o) => (o.id === orderId ? updated : o));
            persistCache(next);
            return next;
          });
          return { ok: true, order: updated };
        }
        if (rpcErr && !rpcErr.message.includes("Could not find the function")) {
          return { ok: false, error: rpcErr.message };
        }
      } catch {
        // Fallback ke pemeriksaan server langsung bila RPC belum di-deploy
      }

      // Pemeriksaan bentrok ulang dari server sebelum menahan unit
      const { data: activeRows, error: checkErr } = await supabase
        .from("rentals")
        .select("id, scheduled_start_at, scheduled_end_at")
        .eq("item_id", target.itemId)
        .neq("id", target.id)
        .in("order_status", [
          "awaiting_payment",
          "ready_for_pickup",
          "active",
          "return_requested",
          "disputed",
        ]);

      if (checkErr) {
        return { ok: false, error: checkErr.message };
      }

      const hasOverlap =
        Array.isArray(activeRows) &&
        activeRows.some((row) =>
          row.scheduled_start_at && row.scheduled_end_at
            ? intervalsOverlap(
                row.scheduled_start_at,
                row.scheduled_end_at,
                target.scheduledStartAt,
                target.scheduledEndAt
              )
            : false
        );

      if (hasOverlap) {
        return {
          ok: false,
          error: "Unit bentrok dengan reservasi lain yang sudah ditahan/aktif.",
        };
      }

      const paymentRef = target.paymentReference || generatePaymentReferenceCode();
      const expiresAt = new Date(
        Date.now() + PAYMENT_WINDOW_SECONDS * 1000
      ).toISOString();

      return patchOrderRow(
        orderId,
        {
          orderStatus: "awaiting_payment",
          paymentReference: paymentRef,
          paymentExpiresAt: expiresAt,
        },
        {
          order_status: "awaiting_payment",
          payment_reference: paymentRef,
          payment_expires_at: expiresAt,
        }
      );
    },
    [allOrders, normalizedUserEmail, patchOrderRow, persistCache, user?.id]
  );

  const ownerRejectOrder = useCallback(
    async (orderId: string, reason: string): Promise<OrderMutationResult> => {
      const target = allOrders.find((o) => o.id === orderId);
      if (!target) return { ok: false, error: "Pesanan tidak ditemukan." };

      const isOwnerMatch =
        (Boolean(target.ownerId) && target.ownerId === user?.id) ||
        (Boolean(target.ownerEmail) &&
          target.ownerEmail?.trim().toLowerCase() === normalizedUserEmail);

      if (!isOwnerMatch) {
        return { ok: false, error: "Hanya pemilik barang yang dapat menolak." };
      }

      if (!canTransitionOrderStatus(target.orderStatus, "rejected", "owner")) {
        return { ok: false, error: "Pesanan pada tahap ini tidak dapat ditolak." };
      }

      const cleanReason = reason.trim() || "Ditolak oleh pemilik barang.";
      return patchOrderRow(
        orderId,
        {
          orderStatus: "rejected",
          rejectionReason: cleanReason,
        },
        {
          order_status: "rejected",
          rejection_reason: cleanReason,
        }
      );
    },
    [allOrders, normalizedUserEmail, patchOrderRow, user?.id]
  );

  const verifyOrderPayment = useCallback(
    async (
      orderId: string,
      paymentReference: string,
      options?: { simulateOutcome?: "paid" | "pending" | "expired" }
    ): Promise<
      | {
          ok: true;
          paymentStatus: PaymentStatus;
          order: RentalOrder;
          alreadyPaid?: boolean;
        }
      | { ok: false; error: string }
    > => {
      const target = allOrders.find((o) => o.id === orderId);
      if (!target) return { ok: false, error: "Pesanan tidak ditemukan." };

      if (target.paymentStatus === "paid") {
        return {
          ok: true,
          paymentStatus: "paid",
          order: target,
          alreadyPaid: true,
        };
      }

      if (
        target.paymentReference &&
        target.paymentReference !== paymentReference
      ) {
        return {
          ok: false,
          error: "Referensi tagihan tidak sesuai dengan pesanan di server.",
        };
      }

      const nowMs = Date.now();
      const isExpired =
        options?.simulateOutcome === "expired" ||
        (Boolean(target.paymentExpiresAt) &&
          Date.parse(target.paymentExpiresAt!) <= nowMs);

      if (isExpired) {
        // Jika pembayaran terlambat datang setelah batas waktu, catat sebagai kedaluwarsa + refund tanpa merebut unit
        const res = await patchOrderRow(
          orderId,
          {
            orderStatus: "expired",
            paymentStatus: "expired",
          },
          {
            order_status: "expired",
            payment_status: "expired",
          }
        );
        if (!res.ok || !res.order) {
          return {
            ok: false,
            error: res.ok ? "Gagal memperbarui status kedaluwarsa." : res.error,
          };
        }
        return {
          ok: true,
          paymentStatus: "expired",
          order: res.order,
        };
      }

      if (target.orderStatus !== "awaiting_payment") {
        return {
          ok: false,
          error: "Pesanan tidak sedang menunggu pembayaran.",
        };
      }

      if (options?.simulateOutcome === "pending") {
        const res = await patchOrderRow(
          orderId,
          { paymentStatus: "pending_confirmation" },
          { payment_status: "pending_confirmation" }
        );
        if (!res.ok || !res.order) {
          return {
            ok: false,
            error: res.ok ? "Gagal memperbarui status pembayaran." : res.error,
          };
        }
        return {
          ok: true,
          paymentStatus: "pending_confirmation",
          order: res.order,
        };
      }

      const paidAtIso = new Date(nowMs).toISOString();
      const res = await patchOrderRow(
        orderId,
        {
          orderStatus: "ready_for_pickup",
          paymentStatus: "paid",
          paymentMethod: "Simulasi QRIS (Terverifikasi)",
          paidAt: paidAtIso,
        },
        {
          order_status: "ready_for_pickup",
          payment_status: "paid",
          payment_method: "Simulasi QRIS (Terverifikasi)",
          paid_at: paidAtIso,
        }
      );

      if (!res.ok || !res.order) {
        return {
          ok: false,
          error: res.ok ? "Gagal memverifikasi pembayaran." : res.error,
        };
      }

      return { ok: true, paymentStatus: "paid", order: res.order };
    },
    [allOrders, patchOrderRow]
  );

  const cancelOrder = useCallback(
    async (orderId: string, reason: string): Promise<OrderMutationResult> => {
      const target = allOrders.find((o) => o.id === orderId);
      if (!target) return { ok: false, error: "Pesanan tidak ditemukan." };

      const actor = isAdmin
        ? "admin"
        : target.ownerId === user?.id ||
            target.ownerEmail?.trim().toLowerCase() === normalizedUserEmail
          ? "owner"
          : "renter";

      if (!canTransitionOrderStatus(target.orderStatus, "cancelled", actor)) {
        return {
          ok: false,
          error: "Pesanan pada tahap ini tidak dapat dibatalkan.",
        };
      }

      const wasPaid = target.paymentStatus === "paid";
      return patchOrderRow(
        orderId,
        {
          orderStatus: "cancelled",
          cancellationReason: reason.trim() || "Dibatalkan",
          paymentStatus: wasPaid ? "refund_pending" : target.paymentStatus,
          refundStatus: wasPaid ? "needed" : "none",
        },
        {
          order_status: "cancelled",
          cancellation_reason: reason.trim() || "Dibatalkan",
          payment_status: wasPaid ? "refund_pending" : target.paymentStatus,
          refund_status: wasPaid ? "needed" : "none",
        }
      );
    },
    [allOrders, isAdmin, normalizedUserEmail, patchOrderRow, user?.id]
  );

  const ownerRecordHandover = useCallback(
    async (orderId: string): Promise<OrderMutationResult> => {
      const target = allOrders.find((o) => o.id === orderId);
      if (!target) return { ok: false, error: "Pesanan tidak ditemukan." };
      const isOwnerMatch =
        (Boolean(target.ownerId) && target.ownerId === user?.id) ||
        (Boolean(target.ownerEmail) &&
          target.ownerEmail?.trim().toLowerCase() === normalizedUserEmail);
      if (!isOwnerMatch) {
        return { ok: false, error: "Hanya pemilik yang mencatat penyerahan." };
      }
      if (target.orderStatus !== "ready_for_pickup") {
        return { ok: false, error: "Pesanan belum berstatus Siap Diambil." };
      }

      const nowIso = new Date().toISOString();
      const bothDone = Boolean(target.renterReceivedAt);
      const nextStatus: OrderStatus = bothDone ? "active" : "ready_for_pickup";
      const dueAt = bothDone
        ? computeOrderDueAtIso({
            actualHandoverAt: nowIso,
            durationDays: target.durationDays,
          }) ?? target.dueAt
        : target.dueAt;

      return patchOrderRow(
        orderId,
        {
          ownerHandoverAt: nowIso,
          actualHandoverAt: bothDone ? nowIso : undefined,
          orderStatus: nextStatus,
          dueAt,
        },
        {
          owner_handover_at: nowIso,
          actual_handover_at: bothDone ? nowIso : null,
          order_status: nextStatus,
          due_at: dueAt ?? null,
        }
      );
    },
    [allOrders, normalizedUserEmail, patchOrderRow, user?.id]
  );

  const renterConfirmReceipt = useCallback(
    async (orderId: string): Promise<OrderMutationResult> => {
      const target = allOrders.find((o) => o.id === orderId);
      if (!target) return { ok: false, error: "Pesanan tidak ditemukan." };
      if (target.userId !== user?.id) {
        return { ok: false, error: "Hanya penyewa terkait yang bisa mengonfirmasi penerimaan." };
      }
      if (target.orderStatus !== "ready_for_pickup") {
        return { ok: false, error: "Pesanan belum siap diterima." };
      }
      if (!target.ownerHandoverAt) {
        return {
          ok: false,
          error: "Pemilik barang harus mencatat penyerahan terlebih dahulu.",
        };
      }

      const nowIso = new Date().toISOString();
      const dueAt =
        computeOrderDueAtIso({
          actualHandoverAt: nowIso,
          durationDays: target.durationDays,
        }) ?? target.dueAt;

      return patchOrderRow(
        orderId,
        {
          renterReceivedAt: nowIso,
          actualHandoverAt: nowIso,
          orderStatus: "active",
          dueAt,
        },
        {
          renter_received_at: nowIso,
          actual_handover_at: nowIso,
          order_status: "active",
          due_at: dueAt ?? null,
        }
      );
    },
    [allOrders, patchOrderRow, user?.id]
  );

  const renterRequestReturn = useCallback(
    async (
      orderId: string,
      afterVideoUrl: string
    ): Promise<OrderMutationResult> => {
      const target = allOrders.find((o) => o.id === orderId);
      if (!target) return { ok: false, error: "Pesanan tidak ditemukan." };
      if (target.userId !== user?.id) {
        return {
          ok: false,
          error: "Hanya penyewa terkait yang dapat mengajukan pengembalian.",
        };
      }
      if (!afterVideoUrl.startsWith("http")) {
        return {
          ok: false,
          error:
            "Video kondisi akhir wajib berhasil diunggah ke cloud sebelum mengajukan pengembalian.",
        };
      }
      if (
        !canTransitionOrderStatus(
          target.orderStatus,
          "return_requested",
          "renter"
        )
      ) {
        return {
          ok: false,
          error: "Pengembalian hanya dapat diajukan saat status Sedang Disewa.",
        };
      }

      const nowIso = new Date().toISOString();
      return patchOrderRow(
        orderId,
        {
          orderStatus: "return_requested",
          returnRequestedAt: nowIso,
          afterVideoUrl,
          afterVideoAt: target.afterVideoAt ?? nowIso,
        },
        {
          order_status: "return_requested",
          return_requested_at: nowIso,
          after_video_url: afterVideoUrl,
          after_video_at: target.afterVideoAt ?? nowIso,
        }
      );
    },
    [allOrders, patchOrderRow, user?.id]
  );

  const ownerInspectReturn = useCallback(
    async (
      orderId: string,
      outcome: "normal" | "damaged",
      note?: string
    ): Promise<OrderMutationResult> => {
      const target = allOrders.find((o) => o.id === orderId);
      if (!target) return { ok: false, error: "Pesanan tidak ditemukan." };
      const isOwnerMatch =
        (Boolean(target.ownerId) && target.ownerId === user?.id) ||
        (Boolean(target.ownerEmail) &&
          target.ownerEmail?.trim().toLowerCase() === normalizedUserEmail);
      if (!isOwnerMatch && !isAdmin) {
        return {
          ok: false,
          error: "Hanya pemilik barang atau Admin yang dapat memeriksa pengembalian.",
        };
      }
      if (target.orderStatus !== "return_requested") {
        return {
          ok: false,
          error: "Penyewa belum mengajukan pengembalian barang.",
        };
      }

      const nowIso = new Date().toISOString();
      if (outcome === "normal") {
        return patchOrderRow(
          orderId,
          {
            orderStatus: "completed",
            physicalReceivedAt: nowIso,
            inspectedAt: nowIso,
            disputeStatus: "none",
          },
          {
            order_status: "completed",
            physical_received_at: nowIso,
            inspected_at: nowIso,
            dispute_status: "none",
          }
        );
      }

      const cleanNote =
        note?.trim() || "Dilaporkan kerusakan/masalah saat pemeriksaan pengembalian.";
      return patchOrderRow(
        orderId,
        {
          orderStatus: "disputed",
          physicalReceivedAt: nowIso,
          inspectedAt: nowIso,
          disputeStatus: "open",
          disputeReason: cleanNote,
        },
        {
          order_status: "disputed",
          physical_received_at: nowIso,
          inspected_at: nowIso,
          dispute_status: "open",
          dispute_reason: cleanNote,
        }
      );
    },
    [allOrders, isAdmin, normalizedUserEmail, patchOrderRow, user?.id]
  );

  const adminResolveDispute = useCallback(
    async (orderId: string, note?: string): Promise<OrderMutationResult> => {
      if (!isAdmin) {
        return { ok: false, error: "Hanya Admin yang dapat menyelesaikan sengketa." };
      }
      const target = allOrders.find((o) => o.id === orderId);
      if (!target || target.orderStatus !== "disputed") {
        return { ok: false, error: "Pesanan tidak sedang dalam status sengketa." };
      }

      const nowIso = new Date().toISOString();
      return patchOrderRow(
        orderId,
        {
          orderStatus: "completed",
          disputeStatus: "resolved",
          disputeReason: note?.trim() || target.disputeReason,
          inspectedAt: nowIso,
        },
        {
          order_status: "completed",
          dispute_status: "resolved",
          dispute_reason: note?.trim() || target.disputeReason || null,
          inspected_at: nowIso,
        }
      );
    },
    [allOrders, isAdmin, patchOrderRow]
  );

  const attachVideoToOrder = useCallback(
    async (
      orderId: string,
      phase: "before" | "after",
      videoUrl: string
    ): Promise<OrderMutationResult> => {
      const target = allOrders.find((o) => o.id === orderId);
      if (!target) return { ok: false, error: "Pesanan tidak ditemukan." };
      if (!videoUrl.startsWith("http")) {
        return {
          ok: false,
          error: "Video harus tersimpan di cloud sebelum dikaitkan ke pesanan.",
        };
      }
      if (
        target.orderStatus === "completed" ||
        target.disputeStatus === "resolved"
      ) {
        return {
          ok: false,
          error: "Bukti video tidak dapat ditimpa setelah keputusan final.",
        };
      }

      const nowIso = new Date().toISOString();
      return patchOrderRow(
        orderId,
        phase === "before"
          ? { beforeVideoUrl: videoUrl, beforeVideoAt: nowIso }
          : { afterVideoUrl: videoUrl, afterVideoAt: nowIso },
        phase === "before"
          ? { before_video_url: videoUrl, before_video_at: nowIso }
          : { after_video_url: videoUrl, after_video_at: nowIso }
      );
    },
    [allOrders, patchOrderRow]
  );

  const orders = useMemo(
    () =>
      user
        ? allOrders.filter((o) => !o.userId || o.userId === user.id)
        : [],
    [allOrders, user]
  );

  const ownerOrders = useMemo(
    () =>
      user
        ? allOrders.filter(
            (o) =>
              (Boolean(o.ownerId) && o.ownerId === user.id) ||
              (Boolean(o.ownerEmail) &&
                o.ownerEmail?.trim().toLowerCase() === normalizedUserEmail)
          )
        : [],
    [allOrders, normalizedUserEmail, user]
  );

  const value = useMemo<RentalContextValue>(
    () => ({
      orders,
      ownerOrders,
      allOrders,
      isLoading,
      submitRentalRequest,
      addOrder,
      applyKtpDecisionOnOrder,
      resubmitKtpOnOrder,
      ownerAcceptOrder,
      ownerRejectOrder,
      verifyOrderPayment,
      cancelOrder,
      ownerRecordHandover,
      renterConfirmReceipt,
      renterRequestReturn,
      ownerInspectReturn,
      adminResolveDispute,
      attachVideoToOrder,
      checkItemScheduleConflict,
      refreshOrders: fetchOrders,
    }),
    [
      orders,
      ownerOrders,
      allOrders,
      isLoading,
      submitRentalRequest,
      addOrder,
      applyKtpDecisionOnOrder,
      resubmitKtpOnOrder,
      ownerAcceptOrder,
      ownerRejectOrder,
      verifyOrderPayment,
      cancelOrder,
      ownerRecordHandover,
      renterConfirmReceipt,
      renterRequestReturn,
      ownerInspectReturn,
      adminResolveDispute,
      attachVideoToOrder,
      checkItemScheduleConflict,
      fetchOrders,
    ]
  );

  return <RentalContext.Provider value={value}>{children}</RentalContext.Provider>;
}

export function useRentals(): RentalContextValue {
  const context = useContext(RentalContext);
  if (!context) {
    throw new Error("useRentals harus digunakan di dalam RentalProvider.");
  }
  return context;
}

export function createRentalOrder(
  item: RentalItem,
  categoryName: string,
  durationDays: number
) {
  return {
    itemId: item.id,
    name: item.name,
    imageSeed: item.imageSeed,
    imageUrl: item.imageUrl,
    categoryName,
    pricePerDay: item.pricePerDay,
    durationDays,
    totalPrice: calculateRentalTotal(item.pricePerDay, durationDays),
  };
}
