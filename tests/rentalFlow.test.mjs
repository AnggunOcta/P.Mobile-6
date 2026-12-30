import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  assessOrderLateness,
  calculateDiscountedDailyPrice,
  calculateRentalTotal,
  canSubmitOrderReview,
  canTransitionOrderStatus,
  computeOrderDueAtIso,
  formatDateTimeWithTimezone,
  generateOfficialReceiptNumber,
  generatePaymentReferenceCode,
  generateUniqueId,
  intervalsOverlap,
  isCloudMediaUrl,
  isDemoEntityId,
  isHoldingUnitStatus,
  nextAvailabilityAfterCompletion,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  validateDurationDays,
  validateScheduleWindow,
} from "../src/lib/rentalDomain.ts";

describe("Sewakuy Domain & Business Flow (Modul 6 / Temuan 01-12)", () => {
  it("menghasilkan ID pesanan & nomor struk unik meski dipanggil beruntun cepat", () => {
    const ids = new Set();
    const receipts = new Set();
    for (let i = 0; i < 150; i += 1) {
      ids.add(generateUniqueId("ord"));
      receipts.add(generateOfficialReceiptNumber());
    }
    assert.equal(ids.size, 150);
    assert.equal(receipts.size, 150);
    assert.ok(generatePaymentReferenceCode().startsWith("PAY-"));
  });

  it("memvalidasi durasi sewa positif bilangan bulat (Temuan 06)", () => {
    assert.equal(validateDurationDays(0).valid, false);
    assert.equal(validateDurationDays(-2).valid, false);
    assert.equal(validateDurationDays(1.5).valid, false);
    assert.equal(validateDurationDays(400).valid, false);
    const ok = validateDurationDays(3);
    assert.equal(ok.valid, true);
    if (ok.valid) assert.equal(ok.days, 3);
  });

  it("menolak jadwal mulai di masa lalu dan menerima jadwal masa depan (Temuan 06)", () => {
    const now = Date.UTC(2026, 11, 30, 10, 0, 0);
    const past = new Date(now - 60 * 60 * 1000).toISOString();
    const future = new Date(now + 60 * 60 * 1000).toISOString();

    assert.equal(validateScheduleWindow(past, 2, now).valid, false);
    const validWin = validateScheduleWindow(future, 2, now);
    assert.equal(validWin.valid, true);
    if (validWin.valid) {
      assert.equal(
        Date.parse(validWin.endAtIso) - Date.parse(validWin.startAtIso),
        2 * 24 * 60 * 60 * 1000
      );
    }
  });

  it("menghitung tarif diskon dan total harga sewa secara konsisten (Temuan 11)", () => {
    assert.equal(calculateDiscountedDailyPrice(200000, 25), 150000);
    assert.equal(calculateDiscountedDailyPrice(200000, 0), 200000);
    assert.equal(calculateRentalTotal(150000, 3), 450000);
    assert.equal(calculateRentalTotal(150000, -1), 0);
  });

  it("mencegah bentrok jadwal unit menggunakan interval setengah terbuka [start, end) (Temuan 03 & 07)", () => {
    const d1Start = "2027-01-05T09:00:00.000Z";
    const d1End = "2027-01-07T09:00:00.000Z";

    assert.equal(
      intervalsOverlap(d1Start, d1End, "2027-01-07T09:00:00.000Z", "2027-01-09T09:00:00.000Z"),
      false
    );
    assert.equal(
      intervalsOverlap(d1Start, d1End, "2027-01-06T12:00:00.000Z", "2027-01-08T12:00:00.000Z"),
      true
    );

    assert.equal(isHoldingUnitStatus("awaiting_payment"), true);
    assert.equal(isHoldingUnitStatus("ready_for_pickup"), true);
    assert.equal(isHoldingUnitStatus("active"), true);
    assert.equal(isHoldingUnitStatus("completed"), false);
    assert.equal(isHoldingUnitStatus("cancelled"), false);
    assert.equal(isHoldingUnitStatus("rejected"), false);
  });

  it("menghitung jatuh tempo dari serah terima aktual & keterlambatan 60 menit tepat = 1 jam (Temuan 06)", () => {
    const handoverAt = "2027-01-05T10:00:00.000Z";
    const dueAt = computeOrderDueAtIso({
      actualHandoverAt: handoverAt,
      scheduledStartAt: "2027-01-05T08:00:00.000Z",
      durationDays: 1,
    });
    assert.equal(dueAt, "2027-01-06T10:00:00.000Z");

    const oneHourLateMs = Date.parse("2027-01-06T11:00:00.000Z");
    const late1h = assessOrderLateness({
      dueAtIso: dueAt,
      orderStatus: "active",
      pricePerDay: 200000,
      nowMs: oneHourLateMs,
    });
    assert.equal(late1h.isLate, true);
    assert.equal(late1h.lateHours, 1);
    assert.equal(late1h.lateLabel, "Telat 1 jam");
    assert.equal(late1h.estimatedLateFee, 25000);
    assert.equal(late1h.usesFullDayTariff, false);
    assert.equal(late1h.requiresReview, true);

    const sevenHoursLateMs = Date.parse("2027-01-06T17:00:00.000Z");
    const late7h = assessOrderLateness({
      dueAtIso: dueAt,
      orderStatus: "active",
      pricePerDay: 135000,
      nowMs: sevenHoursLateMs,
    });
    assert.equal(late7h.usesFullDayTariff, true);
    assert.equal(late7h.estimatedLateFee, 135000);

    const cancelledLate = assessOrderLateness({
      dueAtIso: dueAt,
      orderStatus: "cancelled",
      pricePerDay: 135000,
      nowMs: sevenHoursLateMs,
    });
    assert.equal(cancelledLate.isLate, false);
  });

  it("menegakkan state machine pemisahan peran Admin / Pemilik / Penyewa (Flow B-E & Temuan 01, 08)", () => {
    assert.equal(
      canTransitionOrderStatus("pending_verification", "pending_owner", "admin"),
      true
    );
    assert.equal(
      canTransitionOrderStatus("pending_verification", "pending_owner", "renter"),
      false
    );
    assert.equal(
      canTransitionOrderStatus("pending_verification", "awaiting_payment", "owner"),
      false
    );
    assert.equal(
      canTransitionOrderStatus("pending_owner", "awaiting_payment", "owner"),
      true
    );
    assert.equal(
      canTransitionOrderStatus("pending_owner", "awaiting_payment", "renter"),
      false
    );
    assert.equal(
      canTransitionOrderStatus("awaiting_payment", "ready_for_pickup", "system"),
      true
    );
    assert.equal(
      canTransitionOrderStatus("awaiting_payment", "active", "renter"),
      false
    );
    assert.equal(
      canTransitionOrderStatus("active", "return_requested", "renter"),
      true
    );
    assert.equal(
      canTransitionOrderStatus("active", "completed", "renter"),
      false
    );
    assert.equal(
      canTransitionOrderStatus("return_requested", "completed", "renter"),
      false
    );
    assert.equal(
      canTransitionOrderStatus("return_requested", "completed", "owner"),
      true
    );
    assert.equal(
      canTransitionOrderStatus("return_requested", "disputed", "owner"),
      true
    );
    assert.equal(canTransitionOrderStatus("disputed", "completed", "owner"), false);
    assert.equal(canTransitionOrderStatus("disputed", "completed", "admin"), true);

    assert.equal(nextAvailabilityAfterCompletion("normal"), "Aktif");
    assert.equal(nextAvailabilityAfterCompletion("damaged"), "Rusak / Perawatan");
  });

  it("mengatur ulasan hanya untuk penyewa terverifikasi pada pesanan selesai (Temuan 12)", () => {
    const base = {
      orderId: "ord-real-1",
      orderRenterId: "u-renter",
      orderRenterEmail: "renter@mail.com",
      orderOwnerEmail: "owner@mail.com",
      existingReviews: [],
    };

    assert.equal(
      canSubmitOrderReview({
        ...base,
        orderStatus: "active",
        viewerUserId: "u-renter",
        viewerEmail: "renter@mail.com",
      }).allowed,
      false
    );
    assert.equal(
      canSubmitOrderReview({
        ...base,
        orderStatus: "completed",
        viewerUserId: "u-owner",
        viewerEmail: "owner@mail.com",
      }).allowed,
      false
    );
    assert.equal(
      canSubmitOrderReview({
        ...base,
        orderStatus: "completed",
        viewerUserId: "u-renter",
        viewerEmail: "renter@mail.com",
      }).allowed,
      true
    );
    assert.equal(
      canSubmitOrderReview({
        ...base,
        orderStatus: "completed",
        viewerUserId: "u-renter",
        viewerEmail: "renter@mail.com",
        existingReviews: [{ orderId: "ord-real-1" }],
      }).allowed,
      false
    );
  });

  it("memisahkan ID demo vs produksi & menolak media lokal file:// sebagai bukti cloud (Temuan 04, 05, 08)", () => {
    assert.equal(isDemoEntityId("own-1"), true);
    assert.equal(isDemoEntityId("ord-overdue-demo"), true);
    assert.equal(isDemoEntityId("api-12"), true);
    assert.equal(isDemoEntityId("sample-3"), true);
    assert.equal(isDemoEntityId("ord-88f2a9b1"), false);

    assert.equal(isCloudMediaUrl("file:///storage/emulated/0/vid.mp4"), false);
    assert.equal(isCloudMediaUrl("https://xyz.supabase.co/storage/v1/vid.mp4"), true);

    assert.ok(formatDateTimeWithTimezone("2027-01-05T10:00:00.000Z").includes("WIB"));
    assert.equal(ORDER_STATUS_LABELS.awaiting_payment, "Menunggu Pembayaran");
    assert.equal(PAYMENT_STATUS_LABELS.paid, "Lunas");
  });
});
