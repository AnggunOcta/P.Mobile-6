import type {
  DisputeStatus,
  ListingAvailability,
  OrderStatus,
  PaymentStatus,
} from "../constants/types";

export const LATE_FEE_PER_HOUR_IDR = 25000;
export const LATE_FEE_FULL_DAY_THRESHOLD_HOURS = 6;
export const PAYMENT_WINDOW_SECONDS = 900; // 15 menit
export const DISPLAY_TIMEZONE = "Asia/Jakarta";
export const DISPLAY_TIMEZONE_LABEL = "WIB";

let monotonicCounter = 0;

/**
 * Menghasilkan ID unik yang tidak pernah bertabrakan meski dipanggil berulang
 * dalam milidetik yang sama (tidak hanya bergantung pada Date.now()).
 */
export function generateUniqueId(prefix = "id"): string {
  monotonicCounter = (monotonicCounter + 1) % 1000000;
  const globalCrypto =
    typeof globalThis !== "undefined"
      ? (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
      : undefined;
  if (globalCrypto && typeof globalCrypto.randomUUID === "function") {
    return `${prefix}-${globalCrypto.randomUUID()}`;
  }
  const timePart = Date.now().toString(36);
  const seqPart = monotonicCounter.toString(36).padStart(4, "0");
  const randA = Math.floor(Math.random() * 0xffffffff)
    .toString(36)
    .padStart(6, "0");
  const randB = Math.floor(Math.random() * 0xffffffff)
    .toString(36)
    .padStart(6, "0");
  return `${prefix}-${timePart}-${seqPart}-${randA}${randB}`;
}

export function generateOfficialReceiptNumber(date: Date = new Date()): string {
  monotonicCounter = (monotonicCounter + 1) % 100000;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const seq = String(monotonicCounter).padStart(3, "0");
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `SWK-${y}${m}${d}-${seq}${rand}`;
}

export function generatePaymentReferenceCode(): string {
  return generateUniqueId("PAY").toUpperCase();
}

export function calculateRentalTotal(
  pricePerDay: number,
  durationDays: number
): number {
  const cleanPrice = Math.max(0, Math.round(pricePerDay));
  const cleanDays = validateDurationDays(durationDays);
  if (!cleanDays.valid) return 0;
  return cleanPrice * cleanDays.days;
}

export function calculateDiscountedDailyPrice(
  basePricePerDay: number,
  discountPercent?: number
): number {
  const base = Math.max(0, Math.round(basePricePerDay));
  const pct =
    typeof discountPercent === "number" && Number.isFinite(discountPercent)
      ? Math.min(80, Math.max(0, Math.round(discountPercent)))
      : 0;
  if (pct <= 0) return base;
  return Math.max(1000, Math.round((base * (100 - pct)) / 100));
}

export function validateDurationDays(
  value: unknown
): { valid: true; days: number } | { valid: false; error: string } {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return { valid: false, error: "Durasi sewa harus berupa bilangan bulat positif." };
  }
  if (value < 1) {
    return { valid: false, error: "Durasi sewa minimal 1 hari." };
  }
  if (value > 365) {
    return { valid: false, error: "Durasi sewa maksimal 365 hari." };
  }
  return { valid: true, days: value };
}

export function validateScheduleWindow(
  startIso: string,
  durationDays: number,
  nowMs: number = Date.now()
):
  | { valid: true; startAtIso: string; endAtIso: string }
  | { valid: false; error: string } {
  const durationCheck = validateDurationDays(durationDays);
  if (!durationCheck.valid) return durationCheck;

  const startMs = Date.parse(startIso);
  if (!Number.isFinite(startMs)) {
    return { valid: false, error: "Tanggal & jam mulai sewa tidak valid." };
  }

  // Toleransi 5 menit di masa lalu untuk jeda konfirmasi di form
  if (startMs < nowMs - 5 * 60 * 1000) {
    return {
      valid: false,
      error: "Waktu mulai sewa tidak boleh di masa lalu.",
    };
  }

  if (startMs > nowMs + 365 * 24 * 60 * 60 * 1000) {
    return {
      valid: false,
      error: "Jadwal mulai sewa maksimal 365 hari ke depan.",
    };
  }

  const endMs = startMs + durationCheck.days * 24 * 60 * 60 * 1000;
  return {
    valid: true,
    startAtIso: new Date(startMs).toISOString(),
    endAtIso: new Date(endMs).toISOString(),
  };
}

/**
 * Interval setengah terbuka [start, end):
 * Bentrok hanya jika startA < endB && startB < endA.
 */
export function intervalsOverlap(
  startA: string | number,
  endA: string | number,
  startB: string | number,
  endB: string | number
): boolean {
  const sA = typeof startA === "number" ? startA : Date.parse(startA);
  const eA = typeof endA === "number" ? endA : Date.parse(endA);
  const sB = typeof startB === "number" ? startB : Date.parse(startB);
  const eB = typeof endB === "number" ? endB : Date.parse(endB);
  if (
    !Number.isFinite(sA) ||
    !Number.isFinite(eA) ||
    !Number.isFinite(sB) ||
    !Number.isFinite(eB)
  ) {
    return false;
  }
  return sA < eB && sB < eA;
}

/**
 * Satu sumber kebenaran perhitungan jatuh tempo di seluruh halaman.
 * Jika serah terima aktual sudah dicatat, masa sewa dihitung dari serah terima aktual;
 * jika belum, menggunakan estimasi dari jadwal mulai sewa.
 */
export function computeOrderDueAtIso(params: {
  actualHandoverAt?: string | null;
  scheduledStartAt?: string | null;
  durationDays: number;
}): string | null {
  const baseIso = params.actualHandoverAt || params.scheduledStartAt;
  if (!baseIso) return null;
  const baseMs = Date.parse(baseIso);
  if (!Number.isFinite(baseMs)) return null;
  const days = Math.max(1, Math.round(params.durationDays || 1));
  return new Date(baseMs + days * 24 * 60 * 60 * 1000).toISOString();
}

export type LateAssessment = {
  isLate: boolean;
  lateMs: number;
  lateHours: number;
  lateMinutesRemainder: number;
  lateLabel: string;
  estimatedLateFee: number;
  usesFullDayTariff: boolean;
  requiresReview: boolean;
  policyNote: string;
};

/**
 * Menghitung keterlambatan secara akurat tanpa menimpa status pesanan/pembayaran.
 * Telat 1 jam tepat terbaca "Telat 1 jam".
 * Tarif denda ditandai untuk ditinjau (tidak memotong saldo otomatis).
 */
export function assessOrderLateness(params: {
  dueAtIso?: string | null;
  orderStatus: OrderStatus;
  referenceAtIso?: string | null;
  pricePerDay: number;
  nowMs?: number;
}): LateAssessment {
  const noLate: LateAssessment = {
    isLate: false,
    lateMs: 0,
    lateHours: 0,
    lateMinutesRemainder: 0,
    lateLabel: "Tepat waktu",
    estimatedLateFee: 0,
    usesFullDayTariff: false,
    requiresReview: false,
    policyNote: "",
  };

  if (
    !params.dueAtIso ||
    params.orderStatus === "rejected" ||
    params.orderStatus === "cancelled" ||
    params.orderStatus === "expired" ||
    params.orderStatus === "ktp_rejected"
  ) {
    return noLate;
  }

  const dueMs = Date.parse(params.dueAtIso);
  const checkMs = params.referenceAtIso
    ? Date.parse(params.referenceAtIso)
    : (params.nowMs ?? Date.now());

  if (!Number.isFinite(dueMs) || !Number.isFinite(checkMs)) {
    return noLate;
  }

  const lateMs = Math.max(0, checkMs - dueMs);
  if (lateMs <= 0) {
    return noLate;
  }

  const totalMinutes = Math.floor(lateMs / (60 * 1000));
  const lateHours = Math.floor(totalMinutes / 60);
  const lateMinutesRemainder = totalMinutes % 60;

  let lateLabel = "Telat kurang dari 1 menit";
  if (lateHours >= 1 && lateMinutesRemainder === 0) {
    lateLabel = `Telat ${lateHours} jam`;
  } else if (lateHours >= 1) {
    lateLabel = `Telat ${lateHours} jam ${lateMinutesRemainder} menit`;
  } else if (totalMinutes >= 1) {
    lateLabel = `Telat ${totalMinutes} menit`;
  }

  const billableHours = Math.max(1, Math.ceil(lateMs / (60 * 60 * 1000)));
  const usesFullDayTariff = lateMs > LATE_FEE_FULL_DAY_THRESHOLD_HOURS * 60 * 60 * 1000;
  const estimatedLateFee = usesFullDayTariff
    ? Math.max(0, Math.round(params.pricePerDay))
    : billableHours * LATE_FEE_PER_HOUR_IDR;

  return {
    isLate: true,
    lateMs,
    lateHours,
    lateMinutesRemainder,
    lateLabel,
    estimatedLateFee,
    usesFullDayTariff,
    requiresReview: true,
    policyNote: usesFullDayTariff
      ? `Lewat ${LATE_FEE_FULL_DAY_THRESHOLD_HOURS} jam (estimasi 100% tarif harian — perlu tinjauan admin/pemilik)`
      : `Estimasi Rp 25.000/jam (${billableHours} jam — perlu tinjauan admin/pemilik)`,
  };
}

export function formatDateTimeWithTimezone(iso?: string | null): string {
  if (!iso) return "Belum tersedia";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "Belum tersedia";
  try {
    const formatted = parsed.toLocaleString("id-ID", {
      timeZone: DISPLAY_TIMEZONE,
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    return `${formatted} ${DISPLAY_TIMEZONE_LABEL}`;
  } catch {
    return `${parsed.toLocaleString("id-ID")} ${DISPLAY_TIMEZONE_LABEL}`;
  }
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending_verification: "Menunggu Verifikasi",
  ktp_rejected: "KTP Ditolak",
  pending_owner: "Menunggu Pemilik",
  awaiting_payment: "Menunggu Pembayaran",
  ready_for_pickup: "Siap Diambil",
  active: "Sedang Disewa",
  return_requested: "Menunggu Pemeriksaan",
  disputed: "Sengketa / Masalah",
  completed: "Selesai Dikembalikan",
  rejected: "Ditolak",
  cancelled: "Dibatalkan",
  expired: "Kedaluwarsa",
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: "Belum Dibayar",
  pending_confirmation: "Menunggu Konfirmasi",
  paid: "Lunas",
  failed: "Gagal",
  expired: "Kedaluwarsa",
  refund_pending: "Menunggu Pengembalian Dana",
  refunded: "Dana Dikembalikan",
};

export const DISPUTE_STATUS_LABELS: Record<DisputeStatus, string> = {
  none: "Tidak Ada Sengketa",
  open: "Sengketa Terbuka",
  reviewed: "Sengketa Ditinjau",
  resolved: "Sengketa Selesai",
};

/**
 * Status pesanan yang sedang menahan unit sehingga bentrok periode [start, end)
 * harus ditolak.
 */
export const HOLDING_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set<OrderStatus>([
  "awaiting_payment",
  "ready_for_pickup",
  "active",
  "return_requested",
  "disputed",
]);

export function isHoldingUnitStatus(status: OrderStatus): boolean {
  return HOLDING_ORDER_STATUSES.has(status);
}

export const TERMINAL_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set<OrderStatus>([
  "completed",
  "rejected",
  "cancelled",
  "expired",
]);

export type OrderActorRole = "renter" | "owner" | "admin" | "system";

const ALLOWED_TRANSITIONS: Record<
  OrderStatus,
  Partial<Record<OrderStatus, readonly OrderActorRole[]>>
> = {
  pending_verification: {
    pending_owner: ["admin"],
    ktp_rejected: ["admin"],
    cancelled: ["renter", "admin"],
  },
  ktp_rejected: {
    pending_verification: ["renter"], // unggah ulang KTP
    cancelled: ["renter", "admin"],
  },
  pending_owner: {
    awaiting_payment: ["owner"],
    rejected: ["owner"],
    cancelled: ["renter", "admin"],
  },
  awaiting_payment: {
    ready_for_pickup: ["system", "admin"], // hanya setelah pembayaran terverifikasi
    cancelled: ["renter", "owner", "admin"],
    expired: ["system", "admin", "owner"],
  },
  ready_for_pickup: {
    active: ["owner", "renter", "admin"], // setelah serah terima + konfirmasi penerimaan
    cancelled: ["owner", "admin"],
  },
  active: {
    return_requested: ["renter"],
    disputed: ["owner", "admin"],
  },
  return_requested: {
    completed: ["owner", "admin"],
    disputed: ["owner", "admin"],
  },
  disputed: {
    completed: ["admin"],
  },
  completed: {},
  rejected: {},
  cancelled: {},
  expired: {},
};

export function canTransitionOrderStatus(
  from: OrderStatus,
  to: OrderStatus,
  actor: OrderActorRole
): boolean {
  const allowedActors = ALLOWED_TRANSITIONS[from]?.[to];
  if (!allowedActors) return false;
  return allowedActors.includes(actor);
}

const DEMO_PREFIXES = ["sample-", "api-"];
const DEMO_EXACT_IDS = new Set([
  "own-1",
  "own-2",
  "ord-overdue-demo",
  "ord-sample-1",
  "ver-1",
  "rep-1",
  "adm-1",
  "usr-1",
  "usr-2",
  "e1",
  "e2",
  "e3",
  "e4",
  "e5",
  "e6",
  "e7",
  "f1",
  "f2",
  "f3",
  "f4",
  "f5",
  "o1",
  "o2",
  "o3",
  "o4",
  "o5",
  "a1",
  "a2",
  "a3",
  "p1",
  "p2",
  "p3",
  "p4",
  "p5",
  "m1",
  "m2",
  "m3",
  "m4",
  "m5",
  "m6",
  "m7",
  "m8",
  "m9",
  "m10",
  "m11",
  "m12",
  "m13",
  "m14",
  "m15",
  "m16",
  "m17",
  "m18",
]);

export function isDemoEntityId(id?: string | null): boolean {
  if (!id) return false;
  const clean = id.trim();
  if (DEMO_EXACT_IDS.has(clean)) return true;
  return DEMO_PREFIXES.some((prefix) => clean.startsWith(prefix));
}

export function isSimulationPaymentAllowed(): boolean {
  const envFlag =
    typeof process !== "undefined"
      ? process.env?.EXPO_PUBLIC_ALLOW_PAYMENT_SIMULATION
      : undefined;
  const isProdNode =
    typeof process !== "undefined" &&
    process.env?.NODE_ENV === "production" &&
    envFlag !== "true";
  if (isProdNode && envFlag === "false") return false;
  return envFlag !== "false";
}

export function canSubmitOrderReview(params: {
  orderStatus: OrderStatus;
  orderId: string;
  orderRenterId?: string;
  orderRenterEmail?: string;
  orderOwnerEmail?: string;
  viewerUserId?: string;
  viewerEmail?: string;
  existingReviews: readonly { orderId?: string }[];
}): { allowed: true } | { allowed: false; reason: string } {
  const viewerEmail = params.viewerEmail?.trim().toLowerCase() ?? "";
  const viewerId = params.viewerUserId?.trim() ?? "";

  if (!viewerId && !viewerEmail) {
    return { allowed: false, reason: "Silakan login untuk memberi ulasan." };
  }

  if (params.orderStatus !== "completed") {
    return {
      allowed: false,
      reason: "Ulasan hanya dapat diberikan setelah pesanan selesai dikembalikan.",
    };
  }

  const isRenterMatch =
    (Boolean(params.orderRenterId) && params.orderRenterId === viewerId) ||
    (Boolean(params.orderRenterEmail) &&
      params.orderRenterEmail?.trim().toLowerCase() === viewerEmail);

  if (!isRenterMatch) {
    return {
      allowed: false,
      reason: "Hanya penyewa dari pesanan ini yang dapat memberi ulasan.",
    };
  }

  if (
    params.orderOwnerEmail &&
    params.orderOwnerEmail.trim().toLowerCase() === viewerEmail
  ) {
    return {
      allowed: false,
      reason: "Pemilik tidak dapat memberi ulasan untuk barang sendiri.",
    };
  }

  if (params.existingReviews.some((r) => r.orderId === params.orderId)) {
    return {
      allowed: false,
      reason: "Setiap pesanan selesai hanya diperbolehkan memberi satu ulasan.",
    };
  }

  return { allowed: true };
}

export function nextAvailabilityAfterCompletion(
  outcome: "normal" | "damaged"
): ListingAvailability {
  return outcome === "damaged" ? "Rusak / Perawatan" : "Aktif";
}

export function isCloudMediaUrl(uri?: string | null): boolean {
  if (!uri) return false;
  const clean = uri.trim();
  return /^https?:\/\/\S+$/i.test(clean);
}

export function isPrivateStoragePath(pathOrUrl?: string | null): boolean {
  if (!pathOrUrl) return false;
  const clean = pathOrUrl.trim();
  return clean.startsWith("ktp/") || /^https?:\/\/\S+$/i.test(clean);
}
